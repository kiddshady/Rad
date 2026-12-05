// El ícono de Krums, horneado desde el código.
//
// Una moneda (el anillo, en el acento de classic) con una línea de precio
// adentro (en la tinta primaria): seguir un token, no comprarlo. Va sobre la
// baldosa del fondo de la piel. Si cambian los tokens, se vuelve a correr
// (npm run icon -w krums).
//
// Escribe build/icon.png (1024) y build/icon.ico (16 a 256), los de la
// bandeja (build/tray.ico y build/tray-dark.ico) y el de la titlebar:
// renderer/icono/<px>.png, el mismo dibujo sin baldosa a cada tamaño (16 px
// por cada densidad de pantalla: 1x, 1,25x, 1,5x, 2x, 2,5x y 3x).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hexToRgb, readToken, rasterize, rasterizeBare, sdRing, sdSegment, encodePNG, encodeICO, ICO_SIZES } from '../../../tools/icon-kit.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIN_CSS = fs.readFileSync(path.join(APP, '..', '..', 'packages', 'skin-classic', 'tokens.css'), 'utf8');

const TILE = readToken(SKIN_CSS, 'surface-0');
const RING = readToken(SKIN_CSS, 'accent');
const INK = readToken(SKIN_CSS, 'text-1');

// `s` es el diámetro del dibujo, en fracción del lienzo. El trazo es gordo
// para que a 32 px siga leyéndose una línea que sube.
// `s` es el diámetro del dibujo, en fracción del lienzo; `trazo` es el piso
// del grosor (en fracción del lienzo) para los tamaños chicos de la bandeja.
const dibujo = (s, anillo, tinta, piso = 0) => {
  const stroke = Math.max(0.105 * s, piso);
  const ringR = s / 2 - stroke / 2;
  const line = Math.max(0.085 * s, piso * 0.85);
  // La línea: baja, sube fuerte, cae un poco y vuelve a subir. Queda adentro
  // del anillo con aire.
  const k = s * 0.5;
  const pts = [[-0.56, 0.18], [-0.22, 0.30], [0.04, -0.16], [0.22, 0.04], [0.54, -0.30]].map(([x, y]) => [x * k, y * k]);
  const sdLinea = (x, y) => {
    let d = Infinity;
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, sdSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], line / 2));
    return d;
  };
  return [
    { color: anillo, sd: (x, y) => sdRing(x, y, ringR, stroke / 2) },
    { color: tinta, sd: sdLinea },
  ];
};
const glyph = (s) => dibujo(s, RING, INK);

// La bandeja: el mismo dibujo sin baldosa, llenando el lienzo. Claro (el
// anillo en el acento y la línea blanca) para la barra oscura; oscuro, de una
// sola tinta, para la clara. Un trazo nunca baja de un píxel y medio.
const TRAY_SIZES = [16, 20, 24, 32, 40, 48, 64];
const OSCURO = hexToRgb('#141414');
const BLANCO = hexToRgb('#ffffff');
const bandeja = (size, anillo, tinta) => rasterizeBare(size, () => dibujo(0.98, anillo, tinta, 1.5 / size));

const out = path.join(APP, 'build');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), encodePNG(1024, rasterize(1024, TILE, glyph)));
fs.writeFileSync(path.join(out, 'icon.ico'), encodeICO(ICO_SIZES.map((size) => ({ size, rgba: rasterize(size, TILE, glyph) }))));
fs.writeFileSync(path.join(out, 'tray.ico'), encodeICO(TRAY_SIZES.map((size) => ({ size, rgba: bandeja(size, RING, BLANCO) }))));
// La titlebar: el mismo dibujo SIN baldosa (la baldosa es solo del ícono del
// escritorio y, si la app quiere, de la bandeja), en los colores de la app y
// llenando el 86 % del lienzo. Uno por densidad.
export const TITLEBAR_SIZES = [16, 20, 24, 32, 40, 48];
const TITLEBAR_DIBUJO = 0.86;
const titlebar = path.join(APP, 'renderer', 'icono');
fs.mkdirSync(titlebar, { recursive: true });
for (const size of TITLEBAR_SIZES) fs.writeFileSync(path.join(titlebar, `${size}.png`), encodePNG(size, rasterizeBare(size, () => dibujo(TITLEBAR_DIBUJO, RING, INK))));
fs.writeFileSync(path.join(out, 'tray-dark.ico'), encodeICO(TRAY_SIZES.map((size) => ({ size, rgba: bandeja(size, OSCURO, OSCURO) }))));
if (process.argv.includes('--muestras')) for (const size of [16, 24, 32]) fs.writeFileSync(path.join(out, `tray-${size}.png`), encodePNG(size, bandeja(size, RING, BLANCO)));
console.log(`ícono: build/icon.png (1024) y build/icon.ico (${ICO_SIZES.join(', ')}); bandeja: build/tray.ico y tray-dark.ico (${TRAY_SIZES.join(', ')})`);
