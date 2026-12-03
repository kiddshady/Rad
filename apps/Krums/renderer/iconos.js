// Krums · los íconos: SVG propios, trazo de 1,5 sobre 20 (cero glifos).

const s = (cuerpo) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

export const ICONOS = {
  resumen: s('<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>'),
  relaciones: s('<path d="M3 16.5h14"/><path d="M4 13l3.5-4 3 2.5L16 5"/><circle cx="16" cy="5" r="1"/>'),
  registro: s('<path d="M7 5h10M7 10h10M7 15h10"/><circle cx="3.75" cy="5" r=".9"/><circle cx="3.75" cy="10" r=".9"/><circle cx="3.75" cy="15" r=".9"/>'),
  informes: s('<path d="M5 2.5h7l3.5 3.5v11.5h-10.5z"/><path d="M12 2.5V6h3.5"/><path d="M7.5 10h5M7.5 13h5"/>'),
  // El engranaje con lóbulos (Feather `settings`, MIT), el mismo de NeonCode:
  // el de antes era un círculo con rayos y se leía como un sol. Va en su grilla
  // de 24 con un margen (viewBox de 27,5): así ocupa lo mismo que los demás
  // (15 de 20) y su trazo 2 queda en el 1,5 sobre 20 de los otros.
  ajustes: `<svg viewBox="-1.75 -1.75 27.5 27.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  actualizar: s('<path d="M16 10a6 6 0 1 1-1.8-4.3"/><path d="M16.5 3.5v3.5H13"/>'),
  carpeta: s('<path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l1.5 2h7a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"/>'),
  mas: s('<path d="M10 4.5v11M4.5 10h11"/>'),
};

export function icono(nombre) {
  const span = document.createElement('span');
  span.className = 'rad-icon';
  span.innerHTML = ICONOS[nombre];
  return span;
}
