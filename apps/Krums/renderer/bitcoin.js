// Krums · Bitcoin: cuánto hay y dónde (Binance y la billetera propia), lo que
// costaron las compras, lo que vale hoy y los movimientos. Nació en la 0.5.0,
// antes de tener bitcoin: con todo vacío explica de dónde va a salir cada cosa.

import { swapText } from '/@core/motion.js';
import * as estado from './estado.js';
import { crearTabla } from './tabla.js';
import { h, nf, ars, usd, fecha, conSigno } from './formato.js';
import { tarjeta, avisos, botonActualizar } from './piezas.js';

const btc = (v, signo = false) => `${signo && v > 0 ? '+' : ''}${nf(v, 8)} BTC`;
// Sin los ceros del final, para las líneas de detalle («0,0001», no «0,00010000»)
const corto = (v) => nf(v, 8).replace(/,?0+$/, '');
const TX = /^[0-9a-f]{64}$/i;
export const verEnMempool = (item) => (TX.test(item.tx ?? '')
  ? [{ id: 'ver', label: 'Ver en mempool.space', onSelect: () => window.rad.openExternal(`https://mempool.space/tx/${item.tx}`) }]
  : []);

export function montarBitcoin(el) {
  const aviso = avisos(['bitcoin', 'movimientosBtc', 'binance']);

  const T = {
    total: tarjeta({ id: 'btc-total', t: 'Bitcoin que tenés' }),
    vale: tarjeta({ id: 'btc-vale', t: 'Vale hoy' }),
    precio: tarjeta({ id: 'btc-precio', t: 'Precio de 1 BTC' }),
    pagado: tarjeta({ id: 'btc-pagado', t: 'Lo que pagaste' }),
  };
  const vacio = h('p', 'kr-nota kr-vacio-btc rad-swap');

  const compras = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Operación', f: (x) => x.operacion },
      { t: 'Pesos', num: true, f: (x) => (x.ars ? ars(Number(x.ars)) : '') },
      { t: 'BTC', num: true, ancho: 'minmax(0, 1.1fr)', f: (x) => (x.cantidad ? btc(Number(x.cantidad)) : '') },
      { t: 'Precio', num: true, ancho: 'minmax(0, 1.1fr)', f: (x) => (x.precio_ars ? ars(Number(x.precio_ars)) : '') },
      { t: 'Destino', ancho: 'minmax(0, 1.2fr)', f: (x) => x.destino },
    ],
    clave: (x) => x.ref || `${x.fecha} ${x.hora} ${x._i}`,
    vacio: 'Sin compras ni retiros de BTC en Binance. Cuando compres, aparecen solos.',
    menu: verEnMempool,
  });

  const movs = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Qué pasó', ancho: 'minmax(0, 1.2fr)', f: (x) => x.accion },
      { t: 'BTC', num: true, ancho: 'minmax(0, 1.1fr)', f: (x) => (Number(x.btc) ? btc(Number(x.btc), true) : '') },
      { t: 'Nota', ancho: 'minmax(0, 1.6fr)', f: (x) => x.nota },
    ],
    clave: (x) => x.tx || `${x.fecha} ${x.hora} ${x._i}`,
    vacio: 'Sin movimientos. Con la dirección de tu billetera de Bitcoin en Ajustes se leen solos.',
    menu: verEnMempool,
  });
  const notaMovs = h('p', 'kr-nota rad-swap');

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Bitcoin'), h('p', 'kr-sub', {}, 'Lo que tengas en Binance y en tu billetera propia. Solo datos, sin recomendaciones.')),
      botonActualizar()),
    aviso.el,
    vacio,
    h('div', 'kr-tiles', {}, Object.values(T).map((t) => t.el)),
    h('h2', 'kr-h2', {}, 'Compras y retiros en Binance'),
    compras.el,
    h('h2', 'kr-h2', {}, 'Tu billetera de Bitcoin'),
    movs.el, notaMovs,
  );

  function pintar() {
    const b = estado.bitcoinResumen();
    const dir = estado.bitcoin();
    aviso.poner();

    const nada = !b.total && !b.compras && !dir.configurada && !b.movimientos.length;
    swapText(vacio, nada ? 'Todavía no hay bitcoin a la vista. Si comprás en Binance, la compra y lo que tengas ahí aparecen solos. Si lo pasás a una billetera propia, pegá su dirección pública en Ajustes y se leen el saldo y los movimientos.' : '');
    vacio.toggleAttribute('data-vacio', !nada);

    const donde = [];
    if (b.enBinance != null) donde.push(`${corto(b.enBinance)} en Binance`);
    if (dir.configurada || b.movimientos.length) donde.push(`${corto(b.enBilletera)} en tu billetera`);
    if (b.pendiente) donde.push(`${conSigno(b.pendiente, corto)} esperando bloque`);
    T.total.poner(btc(b.total), donde.join(' · ') || 'sin Binance ni billetera leídas');
    T.vale.poner(b.hoyArs == null ? '-' : ars(b.hoyArs), b.hoyUsd == null ? 'sin precio todavía' : `${usd(b.hoyUsd)} a precio de hoy`);
    T.precio.poner(b.precio == null ? '-' : usd(b.precio, 0), b.precioArs == null ? (estado.cargando('precios') ? 'bajando los precios…' : 'sin precio todavía') : `${ars(b.precioArs)} al dólar cripto de hoy`);
    T.pagado.poner(ars(b.pagadoArs), b.compras
      ? [`${b.compras} ${b.compras === 1 ? 'compra' : 'compras'}`, b.difCompras == null ? null : `diferencia ${conSigno(b.difCompras, ars)}`].filter(Boolean).join(' · ')
      : 'sin compras todavía');

    const conIndice = (filas) => filas.map((f, i) => ({ ...f, _i: i }));
    compras.poner(conIndice((estado.tablas().binance ?? []).filter((x) => x.moneda === 'BTC')));
    movs.poner(conIndice(b.movimientos));

    const partes = [];
    if (b.precioPromedioArs) partes.push(`Precio promedio de tus compras: ${ars(b.precioPromedioArs)} por BTC.`);
    partes.push('Un envío ya incluye la comisión de la red. Clic derecho sobre una fila para verla en mempool.space.');
    if (dir.configurada && dir.cantidad === 1) partes.push('Si tu billetera usa una dirección nueva por cada cobro, sumá las otras en Ajustes (separadas por comas): con una sola se ve solo lo de esa.');
    swapText(notaMovs, partes.join(' '));
  }

  estado.on('cambio', pintar);
  pintar();
}
