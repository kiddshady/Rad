// Krums · el estado de la app: los CSV, los precios y lo leído en vivo
// (Venice y la billetera). Las vistas se cuelgan de 'cambio' y leen de acá.

import { resumir } from './calculo.js';

const rad = window.rad;
const oyentes = new Map();
const s = {
  info: null,
  tablas: { registro: [], movimientos: [], consumo: [], referencias: [], binance: [] },
  precios: null,          // { serie, actualizado, fuente, error? }
  venice: { estado: 'falta', pista: null },
  saldoVenice: null,      // { usd, diemHoy, diemPorDia }
  billetera: { configurada: false },
  saldosBilletera: null,  // { eth, diem }
  binance: { estado: 'falta' }, // { estado, pista, falta?, permisos? }
  errores: {},            // por fuente: precios, venice, billetera, movimientos
  cargando: new Set(),
};

export const on = (ev, fn) => { if (!oyentes.has(ev)) oyentes.set(ev, new Set()); oyentes.get(ev).add(fn); return () => oyentes.get(ev).delete(fn); };
const emitir = (ev, x) => { for (const fn of oyentes.get(ev) ?? []) fn(x); };
const cambio = () => emitir('cambio', s);

export const info = () => s.info;
export const tablas = () => s.tablas;
export const precios = () => s.precios;
export const serie = () => s.precios?.serie ?? [];
export const venice = () => s.venice;
export const billetera = () => s.billetera;
export const binance = () => s.binance;
export const errores = () => s.errores;
export const cargando = (que) => s.cargando.has(que);
export const saldoVenice = () => s.saldoVenice;
export const saldosBilletera = () => s.saldosBilletera;

/** El resumen, con lo vivo que haya. */
export function resumen() {
  const vivo = {};
  if (s.saldoVenice) { vivo.stakingPorDia = s.saldoVenice.diemPorDia; vivo.saldoUsd = s.saldoVenice.usd; }
  if (s.saldosBilletera) { vivo.eth = s.saldosBilletera.eth; vivo.diem = s.saldosBilletera.diem; }
  return resumir(s.tablas, serie(), vivo);
}

async function con(que, fn) {
  s.cargando.add(que);
  cambio();
  try {
    await fn();
    delete s.errores[que];
  } catch (err) {
    s.errores[que] = String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  } finally {
    s.cargando.delete(que);
    cambio();
  }
}

export const recargarDatos = () => con('datos', async () => { s.tablas = await rad.invoke('datos:todo'); });

export const recargarPrecios = (forzar = false) => con('precios', async () => { s.precios = await rad.invoke('precios:obtener', { forzar }); });

export async function recargarVenice() {
  s.venice = await rad.invoke('venice:estado');
  if (s.venice.estado !== 'lista') { s.saldoVenice = null; delete s.errores.venice; cambio(); return; }
  await con('venice', async () => {
    s.saldoVenice = await rad.invoke('venice:saldo');
    await rad.invoke('venice:sincronizar');
    s.tablas = await rad.invoke('datos:todo');
  });
}

export async function recargarBilletera() {
  s.billetera = await rad.invoke('billetera:estado');
  if (!s.billetera.configurada) { s.saldosBilletera = null; delete s.errores.billetera; delete s.errores.movimientos; cambio(); return; }
  // Los saldos y los movimientos por separado: si el nodo falla en uno, el otro llega igual.
  await Promise.all([
    con('billetera', async () => { s.saldosBilletera = await rad.invoke('billetera:saldos'); }),
    con('movimientos', async () => {
      const r = await rad.invoke('billetera:sincronizar');
      if (r?.sumadas || r?.completadas) s.tablas = await rad.invoke('datos:todo');
    }),
  ]);
}

// Binance: los depósitos de pesos, las compras y los retiros. Sin las dos
// llaves en las variables de usuario no se llama a nadie.
export async function recargarBinance() {
  await con('binance', async () => {
    const r = await rad.invoke('binance:sincronizar');
    s.binance = r;
    if (r.depositos || r.completados || r.operaciones) s.tablas = await rad.invoke('datos:todo');
  });
}

/** Todo de nuevo. `forzar` baja los precios aunque la caché tenga menos de una hora. */
export async function recargarTodo(forzar = false) {
  await Promise.all([recargarDatos(), recargarPrecios(forzar), recargarVenice(), recargarBilletera(), recargarBinance()]);
}

export async function abrir() {
  s.info = await rad.invoke('app:info');
  s.venice = await rad.invoke('venice:estado');
  s.billetera = await rad.invoke('billetera:estado');
  await recargarDatos();
  // Lo de la red no frena el arranque: llega cuando llega.
  recargarPrecios();
  recargarVenice();
  recargarBilletera();
  recargarBinance();
  // Lo que escriben otros (la tarea del domingo, Claude, Fran a mano).
  rad.on('datos:cambio', () => { recargarDatos(); emitir('informes'); });
}

export async function agregar(tabla, fila) {
  await rad.invoke('datos:agregar', tabla, fila);
  await recargarDatos();
}

export async function borrar(tabla, indice) {
  await rad.invoke('datos:borrar', tabla, indice, s.tablas[tabla][indice]);
  await recargarDatos();
}

export async function guardarVenice(key) { s.venice = await rad.invoke('venice:guardar', key); await recargarVenice(); }
export async function borrarVenice() { s.venice = await rad.invoke('venice:borrar'); s.saldoVenice = null; cambio(); }
// Con la dirección nueva, Binance sabe qué retiros fueron a la billetera.
export async function guardarBilletera(dir) { s.billetera = await rad.invoke('billetera:guardar', dir); await Promise.all([recargarBilletera(), recargarBinance()]); }
export async function borrarBilletera() { s.billetera = await rad.invoke('billetera:borrar'); s.saldosBilletera = null; cambio(); }
