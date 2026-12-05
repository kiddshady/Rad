// Krums · DIEM: el staking, el crédito diario, el saldo de Venice, el camino
// de la compra (lo puesto, lo que llegó a la billetera de Base y lo que vale
// hoy) y el consumo de la API contra el crédito.
//
// Hasta la 0.4.x esto era el Resumen. Desde la 0.5.0 el Resumen es la cartera
// entera (DIEM, ETH, Bitcoin y lo que quede en Binance) y esto, lo del DIEM.

import { swapText } from '/@core/motion.js';
import * as estado from './estado.js';
import { crearTabla } from './tabla.js';
import { h, nf, ars, usd, pct, fecha, conSigno } from './formato.js';
import { tarjeta, avisos, botonActualizar } from './piezas.js';

export function montarDiem(el) {
  const aviso = avisos(['venice', 'billetera', 'movimientos']);

  const T = {
    staking: tarjeta({ id: 'staking', t: 'DIEM en staking' }),
    credito: tarjeta({ id: 'credito', t: 'Crédito diario del DIEM' }),
    saldo: tarjeta({ id: 'saldo', t: 'Saldo en Venice' }),
    creditos: tarjeta({ id: 'creditos', t: 'Pagado en créditos de Venice' }),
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
      h('div', '', {}, h('h1', 'kr-h1', {}, 'DIEM'), h('p', 'kr-sub', {}, 'El crédito de Venice: el staking, lo que rinde por día y lo que se consume.')),
      botonActualizar()),
    aviso.el,
    h('div', 'kr-tiles', {}, Object.values(T).map((t) => t.el)),
    h('h2', 'kr-h2', {}, 'El camino de la compra: lo que llegó a la billetera de Base'),
    posicion.el, notaPosicion,
    h('h2', 'kr-h2', {}, 'Consumo de la API contra el crédito del DIEM'),
    consumo.el, notaConsumo,
  );

  function pintar() {
    const r = estado.resumen();
    aviso.poner();

    T.staking.poner(nf(r.staking, 4), `según ${r.fuenteStaking === 'Venice' ? 'Venice' : 'tus movimientos'}${r.diemSuelto ? ` · ${nf(r.diemSuelto, 4)} suelto` : ''}`);
    T.credito.poner(usd(r.creditoDiario, 4), `${usd(r.creditoDiario * 30)} por mes, si se usa todo`);
    const v = estado.venice();
    T.saldo.poner(r.saldoUsd != null ? usd(r.saldoUsd) : '-', v.estado === 'lista' ? `${nf((r.saldoUsd ?? 0) * 100)} créditos` : 'cargá la API key en Ajustes');
    T.creditos.poner(ars(r.puestoCreditos), r.usdCreditos ? `${usd(r.usdCreditos, 0)} de crédito · dólar a $ ${nf(r.dolarCreditos)}` : 'aparte de lo de cripto');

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
      partes.push('Esta cuenta mira solo la billetera de Base: lo de Binance y Bitcoin está en el Resumen.');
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
