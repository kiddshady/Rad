// Test de fs_view (apps/BlackCode/main/tools/ver.cjs), con node pelado: la
// página escondida y ffmpeg son de mentira. Que de verdad dibujen un PDF lo
// prueba el humo.
// Uso: node tools/test-blackcode-tools-ver.mjs
//
// Lo que fija:
//   - solo mira un modelo que ve;
//   - la imagen grande va al modelo y la chica al chat;
//   - un PDF, de a cuatro páginas, y dice cómo seguir;
//   - un video: en qué momentos se sacan los cuadros, en orden aunque ffmpeg
//     los devuelva desordenados, y ninguno sale a la red.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'BlackCode', 'main', 'tools');
const { runners, configurar, segundos, reloj, momentos, grilla, sinHuecos } = require(path.join(TOOLS, 'ver.cjs'));

const fallas = [];
let n = 0;
const ok = (que, cond, extra = '') => { n++; if (!cond) fallas.push(`${que}${extra ? ` [${extra}]` : ''}`); };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-ver-'));
for (const f of ['a.png', 'libro.pdf', 'clase.mp4', 'nota.txt', 'tema.webm']) fs.writeFileSync(path.join(DIR, f), 'x');

const corrida = (mas = {}) => { const run = { reqId: 1, cwd: DIR, ve: true, arte: [], notify: (c, d) => { if (c === 'tool:artifact') run.arte.push(...d.images); }, ...mas }; return run; };
const ver = runners.fs_view;
const texto = (url) => Buffer.from(url.split(',')[1], 'base64').toString();
const foto = (x) => ({ jpeg: Buffer.from(`grande ${x}`), chica: Buffer.from(`chica ${x}`), ancho: 1568, alto: 900 });

try {
  ok('segundos', segundos(12.5) === 12.5 && segundos('1:23') === 83 && segundos('1:02:03.5') === 3723.5 && segundos('40s') === 40 && segundos('') === null && segundos(undefined) === null && Number.isNaN(segundos('ayer')));
  ok('reloj', reloj(83.46) === '1:23.4' && reloj(5) === '0:05' && reloj(3723) === '1:02:03', [reloj(83.46), reloj(5), reloj(3723)].join());
  ok('momentos: el centro de cada tramo', momentos(0, 90, 9, false).join() === '5,15,25,35,45,55,65,75,85');
  ok('momentos: uno solo es el que se pidió', momentos(70, 83, 1, true).join() === '70');

  // La hoja no deja lugares vacíos, que parecían cuadros negros del video.
  for (const [w, h] of [[16, 9], [4, 3], [1, 1], [9, 16], [420, 936], [21, 9], [9, 21]]) {
    for (let m = 1; m <= 16; m++) {
      const va = sinHuecos(m, w, h);
      ok(`hoja de ${m} cuadros de ${w}×${h}, sin huecos`, va >= m && va <= 16 && va - m <= 3 && grilla(va, w, h).huecos === 0, `${va}: ${JSON.stringify(grilla(va, w, h))}`);
    }
  }
  ok('un video apaisado, 3 × 3; el de un celu, 5 × 2', sinHuecos(9, 16, 9) === 9 && grilla(9, 16, 9).cols === 3 && sinHuecos(9, 420, 936) === 10 && grilla(10, 420, 936).cols === 5);

  ok('sin página escondida', await ver(corrida(), { path: 'a.png' }) === 'error: fs_view is not available in this session');
  const pedidos = [];
  let sonda = { format: { duration: '90' }, streams: [{ codec_type: 'video', width: 1280, height: 720, avg_frame_rate: '30000/1001' }, { codec_type: 'audio' }] };
  const llamadas = [];
  configurar({
    ojos: { async pedir(que, d) {
      pedidos.push({ que, ...d });
      if (que === 'imagen') return { original: [3000, 2000], ...foto('img') };
      if (que === 'hoja') return foto('hoja');
      const fotos = [];
      for (let i = d.desde; i <= Math.min(d.hasta, 30); i++) fotos.push({ n: i, ...foto(`p${i}`) });
      return { total: 30, fotos };
    } },
    async correr(args, op) {
      llamadas.push(args);
      if (op.comando === 'ffprobe') return Buffer.from(JSON.stringify(sonda));
      const t = Number(args[args.indexOf('-ss') + 1]);
      await new Promise((r) => setTimeout(r, 30 - t / 4)); // los últimos llegan primero
      return Buffer.from(`png ${t}`);
    },
  });

  let run = corrida({ ve: false });
  let out = await ver(run, { path: 'a.png' });
  ok('un modelo que no ve no mira', out.startsWith('error: this model does not take images') && !run._capturas && !pedidos.length, out);

  run = corrida();
  out = await ver(run, { path: 'a.png' });
  ok('imagen: la grande al modelo y la chica al chat', texto(run._capturas[0]) === 'grande img' && texto(run.arte[0].dataUrl) === 'chica img' && run._capturas.length === 1);
  ok('imagen: dice su tamaño real', out === 'a.png: the image is attached (3000×2000, shown at 1568×900).', out);

  run = corrida();
  out = await ver(run, { path: 'libro.pdf', pages: '5-20' });
  ok('PDF: cuatro páginas por llamada, y cómo seguir', run._capturas.map(texto).join() === 'grande p5,grande p6,grande p7,grande p8' && out.endsWith('continue with pages: "9-20".'), out);
  ok('PDF: cada una con su nombre en el chat', run.arte.map((x) => x.name).join() === 'libro.pdf p5.jpg,libro.pdf p6.jpg,libro.pdf p7.jpg,libro.pdf p8.jpg');
  out = await ver(corrida(), { path: 'libro.pdf', pages: 31 });
  ok('PDF: una página que no hay', out === 'error: there is no page 31: this PDF has 30 pages', out);

  run = corrida();
  out = await ver(run, { path: 'clase.mp4' });
  const hoja = pedidos.at(-1);
  ok('video: una sola imagen', run._capturas.length === 1 && hoja.que === 'hoja');
  ok('video: nueve cuadros, en orden y cada uno con su tiempo', hoja.cuadros.map((q) => `${q.rotulo}=${q.datos}`).join() === [5, 15, 25, 35, 45, 55, 65, 75, 85].map((t) => `${reloj(t)}=png ${t}`).join(), hoja.cuadros.map((q) => q.rotulo).join());
  ok('video: dice qué es y que no lo oye', out.startsWith('clase.mp4: video, 1:30 long, 1280×720, 30 fps, with sound (not included here: you only see it).'), out);
  ok('video: ffmpeg solo abre archivos', llamadas.length === 10 && llamadas.every((a) => a[a.indexOf('-protocol_whitelist') + 1] === 'file'));
  await ver(corrida(), { path: 'clase.mp4', start: '1:10', end: '1:14', frames: 2 });
  ok('video: un tramo', pedidos.at(-1).cuadros.map((q) => q.rotulo).join() === '1:11,1:13');
  await ver(corrida(), { path: 'clase.mp4', frames: 99 });
  ok('video: hasta 16 cuadros', pedidos.at(-1).cuadros.length === 16);
  out = await ver(corrida(), { path: 'clase.mp4', start: 200 });
  ok('video: pasado del final', out === 'error: start is past the end: this video is 1:30 long', out);
  out = await ver(corrida(), { path: 'clase.mp4', start: 'ayer' });
  ok('video: un tiempo que no se entiende', out.startsWith('error: start and end are seconds'), out);
  sonda = { format: {}, streams: [{ codec_type: 'video', width: 640, height: 480, avg_frame_rate: '0/0' }] };
  out = await ver(corrida(), { path: 'tema.webm', frames: 3 });
  ok('video: sin duración, un cuadro por segundo', pedidos.at(-1).cuadros.map((q) => q.rotulo).join() === '0:00.5,0:01.5,0:02.5' && out.includes('length unknown, 640×480, no sound'), out);
  sonda = { format: { duration: '10' }, streams: [{ codec_type: 'video', width: 1920, height: 1080, avg_frame_rate: '30/1', side_data_list: [{ rotation: -90 }] }] };
  out = await ver(corrida(), { path: 'clase.mp4' });
  ok('video: filmado con el celu parado, es vertical', out.includes('1080×1920') && pedidos.at(-1).cuadros.length === pedidos.at(-1).cols * pedidos.at(-1).filas, out);
  sonda = { format: { duration: '200' }, streams: [{ codec_type: 'video', disposition: { attached_pic: 1 } }, { codec_type: 'audio' }] };
  out = await ver(corrida(), { path: 'clase.mp4' });
  ok('la tapa de un audio no es un video', out === 'error: this file has no video in it', out);

  out = await ver(corrida(), { path: 'nota.txt' });
  ok('un texto manda a fs_read', out.startsWith('error: fs_view opens images, PDF files and videos. For text use fs_read'), out);
  ok('falta la ruta', await ver(corrida(), {}) === 'error: path is required');
  out = await ver(corrida(), { path: '.' });
  ok('una carpeta', out === 'error: that is not a file', out);
} finally { fs.rmSync(DIR, { recursive: true, force: true }); }

if (fallas.length) { console.error(`fs_view: ${fallas.length} de ${n} fallaron\n  - ${fallas.join('\n  - ')}`); process.exit(1); }
console.log(`fs_view: ${n} aserciones bien`);
