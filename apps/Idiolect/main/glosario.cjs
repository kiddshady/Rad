'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   IDIOLECT — el glosario
   Lo que hace que la app sirva para algo: cada vez que cambia una entrada, se
   regenera `glosario.md` en la carpeta de datos. Ese archivo lo importa el
   CLAUDE.md global (`@S:/tools/Idiolect/data/glosario.md`), así Claude Code lo
   lee al arrancar cada sesión sin que nadie se acuerde de pasárselo.

   Por eso el formato es compacto: se paga en tokens en TODAS las sesiones.
   Una línea por entrada, sin tablas (una tabla de Markdown repite separadores
   y columnas vacías), y los campos opcionales solo si tienen algo.

   Además del glosario (cómo habla Fran) va la lista de expresiones a evitar:
   las de los agentes que a él no le gusta leer. Viajan en el mismo archivo, en
   una sección al final, porque así les llegan a todos los que ya lo leen. En
   disco son otra colección (`evitar`), con sus propios campos.

   Y el encabezado dice qué se puede usar al hablarle: la regla general, y en un
   solo renglón las que él marcó con «Me gusta que la usen conmigo» (`gusta`).
   Van juntas arriba y no con una marca en cada línea: son pocas, y casi todas
   las demás dirían que no.

   Este módulo es puro y no sabe de Electron: lo usan el proceso principal y
   `tools/anotar.cjs`, que es por donde Claude escribe desde el chat.
   ═══════════════════════════════════════════════════════════════════════════ */

const fsp = require('fs/promises');
const path = require('path');
const store = require('./store.cjs');

const COLECCION = 'entradas';
const EVITAR = 'evitar';
const ARCHIVO = path.join(store.ROOT, 'glosario.md');
// El mismo glosario para los agentes de BlackCode, que lo leen al empezar cada turno.
const ARCHIVO_AGENTES = path.join(store.ROOT, 'glosario-agentes.md');

/** Para comparar y buscar: sin tildes, sin mayúsculas, sin espacios de más. */
function plegar(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Deja una entrada con forma conocida, venga de la app, del CLI o de un JSON editado a mano. */
function normalizar(e) {
  const etiquetas = Array.isArray(e.etiquetas)
    ? e.etiquetas
    : String(e.etiquetas ?? '').split(',');
  return {
    id: e.id,
    expresion: String(e.expresion ?? '').trim(),
    significa: String(e.significa ?? '').trim(),
    ejemplo: String(e.ejemplo ?? '').trim(),
    notas: String(e.notas ?? '').trim(),
    etiquetas: [...new Set(etiquetas.map((t) => plegar(t)).filter(Boolean))],
    confirmada: Boolean(e.confirmada),
    // Solo la prende Fran: sin el campo (todas las de antes), apagada.
    gusta: e.gusta === true,
    origen: e.origen === 'claude' ? 'claude' : 'fran',
    createdAt: e.createdAt || Date.now(),
    updatedAt: e.updatedAt || Date.now(),
  };
}

/**
 * Una expresión a evitar. `expresion` es la frase o la costumbre («empezar con
 * un elogio»), `mejor` qué poner en su lugar y `notas` por qué molesta. No hay
 * borradores: qué no quiere leer Fran lo dice él.
 */
function normalizarEvitar(e) {
  return {
    id: e.id,
    clase: 'evitar',
    expresion: String(e.expresion ?? '').trim(),
    mejor: String(e.mejor ?? '').trim(),
    notas: String(e.notas ?? '').trim(),
    createdAt: e.createdAt || Date.now(),
    updatedAt: e.updatedAt || Date.now(),
  };
}

const orden = (a, b) => a.expresion.localeCompare(b.expresion, 'es', { sensitivity: 'base' });

// Sin punto final, lo que sigue se leía como parte de lo anterior.
const cierra = (s) => (/[.!?…)»]$/.test(s) ? s : `${s}.`);

const TITULO_EVITAR = '# Expresiones a evitar';
const INTRO_EVITAR = 'A Fran no le gusta leerlas. No las uses al hablarle ni en lo que escribas para él, tampoco cambiándoles una palabra: decilo de otra forma. Citarlas está bien.';

// (una que ya trae su cita no se vuelve a entrecomillar)
const citada = (s) => (/[«»"“”]/.test(s) ? s : `«${s}»`);

// MnemoCore busca estos dos renglones por cómo empiezan para ponerlos en su
// LEEME: si cambia el arranque de uno, se cambia allá también.
const TONO = 'Al hablarle podés usar giros rioplatenses naturales («dale», «joya», «buenísimo»), pero no copies sus muletillas (jiji, -ardo, -oski).';
const GUSTAN = 'Estas sí le gusta que las uses con él, con naturalidad y no en cada mensaje:';

/** La sección de las expresiones a evitar, en líneas. Sin ninguna, no hay sección. */
function seccionEvitar(evitar) {
  const lista = evitar.map(normalizarEvitar).filter((e) => e.expresion).sort(orden);
  if (!lista.length) return [];
  return [TITULO_EVITAR, '', INTRO_EVITAR, '', ...lista.map((e) => {
    const que = citada(e.expresion);
    return `- ${e.mejor ? `${que}: mejor ${cierra(e.mejor)}` : que}${e.notas ? ` (${e.notas})` : ''}`;
  })];
}

/**
 * El glosario en markdown. `evitar` son las expresiones a evitar, que van en su
 * sección del final. `para: 'claude-code'` (el de siempre) lleva cómo
 * anotar con el CLI; `para: 'agentes'` es el que leen otras apps (los agentes
 * de BlackCode): las mismas entradas, sin el comentario de «generado» y sin
 * la línea del CLI, que esos agentes no tienen por dónde correr.
 */
function renderizar(entradas, { para = 'claude-code', evitar = [] } = {}) {
  const lista = entradas.map(normalizar).filter((e) => e.expresion && e.significa).sort(orden);
  const pendientes = lista.filter((e) => !e.confirmada).length;
  const gustan = lista.filter((e) => e.gusta).map((e) => citada(e.expresion));
  const agentes = para === 'agentes';
  const seccion = seccionEvitar(evitar);

  const renglon = (e) => {
    // Sin punto final, el «Ej.:» quedaba pegado al significado y se leía como
    // parte de él («…intencionalmente Ej.: …»).
    let s = `- **${e.expresion}** — ${cierra(e.significa)}`;
    if (e.ejemplo) s += ` Ej.: «${e.ejemplo}».`;
    if (e.notas) s += ` (${e.notas})`;
    if (e.etiquetas.length) s += ` [${e.etiquetas.join(', ')}]`;
    if (!e.confirmada) s += ' _sin confirmar_';
    return s;
  };

  return [
    ...(agentes ? [] : ['<!-- Generado por Idiolect (S:\\tools\\Rad\\apps\\Idiolect). No editar a mano: se reescribe en cada guardado. -->']),
    '# Idiolect: cómo habla Fran',
    '',
    'Expresiones, abreviaturas y códigos propios de Fran. Sirven para entenderlo, no para imitarlo.',
    TONO,
    ...(gustan.length ? [`${GUSTAN} ${gustan.join(', ')}.`] : []),
    pendientes
      ? `Las marcadas _sin confirmar_ (${pendientes}) son borradores${agentes ? '' : ' de Claude'} que Fran todavía no revisó: usalas con reserva.`
      : 'Todas las entradas están confirmadas por Fran.',
    ...(agentes ? [] : [
      'Si notás una expresión suya que no está, proponele sumarla. Se anota con',
      '`node S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs --expresion "…" --significa "…"` (con `--ayuda` están todas las opciones).',
      'Si dice que una expresión tuya le molesta, sumala a las que hay que evitar: el mismo comando con `--evitar "…" --mejor "…"`.',
      'Si dice que le gusta que uses una de las suyas: `--expresion "…" --gusta si --confirmada`.',
    ]),
    // (la lista está al final: quien lea solo el principio tiene que saberlo)
    ...(seccion.length ? ['Al final están las expresiones que no quiere leer de vos.'] : []),
    '',
    ...lista.map(renglon),
    ...(seccion.length ? ['', ...seccion] : []),
    '',
  ].join('\n');
}

let cuenta = 0;

/** Escribe por el camino atómico de siempre: el CLI y la app pueden exportar a la vez, y un glosario truncado se leería tal cual. */
async function escribir(archivo, texto) {
  await fsp.mkdir(path.dirname(archivo), { recursive: true });
  const tmp = `${archivo}.${process.pid}.${++cuenta}.tmp`;
  await fsp.writeFile(tmp, texto, 'utf8');
  await store.renameWithRetry(tmp, archivo);
}

/**
 * Regenera los dos glosarios desde lo que hay en disco: glosario.md (el que
 * importa el CLAUDE.md global) y glosario-agentes.md (el que leen los agentes
 * de BlackCode). Devuelve la ruta del primero y cuántas entradas escribió.
 */
let enCurso = Promise.resolve();
// De a una: dos a la vez podían terminar al revés, y quedaba el glosario viejo.
function exportar() {
  const p = enCurso.catch(() => {}).then(exportarYa);
  enCurso = p;
  return p;
}
async function exportarYa() {
  const entradas = await store.collection(COLECCION).list();
  const evitar = await store.collection(EVITAR).list();
  await escribir(ARCHIVO, renderizar(entradas, { evitar }));
  await escribir(ARCHIVO_AGENTES, renderizar(entradas, { para: 'agentes', evitar }));
  return { archivo: ARCHIVO, agentes: ARCHIVO_AGENTES, total: entradas.length, evitar: evitar.length };
}

module.exports = {
  COLECCION, EVITAR, ARCHIVO, ARCHIVO_AGENTES, plegar, normalizar, normalizarEvitar, renderizar, exportar,
};
