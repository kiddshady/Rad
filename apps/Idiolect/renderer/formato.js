// Idiolect · el formato de glosario.md, del lado del renderer.
//
// El archivo lo escribe el proceso principal (main/glosario.cjs). Esto es el
// MISMO renglón, armado acá para que el panel «Así le llega a Claude» y la
// línea de la ficha cambien mientras Fran escribe, sin esperar al guardado.
// Tienen que dar exactamente lo mismo: lo comprueba
// tools/test-idiolect-glosario.mjs con todas las entradas de prueba.

/** Para comparar y buscar: sin tildes, sin mayúsculas, sin espacios de más. */
export function plegar(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Las etiquetas como las guarda el main: plegadas, sin vacías ni repetidas. */
export function etiquetasDe(texto) {
  const lista = Array.isArray(texto) ? texto : String(texto ?? '').split(',');
  return [...new Set(lista.map(plegar).filter(Boolean))];
}

export const esEvitar = (e) => e?.clase === 'evitar';

/** Lo que el main guardaría de esta entrada (los campos que van al .md). */
export function limpia(e) {
  if (esEvitar(e)) {
    return {
      ...e,
      expresion: String(e.expresion ?? '').trim(),
      mejor: String(e.mejor ?? '').trim(),
      notas: String(e.notas ?? '').trim(),
    };
  }
  return {
    ...e,
    expresion: String(e.expresion ?? '').trim(),
    significa: String(e.significa ?? '').trim(),
    ejemplo: String(e.ejemplo ?? '').trim(),
    notas: String(e.notas ?? '').trim(),
    etiquetas: etiquetasDe(e.etiquetas),
    confirmada: Boolean(e.confirmada),
    gusta: e.gusta === true,
  };
}

/** Si llega al .md: sin expresión o sin significado, el main la deja afuera
    (a una expresión a evitar le alcanza con la expresión). */
export const llega = (e) => Boolean(limpia(e).expresion && (esEvitar(e) || limpia(e).significa));

export const orden = (a, b) => limpia(a).expresion.localeCompare(limpia(b).expresion, 'es', { sensitivity: 'base' });

const cierra = (s) => (/[.!?…)»]$/.test(s) ? s : `${s}.`);

/** Lo que va antes de la lista de expresiones a evitar, como lo escribe el main. */
export const CABEZA_EVITAR = [
  '# Expresiones a evitar',
  '',
  'A Fran no le gusta leerlas. No las uses al hablarle ni en lo que escribas para él, tampoco cambiándoles una palabra: decilo de otra forma. Citarlas está bien.',
  '',
];
// (una costumbre que ya trae su cita no se vuelve a entrecomillar)
const citada = (s) => (/[«»"“”]/.test(s) ? s : `«${s}»`);

/** El renglón tal cual queda en glosario.md. */
export function renglon(entrada) {
  const e = limpia(entrada);
  if (esEvitar(e)) return `- ${citada(e.expresion)}${e.mejor ? `: mejor ${cierra(e.mejor)}` : ''}${e.notas ? ` (${e.notas})` : ''}`;
  let s = `- **${e.expresion}** — ${cierra(e.significa)}`;
  if (e.ejemplo) s += ` Ej.: «${e.ejemplo}».`;
  if (e.notas) s += ` (${e.notas})`;
  if (e.etiquetas.length) s += ` [${e.etiquetas.join(', ')}]`;
  if (!e.confirmada) s += ' _sin confirmar_';
  return s;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** El mismo renglón, con cada parte pintada (el texto es idéntico). */
export function renglonHTML(entrada) {
  const e = limpia(entrada);
  const d = (t) => `<span class="md-d">${esc(t)}</span>`;
  if (esEvitar(e)) {
    let v = `${d('- ')}<span class="md-v">${esc(citada(e.expresion || '…'))}</span>`;
    if (e.mejor) v += `${d(': mejor ')}${esc(cierra(e.mejor))}`;
    if (e.notas) v += `${d(' (')}${esc(e.notas)}${d(')')}`;
    return v;
  }
  let s = `${d('- ')}<span class="md-b">**${esc(e.expresion || '…')}**</span>${d(' — ')}${esc(e.significa ? cierra(e.significa) : '…')}`;
  if (e.ejemplo) s += `${d(' Ej.: ')}<span class="md-q">«${esc(e.ejemplo)}»</span>${d('.')}`;
  if (e.notas) s += `${d(' (')}${esc(e.notas)}${d(')')}`;
  if (e.etiquetas.length) s += ` <span class="md-t">[${esc(e.etiquetas.join(', '))}]</span>`;
  if (!e.confirmada) s += ` <span class="md-u">_sin confirmar_</span>`;
  return s;
}

/** La cabecera del archivo real: todo lo que va antes del primer renglón. */
export function cabecera(texto) {
  const lineas = String(texto ?? '').replace(/\r\n/g, '\n').split('\n');
  // (con el glosario vacío, lo que sigue es la sección de las que hay que evitar)
  const i = lineas.findIndex((l) => l.startsWith('- **') || l === CABEZA_EVITAR[0]);
  return (i < 0 ? lineas : lineas.slice(0, i)).filter((l, n, a) => !(n === a.length - 1 && l === ''));
}

/** El color de una línea de la cabecera, según lo que es. */
export const claseCabecera = (l) => (l.startsWith('<!--') ? 'md-d' : l.startsWith('#') ? 'md-h' : 'md-c');

/** Una línea de la cabecera, pintada según lo que es. */
export function cabeceraHTML(l) {
  if (!l) return '';
  return `<span class="${claseCabecera(l)}">${esc(l)}</span>`;
}

/** Cuánto cuesta en cada sesión: unos 3,6 caracteres por token en castellano. */
export const tokens = (texto) => Math.round(String(texto).length / 3.6);

export function haceCuanto(ms) {
  if (!ms) return '';
  const min = (Date.now() - ms) / 60000;
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${Math.round(min)} min`;
  if (min < 60 * 24) return `hace ${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export { esc };
