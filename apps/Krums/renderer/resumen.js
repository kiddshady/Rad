// Krums · Resumen: lo puesto, lo que vale hoy, el crédito y el consumo.

import { swapText } from '/@core/motion.js';
import { setBusy } from '/@core/busy.js';
import * as estado from './estado.js';
import { crearTabla } from './tabla.js';
import { h, nf, ars, usd, pct, fecha, conSigno } from './formato.js';
import { icono } from './iconos.js';

function tarjeta(k) {
  const v = h('div', 'kr-tile-v rad-swap');
  const d = h('div', 'kr-tile-d rad-swap');
  const el = h('div', 'kr-tile', { 'data-k': k.id }, h('div', 'kr-tile-k', {}, k.t), v, d);
  return { el, poner: (valor, detalle) => { swapText(v, valor); swapText(d, detalle); } };
}

export function montarResumen(el) {
  const boton = h('button', 'rad-button', { type: 'button', 'data-rad-tip': 'Baja los precios de nuevo y vuelve a leer Venice y la billetera' }, icono('recargar'), h('span', '', {}, 'Actualizar'));
  boton.addEventListener('click', async () => {
    if (boton.getAttribute('aria-busy') === 'true') return;
    setBusy(boton, true);
    await estado.recargarTodo(true);
    setBusy(boton, false);
  });
  const avisos = h('div', 'kr-avisos rad-swap');

  const T = {
    cripto: tarjeta({ id: 'cripto', t: 'Puesto en cripto' }),
    creditos: tarjeta({ id: 'creditos', t: 'Pagado en créditos de Venice' }),
    staking: tarjeta({ id: 'staking', t: 'DIEM en staking' }),
    credito: tarjeta({ id: 'credito', t: 'Crédito diario del DIEM' }),
    saldo: tarjeta({ id: 'saldo', t: 'Saldo en Venice' }),
  };

  const posicion = crearTabla({
    columnas: [
      { t: '', ancho: 'minmax(0, 2.4fr)', f: (x) => x.n },
      { t: 'USD', num: true, f: (x) => x.u },
      { t: 'Pesos', num: true, f: (x) => x.a },
    ],
    clave: (x) => x.k,
  });
  const notaPosicion = h('p', 'kr-nota rad-swap');

  const consumo = crearTabla({
    columnas: [
      { t: 'Fecha', f: (x) => x.fecha },
      { t: 'Consumo', num: true, f: (x) => x.total },
      { t: 'Pagado con el DIEM', num: true, f: (x) => x.diem },
      { t: 'Origen', ancho: 'minmax(0, 1.4fr)', f: (x) => x.nota },
    ],
    clave: (x) => x.k,
    vacio: 'Todavía no hay consumo cargado. Con la API key de Venice en Ajustes se lee solo.',
  });
  const notaConsumo = h('p', 'kr-nota rad-swap');

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Resumen'), h('p', 'kr-sub', {}, 'Lo puesto desde el 1 de diciembre de 2026. Solo datos, sin recomendaciones.')),
      boton),
    avisos,
    h('div', 'kr-tiles', {}, Object.values(T).map((t) => t.el)),
    h('h2', 'kr-h2', {}, 'Lo que llegó y lo que vale hoy'),
    posicion.el, notaPosicion,
    h('h2', 'kr-h2', {}, 'Consumo de la API contra el crédito del DIEM'),
    consumo.el, notaConsumo,
  );

  function pintar() {
    const r = estado.resumen();
    const p = estado.precios();
    const errores = estado.errores();
    const lista = Object.entries(errores).map(([que, e]) => `${{ precios: 'Precios', venice: 'Venice', billetera: 'Billetera', movimientos: 'Movimientos', binance: 'Binance', datos: 'Datos' }[que] ?? que}: ${e}`);
    if (p?.error) lista.push(`Precios: se muestran los últimos que se bajaron (${p.error})`);
    swapText(avisos, lista.join(' · '));
    avisos.toggleAttribute('data-vacio', !lista.length);

    T.cripto.poner(ars(r.puestoCripto), r.puestoUsd ? `${usd(r.puestoUsd)} al dólar cripto del día` : 'bruto, sin comisiones ni gas');
    T.creditos.poner(ars(r.puestoCreditos), r.usdCreditos ? `${usd(r.usdCreditos, 0)} de crédito · dólar a $ ${nf(r.dolarCreditos)}` : 'aparte de lo de cripto');
    T.staking.poner(nf(r.staking, 4), `según ${r.fuenteStaking === 'Venice' ? 'Venice' : 'tus movimientos'}${r.ethSuelto ? ` · ${nf(r.ethSuelto, 4)} ETH sueltos` : ''}`);
    T.credito.poner(usd(r.creditoDiario, 4), `${usd(r.creditoDiario * 30)} por mes, si se usa todo`);
    const v = estado.venice();
    T.saldo.poner(r.saldoUsd != null ? usd(r.saldoUsd) : '-', v.estado === 'lista' ? `${nf((r.saldoUsd ?? 0) * 100)} créditos` : 'cargá la API key en Ajustes');

    if (!r.hoy) {
      posicion.poner([]);
      swapText(notaPosicion, estado.cargando('precios') ? 'Bajando los precios…' : 'Sin precios todavía.');
    } else {
      posicion.poner([
        { k: 'puesto', n: 'Pusiste (bruto), al dólar cripto de ese día', u: usd(r.puestoUsd), a: ars(r.puestoCripto) },
        { k: 'llego', n: `Llegó a la billetera: ${nf(r.recibidoDiem, 4)} DIEM + ${nf(r.recibidoEth, 4)} ETH, a precio de ese momento`, u: usd(r.llegadaUsd), a: ars(r.llegadaArs) },
        { k: 'hoy', n: `Hoy: ${nf(r.staking + r.diemSuelto, 4)} DIEM + ${nf(r.ethSuelto, 4)} ETH, a precio de hoy`, u: usd(r.hoyUsd), a: ars(r.hoyArs) },
        { k: 'dif', _clase: 'kr-fila-total', n: 'Diferencia de hoy contra lo puesto', u: conSigno(r.difUsd, (x) => usd(x)), a: conSigno(r.difArs, ars) },
      ]);
      const partes = [];
      if (r.dolarEfectivo) partes.push(`Dólar efectivo de la compra: $ ${nf(r.dolarEfectivo)} (lo puesto dividido por lo que llegó).`);
      partes.push(`Precios de hoy: DIEM ${usd(r.hoy.diem_usd, 0)}, ETH ${usd(r.hoy.eth_usd, 0)}, dólar cripto $ ${nf(r.hoy.dolar)}.`);
      partes.push(`A ese precio, 1 DIEM cuesta lo mismo que ${nf(r.diasDeCreditoPorDiem)} días de crédito.`);
      swapText(notaPosicion, partes.join(' '));
    }

    consumo.poner(r.consumo.map((c) => ({ k: c.fecha, fecha: fecha(c.fecha), total: usd(Number(c.consumo_usd), 2), diem: usd(Number(c.credito_diem_usd), 2), nota: c.nota || 'a mano' })));
    swapText(notaConsumo, r.consumo.length
      ? `Total: ${usd(r.consumoTotal)} (${usd(r.consumoDiem)} con el DIEM). Promedio: ${usd(r.consumoPromedio)} por día. El crédito diario del DIEM es ${r.cubierto != null ? pct(r.cubierto) : '-'} de ese promedio. Venice gasta primero el crédito del DIEM y después el saldo en USD; 1 USD = 100 créditos.`
      : '');
  }

  estado.on('cambio', pintar);
  pintar();
}
