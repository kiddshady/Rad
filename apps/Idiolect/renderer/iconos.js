// Idiolect · los íconos, dibujados a mano en una grilla de 16 (cero glifos).
// Los que comparte con las otras apps (ajustes, lupa, tacho, lápiz, copiar…)
// son los de /@core/iconos.js: uno solo para todo Rad. Acá quedan los de
// Idiolect nomás, con el mismo trazo de 1,5.

import { ICONOS as COMUNES } from '/@core/iconos.js';

const svg = (d) => `<svg viewBox="0 0 16 16" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONOS = {
  ...COMUNES,
  libro: svg('<path d="M3 3.2h3.4c.9 0 1.6.7 1.6 1.6v8.1c0-.7-.6-1.3-1.3-1.3H3z"/><path d="M13 3.2H9.6C8.7 3.2 8 3.9 8 4.8v8.1c0-.7.6-1.3 1.3-1.3H13z"/>'),
  revisar: svg('<circle cx="8" cy="8" r="5.6" stroke-dasharray="2.2 2"/><circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none"/>'),
  evitar: svg('<path d="M3 3.2h10v7.4H7.8L5.2 13v-2.4H3z"/><path d="M6.5 5.4l3 3M9.5 5.4l-3 3"/>'),
  archivo: svg('<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3M6 9h4M6 11h3"/>'),
};
