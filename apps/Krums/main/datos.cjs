'use strict';

// Los datos de Fran: CSV en una carpeta fija, fuera del store de Rad.
//
// Viven en ~/.claude/fran/diem porque los leen y escriben otros además de la
// app: la tarea programada de los domingos (que corre generar_panel.py y arma
// el informe semanal), Claude en una charla y Fran a mano. Por eso son CSV
// y no JSON: se abren con cualquier cosa. KRUMS_DATA mueve la carpeta (el humo
// y los tests corren siempre sobre una descartable).
//
// Lo que se registra arranca el 1 de diciembre de 2026: lo anterior no cuenta
// (lo decidió Fran). La app no filtra por fecha: simplemente no hay filas antes.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const csv = require('./csv.cjs');
const binance = require('./binance.cjs');
const onchain = require('./onchain.cjs');
const bitcoin = require('./bitcoin.cjs');

const ROOT = process.env.KRUMS_DATA || path.join(os.homedir(), '.claude', 'fran', 'diem');

// Cada tabla con sus columnas, en el orden en que se escriben. Una columna que
// falte en un archivo viejo se lee vacía; una de más se conserva al reescribir.
const TABLAS = {
  registro: {
    archivo: 'registro.csv',
    // ref: el número de la orden en Binance (main/binance.cjs), vacío si se cargó a mano.
    columnas: ['fecha', 'hora', 'tipo', 'concepto', 'medio', 'monto_ars', 'usd_credito', 'nota', 'ref'],
  },
  movimientos: {
    archivo: 'movimientos_onchain.csv',
    // hora y tx las pone la importación de la red (main/onchain.cjs); lo
    // cargado a mano las deja vacías hasta que la red lo reconoce.
    columnas: ['fecha', 'orden', 'accion', 'eth', 'diem', 'nota', 'hora', 'tx'],
  },
  // credito_diem_usd: la parte del consumo de ese día que pagó el DIEM en staking.
  consumo: {
    archivo: 'consumo_api.csv',
    columnas: ['fecha', 'consumo_usd', 'credito_diem_usd', 'nota'],
  },
  // Lo que pasó adentro de Binance: compras, retiros y depósitos de cripto.
  // Lo escribe solo la app, leído de la API de Binance.
  binance: {
    archivo: 'binance.csv',
    columnas: ['fecha', 'hora', 'operacion', 'ars', 'moneda', 'cantidad', 'precio_ars', 'comision', 'destino', 'ref', 'tx'],
  },
  // La billetera de Bitcoin (otra red: mempool.space). btc es lo que entró
  // (positivo) o salió (negativo) de las direcciones propias; un envío ya
  // incluye la comisión de la red. hora y tx las pone la lectura de la red.
  bitcoin: {
    archivo: 'movimientos_bitcoin.csv',
    columnas: ['fecha', 'hora', 'accion', 'btc', 'nota', 'tx'],
  },
  // btc_usd se sumó en la 0.5.0: en un archivo viejo se lee vacía.
  referencias: {
    archivo: 'precios_referencia.csv',
    columnas: ['fecha', 'diem_usd', 'eth_usd', 'fuente', 'btc_usd'],
  },
};

const ruta = (tabla) => path.join(ROOT, TABLAS[tabla].archivo);

async function leerTabla(tabla) {
  const texto = await fsp.readFile(ruta(tabla), 'utf8').catch((err) => {
    if (err.code === 'ENOENT') return '';
    throw err;
  });
  const { columnas, filas } = csv.parse(texto);
  const propias = TABLAS[tabla].columnas;
  return { columnas: [...propias, ...columnas.filter((c) => !propias.includes(c))], filas };
}

// Escritura atómica: un .tmp al lado y rename. Quien lea a la vez (el vigía,
// generar_panel.py) ve el archivo viejo o el nuevo, nunca uno a medias.
async function escribirTabla(tabla, columnas, filas) {
  await fsp.mkdir(ROOT, { recursive: true });
  const destino = ruta(tabla);
  const texto = csv.stringify(columnas, filas);
  // Igual a lo que hay: no se toca (cada escritura despierta al vigía).
  if (await fsp.readFile(destino, 'utf8').catch(() => null) === texto) return;
  const tmp = `${destino}.${process.pid}.tmp`;
  try {
    await fsp.writeFile(tmp, texto, 'utf8');
    // El antivirus o alguien leyendo lo tienen tomado un instante: se insiste.
    for (let i = 0; ; i++) {
      try { await fsp.rename(tmp, destino); break; } catch (err) {
        if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
        await new Promise((ok) => setTimeout(ok, 40 * 2 ** i));
      }
    }
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});
    if (['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw new Error(`${TABLAS[tabla].archivo} está abierto en otro programa: cerralo y probá de nuevo`);
    throw err;
  }
}

async function todo() {
  const out = {};
  for (const t of Object.keys(TABLAS)) out[t] = (await leerTabla(t)).filas;
  return out;
}

const NUMERICAS = new Set(['ars', 'cantidad', 'precio_ars', 'monto_ars', 'usd_credito', 'eth', 'diem', 'consumo_usd', 'credito_diem_usd', 'diem_usd', 'eth_usd', 'orden', 'btc', 'btc_usd']);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Lo que llega del renderer se limpia acá: solo columnas conocidas, texto
// en una línea, números con punto. Lo que no cierra se rechaza con una frase.
function limpiar(tabla, fila) {
  if (!TABLAS[tabla]) throw new Error(`tabla desconocida: ${tabla}`);
  const out = {};
  for (const c of TABLAS[tabla].columnas) {
    let v = fila?.[c] == null ? '' : String(fila[c]).replace(/[\r\n]+/g, ' ').trim();
    if (NUMERICAS.has(c) && v !== '') {
      // «12.345,67» o «0,5»: con coma, los puntos son de miles.
      v = v.replace(/[\s$]/g, '');
      if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
      if (!Number.isFinite(Number(v))) throw new Error(`«${c}» tiene que ser un número`);
    }
    out[c] = v;
  }
  if (!FECHA.test(out.fecha)) throw new Error('la fecha va como AAAA-MM-DD');
  return out;
}

// Una escritura por tabla a la vez: la importación de la red o de Binance y un
// «Agregar» de la interfaz leen, cambian y reescriben el mismo archivo.
const colas = new Map();
function enFila(tabla, fn) {
  const antes = colas.get(tabla) ?? Promise.resolve();
  const p = antes.catch(() => {}).then(fn);
  colas.set(tabla, p);
  return p;
}

const agregar = (tabla, fila) => enFila(tabla, () => agregarYa(tabla, fila));
async function agregarYa(tabla, fila) {
  const nueva = limpiar(tabla, fila);
  const { columnas, filas } = await leerTabla(tabla);
  filas.push(nueva);
  // Ordenadas por fecha (y hora u orden): estable, así lo cargado el mismo día
  // queda en el orden en que se cargó. Los movimientos van por orden: la hora
  // solo la tienen los que vinieron de la red.
  const clave = tabla === 'movimientos'
    ? (f) => `${f.fecha} ${String(f.orden ?? '').padStart(6, '0')}`
    : (f) => `${f.fecha} ${f.hora ?? ''} ${String(f.orden ?? '').padStart(6, '0')}`;
  filas.sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0));
  await escribirTabla(tabla, columnas, filas);
  return nueva;
}

// Borra la fila que el renderer vio. `indice` es dónde estaba: si en el medio
// entró otra más arriba, se la busca por lo que dice; si ya no está, se avisa.
const borrar = (tabla, indice, esperada) => enFila(tabla, () => borrarYa(tabla, indice, esperada));
async function borrarYa(tabla, indice, esperada) {
  const { columnas, filas } = await leerTabla(tabla);
  const es = (f) => f && TABLAS[tabla].columnas.every((c) => (f[c] ?? '') === (esperada?.[c] ?? ''));
  const donde = es(filas[indice]) ? indice : filas.findIndex(es);
  if (donde < 0) throw new Error('esa fila ya no está así en el archivo: volvé a intentar');
  filas.splice(donde, 1);
  await escribirTabla(tabla, columnas, filas);
}

// El consumo que trae la API de Venice pisa los días que ya estaban (la API
// es la fuente de verdad) y deja los demás como estaban.
const ponerConsumo = (dias) => enFila('consumo', () => ponerConsumoYa(dias));
async function ponerConsumoYa(dias) {
  const { columnas, filas } = await leerTabla('consumo');
  const porFecha = new Map(filas.map((f) => [f.fecha, f]));
  for (const d of dias) porFecha.set(d.fecha, { ...porFecha.get(d.fecha), ...limpiar('consumo', d) });
  const nuevas = [...porFecha.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  await escribirTabla('consumo', columnas, nuevas);
  return nuevas;
}

// Lo que trajo la red se suma a los movimientos: sin duplicar lo que ya está
// (por tx) y completando lo que Fran cargó a mano (ver onchain.juntar).
const ponerMovimientos = (nuevos) => enFila('movimientos', () => ponerMovimientosYa(nuevos));
async function ponerMovimientosYa(nuevos) {
  const { columnas, filas } = await leerTabla('movimientos');
  const r = onchain.juntar(filas, nuevos.map((m) => limpiar('movimientos', m)));
  if (r.sumadas || r.completadas) await escribirTabla('movimientos', columnas, r.filas);
  return { sumadas: r.sumadas, completadas: r.completadas };
}

// Lo que trajo la red de Bitcoin, igual: por tx, completando lo cargado a mano.
const ponerBitcoin = (nuevos) => enFila('bitcoin', () => ponerBitcoinYa(nuevos));
async function ponerBitcoinYa(nuevos) {
  const { columnas, filas } = await leerTabla('bitcoin');
  const r = bitcoin.juntar(filas, nuevos.map((m) => limpiar('bitcoin', m)));
  if (r.sumadas || r.completadas) await escribirTabla('bitcoin', columnas, r.filas);
  return { sumadas: r.sumadas, completadas: r.completadas };
}

// Lo que trajo Binance: los depósitos de pesos a registro.csv (completando
// los cargados a mano) y lo demás a binance.csv.
async function ponerBinance({ depositos, operaciones }) {
  const reg = await enFila('registro', async () => {
    const { columnas, filas } = await leerTabla('registro');
    const r = binance.juntarRegistro(filas, depositos.map((d) => limpiar('registro', d)));
    if (r.sumadas || r.completadas) await escribirTabla('registro', columnas, r.filas);
    return r;
  });
  const ops = await enFila('binance', async () => {
    const { columnas, filas } = await leerTabla('binance');
    const r = binance.juntarOperaciones(filas, operaciones.map((o) => limpiar('binance', o)));
    if (r.sumadas || r.cambiadas) await escribirTabla('binance', columnas, r.filas);
    return r;
  });
  return { depositos: reg.sumadas, completados: reg.completadas, operaciones: ops.sumadas + ops.cambiadas };
}

const INFORME = /^informe-(\d{4}-\d{2}-\d{2})\.md$/;

async function informes() {
  const nombres = await fsp.readdir(ROOT).catch(() => []);
  return nombres.filter((n) => INFORME.test(n)).map((n) => ({ archivo: n, fecha: n.match(INFORME)[1] })).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}

async function informe(archivo) {
  if (!INFORME.test(String(archivo))) throw new Error('ese no es un informe');
  return fsp.readFile(path.join(ROOT, archivo), 'utf8');
}

// El vigía: la carpeta la tocan otros (la tarea del domingo, Claude, Fran a
// mano). Con espera, porque una escritura atómica son varios eventos.
function vigilar(alCambiar) {
  fs.mkdirSync(ROOT, { recursive: true });
  let espera = null;
  const vigia = fs.watch(ROOT, (_tipo, archivo) => {
    if (archivo && !/\.(csv|md)$/.test(String(archivo))) return;
    clearTimeout(espera);
    espera = setTimeout(alCambiar, 300);
  });
  // (sin quien lo escuche, un error del vigía tira la app)
  vigia.on('error', (err) => console.error('[krums] vigía:', err));
  return () => { clearTimeout(espera); vigia.close(); };
}

module.exports = { ROOT, TABLAS, todo, agregar, borrar, ponerConsumo, ponerMovimientos, ponerBitcoin, ponerBinance, informes, informe, vigilar, limpiar };
