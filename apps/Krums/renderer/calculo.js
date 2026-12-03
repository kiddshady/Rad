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

/** Las relaciones de un punto de la serie. */
export const relaciones = (p) => p && ({
  diem_usd: p.diem_usd,
  diem_ars: p.diem_usd * p.dolar,
  diem_eth: p.diem_usd / p.eth_usd,
  eth_ars: p.eth_usd * p.dolar,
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
    filas.push({ nombre: `Al comprar (${fechaCorta(ref.fecha)})`, ...relaciones({ diem_usd: num(ref.diem_usd), eth_usd: num(ref.eth_usd), dolar: dia?.dolar ?? hoy.dolar }) });
  }
  for (const [d, n] of [[30, 'Hace 1 mes'], [90, 'Hace 3 meses'], [180, 'Hace 6 meses'], [364, 'Hace 1 año']]) {
    const p = atras(d);
    if (p && p !== hoy) filas.push({ nombre: n, ...relaciones(p) });
  }
  if (swapEthPorDiem) filas.push({ nombre: 'Tu swap', diem_eth: swapEthPorDiem, soloEth: true });
  return filas;
}

export const fechaCorta = (f) => String(f).split('-').reverse().join('/');
