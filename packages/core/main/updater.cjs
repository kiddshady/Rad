'use strict';

// Rad · actualizaciones, con electron-updater sobre los releases de GitHub.
//
// No hace falta servidor: electron-builder sube un latest.yml a cada release
// y electron-updater lo lee. La config (dónde están los releases) sale del
// bloque "publish" del build de la app, que electron-builder convierte en
// resources/app-update.yml. Sin ese archivo, el updater tira ENOENT.
//
// Criterio de Fran:
//   - no baja nada solo (el instalador pesa ~100 MB): avisa que hay una
//     versión y la app pregunta;
//   - no avisa "estás al día": solo dice algo si hay algo que hacer;
//   - instala en silencio y vuelve a abrir la app (quitAndInstall(true, true));
//   - si nunca tocás "reiniciar", entra sola al cerrar.
// La versión portable no se puede actualizar (es un .exe suelto): lo dice.
//
// Nada se instala sin una firma válida (firma.cjs, IPC-1 de la auditoría de
// BlackCode): el latest.yml de cada release trae una firma ed25519 del
// instalador, hecha con la clave de Fran, y la app trae la pública. Se mira
// en tres lugares:
//   1. al encontrar una versión: sin firma no se ofrece bajarla;
//   2. al terminar de bajar: si no verifica, se borra y no queda «lista»;
//   3. al instalar (también la instalación sola al cerrar la app, que no pasa
//      por install() de acá): se vuelve a calcular el hash del archivo que se
//      va a correr. Es la barrera que cuenta; las otras son para avisar antes.
// Un rechazo viaja como { state: 'error', reason: 'signature', version, message }.
//
// Estados que viajan al renderer por 'rad:update':
//   { state: 'available', version, releaseName, size }
//   { state: 'downloading', percent }
//   { state: 'ready', version, releaseName }
//   { state: 'error', message }
//   { state: 'portable' }
//
// Buscar a mano (rad.updates.check(), para un botón «Buscar actualizaciones»)
// devuelve qué encontró, que los eventos no dicen: no hay evento de «estás
// al día», y fuera de la app instalada no hay updater a quien preguntarle.
//   { supported: false, reason: 'dev' | 'portable' | 'disabled' | 'missing' }
//   { supported: true, available, version, error }
//     available  hay una versión más nueva que la instalada
//     version    la última publicada (null si no se pudo saber)
//     error      por qué no se pudo saber, en un renglón (null si se pudo)

const { app, ipcMain, BrowserWindow } = require('electron');
const firma = require('./firma.cjs');
const { CLAVE_PUBLICA } = require('./clave-actualizaciones.cjs');

const FIRST_CHECK_MS = 4000;
const EVERY_MS = 6 * 60 * 60 * 1000;

let updater = null;
let last = null;
let theStore = null; // el store de la app: se vacía antes de instalar
// Por qué no hay updater, mientras no lo hay.
let unsupported = 'disabled';
// Con qué se verifica: el appId de la app y la clave pública del núcleo.
let identidad = { appId: null, publicKey: CLAVE_PUBLICA };
let idioma = 'es';
// La última versión encontrada que no trae firma: no se ofrece bajarla.
let sinFirma = null;

const TEXTO = {
  es: (version) => `La versión ${version} no viene con una firma válida: no se instala`,
  en: (version) => `Version ${version} has no valid signature, so it won't be installed`,
};

function broadcast(payload) {
  last = payload;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('rad:update', payload);
  }
}

/** Lo que se pasa a firma.cjs para decidir sobre una versión. */
const datosDe = (file, info) => ({ file, info, appId: identidad.appId, current: app.getVersion(), publicKey: identidad.publicKey });

function rechazar(info, r) {
  const version = info?.version ?? '?';
  console.warn(`[rad:update] ${version} rechazada: ${r.motivo} (${r.detalle})`);
  broadcast({ state: 'error', reason: 'signature', version, message: (TEXTO[idioma] ?? TEXTO.es)(version) });
}

// Lo bajado que no verificó no se deja en la caché: la próxima vuelta lo
// tomaría como «ya bajado» sin pasar por la descarga.
async function descartar(file) {
  try { await updater.downloadedUpdateHelper?.clear(); } catch { /* sin caché */ }
  if (file) await require('node:fs').promises.rm(file, { force: true }).catch(() => {});
}

/**
 * Pone la verificación en el updater. Exportada para el test
 * (tools/test-core-firma.mjs), que le pasa un updater de mentira.
 */
let ofrecida = null;   // la última versión que se ofreció

function wire(u, opts = {}) {
  updater = u;
  if (opts.appId !== undefined) identidad.appId = opts.appId;
  if (opts.publicKey !== undefined) identidad.publicKey = opts.publicKey;
  if (opts.lang) idioma = opts.lang;

  u.on('update-available', (info) => {
    if (!firma.traeFirma(info)) {
      sinFirma = info?.version ?? null;
      rechazar(info, { motivo: 'sin-firma', detalle: 'el latest.yml no trae radSignature' });
      return;
    }
    sinFirma = null;
    ofrecida = info.version;
    broadcast({
      state: 'available',
      version: info.version,
      releaseName: info.releaseName || null,
      size: info.files?.[0]?.size ?? null,
    });
  });
  u.on('download-progress', (p) => broadcast({ state: 'downloading', percent: p.percent }));
  u.on('update-downloaded', async (info) => {
    const file = info?.downloadedFile ?? u.installerPath;
    const r = await firma.verificar(datosDe(file, info));
    if (!r.ok) { rechazar(info, r); await descartar(file); return; }
    broadcast({ state: 'ready', version: info.version, releaseName: info.releaseName || null });
  });
  u.on('error', (err) => broadcast({ state: 'error', message: firstLine(err) }));

  // La barrera: el instalar del updater (lo llaman quitAndInstall y el cierre
  // de la app, con autoInstallOnAppQuit) es sincrónico, así que el hash
  // también. Tapa el método de la instancia, no el del prototipo.
  const instalar = u.install.bind(u);
  u.install = (...args) => {
    const file = u.installerPath;
    const info = u.downloadedUpdateHelper?.versionInfo ?? null;
    const r = firma.verificarSync(datosDe(file, info));
    if (!r.ok) {
      rechazar(info, r);
      descartar(file);
      return false;
    }
    return instalar(...args);
  };
  return u;
}

function setup({ enabled = true, store = null, appId = null, lang = 'es' } = {}) {
  theStore = store;
  identidad.appId = appId;
  idioma = lang;
  ipcMain.handle('rad:update:state', () => last);
  ipcMain.handle('rad:update:check', () => check());
  ipcMain.handle('rad:update:download', async () => {
    if (!updater) return false;
    if (sinFirma) throw new Error((TEXTO[idioma] ?? TEXTO.es)(sinFirma));
    await updater.downloadUpdate();
    return true;
  });
  ipcMain.handle('rad:update:install', () => install());

  if (!enabled) return null;
  if (!app.isPackaged) { unsupported = 'dev'; return null; }
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    unsupported = 'portable';
    broadcast({ state: 'portable' });
    return null;
  }

  let au;
  try {
    ({ autoUpdater: au } = require('electron-updater'));
  } catch (err) {
    console.warn(`[rad:update] sin electron-updater: ${err.message}`);
    unsupported = 'missing';
    return null;
  }
  au.autoDownload = false;
  au.autoInstallOnAppQuit = true;
  au.logger = null;
  wire(au);

  setTimeout(check, FIRST_CHECK_MS);
  setInterval(check, EVERY_MS);
  return updater;
}

const firstLine = (err) => String(err?.message || err).split('\n')[0];

async function check() {
  if (!updater) return { supported: false, reason: unsupported };
  // Con una bajando o lista no se vuelve a preguntar: el aviso «Reiniciar»
  // volvía a «Descargar», y install() se negaba porque ya no estaba «ready».
  if (last?.state === 'downloading' || last?.state === 'ready') return { supported: true, available: true, version: ofrecida, error: null };
  try {
    const r = await updater.checkForUpdates();
    const version = r?.updateInfo?.version ?? null;
    // Una versión sin firma no se ofrece: se dice por qué.
    if (r?.isUpdateAvailable && !firma.traeFirma(r.updateInfo)) return { supported: true, available: false, version, error: (TEXTO[idioma] ?? TEXTO.es)(version) };
    return { supported: true, available: Boolean(r?.isUpdateAvailable), version, error: null };
  } catch (err) {
    // El error también viajó por el evento 'error'.
    return { supported: true, available: false, version: null, error: firstLine(err) };
  }
}

/** Instala lo que ya se bajó. En el humo, sin volver a abrir la app. */
function install() {
  if (!updater || last?.state !== 'ready') return false;
  // La barrera de verdad está en updater.install (wire); esto es para no
  // soltar la bandeja ni vaciar nada por una versión que no se va a instalar.
  const file = updater.installerPath;
  const info = updater.downloadedUpdateHelper?.versionInfo ?? null;
  return firma.verificar(datosDe(file, info)).then((r) => {
    if (!r.ok) { rechazar(info, r); descartar(file); return false; }
    seguirInstalando();
    return true;
  });
}

function seguirInstalando() {
  // (quitAndInstall cierra las ventanas ANTES de before-quit: con bandeja, ese
  // cierre se frenaría y la actualización no se instalaría nunca)
  // Lo pendiente baja antes: quitAndInstall cierra las ventanas sin pasar por
  // before-quit, y lo que esperaba en el renderer se perdía (ver vaciar.cjs).
  require('./vaciar.cjs').vaciarTodo(theStore).finally(() => {
    require('./tray.cjs').allowQuit();
    updater.quitAndInstall(true, !process.env.RAD_SMOKE);
  });
  return true;
}

module.exports = { setup, check, install, wire };
