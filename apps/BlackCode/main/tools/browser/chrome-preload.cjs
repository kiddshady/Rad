'use strict';

// El preload de las páginas del navegador embebido de BlackCode. Lo registra
// agent-browser.cjs en la partición del panel (registerPreloadScript), no en
// la ventana de la app.
//
// Portado de NeonCode 1.11.3 (browser-chrome-preload.cjs), tal cual estaba
// escrito: de acá para abajo es aquel archivo, con sus comentarios (nombran a
// browser.js, que acá es agent-browser.cjs, y a `window.neon`, el puente de
// aquella app). No se adaptó nada: solo cambió de nombre y de carpeta.
//
// ---------------------------------------------------------------------------
// NeonCode — preload de las páginas del browser compartido: window.chrome.
//
// En Chrome toda página tiene window.chrome con `app`, `csi` y `loadTimes`. En
// Electron está vacío, y eso es lo que mira el login de Google para decir "No
// puedes acceder: este navegador no es seguro". Acá se completa, en el mundo de
// la página y antes de su primer script, con la misma forma que en Chrome.
//
// Es un preload DE SESIÓN (browser.js lo registra en la partición del panel), no
// el de la app: no expone IPC, no nombra a `window.neon`, no hace nada más que
// esto. Copia del de Prism (src/chrome-preload.cjs), que lo probó contra Google.
//
// No toca nada que la página ya tenga: si window.chrome trae algo, se respeta.
//
// Y una segunda cosa, del mismo lado y por el mismo carril: los diálogos de la
// página (alert/confirm/prompt). Un alert() congela el renderer de la página
// hasta que alguien lo conteste, y acá no hay quién: medido en Electron 44, la
// pestaña quedaba muerta —ni lectura ni clicks— hasta recargarla, y el evento
// `-window-dialog` con el que browser.js intentaba descartarlos no llega. Se
// descartan como los descarta Chromium: alert no hace nada, confirm es
// CANCELAR y prompt es null. Cancelar y no aceptar a propósito: un confirm()
// suele ser "¿borrar?" o "¿enviar?", y del otro lado puede estar el modelo
// clickeando; que nada destructivo se confirme solo.

const { contextBridge } = require('electron');

contextBridge.executeInMainWorld({
  func: () => {
    const c = window.chrome || {};
    const nav = () => performance.getEntriesByType('navigation')[0] || {};
    const origin = performance.timeOrigin;

    if (!c.app) {
      c.app = {
        isInstalled: false,
        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        getDetails() { return null; },
        getIsInstalled() { return false; },
        installState(cb) { if (typeof cb === 'function') cb('not_installed'); },
        runningState() { return 'cannot_run'; },
      };
    }
    if (!c.csi) {
      c.csi = function csi() {
        const n = nav();
        return { startE: Math.round(origin), onloadT: Math.round(origin + (n.loadEventEnd || 0)), pageT: performance.now(), tran: 15 };
      };
    }
    if (!c.loadTimes) {
      c.loadTimes = function loadTimes() {
        const n = nav();
        const s = (ms) => (origin + (ms || 0)) / 1000;
        const proto = n.nextHopProtocol || 'http/1.1';
        return {
          requestTime: s(n.requestStart),
          startLoadTime: s(n.startTime),
          commitLoadTime: s(n.responseStart),
          finishDocumentLoadTime: s(n.domContentLoadedEventEnd),
          finishLoadTime: s(n.loadEventEnd),
          firstPaintTime: s(performance.getEntriesByName('first-paint')[0]?.startTime),
          firstPaintAfterLoadTime: 0,
          navigationType: 'Other',
          wasFetchedViaSpdy: proto === 'h2' || proto === 'h3',
          wasNpnNegotiated: proto === 'h2' || proto === 'h3',
          npnNegotiatedProtocol: proto === 'http/1.1' ? 'unknown' : proto,
          wasAlternateProtocolAvailable: false,
          connectionInfo: proto,
        };
      };
    }
    window.chrome = c;
  },
});

contextBridge.executeInMainWorld({
  func: () => {
    window.alert = function alert() {};
    window.confirm = function confirm() { return false; };
    window.prompt = function prompt() { return null; };
  },
});

// ---------------------------------------------------------------------------
// BlackCode (no viene de NeonCode): las scrollbars con estilo de la página
// también son flotantes.
//
// El flag OverlayScrollbar (main.cjs) hace flotante toda scrollbar SIN estilo.
// Una con `::-webkit-scrollbar` (Google Drive y Gmail: carril gris y pulgar
// claro, hasta un cuadrado blanco en la esquina) sigue siendo clásica, con su
// carril. Fran, 30/11/2026: «se ve horrenda».
//
// `scrollbar-width` distinto de `auto` hace que Chromium ignore los
// `::-webkit-scrollbar`, y con `thin` la barra vuelve a ser la flotante, con el
// color que Chromium elige según la página. Pero NO en todas: un CSS para todo
// (probado) mostraría las que la página escondió con `::-webkit-scrollbar {
// display: none }` (carruseles) y les cambiaría el ancho a las que ya eran
// flotantes. Se elige por medida: una flotante, o una escondida, no ocupa
// lugar; solo una con estilo y a la vista tiene carril. A esas, y nada más.
//
// Corre en el mundo aislado del preload: la página no ve este código, solo el
// `scrollbar-width` en el style del elemento.
//
// Y antes de que se vea la clásica: lo que la página agrega o cambia se revisa
// en el requestAnimationFrame de ese mismo cuadro, que corre antes de pintarlo.
// La primera versión revisaba medio segundo después del último cambio, y en
// Drive la barra fea se veía un segundo entero (Fran, 30/11/2026: «tardan un
// segundo en cargarse después de cargar la página»).
{
  // (lo hecho se reconoce por el style y no por una lista: si la página
  // reescribe el style, como hace React, el elemento vuelve a revisarse)
  const hecho = (el) => el.style?.getPropertyValue('scrollbar-width') === 'thin';
  const pasar = (el) => el.style.setProperty('scrollbar-width', 'thin', 'important');
  const desliza = (v) => v === 'auto' || v === 'scroll';
  // ¿Tiene carril? Solo lee: así toda una tanda se mide con un solo layout.
  const conCarril = (el) => {
    if (!el.isConnected || hecho(el)) return false;
    // la del documento: el carril se come el ancho de la ventana
    if (el === document.documentElement) return window.innerWidth - el.clientWidth >= 2 || window.innerHeight - el.clientHeight >= 2;
    // primero lo barato: sin diferencia entre afuera y adentro no hay carril
    // ni borde (y lo que es inline o está escondido tiene clientWidth 0:
    // afuera). Un píxel puede ser redondeo; la barra más finita tiene varios.
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return false;
    const dw = el.offsetWidth - cw;
    const dh = el.offsetHeight - ch;
    if (dw < 2 && dh < 2) return false;
    const cs = getComputedStyle(el);
    if (!desliza(cs.overflowX) && !desliza(cs.overflowY)) return false;
    const bw = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    const bh = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    return dw - bw >= 2 || dh - bh >= 2;
  };
  // primero se mide todo y después se escribe: intercalar haría un layout por barra
  const revisar = (els) => {
    const conBarra = [];
    for (const el of els) if (conCarril(el)) conBarra.push(el);
    for (const el of conBarra) pasar(el);
  };
  const revisarTodo = () => {
    const raiz = document.documentElement;
    if (raiz) revisar([raiz, ...raiz.querySelectorAll('*')]);
  };

  // Lo que cambió en este cuadro: lo agregado con todo lo que tiene adentro
  // (un panel entero con su propio scroll), lo que cambió de clase o de style
  // con lo suyo (un panel que estaba escondido y se muestra), y para arriba
  // los contenedores de todo eso, que son los que se pueden desbordar.
  //
  // Con un tope para lo que cambia de clase: una página que le cambia la clase
  // al body en cada scroll haría revisar el documento entero en cada cuadro
  // (medido: 20 000 elementos son ~30 ms por cuadro, de 227 cuadros a 144 en
  // 3 s). Lo de adentro de algo tan grande queda para la pasada de al rato.
  // Lo agregado no lleva tope: se agrega una vez, no en cada cuadro.
  const TOPE = 1500;
  let tanda = new Set();
  let cuadro = 0;
  const conLoDeAdentro = (el) => { tanda.add(el); for (const d of el.querySelectorAll('*')) tanda.add(d); };
  const anotar = (cambios) => {
    for (const c of cambios) {
      // (el style que pone este mismo bloque también llega acá: ya está hecho)
      if (c.type === 'attributes' && c.attributeName === 'style' && hecho(c.target)) continue;
      if (c.type === 'attributes' && c.target.nodeType === 1) {
        if (c.target.getElementsByTagName('*').length <= TOPE) conLoDeAdentro(c.target);
        else tanda.add(c.target);
      }
      for (const n of c.addedNodes) if (n.nodeType === 1) conLoDeAdentro(n);
      for (let p = c.target.nodeType === 1 ? c.target : c.target.parentElement; p; p = p.parentElement) tanda.add(p);
    }
    if (!cuadro && tanda.size) {
      cuadro = requestAnimationFrame(() => {
        cuadro = 0;
        const els = tanda;
        tanda = new Set();
        try { revisar(els); } catch { /* la página se fue */ }
      });
    }
    pronto();
  };

  // Y por las dudas, una pasada entera al rato (un cambio de tamaño, una
  // imagen que carga y empuja): como mucho una cada medio segundo, en un feed
  // que se mueve todo el tiempo.
  let pendiente = 0;
  const pronto = () => {
    if (pendiente) return;
    pendiente = setTimeout(() => {
      const correr = () => { pendiente = 0; try { revisarTodo(); } catch { /* la página se fue */ } };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(correr, { timeout: 1000 });
      else correr();
    }, 500);
  };

  // Desde antes del primer script de la página: lo que el parser va armando
  // también pasa por anotar, así ni el primer cuadro sale con la clásica.
  new MutationObserver(anotar).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  window.addEventListener('resize', pronto);
  window.addEventListener('load', pronto);
  if (document.readyState !== 'loading') { try { revisarTodo(); } catch { /* sin documento todavía */ } }
  else document.addEventListener('DOMContentLoaded', () => { try { revisarTodo(); } catch { /* la página se fue */ } }, { once: true });
}
