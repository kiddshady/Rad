'use strict';

// Venice: el saldo y el consumo de la API, leídos con la API key de Fran.
//
// La llave la pega Fran en Ajustes y queda cifrada con safeStorage en el
// documento `_llave_venice` (del main: el renderer no lo lee). Nunca vuelve
// en claro al renderer, ni a un log. Al renderer le llega si hay una y sus
// últimas cuatro letras para reconocerla.
//
// Lo que se lee (docs.venice.ai, 3/12/2026; los dos son Beta):
//   GET /billing/balance        saldo en USD y DIEM, y diemEpochAllocation:
//                               lo que da el DIEM en staking por día (en USD)
//   GET /billing/usage-history  cada cargo, con cursor. /billing/usage murió
//                               el 16/9/2026 (410).
//   GET /api_keys/rate_limits   el saldo y si la llave puede usar la API. Es el
//                               plan B: cuando la facturación contesta 401, dice
//                               si la llave sirve (y entonces lo que falta es
//                               permiso, que en Venice tiene una llave Admin) o
//                               si Venice directamente no la reconoce.
//
// El tipo de llave sale de cómo empieza (VENICE-INFERENCE-KEY-…, VENICE-ADMIN-
// KEY-…): no es secreto y es lo primero que hay que saber ante un 401.
//
// VENICE_BASE_URL apunta a otro servidor (los tests).

const { safeStorage } = require('electron');

const BASE = () => process.env.VENICE_BASE_URL || 'https://api.venice.ai/api/v1';
const DOC = '_llave_venice';
const FORMA = /^\S{20,}$/;

/** 'admin', 'inferencia' o null si no se sabe por la forma. */
function tipoDe(key) {
  const m = /^VENICE[-_](ADMIN|INFERENCE)/i.exec(key);
  return m ? (m[1].toUpperCase() === 'ADMIN' ? 'admin' : 'inferencia') : null;
}

const NO_RECONOCE = 'Venice no reconoce la API key (401): puede estar vencida, borrada o mal pegada. Pegala de nuevo en Ajustes';
const SIN_PERMISO = 'la API key sirve, pero Venice no le deja leer la facturación (401). El consumo de cada día pide una llave Admin: se crea en venice.ai/settings/api';

function llave(store) {
  const g = store.read(DOC);
  if (!g?.blob) return { estado: 'falta' };
  try {
    const key = safeStorage.decryptString(Buffer.from(g.blob, 'base64'));
    return { estado: 'lista', key, pista: `…${key.slice(-4)}`, tipo: tipoDe(key) };
  } catch {
    return { estado: 'ilegible' };
  }
}

function guardar(store, key) {
  const k = String(key ?? '').trim();
  if (!FORMA.test(k)) throw new Error('eso no parece una API key de Venice');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows no deja cifrar la llave en esta PC');
  store.write(DOC, { blob: safeStorage.encryptString(k).toString('base64'), guardada: Date.now() });
}

const borrar = (store) => store.remove(DOC);

/** Lo que el renderer puede saber de la llave. */
function estado(store) {
  const l = llave(store);
  return { estado: l.estado, pista: l.pista ?? null, tipo: l.tipo ?? null };
}

async function pedir(key, ruta) {
  const r = await fetch(`${BASE()}${ruta}`, {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (r.status === 401) throw Object.assign(new Error(NO_RECONOCE), { status: 401 });
  if (r.status === 403) throw new Error('Venice no deja usar la API key desde acá (403): puede que esté limitada a otras IP');
  if (!r.ok) throw new Error(`Venice respondió ${r.status}`);
  return r.json();
}

/** Ante un 401 de la facturación: ¿la llave sirve para otra cosa? Devuelve lo
    que contesta rate_limits, o null si Venice tampoco la reconoce ahí. */
async function planB(key) {
  try { return (await pedir(key, '/api_keys/rate_limits'))?.data ?? null; }
  catch (e) { if (e.status === 401) return null; throw e; }
}

/** Pide algo de la facturación; un 401 se explica según lo que diga el plan B. */
async function facturacion(key, ruta) {
  try { return await pedir(key, ruta); }
  catch (e) {
    if (e.status !== 401) throw e;
    const rl = await planB(key);
    throw Object.assign(new Error(rl ? SIN_PERMISO : NO_RECONOCE), { status: 401, limites: rl });
  }
}

const numero = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? null : Number(x));

async function saldo(store) {
  const l = llave(store);
  if (l.estado !== 'lista') return null;
  let b;
  try { b = await facturacion(l.key, '/billing/balance'); }
  catch (e) {
    // La llave sirve pero no ve la facturación: el saldo sale de rate_limits,
    // sin lo que da el staking por día (eso solo lo dice la facturación).
    const bal = e.limites?.balances;
    if (!bal) throw e;
    return { usd: numero(bal.USD ?? bal.usd) ?? 0, diemHoy: numero(bal.DIEM ?? bal.diem), diemPorDia: null, moneda: null, parcial: true };
  }
  return {
    usd: b.balances?.usd ?? 0,
    diemHoy: b.balances?.diem ?? null,            // lo que queda del crédito del DIEM en esta época
    diemPorDia: b.diemEpochAllocation ?? 0,       // lo que da el DIEM en staking por día
    moneda: b.consumptionCurrency ?? null,
  };
}

// Lo que NO es consumo: compras de crédito, regalos y transferencias. La API
// los manda en la misma lista (sin apiKeyId); se reconocen por lo que dicen.
const NO_CONSUMO = /purchase|top.?up|grant|transfer|deposit|refund|credit.?add|compra/i;
const esConsumo = (e) => e.inferenceDetails != null || !NO_CONSUMO.test(`${e.sku ?? ''} ${e.notes ?? ''}`);

// La fecha local (Argentina) de un instante UTC.
const diaLocal = (iso, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** Agrupa los cargos por día local: el total y la parte que pagó el DIEM. */
function agrupar(entradas, tz = 'America/Argentina/Buenos_Aires') {
  const dias = new Map();
  for (const e of entradas) {
    if (!esConsumo(e)) continue;
    const f = diaLocal(e.timestamp, tz);
    const d = dias.get(f) ?? { fecha: f, total: 0, diem: 0 };
    const monto = Math.abs(Number(e.amount) || 0);
    d.total += monto;
    if (e.currency === 'DIEM') d.diem += monto;
    dias.set(f, d);
  }
  return [...dias.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).map((d) => ({
    fecha: d.fecha,
    consumo_usd: d.total.toFixed(4),
    credito_diem_usd: d.diem.toFixed(4),
    nota: 'API de Venice',
  }));
}

/** El consumo desde `desde` (AAAA-MM-DD, local), por día. */
async function consumo(store, desde) {
  const l = llave(store);
  if (l.estado !== 'lista') return null;
  // Medianoche de Argentina (UTC-3, sin horario de verano desde 2009).
  const inicio = new Date(`${desde}T03:00:00.000Z`).toISOString();
  const entradas = [];
  let cursor = null;
  for (let pagina = 0; ; pagina++) {
    // A medias no se guarda: un día incompleto pisaría al bueno.
    if (pagina === 500) throw new Error('el consumo de Venice es demasiado largo para leerlo entero');
    const q = cursor ? `cursor=${encodeURIComponent(cursor)}` : `startTimestamp=${encodeURIComponent(inicio)}&pageSize=1000`;
    const r = await facturacion(l.key, `/billing/usage-history?${q}`);
    entradas.push(...(r.data ?? []));
    cursor = r.nextCursor;
    if (!cursor) break;
  }
  return agrupar(entradas);
}

module.exports = { estado, guardar, borrar, saldo, consumo, agrupar, esConsumo, tipoDe };
