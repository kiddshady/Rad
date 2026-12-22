// Krums · Resumen: la cartera entera. Lo puesto, lo que vale hoy, qué tenés
// y dónde (Venice, la billetera de Base, la de Bitcoin, Binance) y cómo se
// reparte entre monedas. Lo propio de cada una está en su pestaña (DIEM,
// Bitcoin).

import { swapText } from '/@core/motion.js';
import * as estado from './estado.js';
import { crearTabla } from './tabla.js';
import { NOMBRES } from './calculo.js';
import { h, nf, ars, usd, pct, conSigno } from './formato.js';
import { tarjeta, avisos, botonActualizar } from './piezas.js';

// Cuántos decimales según la moneda: BTC llega a los satoshis, los pesos van enteros.
const DECIMALES = { BTC: 8, ETH: 6, DIEM: 4, ARS: 2 };
export const cantidad = (moneda, v) => `${nf(v, DECIMALES[moneda] ?? 4)} ${moneda}`;

export function montarResumen(el) {
  const aviso = avisos();

  const T = {
    cripto: tarjeta({ id: 'cripto', t: 'Puesto en cripto' }),
    vale: tarjeta({ id: 'vale', t: 'Vale hoy' }),
    dif: tarjeta({ id: 'dif', t: 'Diferencia' }),
  };

  const donde = crearTabla({
    columnas: [
      { t: 'Moneda', ancho: 'minmax(0, .8fr)', f: (x) => x.nombre },
      { t: 'Dónde', ancho: 'minmax(0, 1.8fr)', f: (x) => x.lugar },
      { t: 'Cantidad', num: true, ancho: 'minmax(0, 1.2fr)', f: (x) => x.cant },
      { t: 'USD', num: true, f: (x) => x.u },
      { t: 'Pesos', num: true, f: (x) => x.a },
    ],
    clave: (x) => x.k,
    vacio: 'Todavía no hay nada a la vista.',
    className: 'kr-tabla-donde',
  });
  const notaDonde = h('p', 'kr-nota rad-swap');

  const reparto = crearTabla({
    columnas: [
      { t: 'Moneda', ancho: 'minmax(0, 1.2fr)', f: (x) => x.nombre },
      { t: 'Cantidad', num: true, ancho: 'minmax(0, 1.2fr)', f: (x) => x.cant },
      { t: 'USD', num: true, f: (x) => x.u },
      { t: 'Pesos', num: true, f: (x) => x.a },
      { t: 'Parte', num: true, ancho: 'minmax(0, .6fr)', f: (x) => x.p },
    ],
    clave: (x) => x.k,
    vacio: 'Sin precios todavía.',
    className: 'kr-tabla-reparto',
  });

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Resumen'), h('p', 'kr-sub', {}, 'Todo lo tuyo junto, desde el 1 de diciembre de 2026. Solo datos, sin recomendaciones.')),
      botonActualizar()),
    aviso.el,
    h('div', 'kr-tiles', {}, Object.values(T).map((t) => t.el)),
    h('h2', 'kr-h2', {}, 'Qué tenés y dónde'),
    donde.el, notaDonde,
    h('h2', 'kr-h2', {}, 'Cómo se reparte'),
    reparto.el,
  );

  function pintar() {
    const c = estado.cartera();
    aviso.poner();

    T.cripto.poner(ars(c.puestoCripto), c.puestoUsd ? `${usd(c.puestoUsd)} al dólar cripto del día` : 'bruto, sin comisiones ni gas');
    if (!c.hoy) {
      T.vale.poner('-', estado.cargando('precios') ? 'bajando los precios…' : 'sin precios todavía');
      T.dif.poner('-', '');
    } else {
      // Si lo de Binance falta, el total (y la diferencia) no lo cuentan: se dice ahí mismo.
      const falta = c.binanceLeido ? '' : estado.cargando('binance') ? ' · leyendo Binance…' : estado.errores().binance || estado.binance().errorSaldos ? ' · sin lo de Binance' : '';
      T.vale.poner(ars(c.totalArs), `${usd(c.totalUsd)} a precio de hoy${falta}`);
      T.dif.poner(conSigno(c.difArs, ars), c.puestoCripto ? `${conSigno(c.difUsd, (x) => usd(x))} · ${conSigno(c.difArs / c.puestoCripto, (x) => pct(x))}` : '');
    }

    const filas = c.filas.map((f) => ({
      k: f.k,
      nombre: NOMBRES[f.moneda] ?? f.moneda,
      lugar: f.lugar,
      cant: f.moneda === 'ARS' ? ars(f.cantidad) : cantidad(f.moneda, f.cantidad),
      u: f.usd == null ? 'sin precio' : usd(f.usd),
      a: f.ars == null ? '' : ars(f.ars),
    }));
    if (filas.length && c.hoy) filas.push({ k: 'total', _clase: 'kr-fila-total', nombre: 'Total', lugar: '', cant: '', u: usd(c.totalUsd), a: ars(c.totalArs) });
    donde.poner(filas);

    const partes = [];
    if (!c.binanceLeido) partes.push('Lo que haya en Binance se suma cuando se lee (con las llaves en las variables de usuario).');
    else partes.push('Binance: lo de Spot y Fondos (lo que esté en Earn no se ve).');
    if (c.sinPrecio.length) partes.push(`Sin precio en la app: ${[...new Set(c.sinPrecio)].join(', ')} (no entra en el total).`);
    partes.push('Los pesos al dólar cripto de hoy; todo en bruto, sin comisiones ni gas.');
    swapText(notaDonde, partes.join(' '));

    reparto.poner(c.hoy ? Object.entries(c.porMoneda).map(([m, x]) => ({
      k: m,
      nombre: NOMBRES[m] ?? m,
      cant: m === 'ARS' ? ars(x.cantidad) : cantidad(m, x.cantidad),
      u: x.conPrecio ? usd(x.usd) : 'sin precio',
      a: x.conPrecio ? ars(x.ars) : '',
      p: x.conPrecio && c.totalUsd ? pct(x.usd / c.totalUsd) : '',
    })) : []);
  }

  estado.on('cambio', pintar);
  pintar();
}
