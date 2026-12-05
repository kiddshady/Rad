// Krums · Relaciones: los gráficos (DIEM y ETH, y desde la 0.5.0 Bitcoin) y
// las tablas de relaciones.

import { ms } from '/@core/motion.js';
import * as estado from './estado.js';
import { crearGrafico } from './graficos.js';
import { crearTabla } from './tabla.js';
import { tablaRelaciones, relaciones } from './calculo.js';
import { h, nf, ars, usd } from './formato.js';

const miles = (v) => (v >= 1e6 ? `${nf(v / 1e6, 2)} M` : v >= 1e4 ? `${nf(v / 1e3, 0)} mil` : nf(v, v < 10 ? 3 : 0));
const GRAFICOS = [
  { k: 'diem_usd', titulo: 'DIEM en USD (= días de crédito que cuesta 1 DIEM)', formato: (v) => usd(v, 0), corto: (v) => nf(v) },
  { k: 'diem_ars', titulo: 'DIEM en pesos', formato: ars, corto: miles },
  { k: 'diem_eth', titulo: 'DIEM en ETH (cuántos ETH vale 1 DIEM)', formato: (v) => `${nf(v, 3)} ETH`, corto: (v) => nf(v, 3) },
  { k: 'eth_ars', titulo: 'ETH en pesos', formato: ars, corto: miles },
  { k: 'btc_usd', titulo: 'BTC en USD', formato: (v) => usd(v, 0), corto: miles },
  { k: 'btc_ars', titulo: 'BTC en pesos', formato: ars, corto: miles },
];
const PERIODOS = [[365, '1 año'], [180, '6 meses'], [90, '3 meses'], [30, '1 mes']];

export function montarRelaciones(el) {
  let dias = 90;
  const botones = PERIODOS.map(([d, t]) => {
    const b = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-dias': d, 'aria-pressed': String(d === dias) }, t);
    b.addEventListener('click', () => {
      if (d === dias) return;
      dias = d;
      for (const o of botones) o.setAttribute('aria-pressed', String(o === b));
      cambiarPeriodo();
    });
    return b;
  });
  const graficos = GRAFICOS.map((g) => ({ ...g, c: crearGrafico(g) }));
  const grilla = h('div', 'kr-graficos', {}, graficos.map((g) => g.c.el));
  const tabla = crearTabla({
    columnas: [
      { t: '', ancho: 'minmax(0, 1.5fr)', f: (x) => x.nombre },
      { t: 'DIEM en USD', num: true, f: (x) => (x.soloEth ? '-' : usd(x.diem_usd, 0)) },
      { t: 'DIEM en pesos', num: true, f: (x) => (x.soloEth ? '-' : ars(x.diem_ars)) },
      { t: 'DIEM en ETH', num: true, f: (x) => nf(x.diem_eth, 3) },
      { t: 'ETH en pesos', num: true, f: (x) => (x.soloEth ? '-' : ars(x.eth_ars)) },
      { t: 'Dólar cripto', num: true, f: (x) => (x.soloEth ? '-' : ars(x.dolar)) },
    ],
    clave: (x) => x.nombre,
    vacio: 'Bajando los precios…',
  });
  const sinBtc = (v, f) => (v == null ? '-' : f(v));
  const tablaBtc = crearTabla({
    columnas: [
      { t: '', ancho: 'minmax(0, 1.5fr)', f: (x) => x.nombre },
      { t: 'BTC en USD', num: true, f: (x) => sinBtc(x.btc_usd, (v) => usd(v, 0)) },
      { t: 'BTC en pesos', num: true, f: (x) => sinBtc(x.btc_ars, ars) },
      { t: 'ETH en BTC', num: true, f: (x) => sinBtc(x.eth_btc, (v) => nf(v, 5)) },
      { t: 'Dólar cripto', num: true, f: (x) => ars(x.dolar) },
    ],
    clave: (x) => x.nombre,
    vacio: 'Bajando los precios…',
  });

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Relaciones'), h('p', 'kr-sub', {}, 'Los pesos van al dólar cripto de cada día (lo que se paga en un exchange), no al ARS de CoinGecko.')),
      h('div', 'kr-segmentado', { role: 'group', 'aria-label': 'Período' }, botones)),
    grilla,
    h('div', 'kr-ley', {}, h('span', 'kr-ley-linea'), 'precio de cada día', h('span', 'kr-ley-compra'), 'tu compra'),
    h('h2', 'kr-h2', {}, 'DIEM y ETH'),
    tabla.el,
    h('h2', 'kr-h2', {}, 'Bitcoin'),
    tablaBtc.el,
  );

  function dibujar() {
    const serie = estado.serie();
    if (!serie.length) return;
    const hasta = serie.at(-1).f;
    const desde = new Date(Date.parse(hasta) - dias * 864e5).toISOString().slice(0, 10);
    const tramo = serie.filter((p) => p.f >= desde);
    const compra = estado.tablas().registro.find((r) => r.tipo === 'cripto')?.fecha ?? null;
    // (BTC puede faltar en algún día: esos días no se dibujan)
    for (const g of graficos) g.c.poner(tramo.map((p) => ({ f: p.f, v: relaciones(p)[g.k] })).filter((p) => p.v != null && Number.isFinite(p.v)), { compra, largo: dias > 180 });
  }

  // Cambio de período: en orden, lo viejo se va y entra lo nuevo.
  let espera = null;
  function cambiarPeriodo() {
    clearTimeout(espera);
    grilla.setAttribute('data-cambiando', '');
    espera = setTimeout(() => { dibujar(); grilla.removeAttribute('data-cambiando'); }, ms('dur-fast'));
  }

  let ultimaSerie = null;
  function pintar() {
    const serie = estado.serie();
    if (serie !== ultimaSerie) { ultimaSerie = serie; dibujar(); }
    const r = estado.resumen();
    const filas = tablaRelaciones(serie, estado.tablas().referencias, r.swapEthPorDiem);
    tabla.poner(filas);
    tablaBtc.poner(filas.filter((x) => !x.soloEth));
  }
  estado.on('cambio', pintar);
  pintar();
}
