'use strict';

// El manifiesto de la piel (ver el de classic para cada campo).
//
// extends: graphite hereda de classic. Sale de la plantilla Graphite
// (S:\tools\Graphite), que a su vez nació de classic con la onda de
// Antigravity: acá solo va lo que cambia.

module.exports = {
  id: 'graphite',
  name: 'Graphite',
  // (sin nombrar a Antigravity: se le parece a su «Default Dark», pero no es ese
  // tema, y el acento es un azul a secas. Pedido de Fran, 16/12/2026)
  description: 'Classic más oscura: obsidiana, hojas flotantes con filete y el acento azul.',
  // (en inglés, para una app en inglés: el panel de apariencia elige según rad.start({ lang }))
  descriptionEn: 'A darker Classic: obsidian, floating sheets with a thin edge and a blue accent.',
  base: '#070708',
  preview: ['#070708', '#0d0e11', '#1c1e24', '#a8aeb8', '#2f71e3'],
  root: __dirname,
  extends: require('@rad/skin-classic'),
};
