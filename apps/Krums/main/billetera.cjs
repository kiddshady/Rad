'use strict';

// La billetera de Fran en Base: cuánto ETH y cuánto DIEM suelto tiene, leído
// de un nodo público (mainnet.base.org) con la dirección PÚBLICA.
//
// La dirección no es secreta (es como un CBU), pero es de Fran: vive en el
// documento `_billetera` del store de la app, no en la carpeta de notas ni en
// los informes. El DIEM en staking no se lee de acá: lo dice Venice
// (diemEpochAllocation), que es lo que cuenta para el crédito.
//
// Se rechaza con una frase clara lo que tiene forma de clave privada
// (0x + 64 hex): eso no se pega en ningún lado.

const onchain = require('./onchain.cjs');

const DOC = '_billetera';
// Hasta qué bloque ya se miraron los movimientos, y de qué dirección.
const CURSOR = '_onchain';
// Para los movimientos: mainnet.base.org limita eth_getLogs, publicnode no.
const RPC_MOVS = () => process.env.KRUMS_RPC_URL || 'https://base-rpc.publicnode.com';
const RPC = () => process.env.KRUMS_RPC_URL || 'https://mainnet.base.org';
const DIEM_TOKEN = '0xf4d97f2da56e8c3098f3a8d538db630a2606a024';
const DIRECCION = /^0x[0-9a-fA-F]{40}$/;
const CLAVE_PRIVADA = /^(0x)?[0-9a-fA-F]{64}$/;

function validar(texto) {
  const t = String(texto ?? '').trim();
  if (CLAVE_PRIVADA.test(t)) throw new Error('Eso tiene forma de CLAVE PRIVADA (64 caracteres). No la pegues en ningún lado: acá va la dirección pública, de 42 caracteres.');
  if (t.split(/\s+/).length >= 12) throw new Error('Eso parece una frase semilla. No la pegues en ningún lado: acá va la dirección pública (0x…).');
  if (!DIRECCION.test(t)) throw new Error('La dirección pública empieza con 0x y tiene 42 caracteres.');
  return t;
}

const direccion = (store) => store.read(DOC)?.direccion ?? null;
const guardar = (store, texto) => store.write(DOC, { direccion: validar(texto) });
const borrar = (store) => store.remove(DOC);

let id = 0;
async function rpc(metodo, params) {
  const r = await fetch(RPC(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: metodo, params }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`el nodo de Base respondió ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(`el nodo de Base: ${j.error.message}`);
  return j.result;
}

const deWei = (hex) => Number(BigInt(hex)) / 1e18;

async function saldos(store) {
  const dir = direccion(store);
  if (!dir) return null;
  const eth = deWei(await rpc('eth_getBalance', [dir, 'latest']));
  const datos = `0x70a08231${dir.slice(2).toLowerCase().padStart(64, '0')}`;
  const diem = deWei(await rpc('eth_call', [{ to: DIEM_TOKEN, data: datos }, 'latest']));
  return { eth, diem };
}

// Los movimientos nuevos de la red, sumados a movimientos_onchain.csv. Uno a
// la vez: el arranque y el botón de actualizar pueden pedirlo juntos.
// (de la MISMA dirección: si cambió en el medio, la nueva espera su turno en
// vez de recibir lo de la anterior)
let enCurso = null;
let deQuien = null;
function sincronizar(store, { desde, poner }) {
  const dir = direccion(store);
  if (!dir) return Promise.resolve(null);
  if (enCurso && deQuien === dir) return enCurso;
  const antes = enCurso?.catch(() => {});
  deQuien = dir;
  const p = (async () => {
    await antes;
    const c = store.read(CURSOR);
    const mismo = c?.direccion?.toLowerCase() === dir.toLowerCase();
    const r = await onchain.leer({ rpc: onchain.crearRpc(RPC_MOVS()), direccion: dir, desde: mismo ? c.bloque : null, fechaInicio: desde });
    const hecho = await poner(r.movimientos);
    // El cursor avanza solo con los movimientos ya escritos.
    store.write(CURSOR, { direccion: dir, bloque: r.hasta });
    return { ...hecho, bloque: r.hasta };
  })().finally(() => { if (enCurso === p) enCurso = null; });
  enCurso = p;
  return p;
}

/** Lo que el renderer puede ver: si hay una y cómo empieza y termina. */
function estado(store) {
  const d = direccion(store);
  return d ? { configurada: true, pista: `${d.slice(0, 6)}…${d.slice(-4)}` } : { configurada: false };
}

module.exports = { validar, guardar, borrar, saldos, estado, sincronizar, direccion };
