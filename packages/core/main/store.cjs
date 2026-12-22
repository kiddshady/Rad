'use strict';

// El guardado: documentos JSON en una carpeta, uno por archivo.
//
// No importa nada de Electron (los tests lo cargan con node pelado). La
// carpeta se la pasa index.cjs: <userData>/data, nunca al lado del código,
// que empaquetado cae adentro del asar (solo lectura) y cada guardado
// fallaría en silencio.
//
// Lo que garantiza, y por qué (todo salió de bugs reales):
//   - Se escribe a un temporal y se renombra encima: un corte a mitad de la
//     escritura deja el archivo anterior entero, nunca uno a medias.
//   - El temporal tiene nombre ÚNICO (pid + contador). Con un .tmp de nombre
//     fijo, dos guardados que se solapan escriben el mismo temporal, el
//     primero en renombrar se lo lleva y el segundo se pierde en silencio.
//   - Una cola por documento: los guardados salen en orden y el último gana
//     siempre, de forma determinista.
//   - En Windows el rename falla con EPERM/EBUSY/EACCES si alguien tiene el
//     archivo tomado un instante (un antivirus, un lector): se reintenta con
//     espera creciente.
//   - Antes de pisar, el archivo bueno se copia a .bak. Si al leer el
//     principal está roto, se usa el .bak, y el roto se guarda aparte
//     (.corrupt-<fecha>) en vez de pisarlo: nunca se tira un dato.
//   - Los cambios se juntan (debounce) y se escriben de a uno. Al cerrar, el
//     núcleo frena la salida hasta que flushAll() bajó lo pendiente. No hay
//     versión sincrónica a propósito: podría renombrar mientras una escritura
//     de la cola todavía está en vuelo, y la vieja terminaría ganando.
//   - Borrar un documento (remove) va por la misma cola: nunca le gana una
//     escritura vieja que lo vuelva a crear.

const fs = require('node:fs');
const path = require('node:path');

const NAME = /^[a-z0-9_][a-z0-9_-]{0,63}$/;
const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RETRY_DELAYS = [30, 60, 120, 240];
const DEBOUNCE_MS = 150;
// Un guardado que no entró (el archivo tomado más que los reintentos de arriba)
// se vuelve a intentar solo cada RETRY_LATER_MS, hasta RETRY_LATER_TRIES veces,
// y siempre una vez más al cerrar (flushAll).
const RETRY_LATER_MS = 2000;
const RETRY_LATER_TRIES = 5;

let tmpCounter = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// (por acá pasa toda lectura: los tests la cambian para simular un archivo tomado)
let readFile = (file) => fs.readFileSync(file, 'utf8');
function setReadFile(fn) { const before = readFile; readFile = fn; return before; }

class Store {
  constructor(dir, { debounceMs = DEBOUNCE_MS, log = () => {}, onFailed = () => {} } = {}) {
    this.dir = dir;
    this.debounceMs = debounceMs;
    this.log = log;
    this.onFailed = onFailed;   // un documento que no se pudo guardar ni reintentando
    this.cache = new Map();   // name -> value (lo último que se pidió guardar)
    this.pending = new Map(); // name -> timer del debounce
    this.queues = new Map();  // name -> promesa de la última escritura
    // Lo que pasó al leer y la app tiene que poder contar: { name, kind, … }
    // con kind 'backup' (roto, se usó el .bak), 'lost' (roto y sin .bak: el
    // documento arranca vacío; el roto quedó apartado en `aside`) o 'busy'
    // (tomado al leer, se usó el .bak).
    this.issues = [];
    fs.mkdirSync(dir, { recursive: true });
  }

  file(name) {
    if (typeof name !== 'string' || !NAME.test(name)) throw new Error(`[rad] nombre de documento inválido: ${JSON.stringify(name)}`);
    return path.join(this.dir, `${name}.json`);
  }

  /** El valor de un documento, o undefined si no existe. Lee el disco una vez. */
  read(name) {
    const file = this.file(name);
    if (this.cache.has(name)) return this.cache.get(name);
    const value = this.load(file);
    this.cache.set(name, value);
    return value;
  }

  load(file) {
    let text;
    // Tomado un instante al leer (un antivirus, un lector de índice): se
    // reintenta como el rename, pero sincrónico, porque leer lo es. Si sigue
    // tomado, se usa el .bak (un guardado atrás) en vez de tirar: un read que
    // tira deja la interfaz sin montar (auditoría del 02/12/2026).
    for (let attempt = 0; ; attempt++) {
      try {
        text = readFile(file);
        break;
      } catch (err) {
        if (err.code === 'ENOENT') return undefined;
        if (!RETRY_CODES.has(err.code)) throw err;
        if (attempt >= RETRY_DELAYS.length) {
          const backup = this.fromBackup(file);
          if (backup === undefined) throw err;
          this.log(`${path.basename(file)} tomado (${err.code}): se leyó el .bak`);
          this.issues.push({ name: path.basename(file, '.json'), kind: 'busy', code: err.code });
          return backup;
        }
        sleepSync(RETRY_DELAYS[attempt]);
      }
    }
    try {
      return JSON.parse(text);
    } catch {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const aside = `${file}.corrupt-${stamp}`;
      try { fs.renameSync(file, aside); } catch { /* si no se puede apartar, queda donde está */ }
      this.log(`documento roto, apartado en ${path.basename(aside)}`);
      const backup = this.fromBackup(file);
      const name = path.basename(file, '.json');
      // (quien abre la app tiene que poder enterarse: ver `issues`)
      if (backup === undefined) {
        this.issues.push({ name, kind: 'lost', aside: path.basename(aside) });
        return undefined;
      }
      this.log(`se recuperó desde ${path.basename(file)}.bak`);
      this.issues.push({ name, kind: 'backup', aside: path.basename(aside) });
      return backup;
    }
  }

  /** El .bak de un documento, o undefined si no está o tampoco se lee. */
  fromBackup(file) {
    try { return JSON.parse(readFile(`${file}.bak`)); } catch { return undefined; }
  }

  /** Guarda un documento. Devuelve una promesa que se cumple cuando está en disco. */
  write(name, value) {
    const file = this.file(name);
    const json = JSON.stringify(value, null, 2);
    if (json === undefined) throw new Error(`[rad] el documento "${name}" no se puede guardar como JSON`);
    this.cache.set(name, JSON.parse(json));
    clearTimeout(this.pending.get(name)?.timer);
    return new Promise((resolve, reject) => {
      const prev = this.pending.get(name);
      const waiters = prev ? prev.waiters : [];
      waiters.push({ resolve, reject });
      const timer = setTimeout(() => this.flush(name), this.debounceMs);
      this.pending.set(name, { timer, file, waiters });
    });
  }

  /** Baja ya lo pendiente de un documento, en la cola de ese documento. */
  flush(name) {
    const job = this.pending.get(name);
    if (!job) return this.queues.get(name) ?? Promise.resolve();
    clearTimeout(job.timer);
    this.pending.delete(name);
    const json = JSON.stringify(this.cache.get(name), null, 2);
    const run = (this.queues.get(name) ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.writeAtomic(job.file, json));
    this.queues.set(name, run);
    run.then(
      () => job.waiters.forEach((w) => w.resolve()),
      (err) => {
        this.log(`no se pudo guardar ${name}: ${err.message}`);
        job.waiters.forEach((w) => w.reject(err));
        // Lo que no entró no se pierde (auditoría de BlackCode del 09/12/2026,
        // DAT-3): un antivirus, OneDrive o el indexador con el archivo tomado
        // más de ~450 ms tiraba el guardado, y al cerrar no se reintentaba. Queda
        // pendiente (lo último de la caché) y se reintenta solo; después del
        // último intento queda igual pendiente, sin reloj, para el cierre. Si ya
        // hay un guardado más nuevo en espera, o el documento se borró, no hace falta.
        if (this.pending.has(name) || this.cache.get(name) === undefined) return;
        const intentos = (job.intentos ?? 0) + 1;
        const timer = intentos <= RETRY_LATER_TRIES ? setTimeout(() => this.flush(name).catch(() => {}), RETRY_LATER_MS) : null;
        timer?.unref?.();
        if (!timer && intentos === RETRY_LATER_TRIES + 1) this.onFailed(name, err);
        this.pending.set(name, { timer, file: job.file, waiters: [], intentos });
      },
    );
    return run;
  }

  /**
   * Borra un documento: el archivo y su .bak. Lo que estaba pendiente de
   * guardarse ya no se escribe, y el borrado va en la cola del documento:
   * una escritura que venía en vuelo termina antes, así que no lo resucita.
   */
  remove(name) {
    const file = this.file(name);
    const job = this.pending.get(name);
    if (job) {
      clearTimeout(job.timer);
      this.pending.delete(name);
      job.waiters.forEach((w) => w.resolve());
    }
    this.cache.set(name, undefined);
    const run = (this.queues.get(name) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        // El mismo archivo tomado un instante que frena al rename: se reintenta.
        for (const f of [file, `${file}.bak`]) await fs.promises.rm(f, { force: true, maxRetries: RETRY_DELAYS.length, retryDelay: RETRY_DELAYS[0] });
      });
    this.queues.set(name, run);
    run.catch((err) => this.log(`no se pudo borrar ${name}: ${err.message}`));
    return run;
  }

  async flushAll() {
    // Todos hasta el final: con Promise.all, uno que fallaba dejaba a los otros
    // escribiendo mientras la app ya se cerraba.
    const r = await Promise.allSettled([...this.pending.keys()].map((n) => this.flush(n)));
    await Promise.allSettled([...this.queues.values()]);
    const mal = r.find((x) => x.status === 'rejected');
    if (mal) throw mal.reason;
  }

  async writeAtomic(file, json) {
    const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
    const handle = await fs.promises.open(tmp, 'w');
    try {
      await handle.writeFile(json, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    try { await fs.promises.copyFile(file, `${file}.bak`); } catch (err) { if (err.code !== 'ENOENT') this.log(`sin .bak: ${err.message}`); }
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.promises.rename(tmp, file);
        return;
      } catch (err) {
        if (!RETRY_CODES.has(err.code) || attempt >= RETRY_DELAYS.length) {
          await fs.promises.unlink(tmp).catch(() => {});
          throw err;
        }
        await sleep(RETRY_DELAYS[attempt]);
      }
    }
  }
}

// Adoptar los datos de otra carpeta: una app que cambió de nombre estrena
// carpeta, y sin esto arrancaría de cero. Si la nueva todavía no existe y la
// vieja sí, se copia entera. Va a un temporal y se renombra al final: o
// queda completa o no queda (una copia a medias no se tomaría nunca más por
// buena ni se reintentaría). No pisa nada y no borra la vieja.
// `skip(ruta)` deja afuera lo que no sirve copiar (un caché, un entorno que
// lleva rutas absolutas adentro): recibe cada ruta de la carpeta vieja.
function adopt(oldDir, newDir, { skip = null } = {}) {
  if (fs.existsSync(newDir) || !fs.existsSync(oldDir)) return false;
  const tmp = `${newDir}.adopt-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(newDir), { recursive: true });
  try {
    fs.cpSync(oldDir, tmp, { recursive: true, filter: (src) => !src.endsWith('.tmp') && !(typeof skip === 'function' && src !== oldDir && skip(src)) });
    fs.renameSync(tmp, newDir);
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw err;
  }
  return true;
}

// Lo que una app cifró con safeStorage en su carpeta vieja no se lee desde la
// nueva: Chromium cifra con una clave maestra que vive en el «Local State» de
// la carpeta de usuario, y la nueva estrena la suya. Copiando ese archivo
// ANTES de que Chromium lo cree (o sea, antes de app ready), la app nueva
// arranca con la misma clave y lo cifrado se sigue leyendo. Solo si la nueva
// todavía no tiene uno: nunca pisa una clave que ya está en uso.
const LOCAL_STATE = 'Local State';
function adoptSecrets(oldUserDir, newUserDir) {
  const from = path.join(oldUserDir, LOCAL_STATE);
  const to = path.join(newUserDir, LOCAL_STATE);
  if (!fs.existsSync(from) || fs.existsSync(to)) return false;
  fs.mkdirSync(newUserDir, { recursive: true });
  const tmp = `${to}.adopt-${process.pid}`;
  try {
    fs.copyFileSync(from, tmp);
    fs.renameSync(tmp, to);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return true;
}

module.exports = { Store, NAME, adopt, adoptSecrets, setReadFile };
