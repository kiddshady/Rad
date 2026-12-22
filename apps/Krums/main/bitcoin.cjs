'use strict';

// La billetera de Bitcoin de Fran: cuánto BTC tiene y qué entró y salió,
// leído de mempool.space (sin llave) con la dirección PÚBLICA.
//
// Bitcoin no es Base: otra red, otras direcciones (bc1…, 1… o 3…) y otra
// forma de contar. No hay saldo por cuenta: hay monedas sin gastar en cada
// dirección. Lo que entró y salió de una transacción para la dirección es lo
// que le llegó en las salidas menos lo que salió de ella en las entradas.
//
// Ojo: muchas billeteras de Bitcoin usan una dirección nueva por cada cobro y
// devuelven el vuelto a otra. Con UNA dirección se ve solo lo de esa. Por eso
// se aceptan varias, separadas por comas o espacios.
//
// Como con la de Base, las direcciones viven en el documento `_bitcoin` del
// store, no en la carpeta de notas; y lo que tiene forma de clave privada
// (WIF, xprv) o de frase semilla se rechaza con una frase clara.
//
// KRUMS_BTC_URL apunta a otro servidor (el humo).

const BASE = () => process.env.KRUMS_BTC_URL || 'https://mempool.space/api';
const DOC = '_bitcoin';
const SAT = 1e8;

// Las tres formas de dirección: bech32 (bc1q, bc1p), P2PKH (1…) y P2SH (3…).
const DIRECCION = /^(bc1[02-9ac-hj-np-z]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/;
// WIF: 5… (51) o K…/L… (52) en base58. Extendidas privadas: xprv, yprv, zprv.
const WIF = /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/;
const EXTENDIDA_PRIVADA = /^[xyzYZ]prv[1-9A-HJ-NP-Za-km-z]{100,}$/;
const EXTENDIDA_PUBLICA = /^[xyzYZ]pub[1-9A-HJ-NP-Za-km-z]{100,}$/;

function validar(texto) {
  const t = String(texto ?? '').trim();
  if (t.split(/\s+/).filter(Boolean).length >= 12 && !t.split(/[\s,]+/).every((x) => DIRECCION.test(x))) {
    throw new Error('Eso parece una frase semilla. No la pegues en ningún lado: acá va la dirección pública (bc1…).');
  }
  const partes = t.split(/[\s,;]+/).filter(Boolean);
  if (!partes.length) throw new Error('Pegá la dirección pública primero.');
  for (const p of partes) {
    if (WIF.test(p) || EXTENDIDA_PRIVADA.test(p)) throw new Error('Eso tiene forma de CLAVE PRIVADA. No la pegues en ningún lado: acá va la dirección pública (bc1…, 1… o 3…).');
    if (EXTENDIDA_PUBLICA.test(p)) throw new Error('Eso es una clave pública extendida (xpub): la app todavía no la lee. Pegá las direcciones sueltas (bc1…).');
    if (/^0x[0-9a-fA-F]{40}$/.test(p)) throw new Error('Esa es una dirección de Base (0x…): va en «Billetera de Base». Acá va una de Bitcoin (bc1…, 1… o 3…).');
    if (!DIRECCION.test(p)) throw new Error(`«${p.length > 16 ? `${p.slice(0, 8)}…${p.slice(-4)}` : p}» no es una dirección de Bitcoin: empiezan con bc1, 1 o 3.`);
  }
  return [...new Set(partes)];
}

const direcciones = (store) => store.read(DOC)?.direcciones ?? [];
const guardar = (store, texto) => store.write(DOC, { direcciones: validar(texto) });
const borrar = (store) => store.remove(DOC);

/** Lo que el renderer puede ver: cuántas hay y cómo empieza y termina la primera. */
function estado(store) {
  const d = direcciones(store);
  if (!d.length) return { configurada: false };
  const pista = `${d[0].slice(0, 6)}…${d[0].slice(-4)}`;
  return { configurada: true, cantidad: d.length, pista: d.length > 1 ? `${pista} y ${d.length - 1} más` : pista };
}

async function pedir(ruta, { fetch: f = fetch } = {}) {
  const r = await f(`${BASE()}${ruta}`, { headers: { accept: 'application/json', 'user-agent': 'krums-app/0.5' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`mempool.space respondió ${r.status}`);
  return r.json();
}

/** El saldo de una dirección, en BTC: lo confirmado y lo que todavía espera bloque. */
async function saldoDe(dir, opciones) {
  const a = await pedir(`/address/${dir}`, opciones);
  const neto = (s) => (s?.funded_txo_sum ?? 0) - (s?.spent_txo_sum ?? 0);
  return { confirmado: neto(a.chain_stats) / SAT, pendiente: neto(a.mempool_stats) / SAT };
}

/** Lo que hay en todas las direcciones. `null` si no hay ninguna guardada. */
async function saldos(store, opciones) {
  const dirs = direcciones(store);
  if (!dirs.length) return null;
  let confirmado = 0;
  let pendiente = 0;
  for (const d of dirs) {
    const s = await saldoDe(d, opciones);
    confirmado += s.confirmado;
    pendiente += s.pendiente;
  }
  return { btc: confirmado, pendiente };
}

// ---- Los movimientos ----

const TZ = 'America/Argentina/Buenos_Aires';
const fechaHora = (seg) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(seg * 1000)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
};

// 8 decimales como mucho, sin ceros de más («0.0012», no «0.00120000»).
const aTexto = (sats) => {
  const neg = sats < 0;
  const s = String(Math.abs(Math.round(sats))).padStart(9, '0');
  const t = `${s.slice(0, -8)}.${s.slice(-8)}`.replace(/\.?0+$/, '');
  return `${neg ? '-' : ''}${t}`;
};

/**
 * Lo que una transacción le hizo a las direcciones propias, en satoshis. Un
 * envío entre dos direcciones propias da cero (solo se paga la comisión).
 */
function neto(tx, propias) {
  const es = (s) => propias.has(String(s ?? ''));
  const entra = (tx.vout ?? []).filter((o) => es(o.scriptpubkey_address)).reduce((a, o) => a + (o.value ?? 0), 0);
  const sale = (tx.vin ?? []).filter((i) => es(i.prevout?.scriptpubkey_address)).reduce((a, i) => a + (i.prevout?.value ?? 0), 0);
  return { neto: entra - sale, pago: sale > 0 };
}

/** Un movimiento de movimientos_bitcoin.csv a partir de una transacción. */
function aMovimiento(tx, propias) {
  const { neto: n, pago } = neto(tx, propias);
  const { fecha, hora } = fechaHora(tx.status.block_time);
  const comision = pago ? tx.fee ?? 0 : 0;
  let accion = n > 0 ? 'Recibido' : 'Enviado';
  let nota = '';
  if (n <= 0 && pago && Math.abs(n) === comision) { accion = 'Entre tus direcciones'; nota = 'solo la comisión de la red'; }
  else if (n < 0 && comision) nota = `incluye ${aTexto(comision)} BTC de comisión de la red`;
  return { fecha, hora, accion, btc: aTexto(n), nota, tx: tx.txid };
}

/**
 * Las transacciones confirmadas de las direcciones desde `desde`
 * (AAAA-MM-DD, Argentina), de la más vieja a la más nueva. mempool.space las
 * da de a 25, de la más nueva para atrás: se pide hasta pasar la fecha.
 */
async function leer({ direcciones: dirs, desde, fetch: f }) {
  const desdeSeg = Date.parse(`${desde}T03:00:00.000Z`) / 1000;
  const propias = new Set(dirs);
  const vistas = new Map();
  for (const d of dirs) {
    let ultima = null;
    for (let pagina = 0; pagina < 40; pagina++) {
      const txs = await pedir(ultima ? `/address/${d}/txs/chain/${ultima}` : `/address/${d}/txs/chain`, { fetch: f });
      if (!Array.isArray(txs) || !txs.length) break;
      let viejas = false;
      for (const tx of txs) {
        if (!tx.status?.confirmed) continue;
        if (tx.status.block_time < desdeSeg) { viejas = true; continue; }
        vistas.set(tx.txid, tx);
      }
      if (viejas || txs.length < 25) break;
      ultima = txs.at(-1).txid;
    }
  }
  return [...vistas.values()]
    .sort((a, b) => a.status.block_time - b.status.block_time)
    .map((tx) => aMovimiento(tx, propias))
    .filter((m) => m.btc !== '0' || m.accion === 'Entre tus direcciones');
}

/**
 * Lo leído se suma a lo que ya hay: sin duplicar (por tx) y completando un
 * movimiento cargado a mano (sin tx, mismo día y misma cantidad), que se
 * queda con su nota y gana la tx y la hora.
 */
function juntar(filas, nuevos) {
  const out = filas.map((f) => ({ ...f }));
  const txs = new Set(out.map((f) => f.tx).filter(Boolean));
  let sumadas = 0;
  let completadas = 0;
  for (const m of nuevos) {
    if (txs.has(m.tx)) continue;
    const amano = out.find((f) => !f.tx && f.fecha === m.fecha && Math.abs(Number(f.btc) - Number(m.btc)) < 5e-9);
    if (amano) { amano.tx = m.tx; amano.hora = m.hora; completadas++; } else { out.push({ ...m }); sumadas++; }
    txs.add(m.tx);
  }
  const clave = (f) => `${f.fecha} ${f.hora ?? ''}`;
  out.sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0));
  return { filas: out, sumadas, completadas };
}

// Uno a la vez: el arranque y el botón de actualizar pueden pedirlo juntos.
// (de las MISMAS direcciones: si cambiaron en el medio, las nuevas esperan)
let enCurso = null;
let deQuien = null;
function sincronizar(store, { desde, poner }) {
  const dirs = direcciones(store);
  if (!dirs.length) return Promise.resolve(null);
  if (enCurso && deQuien === dirs.join()) return enCurso;
  const antes = enCurso?.catch(() => {});
  deQuien = dirs.join();
  const p = (async () => {
    await antes;
    return poner(await leer({ direcciones: dirs, desde }));
  })().finally(() => { if (enCurso === p) enCurso = null; });
  enCurso = p;
  return p;
}

module.exports = { validar, guardar, borrar, direcciones, estado, saldos, leer, juntar, sincronizar, neto, aMovimiento, aTexto };
