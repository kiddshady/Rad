// Krums · cómo se escriben los números y las fechas (a la argentina).

export const nf = (v, d = 0) => Number(v ?? 0).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const ars = (v) => `$ ${nf(v, 0)}`;
export const usd = (v, d = 2) => `USD ${nf(v, d)}`;
export const pct = (v, d = 1) => `${nf(v * 100, d)} %`;
export const fecha = (f) => String(f ?? '').split('-').reverse().join('/');
export const conSigno = (v, f) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v));

export function haceCuanto(ms) {
  if (!ms) return 'nunca';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'recién';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** Un elemento con clase, atributos e hijos. */
export function h(tag, className, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  for (const c of hijos.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
