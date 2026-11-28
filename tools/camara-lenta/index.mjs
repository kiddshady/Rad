// Cámara lenta: BlackCode de verdad con todo el movimiento frenado, para
// cazar a ojo lo que a velocidad normal dura un cuadro (una sombra, un
// destello, algo que aparece de golpe).
//
// Arranca la app (electron sobre apps/BlackCode) con una carpeta de datos
// descartable sembrada acá y el proveedor simulado: no toca la red ni los
// datos reales. Por CDP frena dos relojes a la vez y en la misma proporción:
//   - el de las animaciones (Animation.setPlaybackRate): transiciones y
//     animaciones de CSS y las de WAAPI (el.animate);
//   - el de los timers de la página (setTimeout/setInterval se estiran),
//     porque el núcleo corta cada animación con un timer de seguridad y los
//     relevos en orden esperan con timers: frenar solo las animaciones haría
//     que el timer las corte a la mitad y se vería un salto que no existe.
// Lo que se mueva con requestAnimationFrame midiendo el tiempo a mano NO se
// frena (performance.now sigue normal).
//
// Abajo a la izquierda queda un selector de velocidad (1, 1/2, 1/4, 1/10,
// 1/20) que se arrastra de cualquier parte que no sea un botón. Ctrl+Alt+L lo
// esconde y lo muestra, para grabar sin él.
//
// Uso:  npm run lenta        (o node tools/camara-lenta/index.mjs)
//   LENTO    la velocidad de arranque (por defecto 0.1 = diez veces más lento)
//   PUERTO   el de depuración (por defecto 9233)
//   ANCHO/ALTO   el tamaño de la ventana (por defecto 1400×900)
// Cerrar la ventana de BlackCode termina todo.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(AQUI, '..', '..');
const electron = require('electron');
const PUERTO = Number(process.env.PUERTO ?? 9233);
const VELOCIDADES = [1, 0.5, 0.25, 0.1, 0.05];
let velocidad = Number(process.env.LENTO ?? 0.1);
if (!(velocidad > 0 && velocidad <= 1)) velocidad = 0.1;

// ---------- Los datos de mentira ----------
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-lenta-'));
const dataDir = path.join(carpeta, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const doc = (nombre, valor) => fs.writeFileSync(path.join(dataDir, `${nombre}.json`), JSON.stringify(valor, null, 2));
const ahora = Date.now();
let n = 0;
const id = () => `m${(++n).toString(36)}x${ahora.toString(36)}`;
const agentes = ['Zac', 'Bruma', 'Ceibo'].map((nombre, i) => ({ id: `ag${i}`, nombre, proveedor: 'anthropic', modelo: 'claude-opus-5-5', instrucciones: '', tools: [], creado: ahora - 9e8 }));
doc('agentes', { lista: agentes });
// cerrar la ventana termina la app (sin bandeja): así el script sabe cuándo irse
doc('fondo', { bandeja: false });

const PARRAFO = 'This is a paragraph of an answer, long enough to wrap across a few lines at the usual window width, with some **bold**, some *italics* and a bit of `inline code` so the markdown renderer has work to do.';
const LARGO = `## A longer answer\n\n${PARRAFO}\n\n- one item\n- another item with \`code\`\n- a third one\n\n${PARRAFO}\n\n\`\`\`js\nconst x = [1, 2, 3].map((n) => n * 2);\nconsole.log(x);\n\`\`\`\n\n${PARRAFO}\n\n> A quote to see the block styles.\n\n${PARRAFO}`;
const conversar = (pares) => pares.map((texto, i) => (i % 2 === 0
  ? { id: id(), rol: 'user', texto, t: ahora - (pares.length - i) * 6e4 }
  : { id: id(), rol: 'assistant', texto, estado: 'ok', modelo: 'claude-opus-5-5', t: ahora - (pares.length - i) * 6e4 + 3e4 }));
const chats = [];
const TEMAS = ['Plan for the week', 'Notes on enzymes', 'Repaso de Farmacología', 'Release checklist', 'Benchmark results', 'Reading list', 'Bug in the router', 'Ideas para la monografía', 'Lista del súper', 'Horarios de cursado', 'Trip ideas', 'Recipe tweaks'];
TEMAS.forEach((titulo, i) => {
  const c = { id: `c${i}`, agente: 'ag0', titulo, auto: false, cuenta: 6, creado: ahora - i * 36e5, tocado: ahora - i * 36e5, carpeta: '' };
  chats.push(c);
  doc(`chat-${c.id}`, { mensajes: conversar([`A question about ${titulo.toLowerCase()}.`, LARGO, 'And a follow-up?', PARRAFO, 'One more.', LARGO]) });
});
for (let i = 0; i < 2; i++) {
  const c = { id: `b${i}`, agente: 'ag1', titulo: `Chat of Bruma ${i + 1}`, auto: false, cuenta: 2, creado: ahora - i * 5e6, tocado: ahora - i * 5e6, carpeta: '' };
  chats.push(c);
  doc(`chat-${c.id}`, { mensajes: conversar(['Hi Bruma.', PARRAFO]) });
}
doc('chats', { lista: chats });
doc('ui', { agente: 'ag0', chats: { ag0: 'c0' } });

// ---------- La app ----------
const proc = spawn(electron, [
  '--enable-features=OverlayScrollbar',
  // tapada por otra ventana, Chromium la da por oculta y frena los cuadros
  '--disable-features=CalculateNativeWinOcclusion',
  `--remote-debugging-port=${PUERTO}`,
  path.join(ROOT, 'apps', 'BlackCode'),
], {
  env: { ...process.env, RAD_DATA: carpeta, BLACKCODE_PROVEEDOR: 'simulado', ELECTRON_ENABLE_LOGGING: '' },
  stdio: 'ignore',
});
const limpiar = () => { try { fs.rmSync(carpeta, { recursive: true, force: true }); } catch {} };
proc.on('exit', () => { setTimeout(() => { limpiar(); process.exit(0); }, 300); });
process.on('SIGINT', () => proc.kill());

const w = (ms) => new Promise((r) => setTimeout(r, ms));
let pagina = null;
for (let i = 0; i < 80 && !pagina; i++) {
  await w(250);
  try { pagina = (await (await fetch(`http://127.0.0.1:${PUERTO}/json`)).json()).find((p) => p.type === 'page' && p.url.startsWith('rad://')); } catch {}
}
if (!pagina) { proc.kill(); console.log('La app no abrió el puerto de depuración.'); process.exit(1); }
const ws = new WebSocket(pagina.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let k = 0;
const pend = new Map();
const cdp = (method, params = {}) => new Promise((resolve) => { const i = ++k; pend.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluar = async (expression) => {
  const m = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description ?? m;
};

// Los timers de la página, estirados. Va antes que cualquier script de la
// app (addScriptToEvaluateOnNewDocument + recarga) y lee la velocidad en cada
// llamada: cambiarla en vivo vale para los timers que se armen desde ahí.
const RELOJ = (v) => `(() => {
  if (window.__lento) { window.__lento.v = ${v}; return; }
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
  window.__lento = { v: ${v} };
  window.setTimeout = (fn, d, ...a) => st(fn, (Number(d) || 0) / window.__lento.v, ...a);
  window.setInterval = (fn, d, ...a) => si(fn, (Number(d) || 0) / window.__lento.v, ...a);
})();`;
let script = null;
async function relojAlCargar() {
  if (script) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: RELOJ(velocidad) })).result?.identifier ?? null;
}
async function aplicar() {
  await cdp('Animation.setPlaybackRate', { playbackRate: velocidad });
  await evaluar(RELOJ(velocidad));
  await relojAlCargar();
}

// ---------- El selector de velocidad ----------
// Se arrastra de cualquier parte que no sea un botón; el lugar sobrevive a Ctrl+R.
let lugar = null;
const PANEL = (lista, actual, pos) => `(() => {
  document.querySelector('.cl-panel')?.remove();
  const css = new CSSStyleSheet();
  css.replaceSync(\`
    .cl-panel {
      position: fixed; z-index: 2147483000;
      left: var(--rad-space-4); bottom: calc(var(--rad-statusbar-height, 28px) + var(--rad-space-3));
      display: flex; align-items: center; gap: var(--rad-space-1);
      padding: var(--rad-space-1) var(--rad-space-1) var(--rad-space-1) var(--rad-space-3);
      font: 500 12px var(--rad-font-ui, sans-serif); color: var(--rad-text-2);
      background-color: rgb(from var(--skin-float-solid, var(--rad-surface-3)) r g b / 1);
      box-shadow: var(--rad-shadow-2); border-radius: var(--rad-radius-l);
      user-select: none; cursor: grab; touch-action: none;
      transition: opacity 160ms ease, translate 160ms ease, box-shadow 160ms ease;
    }
    .cl-panel[data-arrastrando] { cursor: grabbing; box-shadow: var(--rad-shadow-3, var(--rad-shadow-2)); }
    .cl-panel[data-oculto] { opacity: 0; translate: 0 6px; pointer-events: none; }
    .cl-panel span { margin-right: var(--rad-space-1); }
    .cl-panel button {
      all: unset; cursor: pointer; padding: 3px 8px; border-radius: var(--rad-radius-m, 6px);
      color: var(--rad-text-2); font-variant-numeric: tabular-nums;
      transition: background-color 120ms ease, color 120ms ease;
    }
    .cl-panel button:hover { background-color: var(--rad-surface-hover, rgb(255 255 255 / 0.06)); color: var(--rad-text-1); }
    .cl-panel button[aria-pressed="true"] { background-color: var(--rad-surface-active, rgb(255 255 255 / 0.12)); color: var(--rad-text-1); }
  \`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, css];
  const p = document.createElement('div');
  p.className = 'cl-panel';
  p.innerHTML = '<span>Slow motion</span>' + ${JSON.stringify(lista)}.map((v) =>
    '<button data-v="' + v + '" aria-pressed="' + (v === ${actual}) + '">' + (v === 1 ? '1' : '1/' + Math.round(1 / v)) + '</button>').join('');
  p.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    p.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    window.camaraLenta(JSON.stringify({ v: Number(b.dataset.v) }));
  });
  // Arrastre: se pasa a left/top fijos y se mantiene adentro de la ventana.
  const ubicar = (x, y) => {
    const r = p.getBoundingClientRect();
    x = Math.min(Math.max(0, x), innerWidth - r.width);
    y = Math.min(Math.max(0, y), innerHeight - r.height);
    p.style.left = x + 'px'; p.style.top = y + 'px'; p.style.bottom = 'auto';
    return { x, y };
  };
  p.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const r = p.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    p.setPointerCapture(e.pointerId);
    p.setAttribute('data-arrastrando', '');
    let ultimo = null;
    const mover = (ev) => { ultimo = ubicar(ev.clientX - dx, ev.clientY - dy); };
    const soltar = () => {
      p.removeEventListener('pointermove', mover);
      p.removeAttribute('data-arrastrando');
      if (ultimo) window.camaraLenta(JSON.stringify({ pos: ultimo }));
    };
    p.addEventListener('pointermove', mover);
    p.addEventListener('pointerup', soltar, { once: true });
    p.addEventListener('pointercancel', soltar, { once: true });
  });
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); p.toggleAttribute('data-oculto'); }
  }, true);
  document.body.append(p);
  const pos = ${JSON.stringify(pos)};
  if (pos) ubicar(pos.x, pos.y);
  return true;
})()`;
async function inyectar() {
  for (let i = 0; i < 80; i++) { if (await evaluar("!!document.querySelector('.rad-root .rad-tabs')")) break; await w(250); }
  await cdp('Animation.setPlaybackRate', { playbackRate: velocidad });
  const r = await evaluar(PANEL(VELOCIDADES, velocidad, lugar));
  if (r !== true) console.log('El selector no entró:', r);
}

ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.bindingCalled' && m.params.name === 'camaraLenta') {
    let pedido;
    try { pedido = JSON.parse(m.params.payload); } catch { return; }
    if (pedido.pos) { lugar = pedido.pos; return; }
    const v = Number(pedido.v);
    if (v > 0 && v <= 1) { velocidad = v; aplicar(); console.log(`Velocidad: ${v === 1 ? 'normal' : `1/${Math.round(1 / v)}`}`); }
  }
  // Ctrl+R (o lo que recargue la página) se lleva el selector: vuelve, con la velocidad de antes.
  if (m.method === 'Page.loadEventFired') inyectar();
});
await cdp('Runtime.enable');
await cdp('Page.enable');
await cdp('Animation.enable');
await cdp('Runtime.addBinding', { name: 'camaraLenta' });
const ANCHO = Number(process.env.ANCHO ?? 1400), ALTO = Number(process.env.ALTO ?? 900);
await evaluar(`window.resizeTo(${ANCHO}, ${ALTO})`);
// Los timers tienen que estirarse desde el primer script: se arma el reloj y se recarga.
// La recarga dispara Page.loadEventFired y eso pone el selector.
await relojAlCargar();
await cdp('Page.reload', {});
console.log(`Cámara lenta abierta a 1/${Math.round(1 / velocidad)}. Ctrl+Alt+L esconde el selector. Cerrá la ventana de BlackCode para terminar.`);
