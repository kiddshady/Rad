// El ícono de Idiolect en la titlebar, horneado desde el código.
//
// Es la marca de siempre: un globo de diálogo con la virgulilla de la ñ
// adentro. La geometría es la de tools/icon.py del Idiolect viejo (el de Onyx,
// repo kiddshady/Idiolect), que dibujó build/icon.png y build/icon.ico: el
// globo en una grilla de 16 (2…14 × 2,6…11,2, radio 1,6, trazo 1,25), la cola
// que baja hasta (4,4; 13,8) y la virgulilla, un período de seno entre x 5,1 y
// 10,9. Mismos colores que ese ícono: el globo en #f2f4f7 y la virgulilla en
// #a78bfa.
//
// La titlebar va SIN baldosa (la baldosa es solo del ícono del escritorio y,
// si la app la quiere, de la bandeja). build/ no se toca: ese ícono ya está
// aprobado tal cual. Con --comparar escribe build/titlebar-comparar.png, el
// mismo dibujo sobre su baldosa a 256, para mirarlo al lado de build/icon.png.
//
//   npm run icon -w idiolect

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hexToRgb, rasterizeBare, sdSegment, encodePNG } from '../../../tools/icon-kit.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TILE = hexToRgb('#111115');
const INK = hexToRgb('#f2f4f7');
const ACCENT = hexToRgb('#a78bfa');

// Un rectángulo redondeado de medio ancho (hx, hy) y radio r, centrado en (cx, cy).
function sdCaja(x, y, cx, cy, hx, hy, r) {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Las capas del globo. `k` es cuánto ocupa la grilla de 16 en el lienzo (1 =
 * la grilla entera) y `dy` corre el dibujo en unidades de la grilla. `fondo`,
 * si viene, es el color de la baldosa; sin baldosa el hueco de la cola se borra.
 */
function globo(k, dy = 0, fondo = null) {
  const u = (v) => ((v - 8) * k) / 16;
  const X = (x) => u(x);
  const Y = (y) => u(y + dy);
  const w = (1.25 * k) / 16;
  const h = w / 2;
  const capas = [];
  if (fondo) capas.push({ color: fondo, sd: (x, y) => sdCaja(x, y, 0, 0, 0.5, 0.5, 0.22) });
  // El cuerpo: el contorno de la caja (2…14 × 2,6…11,2). Pillow pinta el
  // contorno HACIA ADENTRO de la caja: el borde de afuera es la caja, y el
  // centro del trazo va medio trazo (0,625) más adentro, con el radio igual.
  const m = 0.625;
  const cx = (X(2) + X(14)) / 2, cy = (Y(2.6) + Y(11.2)) / 2;
  const hx = (X(14 - m) - X(2 + m)) / 2, hy = (Y(11.2 - m) - Y(2.6 + m)) / 2, r = ((1.6 - m) * k) / 16;
  capas.push({ color: INK, sd: (x, y) => Math.abs(sdCaja(x, y, cx, cy, hx, hy, r)) - h });
  // El hueco del borde de abajo entre x 4,4 y 7,4, por donde sale la cola.
  const gx0 = X(4.4) + h, gx1 = X(7.4) - h, gy = Y(11.2);
  const hueco = (x, y) => sdCaja(x, y, (gx0 + gx1) / 2, gy, (gx1 - gx0) / 2, w, 0);
  capas.push(fondo ? { color: fondo, sd: hueco } : { erase: true, sd: hueco });
  // La cola: del centro del trazo de abajo en x 7,4 al pico (4,4; 13,8) y de
  // vuelta a x 4,4, con la unión y la punta redondas.
  const px = X(4.4), py = Y(13.8), ty = Y(11.2 - m);
  capas.push({ color: INK, sd: (x, y) => Math.min(sdSegment(x, y, X(7.4), ty, px, py, h), sdSegment(x, y, px, py, X(4.4), ty, h)) });
  // La virgulilla: un período de seno, como una cadena de segmentos cortos.
  const N = 64;
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    return [X(5.1 + 5.8 * t), Y(6.9 - 0.62 * Math.sin(2 * Math.PI * t))];
  });
  capas.push({
    color: ACCENT,
    sd: (x, y) => {
      let d = Infinity;
      for (let i = 0; i < N; i++) d = Math.min(d, sdSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], h));
      return d;
    },
  });
  return capas;
}

// En la grilla, el dibujo va de 2 a 14 de ancho (12 de 16) y de 2,6 a 14,425
// de alto (la punta redonda de la cola): se agranda para que ocupe el 86 % del
// lienzo, como el de Krums, y se sube 0,51 para que quede centrado de arriba a
// abajo (en la baldosa del escritorio va un poco bajo, y ahí se queda).
const TITLEBAR_DIBUJO = 0.86;
const K = (TITLEBAR_DIBUJO * 16) / 12;
export const TITLEBAR_SIZES = [16, 20, 24, 32, 40, 48];

const dir = path.join(APP, 'renderer', 'icono');
fs.mkdirSync(dir, { recursive: true });
for (const size of TITLEBAR_SIZES) fs.writeFileSync(path.join(dir, `${size}.png`), encodePNG(size, rasterizeBare(size, () => globo(K, -0.51))));
if (process.argv.includes('--comparar')) {
  fs.writeFileSync(path.join(APP, 'build', 'titlebar-comparar.png'), encodePNG(256, rasterizeBare(256, () => globo(0.86, 0, TILE))));
}
console.log(`titlebar: renderer/icono (${TITLEBAR_SIZES.join(', ')})`);
