'use strict';
// El preload de la página escondida (ojos.html): le pasa el puerto por donde
// recibe sus pedidos, y nada más. No tiene window.rad.
const { ipcRenderer } = require('electron');
ipcRenderer.once('ojos:puerto', (e) => {
  const dar = () => window.postMessage('ojos:puerto', '*', e.ports);
  if (document.readyState === 'complete') dar();
  else window.addEventListener('load', dar, { once: true });
});
