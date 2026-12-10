// Crea el par de claves con que se firman los releases de las apps de Rad.
//
//   node tools/release-key.mjs --out "<ruta fuera del repo>\rad-release.pem"
//
// - La PRIVADA va a --out (PKCS#8 en PEM), nunca adentro del repo (es
//   público), y no se imprime. Con RAD_RELEASE_KEY_PASS en el entorno sale
//   cifrada con esa contraseña (aes-256-cbc), y release.mjs la pide igual.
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

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVE_FILE = path.join(ROOT, 'packages', 'core', 'main', 'clave-actualizaciones.cjs');
const { CLAVE_PUBLICA } = require(CLAVE_FILE);
const { publicaDe } = require(path.join(ROOT, 'packages', 'core', 'main', 'firma.cjs'));

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const out = arg('out') ? path.resolve(arg('out')) : null;
const fallar = (msg) => { console.error(`release-key: ${msg}`); process.exit(1); };

if (!out) fallar('uso: node tools/release-key.mjs --out "<ruta fuera del repo>\\rad-release.pem" [--reemplazar]');
const rel = path.relative(ROOT, out);
if (!rel.startsWith('..') && !path.isAbsolute(rel)) fallar('la clave privada no puede ir adentro del repo: es público');
if (fs.existsSync(out)) fallar(`${out} ya existe: no se pisa una clave`);
if (CLAVE_PUBLICA && !process.argv.includes('--reemplazar')) {
  fallar('el núcleo ya trae una clave pública. Cambiarla deja sin actualizaciones a las apps instaladas: si es eso lo que se quiere, --reemplazar');
}

const { privateKey } = crypto.generateKeyPairSync('ed25519');
const pass = process.env.RAD_RELEASE_KEY_PASS || null;
const pem = privateKey.export({ format: 'pem', type: 'pkcs8', ...(pass ? { cipher: 'aes-256-cbc', passphrase: pass } : {}) });

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, pem, { mode: 0o600, flag: 'wx' });

const publica = publicaDe(privateKey);
const texto = fs.readFileSync(CLAVE_FILE, 'utf8').replace(/module\.exports = \{ CLAVE_PUBLICA: [^}]*\};/, `module.exports = { CLAVE_PUBLICA: '${publica}' };`);
if (!texto.includes(publica)) fallar('no pude escribir la pública en clave-actualizaciones.cjs (cambió su forma)');
fs.writeFileSync(CLAVE_FILE, texto);

const huella = crypto.createHash('sha256').update(Buffer.from(publica, 'base64')).digest('hex').slice(0, 16);
console.log(`privada: ${out}${pass ? ' (cifrada)' : ''}`);
console.log(`pública: ${publica}`);
console.log(`huella:  ${huella}`);
console.log('Falta: commitear clave-actualizaciones.cjs y subir la versión del núcleo. Para publicar: RAD_RELEASE_KEY con esa ruta.');
