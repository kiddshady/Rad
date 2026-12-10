// Crea el par de claves con que se firman los releases de las apps de Rad.
//
//   node tools/release-key.mjs --out "<ruta fuera del repo>\rad-release.radkey"
//
// Lo corre Fran en SU terminal: pide la contraseña dos veces, sin eco.
//
// - La PRIVADA va a --out, cifrada con esa contraseña (scrypt + AES-256-GCM,
//   ver clave-release.mjs), nunca adentro del repo (es público), y no se
//   imprime. release.mjs vuelve a pedir la contraseña en cada release.
// - La PÚBLICA se escribe en packages/core/main/clave-actualizaciones.cjs, que
//   va en el commit: viaja adentro de cada app.
//
// Cambiar la clave cuando ya hay apps instaladas que la traen las deja sin
// actualizaciones (rechazan todo lo firmado con la nueva): por eso pide
// --reemplazar, y hay que reinstalar a mano en cada PC. Ver el plan de
// transición en packages/core/docs/firma-actualizaciones.md.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cifrar, contrasena, pedirContrasena, MINIMO } from './clave-release.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVE_FILE = path.join(ROOT, 'packages', 'core', 'main', 'clave-actualizaciones.cjs');
const { CLAVE_PUBLICA } = require(CLAVE_FILE);
const { publicaDe } = require(path.join(ROOT, 'packages', 'core', 'main', 'firma.cjs'));

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const out = arg('out') ? path.resolve(arg('out')) : null;
const fallar = (msg) => { console.error(`release-key: ${msg}`); process.exit(1); };

if (!out) fallar('uso: node tools/release-key.mjs --out "<ruta fuera del repo>\\rad-release.radkey" [--reemplazar]');
const rel = path.relative(ROOT, out);
if (!rel.startsWith('..') && !path.isAbsolute(rel)) fallar('la clave privada no puede ir adentro del repo: es público');
if (fs.existsSync(out)) fallar(`${out} ya existe: no se pisa una clave`);
if (CLAVE_PUBLICA && !process.argv.includes('--reemplazar')) {
  fallar('el núcleo ya trae una clave pública. Cambiarla deja sin actualizaciones a las apps instaladas: si es eso lo que se quiere, --reemplazar');
}

let pass;
try {
  pass = await contrasena(`Contraseña nueva (${MINIMO} caracteres o más): `);
  if (pass.length < MINIMO) fallar(`la contraseña tiene que tener al menos ${MINIMO} caracteres`);
  if (!process.env.RAD_RELEASE_KEY_PASS && (await pedirContrasena('Otra vez: ')) !== pass) fallar('las dos contraseñas no coinciden');
} catch (err) {
  fallar(err.message);
}

const { privateKey } = crypto.generateKeyPairSync('ed25519');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, cifrar(privateKey, pass), { mode: 0o600, flag: 'wx' });

const publica = publicaDe(privateKey);
const texto = fs.readFileSync(CLAVE_FILE, 'utf8').replace(/module\.exports = \{ CLAVE_PUBLICA: [^}]*\};/, `module.exports = { CLAVE_PUBLICA: '${publica}' };`);
if (!texto.includes(publica)) fallar('no pude escribir la pública en clave-actualizaciones.cjs (cambió su forma)');
fs.writeFileSync(CLAVE_FILE, texto);

const huella = crypto.createHash('sha256').update(Buffer.from(publica, 'base64')).digest('hex').slice(0, 16);
console.log(`privada: ${out} (cifrada con tu contraseña)`);
console.log(`pública: ${publica}`);
console.log(`huella:  ${huella}`);
console.log('Guardá una copia del .radkey en otro lado, y no te olvides la contraseña: sin las dos, las apps instaladas no se actualizan más.');
console.log('Falta: commitear clave-actualizaciones.cjs con una subida del núcleo. Para publicar: RAD_RELEASE_KEY con esa ruta.');
