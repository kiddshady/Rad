'use strict';

// Qué puede el agente en una LLAMADA de voz (main/telefono.cjs): la única
// fuente de verdad. La leen el motor (qué tools se ofrecen en el turno, ver
// activeToolNames en motor.cjs), chat.cjs (qué pide la tarjeta de permiso),
// telefono.cjs (la lista de tools que actúan, para la nota del agente y para
// Settings) y los tests. CommonJS pelado: sin Electron y sin estado.
//
// El principio, decidido por Fran el 04/12/2026: lo dicho en voz alta nunca
// autoriza. Autoriza el NIVEL que él dejó en Settings › Calls para cada grupo,
// o un clic suyo en la tarjeta de permiso de la pantalla de la PC («Allow» o
// «Allow for this call»). La voz es un canal riesgoso: el oído se equivoca, un
// video también habla, y en una llamada no hay jaula de carpetas ni lista de
// comandos.
//
// Los niveles (1.44.0, después de sus primeras llamadas de verdad: aprobó 15
// tarjetas de 15 en una, 11 para una sola tarea, y se le hizo tedioso):
//   'off'    el grupo no se ofrece en la llamada
//   'ask'    se ofrece, y lo que actúa muestra la tarjeta (como en la 1.43.0)
//   'allow'  se ofrece y corre sin tarjeta
// Dos tools preguntan SIEMPRE, en cualquier nivel y aunque el grupo esté
// aprobado para esa llamada (SIEMPRE_PIDE): mandar a la papelera y subir un
// archivo a una página. Lo primero no se ve desde el teléfono hasta que falta
// algo; lo segundo saca un archivo de la PC hacia afuera, y eso no se deshace.
//
// Por eso todo va por defecto a NEGAR:
//   - Un grupo queda en 'off' salvo que `_telefono.actuar` diga para él uno de
//     los tres niveles, o el `true` de la 1.43.0 (que se lee como 'ask', lo
//     que significaba entonces). Cualquier otra cosa, 'off'.
//   - Una tool que nadie clasificó no se ofrece en una llamada (el test
//     tools/test-blackcode-llamada-politica.mjs falla si aparece una así).
//   - Ante cualquier duda al decidir si un archivo cae adentro de la carpeta
//     de las llamadas, se pide la tarjeta.

const fs = require('node:fs');
const path = require('node:path');

// Los cuatro grupos de Settings › Calls (cada uno con su nivel) y las tools de
// cada uno. Sus nombres en la interfaz están en ETIQUETAS.
const GRUPOS = Object.freeze({
  notas: Object.freeze(['notepad_write', 'remember', 'create_skill']),
  archivos: Object.freeze(['fs_write', 'fs_edit', 'fs_delete']),
  comandos: Object.freeze(['shell_exec', 'cmd_exec', 'job_start', 'job_kill', 'run_code', 'db_query', 'sqlite_query', 'http_request']),
  escritorio: Object.freeze(['os_open', 'browser_navigate', 'browser_click', 'browser_type', 'browser_press', 'browser_upload']),
});
const NOMBRES_GRUPOS = Object.freeze(Object.keys(GRUPOS));

// Cómo se llama cada grupo en Settings › Calls y en la tarjeta («Allow for
// this call» dice qué grupo deja de preguntar). Textos de la interfaz: inglés.
const ETIQUETAS = Object.freeze({
  notas: 'Notes and memory',
  archivos: 'Files',
  comandos: 'Commands and code',
  escritorio: 'Browser and desktop',
});

// Los niveles, de menos a más. Notas tiene solo dos: anotar o recordar nunca
// pidió tarjeta (no cambia nada que no se deshaga), así que «ask» ahí no
// significaría nada distinto de «allow».
const NIVELES = Object.freeze(['off', 'ask', 'allow']);
const NIVELES_POR_GRUPO = Object.freeze({
  notas: Object.freeze(['off', 'allow']),
  archivos: NIVELES,
  comandos: NIVELES,
  escritorio: NIVELES,
});

// Las que piden tarjeta SIEMPRE, en cualquier nivel y aunque el grupo esté
// aprobado para la llamada; su tarjeta no ofrece «Allow for this call».
// fs_delete manda a la papelera: desde el teléfono no se ve qué se fue, y un
// nombre mal oído borra el archivo equivocado. browser_upload saca un archivo
// de la PC hacia una página: eso no vuelve.
const SIEMPRE_PIDE = Object.freeze(['fs_delete', 'browser_upload']);

// Las que NUNCA van en una llamada, prendas lo que prendas: agendar una tarea
// o lanzar subagentes es dejar algo corriendo que nadie va a mirar (el mismo
// runaway que en una tarea programada), generar imágenes gasta plata, el
// canvas es de un chat con pantalla, y la pantalla es lo más privado que una
// tool puede mirar. `screen_capture` está también en READ_ROUND_TOOLS del
// motor: por eso «nunca» se mira ANTES que «lectura». Encargarle algo a un
// agente de otra PC puede tardar minutos y pedir permisos: tampoco.
const NUNCA = Object.freeze(['schedule', 'delegate', 'generate_image', 'canvas', 'screen_capture', 'ask_agent']);

// Colgar: existe SOLO en una llamada (la suma chat.cjs al armar la sesión).
const COLGAR = 'hang_up';

const grupoPorTool = new Map();
for (const g of NOMBRES_GRUPOS) for (const n of GRUPOS[g]) grupoPorTool.set(n, g);

/** El nivel de UN grupo a partir de lo guardado. Lo de la 1.43.0 eran
 *  booleanos: `true` era «se ofrece y pregunta», así que se lee 'ask' (y en
 *  notas, que nunca preguntó, 'allow'); `false`, 'off'. Un texto que no es uno
 *  de los tres niveles, un número, un 'true' de texto, null o lo que falte:
 *  'off'. 'ask' en notas se lee 'allow' (ver NIVELES_POR_GRUPO).
 *  Es para LEER lo guardado: quien guarda lo que manda la interfaz (ver
 *  'telefono:guardar') rechaza antes los booleanos, que la interfaz nueva ya
 *  no manda, y recién después pasa el texto por acá. */
function nivelDe(g, v) {
  if (v === true) v = 'ask';
  if (typeof v !== 'string' || !NIVELES.includes(v)) return 'off';
  if (g === 'notas' && v === 'ask') return 'allow';
  return v;
}

/** Los cuatro grupos con su nivel ('off' | 'ask' | 'allow'; notas, 'off' |
 *  'allow'). Solo cuenta un objeto: false, null, undefined, un `true` suelto
 *  (la forma de antes de la 1.43.0, cuando `actuar` era un booleano) o una
 *  lista dejan todo en 'off'. Un documento viejo o roto no prende nada por
 *  accidente. Se puede llamar dos veces: lo ya normalizado vuelve igual. */
function normalizar(actuar) {
  const o = actuar && typeof actuar === 'object' && !Array.isArray(actuar) ? actuar : {};
  // (solo lo propio del objeto: un nivel heredado de un prototipo no lo escribió nadie)
  return Object.fromEntries(NOMBRES_GRUPOS.map((g) => [g, nivelDe(g, Object.hasOwn(o, g) ? o[g] : undefined)]));
}

/** ¿Ese grupo se ofrece en la llamada (nivel distinto de 'off')? Ojo: con los
 *  niveles, `actuar[grupo]` es un texto, y 'off' también es verdadero; para
 *  preguntar «¿está prendido?» va esto, nunca un `if (actuar[grupo])`. */
const prendido = (actuar, grupo) => NOMBRES_GRUPOS.includes(grupo) && normalizar(actuar)[grupo] !== 'off';

/** De dos juegos de niveles, el más cauto de cada grupo (off < ask < allow).
 *  Es para un turno que ya arrancó con una foto de los niveles: si a mitad del
 *  turno alguien baja un grupo en Settings › Calls, lo que queda del turno
 *  corre con lo más cauto de los dos (ver reglaDeLlamada en chat.cjs). Subirlo
 *  no afloja nada hasta el turno siguiente. Lo que no se entiende es 'off'. */
function masCauto(a, b) {
  const x = normalizar(a);
  const y = normalizar(b);
  return Object.fromEntries(NOMBRES_GRUPOS.map((g) => [g, NIVELES.indexOf(x[g]) <= NIVELES.indexOf(y[g]) ? x[g] : y[g]]));
}

/** Los nombres de las tools de los grupos prendidos (en cualquier nivel menos 'off'). */
function permitidas(actuar) {
  const a = normalizar(actuar);
  return NOMBRES_GRUPOS.filter((g) => a[g] !== 'off').flatMap((g) => GRUPOS[g]);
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
 *   'grupo:<g>'   se ofrece si el grupo <g> no está en 'off'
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

/** ¿Se ofrece esa tool en un turno de llamada con estos niveles? Las de un
 *  grupo, si el grupo no está en 'off' ('ask' y 'allow' se ofrecen igual: el
 *  nivel decide la tarjeta, no la lista). */
function seOfrece(name, actuar, lectura = lecturaDelMotor()) {
  const c = clasificar(name, lectura);
  if (c === 'lectura' || c === 'colgar' || c === 'mcp') return true;
  if (c && c.startsWith('grupo:')) return prendido(actuar, c.slice(6));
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
 * de las llamadas? Con el grupo en 'ask', es el único caso de archivos que
 * corre sin tarjeta (decidido por Fran: lo nuevo va a una carpeta propia;
 * pisar, editar, la papelera o cualquier cosa afuera muestra la tarjeta). Con
 * 'allow' no hace falta preguntarlo; la papelera, igual, pregunta siempre.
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
 * ¿`g` está entre los grupos aprobados para esta llamada («Allow for this
 * call»)? `confiados` lo arma chat.cjs en memoria (un Set, casi siempre); acá
 * se acepta cualquier iterable de claves y, ante cualquier cosa rara (un
 * texto, un objeto suelto, un iterador que tira), no hay nada aprobado.
 */
function estaConfiado(confiados, g) {
  try {
    if (!confiados || typeof confiados !== 'object') return false;
    if (typeof confiados.has === 'function') return confiados.has(g) === true;
    if (typeof confiados[Symbol.iterator] !== 'function') return false;
    for (const x of confiados) if (x === g) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * ¿Esa llamada a una tool necesita la tarjeta de permiso en un turno de
 * llamada? (si la tool se OFRECE lo decide seOfrece; esto decide si, ya
 * ofrecida y pedida, corre sola o espera un clic). En orden:
 *   SIEMPRE_PIDE:        sí, en cualquier nivel y aunque el grupo esté aprobado
 *                        para la llamada
 *   notas:               nunca (anotar o recordar no cambia nada que no se deshaga)
 *   nivel 'allow', o el grupo aprobado para esta llamada (`confiados`): no
 *   nivel 'ask':         sí (sin «Don't ask again»: eso lo pone chat.cjs),
 *                        salvo un fs_write que CREA un archivo adentro de la
 *                        carpeta (creaAdentro)
 *   nivel 'off':         sí, siempre. No debería llegar acá (un grupo en 'off'
 *                        ni se ofrece, y el motor rechaza lo que no ofreció),
 *                        pero si llega, por defecto, negar: ni la carpeta ni
 *                        una aprobación de la llamada lo hacen correr solo.
 *   otra (sin grupo):    sí. Tampoco debería llegar (las de lectura, colgar y
 *                        MCP las decide chat.cjs con sus reglas de siempre).
 * `actuar` son los niveles de Settings; si no viene, se toma 'ask' para todo
 * (lo más cauto de lo que se ofrece: es lo que hacía la 1.43.0).
 */
function pideTarjeta(name, args, { carpeta, actuar, confiados } = {}) {
  if (SIEMPRE_PIDE.includes(name)) return true;
  const g = grupoDe(name);
  if (!g) return true;
  if (g === 'notas') return false;
  const nivel = actuar == null ? 'ask' : normalizar(actuar)[g];
  if (nivel === 'off') return true;
  if (nivel === 'allow' || estaConfiado(confiados, g)) return false;
  if (name === 'fs_write') return !creaAdentro(args, carpeta);
  return true;
}

/** ¿La tarjeta de esa tool puede ofrecer «Allow for this call»? Solo las de
 *  archivos, comandos y escritorio (notas nunca muestra tarjeta) que no estén
 *  en SIEMPRE_PIDE: ofrecerlo en una que igual va a volver a preguntar sería
 *  prometer algo que no pasa. */
function ofreceLlamada(name) {
  const g = grupoDe(name);
  return (g === 'archivos' || g === 'comandos' || g === 'escritorio') && !SIEMPRE_PIDE.includes(name);
}

module.exports = {
  GRUPOS, NOMBRES_GRUPOS, NUNCA, COLGAR, ETIQUETAS, NIVELES, NIVELES_POR_GRUPO, SIEMPRE_PIDE,
  normalizar, nivelDe, masCauto, prendido, permitidas, actua, grupoDe, todas, clasificar, seOfrece, pideTarjeta, ofreceLlamada,
};
