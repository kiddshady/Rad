'use strict';
// La página escondida con la que las tools abren PDF, imágenes y cuadros de
// video (renderer/ojos.js hace el trabajo). Es una WebContentsView que no se
// cuelga de ninguna ventana, y no una ventana: con una ventana más, cerrar la
// app no la cerraría, y lo que la app les manda a sus ventanas (los chats)
// también le llegaría a ella.
//
// Se abre con el primer pedido y se cierra sola cuando no se usa. Un archivo
// que la cuelga o la tira falla su pedido; el siguiente abre otra.

const path = require('node:path');

const PLAZO_MS = 90 * 1000;
const OCIO_MS = 60 * 1000;

function crear({ electron = require('electron'), url = 'rad://app/ojos.html', plazoMs = PLAZO_MS, ocioMs = OCIO_MS } = {}) {
  let actual = null; // { view, puerto, esperan: Map, listo }
  let serie = 0;
  let reloj = null;

  function cerrar(motivo = 'it was closed') {
    clearTimeout(reloj);
    const o = actual;
    actual = null;
    if (!o) return;
    const err = new Error(`the file reader stopped: ${motivo}`);
    o.fallo(err);
    for (const p of o.esperan.values()) p.reject(err);
    o.esperan.clear();
    try { o.puerto.close(); } catch { /* ya estaba cerrado */ }
    try { o.view.webContents?.close(); } catch { /* ya no está */ }
  }

  function abrir() {
    if (actual) return actual;
    const view = new electron.WebContentsView({
      webPreferences: { preload: path.join(__dirname, 'ojos-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
    });
    const { port1, port2 } = new electron.MessageChannelMain();
    const o = { view, puerto: port1, esperan: new Map(), listo: null, fallo: () => {} };
    let llego;
    o.listo = new Promise((resolve, reject) => { llego = resolve; o.fallo = reject; });
    o.listo.catch(() => { /* lo cuenta cada pedido */ });
    port1.on('message', ({ data }) => {
      if (data.listo) { llego(); return; }
      const p = o.esperan.get(data.n);
      if (!p) return;
      o.esperan.delete(data.n);
      if (data.error !== undefined) p.reject(new Error(data.error)); else p.resolve(data.ok);
    });
    port1.start();
    const wc = view.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    const cae = (motivo) => { if (actual === o) cerrar(motivo); };
    wc.on('render-process-gone', (_e, d) => cae(d?.reason || 'it crashed'));
    actual = o;
    wc.loadURL(url).then(() => wc.postMessage('ojos:puerto', null, [port2])).catch((err) => cae(err.message));
    return o;
  }

  /** Un pedido a la página. `signal` lo suelta (Stop): la página se cierra,
   *  que es la única forma de frenar lo que esté haciendo. */
  async function pedir(que, datos, { signal = null } = {}) {
    if (signal?.aborted) throw new Error('stopped');
    clearTimeout(reloj);
    const o = abrir();
    const n = ++serie;
    let plazo = null;
    const soltar = () => { if (actual === o) cerrar('stopped'); };
    signal?.addEventListener('abort', soltar, { once: true });
    try {
      return await new Promise((resolve, reject) => {
        o.esperan.set(n, { resolve, reject });
        plazo = setTimeout(() => { if (actual === o) cerrar(`it took more than ${Math.round(plazoMs / 1000)} seconds`); }, plazoMs);
        o.listo.then(() => o.puerto.postMessage({ n, que, ...datos })).catch(reject);
      });
    } finally {
      clearTimeout(plazo);
      signal?.removeEventListener('abort', soltar);
      if (actual && !actual.esperan.size) {
        clearTimeout(reloj);
        reloj = setTimeout(() => { if (!actual?.esperan.size) cerrar(); }, ocioMs);
        reloj.unref?.();
      }
    }
  }

  return { pedir, cerrar };
}

module.exports = { crear };
