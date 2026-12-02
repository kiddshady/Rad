'use strict';

// Antes de salir, lo que las ventanas tienen pendiente baja al disco.
//
// El store del main junta los guardados y flushAll() los baja al cerrar. Pero
// una app también espera en el renderer (una nota se guarda 700 ms después de
// la última tecla, un campo a los 400): eso todavía no llegó al main, y al
// cerrar la ventana se perdía (auditoría del 02/12/2026). Antes de flushAll se
// les pide a las ventanas que suelten lo suyo (`rad:flush`, ver onFlush en
// renderer/store.js) y se espera a que contesten, con un tope: una ventana
// colgada no puede trabar la salida.
//
// Lo usan los tres caminos de salida: Quit (before-quit), «Reiniciar» del
// actualizador (quitAndInstall cierra las ventanas ANTES de before-quit, así
// que se vacía antes de llamarlo) y Windows cerrando la sesión (session-end).

const { BrowserWindow, ipcMain } = require('electron');

const TOPE_MS = 2000;
let serie = 0;

/** Les pide a todas las ventanas que bajen lo pendiente. Se cumple cuando
 *  contestaron todas, o al tope. Nunca falla. */
function vaciarVentanas(tope = TOPE_MS) {
  const ventanas = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && !w.webContents.isDestroyed());
  return Promise.all(ventanas.map((w) => new Promise((resolve) => {
    const token = ++serie;
    let reloj = null;
    const fin = () => { clearTimeout(reloj); ipcMain.removeListener('rad:flushed', listo); resolve(); };
    const listo = (_e, t) => { if (t === token) fin(); };
    ipcMain.on('rad:flushed', listo);
    reloj = setTimeout(fin, tope);
    try { w.webContents.send('rad:flush', token); } catch { fin(); }
  })));
}

/** Ventanas y después el store: lo que hace falta antes de que el proceso termine. */
async function vaciarTodo(store, tope = TOPE_MS) {
  await vaciarVentanas(tope);
  if (store) await store.flushAll().catch(() => {});
}

module.exports = { vaciarVentanas, vaciarTodo, TOPE_MS };
