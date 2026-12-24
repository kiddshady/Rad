// Humo de Idiolect: arranca la app de verdad, la usa y mide lo que se ve. Dos
// pasadas sobre una carpeta de glosario descartable (IDIOLECT_DATA: nunca los
// datos reales de S:\tools\Idiolect\data) y datos de Rad descartables (RAD_DATA):
//   1. el guion (tools/smoke-idiolect.js): las tres hojas, el .md en vivo, el
//      relevo de la ficha, una nueva, confirmar un borrador, Ajustes;
//   2. vuelve a abrir: lo de la primera quedó, y una entrada que anota el CLI
//      mientras la app está abierta aparece sola.
// Deja los informes y las capturas en .smoke/.
// Uso: node tools/smoke-idiolect.mjs [--exe <ruta>] [--una]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'Idiolect');
const electron = require('electron');
const SMOKE = path.join(ROOT, '.smoke');
const SCRIPT = path.join(ROOT, 'tools', 'smoke-idiolect.js');
const TIMEOUT_MS = Number(process.env.RAD_SMOKE_TIMEOUT) || 120000;

const exeArg = process.argv.indexOf('--exe');
const EXE = exeArg > 0 ? path.resolve(process.argv[exeArg + 1]) : null;
if (EXE && !fs.existsSync(EXE)) {
  console.error(`smoke: no existe ${EXE} (¿falta npm run pack -w idiolect?)`);
  process.exit(1);
}
const TAG = EXE ? 'empaquetada-' : '';
const UNA = process.argv.includes('--una');
const command = EXE ? [EXE, []] : [electron, [APP]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(SMOKE, { recursive: true });
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'idiolect-humo-'));
const GLOSARIO = path.join(BASE, 'glosario');
const RAD = path.join(BASE, 'rad');

const cli = (...args) => execFileSync(process.execPath, [path.join(APP, 'tools', 'anotar.cjs'), ...args],
  { env: { ...process.env, IDIOLECT_DATA: GLOSARIO }, encoding: 'utf8' });

// Un glosario chico: confirmadas y dos borradores de Claude.
cli('--expresion', 'chi', '--significa', 'Sí.', '--ejemplo', 'chi, dale', '--etiquetas', 'cotidiano', '--confirmada');
cli('--expresion', 'joya', '--significa', 'Que está bien.', '--etiquetas', 'cotidiano,aprobacion', '--confirmada');
cli('--expresion', 'holis', '--significa', 'Saludo cariñoso.', '--etiquetas', 'saludo', '--confirmada');
cli('--expresion', 'vamos viendo', '--significa', 'Ajustamos sobre la marcha.', '--etiquetas', 'tono');
cli('--expresion', 'tuki', '--significa', 'Salió como quería.');

function armarGuion(pasada) {
  const destino = path.join(BASE, `guion-${pasada}.js`);
  fs.writeFileSync(destino, `const PASADA = ${pasada};\n${fs.readFileSync(SCRIPT, 'utf8')}`);
  return destino;
}

function run(pasada, { durante } = {}) {
  const out = path.join(SMOKE, `idiolect-${TAG}${pasada}.json`);
  fs.rmSync(out, { force: true });
  const env = {
    ...process.env,
    RAD_SMOKE: out,
    RAD_SMOKE_SHOT: path.join(SMOKE, `idiolect-${TAG}${pasada}.png`),
    RAD_SMOKE_SCRIPT: armarGuion(pasada),
    RAD_SMOKE_QUIT: 'close', // por el cierre normal: lo que se está guardando se espera
    RAD_DATA: RAD,
    IDIOLECT_DATA: GLOSARIO,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.RAD_SKIN;
  return new Promise((resolve) => {
    const child = spawn(command[0], command[1], { env, stdio: 'inherit' });
    const killer = setTimeout(() => { console.error(`smoke: idiolect, pasada ${pasada}: tiempo agotado`); child.kill(); }, TIMEOUT_MS);
    durante?.();
    child.on('exit', (code) => {
      clearTimeout(killer);
      if (!fs.existsSync(out)) return resolve({ ok: false, failures: [`la app salió (código ${code}) sin dejar informe`] });
      const report = JSON.parse(fs.readFileSync(out, 'utf8'));
      report.ok = report.ok && code === 0;
      resolve(report);
    });
  });
}

const fallas = [];
const informar = (pasada, r) => {
  const f = r.failures ?? [];
  console.log(`\nidiolect ${TAG}pasada ${pasada}: ${r.ok && !f.length ? 'ok' : 'FALLA'}`);
  for (const x of f) console.log(`  - ${x}`);
  if (r.script) console.log(`  ${JSON.stringify(r.script)}`);
  if (!r.ok || f.length) fallas.push(...(f.length ? f : [`pasada ${pasada} sin ok`]));
};

informar(1, await run(1));

// Lo que dejó la primera, en el disco.
const md = fs.readFileSync(path.join(GLOSARIO, 'glosario.md'), 'utf8');
if (!md.includes('- **humito** — Una expresión del humo.')) fallas.push('disco: la nueva no está en glosario.md');
if (!md.includes('(Nota del humo)')) fallas.push('disco: la nota no está en glosario.md');
if (!fs.readFileSync(path.join(GLOSARIO, 'glosario-agentes.md'), 'utf8').includes('humito')) fallas.push('disco: glosario-agentes.md no se regeneró');
if (fs.readdirSync(path.join(GLOSARIO, 'entradas')).some((f) => f.endsWith('.tmp'))) fallas.push('disco: quedaron .tmp en entradas');

if (!UNA) {
  // Con la app abierta, Claude anota desde el chat: tiene que aparecer sola.
  informar(2, await run(2, { durante: () => { setTimeout(() => cli('--expresion', 'de afuera', '--significa', 'La anotó el CLI.'), 5000);
    setTimeout(() => cli('--evitar', 'al grano', '--mejor', 'ir directo a la respuesta'), 6000); } }));
}

if (!process.env.RAD_SMOKE_KEEP) fs.rmSync(BASE, { recursive: true, force: true });
else console.log(`(datos del humo en ${BASE})`);
console.log(fallas.length ? `\nhumo de Idiolect: ${fallas.length} falla(s)` : '\nhumo de Idiolect: todo en verde');
process.exit(fallas.length ? 1 : 0);
