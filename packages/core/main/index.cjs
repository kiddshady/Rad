'use strict';

// Punto de entrada del proceso principal.
//
//   const rad = require('@rad/core/main');
//   rad.handle('notas:listar', async () => { … });   // lo que el renderer pide
//   rad.start({
//     skin: require('@rad/skin-classic'),
//     renderer: path.join(__dirname, 'renderer'),
//     window: { width: 1200, height: 780, title: 'Mi app' },
//   });
//   rad.send('notas:cambiaron', datos);               // avisarle al renderer
//   rad.store.read('ajustes');                        // el mismo store del renderer
//   rad.adoptData('Nombre viejo', { also: ['tools'] }); // si la app cambió de nombre
//   rad.tray?.show();                                 // con rad.start({ tray }): ver tray.cjs
//
// Hay que requerirlo antes de app.whenReady(): registra el esquema rad:// en
// el momento de cargarse, y Electron solo lo acepta antes de ready.

const path = require('node:path');
const { app, ipcMain, BrowserWindow } = require('electron');
const protocol = require('./protocol.cjs');
const { createWindow, wireWindowIpc } = require('./window.cjs');
const { Store, adopt, adoptSecrets } = require('./store.cjs');
const smoke = require('./smoke.cjs');
const updater = require('./updater.cjs');
const tray = require('./tray.cjs');
const apariencia = require('./apariencia.cjs');
const { vaciarTodo } = require('./vaciar.cjs');
const contract = require('../contract/tokens.cjs');
const pkg = require('../package.json');

const CORE_RENDERER = path.join(__dirname, '..', 'renderer');

// Las fuentes compartidas: cualquier piel o app las pide en /@fonts/.
function fontsRoot() {
  try {
    return path.dirname(require.resolve('@rad/fonts/package.json'));
  } catch {
    return null;
  }
}

// Las fuentes de Rad (core 0.22.0, pedido de Fran: «igual que BlackCode»):
// Inter para la interfaz y los títulos, Roboto Mono para los datos. Viajan
// con @rad/fonts, así que se ven igual en cualquier PC. Van adelante de la
// pila de la piel, que queda de reserva.
const DEFAULT_FONTS = { ui: 'inter', display: 'inter', mono: 'roboto-mono' };

// La elección de fuentes de la app: rad.start({ fonts: { mono: 'jetbrains-mono' } }).
// Un rol que la app no nombra (o deja en null) lleva el de fábrica; con
// `false` ese rol queda con la fuente de la piel, y `fonts: false` deja las
// tres de la piel. Cada id sale del catálogo de @rad/fonts; un id que no
// existe o que no sirve para ese rol frena el arranque con la lista de los
// que hay, en vez de caer callado a la fuente de la piel.
const FONT_ROLES = ['ui', 'display', 'mono'];
function resolveFonts(choice) {
  const picked = {};
  if (choice === false) return picked;
  const merged = { ...DEFAULT_FONTS };
  for (const [role, id] of Object.entries(choice ?? {})) {
    if (id === false) merged[role] = null;
    else if (id != null) merged[role] = id;
  }
  const entries = Object.entries(merged).filter(([, id]) => id);
  if (!entries.length) return picked;
  let catalog;
  try {
    catalog = require('@rad/fonts/catalog.json');
  } catch {
    throw new Error('[rad] se pidieron fuentes pero no está @rad/fonts');
  }
  for (const [role, id] of entries) {
    if (!FONT_ROLES.includes(role)) throw new Error(`[rad] rol de fuente desconocido: ${role} (hay: ${FONT_ROLES.join(', ')})`);
    const font = catalog[id];
    const valid = Object.entries(catalog).filter(([, f]) => f.roles.includes(role)).map(([k]) => k);
    if (!font || !font.roles.includes(role)) throw new Error(`[rad] la fuente "${id}" no sirve para ${role} (hay: ${valid.join(', ')})`);
    picked[role] = { id, family: font.family, css: font.css ?? null };
  }
  return picked;
}

const CHANNEL = /^[a-z0-9][\w.:-]{0,63}$/i;

// RAD_DATA cambia dónde viven los datos (y el perfil de Chromium): los tests
// corren con una carpeta descartable y no tocan la app real ni chocan con su
// bloqueo de instancia única.
if (process.env.RAD_DATA) {
  app.setPath('userData', path.join(process.env.RAD_DATA, 'userData'));
}

// En el humo la ventana tiene que seguir pintando aunque otra la tape: si
// Windows la da por ocluida, Chromium deja de dar cuadros y las animaciones
// se quedan quietas (el guion mediría una app congelada).
if (process.env.RAD_SMOKE) {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
}

protocol.registerScheme();

let store = null;
function getStore() {
  if (!store) {
    const dir = process.env.RAD_DATA ? path.join(process.env.RAD_DATA, 'data') : path.join(app.getPath('userData'), 'data');
    store = new Store(dir, {
      log: (m) => console.warn(`[rad:store] ${m}`),
      onFailed: (name) => {
        if (name.startsWith('_')) return;   // el lugar de la ventana: no es de nadie
        for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('rad:store:failed', name);
      },
    });
  }
  return store;
}

// Una app que cambió de nombre: sus datos viven en una carpeta con el nombre
// viejo (userData sale del productName). Se llama antes de tocar el store y
// se puede dejar para siempre: solo copia si la carpeta nueva no existe.
// Devuelve si adoptó. Con RAD_DATA no hace nada (los tests no tocan lo real).
//
// Con los datos viaja la clave con que safeStorage cifró lo que haya cifrado
// la app (una llave de una API, por ejemplo): sin eso, los datos llegan pero
// lo cifrado queda ilegible. Por eso se llama ANTES de app ready, arriba de
// todo en el main: después, Chromium ya creó una clave nueva para la carpeta.
//
// `also` suma otras carpetas de la app vieja, relativas a su carpeta de
// usuario (lo que guardan sus tools, el perfil de un navegador propio en
// 'Partitions'): cada una viaja si la nueva todavía no la tiene. `skip(ruta)`
// deja afuera lo que no sirve copiar (cachés, un entorno de Python, que
// lleva rutas absolutas adentro).
function adoptData(formerName, { also = [], skip = null } = {}) {
  if (typeof formerName !== 'string' || !formerName.trim() || /[\/:*?"<>|]/.test(formerName)) {
    throw new Error(`[rad] adoptData: nombre de app inválido: ${JSON.stringify(formerName)}`);
  }
  if (store) throw new Error('[rad] adoptData va antes del primer uso del store');
  if (process.env.RAD_DATA) return false;
  try {
    const from = path.join(app.getPath('appData'), formerName);
    const to = app.getPath('userData');
    if (!adopt(path.join(from, 'data'), path.join(to, 'data'))) return false;
    if (app.isReady()) console.warn('[rad:store] adoptData se llamó después de app ready: lo cifrado con safeStorage no se va a poder leer');
    else adoptSecrets(from, to);
    for (const rel of Array.isArray(also) ? also : []) {
      // solo carpetas de adentro: ni rutas absolutas ni subir con ..
      if (typeof rel !== 'string' || !rel.trim() || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) continue;
      try { adopt(path.join(from, rel), path.join(to, rel), { skip }); } catch (err) {
        console.warn(`[rad:store] no se pudo adoptar "${rel}" de "${formerName}": ${err.message}`);
      }
    }
    return true;
  } catch (err) {
    console.warn(`[rad:store] no se pudieron adoptar los datos de "${formerName}": ${err.message}`);
    return false;
  }
}

function checkSkin(skin) {
  const need = ['id', 'name', 'base', 'root'];
  const missing = need.filter((k) => !skin || !skin[k]);
  if (missing.length) throw new Error(`[rad] la piel no trae: ${missing.join(', ')}`);
  if (!/^#[0-9a-f]{6}$/i.test(skin.base)) throw new Error(`[rad] el base de la piel tiene que ser #rrggbb: ${skin.base}`);
  // Una piel puede heredar de otra (extends): sus archivos se sirven en
  // /@base/. Un solo nivel: la base no puede heredar a su vez.
  if (skin.extends) {
    if (!skin.extends.root) throw new Error(`[rad] la piel "${skin.id}" hereda de una piel sin root`);
    if (skin.extends.extends) throw new Error(`[rad] la piel "${skin.id}" hereda de "${skin.extends.id}", que a su vez hereda: se admite un solo nivel`);
  }
}

function checkChannel(channel) {
  if (typeof channel !== 'string' || !CHANNEL.test(channel)) throw new Error(`[rad] canal inválido: ${JSON.stringify(channel)}`);
}

/** Lo que el renderer pide con rad.invoke(canal, ...args). fn recibe los
    argumentos y, al final, { window } con la ventana que pidió. */
function handle(channel, fn) {
  checkChannel(channel);
  ipcMain.handle(`app:${channel}`, (event, ...args) => fn(...args, { window: BrowserWindow.fromWebContents(event.sender) }));
}

/** Le avisa algo a todas las ventanas: lo escuchan con rad.on(canal, fn). */
function send(channel, payload) {
  checkChannel(channel);
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(`app:${channel}`, payload);
  }
}

// El store desde el renderer. Los documentos con _ son del proceso principal:
// el núcleo guarda ahí el lugar de la ventana (_window) y una app, lo que el
// renderer no tiene que ver (una llave cifrada). El renderer no los toca.
function wireStoreIpc() {
  const userName = (name) => {
    if (typeof name !== 'string' || name.startsWith('_')) throw new Error(`[rad] documento reservado o inválido: ${JSON.stringify(name)}`);
    return name;
  };
  ipcMain.handle('rad:store:read', (_e, name) => getStore().read(userName(name)));
  ipcMain.on('rad:store:write', (_e, name, value) => {
    try {
      getStore().write(userName(name), value).catch(() => {});
    } catch (err) {
      console.warn(`[rad:store] ${err.message}`);
    }
  });
  ipcMain.handle('rad:store:remove', (_e, name) => getStore().remove(userName(name)));
}

// Al salir, lo pendiente baja al disco antes de que el proceso termine: lo de
// las ventanas primero (lo que esperan en el renderer) y después el store.
// Ver vaciar.cjs.
function wireQuit() {
  let flushed = false;
  app.on('before-quit', (event) => {
    if (flushed || !store) return;
    event.preventDefault();
    vaciarTodo(store).finally(() => {
      flushed = true;
      app.quit();
    });
  });
}

// El idioma de los textos que el núcleo pone por su cuenta (los botones de
// la ventana, los de un confirm, el aviso de actualización): renderer/strings.js.
const LANGS = ['es', 'en'];
function resolveLang(lang = 'es') {
  if (!LANGS.includes(lang)) throw new Error(`[rad] idioma desconocido: ${JSON.stringify(lang)} (hay: ${LANGS.join(', ')})`);
  return lang;
}

function start(options) {
  const { renderer } = options;
  checkSkin(options.skin);
  // Con rad.start({ appearance }), la piel y las fuentes que eligió el usuario
  // le ganan a las de la app (apariencia.cjs).
  const look = apariencia.prepare(options, { get store() { return getStore(); }, checkSkin });
  const { skin } = look;
  const fonts = resolveFonts(look.fonts);
  const lang = resolveLang(options.lang);
  if (!renderer) throw new Error('[rad] falta renderer: la carpeta del renderer de la app');

  // Una sola instancia: dos procesos escribiendo los mismos documentos se
  // pisan. La segunda le pasa el foco a la primera y se va.
  if (options.singleInstance !== false && !app.requestSingleInstanceLock()) {
    app.quit();
    return Promise.resolve(null);
  }

  if (options.appId && process.platform === 'win32') app.setAppUserModelId(options.appId);

  app.on('window-all-closed', () => app.quit());
  wireQuit();

  return app.whenReady().then(() => {
    protocol.handle({ app: renderer, core: CORE_RENDERER, skin: skin.root, base: skin.extends?.root ?? null, fonts: fontsRoot() });
    wireWindowIpc();
    wireStoreIpc();
    // Actualizaciones: solo empaquetada y con bloque "publish" en el build.
    // rad.start({ updates: false }) las apaga.
    // Cada actualización se verifica con la firma de Fran contra el appId
    // (firma.cjs): sin appId no se instala ninguna.
    updater.setup({ enabled: options.updates !== false, store: getStore(), appId: options.appId ?? null, lang });
    const appInfo = { name: options.window?.title ?? app.getName(), version: app.getVersion() };
    apariencia.wire(look.state, { store: getStore(), fonts, lang });
    const win = createWindow({ ...options, skin, store: getStore(), appInfo, fonts, lang });
    // Windows cerrando la sesión no pasa por before-quit: lo pendiente se baja
    // acá, con lo que Windows deje de tiempo.
    win.on('session-end', () => { vaciarTodo(store).catch(() => {}); });
    // Con bandeja, cerrar la ventana la esconde y la app sigue viva (tray.cjs).
    // En el humo no se crea el ícono, pero esconder y mostrar andan igual.
    const bandeja = options.tray ? tray.attach(win, { ...options.tray, lang, name: appInfo.name, headless: Boolean(process.env.RAD_SMOKE) }) : null;
    app.on('second-instance', () => {
      if (win.isDestroyed()) return;
      // (escondida en la bandeja, abrir la app de nuevo la trae de vuelta)
      if (bandeja) { bandeja.show(); return; }
      if (win.isMinimized()) win.restore();
      win.focus();
    });
    smoke.attach(win, { skin, store: getStore() });
    return win;
  });
}

module.exports = {
  start,
  handle,
  send,
  adoptData,
  get store() { return getStore(); },
  /** La bandeja del sistema de esta app, si se pidió con rad.start({ tray }): { show, hide, quit, visible, refresh, iconOk }. */
  get tray() { return tray.current; },
  version: pkg.version,
  contract,
};
