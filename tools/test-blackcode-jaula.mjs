// Test de las jaulas de BlackCode (apps/BlackCode/main/tools/jaula.cjs): un Job
// Object de Windows por comando, para que cortar un shell_exec, un run_code o
// un job baje TAMBIÉN lo que lanzó por su cuenta. Con procesos de verdad.
// Uso: node tools/test-blackcode-jaula.mjs
//
// El caso de la auditoría funcional (tools 7): un comando hace
// `cmd /c "start /b ping …"`. El cmd sale enseguida y el ping queda colgando de
// un pid muerto, con la salida del comando abierta. taskkill /T recorre por el
// padre y no lo alcanza: el ping sobrevivía al Stop, y el resultado tenía que
// confesar que algo seguía vivo. Con la jaula, el ping cae adentro (un hijo de
// un proceso enjaulado nace enjaulado) y baja con el resto.
//
// Lo que fija:
//   - el guardián arranca y mete a un proceso en su jaula;
//   - matar baja también al nieto huérfano, y vivos() lo cuenta;
//   - soltar NO mata: lo que un comando abrió y dejó corriendo sigue;
//   - un hijo que ya salió, o fuera de Windows, no lleva jaula;
//   - shell_exec con Stop: el nieto baja y el resultado ya no dice que sigue
//     vivo (y, sin jaula, el mismo comando lo deja vivo: así era el bug);
//   - job_kill baja al nieto de un job;
//   - un `spawn` de mentira apaga las jaulas (un pid de mentira no se manda).

import path from 'node:path';
import os from 'node:os';
import { spawn as spawnReal, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'apps', 'BlackCode', 'main', 'tools');
const { crearJaulas } = require(path.join(TOOLS, 'jaula.cjs'));
const base = require(path.join(TOOLS, 'base.cjs'));
const shell = require(path.join(TOOLS, 'shell.cjs'));
const { Jobs } = require(path.join(TOOLS, 'jobs.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, detalle = '') => { hechas++; if (!cond) failures.push(`${nombre}${detalle ? ` — ${detalle}` : ''}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.platform !== 'win32') {
  console.log('test-blackcode-jaula: salteado (los Job Objects son de Windows)');
  process.exit(0);
}

// Cada prueba tiene su ping con un -w propio: así se lo encuentra por la línea
// de comandos sin confundirlo con otro.
const marca = () => 7000 + Math.floor(Math.random() * 2000);
// (asincrónico a propósito: un execFileSync frena a Node ~1 s, el pedido al
// guardián no sale, y el nieto nace antes de que su padre esté en la jaula; en
// la app nada frena así al proceso principal)
const pidsDe = async (w) => {
  const script = `$ProgressPreference = 'SilentlyContinue'; (Get-CimInstance Win32_Process -Filter "Name='PING.EXE'" | Where-Object { $_.CommandLine -match '-w ${w} ' }).ProcessId`;
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true });
  return stdout.split(/\s+/).filter(Boolean).map(Number);
};
const limpiar = async (w) => { for (const pid of await pidsDe(w)) { try { process.kill(pid); } catch { /* ya no está */ } } };
// un comando que deja un ping huérfano (su cmd sale enseguida), con la salida abierta
const huerfano = (w) => `cmd /c "start /b ping -n 90 -w ${w} 127.0.0.1"; Start-Sleep 60`;

const jaulas = crearJaulas();

// ---------- 1. el guardián ----------
{
  const t = Date.now();
  ok('el guardián arranca', (await jaulas.calentar()) === true && jaulas.activa());
  ok('arranca en un tiempo razonable', Date.now() - t < 15000, `${Date.now() - t} ms`);
}

// ---------- 2. matar baja al nieto huérfano ----------
{
  const w = marca();
  const hijo = spawnReal('powershell.exe', ['-NoProfile', '-Command', huerfano(w)], { windowsHide: true, stdio: 'ignore' });
  const celda = jaulas.encerrar(hijo);
  ok('el proceso entra en su jaula', celda && (await celda.dentro) === true);
  let pids = [];
  for (let i = 0; i < 40 && !pids.length; i++) { await espera(150); pids = (await pidsDe(w)); }
  ok('el nieto arrancó y quedó huérfano', pids.length === 1);
  ok('vivos() cuenta al powershell y al nieto (el cmd ya salió)', (await celda.vivos()) === 2, String(await celda.vivos()));
  // pids() (04/12/2026): el instalador de Hermes se relanzó y la app que abrió
  // no colgaba del job por padres; la jaula la tenía adentro
  const adentro = await celda.pids();
  ok('pids() da los de adentro: el powershell y el nieto huérfano', Array.isArray(adentro) && adentro.length === 2 && adentro.includes(hijo.pid) && adentro.includes(pids[0]), JSON.stringify(adentro));
  ok('matar contesta que bajó la jaula', (await celda.matar()) === true);
  ok('pids() de una jaula vacía da []', JSON.stringify(await celda.pids()) === '[]', JSON.stringify(await celda.pids()));
  await espera(400);
  ok('el nieto huérfano también murió', (await pidsDe(w)).length === 0, String((await pidsDe(w))));
  ok('vivos() da 0 después', (await celda.vivos()) === 0);
  celda.soltar();
  ok('una jaula soltada no se mata', (await celda.matar()) === false);
  ok('y no da pids (null: ya no es del job)', (await celda.pids()) === null);
  await limpiar(w);
}

// ---------- 3. soltar no mata ----------
{
  const w = marca();
  const hijo = spawnReal('powershell.exe', ['-NoProfile', '-Command', `cmd /c "start /b ping -n 90 -w ${w} 127.0.0.1 >nul"`], { windowsHide: true, stdio: 'ignore' });
  const celda = jaulas.encerrar(hijo);
  await celda.dentro;
  await new Promise((r) => hijo.on('exit', r));
  celda.soltar();
  await espera(800);
  ok('soltar deja vivo lo que el comando abrió y dejó corriendo', (await pidsDe(w)).length === 1);
  await limpiar(w);
}

// ---------- 4. sin jaula ----------
{
  const salido = Object.assign(new EventEmitter(), { pid: 99999, exitCode: 0 });
  ok('un hijo que ya salió no lleva jaula', jaulas.encerrar(salido) === null);
  ok('un hijo sin pid no lleva jaula', jaulas.encerrar(new EventEmitter()) === null);
  const fuera = crearJaulas({ plataforma: 'linux' });
  ok('fuera de Windows no hay jaulas', fuera.activa() === false && fuera.encerrar({ pid: 1234 }) === null);
  // un guardián que no arranca apaga las jaulas, sin reintentar
  let intentos = 0;
  const rota = crearJaulas({ spawn: () => { intentos++; const p = Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { write() {}, end() {} }), kill() {} }); setTimeout(() => p.emit('exit', 1), 10); return p; } });
  ok('un guardián que muere al arrancar dice que no', (await rota.calentar()) === false && rota.activa() === false);
  ok('…y no se reintenta', rota.encerrar({ pid: 4321, exitCode: null }) === null && intentos === 1, `intentos ${intentos}`);
}

// ---------- 5. shell_exec con Stop ----------
const correr = async (conJaula) => {
  shell.configurar({ spawn: spawnReal, killTree: base.killTree, jaulas: conJaula ? jaulas : null });
  const w = marca();
  const dir = os.tmpdir();
  const run = { ac: new AbortController(), cwd: dir, notify() {} };
  const p = shell.execShell(run, { command: huerfano(w), cwd: dir, timeout: 120 }, 'shell_exec');
  for (let i = 0; i < 40 && !(await pidsDe(w)).length; i++) await espera(150);
  const arranco = (await pidsDe(w)).length === 1;
  run.ac.abort();
  const r = await p;
  await espera(500);
  const quedan = (await pidsDe(w)).length;
  await limpiar(w);
  return { r, arranco, quedan };
};
{
  const con = await correr(true);
  ok('shell_exec: el nieto arrancó', con.arranco);
  ok('shell_exec + Stop: el nieto huérfano bajó con la jaula', con.quedan === 0, `quedan ${con.quedan}`);
  ok('shell_exec + Stop: dice que lo frenó el usuario y no que algo sigue vivo', con.r.includes('[stopped by the user — process tree killed]') && !con.r.includes(shell.QUEDO_VIVO), con.r.slice(-200));
  const sin = await correr(false);
  ok('sin jaula, el mismo comando deja vivo al nieto (así era el bug)', sin.arranco && sin.quedan === 1 && sin.r.includes(shell.QUEDO_VIVO), `quedan ${sin.quedan}`);
}

// ---------- 6. job_kill ----------
{
  const w = marca();
  const jobs = new Jobs({ spawn: spawnReal, killTree: base.killTree, jaulas, sesion: '' });
  const job = jobs.start({ command: huerfano(w), cwd: os.tmpdir() });
  ok('el job entra en su jaula', job.celda && (await job.celda.dentro) === true);
  for (let i = 0; i < 40 && !(await pidsDe(w)).length; i++) await espera(150);
  ok('job: el nieto arrancó', (await pidsDe(w)).length === 1);
  const dijo = await jobs.kill(job.id);
  await espera(400);
  ok('job_kill baja también al nieto huérfano', (await pidsDe(w)).length === 0, dijo.slice(0, 200));
  await limpiar(w);
}

// ---------- 7. un spawn de mentira apaga las jaulas ----------
{
  let pedidas = 0;
  const espia = { encerrar() { pedidas++; return null; }, calentar() {} };
  shell.configurar({ jaulas: espia });
  shell.configurar({ spawn: () => { const c = Object.assign(new EventEmitter(), { pid: 4242, stdout: new EventEmitter(), stderr: new EventEmitter() }); setTimeout(() => c.emit('close', 0), 5); return c; }, killTree: () => {} });
  await shell.execShell({ ac: new AbortController(), cwd: os.tmpdir(), notify() {} }, { command: 'x', cwd: os.tmpdir() }, 'shell_exec');
  ok('shell: con un spawn de mentira no se pide ninguna jaula', pedidas === 0, `pedidas ${pedidas}`);
  const jobsMod = require(path.join(TOOLS, 'jobs.cjs'));
  jobsMod.configurar({ spawn: () => null, killTree: () => {} });
  ok('jobs: con un spawn de mentira la instancia de la app queda sin jaulas', jobsMod.jobs.jaulas === null);
}

jaulas.cerrar();
if (failures.length) {
  console.error(`test-blackcode-jaula: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-jaula: ok (${hechas} comprobaciones: el guardián, matar baja al nieto huérfano, soltar no mata, sin jaula, shell_exec con Stop (y sin jaula, el bug), job_kill, un spawn de mentira apaga las jaulas)`);
process.exit(0);
