'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   IDIOLECT — almacenamiento de las entradas
   (Vino de la plantilla Onyx, donde nació la app, y se quedó al pasar a Rad:
   el store de Rad guarda en AppData, y estas entradas tienen que vivir en una
   carpeta fija que lean igual la app, el CLI y el CLAUDE.md global.)
   JSON atómico sobre el disco. Nada de base de datos: los datos son archivos
   legibles que se pueden abrir con un editor y arreglar a mano cuando algo
   sale mal.

   Viven en S:/tools/Idiolect/data, no en AppData: así se ven, no dependen de
   dónde quedó instalada la app, y no te los virtualiza nadie.
   `IDIOLECT_DATA` lo puede mover (las pruebas lo usan).

   ── Por qué este archivo es más largo de lo que parece que debería ──────────
   Escribir JSON "bien" tiene tres trampas que solo aparecen con uso real, y
   las tres cuestan datos perdidos. Este módulo existe para que no te pasen:

     1. Escritura no atómica → un corte a mitad deja el archivo truncado.
        Se escribe un `.tmp`, se fuerza el flush a disco, y recién ahí se
        renombra encima. El rename es atómico a nivel de sistema de archivos.

     2. `.tmp` de nombre fijo → dos guardados solapados usan el MISMO temporal;
        el primero en renombrar se lo lleva y el segundo muere con ENOENT.
        Esa escritura se pierde en silencio. Se resuelve con nombre único
        + una cola por archivo.

     3. Windows: el rename falla con EPERM/EBUSY si el destino está tomado en
        ese instante (antivirus, otro proceso leyendo, otra instancia). Son
        bloqueos de milisegundos: se reintenta con backoff.
   ═══════════════════════════════════════════════════════════════════════════ */

const fsp = require('fs/promises');
const path = require('path');

/* Idiolect: la carpeta es FIJA, la corra quien la corra (el repo, la app
   instalada o `tools/anotar.cjs` desde el shell de Claude). Tiene que ser la
   misma para los tres porque el CLAUDE.md global importa el glosario.md que
   vive acá. Queda fuera de AppData a propósito: el sandbox de Claude
   virtualiza el perfil de usuario y las dos partes verían carpetas distintas. */
const ROOT = path.resolve(process.env.IDIOLECT_DATA || 'S:/tools/Idiolect/data');
/* ── Primitivas ──────────────────────────────────────────────────────────── */

// A quién avisarle de un archivo ilegible (la app lo muestra en la ventana).
let alApartar = null;
const avisarIlegible = (fn) => { alApartar = fn; };

const leerJSON = async (file) => JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));

async function readJSON(file, fallback = null) {
  try {
    return await leerJSON(file).catch(async (err) => {
      if (!(err instanceof SyntaxError)) throw err;
      // Un editor guarda en dos tiempos (vacía y escribe): puede ser eso y no
      // un archivo roto. Se mira de nuevo antes de apartarlo.
      await new Promise((ok) => setTimeout(ok, 200));
      return leerJSON(file);
    });
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    // Un JSON corrupto no puede hacer desaparecer los datos en silencio: se
    // aparta con marca de tiempo (queda para recuperar a mano) y se sigue.
    if (err instanceof SyntaxError) {
      const dead = `${file}.corrupto-${Date.now()}`;
      const movido = await fsp.rename(file, dead).then(() => true, () => false);
      console.error(`[store] ${path.basename(file)} ilegible → ${path.basename(dead)}`);
      if (movido) alApartar?.(path.basename(file), path.basename(dead));
      return fallback;
    }
    throw err;
  }
}

/* Cola de escritura por archivo. Dos guardados del mismo destino no pueden
   correr a la vez (trampa 2 del encabezado). Serializar además hace
   determinista quién queda último, que es lo que uno asume sin pensarlo. */
const writeQueues = new Map();
let tmpCounter = 0;

const writeJSON = (file, data) => enCola(file, () => writeJSONNow(file, data));

/** Borra un archivo, detrás de lo que se esté escribiendo en él. Que ya no
    esté es lo que se pidió; cualquier otro fallo se dice (antes se callaba, y
    la entrada «borrada» volvía a aparecer). */
const removeFile = (file) => enCola(file, () => conReintento(() => fsp.unlink(file)).catch((err) => {
  if (err.code !== 'ENOENT') throw err;
}));

function enCola(file, fn) {
  const prev = writeQueues.get(file) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  writeQueues.set(file, next);
  // Limpiar la cola cuando se vacía, para no acumular una entrada por archivo.
  next.catch(() => {}).finally(() => {
    if (writeQueues.get(file) === next) writeQueues.delete(file);
  });
  return next;
}

async function writeJSONNow(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  // Temporal único: aunque algo se cuele en paralelo, nadie pisa el .tmp ajeno.
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  const text = JSON.stringify(data, null, 2);

  // El flush explícito es lo que hace la promesa atómica de verdad: sin él, el
  // rename puede llegar al disco antes que el contenido.
  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(text, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  await renameWithRetry(tmp, file);
}

const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES']);

async function conReintento(fn, intentos = 5) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= intentos - 1 || !TRANSIENT.has(err.code)) throw err;
      await new Promise((r) => setTimeout(r, 30 * 2 ** i));   // 30, 60, 120, 240 ms
    }
  }
}

async function renameWithRetry(tmp, file) {
  try {
    await conReintento(() => fsp.rename(tmp, file));
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});   // no dejar basura si no hay vuelta
    throw err;
  }
}

/* ── Identificadores ─────────────────────────────────────────────────────────
   Un id viaja desde el renderer y termina siendo un nombre de archivo. Sin
   esta validación, un id con "../" escribe donde quiera. No la saques. */
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function assertId(id) {
  if (!SAFE_ID.test(String(id))) throw new Error(`id inválido: ${id}`);
  return String(id);
}

/* ── Colección ───────────────────────────────────────────────────────────────
   Una carpeta con un archivo por ítem. Es el patrón que sirve para el 90% de
   lo que guarda una app de escritorio: notas, proyectos, perfiles, presets.
   Un archivo por ítem (y no un array gigante) significa que guardar uno no
   reescribe los otros, y que borrar a mano es borrar un archivo. */
function collection(name) {
  const dir = path.join(ROOT, assertId(name));
  const fileOf = (id) => path.join(dir, `${assertId(id)}.json`);
  const reservaDe = (id) => path.join(dir, `${assertId(id)}.reserva`);

  return {
    dir,

    async list() {
      await fsp.mkdir(dir, { recursive: true });
      const files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json'));
      const out = [];
      for (const f of files) {
        const item = await readJSON(path.join(dir, f), null);
        if (item?.id) out.push(item);
      }
      return out;
    },

    get: (id) => readJSON(fileOf(id), null),

    async save(item) {
      if (!item?.id) throw new Error('El ítem no tiene id.');
      await writeJSON(fileOf(item.id), item);
      await fsp.unlink(reservaDe(item.id)).catch(() => {});   // ya tiene su archivo
      return item;
    },

    remove: (id) => removeFile(fileOf(id)),

    /** Id incremental legible (n-0001), derivado de lo que ya hay en disco.
        Queda RESERVADO con un archivo vacío al lado: la app pide el id al
        empezar una entrada y la guarda recién cuando tiene expresión, y si en
        el medio el CLI anotaba otra, las dos salían con el mismo id y una
        pisaba a la otra. */
    async nextId(prefix = 'n') {
      await fsp.mkdir(dir, { recursive: true });
      const forma = new RegExp(`^${prefix}-(\\d+)\\.(json|reserva)$`);
      let max = 0;
      for (const f of await fsp.readdir(dir)) {
        const m = forma.exec(f);
        if (!m) continue;
        // Una reserva de otro día quedó de una entrada que nunca se escribió.
        if (m[2] === 'reserva') {
          const st = await fsp.stat(path.join(dir, f)).catch(() => null);
          if (!st || Date.now() - st.mtimeMs > 864e5) { await fsp.unlink(path.join(dir, f)).catch(() => {}); continue; }
        }
        max = Math.max(max, Number(m[1]));
      }
      for (let n = max + 1; ; n++) {
        const id = `${prefix}-${String(n).padStart(4, '0')}`;
        try {
          await fsp.writeFile(reservaDe(id), '', { flag: 'wx' });
          return id;
        } catch (err) {
          if (err.code !== 'EEXIST') throw err;
        }
      }
    },
  };
}

module.exports = {
  ROOT, readJSON, writeJSON, removeFile, renameWithRetry, assertId, avisarIlegible, collection,
};
