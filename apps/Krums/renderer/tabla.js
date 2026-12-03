// Krums · una tabla que se pone al día sin rehacerse: las filas van por clave
// (reconcile del núcleo) y una celda que cambia de valor se releva (swapText).
//
//   const t = crearTabla({
//     columnas: [{ t: 'Fecha', f: (x) => fecha(x.fecha) }, { t: 'Pesos', num: true, f: (x) => ars(x.monto) }],
//     clave: (x) => x.id,
//     vacio: 'Todavía no hay nada.',
//     menu: (x, i) => [...items],   // opcional: clic derecho sobre la fila
//   });
//   t.poner(filas);

import { reconcile } from '/@core/list.js';
import { swapText } from '/@core/motion.js';
import { contextMenu } from '/@core/menu.js';
import { h } from './formato.js';

const VACIO = '__vacio__';

export function crearTabla({ columnas, clave, vacio = 'Sin datos.', menu = null, className = '' }) {
  const plantilla = columnas.map((c) => c.ancho ?? 'minmax(0, 1fr)').join(' ');
  const cabeza = h('div', 'kr-fila kr-fila-cabeza', { role: 'row' },
    columnas.map((c) => h('span', `kr-celda${c.num ? ' kr-num' : ''}`, { role: 'columnheader' }, c.t)));
  const cuerpo = h('div', 'kr-filas', { role: 'rowgroup' });
  const el = h('div', `kr-tabla ${className}`, { role: 'table' }, cabeza, cuerpo);
  el.style.setProperty('--kr-columnas', plantilla);
  let actuales = [];

  const crearFila = (item) => {
    if (item === VACIO) return h('div', 'kr-fila kr-fila-vacia', { role: 'row' }, h('span', 'kr-celda', {}, vacio));
    const fila = h('div', `kr-fila${item._clase ? ` ${item._clase}` : ''}`, { role: 'row' },
      columnas.map((c) => h('span', `kr-celda rad-swap${c.num ? ' kr-num' : ''}`, { role: 'cell' })));
    ponerFila(fila, item);
    return fila;
  };
  const ponerFila = (fila, item) => {
    if (item === VACIO) return;
    fila._item = item;
    const celdas = fila.querySelectorAll(':scope > .kr-celda');
    columnas.forEach((c, j) => swapText(celdas[j], String(c.f(item) ?? '')));
  };

  if (menu) {
    contextMenu(cuerpo, (ev) => {
      const fila = ev.target.closest('.kr-fila');
      if (!fila?._item) return [];
      return menu(fila._item, actuales.indexOf(fila._item));
    });
  }

  return {
    el,
    poner(filas) {
      actuales = filas;
      const items = filas.length ? filas : [VACIO];
      reconcile(cuerpo, items, {
        key: (x) => (x === VACIO ? VACIO : String(clave(x))),
        create: crearFila,
        update: ponerFila,
      });
    },
  };
}
