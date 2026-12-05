// Humo de Krums: arranca la app de verdad, la usa y mide lo que se ve. Nunca
// toca los datos reales ni la red:
//   - KRUMS_DATA: una carpeta de CSV descartable, con un caso inventado
//     (no son los números de nadie) y dos informes;
//   - KRUMS_PRECIOS=simulado: la serie de precios fija de main/precios.cjs;
//   - VENICE_BASE_URL, KRUMS_RPC_URL, BINANCE_BASE_URL y KRUMS_BTC_URL: un
//     servidor falso acá mismo que hace de Venice (saldo y consumo, con
//     cursor), de nodo de Base, de Binance y de mempool.space;
//   - RAD_DATA: el store de Rad descartable (ahí queda la llave cifrada).
// Dos pasadas:
//   1. el guion (tools/smoke-krums.js): las vistas (Resumen, DIEM, Bitcoin,
//      Relaciones, Registro, Informes), un registro que se agrega y se borra,
//      los gráficos, los informes y Ajustes con la llave y las dos direcciones
//      de prueba (y las claves privadas que se rechazan);
//   2. vuelve a abrir: la llave y la dirección siguen, y una fila que escribe
//      otro (la tarea de los domingos) aparece sola.
// Uso: node tools/smoke-krums.mjs [--exe <ruta>] [--una] [--vista <id>]
// (--vista: la primera pasada termina en esa vista, para la captura)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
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
const vistaArg = process.argv.indexOf('--vista');
const VISTA_FINAL = vistaArg > 0 ? process.argv[vistaArg + 1] : null;
const command = EXE ? [EXE, []] : [electron, [APP]];

// Valores de prueba: ni la llave ni la dirección son de nadie.
const LLAVE = 'humo-llave-de-prueba-0123456789abcdef';
// Una de inferencia: sirve para la API pero la facturación le contesta 401.
const LLAVE_INF = 'VENICE-INFERENCE-KEY-humo-0123456789abcdef';
const DIRECCION = '0x1111111111111111111111111111111111111111';
// Bitcoin: con la forma de una bech32 (solo letras del alfabeto), de nadie.
const DIR_BTC = 'bc1qhumhumhumhumhumhumhumhumhumhumhumhumhu';
// Las llaves de Binance de mentira: el servidor verifica la firma con este secreto.
const BN_KEY = 'humo-binance-key-0123456789';
const BN_SECRET = 'humo-binance-secreto-abcdef';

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

// Una cadena chica con bloques de 2 minutos desde el 1/12 a las 0 UTC. Pasa:
//   bloque 1000 (2/12 06:20 en Argentina): llegan 0,015 ETH de afuera (es la
//     fila «Recibido» cargada a mano: tiene que completarse, no duplicarse);
//   bloque 1100: swap por 1inch, 0,006 ETH por 0,005 DIEM (con gas);
//   bloque 1200: staking de los 0,005 DIEM (una llamada al token);
//   bloque 1300: un approve (solo gas): no es un movimiento.
const CADENA = (() => {
  const T0 = Date.parse('2026-12-01T00:00:00Z') / 1000;
  const CABEZA = 2000;
  const DIR = DIRECCION.toLowerCase();
  const DIEM = '0xf4d97f2da56e8c3098f3a8d538db630a2606a024';
  const INCH = '0x111111125421ca6dc452d289314280a0f8842a65';
  const AFUERA = '0x2222222222222222222222222222222222222222';
  const GAS = 10n ** 12n; // 0,000001 ETH
  const w = (x) => BigInt(Math.round(x * 1e9)) * 10n ** 9n;
  const hash = (n) => `0x${n.repeat(32)}`;
  const txs = [
    { bloque: 1000, hash: hash('a1'), from: AFUERA, to: DIR, value: w(0.015) },
    { bloque: 1100, hash: hash('b2'), from: DIR, to: INCH, value: w(0.006) },
    { bloque: 1200, hash: hash('c3'), from: DIR, to: DIEM, value: 0n },
    { bloque: 1300, hash: hash('d4'), from: DIR, to: DIEM, value: 0n },
  ];
  const pad = (a) => `0x${a.slice(2).padStart(64, '0')}`;
  const logs = [
    { bloque: 1100, hash: hash('b2'), de: INCH, a: DIR, monto: w(0.005) },
    { bloque: 1200, hash: hash('c3'), de: DIR, a: DIEM, monto: w(0.005) },
  ];
  const saldo = (b) => w(0.0005) + txs.filter((t) => t.bloque <= b).reduce((s, t) => s + (t.to === DIR ? t.value : -t.value - GAS), 0n);
  const nonce = (b) => txs.filter((t) => t.bloque <= b && t.from === DIR).length;
  const nro = (x) => (x === 'latest' ? CABEZA : parseInt(x, 16));
  const hx = (n) => `0x${n.toString(16)}`;
  const comoTx = (t) => ({ hash: t.hash, from: t.from, to: t.to, value: hx(t.value) });
  return {
    CABEZA, txs,
    responder(m, p) {
      if (m === 'eth_blockNumber') return hx(CABEZA);
      if (m === 'eth_getBalance') return hx(saldo(nro(p[1])));
      if (m === 'eth_getTransactionCount') return hx(nonce(nro(p[1])));
      if (m === 'eth_getBlockByNumber') {
        const b = nro(p[0]);
        if (b > CABEZA) return null;
        return { number: hx(b), timestamp: hx(T0 + b * 120), transactions: p[1] ? txs.filter((t) => t.bloque === b).map(comoTx) : [] };
      }
      if (m === 'eth_getTransactionReceipt') return txs.some((t) => t.hash === p[0]) ? { gasUsed: '0x1', effectiveGasPrice: hx(GAS), l1Fee: '0x0' } : null;
      if (m === 'eth_getLogs') {
        const { fromBlock, toBlock, topics } = p[0];
        const [f, t] = [nro(fromBlock), nro(toBlock)];
        if (t - f + 1 > 50000) throw new Error('exceed maximum block range: 50000');
        return logs.filter((l) => l.bloque >= f && l.bloque <= t)
          .filter((l) => (!topics[1] || topics[1] === pad(l.de)) && (!topics[2] || topics[2] === pad(l.a)))
          .map((l, i) => ({ transactionHash: l.hash, blockNumber: hx(l.bloque), logIndex: hx(i), topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad(l.de), pad(l.a)], data: hx(l.monto) }));
      }
      return undefined;
    },
  };
})();

const pedidos = { balance: 0, historia: [], rpc: [], sinLlave: 0, limites: 0, logs: [], binance: [], firmaMala: 0, btc: [] };

// mempool.space de mentira: a la dirección de Bitcoin le llegan 0,0002 BTC el
// 3/12 (el retiro de Binance) y hay una vieja de noviembre que no tiene que
// entrar (es de antes del 1/12).
const TX_BTC = 'ab'.repeat(32);
const MEMPOOL = {
  [`/address/${DIR_BTC}`]: () => ({ chain_stats: { funded_txo_sum: 30000, spent_txo_sum: 10000 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } }),
  [`/address/${DIR_BTC}/txs/chain`]: () => [
    { txid: TX_BTC, fee: 300, status: { confirmed: true, block_time: Date.parse('2026-12-03T15:40:00Z') / 1000 }, vin: [{ prevout: { scriptpubkey_address: 'bc1qbinancebinance', value: 20300 } }], vout: [{ scriptpubkey_address: DIR_BTC, value: 20000 }] },
    { txid: 'cd'.repeat(32), fee: 300, status: { confirmed: true, block_time: Date.parse('2026-11-20T15:00:00Z') / 1000 }, vin: [{ prevout: { scriptpubkey_address: 'bc1qotro', value: 10300 } }], vout: [{ scriptpubkey_address: DIR_BTC, value: 10000 }] },
  ],
};

// Binance de mentira: el 2/12 entran 25 000 y 50 000 pesos (son los dos aportes
// cargados a mano: se completan con la ref, no se duplican), una compra de ETH
// con los 25 000 y un retiro a la billetera (que tiene que decir «tu
// billetera», sin la dirección) y otro a una dirección ajena.
const ms = (iso) => Date.parse(iso);
const BINANCE = {
  '/sapi/v1/account/apiRestrictions': () => ({ enableReading: true, enableWithdrawals: false, enableSpotAndMarginTrading: false }),
  '/sapi/v1/fiat/orders': (q) => (q.get('transactionType') === '0' ? { data: [
    { orderNo: 'OF-HUMO-1', fiatCurrency: 'ARS', amount: '25000', totalFee: '0', method: 'Bank Transfer', status: 'Successful', createTime: ms('2026-12-02T13:15:40Z') },
    { orderNo: 'OF-HUMO-2', fiatCurrency: 'ARS', amount: '50000', totalFee: '0', method: 'Bank Transfer', status: 'Successful', createTime: ms('2026-12-02T13:41:05Z') },
    { orderNo: 'OF-HUMO-X', fiatCurrency: 'ARS', amount: '999', totalFee: '0', method: 'Bank Transfer', status: 'Failed', createTime: ms('2026-12-02T14:00:00Z') },
  ] } : { data: [] }),
  '/sapi/v1/fiat/payments': () => ({ data: [
    { orderNo: 'N-HUMO-1', sourceAmount: '25000.0', fiatCurrency: 'ARS', obtainAmount: '0.0089', cryptoCurrency: 'ETH', totalFee: '0', price: '2808988.76', status: 'Completed', createTime: ms('2026-12-02T13:20:00Z') },
    { orderNo: 'N-HUMO-2', sourceAmount: '45000.0', fiatCurrency: 'ARS', obtainAmount: '0.0003', cryptoCurrency: 'BTC', totalFee: '0', price: '150000000', status: 'Completed', createTime: ms('2026-12-03T15:00:00Z') },
  ] }),
  // Lo que queda en Binance: algo de BTC y de pesos en Spot, USDT en Fondos.
  '/api/v3/account': () => ({ balances: [{ asset: 'BTC', free: '0.0001', locked: '0' }, { asset: 'ARS', free: '5000', locked: '0' }, { asset: 'ETH', free: '0', locked: '0' }] }),
  '/sapi/v1/asset/get-funding-asset': () => [{ asset: 'USDT', free: '2', locked: '0', freeze: '0' }],
  '/sapi/v1/capital/withdraw/history': () => [
    { id: 'W-HUMO-1', amount: '0.0088', transactionFee: '0.00005', coin: 'ETH', status: 6, address: DIRECCION, txId: `0x${'e5'.repeat(32)}`, applyTime: '2026-12-02 13:30:00', network: 'BASE' },
    { id: 'W-HUMO-3', amount: '0.0002', transactionFee: '0.000003', coin: 'BTC', status: 6, address: DIR_BTC, txId: TX_BTC, applyTime: '2026-12-03 15:30:00', network: 'BTC' },
    { id: 'W-HUMO-2', amount: '0.001', transactionFee: '0.00005', coin: 'ETH', status: 6, address: '0x9e79000000000000000000000000000000ae94f0', txId: `0x${'f6'.repeat(32)}`, applyTime: '2026-12-02 13:35:00', network: 'BASE' },
  ],
  '/sapi/v1/capital/deposit/hisrec': () => [],
};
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
  if (url.pathname.startsWith('/binance/')) {
    const ruta = url.pathname.slice('/binance'.length);
    pedidos.binance.push(ruta);
    const firma = url.searchParams.get('signature');
    const resto = url.search.slice(1).replace(/&signature=[0-9a-f]+$/, '');
    if (req.headers['x-mbx-apikey'] !== BN_KEY) return json(401, { code: -2015, msg: 'Invalid API-key' });
    if (firma !== crypto.createHmac('sha256', BN_SECRET).update(resto).digest('hex')) { pedidos.firmaMala++; return json(400, { code: -1022, msg: 'Signature for this request is not valid.' }); }
    return BINANCE[ruta] ? json(200, BINANCE[ruta](url.searchParams)) : json(404, {});
  }
  if (url.pathname.startsWith('/btc/')) {
    const ruta = url.pathname.slice('/btc'.length);
    pedidos.btc.push(ruta);
    return MEMPOOL[ruta] ? json(200, MEMPOOL[ruta]()) : json(404, {});
  }
  if (url.pathname === '/rpc') {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      const p = JSON.parse(cuerpo);
      pedidos.rpc.push(p.method);
      if (p.method === 'eth_getLogs') pedidos.logs.push(p.params[0].fromBlock);
      const wei = (x) => `0x${(BigInt(Math.round(x * 1e6)) * 10n ** 12n).toString(16)}`;
      if (p.method === 'eth_call') return json(200, { jsonrpc: '2.0', id: p.id, result: wei(0.002) });
      try {
        const result = CADENA.responder(p.method, p.params);
        if (result !== undefined) return json(200, { jsonrpc: '2.0', id: p.id, result });
      } catch (e) { return json(200, { jsonrpc: '2.0', id: p.id, error: { message: e.message } }); }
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
  fs.writeFileSync(destino, `const PASADA = ${pasada};\nconst EMPAQUETADA = ${Boolean(EXE)};\nconst LLAVE = ${JSON.stringify(LLAVE)};\nconst LLAVE_INF = ${JSON.stringify(LLAVE_INF)};\nconst DIRECCION = ${JSON.stringify(DIRECCION)};\nconst DIR_BTC = ${JSON.stringify(DIR_BTC)};\nconst VISTA_FINAL = ${JSON.stringify(VISTA_FINAL)};\n${fs.readFileSync(SCRIPT, 'utf8')}`);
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
    BINANCE_BASE_URL: `http://127.0.0.1:${PUERTO}/binance`,
    KRUMS_BTC_URL: `http://127.0.0.1:${PUERTO}/btc`,
    KRUMS_BINANCE_KEY: BN_KEY,
    KRUMS_BINANCE_SECRET: BN_SECRET,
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
if (todoElTexto(DATOS).includes(DIR_BTC)) fallas.push('seguridad: la dirección de Bitcoin quedó en la carpeta de datos');
if (fs.readdirSync(DATOS).some((f) => f.endsWith('.tmp'))) fallas.push('disco: quedaron .tmp en la carpeta de datos');

// Los movimientos de la cadena de mentira: el recibido completó la fila a mano,
// el swap y el staking entraron, el approve no.
const leerMovs = () => fs.readFileSync(path.join(DATOS, 'movimientos_onchain.csv'), 'utf8').trim().split(/\r?\n/);
const movs1 = leerMovs();
if (movs1[0] !== 'fecha,orden,accion,eth,diem,nota,hora,tx') fallas.push(`movimientos: la cabecera es «${movs1[0]}»`);
if (movs1.length !== 8) fallas.push(`movimientos: hay ${movs1.length - 1} filas, no 7 (5 a mano + swap + staking):\n${movs1.join('\n')}`);
if (!movs1.includes(`2026-12-02,2,Recibido,0.0150,0,,06:20,0x${'a1'.repeat(32)}`)) fallas.push(`movimientos: el recibido a mano no ganó su tx y su hora:\n${movs1.join('\n')}`);
if (!movs1.includes(`2026-12-02,6,Swap ETH a DIEM (1inch),-0.006,0.005,,09:40,0x${'b2'.repeat(32)}`)) fallas.push(`movimientos: el swap no entró bien (el ETH sin el gas):\n${movs1.join('\n')}`);
if (!movs1.includes(`2026-12-02,7,Staking en Venice,0,-0.005,,13:00,0x${'c3'.repeat(32)}`)) fallas.push('movimientos: el staking no entró');
if (movs1.some((l) => l.includes('d4'.repeat(32)))) fallas.push('movimientos: el approve (solo gas) entró como movimiento');
if (pedidos.logs.some((f) => parseInt(f, 16) > CADENA.CABEZA)) fallas.push('red: pidió eventos más allá de la cabeza');
const logsPasada1 = pedidos.logs.length;

// Binance: los aportes a mano ganaron la ref (sin duplicarse) y binance.csv
// tiene la compra y los dos retiros. La firma tiene que coincidir siempre.
const registro1 = fs.readFileSync(path.join(DATOS, 'registro.csv'), 'utf8').trim().split(/\r?\n/);
if (registro1[0] !== 'fecha,hora,tipo,concepto,medio,monto_ars,usd_credito,nota,ref') fallas.push(`registro: la cabecera es «${registro1[0]}»`);
if (registro1.length !== 4) fallas.push(`registro: hay ${registro1.length - 1} filas, no 3 (los depósitos de Binance se duplicaron o entró el fallido):\n${registro1.join('\n')}`);
if (!registro1.includes('2026-12-02,10:15,cripto,Pesos para comprar cripto,Transferencia,25000,,,OF-HUMO-1')) fallas.push(`registro: el aporte de 25 000 no ganó su ref:\n${registro1.join('\n')}`);
if (!registro1.some((l) => l.endsWith(',OF-HUMO-2'))) fallas.push('registro: el aporte de 50 000 no ganó su ref');
const bnPath = path.join(DATOS, 'binance.csv');
const bn1 = fs.existsSync(bnPath) ? fs.readFileSync(bnPath, 'utf8').trim().split(/\r?\n/) : [];
if (bn1.length !== 6) fallas.push(`binance.csv: hay ${bn1.length - 1} filas, no 5:\n${bn1.join('\n')}`);
if (!bn1.includes('2026-12-03,12:00,Compra,45000.0,BTC,0.0003,150000000,0,,N-HUMO-2,')) fallas.push(`binance.csv: la compra de BTC no quedó bien:\n${bn1.join('\n')}`);
if (!bn1.includes(`2026-12-03,12:30,Retiro,,BTC,0.0002,,0.000003 BTC,tu billetera (BTC),W-HUMO-3,${TX_BTC}`)) fallas.push(`binance.csv: el retiro de BTC no dice «tu billetera» (al guardar la dirección se pone al día):\n${bn1.join('\n')}`);
if (!pedidos.binance.includes('/api/v3/account') || !pedidos.binance.includes('/sapi/v1/asset/get-funding-asset')) fallas.push('binance: no leyó cuánto hay (Spot y Fondos)');

// Bitcoin: el recibido del 3/12 entró con su hora de Argentina; el de noviembre, no.
const btcPath = path.join(DATOS, 'movimientos_bitcoin.csv');
const leerBtc = () => (fs.existsSync(btcPath) ? fs.readFileSync(btcPath, 'utf8').trim().split(/\r?\n/) : []);
const btc1 = leerBtc();
if (btc1[0] !== 'fecha,hora,accion,btc,nota,tx') fallas.push(`movimientos_bitcoin.csv: la cabecera es «${btc1[0]}»`);
if (btc1.length !== 2 || btc1[1] !== `2026-12-03,12:40,Recibido,0.0002,,${TX_BTC}`) fallas.push(`movimientos_bitcoin.csv no quedó bien:\n${btc1.join('\n')}`);
if (!pedidos.btc.includes(`/address/${DIR_BTC}`)) fallas.push('bitcoin: no leyó el saldo de la dirección');
if (!bn1.includes('2026-12-02,10:20,Compra,25000.0,ETH,0.0089,2808988.76,0,,N-HUMO-1,')) fallas.push(`binance.csv: la compra no quedó bien:\n${bn1.join('\n')}`);
if (!bn1.includes(`2026-12-02,10:30,Retiro,,ETH,0.0088,,0.00005 ETH,tu billetera (BASE),W-HUMO-1,0x${'e5'.repeat(32)}`)) fallas.push(`binance.csv: el retiro a la billetera no quedó bien:\n${bn1.join('\n')}`);
if (!bn1.some((l) => l.includes('0x9e79…94f0 (BASE)'))) fallas.push('binance.csv: el retiro a otra dirección no la muestra corta');
if (pedidos.firmaMala) fallas.push(`binance: ${pedidos.firmaMala} pedidos con la firma mal`);
if (!pedidos.binance.includes('/sapi/v1/account/apiRestrictions')) fallas.push('binance: no miró los permisos de la key');
if (todoElTexto(DATOS).includes(BN_KEY) || todoElTexto(DATOS).includes(BN_SECRET) || todoElTexto(RAD).includes(BN_SECRET)) fallas.push('seguridad: una llave de Binance quedó escrita en disco');

if (!UNA) {
  // Con la app abierta, la tarea de los domingos escribe un aporte: tiene que aparecer solo.
  informar(2, await run(2, {
    durante: () => setTimeout(() => fs.appendFileSync(path.join(DATOS, 'registro.csv'), '2026-12-05,10:00,cripto,De afuera,Transferencia,1234,,\n'), 6000),
  }));
}

if (!UNA) {
  // Con el cursor guardado, reabrir no vuelve a leer la historia ni duplica nada.
  const movs2 = leerMovs();
  if (movs2.length !== movs1.length) fallas.push(`movimientos: al reabrir quedaron ${movs2.length - 1} filas, no ${movs1.length - 1}`);
  if (leerBtc().length !== btc1.length) fallas.push(`movimientos_bitcoin.csv: al reabrir quedaron ${leerBtc().length - 1} filas, no ${btc1.length - 1}`);
  const bn2 = fs.readFileSync(bnPath, 'utf8').trim().split(/\r?\n/);
  if (bn2.length !== bn1.length) fallas.push(`binance.csv: al reabrir quedaron ${bn2.length - 1} filas, no ${bn1.length - 1}`);
  const registro2 = fs.readFileSync(path.join(DATOS, 'registro.csv'), 'utf8').trim().split(/\r?\n/);
  if (registro2.length !== registro1.length + 1) fallas.push(`registro: al reabrir hay ${registro2.length - 1} filas, no ${registro1.length} (las de antes + la de afuera)`);
  if (pedidos.logs.length !== logsPasada1) fallas.push(`red: al reabrir volvió a pedir ${pedidos.logs.length - logsPasada1} tramos de eventos (el cursor no se guardó)`);
}

servidor.close();
if (!process.env.RAD_SMOKE_KEEP) fs.rmSync(BASE, { recursive: true, force: true });
else console.log(`(datos del humo en ${BASE})`);
for (const f of fallas) console.log(`  - ${f}`);
console.log(fallas.length ? `\nhumo de Krums: ${fallas.length} falla(s)` : '\nhumo de Krums: todo en verde');
process.exit(fallas.length ? 1 : 0);
