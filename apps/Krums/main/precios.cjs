'use strict';

// Los precios: DIEM, ETH y BTC en dólares (CoinGecko, un año de diarios más el de
// ahora) y el dólar cripto (ArgentinaDatos para la historia, DolarApi para el
// de hoy). Los pesos se calculan con el dólar cripto de cada día, que es lo
// que se paga en un exchange, y no con el ARS de CoinGecko, que usa un dólar
// cercano al mayorista (unos 7 u 8 % abajo en dic 2026).
//
// Sin llaves. CoinGecko limita la API gratuita: los pedidos van de a uno, y
// un 429 se reintenta esperando. Lo bajado queda en el documento `_precios`
// del store (del main) y se reusa por una hora.
//
// KRUMS_PRECIOS=simulado no sale a internet: arma una serie fija (el humo).

const CG = 'https://api.coingecko.com/api/v3';
const VIGENCIA_MS = 60 * 60 * 1000;
const SIMULADO = process.env.KRUMS_PRECIOS === 'simulado';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

async function json(url, { intentos = 4, espera = 15000, fetch: f = fetch } = {}) {
  let ultimo = null;
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await f(url, { headers: { accept: 'application/json', 'user-agent': 'krums-app/0.1' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) throw Object.assign(new Error(`${new URL(url).host} respondió ${r.status}`), { reintentar: true });
      if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
      return await r.json();
    } catch (err) {
      ultimo = err;
      if (i === intentos - 1) break;
      await dormir(err.reintentar ? espera : 3000);
    }
  }
  throw ultimo;
}

const porDia = (pares) => {
  const out = {};
  for (const [t, v] of pares) out[new Date(t).toISOString().slice(0, 10)] = v;
  return out;
};

async function bajar() {
  const diem = porDia((await json(`${CG}/coins/diem/market_chart?vs_currency=usd&days=365&interval=daily`)).prices);
  await dormir(2500);
  const eth = porDia((await json(`${CG}/coins/ethereum/market_chart?vs_currency=usd&days=365&interval=daily`)).prices);
  await dormir(2500);
  const btc = porDia((await json(`${CG}/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily`)).prices);
  await dormir(2500);
  const ahora = await json(`${CG}/simple/price?ids=diem,ethereum,bitcoin&vs_currencies=usd`);
  const historia = await json('https://api.argentinadatos.com/v1/cotizaciones/dolares/cripto');
  const dolar = Object.fromEntries(historia.map((r) => [r.fecha, Number(r.venta)]));
  const hoyDolar = await json('https://dolarapi.com/v1/dolares/cripto', { intentos: 2 }).then((r) => Number(r.venta)).catch(() => null);
  return armar({ diem, eth, btc, dolar, hoy: { diem_usd: ahora.diem.usd, eth_usd: ahora.ethereum.usd, btc_usd: ahora.bitcoin.usd, dolar: hoyDolar } });
}

// Une las series por fecha (BTC desde la 0.5.0: si un día no lo tiene, va null). El dólar cripto no cotiza los fines de semana
// en todas las fuentes: se arrastra el último conocido.
function armar({ diem, eth, btc = {}, dolar, hoy }) {
  const fechas = Object.keys(diem).filter((f) => eth[f] != null).sort();
  const fechasDolar = Object.keys(dolar).sort();
  let ultimo = null;
  let j = 0;
  const serie = [];
  const hoyF = hoyLocal();
  for (const f of fechas) {
    while (j < fechasDolar.length && fechasDolar[j] <= f) ultimo = dolar[fechasDolar[j++]];
    if (ultimo == null || f >= hoyF) continue;
    serie.push({ f, diem_usd: diem[f], eth_usd: eth[f], btc_usd: btc[f] ?? null, dolar: ultimo });
  }
  const dolarHoy = hoy.dolar ?? ultimo;
  serie.push({ f: hoyF, diem_usd: hoy.diem_usd, eth_usd: hoy.eth_usd, btc_usd: hoy.btc_usd ?? null, dolar: dolarHoy });
  return { serie, actualizado: Date.now(), fuente: 'CoinGecko · ArgentinaDatos · DolarApi' };
}

// La serie del humo: fija, sin red. Termina hoy con DIEM 1700, ETH 1600, BTC
// 90 000 y el dólar a 1740, y el 2 de diciembre de 2026 tiene los de la compra
// del humo.
function simulada() {
  const diem = {};
  const eth = {};
  const btc = {};
  const dolar = {};
  const hoy = new Date(`${hoyLocal()}T00:00:00Z`);
  for (let i = 365; i >= 1; i--) {
    const d = new Date(hoy.getTime() - i * 864e5).toISOString().slice(0, 10);
    const k = i / 365;
    diem[d] = 1700 - 1500 * k + 90 * Math.sin(i / 9);
    eth[d] = 1600 + 1500 * k + 120 * Math.sin(i / 13);
    btc[d] = 90000 + 20000 * k + 4000 * Math.sin(i / 11);
    dolar[d] = 1740 - 240 * k;
  }
  diem['2026-12-02'] = 1800;
  eth['2026-12-02'] = 1600;
  btc['2026-12-02'] = 88000;
  dolar['2026-12-02'] = 1750;
  return armar({ diem, eth, btc, dolar, hoy: { diem_usd: 1700, eth_usd: 1600, btc_usd: 90000, dolar: 1740 } });
}

let enCurso = null;

/** Los precios, de la caché si tiene menos de una hora (o `forzar` para bajar de nuevo). */
async function obtener(store, { forzar = false } = {}) {
  if (SIMULADO) return { ...simulada(), simulado: true };
  const guardado = store.read('_precios');
  // (una caché de antes de la 0.5.0 no trae BTC: se baja de nuevo)
  const vigente = guardado?.serie?.length && Date.now() - guardado.actualizado < VIGENCIA_MS && guardado.serie.at(-1).f === hoyLocal() && guardado.serie.at(-1).btc_usd != null;
  if (vigente && !forzar) return guardado;
  if (!enCurso) {
    enCurso = bajar()
      .then((p) => { store.write('_precios', p); return p; })
      .finally(() => { enCurso = null; });
  }
  try {
    return await enCurso;
  } catch (err) {
    // Sin red: lo último que se bajó, avisando que es viejo.
    if (guardado?.serie?.length) return { ...guardado, error: err.message };
    throw err;
  }
}

module.exports = { obtener, armar, hoyLocal };
