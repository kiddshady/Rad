// Idiolect · los íconos, dibujados a mano en una grilla de 16 (cero glifos).

const svg = (d) => `<svg viewBox="0 0 16 16" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONOS = {
  libro: svg('<path d="M3 3.2h3.4c.9 0 1.6.7 1.6 1.6v8.1c0-.7-.6-1.3-1.3-1.3H3z"/><path d="M13 3.2H9.6C8.7 3.2 8 3.9 8 4.8v8.1c0-.7.6-1.3 1.3-1.3H13z"/>'),
  revisar: svg('<circle cx="8" cy="8" r="5.6" stroke-dasharray="2.2 2"/><circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none"/>'),
  ajustes: svg('<path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6"/><circle cx="10" cy="4.5" r="1.5"/><circle cx="6" cy="11.5" r="1.5"/>'),
  mas: svg('<path d="M8 3.5v9M3.5 8h9"/>'),
  buscar: svg('<circle cx="7.2" cy="7.2" r="4.2"/><path d="M10.4 10.4l3 3"/>'),
  acciones: svg('<circle cx="3.8" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.2" cy="8" r=".9" fill="currentColor"/>'),
  borrar: svg('<path d="M3.5 4.6h9M6.4 4.6V3.2h3.2v1.4M4.7 4.6l.6 8.2h5.4l.6-8.2"/>'),
  check: svg('<path d="M3.6 8.4l2.9 2.9 5.9-6.6"/>'),
  archivo: svg('<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3M6 9h4M6 11h3"/>'),
  copiar: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.6"/><path d="M3 10.5V4.2C3 3.5 3.5 3 4.2 3h6.3"/>'),
  editar: svg('<path d="M10.6 3.2l2.2 2.2-7 7H3.6v-2.2z"/><path d="M9.2 4.6l2.2 2.2"/>'),
  duplicar: svg('<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><path d="M6 13h5.4c.9 0 1.6-.7 1.6-1.6V6"/>'),
  actualizar: svg('<path d="M12.6 6.2A4.8 4.8 0 0 0 3.6 6M3.4 9.8a4.8 4.8 0 0 0 9 .2"/><path d="M12.8 3.4v2.9H9.9M3.2 12.6V9.7h2.9"/>'),
  carpeta: svg('<path d="M2.5 4.5c0-.6.4-1 1-1h3l1.5 1.5h4.5c.6 0 1 .4 1 1v6c0 .6-.4 1-1 1h-9c-.6 0-1-.4-1-1z"/>'),
};
