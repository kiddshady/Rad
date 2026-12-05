'use strict';

// Binance: el historial de Fran (los pesos que entran, las compras y los
// retiros a la billetera), leído con una API key SOLO DE LECTURA.
//
// Las llaves no las guarda la app: Fran las carga como variables de usuario de
// Windows (BINANCE_API_KEY y BINANCE_API_SECRET) con la función `env` de su
// perfil, y las rota seguido. Por eso se leen del registro (HKCU\Environment)
// en cada pedido y no de process.env: una app que queda en la bandeja tiene el
// entorno de cuando arrancó. Nunca van al renderer, a un log ni a un archivo;
// al renderer le llegan las últimas cuatro letras de la key.
//
// Cada pedido va firmado: HMAC-SHA256 del query con el secreto, `signature`
// al final, y la key en el encabezado X-MBX-APIKEY.
//
// KRUMS_BINANCE_KEY / KRUMS_BINANCE_SECRET pisan el registro y
// BINANCE_BASE_URL apunta a otro servidor (el humo). En el humo sin esas
// variables no se lee el registro: nunca sale a la Binance de verdad.

const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const BASE = () => process.env.BINANCE_BASE_URL || 'https://api.binance.com';

function deRegistro(nombre) {
  return new Promise((ok) => {
    execFile('reg', ['query', 'HKCU\\Environment', '/v', nombre], { windowsHide: true }, (err, out) => {
      if (err) return ok(null);
      const m = new RegExp(`^\\s*${nombre}\\s+REG_(?:EXPAND_)?SZ\\s+(.*)$`, 'm').exec(out);
      ok(m ? m[1].trim() : null);
    });
  });
}

async function llaves() {
  if (process.env.KRUMS_BINANCE_KEY || process.env.KRUMS_BINANCE_SECRET || process.env.RAD_SMOKE) {
    const key = process.env.KRUMS_BINANCE_KEY || null;
    const secret = process.env.KRUMS_BINANCE_SECRET || null;
    return { key, secret };
  }
  const [key, secret] = await Promise.all([deRegistro('BINANCE_API_KEY'), deRegistro('BINANCE_API_SECRET')]);
  return { key, secret };
}

/** Lo que el renderer puede saber de las llaves. */
async function estado() {
  const { key, secret } = await llaves();
  if (!key && !secret) return { estado: 'falta' };
  if (!key) return { estado: 'incompleta', falta: 'BINANCE_API_KEY' };
  if (!secret) return { estado: 'incompleta', falta: 'BINANCE_API_SECRET' };
  return { estado: 'lista', pista: `…${key.slice(-4)}` };
}

const MENSAJES = {
  '-2014': 'Binance no reconoce la API key: puede estar mal copiada o borrada',
  '-2015': 'Binance rechaza la API key: puede estar borrada, sin permiso de lectura o limitada a otra IP',
  '-1022': 'la firma no coincide: revisá que BINANCE_API_SECRET sea el secreto de ESA key',
  '-1021': 'el reloj de la PC está corrido respecto de Binance',
};

async function pedir(ruta, params = {}, { key, secret } = {}, { metodo = 'GET' } = {}) {
  if (!key || !secret) ({ key, secret } = await llaves());
  if (!key || !secret) throw new Error('faltan las llaves de Binance (BINANCE_API_KEY y BINANCE_API_SECRET)');
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), recvWindow: '10000', timestamp: String(Date.now()) }).toString();
  const firma = crypto.createHmac('sha256', secret).update(q).digest('hex');
  const r = await fetch(`${BASE()}${ruta}?${q}&signature=${firma}`, {
    method: metodo,
    headers: { 'X-MBX-APIKEY': key },
    signal: AbortSignal.timeout(20000),
  });
  const texto = await r.text();
  let j = null;
  try { j = JSON.parse(texto); } catch { /* no es JSON */ }
  if (!r.ok) {
    const code = j?.code != null ? String(j.code) : null;
    throw Object.assign(new Error(MENSAJES[code] ?? `Binance respondió ${r.status}${j?.msg ? `: ${j.msg}` : ''}`), { status: r.status, code });
  }
  return j;
}

/** Qué puede hacer la key. La app solo lee: avisa si la key puede operar o retirar. */
async function permisos(ll) {
  const r = await pedir('/sapi/v1/account/apiRestrictions', {}, ll);
  const peligrosos = ['enableWithdrawals', 'enableSpotAndMarginTrading', 'enableMargin', 'enableFutures', 'enableInternalTransfer', 'permitsUniversalTransfer', 'enableVanillaOptions']
    .filter((k) => r?.[k] === true);
  return { lectura: r?.enableReading === true, peligrosos };
}

// ---- Lo que hay ahora ----

/**
 * Cuánto hay de cada moneda en Binance, sumando la billetera Spot (donde
 * caen las compras) y la de Fondos. Lo bloqueado (una orden abierta) cuenta.
 * Lo que esté en Earn (staking de Binance) NO se ve acá.
 * Devuelve { BTC: 0.0012, ETH: 0.00005, ARS: 704.89, … } sin los ceros.
 */
async function saldos(ll) {
  const [spot, fondos] = await Promise.all([
    pedir('/api/v3/account', { omitZeroBalances: true }, ll),
    pedir('/sapi/v1/asset/get-funding-asset', {}, ll, { metodo: 'POST' }).catch(() => []),
  ]);
  const out = {};
  const sumar = (moneda, ...partes) => {
    const v = partes.reduce((a, x) => a + (Number(x) || 0), 0);
    if (v > 0) out[moneda] = (out[moneda] ?? 0) + v;
  };
  for (const b of spot?.balances ?? []) sumar(b.asset, b.free, b.locked);
  for (const b of Array.isArray(fondos) ? fondos : []) sumar(b.asset, b.free, b.locked, b.freeze);
  return out;
}

// ---- El historial ----

const TZ = 'America/Argentina/Buenos_Aires';
const fechaHora = (ms) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
};
// Los retiros traen la hora como texto en UTC: «2026-12-05 07:50:22».
const deUtc = (t) => Date.parse(`${String(t).replace(' ', 'T')}Z`);
const corta = (dir) => `${dir.slice(0, 6)}…${dir.slice(-4)}`;
const DIA = 86400000;

/** Las páginas de un historial de pesos (fiat/orders o fiat/payments). */
async function paginas(ruta, params, ll) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const r = await pedir(ruta, { ...params, page, rows: 500 }, ll);
    const data = r?.data ?? [];
    out.push(...data);
    if (data.length < 500) break;
  }
  return out;
}

/** Un historial que pide ventanas de 90 días como máximo (retiros y depósitos de cripto). */
async function porVentanas(ruta, desdeMs, ll) {
  const out = [];
  for (let t = desdeMs; t < Date.now(); t += 89 * DIA) {
    const r = await pedir(ruta, { startTime: t, endTime: Math.min(Date.now(), t + 89 * DIA) }, ll);
    out.push(...(Array.isArray(r) ? r : []));
  }
  return out;
}

/**
 * Lo de Binance desde `desde` (AAAA-MM-DD, Argentina). `direccion` es la de
 * la billetera (para decir «tu billetera» sin escribir la dirección).
 * Devuelve los depósitos de pesos (para registro.csv), las operaciones (para
 * binance.csv) y los permisos de la key.
 */
async function leer({ desde, direccion = null, bitcoin = [] }) {
  const ll = await llaves();
  const desdeMs = Date.parse(`${desde}T03:00:00.000Z`);
  const p = await permisos(ll);
  // Los saldos aparte: si fallan, el historial llega igual.
  const tenencia = saldos(ll).then((s) => ({ s }), (e) => ({ e: e.message }));
  const [depPesos, retPesos, compras, retiros, depCripto] = await Promise.all([
    paginas('/sapi/v1/fiat/orders', { transactionType: 0, beginTime: desdeMs }, ll),
    paginas('/sapi/v1/fiat/orders', { transactionType: 1, beginTime: desdeMs }, ll),
    paginas('/sapi/v1/fiat/payments', { transactionType: 0, beginTime: desdeMs }, ll),
    porVentanas('/sapi/v1/capital/withdraw/history', desdeMs, ll),
    porVentanas('/sapi/v1/capital/deposit/hisrec', desdeMs, ll),
  ]);
  const propia = (d) => (direccion && String(d).toLowerCase() === direccion.toLowerCase()) || bitcoin.includes(String(d));

  const depositos = depPesos.filter((d) => d.status === 'Successful' && d.createTime >= desdeMs).map((d) => ({
    ...fechaHora(d.createTime),
    tipo: 'cripto',
    concepto: 'Depósito de pesos en Binance',
    medio: 'Transferencia',
    monto_ars: d.amount,
    usd_credito: '',
    nota: Number(d.totalFee) ? `comisión ${d.totalFee} ${d.fiatCurrency}` : '',
    ref: d.orderNo,
  }));

  const operaciones = [
    ...compras.filter((c) => c.status === 'Completed' && c.createTime >= desdeMs).map((c) => ({
      ...fechaHora(c.createTime),
      operacion: 'Compra',
      ars: c.sourceAmount,
      moneda: c.cryptoCurrency,
      cantidad: c.obtainAmount,
      precio_ars: c.price,
      comision: Number(c.totalFee) ? `${c.totalFee} ${c.fiatCurrency}` : '0',
      destino: '',
      ref: c.orderNo,
      tx: '',
    })),
    ...retPesos.filter((d) => d.status === 'Successful' && d.createTime >= desdeMs).map((d) => ({
      ...fechaHora(d.createTime),
      operacion: 'Retiro de pesos',
      ars: d.amount,
      moneda: d.fiatCurrency,
      cantidad: '',
      precio_ars: '',
      comision: Number(d.totalFee) ? `${d.totalFee} ${d.fiatCurrency}` : '0',
      destino: d.method ?? '',
      ref: d.orderNo,
      tx: '',
    })),
    // status 6: completado.
    ...retiros.filter((w) => w.status === 6 && deUtc(w.applyTime) >= desdeMs).map((w) => ({
      ...fechaHora(deUtc(w.applyTime)),
      operacion: 'Retiro',
      ars: '',
      moneda: w.coin,
      cantidad: w.amount,
      precio_ars: '',
      comision: `${w.transactionFee} ${w.coin}`,
      destino: propia(w.address) ? `tu billetera (${w.network})` : `${corta(w.address)} (${w.network})`,
      ref: w.id,
      tx: w.txId ?? '',
    })),
    // status 1: acreditado.
    ...depCripto.filter((d) => d.status === 1 && d.insertTime >= desdeMs).map((d) => ({
      ...fechaHora(d.insertTime),
      operacion: 'Depósito de cripto',
      ars: '',
      moneda: d.coin,
      cantidad: d.amount,
      precio_ars: '',
      comision: '0',
      destino: '',
      ref: d.id ?? d.txId,
      tx: d.txId ?? '',
    })),
  ];
  const t = await tenencia;
  return { depositos, operaciones, permisos: p, saldos: t.s ?? null, errorSaldos: t.e ?? null };
}

// ---- Juntar con lo que ya hay ----

const minutos = (h) => { const [a, b] = String(h ?? '').split(':').map(Number); return Number.isFinite(a) && Number.isFinite(b) ? a * 60 + b : null; };
const orden = (a, b) => (`${a.fecha} ${a.hora ?? ''}` < `${b.fecha} ${b.hora ?? ''}` ? -1 : `${a.fecha} ${a.hora ?? ''}` > `${b.fecha} ${b.hora ?? ''}` ? 1 : 0);

/**
 * Los depósitos de pesos a registro.csv. Lo que ya está (por ref) no entra;
 * un aporte que Fran cargó a mano (sin ref, cripto, mismo día y monto, a menos
 * de 20 minutos) se queda con su texto y gana la ref.
 */
function juntarRegistro(filas, depositos) {
  const out = filas.map((f) => ({ ...f }));
  const refs = new Set(out.map((f) => f.ref).filter(Boolean));
  let sumadas = 0;
  let completadas = 0;
  for (const d of depositos) {
    if (refs.has(d.ref)) continue;
    const amano = out.find((f) => !f.ref && f.tipo === 'cripto' && f.fecha === d.fecha
      && Math.abs(Number(f.monto_ars) - Number(d.monto_ars)) < 0.5
      && (minutos(f.hora) == null || Math.abs(minutos(f.hora) - minutos(d.hora)) <= 20));
    if (amano) { amano.ref = d.ref; completadas++; } else { out.push({ ...d }); sumadas++; }
    refs.add(d.ref);
  }
  out.sort(orden);
  return { filas: out, sumadas, completadas };
}

/** Las operaciones a binance.csv: lo que no estaba (por ref) entra, y lo que
    estaba se pone al día (lo de Binance manda: por ejemplo, un retiro leído
    antes de guardar la dirección pasa a decir «tu billetera»). */
function juntarOperaciones(filas, ops) {
  const out = filas.map((f) => ({ ...f }));
  const porRef = new Map(out.filter((f) => f.ref).map((f) => [f.ref, f]));
  let sumadas = 0;
  let cambiadas = 0;
  for (const o of ops) {
    const ya = porRef.get(o.ref);
    if (ya) {
      if (Object.keys(o).some((k) => (ya[k] ?? '') !== (o[k] ?? ''))) { Object.assign(ya, o); cambiadas++; }
      continue;
    }
    const nueva = { ...o };
    out.push(nueva);
    porRef.set(o.ref, nueva);
    sumadas++;
  }
  out.sort(orden);
  return { filas: out, sumadas, cambiadas };
}

module.exports = { llaves, estado, pedir, permisos, saldos, leer, juntarRegistro, juntarOperaciones };
