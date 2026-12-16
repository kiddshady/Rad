'use strict';

const path = require('node:path');
const { app } = require('electron');
const rad = require('@rad/core/main');

// Las pieles que la vitrina ofrece. Las elige el usuario en la vista
// Apariencia, con el panel del núcleo (rad.start({ appearance }), core
// 0.31.0): una piel fija el color con que nace la ventana, así que no se
// cambia en caliente: se elige, se guarda y la vitrina vuelve a abrir con ella.
const SKINS = {
  classic: require('@rad/skin-classic'),
  glass: require('@rad/skin-glass'),
  mono: require('@rad/skin-mono'),
  violeta: require('@rad/skin-violeta'),
  graphite: require('@rad/skin-graphite'),
};
const DEFAULT_SKIN = 'classic';

// Hasta la 0.10.1 la app se llamaba «Rad Vitrina» y sus datos quedaron en una
// carpeta con ese nombre: se adoptan la primera vez, antes de leer nada.
rad.adoptData('Rad Vitrina');

// Hasta la 0.17.0 la vitrina guardaba la piel elegida en su documento
// «vitrina»; ahora la guarda el núcleo en _apariencia. Se pasa una vez, así
// la instalada abre con la que ya tenía.
const vieja = rad.store.read('vitrina')?.piel;
if (vieja && SKINS[vieja] && rad.store.read('_apariencia') === undefined) {
  rad.store.write('_apariencia', { skin: vieja, fonts: {} }).catch(() => {});
}

// Un ejemplo del puente: el renderer lo pide con rad.invoke('sistema:info').
rad.handle('sistema:info', () => ({
  vitrina: app.getVersion(),
  electron: process.versions.electron,
  chromium: process.versions.chrome,
  node: process.versions.node,
  datos: rad.store.dir,
}));

// Dónde van las vistas: en el rail (lo de siempre) o como pestañas en la
// titlebar. RAD_SHOWCASE_NAV=titlebar lo cambia, para ver y probar ese modo
// con cada piel (el humo lo usa en su segunda pasada).
rad.handle('vitrina:nav', () => (process.env.RAD_SHOWCASE_NAV === 'titlebar' ? 'titlebar' : 'rail'));

rad.start({
  skin: SKINS[DEFAULT_SKIN],
  // El usuario elige piel y fuentes en la vista Apariencia. RAD_SKIN le gana
  // a lo guardado (el humo y las capturas lo usan): lo resuelve el núcleo.
  appearance: { skins: Object.values(SKINS), fonts: true },
  renderer: path.join(__dirname, 'renderer'),
  appId: 'com.umbrovex.rad.showcase',
  // En Windows la ventana lleva el mismo .ico que el ejecutable: con el PNG,
  // la barra de tareas muestra el de 256 achicado y no el dibujado a su tamaño.
  window: {
    width: 1100,
    height: 760,
    title: 'Rad',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
  },
  // La vitrina usa las fuentes de fábrica de Rad (Inter y Roboto Mono).
  // RAD_SHOWCASE_MONO=jetbrains-mono cambia la mono (el humo lo usa para
  // probar la elección de fuentes de una app). RAD_SHOWCASE_UI=google-sans
  // cambia la de la interfaz y los títulos: así se ve la piel graphite con
  // la letra de Graphite (npm run shots la usa para esa piel).
  fonts: {
    mono: process.env.RAD_SHOWCASE_MONO || null,
    ui: process.env.RAD_SHOWCASE_UI || null,
    display: process.env.RAD_SHOWCASE_UI || null,
  },
});
