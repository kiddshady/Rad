// Test de las scrollbars con estilo en las páginas del navegador de BlackCode
// (el último bloque de apps/BlackCode/main/tools/browser/chrome-preload.cjs).
// Uso: node tools/test-blackcode-barras.mjs
//
// Abre un Electron de verdad, con el flag de las flotantes y el preload de
// sesión registrado como lo registra agent-browser.cjs, sobre una página local
// con cada caso, y mide el carril de cada barra (una flotante no ocupa lugar):
//   - la de estilo Google (::-webkit-scrollbar a la vista) pasa a flotante;
//   - la del documento, con estilo, también;
//   - una que aparece después (la página cambia) también, y en el mismo
//     cuadro en que aparece: la clásica no llega a pintarse;
//   - una que estaba escondida y la página muestra cambiándole la clase,
//     también en ese mismo cuadro;
//   - las escondidas a propósito (scrollbar-width: none, o
//     ::-webkit-scrollbar con display: none o ancho 0) siguen escondidas;
//   - una sin estilo no se toca.
// Con SIN_PRELOAD=1 corre sin el preload: así se prueba al revés (tiene que
// fallar en las de estilo).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// (con PRELOAD=<ruta> se prueba otro: así se ve que la versión con demora falla)
const PRELOAD = process.env.PRELOAD || path.join(ROOT, 'apps', 'BlackCode', 'main', 'tools', 'browser', 'chrome-preload.cjs');
const electron = createRequire(path.join(ROOT, 'apps', 'BlackCode', 'package.json'))('electron');

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><style>
  html { color-scheme: dark; }
  body { margin: 0; background: #1b1b1b; height: 2000px; }
  html::-webkit-scrollbar { width: 14px; } html::-webkit-scrollbar-thumb { background: #5f6368; }
  .c { overflow: auto; width: 300px; height: 80px; margin: 8px; border: 1px solid #333; }
  .c > div { width: 900px; height: 200px; }
  #google::-webkit-scrollbar, #tarde::-webkit-scrollbar { width: 16px; height: 16px; }
  #google::-webkit-scrollbar-thumb, #tarde::-webkit-scrollbar-thumb { background: #5f6368; border-radius: 8px; }
  #google::-webkit-scrollbar-track { background: #2a2a2a; }
  #estandar { scrollbar-width: none; }
  #webkit::-webkit-scrollbar { display: none; }
  #webkit0::-webkit-scrollbar { width: 0; height: 0; }
  #recortado { overflow: hidden; }
  #revelado:not(.abierto) { display: none; }
  #revelado::-webkit-scrollbar { width: 16px; height: 16px; } #revelado::-webkit-scrollbar-thumb { background: #5f6368; }
</style></head><body>
  <div class="c" id="google"><div></div></div>
  <div class="c" id="estandar"><div></div></div>
  <div class="c" id="webkit"><div></div></div>
  <div class="c" id="webkit0"><div></div></div>
  <div class="c" id="normal"><div></div></div>
  <div class="c" id="recortado"><div></div></div>
  <div class="c" id="revelado"><div></div></div>
  <script>
    // a los 800 ms aparece una y se muestra otra; un cuadro después se anota
    // cómo estaban (el rAF de la página corre antes que el del preload en el
    // primer cuadro: el segundo ya ve lo que se pintó)
    const medir = (el) => ({ carrilV: el.offsetWidth - el.clientWidth - 2, carrilH: el.offsetHeight - el.clientHeight - 2, ancho: getComputedStyle(el).scrollbarWidth });
    setTimeout(() => {
      const t = document.createElement('div'); t.className = 'c'; t.id = 'tarde'; t.append(document.createElement('div')); document.body.append(t);
      const r = document.getElementById('revelado'); r.classList.add('abierto');
      requestAnimationFrame(() => requestAnimationFrame(() => { window.alToque = { tarde: medir(t), revelado: medir(r) }; }));
    }, 800);
  </script>
</body></html>`;

const MAIN = `
const { app, BrowserWindow, WebContentsView, session } = require('electron');
const http = require('node:http');
const SIN = process.env.SIN_PRELOAD === '1';
// (que otra ventana encima no la congele: Windows la daría por tapada y
// Chromium deja de correr sus requestAnimationFrame)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.whenReady().then(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(${JSON.stringify(PAGINA)}); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const ses = session.fromPartition('test-barras');
  if (!SIN) ses.registerPreloadScript({ type: 'frame', filePath: ${JSON.stringify(PRELOAD)} });
  // (a la vista y sin foco: una ventana escondida no corre requestAnimationFrame,
  // y el arreglo vive ahí; sin foco no le roba el teclado a nadie)
  const win = new BrowserWindow({ width: 500, height: 600, x: 40, y: 40, show: false, focusable: false, skipTaskbar: true });
  win.showInactive();
  const view = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 480, height: 560 });
  await view.webContents.loadURL('http://127.0.0.1:' + srv.address().port + '/');
  await new Promise((r) => setTimeout(r, 2500)); // la de 'tarde' aparece a los 800 ms y se revisa al rato
  const r = await view.webContents.executeJavaScript(\`(() => {
    const out = {};
    for (const el of document.querySelectorAll('.c')) {
      const cs = getComputedStyle(el);
      out[el.id] = { carrilV: el.offsetWidth - el.clientWidth - 2, carrilH: el.offsetHeight - el.clientHeight - 2, ancho: cs.scrollbarWidth };
    }
    const h = document.documentElement;
    out.documento = { carrilV: innerWidth - h.clientWidth, ancho: getComputedStyle(h).scrollbarWidth };
    out.alToque = window.alToque;
    return out;
  })()\`);
  process.stdout.write('RESULTADO ' + JSON.stringify(r) + '\\n');
  app.quit();
});
`;

// (si este node corre con ELECTRON_RUN_AS_NODE, el electron de abajo también
// arrancaría como node y no entendería el flag)
const sinRunAsNode = () => { const e = { ...process.env }; delete e.ELECTRON_RUN_AS_NODE; return e; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-barras-'));
fs.writeFileSync(path.join(dir, 'main.cjs'), MAIN);
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'test-barras', main: 'main.cjs' }));
const p = spawnSync(electron, ['--enable-features=OverlayScrollbar', dir], { encoding: 'utf8', timeout: 60000, env: sinRunAsNode() });
fs.rmSync(dir, { recursive: true, force: true });
const linea = (p.stdout || '').split('\n').find((l) => l.startsWith('RESULTADO '));
if (!linea) { console.error('test-blackcode-barras: Electron no devolvió nada\n' + (p.stderr || '').slice(-1500)); process.exit(1); }
const r = JSON.parse(linea.slice('RESULTADO '.length));

let fallas = 0;
let pruebas = 0;
const check = (ok, msg) => { pruebas++; if (!ok) { fallas++; console.error('  FALLA: ' + msg); } };
const sinCarril = (x) => x.carrilV === 0 && (x.carrilH ?? 0) === 0;

check(sinCarril(r.google) && r.google.ancho === 'thin', `la de estilo Google sigue con carril: ${JSON.stringify(r.google)}`);
check(sinCarril(r.tarde ?? {}) && r.tarde?.ancho === 'thin', `la que aparece después no pasó a flotante: ${JSON.stringify(r.tarde)}`);
check(r.documento.carrilV === 0 && r.documento.ancho === 'thin', `la del documento, con estilo, sigue con carril: ${JSON.stringify(r.documento)}`);
check(r.alToque && sinCarril(r.alToque.tarde) && r.alToque.tarde.ancho === 'thin', `la que aparece después se pintó un cuadro con carril: ${JSON.stringify(r.alToque?.tarde)}`);
check(r.alToque && sinCarril(r.alToque.revelado) && r.alToque.revelado.ancho === 'thin', `la que se muestra cambiándole la clase se pintó un cuadro con carril: ${JSON.stringify(r.alToque?.revelado)}`);
check(sinCarril(r.revelado) && r.revelado.ancho === 'thin', `la que se muestra cambiándole la clase sigue con carril: ${JSON.stringify(r.revelado)}`);
check(sinCarril(r.estandar) && r.estandar.ancho === 'none', `la escondida con scrollbar-width cambió: ${JSON.stringify(r.estandar)}`);
check(sinCarril(r.webkit) && r.webkit.ancho === 'auto', `la escondida con display: none se tocó (se vería): ${JSON.stringify(r.webkit)}`);
check(sinCarril(r.webkit0) && r.webkit0.ancho === 'auto', `la escondida con ancho 0 se tocó (se vería): ${JSON.stringify(r.webkit0)}`);
check(sinCarril(r.normal) && r.normal.ancho === 'auto', `la que ya era flotante se tocó: ${JSON.stringify(r.normal)}`);
check(r.recortado.ancho === 'auto', `una sin scroll se tocó: ${JSON.stringify(r.recortado)}`);

if (fallas) { console.error(`test-blackcode-barras: ${fallas} de ${pruebas} fallan`); process.exit(1); }
console.log(`test-blackcode-barras: ${pruebas} pruebas en verde`);
