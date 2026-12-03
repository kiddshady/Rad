// El ícono de Krums, horneado desde el código.
//
// Una moneda (el anillo, en el acento de classic) con una línea de precio
// adentro (en la tinta primaria): seguir un token, no comprarlo. Va sobre la
// baldosa del fondo de la piel. Si cambian los tokens, se vuelve a correr
// (npm run icon -w krums).
//
// Escribe build/icon.png (1024) y build/icon.ico (16 a 256).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken, rasterize, sdRing, sdSegment, encodePNG, encodeICO, ICO_SIZES } from '../../../tools/icon-kit.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIN_CSS = fs.readFileSync(path.join(APP, '..', '..', 'packages', 'skin-classic', 'tokens.css'), 'utf8');

const TILE = readToken(SKIN_CSS, 'surface-0');
const RING = readToken(SKIN_CSS, 'accent');
const INK = readToken(SKIN_CSS, 'text-1');

// `s` es el diámetro del dibujo, en fracción del lienzo. El trazo es gordo
// para que a 32 px siga leyéndose una línea que sube.
const glyph = (s) => {
  const stroke = 0.105 * s;
  const ringR = s / 2 - stroke / 2;
  const line = 0.085 * s;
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
    { color: RING, sd: (x, y) => sdRing(x, y, ringR, stroke / 2) },
    { color: INK, sd: sdLinea },
  ];
};

const out = path.join(APP, 'build');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), encodePNG(1024, rasterize(1024, TILE, glyph)));
fs.writeFileSync(path.join(out, 'icon.ico'), encodeICO(ICO_SIZES.map((size) => ({ size, rgba: rasterize(size, TILE, glyph) }))));
console.log(`ícono: build/icon.png (1024) y build/icon.ico (${ICO_SIZES.join(', ')})`);
