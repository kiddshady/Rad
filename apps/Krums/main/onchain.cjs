'use strict';

// Los movimientos de la billetera de Fran en Base, leídos de la red y pasados
// a movimientos_onchain.csv sin que los cargue a mano (pedido de Fran, 5/12/2026:
// «los registros no están siendo automáticos»).
//
// Sin un indexador: Blockscout pide un desafío de Cloudflare y Etherscan no da
// Base gratis. Todo sale de un nodo público con lo que tiene cualquier nodo:
//   - el DIEM, de los eventos Transfer del token (eth_getLogs, de a tramos:
//     publicnode no deja más de 50 000 bloques por pedido);
//   - el ETH no deja eventos (un envío de Binance es una transacción pelada),
//     así que se busca por bisección dónde cambia el par (saldo, nonce) de la
//     dirección. Cada cambio es un bloque, y en ese bloque está la transacción.
//     Un saldo que cambia y vuelve al mismo valor entre dos puntos sin que la
//     dirección mande nada se perdería: no pasa con una billetera como esta.
//
// Las cuentas van en bruto, como en el resto de la app: el gas no entra en
// el ETH de una fila. En una transacción que manda Fran el ETH es lo que se
// movió de verdad (cambio de saldo + gas), así un swap con vuelto da justo.
//
// Lo que ya cargó Fran a mano no se duplica: una fila sin `tx` del mismo día,
// la misma acción y los mismos montos (redondeados como los escribe él) se
// queda con su texto y gana el `tx` y la hora.
//
// Sin Electron adentro: el test lo corre con node pelado y un nodo de mentira.

const DIEM_TOKEN = '0xf4d97f2da56e8c3098f3a8d538db630a2606a024';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
// Los routers que se reconocen por nombre en la acción del swap.
const ROUTERS = {
  '0x111111125421ca6dc452d289314280a0f8842a65': '1inch',
};
const TZ = 'America/Argentina/Buenos_Aires';

const hx = (n) => `0x${n.toString(16)}`;
const num = (h) => parseInt(h, 16);
const wei = (h) => BigInt(h ?? '0x0');
const aEth = (w) => Number(w) / 1e18;
const sinCeros = (x) => (x === 0 ? '0' : x.toFixed(8).replace(/0+$/, '').replace(/\.$/, ''));

// Los últimos bloques se dejan para la próxima: atrás de la dirección pública
// hay varios nodos, y el que contesta puede ir unos bloques atrasado. Leer la
// punta daba «nada nuevo», el cursor avanzaba y ese movimiento no se veía más.
const MARGEN = 15; // unos 30 segundos

/** Un cliente JSON-RPC con reintento ante el límite del nodo. */
function crearRpc(url, { intentos = 4 } = {}) {
  let id = 0;
  return async function rpc(metodo, params) {
    for (let i = 0; ; i++) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: metodo, params }),
        signal: AbortSignal.timeout(20000),
      });
      if ((r.status === 429 || r.status >= 500) && i < intentos) { await new Promise((ok) => setTimeout(ok, 500 * 2 ** i)); continue; }
      if (!r.ok) throw new Error(`el nodo de Base respondió ${r.status}`);
      const j = await r.json();
      if (j.error) {
        if (/rate|limit|too many/i.test(j.error.message ?? '') && i < intentos) { await new Promise((ok) => setTimeout(ok, 500 * 2 ** i)); continue; }
        throw new Error(`el nodo de Base: ${j.error.message}`);
      }
      return j.result;
    }
  };
}

/** De a `n` a la vez, en orden. */
async function enTandas(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/** El primer bloque con hora >= `segundos`. Se estima con el ritmo de los
    últimos bloques y se busca alrededor: un bloque muy viejo es «de archivo» y
    el nodo público no lo da sin token. */
async function bloqueDesde(rpc, segundos, cabeza) {
  const hora = async (b) => num((await rpc('eth_getBlockByNumber', [hx(b), false])).timestamp);
  const ahora = await hora(cabeza);
  if (ahora < segundos) return cabeza + 1;
  const muestra = Math.min(cabeza, 100000);
  const ritmo = (ahora - await hora(cabeza - muestra)) / muestra || 2; // segundos por bloque
  const estimado = Math.round(cabeza - (ahora - segundos) / ritmo);
  // Un par de bloques que encierre la hora buscada, ensanchando si hace falta.
  let paso = 2000;
  let lo = Math.max(0, estimado - paso);
  let hi = Math.min(cabeza, estimado + paso);
  while (lo > 0 && await hora(lo) >= segundos) { paso *= 4; lo = Math.max(0, estimado - paso); }
  while (hi < cabeza && await hora(hi) < segundos) { paso *= 4; hi = Math.min(cabeza, estimado + paso); }
  while (lo < hi) {
    const m = Math.floor((lo + hi) / 2);
    if (await hora(m) < segundos) lo = m + 1; else hi = m;
  }
  return lo;
}

/** Los bloques de (desde, hasta] donde cambió el saldo o el nonce, con el saldo de antes y de después. */
async function cambiosDeEth(rpc, dir, desde, hasta) {
  const cache = new Map();
  const estado = (b) => {
    if (!cache.has(b)) {
      cache.set(b, Promise.all([rpc('eth_getBalance', [dir, hx(b)]), rpc('eth_getTransactionCount', [dir, hx(b)])])
        .then(([s, n]) => ({ saldo: wei(s), nonce: num(n) })));
    }
    return cache.get(b);
  };
  const igual = (a, b) => a.saldo === b.saldo && a.nonce === b.nonce;
  const cambios = [];
  const buscar = async (a, sa, b, sb) => {
    if (igual(sa, sb)) return;
    if (b - a === 1) { cambios.push({ bloque: b, antes: sa, despues: sb }); return; }
    const m = Math.floor((a + b) / 2);
    const sm = await estado(m);
    await Promise.all([buscar(a, sa, m, sm), buscar(m, sm, b, sb)]);
  };
  await buscar(desde, await estado(desde), hasta, await estado(hasta));
  return cambios.sort((x, y) => x.bloque - y.bloque);
}

/** Los Transfer del DIEM que entran o salen de `dir` en (desde, hasta]. */
async function transferenciasDiem(rpc, dir, desde, hasta, tramo = 50000) {
  const pad = `0x${dir.slice(2).toLowerCase().padStart(64, '0')}`;
  const tramos = [];
  for (let f = desde + 1; f <= hasta; f += tramo) tramos.push([f, Math.min(hasta, f + tramo - 1)]);
  const pedidos = tramos.flatMap(([f, t]) => [[TRANSFER, pad], [TRANSFER, null, pad]].map((topics) => ({ f, t, topics })));
  const listas = await enTandas(pedidos, 4, ({ f, t, topics }) => rpc('eth_getLogs', [{ address: DIEM_TOKEN, fromBlock: hx(f), toBlock: hx(t), topics }]));
  const vistos = new Set();
  const out = [];
  for (const l of listas.flat()) {
    const k = `${l.transactionHash}:${l.logIndex}`;
    if (vistos.has(k)) continue; // un envío a uno mismo sale en las dos listas
    vistos.add(k);
    out.push({
      hash: l.transactionHash.toLowerCase(),
      bloque: num(l.blockNumber),
      de: `0x${l.topics[1].slice(26)}`.toLowerCase(),
      a: `0x${l.topics[2].slice(26)}`.toLowerCase(),
      monto: wei(l.data),
    });
  }
  return out;
}

const fechaHora = (segundos) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(segundos * 1000)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
};

/** Qué fue, mirado desde la billetera. */
function accionDe({ eth, diem, diemDe, diemA, router }) {
  const conRouter = (t) => (router ? `${t} (${router})` : t);
  if (diem < 0 && diemA === DIEM_TOKEN && eth === 0) return 'Staking en Venice';
  if (diem > 0 && diemDe === DIEM_TOKEN && eth === 0) return 'Staking: retirado de Venice';
  if (eth < 0 && diem > 0) return conRouter('Swap ETH a DIEM');
  if (diem < 0 && eth > 0) return conRouter('Swap DIEM a ETH');
  if (eth > 0 || diem > 0) return eth >= 0 && diem >= 0 ? 'Recibido' : 'Otro';
  if (eth < 0 || diem < 0) return 'Enviado';
  return null; // sin montos (un approve): no es un movimiento
}

/**
 * Lee lo nuevo de la red. `desde` es el último bloque ya mirado (o null: se
 * arranca en la medianoche de `fechaInicio` en Argentina). Devuelve los
 * movimientos nuevos y hasta qué bloque se miró.
 */
async function leer({ rpc, direccion, desde = null, fechaInicio, margen = MARGEN }) {
  const dir = direccion.toLowerCase();
  const cabeza = Math.max(0, num(await rpc('eth_blockNumber', [])) - margen);
  if (desde == null) {
    // Medianoche de Argentina (UTC-3, sin horario de verano).
    const inicio = Date.parse(`${fechaInicio}T03:00:00.000Z`) / 1000;
    desde = (await bloqueDesde(rpc, inicio, cabeza)) - 1;
  }
  if (desde >= cabeza) return { hasta: desde, movimientos: [] };

  const [eths, diems] = await Promise.all([cambiosDeEth(rpc, dir, desde, cabeza), transferenciasDiem(rpc, dir, desde, cabeza)]);

  // Cada transacción, con lo que movió de cada cosa.
  const txs = new Map();
  const tx = (hash, bloque) => {
    if (!txs.has(hash)) txs.set(hash, { hash, bloque, eth: 0, diem: 0n, diemDe: null, diemA: null, mandada: false, router: null });
    return txs.get(hash);
  };
  for (const d of diems) {
    const t = tx(d.hash, d.bloque);
    if (d.a === dir && d.de !== dir) { t.diem += d.monto; t.diemDe = d.de; }
    if (d.de === dir && d.a !== dir) { t.diem -= d.monto; t.diemA = d.a; }
  }

  const bloques = new Map(); // bloque → { hora, txs de la dirección }
  const leerBloque = async (b) => {
    if (!bloques.has(b)) {
      bloques.set(b, rpc('eth_getBlockByNumber', [hx(b), true]).then((blk) => ({
        segundos: num(blk.timestamp),
        propias: blk.transactions.filter((t) => t.from?.toLowerCase() === dir || t.to?.toLowerCase() === dir),
      })));
    }
    return bloques.get(b);
  };

  await enTandas(eths, 3, async (c) => {
    const { propias } = await leerBloque(c.bloque);
    const delta = c.despues.saldo - c.antes.saldo;
    if (!propias.length) {
      // El ETH llegó por adentro de otra transacción (sin una propia en el bloque).
      const t = tx(`bloque:${c.bloque}`, c.bloque);
      t.eth = aEth(delta);
      return;
    }
    const sola = propias.length === 1;
    for (const p of propias) {
      const t = tx(p.hash.toLowerCase(), c.bloque);
      const mandada = p.from.toLowerCase() === dir;
      t.mandada = mandada;
      t.router = ROUTERS[p.to?.toLowerCase()] ?? null;
      if (mandada) {
        if (sola) {
          // Lo que se movió de verdad: el cambio de saldo sin el gas.
          const r = await rpc('eth_getTransactionReceipt', [p.hash]);
          const gas = wei(r.gasUsed) * wei(r.effectiveGasPrice) + wei(r.l1Fee);
          t.eth = aEth(delta + gas);
        } else {
          t.eth = -aEth(wei(p.value));
        }
      } else {
        t.eth = sola ? aEth(delta) : aEth(wei(p.value));
      }
    }
  });

  const movimientos = [];
  for (const t of [...txs.values()].sort((a, b) => a.bloque - b.bloque)) {
    const diem = aEth(t.diem);
    // El ETH con 8 decimales: lo de abajo es polvo del redondeo del gas.
    const eth = Math.abs(t.eth) < 1e-9 ? 0 : t.eth;
    const accion = accionDe({ eth, diem, mandada: t.mandada, diemDe: t.diemDe, diemA: t.diemA, router: t.router });
    if (!accion) continue;
    const { segundos } = await leerBloque(t.bloque);
    movimientos.push({ ...fechaHora(segundos), accion, eth: sinCeros(eth), diem: sinCeros(diem), tx: t.hash, bloque: t.bloque });
  }
  return { hasta: cabeza, movimientos };
}

// ---- Juntar con lo que ya hay ----

// (el formulario decía «Envío» y la red dice «Enviado»: es lo mismo)
const familia = (accion) => String(accion ?? '').split(/[\s:(]/)[0].toLowerCase().replace(/^env[ií]o$/, 'enviado');
const parecido = (a, b) => {
  const x = Number(a) || 0;
  const y = Number(b) || 0;
  return Math.abs(x - y) <= Math.max(0.00006, 0.02 * Math.abs(y));
};

/**
 * Suma `nuevos` a las filas de movimientos. Lo que ya está (por `tx`) no
 * entra; lo que Fran cargó a mano (sin `tx`) se reconoce y gana el `tx` y la
 * hora. Devuelve las filas ordenadas y cuántas se sumaron y completaron.
 */
function juntar(filas, nuevos) {
  const out = filas.map((f) => ({ ...f }));
  const conTx = new Set(out.map((f) => f.tx).filter(Boolean));
  let sumadas = 0;
  let completadas = 0;
  for (const m of nuevos) {
    if (conTx.has(m.tx)) continue;
    const amano = out.find((f) => !f.tx && f.fecha === m.fecha && familia(f.accion) === familia(m.accion) && parecido(f.eth, m.eth) && parecido(f.diem, m.diem));
    if (amano) {
      amano.tx = m.tx;
      if (!amano.hora) amano.hora = m.hora;
      completadas++;
    } else {
      const delDia = out.filter((f) => f.fecha === m.fecha).map((f) => Number(f.orden) || 0);
      out.push({ fecha: m.fecha, orden: String((delDia.length ? Math.max(...delDia) : 0) + 1), accion: m.accion, eth: m.eth, diem: m.diem, nota: '', hora: m.hora, tx: m.tx });
      sumadas++;
    }
    conTx.add(m.tx);
  }
  out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (Number(a.orden) || 0) - (Number(b.orden) || 0)));
  return { filas: out, sumadas, completadas };
}

module.exports = { crearRpc, leer, juntar, accionDe, cambiosDeEth, transferenciasDiem, bloqueDesde, DIEM_TOKEN, ROUTERS };
