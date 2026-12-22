// Test de la firma de las actualizaciones (packages/core/main/firma.cjs y la
// verificación en updater.cjs): IPC-1 de la auditoría de BlackCode.
// Node pelado, con un Electron y un electron-updater de mentira: no baja ni
// instala nada. Las claves son de usar y tirar (nunca la de Fran).
//
//   node tools/test-core-firma.mjs
//
// RAD_CORE_MAIN=<carpeta> prueba otra copia de packages/core/main (para verlo
// fallar con el código roto).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import Module, { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = process.env.RAD_CORE_MAIN || path.join(ROOT, 'packages', 'core', 'main');
const yaml = require('js-yaml'); // el mismo que usa electron-updater para el latest.yml

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };

// --- Electron de mentira (updater.cjs lo pide al cargarse) ---
// Lo que no se reemplaza acá abajo se carga de verdad.
const enviados = [];
const ventana = { isDestroyed: () => false, webContents: { send: (canal, p) => enviados.push({ canal, ...p }) } };
const electron = {
  app: { getVersion: () => '1.0.0', isPackaged: false },
  ipcMain: { handle() {} },
  BrowserWindow: { getAllWindows: () => [ventana] },
};
const cargarOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido === 'electron') return electron;
  // Si algo instalara de verdad, que no toque ventanas ni la bandeja.
  if (pedido === './vaciar.cjs') return { vaciarTodo: async () => {} };
  if (pedido === './tray.cjs') return { allowQuit() {} };
  return cargarOriginal.call(this, pedido, ...resto);
};
const firma = require(path.join(MAIN, 'firma.cjs'));
const updaterMod = require(path.join(MAIN, 'updater.cjs'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-firma-'));
const APP = 'com.umbrovex.prueba';
const { privateKey: priv } = crypto.generateKeyPairSync('ed25519');
const PUB = firma.publicaDe(priv);
const { privateKey: otra } = crypto.generateKeyPairSync('ed25519');

/** Un dist como el de electron-builder: el .exe y su latest.yml. */
function dist(nombre, version, { firmar = true, clave = priv, appId = APP, bytes = null } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, `${nombre}-`));
  const exe = `Prueba-Setup-${version}.exe`;
  const file = path.join(dir, exe);
  fs.writeFileSync(file, bytes ?? crypto.randomBytes(256 * 1024));
  const sha = firma.sha512Sync(file);
  let yml = `version: ${version}\nfiles:\n  - url: ${exe}\n    sha512: ${sha}\n    size: 262144\npath: ${exe}\nsha512: ${sha}\nreleaseDate: '2026-12-10T12:00:00.000Z'\n`;
  // Lo mismo que hace release.mjs.
  if (firmar) yml = firma.ponerEnYml(yml, firma.firmar(clave, { appId, version, sha512: sha }));
  fs.writeFileSync(path.join(dir, 'latest.yml'), yml);
  return { dir, file, yml, info: yaml.load(yml) };
}
const datos = (d, extra = {}) => ({ file: d.file, info: d.info, appId: APP, current: '1.0.0', publicKey: PUB, ...extra });
const motivo = (r) => (r.ok ? 'ok' : r.motivo);

// ===== 1. firma.cjs =====
{
  const d = dist('buena', '1.1.0');
  ok('el campo sobrevive al js-yaml del updater', typeof d.info.radSignature === 'string' && d.info.radSignature.length > 80, JSON.stringify(Object.keys(d.info)));
  ok('instalador firmado: verifica', (await firma.verificar(datos(d))).ok, motivo(await firma.verificar(datos(d))));
  ok('instalador firmado: verifica (sync)', firma.verificarSync(datos(d)).ok);
  ok('leerYml lee lo mismo que js-yaml', firma.leerYml(d.yml).radSignature === d.info.radSignature && firma.leerYml(d.yml).sha512 === d.info.sha512);
  ok('ponerEnYml reemplaza, no duplica', (firma.ponerEnYml(d.yml, 'otra').match(/radSignature/g) || []).length === 1);

  // Un byte cambiado, con el latest.yml «corregido» (quien publica puede
  // rehacer el sha512 del yml: lo que no puede rehacer es la firma).
  const alterado = dist('alterada', '1.1.0');
  const buf = fs.readFileSync(alterado.file); buf[1000] ^= 0xff; fs.writeFileSync(alterado.file, buf);
  const sha2 = firma.sha512Sync(alterado.file);
  const info2 = { ...alterado.info, sha512: sha2, files: [{ ...alterado.info.files[0], sha512: sha2 }] };
  const r1 = await firma.verificar(datos(alterado, { info: info2 }));
  ok('instalador alterado: NO verifica', !r1.ok && r1.motivo === 'firma', motivo(r1));
  ok('instalador alterado: NO verifica (sync)', !firma.verificarSync(datos(alterado, { info: info2 })).ok);

  const sin = dist('sin', '1.1.0', { firmar: false });
  const r2 = await firma.verificar(datos(sin));
  ok('instalador sin firma: NO verifica', !r2.ok && r2.motivo === 'sin-firma', motivo(r2));
  ok('sin firma: traeFirma lo dice', !firma.traeFirma(sin.info) && firma.traeFirma(d.info));

  const ajena = dist('ajena', '1.1.0', { clave: otra });
  ok('firmado con otra clave: NO verifica', motivo(await firma.verificar(datos(ajena))) === 'firma');

  const deOtraApp = dist('otra-app', '1.1.0', { appId: 'com.umbrovex.otra' });
  ok('firma de otra app: NO verifica', motivo(await firma.verificar(datos(deOtraApp))) === 'firma');

  // Un instalador viejo y bien firmado, servido como versión nueva.
  const vieja = dist('vieja', '1.0.5');
  const reetiquetada = { ...vieja.info, version: '9.0.0' };
  ok('instalador viejo con otra versión: NO verifica', motivo(await firma.verificar(datos(vieja, { info: reetiquetada }))) === 'firma');
  ok('versión que no es más nueva: NO verifica', motivo(await firma.verificar(datos(vieja, { current: '1.0.5' }))) === 'version');
  ok('versión más vieja: NO verifica', motivo(await firma.verificar(datos(vieja, { current: '1.2.0' }))) === 'version');

  ok('sin clave pública en la app: NO verifica', motivo(await firma.verificar(datos(d, { publicKey: null }))) === 'sin-clave');
  ok('sin appId: NO verifica', motivo(await firma.verificar(datos(d, { appId: null }))) === 'sin-app');
  ok('firma basura: NO verifica y no tira', motivo(await firma.verificar(datos(d, { info: { ...d.info, radSignature: 'no es base64 de 64 bytes' } }))) === 'firma');
  ok('clave pública basura: NO verifica y no tira', motivo(await firma.verificar(datos(d, { publicKey: 'AAAA' }))) === 'firma');
  ok('archivo que no está: NO verifica', motivo(await firma.verificar(datos(d, { file: path.join(tmp, 'no-esta.exe') }))) === 'sin-archivo');
  let tiro = false;
  try { firma.mensaje({ appId: 'a\nb', version: '1.0.0', sha512: 'x' }); } catch { tiro = true; }
  ok('un salto de renglón en lo firmado se rechaza', tiro);
  ok('mayor: 1.10.0 > 1.9.9, 1.0.0 > 1.0.0-beta', firma.mayor('1.10.0', '1.9.9') && firma.mayor('1.0.0', '1.0.0-beta') && !firma.mayor('1.0.0', '1.0.0'));
}

// ===== 2. El updater: el camino que recorre una actualización =====
function updaterDeMentira() {
  const u = new EventEmitter();
  u.instaladas = 0;
  u.installerPath = null;
  u.downloadedUpdateHelper = { versionInfo: null, async clear() { this.versionInfo = null; } };
  // El de electron-updater: lo llaman quitAndInstall y el cierre de la app.
  u.install = function () { this.instaladas++; return true; };
  u.quitAndInstall = function (...a) { return this.install(...a); };
  // Lo que hace BaseUpdater al terminar una descarga: deja el archivo y avisa.
  u.bajar = async (d) => {
    u.installerPath = d.file;
    u.downloadedUpdateHelper.versionInfo = d.info;
    const espera = [];
    for (const l of u.listeners('update-downloaded')) espera.push(l({ ...d.info, downloadedFile: d.file }));
    await Promise.all(espera);
  };
  return u;
}
const ultimo = () => enviados.at(-1) ?? {};
const estados = () => enviados.map((e) => e.state);

{
  ok('updater.cjs exporta wire', typeof updaterMod.wire === 'function');
  const u = updaterDeMentira();
  updaterMod.wire?.(u, { appId: APP, publicKey: PUB, lang: 'es' });

  // Una versión que llega sin firma: no se ofrece bajarla.
  enviados.length = 0;
  const sin = dist('u-sin', '1.1.0', { firmar: false });
  u.emit('update-available', sin.info);
  ok('sin firma: no se ofrece', !estados().includes('available'), estados().join(','));
  ok('sin firma: se avisa', ultimo().state === 'error' && ultimo().reason === 'signature' && /1\.1\.0/.test(ultimo().message || ''), JSON.stringify(ultimo()));

  // Firmada: se ofrece, se baja, queda lista y se instala.
  enviados.length = 0;
  const buena = dist('u-buena', '1.1.0');
  u.emit('update-available', buena.info);
  ok('firmada: se ofrece', ultimo().state === 'available', JSON.stringify(ultimo()));
  await u.bajar(buena);
  ok('firmada: queda lista', ultimo().state === 'ready', estados().join(','));
  ok('firmada: se instala', u.install() === true && u.instaladas === 1, `instaladas=${u.instaladas}`);

  // Alterada en la bajada (o con un latest.yml rehecho): no queda lista,
  // se borra, y el instalar del updater se niega.
  enviados.length = 0;
  const mala = dist('u-mala', '1.2.0');
  const buf = fs.readFileSync(mala.file); buf[5] ^= 1; fs.writeFileSync(mala.file, buf);
  await u.bajar(mala);
  ok('alterada: no queda lista', !estados().includes('ready'), estados().join(','));
  ok('alterada: se avisa', ultimo().reason === 'signature', JSON.stringify(ultimo()));
  ok('alterada: se borra de la caché', !fs.existsSync(mala.file));
  const antes = u.instaladas;
  ok('alterada: el instalar del updater se niega', u.install() === false && u.instaladas === antes, `instaladas=${u.instaladas}`);

  // La barrera es el instalar del updater, no el evento: la instalación sola
  // al cerrar la app (autoInstallOnAppQuit) no pasa por el aviso de «lista».
  // Un archivo de la caché cambiado después de verificado tampoco entra.
  const cambiada = dist('u-cambiada', '1.3.0');
  await u.bajar(cambiada);
  ok('cambiada: primero quedó lista', ultimo().state === 'ready');
  fs.writeFileSync(cambiada.file, crypto.randomBytes(1024));
  const antes2 = u.instaladas;
  ok('cambiada después de verificar: quitAndInstall se niega', u.quitAndInstall(true, true) === false && u.instaladas === antes2);

  // Y el install() del núcleo (el botón «Reiniciar») tampoco suelta nada.
  const cambiada2 = dist('u-cambiada2', '1.3.1');
  await u.bajar(cambiada2);
  fs.writeFileSync(cambiada2.file, crypto.randomBytes(1024));
  const r = await updaterMod.install();
  ok('install() del núcleo con el archivo cambiado: no instala', r === false && u.instaladas === antes2, `r=${r}`);

  // Sin firma en lo que quedó bajado (una caché de antes): tampoco.
  const sinCache = dist('u-sin-cache', '1.4.0', { firmar: false });
  u.installerPath = sinCache.file;
  u.downloadedUpdateHelper.versionInfo = sinCache.info;
  ok('caché sin firma: el instalar se niega', u.install() === false && u.instaladas === antes2);

  // Buscar a mano: una versión sin firma no se ofrece.
  u.checkForUpdates = async () => ({ isUpdateAvailable: true, updateInfo: sin.info });
  const c = await updaterMod.check();
  ok('buscar: sin firma no está disponible', c.available === false && /firma/.test(c.error || ''), JSON.stringify(c));
  u.checkForUpdates = async () => ({ isUpdateAvailable: true, updateInfo: buena.info });
  const c2 = await updaterMod.check();
  ok('buscar: firmada está disponible', c2.available === true && c2.error === null, JSON.stringify(c2));

  // Con una lista, la búsqueda de cada seis horas no pregunta: devolvía el aviso a «Descargar».
  u.emit('update-available', buena.info);
  await u.bajar(buena);
  let preguntas = 0;
  u.checkForUpdates = async () => { preguntas++; u.emit('update-available', buena.info); return { isUpdateAvailable: true, updateInfo: buena.info }; };
  const c3 = await updaterMod.check();
  ok('buscar: con una lista no se vuelve a preguntar', preguntas === 0 && c3.version === buena.info.version && estados().at(-1) === 'ready', JSON.stringify([preguntas, c3, estados().at(-1)]));
  u.emit('error', new Error('x'));
  await updaterMod.check();
  ok('buscar: después de un error sí', preguntas === 1, String(preguntas));
}

// ===== 3. Una app sin clave pública no instala nada =====
{
  const u = updaterDeMentira();
  updaterMod.wire?.(u, { appId: APP, publicKey: null });
  enviados.length = 0;
  const buena = dist('nk', '1.1.0');
  await u.bajar(buena);
  ok('sin clave en la app: no queda lista', !estados().includes('ready'), estados().join(','));
  ok('sin clave en la app: no instala', u.install() === false && u.instaladas === 0);
}

// ===== 4. La clave privada, cifrada con la contraseña de Fran (clave-release.mjs) =====
{
  const CR = await import('./clave-release.mjs');
  const PASS = 'una contraseña de prueba';
  const liviano = { nombre: 'scrypt', N: 2 ** 12, r: 8, p: 1 }; // rápido para el resto
  const texto = CR.cifrar(priv, PASS); // con los parámetros de verdad, una vez
  const j = JSON.parse(texto);
  ok('el .radkey usa scrypt fuerte', j.kdf.nombre === 'scrypt' && j.kdf.N >= 2 ** 17 && j.cifrado === 'aes-256-gcm', JSON.stringify(j.kdf));
  const der = priv.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  ok('el .radkey no trae la privada en claro', !texto.includes(der) && !texto.includes('PRIVATE KEY'));
  ok('el .radkey dice su pública sin la contraseña', CR.publicaDelArchivo(texto) === PUB);
  const vuelta = CR.descifrar(texto, PASS);
  ok('con la contraseña: es la misma clave y firma', firma.publicaDe(vuelta) === PUB
    && firma.comprobar({ sha512: 'h', info: { version: '1.0.1', radSignature: firma.firmar(vuelta, { appId: APP, version: '1.0.1', sha512: 'h' }) }, appId: APP, publicKey: PUB }).ok);

  const liv = CR.cifrar(priv, PASS, liviano);
  const tira = (fn) => { try { fn(); return null; } catch (err) { return err.message; } };
  ok('contraseña mala: no abre', /incorrecta/.test(tira(() => CR.descifrar(liv, PASS + 'x')) || ''));
  ok('sin contraseña: no abre', /incorrecta/.test(tira(() => CR.descifrar(liv, '')) || ''));
  const tocado = JSON.parse(liv);
  tocado.publica = firma.publicaDe(otra); // hacerlo pasar por otra clave
  ok('pública cambiada en el archivo: no abre', tira(() => CR.descifrar(JSON.stringify(tocado), PASS)) != null);
  const datosTocados = JSON.parse(liv);
  const b = Buffer.from(datosTocados.datos, 'base64'); b[3] ^= 1; datosTocados.datos = b.toString('base64');
  ok('datos cambiados: no abre', tira(() => CR.descifrar(JSON.stringify(datosTocados), PASS)) != null);
  ok('un PEM suelto no se toma como .radkey', /no es un \.radkey/.test(tira(() => CR.descifrar(priv.export({ format: 'pem', type: 'pkcs8' }), PASS)) || ''));
  ok('contraseña corta: no cifra', /al menos/.test(tira(() => CR.cifrar(priv, 'corta')) || ''));
  ok('otra cosa que ed25519: no cifra', tira(() => CR.cifrar(crypto.generateKeyPairSync('x25519').privateKey, PASS)) != null);

  // abrir(): la ruta y la contraseña, como las usa release.mjs.
  const ruta = path.join(tmp, 'prueba.radkey');
  fs.writeFileSync(ruta, liv);
  const antes = process.env.RAD_RELEASE_KEY_PASS;
  process.env.RAD_RELEASE_KEY_PASS = PASS;
  ok('abrir con la contraseña del entorno', firma.publicaDe(await CR.abrir(ruta)) === PUB);
  process.env.RAD_RELEASE_KEY_PASS = 'otra contraseña cualquiera';
  ok('abrir con otra contraseña: no', /incorrecta/.test(await CR.abrir(ruta).then(() => '', (e) => e.message)));
  ok('abrir sin ruta: lo dice', /RAD_RELEASE_KEY/.test(await CR.abrir(null).then(() => '', (e) => e.message)));
  if (antes === undefined) delete process.env.RAD_RELEASE_KEY_PASS; else process.env.RAD_RELEASE_KEY_PASS = antes;
}

Module._load = cargarOriginal;
fs.rmSync(tmp, { recursive: true, force: true });
if (failures.length) {
  console.error(`test-core-firma: FALLA (${failures.length} de ${hechas})`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-core-firma: ok (${hechas} comprobaciones)`);
