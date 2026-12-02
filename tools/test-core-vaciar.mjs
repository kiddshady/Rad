// Test de lo que baja al disco antes de salir (packages/core/main/vaciar.cjs y
// el lado del preload), con un Electron de mentira. Uso: node tools/test-core-vaciar.mjs
//
// Antes de la 1.38.0 de BlackCode, lo que esperaba en el renderer (una nota a
// 700 ms de la última tecla, un campo a 400) se perdía al hacer Quit, al
// reiniciar para actualizar o al apagar Windows: el main solo bajaba SU store.
// Ahora el main les pide a las ventanas que suelten lo suyo y las espera, con
// un tope.

import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.join(ROOT, 'packages', 'core');

const failures = [];
let hechas = 0;
const ok = (name, cond, extra = '') => { hechas++; if (!cond) failures.push(`${name}${extra ? `  → ${extra}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- el Electron de mentira ----------
const ipcMain = new EventEmitter();
const ipcRenderer = new EventEmitter();
const enviadosRenderer = [];
ipcRenderer.send = (canal, ...args) => enviadosRenderer.push([canal, ...args]);
ipcRenderer.invoke = async () => null;
let expuesto = null;
let ventanas = [];
const electron = {
  ipcMain,
  ipcRenderer,
  BrowserWindow: { getAllWindows: () => ventanas },
  contextBridge: { exposeInMainWorld: (_n, api) => { expuesto = api; } },
};
const cargarOriginal = Module._load;
Module._load = function (pedido, ...resto) { return pedido === 'electron' ? electron : cargarOriginal.call(this, pedido, ...resto); };

const { vaciarVentanas, vaciarTodo } = require(path.join(CORE, 'main', 'vaciar.cjs'));

/** Una ventana que contesta `rad:flush` a los `ms` (o nunca, con null), anotando en `orden`. */
function ventana(nombre, ms, orden, { tokenMalo = false, destruida = false } = {}) {
  return {
    isDestroyed: () => destruida,
    webContents: {
      isDestroyed: () => false,
      send: (canal, token) => {
        if (canal !== 'rad:flush' || ms === null) return;
        setTimeout(() => { orden.push(nombre); ipcMain.emit('rad:flushed', {}, tokenMalo ? token + 1000 : token); }, ms);
      },
    },
  };
}

// ---------- el main: pedir y esperar ----------
{
  const orden = [];
  ventanas = [ventana('A', 40, orden), ventana('B', 80, orden)];
  const store = { flushAll: async () => { orden.push('store'); } };
  const t0 = Date.now();
  await vaciarTodo(store, 1500);
  const ms = Date.now() - t0;
  ok('las ventanas sueltan lo suyo ANTES de bajar el store', orden.join() === 'A,B,store', orden.join());
  ok('  y no se espera el tope si contestaron todas', ms < 600, `${ms} ms`);
  ok('  no queda nadie escuchando', ipcMain.listenerCount('rad:flushed') === 0, String(ipcMain.listenerCount('rad:flushed')));
}
{
  const orden = [];
  ventanas = [ventana('A', 20, orden), ventana('colgada', null, orden)];
  const store = { flushAll: async () => { orden.push('store'); } };
  const t0 = Date.now();
  await vaciarTodo(store, 300);
  const ms = Date.now() - t0;
  ok('una ventana colgada no traba la salida: se corta al tope', ms >= 280 && ms < 1200, `${ms} ms`);
  ok('  y el store baja igual', orden.join() === 'A,store', orden.join());
  ok('  no queda nadie escuchando', ipcMain.listenerCount('rad:flushed') === 0);
}
{
  const orden = [];
  ventanas = [ventana('ajena', 20, orden, { tokenMalo: true })];
  const t0 = Date.now();
  await vaciarVentanas(250);
  ok('una respuesta con otro número no cuenta como la suya', Date.now() - t0 >= 230, `${Date.now() - t0} ms`);
}
{
  ventanas = [ventana('ida', 10, [], { destruida: true })];
  const t0 = Date.now();
  await vaciarTodo(null, 2000);
  ok('una ventana destruida no se espera, y sin store no rompe', Date.now() - t0 < 200, `${Date.now() - t0} ms`);
}
{
  ventanas = [];
  let tiro = null;
  try { await vaciarTodo({ flushAll: async () => { throw new Error('disco lleno'); } }); } catch (err) { tiro = err; }
  ok('un store que falla al bajar no hace fallar la salida', tiro === null, String(tiro));
}

// ---------- el preload: contesta siempre ----------
require(path.join(CORE, 'preload', 'index.cjs'));
ok('el preload expone rad.store.onFlush', typeof expuesto?.store?.onFlush === 'function');
{
  enviadosRenderer.length = 0;
  ipcRenderer.emit('rad:flush', {}, 7);
  await sleep(10);
  ok('sin nadie que vacíe, contesta enseguida (la salida no espera el tope)', JSON.stringify(enviadosRenderer) === JSON.stringify([['rad:flushed', 7]]), JSON.stringify(enviadosRenderer));
}
{
  enviadosRenderer.length = 0;
  let listo = false;
  expuesto.store.onFlush(async () => { await sleep(40); listo = true; });
  ipcRenderer.emit('rad:flush', {}, 8);
  await sleep(10);
  ok('con quien vacíe, espera a que termine antes de contestar', enviadosRenderer.length === 0 && !listo);
  await sleep(80);
  ok('  y después contesta con su número', listo && JSON.stringify(enviadosRenderer) === JSON.stringify([['rad:flushed', 8]]), JSON.stringify(enviadosRenderer));
}
{
  enviadosRenderer.length = 0;
  expuesto.store.onFlush(() => { throw new Error('se rompió'); });
  ipcRenderer.emit('rad:flush', {}, 9);
  await sleep(20);
  ok('si lo que vacía tira, contesta igual', JSON.stringify(enviadosRenderer) === JSON.stringify([['rad:flushed', 9]]), JSON.stringify(enviadosRenderer));
}

// ---------- el cableado: los tres caminos de salida ----------
{
  const index = fs.readFileSync(path.join(CORE, 'main', 'index.cjs'), 'utf8');
  const updater = fs.readFileSync(path.join(CORE, 'main', 'updater.cjs'), 'utf8');
  const updates = fs.readFileSync(path.join(CORE, 'renderer', 'updates.js'), 'utf8');
  ok('Quit: before-quit vacía las ventanas y el store', /app\.on\('before-quit'[\s\S]{0,200}vaciarTodo\(store\)/.test(index));
  ok('Windows cerrando la sesión: session-end también', index.includes("win.on('session-end', () => { vaciarTodo(store).catch(() => {}); });"));
  ok('«Reiniciar» del actualizador: vacía ANTES de quitAndInstall (que cierra las ventanas sin before-quit)',
    /vaciarTodo\(theStore\)\.finally\(\(\) => \{\s*require\('\.\/tray\.cjs'\)\.allowQuit\(\);\s*updater\.quitAndInstall\(/.test(updater) && updater.includes('updater.setup') === false && index.includes('updater.setup({ enabled: options.updates !== false, store: getStore() });'));
  ok('el aviso de versión deja que la app frene el reinicio (beforeInstall)', updates.includes('if (beforeInstall && (await beforeInstall()) === false)') && updates.indexOf('beforeInstall()') < updates.indexOf('api.install()', updates.indexOf('beforeInstall()')));
}

Module._load = cargarOriginal;
if (failures.length) {
  console.error(`test-core-vaciar: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-core-vaciar: ok (${hechas} comprobaciones: pedirles a las ventanas antes del store, el tope con una colgada, el número de cada pedido, la ventana destruida, el store que falla, el preload que contesta siempre y espera, y los tres caminos de salida)`);
process.exit(0);
