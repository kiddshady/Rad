// Los íconos que comparten las apps: UNO por idea, para todo el monorepo.
//
// Antes cada app tenía su copia (la lupa, el tacho, el lápiz, el «más»…) y
// eran casi iguales pero no del todo: un trazo de 1,4 acá, una grilla de 20
// allá, la caja del tacho medio punto más angosta. Fran pidió que cada uno
// sea UNO solo en todos lados (3/12/2026). Lo que es de una sola app sigue en
// esa app; lo que usan dos o más, o el núcleo, vive acá.
//
// Grilla de 16, trazo de 1,5, puntas y esquinas redondas (el sistema de
// BlackCode, que era el que más se usaba). Sin color: `.rad-icon svg` les pone
// `fill: none` y `stroke: currentColor`.
//
//   import { ICONOS, icono } from '/@core/iconos.js';
//   boton.append(icono('tacho'));                      // <span class="rad-icon">…</span>
//   openMenu({ items: [{ label: 'Borrar', icon: ICONOS.tacho, … }] });

const svg = (cuerpo) => `<svg viewBox="0 0 16 16" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

export const ICONOS = Object.freeze({
  // Ajustes: el engranaje con lóbulos (Feather `settings`, MIT, © Cole Bemis),
  // el de NeonCode. Es de una grilla de 24: va con margen (viewBox de 28) para
  // ocupar lo que los demás, y con el trazo compensado (1,5 × 28/16) para que
  // pese lo mismo. Es el ÚNICO ícono de ajustes: los sliders de abajo quedan
  // sin uso (Fran, 3/12/2026).
  ajustes: '<svg viewBox="-2 -2 28 28" stroke-width="2.625" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  // Los sliders, que fueron el ícono de ajustes de BlackCode, Idiolect y la
  // vitrina. Quedan uno solo y sin uso, por si hacen falta para otra cosa.
  sliders: svg('<path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6"/><circle cx="10" cy="5" r="1.5"/><circle cx="6" cy="11" r="1.5"/>'),

  // El tilde va con pathLength="1": la casilla de Rad lo dibuja de 0 a entero.
  tilde: svg('<path pathLength="1" d="M3.5 8.5 6.5 11.5 12.5 4.5"/>'),
  cerrar: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  chevron: svg('<path d="M4.5 6.5 8 10l3.5-3.5"/>'),
  mas: svg('<path d="M8 3v10M3 8h10"/>'),
  puntos: svg('<circle cx="3.5" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1.1" fill="currentColor" stroke="none"/>'),
  lupa: svg('<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4 13.5 13.5"/>'),
  lapiz: svg('<path d="M10.5 2.5l3 3-8 8h-3v-3z"/>'),
  tacho: svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 9h6l.5-9"/>'),
  copiar: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>'),
  // Duplicar es copiar con un «más» en la hoja de adelante: en el menú de
  // Idiolect van uno al lado del otro y tienen que distinguirse.
  duplicar: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5M9.5 7.75v3.5M7.75 9.5h3.5"/>'),
  carpeta: svg('<path d="M2.5 5A1.5 1.5 0 0 1 4 3.5h2.4L8 5h4a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 13H4a1.5 1.5 0 0 1-1.5-1.5z"/>'),
  // Recargar: la cola termina bien antes de la punta. Con medio punto de aire
  // se tocaban a 16 px y parecía un círculo con dos rayitas (Fran, 7/12/2026).
  recargar: svg('<path d="M13 9.6A5.25 5.25 0 1 1 11.5 4.1L13.25 5.75M13.25 2.75v3h-3"/>'),
  // Exportar: la flecha que sale de la bandeja (la de BlackCode; la vitrina la
  // tenía casi igual como «Compartir»).
  exportar: svg('<path d="M8 10v-7.5M4.5 6 8 2.5 11.5 6M2.5 10.5v3h11v-3"/>'),
  enviar: svg('<path d="M8 13V3.5M4 7.5l4-4 4 4"/>'),
  pin: svg('<path d="M6 2.5h4l-.6 4 2.1 2.1V10h-7V8.6l2.1-2.1zM8 10v3.5"/>'),
});

/** Un ícono en su caja: icono('tacho') -> <span class="rad-icon">…</span>. */
export function icono(nombre, extra = '') {
  if (!(nombre in ICONOS)) throw new Error(`no hay un ícono «${nombre}» en /@core/iconos.js`);
  const caja = document.createElement('span');
  caja.className = `rad-icon ${extra}`.trim();
  caja.innerHTML = ICONOS[nombre];
  return caja;
}
