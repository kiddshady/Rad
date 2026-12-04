'use strict';

// Qué puede el agente en una LLAMADA de voz (main/telefono.cjs): la única
// fuente de verdad. La leen el motor (qué tools se ofrecen en el turno, ver
// activeToolNames en motor.cjs), chat.cjs (qué pide la tarjeta de permiso),
// telefono.cjs (la lista de tools que actúan, para la nota del agente y para
// Settings) y los tests. CommonJS pelado: sin Electron y sin estado.
//
// El principio, decidido por Fran el 04/12/2026: lo dicho en voz alta nunca
// autoriza. Autoriza lo que él dejó prendido en Settings › Calls, o un clic
// suyo en la tarjeta de permiso de la pantalla de la PC. La voz es un canal
// riesgoso: el oído se equivoca, un video también habla, y en una llamada no
// hay jaula de carpetas ni lista de comandos.
//
// Por eso todo va por defecto a NEGAR:
//   - Un grupo está prendido solo si `_telefono.actuar` dice `true` para él.
//   - Una tool que nadie clasificó no se ofrece en una llamada (el test
//     tools/test-blackcode-llamada-politica.mjs falla si aparece una así).
//   - Ante cualquier duda al decidir si un archivo cae adentro de la carpeta
//     de las llamadas, se pide la tarjeta.

const fs = require('node:fs');
const path = require('node:path');

// Los cuatro interruptores de Settings › Calls y lo que prende cada uno.
// (notas: «Notes and memory»; archivos: «Files»; comandos: «Commands and
// code»; escritorio: «Browser and desktop»)
const GRUPOS = Object.freeze({
  notas: Object.freeze(['notepad_write', 'remember', 'create_skill']),
  archivos: Object.freeze(['fs_write', 'fs_edit', 'fs_delete']),
  comandos: Object.freeze(['shell_exec', 'cmd_exec', 'job_start', 'job_kill', 'run_code', 'db_query', 'sqlite_query', 'http_request']),
  escritorio: Object.freeze(['os_open', 'browser_navigate', 'browser_click', 'browser_type', 'browser_press', 'browser_upload']),
});
const NOMBRES_GRUPOS = Object.freeze(Object.keys(GRUPOS));

// Las que NUNCA van en una llamada, prendas lo que prendas: agendar una tarea
// o lanzar subagentes es dejar algo corriendo que nadie va a mirar (el mismo
// runaway que en una tarea programada), generar imágenes gasta plata, el
// canvas es de un chat con pantalla, y la pantalla es lo más privado que una
// tool puede mirar. `screen_capture` está también en READ_ROUND_TOOLS del
// motor: por eso «nunca» se mira ANTES que «lectura».
const NUNCA = Object.freeze(['schedule', 'delegate', 'generate_image', 'canvas', 'screen_capture']);

// Colgar: existe SOLO en una llamada (la suma chat.cjs al armar la sesión).
const COLGAR = 'hang_up';

const grupoPorTool = new Map();
for (const g of NOMBRES_GRUPOS) for (const n of GRUPOS[g]) grupoPorTool.set(n, g);

/** Los cuatro grupos como booleanos. Solo cuenta un objeto con `true`
 *  explícito: false, null, undefined, un `true` suelto (la forma vieja, cuando
 *  `actuar` era un booleano) o un 'true' de texto dejan todo apagado. Un
 *  documento viejo o roto no prende nada por accidente. */
function normalizar(actuar) {
  const o = actuar && typeof actuar === 'object' && !Array.isArray(actuar) ? actuar : {};
  return Object.fromEntries(NOMBRES_GRUPOS.map((g) => [g, o[g] === true]));
}

/** Los nombres de las tools de los grupos prendidos. */
function permitidas(actuar) {
  const a = normalizar(actuar);
  return NOMBRES_GRUPOS.filter((g) => a[g]).flatMap((g) => GRUPOS[g]);
}

/** ¿En qué grupo está esa tool? null si no está en ninguno. */
const grupoDe = (name) => grupoPorTool.get(name) ?? null;

/** ¿Es una tool que ACTÚA (de alguno de los cuatro grupos)? */
const actua = (name) => grupoPorTool.has(name);

/** Las tools de los cuatro grupos, prendidos o no (la `actuarTools` de la vista). */
const todas = () => NOMBRES_GRUPOS.flatMap((g) => GRUPOS[g]);

// Las de lectura son las mismas que no gastan presupuesto: READ_ROUND_TOOLS,
// que vive en el motor. El motor requiere este módulo, así que este no puede
// requerir al motor arriba de todo: lo hace recién cuando hace falta (para
// entonces el motor ya terminó de cargar). El motor, igual, se lo pasa.
const lecturaDelMotor = () => require('./motor.cjs').READ_ROUND_TOOLS;

/**
 * En qué categoría cae una tool en una llamada:
 *   'nunca'       nunca se ofrece
 *   'colgar'      hang_up
 *   'grupo:<g>'   se ofrece si el grupo <g> está prendido
 *   'mcp'         la de un servidor MCP (las de uno que pregunta las saca chat.cjs)
 *   'lectura'     solo lee: se ofrece siempre
 *   null          nadie la clasificó: NO se ofrece
 * `lectura` es el conjunto de las de lectura (de fábrica, READ_ROUND_TOOLS).
 */
function clasificar(name, lectura = lecturaDelMotor()) {
  if (typeof name !== 'string' || !name) return null;
  if (NUNCA.includes(name)) return 'nunca';
  if (name === COLGAR) return 'colgar';
  const g = grupoDe(name);
  if (g) return `grupo:${g}`;
  if (name.startsWith('mcp_')) return 'mcp';
  if (lectura?.has?.(name)) return 'lectura';
  return null;
}

/** ¿Se ofrece esa tool en un turno de llamada con estos grupos? */
function seOfrece(name, actuar, lectura = lecturaDelMotor()) {
  const c = clasificar(name, lectura);
  if (c === 'lectura' || c === 'colgar' || c === 'mcp') return true;
  if (c && c.startsWith('grupo:')) return normalizar(actuar)[c.slice(6)] === true;
  return false;
}

// ---------- ¿Cae adentro de la carpeta de las llamadas? ----------

const enWindows = process.platform === 'win32';
const parejo = (s) => (enWindows ? s.toLowerCase() : s);
const esDeRed = (p) => /^[\\/]{2}/.test(p);
// Absoluta de verdad: en Windows, con unidad y barra (C:\…). `\foo` (la raíz
// de la unidad «actual») o `C:foo` (relativa a la unidad) dependen del cwd.
const absolutaDeVerdad = (p) => (enWindows ? /^[a-zA-Z]:[\\/]/.test(p) : path.isAbsolute(p));
// Nombres que Windows trata raro: un dispositivo (CON, NUL, COM1…), un stream
// alternativo (archivo.txt:otro, que escribe ADENTRO de un archivo que ya
// existe sin que lstat lo vea) o un punto o espacio al final (Windows los
// recorta y el nombre pasa a ser el de otro archivo). Nada de eso es «crear un
// archivo nuevo»: tarjeta.
const DISPOSITIVO = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;
function nombreRaro(abs) {
  if (!enWindows) return false;
  if (abs.slice(2).includes(':')) return true;
  return abs.slice(3).split(/[\\/]/).some((parte) => DISPOSITIVO.test(parte) || /[. ]$/.test(parte));
}

/** El camino de verdad (sin junctions, enlaces ni nombres cortos) hasta donde
 *  exista; lo que todavía no existe se pega atrás tal cual. Más estricto que
 *  caminoReal de base.cjs: sube SOLO si lo que falta no existe (ENOENT), y si
 *  existe pero no se puede resolver (un enlace roto, sin permiso) tira. */
function caminoEstricto(p) {
  let actual = path.resolve(p);
  const cola = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(actual), ...cola);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
      // ENOENT también lo da un enlace cuyo destino no existe: la entrada está,
      // y adónde lleva no se sabe. Eso no se da por «adentro».
      let esta = false;
      try { fs.lstatSync(actual); esta = true; } catch (e) { if (e?.code !== 'ENOENT') throw e; }
      if (esta) throw Object.assign(new Error('un enlace roto en el camino'), { code: 'ENLACE_ROTO' });
      const padre = path.dirname(actual);
      if (padre === actual) throw err;
      cola.unshift(path.basename(actual));
      actual = padre;
    }
  }
}

/** ¿`hijo` está estrictamente adentro de `base`? (las dos ya resueltas y parejas) */
function estaAdentro(base, hijo) {
  const r = path.relative(base, hijo);
  return r !== '' && !path.isAbsolute(r) && r.split(/[\\/]/)[0] !== '..';
}

/**
 * ¿Ese fs_write CREA un archivo que todavía no existe, adentro de la carpeta
 * de las llamadas? Es el único caso de los cuatro grupos que corre sin
 * tarjeta (decidido por Fran: lo nuevo va a una carpeta propia; pisar, editar,
 * la papelera o cualquier cosa afuera muestra la tarjeta).
 *
 * La ruta llega ya congelada por el motor (congelarRutas → resolverEn de
 * base.cjs: absoluta contra el cwd del turno, y nunca de red ni de la carpeta
 * de la app). Una que no es absoluta no se adivina contra qué cwd resolverla:
 * eso es una duda, y una duda pide tarjeta.
 *
 * «Adentro» se decide con los caminos de verdad de los dos lados: una junction
 * o un symlink dentro de la carpeta que lleva afuera queda afuera, y una ruta
 * con `..` que sale, también. En Windows sin distinguir mayúsculas.
 *
 * Queda una carrera chica: entre esta decisión y la escritura, otro proceso
 * podría crear el archivo o la junction. La carpeta es de las llamadas y nadie
 * más escribe ahí por diseño; cerrarla del todo pediría abrir el archivo con
 * O_EXCL en el runner, y fs.cjs es de todos los chats.
 */
function creaAdentro(args, carpeta) {
  try {
    if (!args || typeof args !== 'object') return false;
    const p = args.path;
    if (typeof p !== 'string' || !p.trim() || typeof carpeta !== 'string' || !carpeta.trim()) return false;
    if (esDeRed(p) || esDeRed(carpeta) || !absolutaDeVerdad(p) || !absolutaDeVerdad(carpeta)) return false;
    const abs = path.resolve(p);
    if (nombreRaro(abs)) return false;
    // ¿ya existe? lstat y no stat: un enlace roto también es «algo que ya está».
    // Solo ENOENT cuenta como que no existe; cualquier otro error es una duda.
    try { fs.lstatSync(abs); return false; } catch (err) { if (err?.code !== 'ENOENT') return false; }
    const base = parejo(caminoEstricto(carpeta));
    const destino = parejo(caminoEstricto(abs));
    return estaAdentro(base, destino);
  } catch {
    return false;
  }
}

/**
 * ¿Esa llamada a una tool necesita la tarjeta de permiso en un turno de
 * llamada? (si la tool se OFRECE lo decide seOfrece; esto decide si, ya
 * ofrecida y pedida, corre sola o espera un clic)
 *   notas:               nunca (anotar o recordar no cambia nada que no se deshaga)
 *   comandos, escritorio: siempre (sin «Don't ask again»: eso lo pone chat.cjs)
 *   archivos:            fs_edit y fs_delete siempre; fs_write solo corre sola
 *                        si CREA un archivo adentro de la carpeta (creaAdentro)
 *   otra (sin grupo):    sí. No debería llegar acá (las de lectura, colgar y
 *                        MCP las decide chat.cjs con sus reglas de siempre),
 *                        pero por defecto, negar.
 */
function pideTarjeta(name, args, { carpeta } = {}) {
  const g = grupoDe(name);
  if (g === 'notas') return false;
  if (g === 'archivos' && name === 'fs_write') return !creaAdentro(args, carpeta);
  return true;
}

module.exports = {
  GRUPOS, NOMBRES_GRUPOS, NUNCA, COLGAR,
  normalizar, permitidas, actua, grupoDe, todas, clasificar, seOfrece, pideTarjeta,
};
