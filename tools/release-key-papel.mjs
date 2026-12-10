// La clave de los releases en papel, y de vuelta. Lo corre Fran.
//
//   node tools/release-key-papel.mjs hoja [--key <.radkey>] [--out <hoja.html>]
//     Arma una hoja para imprimir: un QR y 8 renglones con su control. Lleva
//     la clave CIFRADA: sin la contraseña no sirve. La contraseña va en otro
//     papel y en otro lugar. Sin --out, la hoja queda al lado del .radkey.
//
//   node tools/release-key-papel.mjs comprobar [--de <texto.txt>] [--key <.radkey>]
//     Tipeá (o pegá lo que leyó el celu del QR) y dice si da la misma clave que
//     el .radkey, y si abre con la contraseña. Para hacerlo ANTES de guardar
//     la hoja: así se sabe que la copia sirve.
//
//   node tools/release-key-papel.mjs restaurar --out <nuevo.radkey> [--de <texto.txt>]
//     De la hoja a un .radkey. Comprueba que sea la pareja de la pública que
//     trae el núcleo, y que abra con la contraseña.
//
// --key es RAD_RELEASE_KEY si no se dice. Sin --de, pide los renglones en la
// terminal (uno por línea, y una línea vacía para terminar). Ver
// clave-papel.mjs (el formato) y packages/core/docs/firma-actualizaciones.md.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { aPapel, dePapel, mismaClave, renglonImpreso } from './clave-papel.mjs';
import { descifrar, contrasena } from './clave-release.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { CLAVE_PUBLICA } = require(path.join(ROOT, 'packages', 'core', 'main', 'clave-actualizaciones.cjs'));
const { publicaDe } = require(path.join(ROOT, 'packages', 'core', 'main', 'firma.cjs'));

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const fallar = (msg) => { console.error(`papel: ${msg}`); process.exit(1); };
const orden = process.argv[2];
const huella = (pub) => require('node:crypto').createHash('sha256').update(Buffer.from(pub, 'base64')).digest('hex').slice(0, 16);

function leerClave() {
  const ruta = arg('key') || process.env.RAD_RELEASE_KEY;
  if (!ruta) fallar('falta --key o RAD_RELEASE_KEY');
  if (!fs.existsSync(ruta)) fallar('el .radkey no está en esa ruta');
  return { ruta, texto: fs.readFileSync(ruta, 'utf8') };
}

async function leerHoja() {
  const de = arg('de');
  if (de) return fs.readFileSync(de, 'utf8');
  if (!process.stdin.isTTY) fallar('sin terminal: pasá el texto con --de <archivo>');
  console.log('Tipeá los renglones de la hoja (número, letras y control, como están), o pegá lo que leyó el celu del QR.');
  console.log('Una línea vacía para terminar.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const lineas = [];
  for await (const l of rl) {
    if (!l.trim()) break;
    lineas.push(l);
    if (/^\s*RADKEY1:/i.test(l)) break;
  }
  rl.close();
  return lineas.join('\n');
}

async function abreConContrasena(radkey) {
  try {
    return descifrar(radkey, await contrasena('Contraseña de la clave (para ver que abre): '));
  } catch (err) {
    fallar(err.message);
  }
  return null;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function hoja() {
  const { ruta, texto } = leerClave();
  let p;
  try { p = aPapel(texto); } catch (err) { fallar(err.message); }
  if (CLAVE_PUBLICA && p.publica !== CLAVE_PUBLICA) console.warn('papel: OJO, este .radkey no es el de la pública que trae el núcleo');
  let QR;
  try { QR = (await import('qrcode')).default; } catch { fallar('falta la dependencia qrcode: npm install en la raíz de Rad'); }
  // Corrección Q (25 %): un QR impreso aguanta una mancha o un doblez.
  const qr = QR.create(p.qr, { errorCorrectionLevel: 'Q' });
  const n = qr.modules.size;
  const borde = 4;
  let celdas = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) celdas += `M${x + borde} ${y + borde}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * borde} ${n + 2 * borde}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${celdas}" fill="#000"/></svg>`;
  const fecha = new Date().toISOString().slice(0, 10);
  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Clave de los releases de Rad (cifrada)</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font: 11pt/1.45 "Segoe UI", system-ui, sans-serif; color: #000; background: #fff; margin: 0; }
  h1 { font-size: 16pt; margin: 0 0 2mm; }
  .datos { margin: 0 0 6mm; color: #333; }
  .fila { display: flex; gap: 10mm; align-items: flex-start; }
  .qr { width: 62mm; flex: none; }
  pre { font: 13pt/1.7 Consolas, "Cascadia Mono", monospace; margin: 0; letter-spacing: 0.04em; }
  ol { padding-left: 5mm; margin: 6mm 0 0; }
  li { margin: 0 0 1.5mm; }
  code { font: 10pt Consolas, monospace; }
  .aviso { border: 0.4mm solid #000; padding: 3mm 4mm; margin: 6mm 0 0; }
</style></head><body>
<h1>Clave de los releases de Rad, cifrada</h1>
<p class="datos">Huella de la pública: <b>${huella(p.publica)}</b> · hoja del ${fecha} · formato 1 (231 caracteres A–Z y 2–7)</p>
<div class="fila">
  <div class="qr">${svg}</div>
  <pre>${p.renglones.map((r) => esc(renglonImpreso(r))).join('\n')}</pre>
</div>
<p class="aviso"><b>La contraseña no está en esta hoja, y no tiene que estar al lado.</b> Sin ella, esto no firma nada. Sin esto y sin ella, las apps instaladas no se pueden actualizar nunca más.</p>
<ol>
  <li>Cada renglón termina con dos letras de control: si un renglón está mal tipeado, la recuperación dice cuál.</li>
  <li>Para recuperar la clave: <code>node tools/release-key-papel.mjs restaurar --out &lt;ruta&gt;\\rad-release.radkey</code> en el repo de Rad (kiddshady/Rad), y tipear los renglones, o pegar el texto que lee el celu del QR (empieza con RADKEY1:).</li>
  <li>Sin el repo: son 144 bytes en base32 (RFC 4648, sin relleno): versión, log₂ N, r, p de scrypt, sal (16), iv (12), tag de AES-256-GCM (16), la privada ed25519 en PKCS#8 cifrada (48), la pública SPKI (44) y 4 bytes de sha256 de lo anterior. La llave de AES sale de scrypt(contraseña en NFC, sal, 32); los datos adicionales de GCM son «rad-release-key-v1», un salto de renglón y la pública en base64.</li>
</ol>
</body></html>
`;
  const out = path.resolve(arg('out') || path.join(path.dirname(ruta), 'rad-release-papel.html'));
  if (fs.existsSync(out)) fallar(`${out} ya existe`);
  fs.writeFileSync(out, html, { flag: 'wx' });
  // Que la hoja vuelva a dar la misma clave, antes de imprimirla.
  if (!mismaClave(dePapel(p.qr), texto) || !mismaClave(dePapel(p.renglones.map(renglonImpreso).join('\n')), texto)) fallar('la hoja no vuelve a dar la misma clave: no la imprimas');
  console.log(`hoja: ${out}`);
  console.log(`huella: ${huella(p.publica)}`);
  console.log('Imprimila, comprobala con «comprobar» (tipeando o con el celu), y borrá el .html.');
}

async function comprobar() {
  const { texto } = leerClave();
  let radkey;
  try { radkey = dePapel(await leerHoja()); } catch (err) { fallar(err.message); }
  if (!mismaClave(radkey, texto)) fallar('la hoja da una clave DISTINTA del .radkey');
  console.log('la hoja da la misma clave que el .radkey');
  await abreConContrasena(radkey);
  console.log('y abre con la contraseña: la copia sirve');
}

async function restaurar() {
  const out = arg('out') ? path.resolve(arg('out')) : null;
  if (!out) fallar('falta --out <ruta del .radkey nuevo>');
  const rel = path.relative(ROOT, out);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) fallar('la clave no puede ir adentro del repo: es público');
  if (fs.existsSync(out)) fallar(`${out} ya existe: no se pisa una clave`);
  let radkey;
  try { radkey = dePapel(await leerHoja()); } catch (err) { fallar(err.message); }
  const privada = await abreConContrasena(radkey);
  if (CLAVE_PUBLICA && publicaDe(privada) !== CLAVE_PUBLICA) console.warn('papel: OJO, abre, pero no es la pareja de la pública que trae el núcleo');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, radkey, { mode: 0o600, flag: 'wx' });
  console.log(`clave: ${out} (huella ${huella(publicaDe(privada))})`);
}

const ordenes = { hoja, comprobar, restaurar };
if (!ordenes[orden]) fallar('uso: node tools/release-key-papel.mjs hoja | comprobar | restaurar   (ver el encabezado del archivo)');
await ordenes[orden]();
