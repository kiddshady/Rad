// Krums · piezas que comparten las vistas: la tarjeta con su número, la
// franja de avisos y el botón de actualizar.

import { swapText } from '/@core/motion.js';
import { setBusy } from '/@core/busy.js';
import * as estado from './estado.js';
import { h } from './formato.js';
import { icono } from './iconos.js';

/** Una tarjeta: el rótulo, el número y una línea de detalle debajo. */
export function tarjeta(k) {
  const v = h('div', 'kr-tile-v rad-swap');
  const d = h('div', 'kr-tile-d rad-swap');
  const el = h('div', 'kr-tile', { 'data-k': k.id }, h('div', 'kr-tile-k', {}, k.t), v, d);
  return { el, poner: (valor, detalle) => { swapText(v, valor); swapText(d, detalle); } };
}

const NOMBRES = {
  precios: 'Precios', venice: 'Venice', billetera: 'Billetera de Base', movimientos: 'Movimientos de Base',
  binance: 'Binance', bitcoin: 'Billetera de Bitcoin', movimientosBtc: 'Movimientos de Bitcoin', datos: 'Datos',
};

/**
 * La franja de avisos (errores de red, precios viejos). `fuentes` dice cuáles
 * le importan a la vista; sin lista, todas. Los precios y los datos siempre.
 */
export function avisos(fuentes = null) {
  const el = h('div', 'kr-avisos rad-swap');
  const poner = () => {
    const p = estado.precios();
    const lista = Object.entries(estado.errores())
      .filter(([que]) => !fuentes || fuentes.includes(que) || que === 'precios' || que === 'datos')
      .map(([que, e]) => `${NOMBRES[que] ?? que}: ${e}`);
    if (p?.error) lista.push(`Precios: se muestran los últimos que se bajaron (${p.error})`);
    const bn = estado.binance();
    if (bn?.errorSaldos && (!fuentes || fuentes.includes('binance'))) lista.push(`Binance: no se pudo leer cuánto hay (${bn.errorSaldos})`);
    swapText(el, lista.join(' · '));
    el.toggleAttribute('data-vacio', !lista.length);
  };
  return { el, poner };
}

/** «Actualizar»: baja los precios de nuevo y vuelve a leer todo. */
export function botonActualizar() {
  const boton = h('button', 'rad-button', { type: 'button', 'data-accion': 'actualizar-todo', 'data-rad-tip': 'Baja los precios de nuevo y vuelve a leer Venice, Binance y las billeteras' }, icono('recargar'), h('span', '', {}, 'Actualizar'));
  boton.addEventListener('click', async () => {
    if (boton.getAttribute('aria-busy') === 'true') return;
    setBusy(boton, true);
    await estado.recargarTodo(true);
    setBusy(boton, false);
  });
  return boton;
}
