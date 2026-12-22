// Krums · Informes: los de la tarea de los domingos, para leer adentro de la
// app. A la izquierda la lista; a la derecha el informe elegido.

import { relay } from '/@core/motion.js';
import { reconcile } from '/@core/list.js';
import * as estado from './estado.js';
import { markdown } from './markdown.js';
import { h, fecha } from './formato.js';

export function montarInformes(el) {
  const lista = h('nav', 'kr-inf-lista rad-scroll', { 'aria-label': 'Informes' });
  const celda = h('div', 'kr-inf-cuerpo rad-relay');
  const lector = h('article', 'kr-inf-lector rad-scroll', {}, celda);
  lector.style.setProperty('--rad-a-scroll-inset', 'var(--rad-space-2)');
  lista.style.setProperty('--rad-a-scroll-inset', 'var(--rad-space-2)');
  el.append(lista, lector);
  let elegido = null;
  let mostrado = null; // lo que se está leyendo: si no cambió, no se toca
  let informes = [];

  async function elegir(archivo) {
    elegido = archivo;
    for (const b of lista.querySelectorAll('.kr-inf-item')) b.setAttribute('aria-current', String(b.dataset.archivo === archivo));
    const texto = await window.rad.invoke('informes:leer', archivo).catch(() => null);
    if (elegido !== archivo) return;
    // El aviso llega con cualquier cambio de la carpeta (los CSV también): el
    // informe parpadeaba y volvía arriba en plena lectura.
    const clave = `${archivo}\n${texto}`;
    if (clave === mostrado) return;
    mostrado = clave;
    relay(celda, texto == null ? h('p', 'kr-nota', {}, 'No se pudo leer el informe.') : markdown(texto), { scroller: lector });
  }

  async function cargar() {
    informes = await window.rad.invoke('informes:listar').catch(() => []);
    reconcile(lista, informes.length ? informes : [{ archivo: '' }], {
      key: (x) => x.archivo || 'vacio',
      create: (x) => {
        if (!x.archivo) return h('p', 'kr-nota kr-inf-vacio', {}, 'Todavía no hay informes. La tarea de los domingos deja uno por semana en la carpeta de datos.');
        const b = h('button', 'kr-inf-item', { type: 'button', 'data-archivo': x.archivo, 'aria-current': String(x.archivo === elegido) }, h('span', 'kr-inf-fecha', {}, fecha(x.fecha)), h('span', 'kr-inf-t', {}, 'Informe semanal'));
        b.addEventListener('click', () => elegir(x.archivo));
        return b;
      },
    });
    if (!informes.length) { elegido = null; mostrado = null; relay(celda, h('div', 'kr-inf-nada', {}, h('p', 'kr-nota', {}, 'Cuando haya un informe, se lee acá.')), { alone: false }); return; }
    if (!informes.some((x) => x.archivo === elegido)) elegir(informes[0].archivo);
    else if (elegido) elegir(elegido);
  }

  estado.on('informes', cargar);
  cargar();
  return { cargar };
}
