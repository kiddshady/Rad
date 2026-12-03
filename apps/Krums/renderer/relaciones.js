// Krums · Relaciones: los cuatro gráficos y la tabla de relaciones.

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

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Relaciones'), h('p', 'kr-sub', {}, 'Los pesos van al dólar cripto de cada día (lo que se paga en un exchange), no al ARS de CoinGecko.')),
      h('div', 'kr-segmentado', { role: 'group', 'aria-label': 'Período' }, botones)),
    grilla,
    h('div', 'kr-ley', {}, h('span', 'kr-ley-linea'), 'precio de cada día', h('span', 'kr-ley-compra'), 'tu compra'),
    h('h2', 'kr-h2', {}, 'Tabla de relaciones'),
    tabla.el,
  );

  function dibujar() {
    const serie = estado.serie();
    if (!serie.length) return;
    const hasta = serie.at(-1).f;
    const desde = new Date(Date.parse(hasta) - dias * 864e5).toISOString().slice(0, 10);
    const tramo = serie.filter((p) => p.f >= desde);
    const compra = estado.tablas().registro.find((r) => r.tipo === 'cripto')?.fecha ?? null;
    for (const g of graficos) g.c.poner(tramo.map((p) => ({ f: p.f, v: relaciones(p)[g.k] })), { compra, largo: dias > 180 });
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
    tabla.poner(tablaRelaciones(serie, estado.tablas().referencias, r.swapEthPorDiem));
  }
  estado.on('cambio', pintar);
  pintar();
}
