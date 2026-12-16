'use strict';

// BlackCode (antes Nix, y antes Daimon): un chat con IA y varios agentes. Cada agente tiene su nombre, su
// modelo y sus instrucciones, y sus propios chats.
//
// El reparto: el renderer es dueño de los agentes y los chats (los guarda con
// el store del núcleo); acá vive lo que el renderer no tiene que ver ni poder
// hacer solo: las llaves de las APIs (cifradas) y la llamada al modelo, que
// puede ir a Anthropic o a Venice según el agente.

const path = require('node:path');
const { app } = require('electron');

// Scrollbars flotantes en las páginas del navegador, como en Prism (y como
// Edge en Windows 11): un hilo que va ENCIMA de la página, aparece al mover la
// rueda y se ensancha al pararse arriba. La clásica de Chromium reserva un
// carril de 17 px con sus flechas pegado al borde de la capa, y las esquinas
// redondeadas de la capa se lo comían. Las de la app no cambian: el núcleo las
// dibuja con ::-webkit-scrollbar, y una scrollbar con estilo nunca es flotante.
//
// Desde Electron 44 (Chromium 152) eso se decide ANTES de que corra este
// archivo: un appendSwitch('enable-features') llega tarde y no hace nada. Tiene
// que venir en la línea de comandos de verdad. Los scripts (start, el humo, las
// capturas) lo pasan; la app instalada, si arrancó sin él (el acceso directo,
// el instalador, una actualización), se relanza UNA vez con él antes de abrir
// nada: unos 0,2 s. El flag va primero, y lo que el usuario haya pasado,
// después. La marca en el entorno es el seguro contra un relanzamiento en
// cadena. (El humo de la app empaquetada corre su segunda pasada sin el flag:
// es la prueba de que el relanzamiento anda.)
const FLOTANTES = '--enable-features=OverlayScrollbar';
const conFlotantes = process.argv.some((a) => a.startsWith('--enable-features=') && a.slice('--enable-features='.length).split(',').includes('OverlayScrollbar'));
if (app.isPackaged && !conFlotantes && !process.env.BLACKCODE_RELANZADA) {
  process.env.BLACKCODE_RELANZADA = '1';
  app.relaunch({ args: [FLOTANTES, ...process.argv.slice(1)] });
  app.exit(0);
} else {
  arrancar();
}

function arrancar() {
  // La marca del relanzamiento no se hereda: lo que esta app lance (el
  // instalador de una actualización, que después la vuelve a abrir SIN el flag)
  // tiene que poder relanzarse otra vez.
  delete process.env.BLACKCODE_RELANZADA;
  const rad = require('@rad/core/main');
  const llave = require('./main/llave.cjs');
  const chat = require('./main/chat.cjs');

  // La app cambió de nombre dos veces: «Daimon» hasta la 0.4.0 y «Nix» hasta la
  // 0.9.0. Sus datos quedaron en una carpeta con cada nombre. Se adoptan la
  // primera vez, antes de leer nada y antes de app ready: con los agentes y los
  // chats viaja la clave con que se cifraron las llaves de las APIs, así no hay
  // que pegarlas de nuevo. De Nix vienen además lo que guardaron las tools (los
  // canvas, la base del agente, los favoritos del navegador) y el perfil del
  // navegador, con sus inicios de sesión. No viajan los cachés ni el entorno de
  // Python de run_code (lleva rutas absolutas adentro: se arma de nuevo solo).
  const NO_VIAJA = new Set(['.venv', 'Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Service Worker']);
  // Daimon solo si NO hay carpeta de Nix: si la hay y copiarla falló a mitad,
  // adoptar la de Daimon traía datos más viejos que los que estaban (y ya no
  // se reintentaba nunca). Así, el arranque siguiente vuelve a probar con Nix.
  // (auditoría funcional, datos 15)
  const hayNix = require('node:fs').existsSync(path.join(app.getPath('appData'), 'Nix', 'data'));
  if (hayNix) rad.adoptData('Nix', { also: ['tools', 'Partitions'], skip: (ruta) => NO_VIAJA.has(path.basename(ruta)) });
  else rad.adoptData('Daimon');

  // La bandeja del sistema: cerrar la ventana no cierra BlackCode, la esconde
  // (así las tareas programadas siguen corriendo). Fran lo pidió el 25/11/2026.
  // El ícono va sin baldosa y cambia con la barra de Windows (main/bandeja.cjs).
  // Se puede apagar en Settings: con el documento `fondo` en { bandeja: false },
  // cerrar la ventana vuelve a cerrar la app.
  const bandeja = require('./main/bandeja.cjs').crear({ dir: path.join(__dirname, 'build'), alCambiar: () => rad.tray?.refresh() });

  let pedidos = null;
  llave.wire(rad, { alCambiar: (proveedor) => pedidos?.alCambiarLlave(proveedor) });
  // (la bandeja ya no cambia con el micrófono ni con una llamada: el punto rojo
  // se sacó el 29/11/2026 a pedido de Fran, «no se ve y ni siquiera llama la
  // atención»; el ícono es siempre el mismo)
  // El enlace con el BlackCode de otra PC (que el agente de una le encargue algo
  // al de la otra): apagado de fábrica en las dos. Ver main/enlace.cjs.
  const enlace = require('./main/enlace.cjs').crear(rad);
  pedidos = chat.wire(rad, { llave, enlace });
  // (solo en el humo, donde la bandeja no se crea: qué ícono tendría)
  if (process.env.RAD_SMOKE) rad.handle('bandeja:icono', () => path.basename(bandeja.icono()));
  // El puente al celular (BlackCode Mobile): apagado de fábrica, se prende en
  // Settings › Integrations. Ver main/movil.cjs.
  const movil = require('./main/movil.cjs').crear(rad);
  // Ctrl+Alt+B muestra o esconde BlackCode desde donde sea (toggle): al frente
  // y con el foco, la esconde; si no, la trae como el clic en el ícono de la
  // bandeja. En el humo no se registra. Ver main/atajo.cjs.
  const { BrowserWindow, globalShortcut } = require('electron');
  const atajo = require('./main/atajo.cjs').crear({
    globalShortcut,
    ventana: {
      alFrente: () => { const w = BrowserWindow.getFocusedWindow(); return Boolean(w && w.isVisible() && !w.isMinimized()); },
      mostrar: () => rad.tray?.show(),
      // con la bandeja apagada no se esconde: se minimiza (escondida quedaría
      // invisible y fuera de la barra de tareas)
      esconder: () => {
        if (rad.store.read('fondo')?.bandeja !== false) rad.tray?.hide();
        else BrowserWindow.getFocusedWindow()?.minimize();
      },
    },
    registrar: !process.env.RAD_SMOKE,
  });
  rad.handle('atajo:estado', () => atajo.estado());
  // (solo en el humo: corre lo que haría el atajo, sin registrarlo)
  if (process.env.RAD_SMOKE) rad.handle('atajo:alternar', () => { atajo.alternar(); return true; });
  app.on('will-quit', () => atajo.apagar());

  rad.start({
    skin: require('@rad/skin-mono'),
    // Settings › Appearance (core 0.31.0, pedido de Fran el 16/12/2026): el
    // usuario elige la piel entre estas y las fuentes de la interfaz y del
    // código; al aplicar, la app se reabre. Mono sigue siendo la de fábrica.
    appearance: {
      skins: [
        require('@rad/skin-mono'),
        require('@rad/skin-graphite'),
        require('@rad/skin-classic'),
        require('@rad/skin-glass'),
        require('@rad/skin-violeta'),
      ],
      fonts: true,
    },
    renderer: path.join(__dirname, 'renderer'),
    // El appId sigue siendo el de «daimon», el nombre con que nació la app: es
    // lo que Windows usa para saber que es la misma (la desinstalación, la
    // actualización, los íconos anclados). El paquete y el repo de releases ya
    // se llaman blackcode (1.7.0); el appId no cambia nunca.
    appId: 'com.umbrovex.daimon',
    // En Windows la ventana lleva el mismo .ico que el ejecutable: con el PNG,
    // la barra de tareas muestra el de 256 achicado y no el dibujado a su tamaño.
    window: {
      width: 1240,
      height: 800,
      minWidth: 860,
      minHeight: 560,
      title: 'BlackCode',
      icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    },
    // La interfaz está en inglés: los textos que pone el núcleo, también.
    lang: 'en',
    // La interfaz y los títulos en Inter, el código y los datos en Roboto
    // Mono; las dos viajan con Rad (no dependen de lo que tenga la PC). Inter
    // la eligió Fran en el typo lab (26/11/2026), con los tamaños y el peso
    // que van en renderer/blackcode.css.
    fonts: { ui: 'inter', display: 'inter', mono: 'roboto-mono' },
    // Se actualiza desde kiddshady/blackcode-releases (build.publish del
    // package.json). Solo la app instalada: abierta desde el repo no busca nada.
    updates: true,
    tray: {
      icon: () => bandeja.icono(),
      tooltip: 'BlackCode',
      keep: () => rad.store.read('fondo')?.bandeja !== false,
    },
  }).then(() => {
    // ¿La barra de Windows es clara u oscura? Se mira al abrir y cada vez que cambia el tema.
    bandeja.mirar();
    require('electron').nativeTheme.on('updated', () => { bandeja.mirar(); });
    movil.aplicar();
    enlace.aplicar();
    atajo.prender();
  });
}
