'use strict';

// Idiolect: el glosario de las expresiones de Fran.
//
// Cada guardado regenera glosario.md (lo importa el CLAUDE.md global) y
// glosario-agentes.md (lo leen los agentes de BlackCode). Las entradas NO van
// en el store de Rad: viven en una carpeta fija (S:/tools/Idiolect/data) que
// leen igual la app, el CLI (tools/anotar.cjs) y Claude Code. Ver main/store.cjs.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { app } = require('electron');
const rad = require('@rad/core/main');
const store = require('./main/store.cjs');
const glosario = require('./main/glosario.cjs');

const col = () => store.collection(glosario.COLECCION);
// Las expresiones a evitar son otra carpeta, con sus campos y sus ids (v-0001).
// Por la puerta de la app van juntas: se distinguen por `clase`.
const colEvitar = () => store.collection(glosario.EVITAR);
const deClase = (clase) => (clase === 'evitar'
  ? { col: colEvitar(), normalizar: glosario.normalizarEvitar, prefijo: 'v' }
  : { col: col(), normalizar: glosario.normalizar, prefijo: 'e' });

async function info() {
  const texto = await fsp.readFile(glosario.ARCHIVO, 'utf8').catch(() => '');
  const st = await fsp.stat(glosario.ARCHIVO).catch(() => null);
  return {
    version: app.getVersion(),
    datos: store.ROOT,
    archivo: glosario.ARCHIVO,
    agentes: glosario.ARCHIVO_AGENTES,
    texto,
    escrito: st ? st.mtimeMs : null,
  };
}

// Lo que se está escribiendo en disco. Al salir se espera: Fran puede cerrar
// la ventana medio segundo después de la última tecla.
const enVuelo = new Set();
const escribiendo = (p) => { enVuelo.add(p); p.finally(() => enVuelo.delete(p)).catch(() => {}); return p; };
// (en los dos: al salir por app.quit(), before-quit llega ANTES de que la
// ventana mande lo último que se tecleó; will-quit, después)
for (const evento of ['before-quit', 'will-quit']) {
  let esperado = false;
  app.on(evento, (e) => {
    if (!enVuelo.size || esperado) return;
    e.preventDefault();
    esperado = true;
    Promise.allSettled([...enVuelo]).then(() => app.quit());
  });
}

// Un JSON que no se pudo leer (editado a mano con un error) se aparta: que se
// sepa, porque esa expresión deja de llegarle a Claude.
store.avisarIlegible((archivo, apartado) => rad.send('entradas:ilegible', { archivo, apartado }));

rad.handle('entradas:listar', async () => [
  ...(await col().list()).map(glosario.normalizar),
  ...(await colEvitar().list()).map(glosario.normalizarEvitar),
]);

// Guarda una entrada y regenera los dos glosarios. Devuelve la entrada como
// quedó en disco y el glosario nuevo, para que el panel «Así le llega a
// Claude» muestre el archivo real.
rad.handle('entradas:guardar', (entrada) => escribiendo((async () => {
  if (!entrada || typeof entrada.id !== 'string') throw new Error('entrada sin id');
  const { col: donde, normalizar } = deClase(entrada.clase);
  const guardada = await donde.save(normalizar({ ...entrada, updatedAt: Date.now() }));
  await glosario.exportar();
  return { entrada: guardada, glosario: await info() };
})()));

rad.handle('entradas:borrar', ({ id, clase }) => escribiendo((async () => {
  await deClase(clase).col.remove(id);
  await glosario.exportar();
  return { glosario: await info() };
})()));

rad.handle('entradas:nuevo-id', (clase) => {
  const { col: donde, prefijo } = deClase(clase);
  return donde.nextId(prefijo);
});
rad.handle('glosario:info', () => info());

/* El vigía. Las entradas no las escribe solo la app: Claude anota con
   tools/anotar.cjs y Fran puede tocar un JSON a mano. Ante cualquier cambio
   en las carpetas se regenera el glosario (así un JSON editado a mano también
   llega a Claude) y se le avisa a la ventana para que se ponga al día. Con
   espera: una escritura atómica son varios eventos (el .tmp, el rename). */
let espera = null;
function vigilar() {
  vigilarCarpeta(col().dir);
  vigilarCarpeta(colEvitar().dir);
}
function vigilarCarpeta(dir) {
  fs.mkdirSync(dir, { recursive: true });
  try {
    const vigia = fs.watch(dir, (_tipo, archivo) => {
      if (archivo && !String(archivo).endsWith('.json')) return;
      clearTimeout(espera);
      espera = setTimeout(async () => {
        await glosario.exportar().catch((err) => console.error('[idiolect] glosario:', err));
        rad.send('entradas:cambio');
      }, 250);
    });
    vigia.on('error', (err) => console.error('[idiolect] vigía:', err));
    app.on('will-quit', () => vigia.close());
  } catch (err) {
    // Sin vigía la app sigue sirviendo: solo no se entera de lo que escribe otro.
    console.error('[idiolect] vigía:', err);
  }
}

// rad.start devuelve null en la segunda instancia (se va enseguida): esa no vigila.
rad.start({
  skin: require('@rad/skin-violeta'),
  renderer: path.join(__dirname, 'renderer'),
  appId: 'com.umbrovex.idiolect',
  window: {
    width: 1360,
    height: 860,
    minWidth: 1040,
    minHeight: 600,
    title: 'Idiolect',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    remember: true,
  },
  updates: true,
  singleInstance: true,
}).then((win) => { if (win) vigilar(); });
