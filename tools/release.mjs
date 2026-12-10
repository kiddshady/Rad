// Publica una app de Rad en su repo de releases.
//
//   node tools/release.mjs apps/showcase --title "lo nuevo" --notes notas.md
//
// 1. Compila el instalador LOCAL (--publish never). No se usa el publish de
//    electron-builder: en la 26 a veces crea dos borradores gemelos para el
//    mismo tag y reparte los archivos entre los dos.
// 2. Verifica el trío local: el latest.yml apunta al .exe que hay y su
//    sha512 coincide. Firma el instalador (ed25519, con la clave de Fran) y
//    pone la firma en el latest.yml (campo radSignature): sin firma válida,
//    ninguna app de Rad desde el núcleo 0.30.0 instala la actualización. Ver
//    packages/core/main/firma.cjs.
// 3. Crea el release con gh y sube el trío (.exe, .blockmap, latest.yml).
// 4. Baja el trío DE GITHUB y lo vuelve a verificar: verificar contra la
//    copia local ya dejó pasar un release roto (sha512 checksum mismatch en
//    la app instalada).
//
// Un repo de releases por app: electron-updater toma la versión del tag
// (vX.Y.Z), así que dos apps no pueden compartir uno.
//
// La clave privada no vive en el repo (es público): RAD_RELEASE_KEY dice dónde
// está el .pem, y RAD_RELEASE_KEY_PASS su contraseña si la tiene. La crea
// tools/release-key.mjs. Nunca se imprime.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const firma = require('../packages/core/main/firma.cjs');
const { CLAVE_PUBLICA } = require('../packages/core/main/clave-actualizaciones.cjs');

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const appDir = path.resolve(process.argv[2] || '');
const pkgFile = path.join(appDir, 'package.json');
if (!fs.existsSync(pkgFile)) {
  console.error('uso: node tools/release.mjs apps/<app> --title "<lo nuevo>" --notes <archivo.md | texto>');
  process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const { owner, repo } = pkg.build?.publish ?? {};
if (!owner || !repo) {
  console.error(`${pkg.name}: falta build.publish (owner y repo) en el package.json`);
  process.exit(1);
}
const version = pkg.version;
const appId = pkg.build?.appId;
if (!appId) {
  console.error(`${pkg.name}: falta build.appId en el package.json (la firma va atada a él)`);
  process.exit(1);
}
// La app verifica contra el appId que le pasa a rad.start: tienen que ser el mismo.
const mainFile = path.join(appDir, pkg.main || 'main.cjs');
if (!fs.readFileSync(mainFile, 'utf8').includes(`'${appId}'`)) {
  console.error(`${pkg.name}: el main no le pasa a rad.start el appId del build (${appId}): la app rechazaría su propia actualización`);
  process.exit(1);
}

// La clave, antes de compilar nada.
function cargarClave() {
  if (!CLAVE_PUBLICA) throw new Error('el núcleo no trae clave pública (packages/core/main/clave-actualizaciones.cjs): crearla con node tools/release-key.mjs');
  const ruta = process.env.RAD_RELEASE_KEY;
  if (!ruta) throw new Error('falta RAD_RELEASE_KEY: la ruta al .pem de la clave privada de los releases');
  if (!fs.existsSync(ruta)) throw new Error(`RAD_RELEASE_KEY apunta a un archivo que no está`);
  let privada;
  try {
    privada = crypto.createPrivateKey({ key: fs.readFileSync(ruta), passphrase: process.env.RAD_RELEASE_KEY_PASS || undefined });
  } catch {
    throw new Error('no se pudo abrir la clave privada (¿falta o está mal RAD_RELEASE_KEY_PASS?)');
  }
  if (privada.asymmetricKeyType !== 'ed25519') throw new Error('la clave privada no es ed25519');
  if (firma.publicaDe(privada) !== CLAVE_PUBLICA) throw new Error('la clave privada no es la pareja de la pública que trae el núcleo');
  return privada;
}
let privada;
try { privada = cargarClave(); } catch (err) {
  console.error(`firma: ${err.message}`);
  process.exit(1);
}
const tag = `v${version}`;
const product = pkg.build.productName || pkg.productName || pkg.name;
const title = arg('title') ? `${product} ${version} — ${arg('title')}` : `${product} ${version}`;
const notesArg = arg('notes') || '';
const notes = notesArg && fs.existsSync(notesArg) ? fs.readFileSync(notesArg, 'utf8') : notesArg;
// Sin shell: gh es un .exe de verdad, y con shell los argumentos con
// espacios (el título) se parten. npx sí la necesita (es un .cmd).
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', ...opts });

const sha512 = (file) => crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');
function checkTrio(dir, label, firmado = true) {
  const yml = fs.readFileSync(path.join(dir, 'latest.yml'), 'utf8');
  const file = yml.match(/^path:\s*(.+)$/m)?.[1].trim();
  const hash = yml.match(/^sha512:\s*(.+)$/m)?.[1].trim();
  const version2 = yml.match(/^version:\s*(.+)$/m)?.[1].trim();
  if (version2 !== version) throw new Error(`${label}: latest.yml dice ${version2}, el package.json ${version}`);
  const exe = path.join(dir, file);
  if (!fs.existsSync(exe)) throw new Error(`${label}: latest.yml apunta a ${file}, que no está`);
  if (sha512(exe) !== hash) throw new Error(`${label}: el sha512 de ${file} no coincide con latest.yml`);
  if (!fs.existsSync(`${exe}.blockmap`)) throw new Error(`${label}: falta ${file}.blockmap`);
  if (firmado) {
    // Lo mismo que va a hacer la app instalada: hash del archivo, no del yml.
    const r = firma.comprobar({ sha512: sha512(exe), info: firma.leerYml(yml), appId, publicKey: CLAVE_PUBLICA });
    if (!r.ok) throw new Error(`${label}: ${r.detalle}`);
  }
  return file;
}

/** Firma el .exe del dist y pone la firma en su latest.yml. */
function firmarDist(dir, exeName) {
  const ymlFile = path.join(dir, 'latest.yml');
  const sig = firma.firmar(privada, { appId, version, sha512: sha512(path.join(dir, exeName)) });
  fs.writeFileSync(ymlFile, firma.ponerEnYml(fs.readFileSync(ymlFile, 'utf8'), sig));
}

// ¿Ya existe ese release?
try {
  sh('gh', ['release', 'view', tag, '-R', `${owner}/${repo}`, '--json', 'tagName']);
  console.error(`${owner}/${repo} ya tiene ${tag}: subí la versión del package.json`);
  process.exit(1);
} catch { /* no existe: seguimos */ }

console.log(`compilando ${product} ${version}…`);
fs.rmSync(path.join(appDir, 'dist'), { recursive: true, force: true });
execFileSync('npx', ['electron-builder', '--win', '--publish', 'never'], { cwd: appDir, stdio: 'inherit', shell: process.platform === 'win32' });

const dist = path.join(appDir, 'dist');
firmarDist(dist, checkTrio(dist, 'local', false));
const exeName = checkTrio(dist, 'local');
const files = [exeName, `${exeName}.blockmap`, 'latest.yml'].map((f) => path.join(dist, f));
console.log(`trío local ok y firmado: ${exeName}`);

const notesFile = path.join(os.tmpdir(), `rad-notes-${process.pid}.md`);
fs.writeFileSync(notesFile, notes || title);
sh('gh', ['release', 'create', tag, '-R', `${owner}/${repo}`, '--title', title, '--notes-file', notesFile, ...files], { stdio: 'inherit' });
fs.rmSync(notesFile, { force: true });

const check = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-release-'));
sh('gh', ['release', 'download', tag, '-R', `${owner}/${repo}`, '-D', check], { stdio: 'inherit' });
checkTrio(check, 'remoto');
fs.rmSync(check, { recursive: true, force: true });
console.log(`publicado, y la firma verificada contra lo que sirve GitHub: https://github.com/${owner}/${repo}/releases/tag/${tag}`);
