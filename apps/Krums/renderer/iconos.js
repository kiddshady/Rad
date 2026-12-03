// Krums · los íconos: SVG propios (cero glifos). Los que comparte con las
// otras apps (ajustes, recargar, carpeta, más…) son los de /@core/iconos.js:
// uno solo para todo Rad. Acá quedan los que son de Krums nomás.
//
// Estos están en una grilla de 20; el trazo va en 1,875 para que a la misma
// medida pesen lo que los del núcleo (1,5 sobre 16).

import { ICONOS as COMUNES } from '/@core/iconos.js';

const s = (cuerpo) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.875" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

export const ICONOS = {
  ...COMUNES,
  resumen: s('<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>'),
  relaciones: s('<path d="M3 16.5h14"/><path d="M4 13l3.5-4 3 2.5L16 5"/><circle cx="16" cy="5" r="1"/>'),
  registro: s('<path d="M7 5h10M7 10h10M7 15h10"/><circle cx="3.75" cy="5" r=".9"/><circle cx="3.75" cy="10" r=".9"/><circle cx="3.75" cy="15" r=".9"/>'),
  informes: s('<path d="M5 2.5h7l3.5 3.5v11.5h-10.5z"/><path d="M12 2.5V6h3.5"/><path d="M7.5 10h5M7.5 13h5"/>'),
};

export function icono(nombre) {
  const span = document.createElement('span');
  span.className = 'rad-icon';
  span.innerHTML = ICONOS[nombre];
  return span;
}
