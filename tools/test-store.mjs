// Test del guardado (packages/core/main/store.cjs), con node pelado y una
// carpeta descartable. Uso: node tools/test-store.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { Store, adopt, adoptSecrets, setReadFile } = require(path.join(ROOT, 'packages', 'core', 'main', 'store.cjs'));

const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rad-store-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const leftovers = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'));
const onDisk = (dir, name) => {
  try { return JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')); } catch { return {}; }
};

// 1. Doscientos guardados seguidos, sin esperar: queda el último y no
//    sobra ningún temporal.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 0 });
  const all = [];
  for (let i = 0; i < 200; i++) {
    all.push(s.write('notas', { n: i }));
    if (i % 17 === 0) s.flush('notas'); // que se solapen escrituras de verdad
  }
  await Promise.all(all);
  await s.flushAll();
  check(onDisk(dir, 'notas').n === 199, `ráfaga: en disco quedó ${onDisk(dir, 'notas').n}, se esperaba 199`);
  check(leftovers(dir).length === 0, `ráfaga: sobraron temporales: ${leftovers(dir).join(', ')}`);
  check(s.read('notas').n === 199, 'ráfaga: la caché no tiene el último valor');
}

// 2. Un principal roto con .bak bueno: se recupera del .bak y el roto se
//    aparta, no se pisa.
{
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'ajustes.json'), '{ "tema": ', 'utf8');
  fs.writeFileSync(path.join(dir, 'ajustes.json.bak'), '{ "tema": "classic" }', 'utf8');
  const logs = [];
  const s = new Store(dir, { log: (m) => logs.push(m) });
  check(s.read('ajustes')?.tema === 'classic', 'roto con .bak: no se recuperó del .bak');
  check(fs.readdirSync(dir).some((f) => f.startsWith('ajustes.json.corrupt-')), 'roto con .bak: el archivo roto no quedó apartado');
}

// 3. Roto y sin .bak: undefined (la app pone sus valores por defecto) y el
//    roto se conserva.
{
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'x.json'), 'no es json', 'utf8');
  const s = new Store(dir);
  check(s.read('x') === undefined, 'roto sin .bak: no devolvió undefined');
  check(fs.readdirSync(dir).some((f) => f.startsWith('x.json.corrupt-')), 'roto sin .bak: se perdió el archivo roto');
}

// 4. Cada guardado deja el anterior en .bak.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 0 });
  await s.write('doc', { v: 1 });
  await s.write('doc', { v: 2 });
  check(JSON.parse(fs.readFileSync(path.join(dir, 'doc.json.bak'), 'utf8')).v === 1, '.bak: no tiene la versión anterior');
}

// 5. El rename de Windows que falla un rato (EPERM) se reintenta y llega.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 0 });
  const real = fs.promises.rename;
  let fails = 2;
  fs.promises.rename = async (...args) => {
    if (fails-- > 0) { const e = new Error('tomado'); e.code = 'EPERM'; throw e; }
    return real(...args);
  };
  try {
    await s.write('lock', { ok: true });
  } catch (err) {
    check(false, `EPERM: el guardado falló en vez de reintentar: ${err.message}`);
  } finally {
    fs.promises.rename = real;
  }
  check(onDisk(dir, 'lock').ok === true, 'EPERM: no llegó al disco después de reintentar');
  check(leftovers(dir).length === 0, 'EPERM: sobró el temporal');
}

// 6. Si el rename no se libera nunca, el guardado falla (no miente) y no
//    deja el temporal tirado.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 0, log: () => {} });
  const real = fs.promises.rename;
  fs.promises.rename = async () => { const e = new Error('tomado'); e.code = 'EBUSY'; throw e; };
  let failed = false;
  try { await s.write('pegado', { a: 1 }); } catch { failed = true; } finally { fs.promises.rename = real; }
  check(failed, 'EBUSY eterno: el guardado dijo que anduvo');
  check(leftovers(dir).length === 0, 'EBUSY eterno: quedó el temporal tirado');
}

// 6b. Tomado más que los reintentos y después liberado (DAT-3, 09/12/2026):
//     el guardado avisa que falló, pero lo último no se pierde: se reintenta
//     solo, y al cerrar (flushAll) va sí o sí.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 0, log: () => {} });
  const real = fs.promises.rename;
  let tomado = true;
  fs.promises.rename = async (...a) => { if (tomado) { const e = new Error('tomado'); e.code = 'EBUSY'; throw e; } return real(...a); };
  try {
    let failed = false;
    try { await s.write('tomado', { v: 1 }); } catch { failed = true; }
    check(failed, 'DAT-3: el guardado tomado dijo que anduvo');
    check(s.pending.has('tomado') && s.pending.get('tomado').timer, 'DAT-3: lo que no entró no quedó pendiente con su reintento');
    tomado = false;
    await sleep(2300);
    await (s.queues.get('tomado') ?? Promise.resolve()).catch(() => {});
    check(onDisk(dir, 'tomado').v === 1, 'DAT-3: al liberarse, el reintento solo no lo escribió');
    check(!s.pending.has('tomado'), 'DAT-3: después de entrar siguió pendiente');
    // y al cerrar: tomado de nuevo, falla, se libera, flushAll lo baja
    tomado = true;
    try { await s.write('tomado', { v: 2 }); } catch { /* falla: está tomado */ }
    tomado = false;
    await s.flushAll();
    check(onDisk(dir, 'tomado').v === 2, 'DAT-3: al cerrar no se bajó lo que había fallado');
    // un documento borrado no se reintenta
    tomado = true;
    try { await s.write('borrado', { v: 1 }); } catch { /* tomado */ }
    tomado = false;
    await s.remove('borrado');
    await s.flushAll();
    check(!fs.existsSync(path.join(dir, 'borrado.json')), 'DAT-3: un documento borrado volvió por el reintento');
  } finally { fs.promises.rename = real; }
  check(leftovers(dir).length === 0, 'DAT-3: quedó un temporal tirado');
}

// 6c. Uno que falla al cerrar no deja a los otros a medio escribir, y el que se
//     quedó sin reintentos se avisa una sola vez.
{
  const dir = fresh();
  const avisos = [];
  const s = new Store(dir, { debounceMs: 5000, log: () => {}, onFailed: (n) => avisos.push(n) });
  const real = s.writeAtomic.bind(s);
  let lento = false;
  s.writeAtomic = async (file, json) => {
    if (file.includes('roto')) throw new Error('disco lleno');
    await sleep(150);
    lento = true;
    return real(file, json);
  };
  s.write('roto', { v: 1 }).catch(() => {});
  s.write('sano', { v: 1 }).catch(() => {});
  let tiro = false;
  try { await s.flushAll(); } catch { tiro = true; }
  check(tiro, 'flushAll: el que falló no se informó');
  check(lento && onDisk(dir, 'sano').v === 1, 'flushAll: no esperó al que sí se podía guardar');
  check(avisos.length === 0, 'onFailed: avisó cuando todavía quedaban reintentos');
  for (let i = 0; i < 8; i++) {
    clearTimeout(s.pending.get('roto')?.timer);
    await s.flush('roto')?.catch(() => {});
  }
  check(avisos.join() === 'roto', `onFailed: tenía que avisar una vez, avisó ${avisos.length}`);
}

// 7. Nombres: nada de rutas.
{
  const s = new Store(fresh());
  for (const bad of ['../fuera', 'a/b', 'Mayus', '', 'con espacio']) {
    let threw = false;
    try { s.read(bad); } catch { threw = true; }
    check(threw, `nombre inválido aceptado: ${JSON.stringify(bad)}`);
  }
}

// 8. Adoptar los datos de la carpeta vieja (una app que cambió de nombre):
//    se copia entera si la nueva no existe, sin temporales; no pisa una que
//    ya existe, no borra la vieja y sin vieja no inventa nada.
{
  const base = fresh();
  const old = path.join(base, 'Vieja', 'data');
  const now = path.join(base, 'Nueva', 'data');
  const s = new Store(old, { debounceMs: 0 });
  await s.write('ajustes', { piel: 'mono' });
  await s.flushAll();
  fs.writeFileSync(path.join(old, 'ajustes.json.7.tmp'), 'a medias');
  check(adopt(old, now) === true, 'adoptar: no adoptó una carpeta que existía');
  check(onDisk(now, 'ajustes').piel === 'mono', 'adoptar: el documento no llegó a la carpeta nueva');
  check(leftovers(now).length === 0, 'adoptar: se trajo un temporal');
  check(fs.readdirSync(path.dirname(now)).join() === 'data', `adoptar: quedó algo más al lado: ${fs.readdirSync(path.dirname(now)).join(', ')}`);
  check(onDisk(old, 'ajustes').piel === 'mono', 'adoptar: tocó la carpeta vieja');
  const s2 = new Store(now, { debounceMs: 0 });
  await s2.write('ajustes', { piel: 'glass' });
  await s2.flushAll();
  check(adopt(old, now) === false, 'adoptar: volvió a adoptar sobre una carpeta que ya existía');
  check(onDisk(now, 'ajustes').piel === 'glass', 'adoptar: pisó los datos nuevos con los viejos');
  // Con `skip`, lo que no sirve copiar se queda (un caché, un entorno): la
  // carpeta que se adopta no se saltea a sí misma.
  {
    const de = path.join(base, 'ViejaTools', 'tools');
    const a = path.join(base, 'NuevaTools', 'tools');
    fs.mkdirSync(path.join(de, 'code-workspace', '.venv', 'Scripts'), { recursive: true });
    fs.mkdirSync(path.join(de, 'Cache'), { recursive: true });
    fs.writeFileSync(path.join(de, 'canvas.db'), 'base');
    fs.writeFileSync(path.join(de, 'code-workspace', 'out.txt'), 'hola');
    fs.writeFileSync(path.join(de, 'code-workspace', '.venv', 'Scripts', 'python.exe'), 'x');
    fs.writeFileSync(path.join(de, 'Cache', 'data_0'), 'x');
    const fuera = new Set(['.venv', 'Cache']);
    check(adopt(de, a, { skip: (ruta) => fuera.has(path.basename(ruta)) }) === true, 'adoptar con skip: no adoptó');
    check(fs.readFileSync(path.join(a, 'canvas.db'), 'utf8') === 'base' && fs.readFileSync(path.join(a, 'code-workspace', 'out.txt'), 'utf8') === 'hola', 'adoptar con skip: no llegó lo que sí viaja');
    check(!fs.existsSync(path.join(a, 'code-workspace', '.venv')) && !fs.existsSync(path.join(a, 'Cache')), 'adoptar con skip: se trajo lo que había que saltear');
    check(fs.existsSync(path.join(de, 'code-workspace', '.venv', 'Scripts', 'python.exe')), 'adoptar con skip: tocó la carpeta vieja');
    // una carpeta que se llama como lo salteado se adopta igual: skip mira lo de adentro
    const cache = path.join(base, 'ViejaTools', 'Cache');
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, 'x'), '1');
    check(adopt(cache, path.join(base, 'NuevaTools', 'Cache'), { skip: (ruta) => fuera.has(path.basename(ruta)) }) === true && fs.existsSync(path.join(base, 'NuevaTools', 'Cache', 'x')), 'adoptar con skip: salteó la propia carpeta pedida');
  }
  const nada = path.join(base, 'Otra', 'data');
  check(adopt(path.join(base, 'NoExiste', 'data'), nada) === false && !fs.existsSync(nada), 'adoptar: sin carpeta vieja creó algo');

  // La clave de lo cifrado (el «Local State» de la carpeta de usuario) viaja
  // una sola vez, y nunca pisa la que ya tenga la carpeta nueva.
  const vieja = path.join(base, 'Vieja');
  const nueva = path.join(base, 'Nueva');
  check(adoptSecrets(vieja, nueva) === false && !fs.existsSync(path.join(nueva, 'Local State')), 'adoptar la clave: sin clave vieja creó una');
  fs.writeFileSync(path.join(vieja, 'Local State'), '{"os_crypt":"clave-vieja"}');
  check(adoptSecrets(vieja, nueva) === true, 'adoptar la clave: no la trajo');
  check(fs.readFileSync(path.join(nueva, 'Local State'), 'utf8') === '{"os_crypt":"clave-vieja"}', 'adoptar la clave: llegó distinta');
  check(fs.readdirSync(nueva).sort().join() === 'Local State,data', `adoptar la clave: quedó algo más en la carpeta: ${fs.readdirSync(nueva).join(', ')}`);
  fs.writeFileSync(path.join(nueva, 'Local State'), '{"os_crypt":"clave-nueva"}');
  check(adoptSecrets(vieja, nueva) === false, 'adoptar la clave: volvió a traerla sobre una que ya estaba');
  check(fs.readFileSync(path.join(nueva, 'Local State'), 'utf8') === '{"os_crypt":"clave-nueva"}', 'adoptar la clave: pisó la clave de la carpeta nueva');
}

// 9. Borrar un documento: se van el archivo y su .bak, leerlo da undefined,
//    un guardado que estaba pendiente no lo resucita, uno que venía en vuelo
//    tampoco, y después se puede volver a crear.
{
  const dir = fresh();
  const s = new Store(dir, { debounceMs: 20 });
  await s.write('chat', { v: 1 });
  await s.write('chat', { v: 2 });
  const pendiente = s.write('chat', { v: 3 }); // todavía en el debounce
  await s.remove('chat');
  await pendiente;
  await sleep(60);
  const quedan = () => fs.readdirSync(dir).filter((f) => f.startsWith('chat'));
  check(quedan().length === 0, `borrar: quedaron archivos: ${quedan().join(', ')}`);
  check(s.read('chat') === undefined, 'borrar: leerlo después no dio undefined');

  const enVuelo = s.write('chat', { v: 4 });
  s.flush('chat'); // ya salió a escribirse
  await s.remove('chat');
  await enVuelo.catch(() => {});
  await s.flushAll();
  check(quedan().length === 0, `borrar con una escritura en vuelo: quedaron archivos: ${quedan().join(', ')}`);

  await s.write('chat', { v: 5 });
  await s.flushAll();
  check(onDisk(dir, 'chat').v === 5, 'borrar: no se pudo volver a crear el documento');
  let threw = false;
  try { s.remove('../fuera'); } catch { threw = true; }
  check(threw, 'borrar: aceptó un nombre inválido');
}

// 9. (auditoría del 02/12/2026) Un documento TOMADO al leer (EBUSY/EPERM, un
//    antivirus): se reintenta; si sigue tomado, se lee el .bak y se anota. Antes
//    el read tiraba y la interfaz no montaba.
{
  const dir = fresh();
  const file = path.join(dir, 'agentes.json');
  fs.writeFileSync(file, JSON.stringify({ v: 'principal' }));
  fs.writeFileSync(`${file}.bak`, JSON.stringify({ v: 'bak' }));
  const tomado = (veces) => {
    let n = 0;
    return (f) => {
      if (f === file && n++ < veces) { const e = new Error('EBUSY: resource busy or locked'); e.code = 'EBUSY'; throw e; }
      return fs.readFileSync(f, 'utf8');
    };
  };
  let antes = setReadFile(tomado(2));
  const s1 = new Store(dir);
  let v1; let tiro = null;
  try { v1 = s1.read('agentes'); } catch (err) { tiro = err; }
  setReadFile(antes);
  check(!tiro && v1?.v === 'principal', `tomado un instante: se tenía que reintentar y leer el principal (${tiro?.code ?? JSON.stringify(v1)})`);
  check(s1.issues.length === 0, 'tomado un instante: no hay nada que contar');

  antes = setReadFile(tomado(99));
  const s2 = new Store(dir);
  const t0 = Date.now();
  try { v1 = s2.read('agentes'); tiro = null; } catch (err) { tiro = err; }
  setReadFile(antes);
  check(!tiro && v1?.v === 'bak', `tomado siempre: se tenía que leer el .bak en vez de tirar (${tiro?.code ?? JSON.stringify(v1)})`);
  check(Date.now() - t0 >= 400, `tomado siempre: no se reintentó con espera (${Date.now() - t0} ms)`);
  check(s2.issues.length === 1 && s2.issues[0].name === 'agentes' && s2.issues[0].kind === 'busy', `tomado siempre: tiene que quedar anotado: ${JSON.stringify(s2.issues)}`);
  check(fs.existsSync(file), 'tomado siempre: el principal no se toca');

  fs.rmSync(`${file}.bak`);
  antes = setReadFile(tomado(99));
  const s3 = new Store(dir);
  try { s3.read('agentes'); tiro = null; } catch (err) { tiro = err; }
  setReadFile(antes);
  check(tiro?.code === 'EBUSY', 'tomado siempre y sin .bak: tiene que tirar (no hay de dónde leer)');

  // otro error (no de «tomado») tira enseguida, como antes
  antes = setReadFile((f) => { const e = new Error('EISDIR'); e.code = 'EISDIR'; throw e; });
  const s4 = new Store(dir);
  try { s4.read('agentes'); tiro = null; } catch (err) { tiro = err; }
  setReadFile(antes);
  check(tiro?.code === 'EISDIR', 'un error que no es de «tomado» no se disfraza');
}

// 10. (auditoría del 02/12/2026) Lo que pasó al leer queda en `issues`: roto
//     con .bak, y roto sin .bak (antes arrancaba vacío sin que nadie se
//     enterara; con agentes.json, un agente nuevo y nada más).
{
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'agentes.json'), '{ roto');
  fs.writeFileSync(path.join(dir, 'agentes.json.bak'), '{ también roto');
  fs.writeFileSync(path.join(dir, 'chats.json'), '{ roto');
  fs.writeFileSync(path.join(dir, 'chats.json.bak'), JSON.stringify({ lista: [1] }));
  const s = new Store(dir);
  check(s.read('agentes') === undefined, 'roto sin .bak: arranca vacío');
  check(s.read('chats')?.lista?.[0] === 1, 'roto con .bak: vuelve del .bak');
  const lost = s.issues.find((i) => i.name === 'agentes');
  const back = s.issues.find((i) => i.name === 'chats');
  check(lost?.kind === 'lost' && /^agentes\.json\.corrupt-/.test(lost.aside) && fs.existsSync(path.join(dir, lost.aside)), `roto sin .bak: tiene que quedar anotado con dónde se apartó: ${JSON.stringify(lost)}`);
  check(back?.kind === 'backup' && /^chats\.json\.corrupt-/.test(back.aside), `roto con .bak: tiene que quedar anotado: ${JSON.stringify(back)}`);
  check(s.issues.length === 2, `issues: ${JSON.stringify(s.issues)}`);
}

// 11. (auditoría del 02/12/2026) openDoc del renderer: un documento guardado
//     como null, o con otra forma que sus defaults, arranca con los defaults
//     (antes la app leía una propiedad de null y no montaba).
{
  const docs = { nulo: null, lista: [1, 2], bien: { a: 2 }, texto: 'hola' };
  const escritos = [];
  let vaciar = null;
  globalThis.window = { rad: { store: { read: async (n) => docs[n], write: (n, v) => escritos.push([n, v]), onFlush: (fn) => { vaciar = fn; } } } };
  const avisos = [];
  const warn = console.warn;
  console.warn = (m) => avisos.push(String(m));
  const { openDoc, onFlush } = await import('../packages/core/renderer/store.js');
  const nulo = await openDoc('nulo', { lista: [] });
  check(Array.isArray(nulo.get()?.lista), `openDoc con null: tenía que arrancar con los defaults (${JSON.stringify(nulo.get())})`);
  check((await openDoc('lista', { lista: [] })).get()?.lista?.length === 0, 'openDoc con una lista donde va un objeto: tenía que arrancar con los defaults');
  check((await openDoc('bien', { a: 1, b: 3 })).get()?.b === 3 && (await openDoc('bien', { a: 1 })).get().a === 2, 'openDoc con un objeto bien: se mezcla con los defaults como siempre');
  check((await openDoc('texto', 'x')).get() === 'hola', 'openDoc con defaults que no son objeto: vale lo guardado');
  check((await openDoc('falta', { z: 1 })).get()?.z === 1, 'openDoc sin documento: los defaults');
  check(avisos.length === 2 && avisos.every((m) => m.includes('forma esperada')), `openDoc: lo que no tenía la forma se avisa en la consola: ${JSON.stringify(avisos)}`);
  check(escritos.length === 0, 'openDoc: abrir no escribe nada');
  console.warn = warn;

  // onFlush: lo que espera en el renderer baja cuando el main lo pide
  const hechos = [];
  const sacar = onFlush(() => new Promise((r) => setTimeout(() => { hechos.push('nota'); r(); }, 30)));
  onFlush(() => { hechos.push('campo'); });
  onFlush(() => { throw new Error('uno que falla no frena a los otros'); });
  check(typeof vaciar === 'function', 'onFlush: tiene que registrarse en el puente (rad.store.onFlush)');
  await vaciar?.();
  check(hechos.sort().join() === 'campo,nota', `onFlush: se tenían que correr todos y esperar las promesas (${hechos.join()})`);
  sacar();
  hechos.length = 0;
  await vaciar?.();
  check(hechos.join() === 'campo', `onFlush: lo que se sacó no corre más (${hechos.join()})`);
  delete globalThis.window;
}

if (failures.length) {
  console.error(`test-store: ${failures.length} falla(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log('test-store: ok (ráfaga, recuperación, .bak, reintentos, nombres, adoptar, borrar, tomado al leer, lo que pasó al leer, openDoc con null y onFlush)');
