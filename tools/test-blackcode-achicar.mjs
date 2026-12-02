// Achicar las imágenes que entran por Telegram (apps/BlackCode/main/achicar.cjs).
// Usa nativeImage, que solo existe adentro de Electron: este test lo abre con
// un script chico en su proceso principal, sin ventana, y lee lo que contesta.
// Sin Electron (node pelado), achicar devuelve la imagen como vino: eso también
// se prueba acá.
// Uso: node tools/test-blackcode-achicar.mjs

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACHICAR = path.join(ROOT, 'apps', 'BlackCode', 'main', 'achicar.cjs');
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

// 1. Con node pelado: la imagen vuelve igual (no hay nativeImage).
{
  const { achicar } = require(ACHICAR);
  const datos = Buffer.from('no es una imagen');
  const r = achicar(datos, 'image/png');
  check(r.datos === datos && r.tipo === 'image/png', 'sin Electron: achicar cambió la imagen');
}

// 2. Adentro de Electron: una imagen grande sale de 1568 px de lado largo, en
//    JPEG y más liviana; una chiquita queda como estaba; lo que no es una
//    imagen, también.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-achicar-'));
  const script = path.join(dir, 'main.cjs');
  fs.writeFileSync(script, `
const { app, nativeImage } = require('electron');
app.disableHardwareAcceleration();
app.whenReady().then(() => {
  const salida = {};
  try {
    const { achicar, achicarDataUrl, LADO } = require(${JSON.stringify(ACHICAR)});
    // una imagen de 3000x2000 con ruido (para que pese)
    const w = 3000, h = 2000;
    const bgra = Buffer.alloc(w * h * 4);
    for (let i = 0; i < bgra.length; i += 4) { bgra[i] = (Math.random() * 256) | 0; bgra[i + 1] = (Math.random() * 256) | 0; bgra[i + 2] = (Math.random() * 256) | 0; bgra[i + 3] = 255; }
    const png = nativeImage.createFromBitmap(bgra, { width: w, height: h }).toPNG();
    const r = achicar(png, 'image/png');
    const tam = nativeImage.createFromBuffer(r.datos).getSize();
    Object.assign(salida, { lado: LADO, antes: png.length, despues: r.datos.length, tipo: r.tipo, ancho: tam.width, alto: tam.height });
    // una chiquita (1x1): queda como estaba
    const chica = nativeImage.createFromBitmap(Buffer.from([0, 0, 255, 255]), { width: 1, height: 1 }).toPNG();
    const rc = achicar(chica, 'image/png');
    salida.chica = rc.datos === chica && rc.tipo === 'image/png';
    // lo que no es una imagen, igual
    const basura = Buffer.from('basura');
    salida.basura = achicar(basura, 'image/png').datos === basura;
    // la data URL
    const url = achicarDataUrl('data:image/png;base64,' + png.toString('base64'));
    salida.url = (url.startsWith('data:image/jpeg;base64,') || url.startsWith('data:image/png;base64,')) && url.length < png.toString('base64').length / 2;
  } catch (err) { salida.error = String(err && err.stack || err); }
  process.stdout.write('RESULTADO ' + JSON.stringify(salida) + '\\n');
  app.exit(0);
});
`);
  const electron = require(path.join(ROOT, 'node_modules', 'electron'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const p = spawnSync(electron, [script], { env, encoding: 'utf8', timeout: 60000 });
  fs.rmSync(dir, { recursive: true, force: true });
  const linea = /RESULTADO (.*)/.exec(p.stdout ?? '')?.[1];
  const r = linea ? JSON.parse(linea) : null;
  if (!r) failures.push(`electron no contestó (status ${p.status}): ${String(p.stderr).slice(0, 400)}`);
  else {
    check(!r.error, `electron: ${r.error}`);
    check(Math.max(r.ancho, r.alto) === r.lado && r.ancho === r.lado && r.alto === Math.round(2000 * r.lado / 3000), `la grande quedó de ${r.ancho}x${r.alto}`);
    check(r.despues < r.antes / 2, `la grande pesaba ${r.antes} bytes y quedó en ${r.despues}`);
    check(r.chica === true, 'una imagen chiquita cambió');
    check(r.basura === true, 'lo que no es una imagen cambió');
    check(r.url === true, 'la data URL no salió achicada');
  }
}

// 3. Telegram achica lo que baja (foto o imagen mandada como archivo).
{
  const tg = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'main', 'telegram.cjs'), 'utf8');
  check((tg.match(/achicar\(crudos,/g) ?? []).length === 2, 'telegram: no achica la foto y la imagen mandada como archivo');
}

if (failures.length) {
  console.error(`test-blackcode-achicar: ${failures.length} falla(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log('test-blackcode-achicar: ok (sin Electron, una grande, una chica, lo que no es imagen, la data URL y Telegram)');
