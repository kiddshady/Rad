'use strict';

// Si se cae la interfaz, vuelve sola.
//
// El renderer es un proceso aparte y se puede caer (memoria, GPU, un bug de
// Chromium). Sin nadie escuchando, la ventana quedaba en blanco hasta cerrar la
// app. Lo guardado vive en el main, así que recargar alcanza. Con tope: si se
// cae más de MAX veces en POR_MS, algo la tira apenas arranca y recargar sería
// un bucle. (La idea es de src/recover.cjs, de Opal.)

const MAX = 3;
const POR_MS = 60_000;
const DEMORA_MS = 300;

function mantenerViva(win, { max = MAX, por = POR_MS, demora = DEMORA_MS, log = console.error } = {}) {
  let caidas = [];
  win.webContents.on('render-process-gone', (_e, d) => {
    // cerrar la ventana también termina el proceso: eso no es una caída
    if (d?.reason === 'clean-exit') return;
    const ahora = Date.now();
    caidas = caidas.filter((t) => ahora - t < por);
    caidas.push(ahora);
    if (caidas.length > max) { log(`[rad] la interfaz se cayó ${caidas.length} veces seguidas: no se recarga más`); return; }
    log(`[rad] la interfaz se cayó (${d?.reason}): se recarga`);
    setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, demora);
  });
}

module.exports = { mantenerViva, MAX };
