// Humo de Krums: arranca la app de verdad, la usa y mide lo que se ve. Nunca
// toca los datos reales ni la red:
//   - KRUMS_DATA: una carpeta de CSV descartable, con un caso inventado
//     (no son los números de nadie) y dos informes;
//   - KRUMS_PRECIOS=simulado: la serie de precios fija de main/precios.cjs;
//   - VENICE_BASE_URL y KRUMS_RPC_URL: un servidor falso acá mismo que hace de
//     Venice (saldo y consumo, con cursor) y de nodo de Base;
//   - RAD_DATA: el store de Rad descartable (ahí queda la llave cifrada).
// Dos pasadas:
//   1. el guion (tools/smoke-krums.js): las cuatro vistas, un registro que se
//      agrega y se borra, los gráficos, los informes y Ajustes con la llave y
//      la dirección de prueba (y la clave privada que se rechaza);
//   2. vuelve a abrir: la llave y la dirección siguen, y una fila que escribe
//      otro (la tarea de los domingos) aparece sola.
// Uso: node tools/smoke-krums.mjs [--exe <ruta>] [--una]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'Krums');
const electron = require('electron');
const SMOKE = path.join(ROOT, '.smoke');
const SCRIPT = path.join(ROOT, 'tools', 'smoke-krums.js');
const TIMEOUT_MS = Number(process.env.RAD_SMOKE_TIMEOUT) || 120000;

const exeArg = process.argv.indexOf('--exe');
const EXE = exeArg > 0 ? path.resolve(process.argv[exeArg + 1]) : null;
if (EXE && !fs.existsSync(EXE)) {
  console.error(`smoke: no existe ${EXE} (¿falta npm run pack -w krums?)`);
  process.exit(1);
}
const TAG = EXE ? 'empaquetada-' : '';
const UNA = process.argv.includes('--una');
const command = EXE ? [EXE, []] : [electron, [APP]];

// Valores de prueba: ni la llave ni la dirección son de nadie.
const LLAVE = 'humo-llave-de-prueba-0123456789abcdef';
// Una de inferencia: sirve para la API pero la facturación le contesta 401.
const LLAVE_INF = 'VENICE-INFERENCE-KEY-humo-0123456789abcdef';
const DIRECCION = '0x1111111111111111111111111111111111111111';

fs.mkdirSync(SMOKE, { recursive: true });
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'krums-humo-'));
const DATOS = path.join(BASE, 'datos');
const RAD = path.join(BASE, 'rad');
fs.mkdirSync(DATOS, { recursive: true });

const escribir = (nombre, texto) => fs.writeFileSync(path.join(DATOS, nombre), texto.trim() + '\n');
escribir('registro.csv', `
fecha,hora,tipo,concepto,medio,monto_ars,usd_credito,nota
2026-12-02,10:15,cripto,Pesos para comprar cripto,Transferencia,25000,,
2026-12-02,10:40,cripto,Pesos para comprar cripto,Transferencia,50000,,
2026-12-02,11:05,creditos_venice,Créditos de Venice,Tarjeta,9000,5,recarga (1 USD = 100 créditos)`);
escribir('movimientos_onchain.csv', `
fecha,orden,accion,eth,diem,nota
2026-12-02,1,Recibido,0,0.0100,
2026-12-02,2,Recibido,0.0150,0,
2026-12-02,3,Staking en Venice,0,-0.0100,
2026-12-02,4,Swap ETH a DIEM,-0.0140,0.0125,
2026-12-02,5,Staking en Venice,0,-0.0125,`);
escribir('consumo_api.csv', `
fecha,consumo_usd,credito_diem_usd,nota
2026-12-01,1.20,0,a mano
2026-12-02,0.90,0,a mano`);
escribir('precios_referencia.csv', `
fecha,diem_usd,eth_usd,nota
2026-12-02,1800,1600,CoinGecko horario`);
escribir('informe-2026-11-29.md', '## Informe del 29/11\n\nEl de antes.\n');
escribir('informe-2026-12-06.md', '## Informe del 6/12\n\n- Un punto\n- Otro **fuerte**\n\n| A | B |\n|---|---|\n| 1 | 2 |\n');

// ---- Venice y Base, de mentira ----

const pedidos = { balance: 0, historia: [], rpc: [], sinLlave: 0, limites: 0 };
const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (codigo, cuerpo) => { res.writeHead(codigo, { 'content-type': 'application/json' }); res.end(JSON.stringify(cuerpo)); };
  if (url.pathname.startsWith('/api/v1/')) {
    if (url.pathname === '/api/v1/api_keys/rate_limits' && [LLAVE, LLAVE_INF].some((k) => req.headers.authorization === `Bearer ${k}`)) {
      pedidos.limites++;
      return json(200, { data: { accessPermitted: true, apiTier: { id: 'paid' }, balances: { USD: 3.5, DIEM: 0.02 }, rateLimits: [] } });
    }
    // A la de inferencia la facturación le contesta 401 (no cuenta como pedido sin llave).
    if (req.headers.authorization === `Bearer ${LLAVE_INF}`) return json(401, { error: 'Authentication failed' });
    if (req.headers.authorization !== `Bearer ${LLAVE}`) { pedidos.sinLlave++; return json(401, { error: 'Authentication failed' }); }
    if (url.pathname === '/api/v1/billing/balance') {
      pedidos.balance++;
      return json(200, { canConsume: true, consumptionCurrency: 'DIEM', balances: { diem: 0.01, usd: 4.25 }, diemEpochAllocation: 0.0225 });
    }
    if (url.pathname === '/api/v1/billing/usage-history') {
      pedidos.historia.push(url.search);
      if (!url.searchParams.get('cursor')) {
        return json(200, { data: [
          { amount: -0.6, currency: 'USD', timestamp: '2026-12-01T15:00:00.000Z', sku: 'llm-x', inferenceDetails: {} },
          { amount: -0.01, currency: 'DIEM', timestamp: '2026-12-02T02:30:00.000Z', sku: 'llm-x', inferenceDetails: {} }, // 1/12 23:30 en Argentina
          { amount: 5, currency: 'USD', timestamp: '2026-12-02T20:28:00.000Z', sku: 'credit-purchase', notes: 'Top up' },
        ], nextCursor: 'pagina-2' });
      }
      return json(200, { data: [
        { amount: -0.25, currency: 'USD', timestamp: '2026-12-03T14:00:00.000Z', sku: 'llm-x', inferenceDetails: {} },
        { amount: -0.0225, currency: 'DIEM', timestamp: '2026-12-03T12:00:00.000Z', sku: 'llm-x', inferenceDetails: {} },
      ], nextCursor: null });
    }
    return json(404, {});
  }
  if (url.pathname === '/rpc') {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      const p = JSON.parse(cuerpo);
      pedidos.rpc.push(p.method);
      const wei = (x) => `0x${(BigInt(Math.round(x * 1e6)) * 10n ** 12n).toString(16)}`;
      if (p.method === 'eth_getBalance') return json(200, { jsonrpc: '2.0', id: p.id, result: wei(0.0005) });
      if (p.method === 'eth_call') return json(200, { jsonrpc: '2.0', id: p.id, result: wei(0.002) });
      return json(200, { jsonrpc: '2.0', id: p.id, error: { message: 'no' } });
    });
    return;
  }
  json(404, {});
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const PUERTO = servidor.address().port;

function armarGuion(pasada) {
  const destino = path.join(BASE, `guion-${pasada}.js`);
  fs.writeFileSync(destino, `const PASADA = ${pasada};\nconst EMPAQUETADA = ${Boolean(EXE)};\nconst LLAVE = ${JSON.stringify(LLAVE)};\nconst LLAVE_INF = ${JSON.stringify(LLAVE_INF)};\nconst DIRECCION = ${JSON.stringify(DIRECCION)};\n${fs.readFileSync(SCRIPT, 'utf8')}`);
  return destino;
}

function run(pasada, { durante } = {}) {
  const out = path.join(SMOKE, `krums-${TAG}${pasada}.json`);
  fs.rmSync(out, { force: true });
  const env = {
    ...process.env,
    RAD_SMOKE: out,
    RAD_SMOKE_SHOT: path.join(SMOKE, `krums-${TAG}${pasada}.png`),
    RAD_SMOKE_SCRIPT: armarGuion(pasada),
    RAD_SMOKE_QUIT: 'close',
    RAD_DATA: RAD,
    KRUMS_DATA: DATOS,
    KRUMS_PRECIOS: 'simulado',
    VENICE_BASE_URL: `http://127.0.0.1:${PUERTO}/api/v1`,
    KRUMS_RPC_URL: `http://127.0.0.1:${PUERTO}/rpc`,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.RAD_SKIN;
  return new Promise((resolve) => {
    const child = spawn(command[0], command[1], { env, stdio: 'inherit' });
    const killer = setTimeout(() => { console.error(`smoke: diem, pasada ${pasada}: tiempo agotado`); child.kill(); }, TIMEOUT_MS);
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
  console.log(`\nkrums ${TAG}pasada ${pasada}: ${r.ok && !f.length ? 'ok' : 'FALLA'}`);
  for (const x of f) console.log(`  - ${x}`);
  if (r.script) console.log(`  ${JSON.stringify(r.script)}`);
  if (!r.ok || f.length) fallas.push(...(f.length ? f : [`pasada ${pasada} sin ok`]));
};

informar(1, await run(1));

// ---- Lo que dejó la primera, en el disco y en la red ----

const consumo = fs.readFileSync(path.join(DATOS, 'consumo_api.csv'), 'utf8');
// El 1/12 (hora de Argentina): 0,60 USD + 0,01 DIEM. La compra de crédito no cuenta.
if (!/2026-12-01,0\.6100,0\.0100,API de Venice/.test(consumo)) fallas.push(`disco: el consumo del 1/12 no es el de Venice:\n${consumo}`);
if (!/2026-12-03,0\.2725,0\.0225,API de Venice/.test(consumo)) fallas.push('disco: falta el consumo del 3/12 (la segunda página del cursor)');
if (/2026-12-02,5/.test(consumo)) fallas.push('disco: la compra de crédito entró como consumo');
if (!consumo.includes('2026-12-02,0.90,0,a mano')) fallas.push('disco: se pisó un día que Venice no trajo (el 2/12)');
if (pedidos.historia.length < 2 || !pedidos.historia.some((q) => q.includes('cursor=pagina-2'))) fallas.push(`red: no siguió el cursor (${pedidos.historia.join(' | ')})`);
if (!pedidos.historia.some((q) => q.includes('startTimestamp=2026-12-01T03%3A00%3A00.000Z'))) fallas.push(`red: no pidió desde la medianoche del 1/12 en Argentina (${pedidos.historia[0]})`);
if (!pedidos.rpc.includes('eth_getBalance') || !pedidos.rpc.includes('eth_call')) fallas.push(`red: no leyó la billetera (${pedidos.rpc.join(', ')})`);
if (pedidos.sinLlave) fallas.push(`red: ${pedidos.sinLlave} pedidos a Venice sin la llave`);
if (!pedidos.limites) fallas.push('red: ante el 401 de la llave de inferencia no se preguntó a rate_limits');

// La llave no queda en claro en ningún lado; la dirección, solo en el store.
const todoElTexto = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile() && fs.statSync(f).size < 4e6).map((f) => fs.readFileSync(f, 'latin1')).join('\n') : '';
if (todoElTexto(RAD).includes(LLAVE) || todoElTexto(RAD).includes(LLAVE_INF)) fallas.push('seguridad: la API key está en claro en el store');
if (todoElTexto(DATOS).includes(LLAVE)) fallas.push('seguridad: la API key está en la carpeta de datos');
if (todoElTexto(DATOS).toLowerCase().includes(DIRECCION.toLowerCase())) fallas.push('seguridad: la dirección quedó en la carpeta de datos');
if (fs.readdirSync(DATOS).some((f) => f.endsWith('.tmp'))) fallas.push('disco: quedaron .tmp en la carpeta de datos');

if (!UNA) {
  // Con la app abierta, la tarea de los domingos escribe un aporte: tiene que aparecer solo.
  informar(2, await run(2, {
    durante: () => setTimeout(() => fs.appendFileSync(path.join(DATOS, 'registro.csv'), '2026-12-05,10:00,cripto,De afuera,Transferencia,1234,,\n'), 6000),
  }));
}

servidor.close();
if (!process.env.RAD_SMOKE_KEEP) fs.rmSync(BASE, { recursive: true, force: true });
else console.log(`(datos del humo en ${BASE})`);
console.log(fallas.length ? `\nhumo de Krums: ${fallas.length} falla(s)` : '\nhumo de Krums: todo en verde');
process.exit(fallas.length ? 1 : 0);
