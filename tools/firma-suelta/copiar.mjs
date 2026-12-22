// Lleva la firma de las actualizaciones a una app que no está hecha con Rad.
//
//   node tools/firma-suelta/copiar.mjs S:/tools/Calco             copia los tres archivos
//   node tools/firma-suelta/copiar.mjs S:/tools/Calco --comprobar  solo dice si están al día
//
// La carpeta es firma/ o src/firma/ (la que exista). La primera vez hay que
// crearla con su app.cjs: module.exports = { APP_ID: 'com.umbrovex.…' };

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const NUCLEO = path.resolve(AQUI, '..', '..', 'packages', 'core', 'main');
export const ORIGEN = {
  'firma.cjs': path.join(NUCLEO, 'firma.cjs'),
  'clave-actualizaciones.cjs': path.join(NUCLEO, 'clave-actualizaciones.cjs'),
  'barrera.cjs': path.join(AQUI, 'barrera.cjs'),
};
// git puede dar CRLF en una copia y LF en la otra: es el mismo archivo.
const leer = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

/** La carpeta de la firma de la app, o null. */
export function carpetaFirma(appDir) {
  return ['firma', path.join('src', 'firma')].map((d) => path.join(appDir, d)).find((d) => fs.existsSync(path.join(d, 'app.cjs'))) ?? null;
}

/** Tira si la app no verificaría lo que release.mjs va a firmar. */
export function comprobarCopia(appDir, appId) {
  const dir = carpetaFirma(appDir);
  if (!dir) throw new Error('la app no tiene la carpeta de la firma (ver tools/firma-suelta/copiar.mjs)');
  for (const [nombre, origen] of Object.entries(ORIGEN)) {
    const copia = path.join(dir, nombre);
    if (!fs.existsSync(copia) || leer(copia) !== leer(origen)) throw new Error(`${nombre} de la app no es el de Rad: node tools/firma-suelta/copiar.mjs "${appDir}"`);
  }
  const { APP_ID } = createRequire(import.meta.url)(path.join(dir, 'app.cjs'));
  if (APP_ID !== appId) throw new Error(`firma/app.cjs dice ${APP_ID} y el build ${appId}: la app rechazaría su propia actualización`);
  return dir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const appDir = path.resolve(process.argv[2] || '');
  const dir = process.argv[2] ? carpetaFirma(appDir) : null;
  if (!dir) {
    console.error('uso: node tools/firma-suelta/copiar.mjs <carpeta de la app> [--comprobar]   (la app necesita firma/app.cjs)');
    process.exit(1);
  }
  if (!process.argv.includes('--comprobar')) for (const [n, o] of Object.entries(ORIGEN)) fs.writeFileSync(path.join(dir, n), leer(o));
  const { build } = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
  try { comprobarCopia(appDir, build?.appId); } catch (err) { console.error(`firma: ${err.message}`); process.exit(1); }
  console.log(`firma al día: ${dir}`);
}
