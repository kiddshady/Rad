'use strict';

// El manifiesto de la piel (ver el de classic para cada campo).
//
// extends: graphite hereda de classic. Sale de la plantilla Graphite
// (S:\tools\Graphite), que a su vez nació de classic con la onda de
// Antigravity: acá solo va lo que cambia.

module.exports = {
  id: 'graphite',
  name: 'Graphite',
  description: 'Classic con la estética de Antigravity: obsidiana, hojas flotantes y el azul de Antigravity.',
  // (en inglés, para una app en inglés: el panel de apariencia elige según rad.start({ lang }))
  descriptionEn: 'Classic with the Antigravity look: obsidian, floating sheets and the Antigravity blue.',
  base: '#070708',
  preview: ['#070708', '#0d0e11', '#1c1e24', '#a8aeb8', '#2f71e3'],
  root: __dirname,
  extends: require('@rad/skin-classic'),
};
