// Test de la clave en papel (clave-papel.mjs y release-key-papel.mjs), con
// claves de usar y tirar. El QR se arma con qrcode y se vuelve a leer con
// jsQR, como lo leería un celu.
//
//   node tools/test-release-papel.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import QR from 'qrcode';
import jsQR from 'jsqr';
import { aPapel, dePapel, mismaClave, renglonImpreso, base32, desdeBase32, normalizar } from './clave-papel.mjs';
import { cifrar, descifrar } from './clave-release.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const tira = (fn) => { try { fn(); return null; } catch (err) { return err.message; } };

const PASS = 'contraseña de prueba 123';
const { privateKey } = crypto.generateKeyPairSync('ed25519');
const radkey = cifrar(privateKey, PASS, { nombre: 'scrypt', N: 2 ** 12, r: 8, p: 1 });
const p = aPapel(radkey);

// --- base32 ---
{
  const al = crypto.randomBytes(144);
  ok('base32 ida y vuelta', desdeBase32(base32(al)).equals(al));
  ok('144 bytes son 231 caracteres', p.codigo.length === 231, String(p.codigo.length));
  ok('8 renglones de 30 (el último de 21)', p.renglones.length === 8 && p.renglones.slice(0, 7).every((r) => r.texto.length === 30) && p.renglones[7].texto.length === 21);
  ok('solo A-Z y 2-7', /^[A-Z2-7]+$/.test(p.codigo));
  ok('normalizar: minúsculas, espacios, 0→O, 1→I', normalizar('ab 0-1') === 'ABOI');
}

// --- ida y vuelta ---
{
  const impresa = p.renglones.map(renglonImpreso).join('\n');
  ok('de los renglones impresos: la misma clave', mismaClave(dePapel(impresa), radkey));
  ok('del texto del QR: la misma clave', mismaClave(dePapel(p.qr), radkey));
  ok('de los renglones pelados: la misma clave', mismaClave(dePapel(p.renglones.map((r) => r.texto).join('\n')), radkey));
  ok('tipeado en minúsculas y sin grupos: la misma clave', mismaClave(dePapel(p.renglones.map((r) => `${r.n} ${r.texto.toLowerCase()} · ${r.control.toLowerCase()}`).join('\n')), radkey));
  const vuelta = descifrar(dePapel(impresa), PASS);
  ok('lo recuperado abre con la contraseña y es la misma privada',
    crypto.createPublicKey(vuelta).export({ format: 'der', type: 'spki' }).equals(crypto.createPublicKey(privateKey).export({ format: 'der', type: 'spki' })));
  ok('con otra contraseña no abre', /incorrecta/.test(tira(() => descifrar(dePapel(impresa), 'otra contraseña 456')) || ''));
}

// --- errores de tipeo ---
{
  const r = p.renglones.map((x) => ({ ...x }));
  const c = r[2].texto[7];
  r[2].texto = r[2].texto.slice(0, 7) + (c === 'A' ? 'B' : 'A') + r[2].texto.slice(8);
  ok('una letra mal en el renglón 3: lo dice con su número', /renglón 3/.test(tira(() => dePapel(r.map(renglonImpreso).join('\n'))) || ''));
  const sinControl = r.map((x) => x.texto).join('\n');
  ok('mal tipeado y sin controles: el control general lo agarra', /control general/.test(tira(() => dePapel(sinControl)) || ''));
  const falta = p.renglones.filter((x) => x.n !== 5).map(renglonImpreso).join('\n');
  ok('falta un renglón: no da una clave', tira(() => dePapel(falta)) != null);
  const cambiados = [...p.renglones];
  [cambiados[1], cambiados[2]] = [cambiados[2], cambiados[1]];
  ok('dos renglones intercambiados: no da una clave', tira(() => dePapel(cambiados.map(renglonImpreso).join('\n'))) != null);
  ok('un carácter que no es de la hoja: lo dice', /no es un carácter/.test(tira(() => dePapel(`${PREFIJO_QR()}${p.codigo.slice(0, -1)}!`)) || ''));
}
function PREFIJO_QR() { return p.qr.slice(0, p.qr.indexOf(':') + 1); }

// --- el QR se lee de vuelta ---
{
  const qr = QR.create(p.qr, { errorCorrectionLevel: 'Q' });
  const n = qr.modules.size;
  const escala = 6;
  const borde = 4;
  const lado = (n + 2 * borde) * escala;
  const px = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!qr.modules.get(y, x)) continue;
    for (let dy = 0; dy < escala; dy++) for (let dx = 0; dx < escala; dx++) {
      const i = (((y + borde) * escala + dy) * lado + (x + borde) * escala + dx) * 4;
      px[i] = px[i + 1] = px[i + 2] = 0;
    }
  }
  const leido = jsQR(px, lado, lado);
  ok('el QR se lee y trae el texto entero', leido?.data === p.qr, leido ? `${leido.data.slice(0, 20)}…` : 'no se leyó');
  ok('y de ese texto sale la misma clave', leido && mismaClave(dePapel(leido.data), radkey));
  ok('el QR entra en 62 mm con módulos de 1 mm (versión ≤ 12)', qr.version <= 12, `versión ${qr.version}`);
}

// --- formato que no entra ---
ok('un .radkey raro no se pasa a papel', tira(() => aPapel(JSON.stringify({ ...JSON.parse(radkey), datos: Buffer.alloc(50).toString('base64') }))) != null);
ok('un PEM no se pasa a papel', tira(() => aPapel(privateKey.export({ format: 'pem', type: 'pkcs8' }))) != null);

// --- el script, de punta a punta (sin terminal: --de y la contraseña del entorno) ---
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-papel-'));
  const key = path.join(tmp, 'k.radkey');
  fs.writeFileSync(key, radkey);
  const env = { ...process.env, RAD_RELEASE_KEY: key, RAD_RELEASE_KEY_PASS: PASS };
  const correr = (...a) => {
    try { return { ok: true, out: execFileSync(process.execPath, [path.join(ROOT, 'tools', 'release-key-papel.mjs'), ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (err) { return { ok: false, out: `${err.stdout}${err.stderr}` }; }
  };
  const h = correr('hoja');
  const html = path.join(tmp, 'rad-release-papel.html');
  ok('hoja: sale el .html al lado de la clave', h.ok && fs.existsSync(html), h.out);
  const contenido = fs.existsSync(html) ? fs.readFileSync(html, 'utf8') : '';
  ok('hoja: trae el QR y los 8 renglones', contenido.includes('<svg') && p.renglones.every((r) => contenido.includes(renglonImpreso(r).replace(/·/g, '·'))));
  ok('hoja: no trae la contraseña', !contenido.includes(PASS));
  ok('hoja: no pisa una que ya está', !correr('hoja').ok);
  const txt = path.join(tmp, 'tipeado.txt');
  fs.writeFileSync(txt, p.renglones.map(renglonImpreso).join('\n'));
  const c = correr('comprobar', '--de', txt);
  ok('comprobar: la misma clave y abre', c.ok && /la copia sirve/.test(c.out), c.out);
  const mal = path.join(tmp, 'mal.txt');
  fs.writeFileSync(mal, p.renglones.map(renglonImpreso).join('\n').replace(/^( 4 {2}).(.*)$/m, (_m, a, b) => `${a}${p.renglones[3].texto[0] === 'Z' ? 'Y' : 'Z'}${b}`));
  ok('comprobar: con un renglón mal, falla y dice cuál', /renglón 4/.test(correr('comprobar', '--de', mal).out));
  const nueva = path.join(tmp, 'restaurada', 'r.radkey');
  const r = correr('restaurar', '--de', txt, '--out', nueva);
  ok('restaurar: deja un .radkey que es la misma clave', r.ok && fs.existsSync(nueva) && mismaClave(fs.readFileSync(nueva, 'utf8'), radkey), r.out);
  ok('restaurar: no escribe adentro del repo', !correr('restaurar', '--de', txt, '--out', path.join(ROOT, '.smoke', 'x.radkey')).ok && !fs.existsSync(path.join(ROOT, '.smoke', 'x.radkey')));
  const sinPass = { ...env, RAD_RELEASE_KEY_PASS: 'otra contraseña 789' };
  let rr;
  try { execFileSync(process.execPath, [path.join(ROOT, 'tools', 'release-key-papel.mjs'), 'restaurar', '--de', txt, '--out', path.join(tmp, 'otra.radkey')], { env: sinPass, stdio: 'pipe' }); rr = true; } catch { rr = false; }
  ok('restaurar: con la contraseña mala no deja nada', rr === false && !fs.existsSync(path.join(tmp, 'otra.radkey')));
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`test-release-papel: FALLA (${failures.length} de ${hechas})`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-release-papel: ok (${hechas} comprobaciones: base32, ida y vuelta, errores de tipeo con su renglón, el QR leído con jsQR, y hoja, comprobar y restaurar)`);
