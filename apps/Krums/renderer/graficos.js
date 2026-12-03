// Krums · un gráfico de línea en SVG, con cruz y globo al pasar el mouse.
//
// Una serie por gráfico (nunca dos ejes): DIEM en USD, DIEM en pesos, DIEM en
// ETH y ETH en pesos van en cuatro gráficos chicos. La línea es el acento de
// la piel; la compra, una vertical punteada en el color de aviso. Los colores
// salen de los tokens: el gráfico se viste con la piel que tenga la app.

import { fecha } from './formato.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
const W = 520;
const H = 210;
const M = { l: 6, r: 66, t: 10, b: 22 };

/**
 * Dibuja `puntos` ([{ f, v }]) en `svg`. `formato` escribe un valor; `corto`,
 * el de las marcas del eje. `compra` es la fecha a marcar. Devuelve cómo
 * ubicar un punto (para la cruz).
 */
function dibujar(svg, puntos, { corto, compra, largo }) {
  svg.replaceChildren();
  if (puntos.length < 2) return null;
  const vals = puntos.map((p) => p.v);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || hi * 0.05 || 1;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const x = (i) => M.l + ((W - M.l - M.r) * i) / (puntos.length - 1);
  const y = (v) => M.t + (H - M.t - M.b) * (1 - (v - lo) / (hi - lo));

  for (let g = 0; g <= 3; g++) {
    const v = lo + ((hi - lo) * g) / 3;
    svg.append(el('line', { class: 'kr-g-grilla', x1: M.l, x2: W - M.r, y1: y(v), y2: y(v) }));
    const t = el('text', { class: 'kr-g-eje', x: W - M.r + 6, y: y(v) + 4 });
    t.textContent = corto(v);
    svg.append(t);
  }
  [0, Math.floor((puntos.length - 1) / 2), puntos.length - 1].forEach((i, j) => {
    const t = el('text', { class: 'kr-g-eje', x: x(i), y: H - 6, 'text-anchor': ['start', 'middle', 'end'][j] });
    t.textContent = largo ? fecha(puntos[i].f).slice(0, 5) + '/' + puntos[i].f.slice(2, 4) : fecha(puntos[i].f).slice(0, 5);
    svg.append(t);
  });
  const ci = puntos.findIndex((p) => p.f === compra);
  if (ci >= 0) svg.append(el('line', { class: 'kr-g-compra', x1: x(ci), x2: x(ci), y1: M.t, y2: H - M.b }));
  svg.append(el('path', { class: 'kr-g-linea', d: puntos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('') }));
  return { x, y };
}

export function crearGrafico({ titulo, formato, corto }) {
  const card = document.createElement('div');
  card.className = 'kr-grafico';
  const h = document.createElement('h3');
  h.className = 'kr-grafico-t';
  h.textContent = titulo;
  const ahora = document.createElement('p');
  ahora.className = 'kr-grafico-hoy';
  const lienzo = document.createElement('div');
  lienzo.className = 'kr-grafico-lienzo';
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': titulo });
  const cruz = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'kr-g-capa', 'aria-hidden': 'true' });
  const linea = el('line', { class: 'kr-g-cruz', y1: M.t, y2: H - M.b });
  const punto = el('circle', { class: 'kr-g-punto', r: 4 });
  cruz.append(linea, punto);
  const globo = document.createElement('div');
  globo.className = 'kr-globo';
  lienzo.append(svg, cruz, globo);
  card.append(h, ahora, lienzo);

  let puntos = [];
  let geo = null;
  let compra = null;

  lienzo.addEventListener('pointermove', (ev) => {
    if (!geo) return;
    const b = lienzo.getBoundingClientRect();
    const px = ((ev.clientX - b.left) / b.width) * W;
    const i = Math.max(0, Math.min(puntos.length - 1, Math.round(((px - M.l) / (W - M.l - M.r)) * (puntos.length - 1))));
    const p = puntos[i];
    linea.setAttribute('x1', geo.x(i));
    linea.setAttribute('x2', geo.x(i));
    punto.setAttribute('cx', geo.x(i));
    punto.setAttribute('cy', geo.y(p.v));
    globo.replaceChildren();
    const t = document.createElement('div');
    t.className = 'kr-globo-f';
    t.textContent = fecha(p.f) + (p.f === compra ? ' · tu compra' : '');
    const v = document.createElement('div');
    v.className = 'kr-globo-v';
    v.textContent = formato(p.v);
    globo.append(t, v);
    const izq = ev.clientX - b.left;
    globo.style.setProperty('--x', `${izq > b.width - 160 ? izq - 150 : izq + 14}px`);
    globo.style.setProperty('--y', `${ev.clientY - b.top - 18}px`);
    card.toggleAttribute('data-hover', true);
  });
  lienzo.addEventListener('pointerleave', () => card.toggleAttribute('data-hover', false));

  return {
    el: card,
    /** Nuevos puntos ([{ f, v }]), con la fecha de la compra a marcar. */
    poner(nuevos, { compra: c = null, largo = false } = {}) {
      puntos = nuevos;
      compra = c;
      geo = dibujar(svg, puntos, { corto, compra, largo });
      ahora.textContent = puntos.length ? `Hoy: ${formato(puntos.at(-1).v)}` : 'Sin datos';
    },
  };
}
