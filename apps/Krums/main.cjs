'use strict';

// Krums: los datos de Fran sobre su cripto (el DIEM de Venice, el ETH del
// camino y, desde la 0.5.0, Bitcoin), ordenados en tablas y gráficos. Solo
// datos: la app no recomienda comprar, vender ni guardar.
// El nombre: Kr (kriptón: lo cripto y lo críptico) + UMS (Umbrovex Systems).
//
// Los datos NO van en el store de Rad: son CSV en ~/.claude/fran/diem, que
// leen igual la app, la tarea programada de los domingos y Claude (ver
// main/datos.cjs). El store guarda solo lo de la app: la caché de precios,
// la API key de Venice (cifrada) y las direcciones de las billeteras.

const path = require('node:path');
const { app, shell } = require('electron');
const rad = require('@rad/core/main');
const datos = require('./main/datos.cjs');
const precios = require('./main/precios.cjs');
const venice = require('./main/venice.cjs');
const billetera = require('./main/billetera.cjs');
const binance = require('./main/binance.cjs');
const bitcoin = require('./main/bitcoin.cjs');
// El ícono de la bandeja: claro u oscuro según la barra de Windows.
const bandeja = require('./main/bandeja.cjs').crear({ dir: path.join(__dirname, 'build'), alCambiar: () => rad.tray?.refresh() });

// Desde cuándo cuenta el registro (lo decidió Fran: lo anterior no importa).
const DESDE = '2026-12-01';

// Lo que se está escribiendo en disco se espera al salir.
const enVuelo = new Set();
const escribiendo = (p) => { enVuelo.add(p); p.finally(() => enVuelo.delete(p)).catch(() => {}); return p; };
let saliendo = false;
app.on('before-quit', (e) => {
  if (!enVuelo.size || saliendo) return;
  e.preventDefault();
  saliendo = true;
  Promise.allSettled([...enVuelo]).then(() => app.quit());
});

rad.handle('app:info', () => ({ version: app.getVersion(), raiz: datos.ROOT, desde: DESDE }));

rad.handle('datos:todo', () => datos.todo());
rad.handle('datos:agregar', (tabla, fila) => escribiendo(datos.agregar(tabla, fila)));
rad.handle('datos:borrar', (tabla, indice, esperada) => escribiendo(datos.borrar(tabla, indice, esperada)));
rad.handle('datos:abrir-carpeta', async () => {
  const error = await shell.openPath(datos.ROOT);
  if (error) throw new Error(error);
});

rad.handle('informes:listar', () => datos.informes());
rad.handle('informes:leer', (archivo) => datos.informe(archivo));

rad.handle('precios:obtener', (opciones) => precios.obtener(rad.store, opciones ?? {}));

rad.handle('venice:estado', () => venice.estado(rad.store));
rad.handle('venice:guardar', (key) => { venice.guardar(rad.store, key); return venice.estado(rad.store); });
rad.handle('venice:borrar', () => { venice.borrar(rad.store); return venice.estado(rad.store); });
rad.handle('venice:saldo', () => venice.saldo(rad.store));
// Trae el consumo desde DESDE y lo escribe en consumo_api.csv (pisa esos días).
rad.handle('venice:sincronizar', () => escribiendo((async () => {
  const dias = await venice.consumo(rad.store, DESDE);
  if (!dias) return null;
  await datos.ponerConsumo(dias);
  return dias;
})()));

rad.handle('billetera:estado', () => billetera.estado(rad.store));
rad.handle('billetera:guardar', (texto) => { billetera.guardar(rad.store, texto); return billetera.estado(rad.store); });
rad.handle('billetera:borrar', () => { billetera.borrar(rad.store); return billetera.estado(rad.store); });
rad.handle('billetera:saldos', () => billetera.saldos(rad.store));
// Lo que pasó en la billetera desde la última vez, a movimientos_onchain.csv.
rad.handle('billetera:sincronizar', () => escribiendo(billetera.sincronizar(rad.store, { desde: DESDE, poner: datos.ponerMovimientos })));

// La billetera de Bitcoin (otra red: ver main/bitcoin.cjs).
rad.handle('bitcoin:estado', () => bitcoin.estado(rad.store));
rad.handle('bitcoin:guardar', (texto) => { bitcoin.guardar(rad.store, texto); return bitcoin.estado(rad.store); });
rad.handle('bitcoin:borrar', () => { bitcoin.borrar(rad.store); return bitcoin.estado(rad.store); });
rad.handle('bitcoin:saldos', () => bitcoin.saldos(rad.store));
rad.handle('bitcoin:sincronizar', () => escribiendo(bitcoin.sincronizar(rad.store, { desde: DESDE, poner: datos.ponerBitcoin })));

// Binance: las llaves salen de las variables de usuario (ver main/binance.cjs).
rad.handle('binance:estado', () => binance.estado());
rad.handle('binance:sincronizar', () => escribiendo((async () => {
  const e = await binance.estado();
  if (e.estado === 'incompleta') throw new Error(`falta la variable de usuario ${e.falta}`);
  if (e.estado !== 'lista') return { ...e };
  const r = await binance.leer({ desde: DESDE, direccion: billetera.direccion(rad.store), bitcoin: bitcoin.direcciones(rad.store) });
  const hecho = await datos.ponerBinance(r);
  return { ...e, permisos: r.permisos, saldos: r.saldos, errorSaldos: r.errorSaldos, ...hecho };
})()));

// La bandeja: cerrar la ventana la esconde (la app sigue al día, con los
// precios de cada hora); se sale desde el menú del ícono. El humo la mira y la
// trae por acá.
rad.handle('bandeja:estado', () => ({ hay: Boolean(rad.tray), visible: rad.tray?.visible() ?? true, icono: rad.tray?.iconOk() ?? false }));
rad.handle('bandeja:mostrar', () => { rad.tray?.show(); return { ok: Boolean(rad.tray) }; });

rad.start({
  skin: require('@rad/skin-classic'),
  renderer: path.join(__dirname, 'renderer'),
  appId: 'com.umbrovex.krums',
  window: {
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    title: 'Krums',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    remember: true,
  },
  // Se actualiza desde kiddshady/krums-releases (build.publish del
  // package.json). Solo la instalada: abierta desde el repo no busca nada.
  updates: true,
  tray: {
    icon: () => bandeja.icono(),
    tooltip: 'Krums',
  },
  singleInstance: true,
}).then((win) => {
  if (!win) return;
  // ¿La barra de Windows es clara u oscura? Al abrir y cada vez que cambia el tema.
  bandeja.mirar();
  require('electron').nativeTheme.on('updated', () => { bandeja.mirar(); });
  try {
    const parar = datos.vigilar(() => rad.send('datos:cambio'));
    app.on('will-quit', parar);
  } catch (err) {
    // Sin vigía la app sirve igual: solo no se entera de lo que escribe otro.
    console.error('[krums] vigía:', err);
  }
});
