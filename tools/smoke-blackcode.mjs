// Humo de BlackCode: arranca la app de verdad, la usa y mide lo que se ve. Dos
// pasadas sobre la misma carpeta de datos descartable (RAD_DATA):
//   1. el guion completo (tools/smoke-blackcode.js): crear un agente, crear un
//      chat, mandar un mensaje, ver llegar la respuesta de a poco, frenarla,
//      renombrar y borrar un chat, guardar las llaves, y un agente de Venice;
//   2. BlackCode vuelve a abrir: los agentes, los chats, los mensajes y la llave
//      tienen que estar como se dejaron.
// Corre contra el proveedor simulado (BLACKCODE_PROVEEDOR=simulado): no toca la
// red ni gasta un token. La llave que se guarda es de mentira, y al final se
// revisa el disco: no puede aparecer en claro en ningún archivo.
// Deja los informes y las capturas en .smoke/.
// Uso: node tools/smoke-blackcode.mjs [--exe <ruta>] [--una]
//   --una   solo la primera pasada (el control de un cambio estético: ver
//           «Qué correr antes de publicar» en apps/BlackCode/docs/tools.md)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electron = require('electron');
const SMOKE = path.join(ROOT, '.smoke');
const SCRIPT = path.join(ROOT, 'tools', 'smoke-blackcode.js');
// El navegador de BlackCode se prueba contra una página servida en esta máquina:
// el humo no sale a internet.
const PAGINAS = {
  '/': '<!doctype html><html><head><meta charset="utf-8"><title>Smoke page</title></head><body style="background:#fff;font:16px sans-serif;padding:24px">'
    + '<h1>Smoke page</h1><p id="estado">nothing yet</p>'
    + '<input id="campo" aria-label="Your name" placeholder="Your name"> '
    + '<button id="b" onclick="document.getElementById(\'estado\').textContent=\'clicked: \'+document.getElementById(\'campo\').value">Greet</button>'
    + '<p><a href="/second">Second page</a></p></body></html>',
  // (no es HTML: se baja. Las descargas del navegador, 1.56.0)
  '/file.txt': { tipo: 'text/plain; charset=utf-8', disposicion: 'attachment; filename="smoke-file.txt"', cuerpo: 'downloaded by the smoke\n' },
  '/second': '<!doctype html><html><head><meta charset="utf-8"><title>Second page</title></head><body style="background:#fff;font:16px sans-serif;padding:24px"><h1>Second page</h1><p>You are on the second page.</p></body></html>',
};
// Un ElevenLabs de mentira, en /eleven: la voz de la nube de las respuestas
// habladas. Dos voces, dos modelos que hablan (y uno que no), y medio segundo
// de audio por pedido. Lo que se le pidió queda anotado: después de la pasada
// se mira que haya viajado lo elegido en Settings.
const PEDIDOS_11 = [];
const VOCES_11 = [{ voice_id: 'smokezac', name: 'Zac (smoke)', category: 'cloned' }, { voice_id: 'smokerachel', name: 'Rachel (smoke)', category: 'premade' }];
async function elevenlabs(req, res, ruta) {
  const trozos = [];
  for await (const c of req) trozos.push(c);
  const crudo = Buffer.concat(trozos);
  const url = new URL(req.url, 'http://x');
  const key = String(req.headers['xi-api-key'] ?? '');
  // (Scribe va en multipart, con el audio adentro; de él se anotan los campos de texto y el largo del audio)
  const tipo = String(req.headers['content-type'] ?? '');
  const form = tipo.startsWith('multipart/') ? await new Response(crudo, { headers: { 'content-type': tipo } }).formData() : null;
  const campos = form ? Object.fromEntries([...new Set(form.keys())].filter((k) => k !== 'file').map((k) => [k, k === 'keyterms' ? form.getAll(k) : form.get(k)])) : null;
  PEDIDOS_11.push({ ruta, query: Object.fromEntries(url.searchParams), key, cuerpo: !form && crudo.length ? JSON.parse(crudo.toString()) : null, campos, audio: form?.get('file')?.size ?? 0 });
  if (!key.includes(MARCA_DE_LLAVE)) { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } })); return; }
  if (ruta === '/v2/voices') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ voices: VOCES_11, has_more: false })); return; }
  if (ruta === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify([
      { model_id: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5', can_do_text_to_speech: true },
      { model_id: 'eleven_multilingual_v2', name: 'Eleven Multilingual v2', can_do_text_to_speech: true },
      { model_id: 'eleven_multilingual_sts_v2', name: 'Speech to speech', can_do_text_to_speech: false },
    ]));
    return;
  }
  if (/^\/v1\/text-to-speech\/[^/]+\/stream$/.test(ruta) && req.method === 'POST') {
    // un tono bajito, de a pedazos de largo impar
    res.writeHead(200, { 'content-type': 'audio/pcm' });
    const pcm = Buffer.alloc(24000);
    for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 20) * 300), i);
    for (let i = 0; i < pcm.length; i += 4801) { if (res.destroyed) return; res.write(pcm.subarray(i, i + 4801)); await new Promise((r) => setTimeout(r, 15)); }
    res.end();
    return;
  }
  // Scribe: lo que «oyó» es siempre lo mismo, así el guion sabe que la frase pasó por acá y no por Whisper
  if (ruta === '/v1/speech-to-text' && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ text: 'Scribe heard this.', language_code: 'es', language_probability: 0.99, words: [] }));
    return;
  }
  res.writeHead(404); res.end();
}
// Un Fish Audio de mentira, en /fish: la otra voz de la nube. Dos voces propias
// (y una entrenándose, que no se lista) y medio segundo de audio por pedido. Lo
// que se le pidió queda anotado, como con ElevenLabs.
const PEDIDOS_FISH = [];
const VOCES_FISH = [
  { _id: 'smokefran00000000000000000000000', title: 'Fran (smoke)', state: 'trained' },
  { _id: 'smokezacfish00000000000000000000', title: 'Zac fish (smoke)', state: 'trained' },
  { _id: 'smokenueva0000000000000000000000', title: 'Training (smoke)', state: 'training' },
];
async function fishaudio(req, res, ruta) {
  const trozos = [];
  for await (const c of req) trozos.push(c);
  const crudo = Buffer.concat(trozos);
  const url = new URL(req.url, 'http://x');
  const key = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
  PEDIDOS_FISH.push({ ruta, metodo: req.method, query: Object.fromEntries(url.searchParams), key, modelo: req.headers.model ?? null, cuerpo: crudo.length ? JSON.parse(crudo.toString()) : null });
  if (!key.includes(MARCA_DE_LLAVE)) { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status: 401, message: 'Invalid token' })); return; }
  if (ruta === '/model' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ total: VOCES_FISH.length, items: VOCES_FISH, has_more: false })); return; }
  if (ruta === '/v1/tts' && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'audio/pcm' });
    const pcm = Buffer.alloc(24000);
    for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 17) * 300), i);
    for (let i = 0; i < pcm.length; i += 4801) { if (res.destroyed) return; res.write(pcm.subarray(i, i + 4801)); await new Promise((r) => setTimeout(r, 15)); }
    res.end();
    return;
  }
  res.writeHead(404); res.end();
}
const servidor = http.createServer((req, res) => {
  const ruta11 = /^\/eleven(\/.*)$/.exec(new URL(req.url ?? '/', 'http://x').pathname)?.[1];
  if (ruta11) { elevenlabs(req, res, ruta11).catch(() => { try { res.writeHead(500); res.end(); } catch { /* ya se fue */ } }); return; }
  const rutaFish = /^\/fish(\/.*)$/.exec(new URL(req.url ?? '/', 'http://x').pathname)?.[1];
  if (rutaFish) { fishaudio(req, res, rutaFish).catch(() => { try { res.writeHead(500); res.end(); } catch { /* ya se fue */ } }); return; }
  const html = PAGINAS[new URL(req.url ?? '/', 'http://x').pathname];
  if (html && typeof html === 'object') { res.writeHead(200, { 'content-type': html.tipo, 'content-disposition': html.disposicion }); res.end(html.cuerpo); return; }
  res.writeHead(html ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html ?? 'not found');
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const SMOKE_URL = `http://127.0.0.1:${servidor.address().port}/`;
// Los archivos que el guion adjunta por su ruta: un PDF de dos páginas (la
// segunda sin texto, como un escaneo) y un video de 4 segundos, si hay ffmpeg.
const ADJUNTOS = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-humo-adjuntos-'));
process.on('exit', () => { try { fs.rmSync(ADJUNTOS, { recursive: true, force: true }); } catch { /* queda en temporales */ } });
const SMOKE_PDF = path.join(ADJUNTOS, 'paper.pdf');
{
  const dibujo = ['BT /F1 24 Tf 60 700 Td (Krebs cycle, smoke page) Tj ET', '0 0 1 rg 100 100 300 300 re f'];
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    ...[5, 6].map((c) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${c} 0 R /Resources << /Font << /F1 7 0 R >> >> >>`),
    ...dibujo.map((d) => `<< /Length ${d.length} >>\nstream\n${d}\nendstream`), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n';
  const donde = objetos.map((o, i) => { const en = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return en; });
  const tabla = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${donde.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${tabla}\n%%EOF\n`;
  fs.writeFileSync(SMOKE_PDF, pdf, 'latin1');
}
let SMOKE_MP4 = path.join(ADJUNTOS, 'clip.mp4');
if (spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=4:size=640x360:rate=10', '-pix_fmt', 'yuv420p', SMOKE_MP4], { windowsHide: true }).status !== 0) {
  SMOKE_MP4 = '';
  console.log('smoke: sin ffmpeg, no se prueba mirar un video');
}
// El guion que corre la app: el de siempre, con la dirección de esa página
// adelante. Con RAD_SMOKE_TRAZA=1 va envuelto en un try/catch que devuelve la
// traza: una excepción del guion dice en qué línea fue.
function armarGuion(carpeta) {
  let fuente = fs.readFileSync(SCRIPT, 'utf8');
  // (…y dónde está el servidor MCP de mentira, que la app lanza con node)
  const cabeza = `const SMOKE_URL = ${JSON.stringify(SMOKE_URL)}; const SMOKE_MCP = ${JSON.stringify(path.join(ROOT, 'tools', 'fake-mcp-server.cjs').replace(/\\/g, '/'))}; const SMOKE_PDF = ${JSON.stringify(SMOKE_PDF)}; const SMOKE_MP4 = ${JSON.stringify(SMOKE_MP4)};`;
  if (process.env.RAD_SMOKE_TRAZA) {
    fuente = fuente.replace('const failures = [];', 'var failures = [];');
    fuente = `${cabeza} try {\n${fuente}\n} catch (e) { return { failures: [...failures, 'TRAZA (línea del guion = la del error menos 2): ' + (e.stack || e)], data: {} }; }`;
  } else {
    fuente = `${cabeza}\n${fuente}`;
  }
  const destino = path.join(carpeta, 'guion-humo.js');
  fs.writeFileSync(destino, fuente);
  return destino;
}
// RAD_SMOKE_TIMEOUT (ms) lo estira y RAD_SMOKE_KEEP=1 deja la carpeta de datos
// para mirarla: las dos son para depurar un guion que se cuelga.
// (480 s desde la 0.14.0: con la terminal, la manija y el chat largo la primera pasada ronda los cinco minutos)
// (la primera pasada tarda unos 8 minutos desde que recorre MCP, la edición de
// imágenes y las tareas programadas: el tope va con margen)
// (25 min desde BlackCode 1.42.2: con Telegram, el teléfono, las llamadas y
// OpenRouter la primera pasada ronda los 17, y con 15 la cortaba en la
// llamada, que parecía un cuelgue; medido el 4/12/2026)
const TIMEOUT_MS = Number(process.env.RAD_SMOKE_TIMEOUT) || 1500000;
// Todas las llaves que escribe el guion en Ajustes llevan esta marca. No son
// llaves: son textos con su forma, para comprobar que lo que se guarda no
// queda en claro.
const MARCA_DE_LLAVE = 'no-es-una-llave';

const exeArg = process.argv.indexOf('--exe');
const EXE = exeArg > 0 ? path.resolve(process.argv[exeArg + 1]) : null;
if (EXE && !fs.existsSync(EXE)) {
  console.error(`smoke: no existe ${EXE} (¿falta npm run pack -w blackcode?)`);
  process.exit(1);
}
const TAG = EXE ? 'empaquetada-' : '';
const UNA = process.argv.includes('--una');
// Las scrollbars flotantes de las páginas se piden en la línea de comandos (ver
// apps/BlackCode/main.cjs). La app empaquetada que arranca SIN el flag se
// relanza sola con él: la segunda pasada del .exe corre así, para probarlo.
// El proceso que lanza el humo termina enseguida y el informe lo deja el
// relanzado, que hereda el entorno.
const FLOTANTES = '--enable-features=OverlayScrollbar';
const command = EXE ? [EXE, [FLOTANTES]] : [electron, [FLOTANTES, path.join(ROOT, 'apps', 'BlackCode')]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(SMOKE, { recursive: true });

function run(pass, data) {
  const out = path.join(SMOKE, `blackcode-${TAG}${pass}.json`);
  const shot = path.join(SMOKE, `blackcode-${TAG}${pass}.png`);
  fs.rmSync(out, { force: true });
  const env = {
    ...process.env,
    RAD_SMOKE: out,
    RAD_SMOKE_SHOT: shot,
    RAD_SMOKE_SCRIPT: armarGuion(data),
    RAD_SMOKE_QUIT: 'close', // por el cierre normal: lo pendiente baja en before-quit
    RAD_DATA: data,
    BLACKCODE_PROVEEDOR: 'simulado',
    // (la voz de ElevenLabs habla con el de mentira de arriba: sin esto, en modo simulado no habla con nadie)
    ELEVENLABS_BASE_URL: `${SMOKE_URL}eleven`,
    // (…y la de Fish Audio, con el suyo)
    FISHAUDIO_BASE_URL: `${SMOKE_URL}fish`,
    // (la tarjeta de permiso de una llamada vence a los 20 s; en el humo, a los
    // 9, para que el guion la vea vencer sin esperar de más. Solo vale con el
    // taller: ver plazoTarjeta en apps/BlackCode/main/chat.cjs)
    BLACKCODE_PLAZO_TARJETA_MS: '9000',
    // (una descarga dentro de los 10 s después de una tool del navegador se toma
    // como del agente; en el humo, 1,5 s. Solo vale con el taller)
    BLACKCODE_MARGEN_DESCARGA_MS: '1500',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.RAD_SKIN;
  return new Promise((resolve) => {
    const relanza = Boolean(EXE) && pass === 2;
    const child = spawn(command[0], relanza ? [] : command[1], { env, stdio: 'inherit' });
    const killer = setTimeout(() => { console.error(`smoke: blackcode, pasada ${pass}: tiempo agotado, mato el proceso`); child.kill(); }, TIMEOUT_MS);
    child.on('exit', async (code) => {
      clearTimeout(killer);
      // El relanzado no es hijo de este proceso: se espera su informe.
      if (relanza) for (const t0 = Date.now(); !fs.existsSync(out) && Date.now() - t0 < TIMEOUT_MS;) await sleep(500);
      if (!fs.existsSync(out)) return resolve({ ok: false, failures: [`la app salió (código ${code}) sin dejar informe${relanza ? ' (arrancó sin el flag de las scrollbars flotantes: tenía que relanzarse sola con él)' : ''}`] });
      if (relanza) await sleep(400); // que termine de escribirlo
      const report = JSON.parse(fs.readFileSync(out, 'utf8'));
      report.ok = report.ok && code === 0;
      report.shot = path.relative(ROOT, shot);
      resolve(report);
    });
  });
}

const show = (pass, report) => {
  if (report.ok) {
    console.log(`smoke: blackcode, pasada ${pass} ok  ventana ${report.size.width}x${report.size.height}, captura en ${report.shot}`);
    if (report.script) for (const [k, v] of Object.entries(report.script)) console.log(`  ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  } else {
    console.error(`smoke: blackcode, pasada ${pass} FALLA`);
    for (const f of report.failures || []) console.error('  ' + f);
    if (report.script) for (const [k, v] of Object.entries(report.script)) console.error(`  (dato) ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  }
};

// Lo que el guion no puede ver desde la página: el disco.
function checkDisk(data, report) {
  const dir = path.join(data, 'data');
  const failures = [];
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    if (text.includes(MARCA_DE_LLAVE)) failures.push(`una llave quedó en claro en ${f}`);
  }
  // (el token del Telegram de mentira lleva la marca: si quedara en claro, lo agarra lo de arriba)
  for (const doc of ['_llave.json', '_llave_venice.json', '_llave_tavily.json', '_llave_elevenlabs.json', '_llave_fishaudio.json', '_telegram.json']) {
    if (!files.includes(doc)) failures.push(`una llave no se guardó (falta ${doc})`);
  }
  // el buscador elegido quedó guardado donde lo lee el proceso principal
  try {
    const b = JSON.parse(fs.readFileSync(path.join(dir, 'busqueda.json'), 'utf8'));
    if (b.proveedor !== 'tavily') failures.push(`el buscador guardado es ${JSON.stringify(b.proveedor)}, no tavily`);
  } catch { failures.push('el buscador elegido no quedó guardado (falta busqueda.json)'); }
  // …y con qué corren los subagentes
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dir, 'subagentes.json'), 'utf8'));
    if (s.proveedor !== 'venice' || s.modelo !== 'kimi-k3') failures.push(`el modelo de los subagentes guardado es ${JSON.stringify(s)}, no Venice con kimi-k3`);
  } catch { failures.push('el modelo de los subagentes no quedó guardado (falta subagentes.json)'); }
  // lo que escribieron los subagentes del humo: el de acceso completo sí, el de lectura no
  {
    const en = (f) => { try { return fs.readFileSync(path.join(data, 'workspace', f), 'utf8'); } catch { return null; } };
    if (en('sub-note.txt') !== 'from a subagent\n' || en('sub-asked.txt') !== 'asked\n') failures.push(`lo que escribieron los subagentes: ${JSON.stringify([en('sub-note.txt'), en('sub-asked.txt')])}`);
    if (en('sub-no.txt') !== null) failures.push('un subagente de solo lectura escribió sub-no.txt');
  }
  // Las tools del humo trabajaron en <datos>/workspace: lo que quedó en el
  // disco tiene que ser lo que el guion aprobó, y nada de lo que rechazó.
  const taller = path.join(data, 'workspace');
  const leer = (f) => { try { return fs.readFileSync(path.join(taller, f), 'utf8'); } catch { return null; } };
  if (leer('note.txt') !== 'one\n2\n') failures.push(`note.txt quedó como ${JSON.stringify(leer('note.txt'))}: se esperaba la edición aprobada y no la rechazada`);
  if (leer('auto.txt') !== 'auto\n') failures.push(`auto.txt quedó como ${JSON.stringify(leer('auto.txt'))}`);
  if (leer('x.txt') !== null) failures.push('una llamada con argumentos incompletos escribió un archivo');
  // os_open, en el humo, anota lo que habría abierto en vez de abrirlo.
  if (!/^open .*note\.txt$/m.test(leer('.opened.log') ?? '')) failures.push(`os_open no pidió abrir note.txt: ${JSON.stringify(leer('.opened.log'))}`);
  // las descargas del navegador (1.56.0): la del usuario quedó en el taller con
  // su contenido y el toast pidió mostrarla; la del agente no bajó (una por pasada)
  {
    const dir = path.join(taller, 'downloads');
    const bajadas = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    if (!bajadas.length || bajadas.some((f) => !/^smoke-file( \(\d+\))?\.txt$/.test(f)) || bajadas.length > 2) failures.push(`descargas: en el taller quedaron ${JSON.stringify(bajadas)}`);
    else if (leer(path.join('downloads', 'smoke-file.txt')) !== 'downloaded by the smoke\n') failures.push(`descargas: smoke-file.txt quedó como ${JSON.stringify(leer(path.join('downloads', 'smoke-file.txt')))}`);
    if (!/^reveal .*downloads[\\/]smoke-file( \(\d+\))?\.txt$/m.test(leer('.opened.log') ?? '')) failures.push(`descargas: «Show in folder» no pidió mostrar el archivo: ${JSON.stringify(leer('.opened.log'))}`);
  }
  if (!fs.existsSync(path.join(taller, 'agent.db'))) failures.push('la base propia del agente no quedó en el disco');
  // el canvas: su base, y el archivo que exportó el guion
  if (!fs.existsSync(path.join(taller, 'canvas.db'))) failures.push('la base de los canvas no quedó en el disco');
  if (!fs.existsSync(path.join(taller, 'notes.db'))) failures.push('la base de las notas no quedó en el disco');
  if (leer(path.join('exports', 'sum.js')) !== 'const a = 1;\nconst b = 2;\nconsole.log(a + b);') failures.push(`el canvas exportado quedó como ${JSON.stringify(leer(path.join('exports', 'sum.js')))}`);
  if (!fs.existsSync(path.join(taller, 'code-workspace', 'out.txt'))) failures.push('run_code no dejó su archivo en el taller');
  // exportar un chat (1.45.0): el informe .html, el .md para analizar y el limpio, cada uno en su archivo
  {
    const salidas = path.join(taller, 'exports');
    const de = (re) => (fs.existsSync(salidas) ? fs.readdirSync(salidas).filter((f) => re.test(f)) : []);
    const html = de(/\.html$/);
    const analisis = de(/ \(analysis\)\.md$/);
    const limpio = de(/\.md$/).filter((f) => !/ \(analysis\)\.md$/.test(f));
    const texto = (f) => fs.readFileSync(path.join(salidas, f), 'utf8');
    if (html.length !== 1) failures.push(`exportar: quedaron ${html.length} informes .html en exports`);
    else {
      const t = texto(html[0]);
      if (!t.startsWith('<!DOCTYPE html>') || !t.includes('<h2>Conversation</h2>') || !t.includes('class="turn"')) failures.push('exportar: el .html no trae la conversación');
      if (!t.includes("font-family:'Inter';src:url(data:font/woff2;base64,")) failures.push('exportar: el .html no lleva Inter embebida (se vería con otra fuente sin la app)');
      if ((t.match(/<script/g) ?? []).length !== 1) failures.push('exportar: el .html trae un script que no es el suyo');
    }
    if (analisis.length !== 1) failures.push(`exportar: quedaron ${analisis.length} .md para analizar en exports`);
    else {
      const t = texto(analisis[0]);
      for (const cosa of ['## Context', '## Summary', '## Conversation', '### Turn 1', 'Chat exported from BlackCode']) if (!t.includes(cosa)) failures.push(`exportar: el .md para analizar no trae «${cosa}»`);
    }
    if (limpio.length !== 1) failures.push(`exportar: quedaron ${limpio.length} .md limpios en exports (¿uno pisó al otro?)`);
    else if (texto(limpio[0]).includes('## Conversation')) failures.push('exportar: el .md limpio salió con el formato para analizar');
    // (que las filas de tools guarden sus argumentos lo mira el guion, sección «vedada»: al final del humo esos chats ya se borraron)
  }
  // generate_image: las imágenes quedaron en archivos (images/<año-mes>/), y la que el guion guardó con «Save as…», en exports
  {
    const dirI = path.join(taller, 'images');
    const guardadas = fs.existsSync(dirI) ? fs.readdirSync(dirI).flatMap((mes) => fs.readdirSync(path.join(dirI, mes)).map((f) => path.join(dirI, mes, f))) : [];
    const esPng = (f) => { const b = fs.readFileSync(f); return b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG'; };
    if (guardadas.length < 11 || !guardadas.every((f) => /image-.*\.png$/.test(f) && esPng(f))) failures.push(`generate_image dejó ${guardadas.length} archivos en images (se esperaban al menos 11 PNG: 2, 4, 4 y 1 generadas, más las editadas)`);
    const exportadas = fs.existsSync(path.join(taller, 'exports')) ? fs.readdirSync(path.join(taller, 'exports')).filter((f) => /^image-.*\.png$/.test(f)) : [];
    if (exportadas.length !== 1 || !esPng(path.join(taller, 'exports', exportadas[0]))) failures.push(`«Save as…» de una imagen generada dejó ${exportadas.length} archivos en exports`);
  }
  // los servidores MCP: quedó el del humo, con su variable cifrada (que no esté en claro lo mira el repaso de arriba), y no el que se quitó
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, '_mcp.json'), 'utf8'));
    const s = m.servidores ?? [];
    if (s.length !== 1 || s[0].nombre !== 'Smoke' || typeof s[0].secreto !== 'string' || s[0].secreto.length < 20 || s[0].preguntar !== false || s[0].activo !== true || 'env' in s[0]) failures.push(`los servidores MCP guardados: ${JSON.stringify(s).slice(0, 300)}`);
  } catch { failures.push('los servidores MCP no quedaron guardados (falta _mcp.json)'); }
  // las tareas programadas: quedó la del agente que no se borró (las del agente de prueba se fueron con él), con su bandeja, y lo que escribió la que podía actuar (y no lo de la que no)
  try {
    const t = JSON.parse(fs.readFileSync(path.join(dir, '_tareas.json'), 'utf8')).lista ?? [];
    if (t.length !== 1 || t[0].titulo !== 'Smoke keeper' || t[0].activa !== true) failures.push(`las tareas guardadas: ${JSON.stringify(t).slice(0, 300)}`);
    const b = JSON.parse(fs.readFileSync(path.join(dir, '_tareas_bandeja.json'), 'utf8')).lista ?? [];
    if (b.length < 5 || !b.some((r) => r.titulo === 'Smoke writer' && r.actuo === true)) failures.push(`la bandeja de las tareas guardó ${b.length} resultados`);
  } catch { failures.push('las tareas programadas no quedaron guardadas (falta _tareas.json o _tareas_bandeja.json)'); }
  // la voz: quedó prendida, con su dirección y la llave del Echo cifrada (nunca en claro)
  try {
    const crudo = fs.readFileSync(path.join(dir, '_voz.json'), 'utf8');
    const v = JSON.parse(crudo);
    const llaveDeMentira = Buffer.alloc(32, 9).toString('base64');
    if (v.activa !== true || v.host !== 'fake-atom.local' || v.actua !== false || typeof v.llave !== 'string' || v.llave.length < 20) failures.push(`la config de la voz guardada: ${JSON.stringify({ ...v, llave: typeof v.llave })}`);
    if (crudo.includes(llaveDeMentira)) failures.push('la llave del Atom Echo quedó en claro en el disco');
    if (v.habla?.activa !== true || typeof v.habla?.python !== 'string' || !v.habla.python.endsWith('python.exe') || !String(v.habla?.muestra).endsWith('voice-sample.wav')) failures.push(`la respuesta hablada guardada: ${JSON.stringify(v.habla)}`);
  } catch { failures.push('la config de la voz no quedó guardada (falta _voz.json)'); }
  if (leer('voice-si.txt') !== 'said out loud\n') failures.push(`un turno de voz con «Let voice act» no dejó su archivo: ${JSON.stringify(leer('voice-si.txt'))}`);
  if (leer('voice-no.txt') !== null) failures.push('un turno de voz sin permiso escribió su archivo');
  if (leer('allowed.txt') !== 'next door\n') failures.push(`la carpeta de trabajo, al lado de la vedada, no recibió su archivo: ${JSON.stringify(leer('allowed.txt'))}`);
  if (leer('voice-ask.txt') !== null) failures.push('un turno de voz al que se le negó el permiso escribió su archivo');
  // «Let phone act» (1.43.0; niveles desde la 1.44.0): en la carpeta de las
  // llamadas del guion quedó lo aprobado (crear sin tarjeta, pisar con las
  // dos tarjetas aprobadas) y nada de lo que venció o se frenó; afuera de esa
  // carpeta, lo que escribió «Files» en Allow, que la papelera (rechazada) no
  // se llevó. La llamada del celu creó el suyo en la de fábrica, no lo pudo
  // pisar en Ask (eso pide la tarjeta, y en el celu no hay), sí en Allow, y
  // no lo pudo mandar a la papelera (pregunta siempre).
  if (leer(path.join('smoke-calls', 'call-note.txt')) !== 'two\n') failures.push(`en una llamada, call-note.txt quedó como ${JSON.stringify(leer(path.join('smoke-calls', 'call-note.txt')))}: se esperaba lo de la segunda tarjeta aprobada, no lo de la vencida ni lo de la frenada`);
  if (leer('smoke-calls-out.txt') !== 'allowed\n') failures.push(`en una llamada con «Files» en Allow, smoke-calls-out.txt quedó como ${JSON.stringify(leer('smoke-calls-out.txt'))}: se esperaba lo escrito sin tarjeta, y que la papelera rechazada no se lo llevara`);
  if (leer(path.join('blackcode-space', 'phone-new.txt')) !== 'allowed from the phone\n') failures.push(`la llamada del celu dejó phone-new.txt como ${JSON.stringify(leer(path.join('blackcode-space', 'phone-new.txt')))}: se esperaba lo pisado en Allow, y que la papelera no se lo llevara`);
  // …y los tiempos de las llamadas: cada turno que salió al modelo (marca
  // 'enviar') con el modelo y el proveedor con que salió de verdad (1.44.0:
  // con el modelo del agente quedaban vacíos), las marcas del permiso (con
  // 'permiso-fin:call', «Allow for this call») y de cómo terminó cada tool,
  // ninguna 'relleno' (1.44.0: al arrancar una tool ya no se dice nada), y
  // nada de lo dicho ni de los argumentos (ni rutas, ni frases).
  try {
    const crudo = fs.readFileSync(path.join(dir, 'llamadas-tiempos.jsonl'), 'utf8');
    const lineas = crudo.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const marcasDe = (l) => (Array.isArray(l.marcas) ? l.marcas : []).map((m) => m[0]);
    const marcas = new Set(lineas.flatMap(marcasDe));
    if (!lineas.length || !lineas.every((l) => typeof l.modelo === 'string' && typeof l.proveedor === 'string')) failures.push('llamadas-tiempos.jsonl: hay turnos sin modelo o sin proveedor');
    const salieron = lineas.filter((l) => marcasDe(l).includes('enviar'));
    const sinModelo = salieron.filter((l) => !l.modelo || !l.proveedor);
    if (!salieron.some((l) => l.conversacion === 'conv_smoke_actua') || sinModelo.length) failures.push(`llamadas-tiempos.jsonl: de ${salieron.length} turnos que salieron al modelo, ${sinModelo.length} quedaron sin modelo o sin proveedor (${JSON.stringify(sinModelo.slice(0, 3).map((l) => ({ conversacion: l.conversacion, turno: l.turno, modelo: l.modelo, proveedor: l.proveedor })))})`);
    for (const m of ['permiso', 'permiso-fin:allow', 'permiso-fin:call', 'permiso-fin:deny', 'permiso-fin:timeout', 'tool-fin:fs_write', 'tool-fin:fs_write:declined', 'tool-fin:shell_exec', 'tool-fin:fs_delete:declined']) if (!marcas.has(m)) failures.push(`llamadas-tiempos.jsonl: falta la marca ${m}`);
    if (marcas.has('relleno')) failures.push('llamadas-tiempos.jsonl: hay una marca «relleno»: al arrancar una tool se dijo algo');
    if (/call-note|smoke-call|phone-new|allowed|Te dejé|Hola Zac|Write-Output/.test(crudo)) failures.push('llamadas-tiempos.jsonl guardó texto o argumentos de una llamada');
  } catch (err) { failures.push(`llamadas-tiempos.jsonl no quedó o no se lee: ${err.message}`); }
  if (leer('task-si.txt') !== 'from a task\n') failures.push(`una tarea con «Let it act» no dejó su archivo: ${JSON.stringify(leer('task-si.txt'))}`);
  if (leer('task-no.txt') !== null) failures.push('una tarea de solo lectura escribió task-no.txt');
  const borrado = report.script?.chatBorrado;
  if (!borrado) failures.push('el guion no dijo qué chat borró');
  else if (files.some((f) => f.startsWith(`chat-${borrado}.`))) failures.push(`el documento del chat borrado sigue en el disco: ${files.filter((f) => f.startsWith(`chat-${borrado}.`)).join(', ')}`);
  return failures;
}

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-blackcode-'));
let ok = false;
try {
  const first = await run(1, data);
  if (first.ok) {
    const disk = checkDisk(data, first);
    // Lo que se le pidió a ElevenLabs: la voz, el modelo y el idioma elegidos,
    // en PCM a 24 kHz y con la llave pegada en Providers.
    {
      const voces = PEDIDOS_11.filter((p) => p.ruta === '/v2/voices');
      const dichos = PEDIDOS_11.filter((p) => p.ruta.startsWith('/v1/text-to-speech/'));
      if (!voces.length || voces.some((p) => !p.key.includes(MARCA_DE_LLAVE))) disk.push(`ElevenLabs: las voces no se pidieron con la llave de Providers (${voces.length} pedidos)`);
      if (!dichos.length) disk.push('ElevenLabs: «Say something» no le pidió audio');
      else if (!dichos.every((p) => p.ruta === '/v1/text-to-speech/smokezac/stream' && p.query.output_format === 'pcm_24000' && p.cuerpo?.model_id === 'eleven_flash_v2_5' && p.cuerpo?.language_code === 'es' && p.cuerpo?.text)) disk.push(`ElevenLabs: el audio no se pidió con lo elegido: ${JSON.stringify(dichos.map((p) => ({ ruta: p.ruta, query: p.query, cuerpo: p.cuerpo }))).slice(0, 400)}`);
      // Fish Audio: las voces propias (nunca la biblioteca) con la llave de
      // Providers, y el audio en PCM a 24 kHz con la voz y el modelo elegidos
      // (el modelo va en el encabezado).
      const vocesF = PEDIDOS_FISH.filter((p) => p.ruta === '/model');
      const dichosF = PEDIDOS_FISH.filter((p) => p.ruta === '/v1/tts');
      if (!vocesF.length || vocesF.some((p) => !p.key.includes(MARCA_DE_LLAVE) || p.query.self !== 'true')) disk.push(`Fish Audio: las voces no se pidieron con la llave de Providers, o se pidió la biblioteca (${JSON.stringify(vocesF.map((p) => p.query))})`);
      if (!dichosF.length) disk.push('Fish Audio: «Say something» no le pidió audio');
      else if (!dichosF.every((p) => p.metodo === 'POST' && p.modelo === 'drama-3' && p.cuerpo?.reference_id === 'smokezacfish00000000000000000000' && p.cuerpo?.format === 'pcm' && p.cuerpo?.sample_rate === 24000 && p.cuerpo?.language === 'es' && p.cuerpo?.text)) disk.push(`Fish Audio: el audio no se pidió con lo elegido: ${JSON.stringify(dichosF.map((p) => ({ modelo: p.modelo, cuerpo: p.cuerpo }))).slice(0, 400)}`);
      // …y lo que se le mandó a Scribe: el PCM de la frase tal cual, con el modelo, el idioma y los nombres
      const oidos = PEDIDOS_11.filter((p) => p.ruta === '/v1/speech-to-text');
      if (oidos.length !== 1) disk.push(`Scribe: se esperaba una frase transcripta y fueron ${oidos.length}`);
      else {
        const c = oidos[0].campos ?? {};
        if (!oidos[0].key.includes(MARCA_DE_LLAVE) || c.model_id !== 'scribe_v3' || c.file_format !== 'pcm_s16le_16' || c.language_code !== 'es' || !(oidos[0].audio > 3200) || oidos[0].audio % 2 || !c.keyterms?.includes('BlackCode')) disk.push(`Scribe: la frase no se mandó con lo elegido: ${JSON.stringify({ ...oidos[0], key: oidos[0].key.includes(MARCA_DE_LLAVE) }).slice(0, 400)}`);
      }
    }
    // Buscar una actualización: abierta desde el repo no hay updater; la
    // empaquetada le pregunta a GitHub de verdad, y cualquiera de las tres
    // respuestas vale (al día, hay una nueva, o no se pudo: sin red, o el
    // repo de releases todavía sin esa versión).
    const fase = first.script?.actualizacion;
    const valen = EXE ? ['al-dia', 'disponible', 'error'] : ['sin-soporte'];
    if (!valen.includes(fase)) disk.push(`buscar una actualización terminó en «${fase}» (${first.script?.actualizacionDice ?? ''}); ${EXE ? 'empaquetada' : 'desde el repo'} se esperaba: ${valen.join(', ')}`);
    if (disk.length) { first.ok = false; first.failures = disk; }
  }
  show(1, first);
  if (first.ok && UNA) {
    console.log('smoke: blackcode, una sola pasada (--una): no se probó que los datos vuelvan al reabrir');
    ok = true;
  } else if (first.ok) {
    const second = await run(2, data);
    show(2, second);
    ok = second.ok;
  }
} finally {
  if (process.env.RAD_SMOKE_KEEP) console.log(`smoke: blackcode, los datos quedaron en ${data}`);
  else fs.rmSync(data, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
