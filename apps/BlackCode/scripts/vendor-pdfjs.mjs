// Copia pdf.js al renderer (renderer/vendor/pdfjs): el módulo, su worker, los
// mapas de caracteres, las fuentes de respaldo y los decodificadores de las
// imágenes escaneadas (JBIG2 y JPEG 2000). Es con lo que fs_read y fs_view
// abren un PDF, en la página escondida de ojos.html.
//
// Un cambio sobre el build: pdf.js tira del texto los caracteres de formato
// (\p{Cf}), y entre ellos el guion blando (U+00AD). Los libros de McGraw Hill
// usan ESE para todos sus guiones, así que «5-HT» salía «5HT». Acá se lo saca
// de esa clase; ojos.js lo pasa a un guion de verdad.
//
// El reemplazo busca el texto EXACTO y cuenta cuántas veces está: si pdf.js
// cambia, esto falla acá y no en la app. La versión sale de la carpeta que se
// le pasa (el paquete pdfjs-dist descomprimido: `npm pack pdfjs-dist@X`); no es
// una dependencia porque arrastra @napi-rs/canvas. Lo copiado se commitea.
// Uso: node apps/BlackCode/scripts/vendor-pdfjs.mjs <carpeta del paquete>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = process.argv[2];
if (!pkg || !fs.existsSync(path.join(pkg, 'build', 'pdf.min.mjs'))) {
  console.error('Uso: node apps/BlackCode/scripts/vendor-pdfjs.mjs <carpeta de pdfjs-dist descomprimido>');
  process.exit(1);
}
const { version } = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'renderer', 'vendor', 'pdfjs');

const sinMapa = (fuente) => fuente.replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
const leer = (n) => sinMapa(fs.readFileSync(path.join(pkg, 'build', n), 'utf8'));
const VIEJO = '/^(?:(\\s+)|(\\p{Mn}+)|(\\p{Cf}+))$/u';
const NUEVO = '/^(?:(\\s+)|(\\p{Mn}+)|([^\\P{Cf}\\u00AD]+))$/u';
const worker = leer('pdf.worker.min.mjs');
const hay = worker.split(VIEJO).length - 1;
if (hay !== 1) throw new Error(`pdf.js ${version}: esperaba 1 de «${VIEJO}» y hay ${hay}. El build cambió: revisar el guion blando.`);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'pdf.mjs'), leer('pdf.min.mjs'));
fs.writeFileSync(path.join(out, 'pdf.worker.mjs'), worker.split(VIEJO).join(NUEVO));
for (const dir of ['cmaps', 'standard_fonts', 'iccs']) fs.cpSync(path.join(pkg, dir), path.join(out, dir), { recursive: true });
// (sin QuickJS, que es para los formularios con código, ni las versiones sin wasm)
fs.cpSync(path.join(pkg, 'wasm'), path.join(out, 'wasm'), { recursive: true, filter: (f) => !/quickjs|nowasm/i.test(path.basename(f)) });
fs.copyFileSync(path.join(pkg, 'LICENSE'), path.join(out, 'LICENSE'));
fs.writeFileSync(path.join(out, 'VERSION'), `${version}\n`);
console.log(`pdf.js ${version} -> ${path.relative(process.cwd(), out)}`);
