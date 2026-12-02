'use strict';

// Achicar una imagen antes de mandársela a un modelo. Lo que adjunta el
// redactor ya llega achicado (renderer/adjuntos.js, con un canvas); esto es
// para lo que entra por otro lado: una foto mandada como archivo por Telegram
// (hasta 10 MB, sin tocar) o una imagen pesada de un chat viejo. Anthropic
// rechaza una imagen de más de 5 MB, y como cada turno reenvía el chat, el
// chat quedaba roto para siempre (auditoría, 02/12/2026).
//
// Usa nativeImage de Electron. Sin Electron (un test con node pelado), o con
// un formato que nativeImage no lee, devuelve la imagen como vino.

const LADO = 1568; // el mismo lado largo que el redactor
const CALIDAD = 85;

function nativo() {
  try {
    const e = require('electron');
    return typeof e === 'object' && e?.nativeImage ? e.nativeImage : null;
  } catch { return null; }
}

/** Los bytes de una imagen, achicados a LADO px de lado largo, como JPEG.
 *  Devuelve { datos, tipo }; si no pudo, los mismos que recibió. */
function achicar(datos, tipo) {
  const ni = nativo();
  if (!ni || !Buffer.isBuffer(datos) || !datos.length) return { datos, tipo };
  try {
    const img = ni.createFromBuffer(datos);
    if (img.isEmpty()) return { datos, tipo };
    const { width, height } = img.getSize();
    const k = Math.min(1, LADO / Math.max(width, height));
    if (k < 1) {
      // Más grande que el tope: va achicada SIEMPRE, en el formato que pese
      // menos (un PNG de texto o de dibujo plano puede pesar menos que el JPEG).
      const chica = img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'best' });
      const jpeg = chica.toJPEG(CALIDAD);
      const png = chica.toPNG();
      return png.length && png.length < jpeg.length ? { datos: png, tipo: 'image/png' } : { datos: jpeg, tipo: 'image/jpeg' };
    }
    // Del tamaño justo pero pesada: en JPEG, si así pesa menos.
    const jpeg = img.toJPEG(CALIDAD);
    return jpeg.length && jpeg.length < datos.length ? { datos: jpeg, tipo: 'image/jpeg' } : { datos, tipo };
  } catch {
    return { datos, tipo };
  }
}

/** Lo mismo con una data URL. */
function achicarDataUrl(url) {
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(String(url ?? ''));
  if (!m) return url;
  const r = achicar(Buffer.from(m[2], 'base64'), m[1]);
  return `data:${r.tipo};base64,${r.datos.toString('base64')}`;
}

/** Cuántos bytes tiene la imagen de una data URL (sin decodificarla). */
const pesoDe = (url) => {
  const s = String(url ?? '');
  const i = s.indexOf(',');
  return i < 0 ? 0 : Math.floor(((s.length - i - 1) * 3) / 4);
};

// ---------- Qué imágenes del chat viajan ----------
// Cada turno reenvía el chat entero, y hasta la 1.36.0 también TODAS sus
// imágenes: un chat con muchas terminaba en un 413 (Anthropic corta en unos
// 32 MB y 100 imágenes) o un 400, y desde ahí fallaba cada turno igual. Ahora
// viajan las de los mensajes más recientes, hasta un tope de cantidad y de
// peso; las de antes se quedan en el chat (se ven y se pueden editar con
// generate_image: run.adjuntas las toma del chat entero) y el modelo lee una
// nota en su lugar. El corte es por mensaje y contiguo desde el final: un
// mensaje viaja con todas sus imágenes o con ninguna.
const IMAGENES_QUE_VIAJAN = 8;
const PESO_QUE_VIAJA = 16 * 1024 * 1024; // bytes de imagen en total
// Lo más pesada que puede ser UNA imagen (Anthropic rechaza las de más de 5 MB).
const IMAGEN_MAX = Math.floor(4.5 * 1024 * 1024);

const notaDeRecortadas = (n) => `[${n} image${n === 1 ? ' was' : 's were'} attached to this message earlier. ${n === 1 ? 'It is' : 'They are'} no longer sent with each request, to keep the chat small enough to send; if you need to look at ${n === 1 ? 'it' : 'them'} again, ask the user to attach ${n === 1 ? 'it' : 'them'} again.]`;

/** Los mensajes como viajan: las imágenes de los más recientes (achicadas si
 *  alguna pasa el tope de una) y una nota en los demás. El último mensaje
 *  viaja siempre con las suyas: son las que el usuario acaba de mandar. */
function recortar(mensajes, { max = IMAGENES_QUE_VIAJAN, peso = PESO_QUE_VIAJA, imagenMax = IMAGEN_MAX, achicarla = achicarDataUrl } = {}) {
  const lista = Array.isArray(mensajes) ? mensajes : [];
  let cuenta = 0;
  let bytes = 0;
  let cortado = false;
  const out = new Array(lista.length);
  for (let i = lista.length - 1; i >= 0; i--) {
    const m = lista[i];
    if (!m?.imagenes?.length) { out[i] = m; continue; }
    const imagenes = m.imagenes.map((u) => (pesoDe(u) > imagenMax ? achicarla(u) : u));
    const b = imagenes.reduce((s, u) => s + pesoDe(u), 0);
    const ultimo = i === lista.length - 1;
    if (!cortado && (ultimo || (cuenta + imagenes.length <= max && bytes + b <= peso))) {
      cuenta += imagenes.length;
      bytes += b;
      out[i] = { ...m, imagenes };
      continue;
    }
    cortado = true;
    const { imagenes: _fuera, ...resto } = m;
    const texto = String(m.texto ?? '');
    const nota = notaDeRecortadas(m.imagenes.length);
    out[i] = { ...resto, texto: texto.trim() ? `${texto}\n\n${nota}` : nota };
  }
  return out;
}

module.exports = { achicar, achicarDataUrl, pesoDe, recortar, LADO, IMAGENES_QUE_VIAJAN, PESO_QUE_VIAJA, IMAGEN_MAX };
