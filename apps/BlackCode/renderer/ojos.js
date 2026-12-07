// Lo que corre en la página escondida de main/ojos.cjs: abrir un PDF (su texto,
// o sus páginas dibujadas), decodificar una imagen y armar la hoja de cuadros
// de un video. Va en una página aparte y sin puente a la app porque lo que
// abre son archivos de cualquier lado: si uno la rompe, se rompe sola.
//
// Los pedidos llegan por un puerto: { n, que, ...datos } → { n, ok } o { n, error }.
// Una imagen vuelve dos veces: `jpeg`, la que ve el modelo, y `chica`, la que
// se guarda con el chat (un libro mirado página por página lo haría enorme).

import * as pdfjs from '/vendor/pdfjs/pdf.mjs';

const V = new URL('/vendor/pdfjs/', location.href).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${V}pdf.worker.mjs`;

const LADO_CHICA = 900;
const bytes = async (canvas, quality) => new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer());
function lienzo(ancho, alto, fondo = '#ffffff') {
  const c = new OffscreenCanvas(Math.max(1, Math.round(ancho)), Math.max(1, Math.round(alto)));
  const x = c.getContext('2d');
  x.fillStyle = fondo; // un JPEG no tiene transparencia
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  return [c, x];
}
async function foto(c) {
  const k = Math.min(1, LADO_CHICA / Math.max(c.width, c.height));
  let chica = c;
  if (k < 1) {
    const [d, x] = lienzo(c.width * k, c.height * k);
    x.drawImage(c, 0, 0, d.width, d.height);
    chica = d;
  }
  return { jpeg: await bytes(c, 0.86), chica: await bytes(chica, 0.75), ancho: c.width, alto: c.height };
}

// ---------- PDF ----------
async function conPdf(datos, fn) {
  const tarea = pdfjs.getDocument({ data: datos, cMapUrl: `${V}cmaps/`, standardFontDataUrl: `${V}standard_fonts/`, wasmUrl: `${V}wasm/`, iccUrl: `${V}iccs/`, verbosity: 0 });
  try {
    return await fn(await tarea.promise);
  } catch (err) {
    if (err?.name === 'PasswordException') throw new Error('this PDF is password-protected');
    if (err?.name === 'InvalidPDFException') throw new Error('this is not a valid PDF, or it is damaged');
    throw err;
  } finally {
    tarea.destroy().catch(() => {});
  }
}
async function textoDe(pagina) {
  const { items } = await pagina.getTextContent();
  // (el guion blando es el guion de los libros de McGraw Hill: ver vendor-pdfjs.mjs)
  return items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('').replace(/\u00AD/g, '-').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const dibujo = (blob) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => { resolve(img); URL.revokeObjectURL(url); };
  img.onerror = () => { reject(new Error('not an image')); URL.revokeObjectURL(url); };
  img.src = url;
});

const HACER = {
  /** El texto de `desde` a `hasta`; para al pasar `max` caracteres. */
  pdfTexto: ({ datos, desde, hasta, max }) => conPdf(datos, async (pdf) => {
    const paginas = [];
    let largo = 0;
    for (let n = desde; n <= Math.min(hasta, pdf.numPages); n++) {
      const p = await pdf.getPage(n);
      const texto = await textoDe(p);
      p.cleanup();
      // la primera va siempre; una que ya no entra queda para el pedido siguiente
      if (paginas.length && largo + texto.length > max) break;
      paginas.push({ n, texto });
      largo += texto.length;
    }
    return { total: pdf.numPages, paginas };
  }),
  /** Las páginas pedidas, dibujadas con `lado` píxeles de lado largo. */
  pdfFotos: ({ datos, desde, hasta, lado }) => conPdf(datos, async (pdf) => {
    const fotos = [];
    for (let n = desde; n <= Math.min(hasta, pdf.numPages); n++) {
      const p = await pdf.getPage(n);
      const base = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({ scale: lado / Math.max(base.width, base.height) });
      const [c, x] = lienzo(viewport.width, viewport.height);
      // (intent print: el de pantalla espera cuadros de animación, y una página escondida no los tiene)
      await p.render({ canvas: null, canvasContext: x, viewport, intent: 'print' }).promise;
      fotos.push({ n, ...(await foto(c)) });
      p.cleanup();
    }
    return { total: pdf.numPages, fotos };
  }),

  // ---------- Imágenes ----------
  async imagen({ datos, tipo, lado }) {
    const blob = new Blob([datos], { type: tipo });
    const svg = tipo === 'image/svg+xml';
    // (un <img> solo para un SVG, que es lo único que createImageBitmap no abre:
    // con una foto, su decode() espera un cuadro que una página escondida no da)
    const img = await (svg ? dibujo(blob) : createImageBitmap(blob)).catch(() => { throw new Error('this image cannot be decoded'); });
    const w = img.width || 1024;
    const h = img.height || 1024;
    const k = svg ? 1024 / Math.max(w, h) : Math.min(1, lado / Math.max(w, h));
    const [c, x] = lienzo(w * k, h * k);
    x.drawImage(img, 0, 0, c.width, c.height);
    img.close?.();
    return { original: [w, h], ...(await foto(c)) };
  },

  // ---------- La hoja de cuadros de un video ----------
  // Todos en una sola imagen, con su tiempo escrito en la esquina. Las columnas
  // son las que dejan los cuadros más grandes sin huecos al final (un video
  // vertical entra en más columnas que uno apaisado).
  async hoja({ cuadros, lado }) {
    const fotos = await Promise.all(cuadros.map(async (q) => ({ rotulo: q.rotulo, img: await createImageBitmap(new Blob([q.datos], { type: 'image/png' })) })));
    const { width: w, height: h } = fotos[0].img;
    const aire = 6;
    let mejor = null;
    for (let cols = 1; cols <= fotos.length; cols++) {
      const filas = Math.ceil(fotos.length / cols);
      const k = Math.min((lado - aire * (cols - 1)) / (cols * w), (lado - aire * (filas - 1)) / (filas * h));
      const vale = (k * fotos.length) / (cols * filas);
      if (!mejor || vale > mejor.vale + 1e-6) mejor = { cols, filas, k, vale };
    }
    const { cols, filas } = mejor;
    const k = Math.min(mejor.k, 1);
    const aw = Math.round(w * k);
    const ah = Math.round(h * k);
    const [c, x] = lienzo(cols * aw + aire * (cols - 1), filas * ah + aire * (filas - 1), '#000000');
    const letra = Math.max(14, Math.round(Math.min(aw, ah) / 14));
    x.font = `600 ${letra}px "Segoe UI", sans-serif`;
    x.textBaseline = 'middle';
    fotos.forEach(({ img, rotulo }, i) => {
      const px = (i % cols) * (aw + aire);
      const py = Math.floor(i / cols) * (ah + aire);
      x.drawImage(img, px, py, aw, ah);
      const ancho = x.measureText(rotulo).width + letra;
      x.fillStyle = 'rgba(0, 0, 0, 0.72)';
      x.fillRect(px, py, ancho, letra * 1.6);
      x.fillStyle = '#ffffff';
      x.fillText(rotulo, px + letra / 2, py + letra * 0.85);
      img.close();
    });
    return { cols, filas, ...(await foto(c)) };
  },
};

window.addEventListener('message', (e) => {
  if (e.source !== window || e.data !== 'ojos:puerto' || !e.ports[0]) return;
  const puerto = e.ports[0];
  puerto.onmessage = async ({ data: { n, que, ...datos } }) => {
    try { puerto.postMessage({ n, ok: await HACER[que](datos) }); } catch (err) { puerto.postMessage({ n, error: String(err?.message || err) }); }
  };
  puerto.postMessage({ listo: true });
});
