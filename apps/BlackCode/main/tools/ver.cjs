'use strict';
// fs_view: los ojos del modelo sobre un archivo del disco. Una imagen, las
// páginas de un PDF (un escaneo, una fórmula, un gráfico) o un video, que se
// desarma en cuadros: una sola hoja con los cuadros en orden y el tiempo
// escrito en cada uno. Fran la pidió el 07/12/2026, junto con adjuntar por ruta.
//
// Las imágenes van por run._capturas, como las de screen_capture: cada
// proveedor se las adjunta al modelo a su manera. Al chat sale una versión
// chica (ver renderer/ojos.js). Solo la recibe un modelo que ve (motor.CON_OJOS).
//
// Los cuadros los saca el ffmpeg del usuario (main/ffmpeg.cjs). El sonido no.

const fsp = require('node:fs/promises');
const path = require('node:path');
const { resolverEn } = require('./base.cjs');
const { argsDigest } = require('./motor.cjs');
const { rango, RANGO_MAL, IMAGENES, ES_VIDEO, PDF_MAX_BYTES, pesa } = require('./fs.cjs');
const ffmpeg = require('../ffmpeg.cjs');

const LADO = 1568; // el mismo lado largo que una captura y un adjunto
const IMAGEN_MAX_BYTES = 60 << 20;
const PAGINAS = 4; // por llamada: las que entran en la fila del chat
const CUADROS = 9;
const CUADROS_MAX = 16;
const A_LA_VEZ = 4;

let ojos = null;
let correr = ffmpeg.correr;
/** `ojos`: la página escondida (main/ojos.cjs). `correr`: el de ffmpeg.cjs, para un test. */
function configurar(deps = {}) {
  if ('ojos' in deps) ojos = deps.ojos || null;
  if (typeof deps.correr === 'function') correr = deps.correr;
}

/** Segundos, o «1:23», «1:02:03.5». null si no vino; NaN si no se entiende. */
function segundos(v) {
  if (v == null || String(v).trim() === '') return null;
  const s = String(v).trim().replace(/s$/i, '');
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return NaN;
  return s.split(':').reduce((t, x) => t * 60 + Number(x), 0);
}
/** 83.46 → «1:23.4». Con décimas solo si hacen falta. */
function reloj(t, decimas = true) {
  const d = Math.floor(t * 10 + 1e-6);
  const s = Math.floor(d / 10);
  const dos = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${dos(m)}` : m}:${dos(s % 60)}${decimas && d % 10 ? `.${d % 10}` : ''}`;
}
/** Los momentos a mirar: el centro de cada tramo, así entran el principio y el
 *  final sin caer en el cuadro negro de las puntas. Uno solo es `desde`. */
function momentos(desde, hasta, n, pidioDesde) {
  if (n === 1 && pidioDesde) return [desde];
  return Array.from({ length: n }, (_, i) => desde + ((hasta - desde) * (i + 0.5)) / n);
}

/** Cómo se acomodan n cuadros de w×h en una hoja cuadrada: las columnas que los
 *  dejan más grandes (un video vertical entra en más que uno apaisado). Entre
 *  dos casi iguales, la que no deja lugares vacíos. */
function grilla(n, w, h) {
  let mejor = null;
  let llena = null;
  for (let cols = 1; cols <= n; cols++) {
    const filas = Math.ceil(n / cols);
    const vale = (Math.min(1 / (cols * w), 1 / (filas * h)) * n) / (cols * filas);
    const esta = { cols, filas, vale, huecos: cols * filas - n };
    if (!mejor || vale > mejor.vale * 1.0001) mejor = esta;
    if (!esta.huecos && (!llena || vale > llena.vale * 1.0001)) llena = esta;
  }
  return llena.vale >= mejor.vale * 0.9 ? llena : mejor;
}
/** De n para arriba, la primera cantidad que llena la hoja. Un lugar vacío se
 *  leía como un cuadro negro del video (Fran, 07/12/2026: 9 cuadros en 5 × 2). */
function sinHuecos(n, w, h) {
  for (let m = n; m <= CUADROS_MAX; m++) if (!grilla(m, w, h).huecos) return m;
  return n;
}

const dataUrl = (b) => `data:image/jpeg;base64,${Buffer.from(b).toString('base64')}`;
function mostrar(run, nombre, fotos) {
  for (const f of fotos) (run._capturas ??= []).push(dataUrl(f.jpeg));
  run.notify('tool:artifact', { reqId: run.reqId, images: fotos.map((f) => ({ name: f.nombre ?? `${nombre}.jpg`, dataUrl: dataUrl(f.chica) })) });
}

async function datosDelVideo(abs, signal) {
  const salida = await correr(['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'format=duration:stream=codec_type,width,height,avg_frame_rate:stream_disposition=attached_pic:stream_side_data=rotation', '-of', 'json', abs], { comando: 'ffprobe', que: 'video', signal });
  const { format = {}, streams = [] } = JSON.parse(salida.toString('utf8') || '{}');
  // (la tapa de un archivo de audio figura como un video de un cuadro)
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!v) throw new Error('this file has no video in it');
  const [a, b] = String(v.avg_frame_rate || '').split('/').map(Number);
  // (un video filmado con el celu parado se guarda acostado, con la vuelta que hay que darle)
  const girado = Math.abs(Number(v.side_data_list?.find((x) => x.rotation != null)?.rotation) || 0) % 180 === 90;
  const [ancho, alto] = girado ? [v.height, v.width] : [v.width, v.height];
  return { dura: Number(format.duration) > 0 ? Number(format.duration) : null, ancho, alto, fps: a > 0 && b > 0 ? Math.round(a / b) : null, sonido: streams.some((s) => s.codec_type === 'audio') };
}

/** El cuadro de un momento, en PNG; null si ahí ya no hay video. */
async function cuadro(abs, t, lado, signal) {
  // (-ss antes de -i: salta al momento sin decodificar todo lo anterior. Solo
  // archivos: una lista de reproducción disfrazada de .mp4 no sale a la red)
  const png = await correr(['-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file', '-ss', t.toFixed(3), '-i', abs, '-map', '0:V:0', '-frames:v', '1',
    '-vf', `scale=w=${lado}:h=${lado}:force_original_aspect_ratio=decrease`, '-pix_fmt', 'rgb24', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'], { que: 'video', signal });
  return png.length ? png : null;
}

async function verVideo(run, abs, { start, end, frames }) {
  const signal = run.ac?.signal;
  const nombre = path.basename(abs);
  const pideDesde = segundos(start);
  const pideHasta = segundos(end);
  if (Number.isNaN(pideDesde) || Number.isNaN(pideHasta)) throw new Error('start and end are seconds (12.5) or a time ("1:23")');
  const d = await datosDelVideo(abs, signal);
  const n = sinHuecos(Math.min(CUADROS_MAX, Math.max(1, Math.round(Number(frames) || CUADROS))), d.ancho || 16, d.alto || 9);
  const desde = pideDesde ?? 0;
  // (una grabación de pantalla puede no decir cuánto dura: va un cuadro por segundo)
  const hasta = Math.min(pideHasta ?? Infinity, d.dura ?? (pideHasta ?? desde + n));
  if (desde >= hasta) throw new Error(d.dura && desde >= d.dura ? `start is past the end: this video is ${reloj(d.dura)} long` : 'end has to be after start');
  const cuando = momentos(desde, hasta, n, pideDesde != null);
  const lado = n === 1 ? LADO : n <= 4 ? 900 : 640;
  const pngs = new Array(cuando.length).fill(null);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, cuando.length) }, async () => {
    while (i < cuando.length) { const yo = i++; pngs[yo] = await cuadro(abs, cuando[yo], lado, signal); }
  }));
  const cuadros = cuando.map((t, k) => ({ rotulo: reloj(t), datos: pngs[k] })).filter((q) => q.datos);
  if (!cuadros.length) throw new Error(`no frame could be read between ${reloj(desde)} and ${reloj(hasta)}`);
  // (si el final no dio algún cuadro puede quedar un lugar vacío: va en gris, y se dice)
  const { cols, filas, huecos } = grilla(cuadros.length, d.ancho || 16, d.alto || 9);
  const hoja = await ojos.pedir('hoja', { cuadros, cols, filas, lado: LADO }, { signal });
  mostrar(run, nombre, [hoja]);
  const uno = cuadros.length === 1;
  return [
    `${nombre}: video, ${d.dura ? `${reloj(d.dura)} long` : 'length unknown'}, ${d.ancho}×${d.alto}${d.fps ? `, ${d.fps} fps` : ''}, ${d.sonido ? 'with sound (not included here: you only see it)' : 'no sound'}.`,
    uno ? `The frame at ${cuadros[0].rotulo} is attached.`
      : `One image is attached with ${cuadros.length} frames from ${reloj(desde)} to ${reloj(hasta)}, in order (left to right, then down; ${cols} per row), each with its time in the corner: ${cuadros.map((q) => q.rotulo).join(', ')}.${huecos ? ' The plain gray area at the end is not part of the video.' : ''}`,
    `What happens between frames is not visible. To look closer, pass a shorter start and end${uno ? '' : ', or start with frames: 1 for one large frame'}.`,
  ].join('\n');
}

async function verPdf(run, abs, size, pages) {
  if (size > PDF_MAX_BYTES) throw new Error(`this PDF is too big to open here (${pesa(size)}; the limit is ${pesa(PDF_MAX_BYTES)})`);
  const r = rango(pages);
  if (!r) throw new Error(RANGO_MAL);
  const nombre = path.basename(abs);
  const { total, fotos } = await ojos.pedir('pdfFotos', { datos: await fsp.readFile(abs), desde: r.desde, hasta: Math.min(r.hasta, r.desde + PAGINAS - 1), lado: LADO }, { signal: run.ac?.signal });
  if (!fotos.length) throw new Error(`there is no page ${r.desde}: this PDF has ${total} page${total === 1 ? '' : 's'}`);
  mostrar(run, nombre, fotos.map((f) => ({ ...f, nombre: `${nombre} p${f.n}.jpg` })));
  const ultima = fotos.at(-1).n;
  return `${nombre}: ${fotos.length === 1 ? `page ${ultima} is` : `pages ${r.desde} to ${ultima} are`} attached as ${fotos.length === 1 ? 'an image' : 'images, in order'} (the PDF has ${total} page${total === 1 ? '' : 's'}).${ultima < Math.min(r.hasta, total) ? ` Up to ${PAGINAS} per call: continue with pages: "${ultima + 1}-${Number.isFinite(r.hasta) ? Math.min(r.hasta, total) : ''}".` : ''}`;
}

async function verImagen(run, abs, size, tipo) {
  if (size > IMAGEN_MAX_BYTES) throw new Error(`this image is too big to open here (${pesa(size)})`);
  const f = await ojos.pedir('imagen', { datos: await fsp.readFile(abs), tipo, lado: LADO }, { signal: run.ac?.signal });
  mostrar(run, path.basename(abs), [f]);
  const [w, h] = f.original;
  return `${path.basename(abs)}: the image is attached (${w}×${h}${f.ancho === w ? '' : `, shown at ${f.ancho}×${f.alto}`}${tipo === 'image/gif' ? '; only its first frame' : ''}).`;
}

async function runFsView(run, args = {}) {
  run.notify('tool:activity', { reqId: run.reqId, kind: 'fs_view', label: argsDigest('fs_view', args) });
  if (!String(args.path ?? '').trim()) return 'error: path is required';
  if (run.ve !== true) return 'error: this model does not take images, so it cannot look at files';
  if (!ojos) return 'error: fs_view is not available in this session';
  try {
    const abs = resolverEn(run, args.path);
    const st = await fsp.stat(abs);
    if (!st.isFile()) return 'error: that is not a file';
    const tipo = IMAGENES[path.extname(abs).toLowerCase()];
    if (tipo) return await verImagen(run, abs, st.size, tipo);
    if (/\.pdf$/i.test(abs)) return await verPdf(run, abs, st.size, args.pages);
    if (ES_VIDEO.test(abs)) return await verVideo(run, abs, args);
    return 'error: fs_view opens images, PDF files and videos. For text use fs_read; for any other format, open it with code (run_code)';
  } catch (err) {
    return `error: ${String(err?.message || err)}`;
  }
}

module.exports = { runners: { fs_view: runFsView }, configurar, segundos, reloj, momentos, grilla, sinHuecos, PAGINAS, CUADROS, CUADROS_MAX };
