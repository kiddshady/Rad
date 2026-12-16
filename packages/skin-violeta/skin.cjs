'use strict';

// El manifiesto de la piel (ver el de classic para cada campo).
//
// Violeta es mono con la luz violeta (amatista). Hereda de GLASS, no de mono:
// el núcleo admite un solo nivel de herencia y mono ya hereda de glass. Por eso
// lo de mono que hace falta (el telón de luz, el vidrio encendido, los estados
// a pleno) está repetido acá, en violeta. Si mono cambia algo de eso, mirar si
// le corresponde también a violeta.

module.exports = {
  id: 'violeta',
  name: 'Violeta',
  description: 'Mono con la luz violeta: vidrio oscuro sin color, y toda la luz es amatista.',
  // (en inglés, para una app en inglés: el panel de apariencia elige según rad.start({ lang }))
  descriptionEn: 'Mono with a violet light: dark colorless glass, and all the light is amethyst.',
  base: '#0a0a0a',
  preview: ['#0a0a0a', '#8a4ada', '#1e1e1e', '#e0cbff', '#c099ff'],
  root: __dirname,
  extends: require('@rad/skin-glass'),
};
