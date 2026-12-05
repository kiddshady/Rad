// Krums · las cuentas. Puro: sin DOM ni red, así lo prueba node pelado
// (tools/test-krums-calculo.mjs). Todo lo que la app muestra sale de acá.
//
// Las cuentas son a grandes rasgos y en bruto, como pidió Fran: sin
// comisiones ni gas. Los pesos van al dólar cripto de cada día.

const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const suma = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

/** El punto de la serie de ese día, o el último anterior (fin de semana, feriado). */
export function enFecha(serie, fecha) {
  let mejor = null;
  for (const p of serie) {
    if (p.f <= fecha) mejor = p;
    else break;
  }
  return mejor ?? serie[0] ?? null;
}

/** Los precios de una compra: los de precios_referencia.csv si están (la hora de la compra), si no los del día. */
function preciosDe(fecha, referencias, serie) {
  const r = referencias.find((x) => x.fecha === fecha);
  const p = enFecha(serie, fecha);
  return {
    diem_usd: r ? num(r.diem_usd) : p?.diem_usd ?? 0,
    eth_usd: r ? num(r.eth_usd) : p?.eth_usd ?? 0,
    dolar: p?.dolar ?? 0,
    fuente: r ? r.fuente : 'precio del día',
  };
}

/**
 * Todo el resumen. `vivo` es lo leído en el momento (puede faltar):
 *   { stakingPorDia, saldoUsd } de Venice y { eth, diem } de la billetera.
 */
export function resumir({ registro = [], movimientos = [], consumo = [], referencias = [] }, serie, vivo = {}) {
  const hoy = serie.at(-1);
  const cripto = registro.filter((r) => r.tipo === 'cripto');
  const creditos = registro.filter((r) => r.tipo === 'creditos_venice');

  const puestoCripto = suma(cripto, (r) => num(r.monto_ars));
  const puestoUsd = suma(cripto, (r) => { const d = enFecha(serie, r.fecha)?.dolar; return d ? num(r.monto_ars) / d : 0; });
  const puestoCreditos = suma(creditos, (r) => num(r.monto_ars));
  const conUsd = creditos.filter((r) => num(r.usd_credito) > 0);
  const usdCreditos = suma(conUsd, (r) => num(r.usd_credito));
  const dolarCreditos = usdCreditos ? suma(conUsd, (r) => num(r.monto_ars)) / usdCreditos : null;

  const recibidos = movimientos.filter((m) => m.accion === 'Recibido');
  const recibidoEth = suma(recibidos, (m) => num(m.eth));
  const recibidoDiem = suma(recibidos, (m) => num(m.diem));
  // Lo que llegó, a los precios del momento en que llegó.
  const llegadaUsd = suma(recibidos, (m) => { const p = preciosDe(m.fecha, referencias, serie); return num(m.eth) * p.eth_usd + num(m.diem) * p.diem_usd; });
  const llegadaArs = suma(recibidos, (m) => { const p = preciosDe(m.fecha, referencias, serie); return (num(m.eth) * p.eth_usd + num(m.diem) * p.diem_usd) * p.dolar; });

  const stakingMovs = -suma(movimientos.filter((m) => m.accion.startsWith('Staking')), (m) => num(m.diem));
  const swaps = movimientos.filter((m) => m.accion.startsWith('Swap'));
  const swapEthPorDiem = swaps.length && suma(swaps, (m) => num(m.diem)) ? -suma(swaps, (m) => num(m.eth)) / suma(swaps, (m) => num(m.diem)) : null;

  // Lo vivo le gana a lo que dicen los movimientos: es lo que hay de verdad.
  const staking = vivo.stakingPorDia ?? stakingMovs;
  const ethSuelto = vivo.eth ?? suma(movimientos, (m) => num(m.eth));
  // (lo recibido y lo del swap, menos lo que se puso en staking)
  const diemSuelto = vivo.diem ?? Math.max(0, suma(movimientos, (m) => num(m.diem)));
  const fuenteStaking = vivo.stakingPorDia != null ? 'Venice' : 'movimientos';
  const fuenteBilletera = vivo.eth != null ? 'billetera' : 'movimientos';

  const hoyUsd = hoy ? (staking + diemSuelto) * hoy.diem_usd + ethSuelto * hoy.eth_usd : 0;
  const hoyArs = hoy ? hoyUsd * hoy.dolar : 0;

  const filasConsumo = [...consumo].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const consumoTotal = suma(filasConsumo, (r) => num(r.consumo_usd));
  const consumoDiem = suma(filasConsumo, (r) => num(r.credito_diem_usd));
  const consumoPromedio = filasConsumo.length ? consumoTotal / filasConsumo.length : 0;

  return {
    hoy,
    puestoCripto, puestoUsd, puestoCreditos, usdCreditos, dolarCreditos,
    recibidoEth, recibidoDiem, llegadaUsd, llegadaArs,
    dolarEfectivo: llegadaUsd ? puestoCripto / llegadaUsd : null,
    staking, ethSuelto, diemSuelto, fuenteStaking, fuenteBilletera,
    hoyUsd, hoyArs,
    difUsd: hoyUsd - puestoUsd,
    difArs: hoyArs - puestoCripto,
    swapEthPorDiem,
    creditoDiario: staking,
    saldoUsd: vivo.saldoUsd ?? null,
    consumo: filasConsumo,
    consumoTotal, consumoDiem, consumoPromedio,
    cubierto: consumoPromedio ? staking / consumoPromedio : null,
    diasDeCreditoPorDiem: hoy?.diem_usd ?? null,
  };
}

// ---- La cartera entera (desde la 0.5.0) ----

// A cuánto está cada moneda en dólares. Las estables van a 1; los pesos, al
// dólar cripto del día. Lo que no está acá se muestra sin precio.
const ESTABLES = new Set(['USDT', 'USDC', 'FDUSD', 'DAI']);
function precioUsd(moneda, hoy) {
  if (!hoy) return null;
  if (moneda === 'DIEM') return hoy.diem_usd ?? null;
  if (moneda === 'ETH') return hoy.eth_usd ?? null;
  if (moneda === 'BTC') return hoy.btc_usd ?? null;
  if (moneda === 'ARS') return hoy.dolar ? 1 / hoy.dolar : null;
  if (ESTABLES.has(moneda)) return 1;
  return null;
}
const ORDEN_MONEDAS = ['BTC', 'ETH', 'DIEM', 'ARS'];
export const NOMBRES = { BTC: 'Bitcoin', ETH: 'Ethereum', DIEM: 'DIEM', ARS: 'Pesos' };

/**
 * Qué tenés, dónde y cuánto vale hoy. `vivo` suma a lo de resumir():
 *   binance: { BTC, ETH, ARS, … } (los saldos de Binance; null = sin leer),
 *   btc: lo que hay en la billetera de Bitcoin (null = sin leer).
 * Sin lo vivo, la billetera de Bitcoin sale de sus movimientos.
 */
export function cartera(tablas, serie, vivo = {}) {
  const r = resumir(tablas, serie, vivo);
  const hoy = r.hoy;
  const movsBtc = tablas.bitcoin ?? [];
  const btcBilletera = vivo.btc ?? (movsBtc.length ? Math.max(0, suma(movsBtc, (m) => num(m.btc))) : 0);
  const lugares = [
    { moneda: 'DIEM', lugar: `En staking (según ${r.fuenteStaking === 'Venice' ? 'Venice' : 'tus movimientos'})`, cantidad: r.staking },
    { moneda: 'DIEM', lugar: 'Suelto en la billetera de Base', cantidad: r.diemSuelto },
    { moneda: 'ETH', lugar: 'En la billetera de Base', cantidad: r.ethSuelto },
    { moneda: 'BTC', lugar: vivo.btc != null ? 'En la billetera de Bitcoin' : 'En la billetera de Bitcoin (según tus movimientos)', cantidad: btcBilletera },
  ];
  for (const [moneda, cantidad] of Object.entries(vivo.binance ?? {})) {
    lugares.push({ moneda, lugar: moneda === 'ARS' ? 'En Binance, sin usar' : 'En Binance', cantidad: num(cantidad) });
  }
  const filas = lugares
    .filter((l) => l.cantidad > 0)
    .map((l) => {
      const p = precioUsd(l.moneda, hoy);
      const usd = p == null ? null : l.cantidad * p;
      return { ...l, k: `${l.moneda} ${l.lugar}`, usd, ars: usd == null ? null : usd * hoy.dolar };
    })
    .sort((a, b) => {
      const ia = ORDEN_MONEDAS.indexOf(a.moneda);
      const ib = ORDEN_MONEDAS.indexOf(b.moneda);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (b.usd ?? 0) - (a.usd ?? 0);
    });
  const porMoneda = {};
  for (const f of filas) {
    const m = (porMoneda[f.moneda] ??= { cantidad: 0, usd: 0, ars: 0, conPrecio: true });
    m.cantidad += f.cantidad;
    if (f.usd == null) m.conPrecio = false;
    else { m.usd += f.usd; m.ars += f.ars; }
  }
  const totalUsd = suma(filas, (f) => f.usd ?? 0);
  const totalArs = suma(filas, (f) => f.ars ?? 0);
  return {
    hoy,
    filas,
    porMoneda,
    sinPrecio: filas.filter((f) => f.usd == null).map((f) => f.moneda),
    binanceLeido: vivo.binance != null,
    puestoCripto: r.puestoCripto,
    puestoUsd: r.puestoUsd,
    totalUsd, totalArs,
    difUsd: totalUsd - r.puestoUsd,
    difArs: totalArs - r.puestoCripto,
  };
}

/**
 * Lo de Bitcoin: cuánto hay y dónde, lo que costaron las compras en Binance y
 * lo que vale hoy. Las compras al precio exacto de binance.csv; la billetera,
 * lo vivo o sus movimientos.
 */
export function resumenBitcoin(tablas, serie, vivo = {}) {
  const hoy = serie.at(-1) ?? null;
  const compras = (tablas.binance ?? []).filter((b) => b.moneda === 'BTC' && b.operacion === 'Compra');
  const pagadoArs = suma(compras, (b) => num(b.ars));
  const comprado = suma(compras, (b) => num(b.cantidad));
  const movs = tablas.bitcoin ?? [];
  const enBilletera = vivo.btc ?? (movs.length ? Math.max(0, suma(movs, (m) => num(m.btc))) : 0);
  const enBinance = vivo.binance ? num(vivo.binance.BTC) : null;
  const total = enBilletera + (enBinance ?? 0);
  const precio = hoy?.btc_usd ?? null;
  const hoyUsd = precio == null ? null : total * precio;
  const compradoHoyArs = precio == null ? null : comprado * precio * hoy.dolar;
  return {
    hoy, precio,
    precioArs: precio == null ? null : precio * hoy.dolar,
    compras: compras.length, pagadoArs, comprado,
    precioPromedioArs: comprado ? pagadoArs / comprado : null,
    enBilletera, enBinance, total,
    fuenteBilletera: vivo.btc != null ? 'red' : movs.length ? 'movimientos' : null,
    pendiente: vivo.btcPendiente ?? 0,
    hoyUsd, hoyArs: hoyUsd == null ? null : hoyUsd * hoy.dolar,
    compradoHoyArs,
    difCompras: compradoHoyArs == null || !comprado ? null : compradoHoyArs - pagadoArs,
    movimientos: movs,
  };
}

/** Las relaciones de un punto de la serie (BTC puede faltar: null). */
export const relaciones = (p) => p && ({
  diem_usd: p.diem_usd,
  diem_ars: p.diem_usd * p.dolar,
  diem_eth: p.diem_usd / p.eth_usd,
  eth_ars: p.eth_usd * p.dolar,
  btc_usd: p.btc_usd ?? null,
  btc_ars: p.btc_usd == null ? null : p.btc_usd * p.dolar,
  eth_btc: p.btc_usd == null ? null : p.eth_usd / p.btc_usd,
  dolar: p.dolar,
});

/** La tabla de relaciones: hoy, al comprar y hacia atrás. */
export function tablaRelaciones(serie, referencias = [], swapEthPorDiem = null) {
  const hoy = serie.at(-1);
  if (!hoy) return [];
  const atras = (dias) => enFecha(serie, new Date(Date.parse(hoy.f) - dias * 864e5).toISOString().slice(0, 10));
  const filas = [{ nombre: 'Hoy', ...relaciones(hoy) }];
  const ref = referencias[0];
  if (ref) {
    const dia = enFecha(serie, ref.fecha);
    filas.push({ nombre: `Al comprar (${fechaCorta(ref.fecha)})`, ...relaciones({ diem_usd: num(ref.diem_usd), eth_usd: num(ref.eth_usd), btc_usd: num(ref.btc_usd) || dia?.btc_usd || null, dolar: dia?.dolar ?? hoy.dolar }) });
  }
  for (const [d, n] of [[30, 'Hace 1 mes'], [90, 'Hace 3 meses'], [180, 'Hace 6 meses'], [364, 'Hace 1 año']]) {
    const p = atras(d);
    if (p && p !== hoy) filas.push({ nombre: n, ...relaciones(p) });
  }
  if (swapEthPorDiem) filas.push({ nombre: 'Tu swap', diem_eth: swapEthPorDiem, soloEth: true });
  return filas;
}

export const fechaCorta = (f) => String(f).split('-').reverse().join('/');
