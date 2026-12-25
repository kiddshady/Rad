// Idiolect · un panel de tres hojas: la lista, la ficha y «Así le llega a
// Claude» (glosario.md tal como lo lee Claude Code, en vivo).
//
// Las vistas Glosario, Evitar y Por revisar son paneles iguales sobre las mismas
// entradas (estado.js): cambia qué muestra la lista. Cada uno tiene su
// búsqueda, su etiqueta y su elegida. Evitar lista las expresiones que Fran no
// quiere leer de los agentes: tienen otros campos y no llevan borradores ni
// etiquetas.

import * as estado from './estado.js';
import { ICONOS } from './iconos.js';
import {
  limpia, plegar, renglon, renglonHTML, cabecera, cabeceraHTML, claseCabecera, llega, orden, tokens,
  haceCuanto, plural, esc, CABEZA_EVITAR,
} from './formato.js';
import { reconcile } from '/@core/list.js';
import { swapText, ms, token, whenDone, opacityNow, SAFETY_MS } from '/@core/motion.js';
import { wireScroll } from '/@core/scroll.js';
import { menuButton } from '/@core/menu.js';
import { confirm } from '/@core/modal.js';
import { toast } from '/@core/toast.js';

function h(tag, className, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of hijos) if (c != null) el.append(c);
  return el;
}
const icono = (n) => { const s = h('span', 'rad-icon'); s.innerHTML = ICONOS[n]; return s; };
const suave = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

const CAMPOS = [
  { k: 'expresion', label: 'Expresión', tipo: 'input' },
  { k: 'significa', label: 'Qué significa', tipo: 'area' },
  { k: 'ejemplo', label: 'Ejemplo', tipo: 'area', hint: 'Una frase real donde la usaste.' },
  { k: 'notas', label: 'Notas', tipo: 'area', hint: 'Cuándo la usás, con qué tono, con qué no confundirla.' },
  { k: 'etiquetas', label: 'Etiquetas', tipo: 'input', hint: 'Separadas por coma.' },
];
const CAMPOS_EVITAR = [
  { k: 'expresion', label: 'Qué evitar', tipo: 'input', hint: 'Una frase tal cual, o una costumbre: empezar con un elogio.' },
  { k: 'mejor', label: 'Mejor', tipo: 'area', hint: 'Qué poner en su lugar. Si no hace falta nada, dejalo vacío.' },
  { k: 'notas', label: 'Por qué', tipo: 'area', hint: 'Qué te molesta: ayuda a que tampoco usen las parecidas.' },
];
const notaGusta = (si) => (si ? 'Los agentes la usan al hablarte, sin repetirla en cada mensaje.' : 'Los agentes la entienden, pero no la usan.');
const valorDe = (e, k) => (k === 'etiquetas' ? e.etiquetas.join(', ') : e[k] ?? '');

/**
 * Arma el panel adentro de `el` (la vista del router).
 * modo: 'todas' (Glosario) | 'evitar' (las que hay que evitar) | 'revisar' (solo los borradores).
 * Devuelve { nueva, buscar, mover, elegir, sel } para el atajo de teclado.
 */
export function montarPanel(el, { modo, alCambiar = () => {} }) {
  const revisar = modo === 'revisar';
  const evitar = modo === 'evitar';
  const propias = () => (evitar ? estado.evitadas() : estado.todas());
  const S = { q: '', tag: null, sel: null, ultimoIndice: 0 };

  /* ── La hoja de la lista ── */
  const buscar = h('input', 'rad-input id-buscar-campo', {
    type: 'text', placeholder: 'Buscar', spellcheck: 'false', autocomplete: 'off',
    'aria-label': 'Buscar', 'data-rad-tip': evitar ? 'En expresiones, reemplazos y motivos' : 'En expresiones, significados, ejemplos y etiquetas', 'data-rad-tip-key': 'Ctrl+F',
  });
  const nuevaBtn = h('button', 'rad-iconbutton id-nueva', {
    type: 'button', 'aria-label': evitar ? 'Evitar otra' : 'Expresión nueva', 'data-rad-tip': evitar ? 'Evitar otra' : 'Expresión nueva', 'data-rad-tip-key': 'Ctrl+N',
  }, icono('mas'));
  const sub = h('p', 'id-sub rad-swap');
  const chips = h('div', 'id-chips', { role: 'toolbar', 'aria-label': 'Etiquetas' });
  const filas = h('div', 'id-filas', { role: 'listbox', 'aria-label': revisar ? 'Borradores' : evitar ? 'Expresiones a evitar' : 'Expresiones' });
  const vacio = h('p', 'id-vacio rad-swap');
  const listaScroll = h('div', 'id-lista-scroll rad-scroll', { 'data-rad-line': 'top' }, filas, vacio);
  const hojaLista = h('section', 'id-hoja-lista rad-sheet', {},
    h('header', 'id-cabeza', {},
      h('div', 'id-cabeza-t', {}, h('h1', 'id-titulo', {}, revisar ? 'Por revisar' : evitar ? 'Evitar' : 'Glosario'), sub),
      h('div', 'id-cabeza-acciones', {}, h('label', 'id-buscar', {}, icono('lupa'), buscar), nuevaBtn)),
    evitar ? null : chips,
    listaScroll);

  /* ── La hoja de la ficha ── */
  const fichaHost = h('div', 'id-ficha-host');
  const hojaFicha = h('section', 'id-hoja-ficha rad-sheet', {}, fichaHost);

  /* ── La hoja de glosario.md ── */
  const mdLineas = h('b', 'rad-swap');
  const mdTokens = h('b', 'rad-swap');
  const mdAviso = h('p', 'id-md-aviso rad-swap');
  const mdCab = h('div', 'id-md-cab');
  const mdRenglones = h('div', 'id-md-renglones');
  const mdCabEvitar = h('div', 'id-md-cab');
  const mdEvitar = h('div', 'id-md-renglones id-md-evitar');
  const mdArchivo = h('div', 'id-md-archivo rad-scroll', { 'data-rad-line': 'top' }, mdCab, mdRenglones, mdCabEvitar, mdEvitar);
  // Para pegarla donde el archivo no llega solo (las preferencias de la app de Claude).
  const copiarSeccion = evitar ? h('button', 'rad-iconbutton', {
    type: 'button', 'aria-label': 'Copiar la sección', 'data-rad-tip': 'Copiar la sección, para pegarla en las preferencias de otra app',
  }, icono('copiar')) : null;
  const hojaMd = h('section', 'id-hoja-md rad-sheet', {},
    h('header', 'id-cabeza', {},
      h('div', 'id-cabeza-t', {},
        h('h1', 'id-titulo', {}, 'Así le llega a Claude'),
        h('p', 'id-sub', {}, 'glosario.md, regenerado en cada guardado')),
      copiarSeccion),
    h('div', 'id-md-meta', {},
      h('span', '', { 'data-rad-tip': 'Líneas del archivo' }, mdLineas, ' líneas'),
      h('span', '', { 'data-rad-tip': 'El CLAUDE.md global lo importa entero: se paga en cada sesión' }, 'unos ', mdTokens, ' tokens por sesión'),
      mdAviso),
    mdArchivo);

  el.append(h('div', 'id-hojas', {}, hojaLista, hojaFicha, hojaMd));
  wireScroll(listaScroll);
  wireScroll(mdArchivo);

  /* ── Qué se ve ── */
  const campos = evitar ? CAMPOS_EVITAR : CAMPOS;
  const visibles = () => {
    const q = plegar(S.q);
    return propias()
      .filter((e) => (!revisar || !e.confirmada)
        && (!S.tag || e.etiquetas.includes(S.tag))
        && (!q || plegar(campos.map((c) => valorDe(e, c.k)).join(' ')).includes(q)))
      .sort((a, b) => (estado.esNueva(a.id) ? -1 : estado.esNueva(b.id) ? 1 : orden(a, b)));
  };

  function subtitulo() {
    if (evitar) return plural(propias().filter((e) => !estado.esNueva(e.id)).length, 'expresión', 'expresiones');
    const n = estado.todas().filter((e) => !estado.esNueva(e.id)).length;
    const p = estado.borradores().filter((e) => !estado.esNueva(e.id)).length;
    // (cortos: comparten el renglón con la búsqueda; el resto lo dicen la
    // pestaña de Por revisar y la barra de abajo)
    if (revisar) return p ? `${plural(p, 'borrador', 'borradores')} de Claude` : 'Nada pendiente';
    return plural(n, 'expresión', 'expresiones');
  }

  function renderChips() {
    if (evitar) return;
    const conteo = new Map();
    for (const e of estado.todas()) {
      if (revisar && e.confirmada) continue;
      for (const t of e.etiquetas) conteo.set(t, (conteo.get(t) || 0) + 1);
    }
    if (S.tag && !conteo.has(S.tag)) S.tag = null;
    const tags = [...conteo.keys()].sort((a, b) => a.localeCompare(b, 'es'));
    reconcile(chips, ['', ...tags], {
      key: (t) => `t:${t}`,
      create: (t) => {
        const b = h('button', 'id-chip', { type: 'button' }, h('span', 'id-chip-t', {}, t || 'Todas'), h('span', 'id-chip-n rad-swap'));
        b.addEventListener('click', () => { S.tag = t || null; renderChips(); renderLista(); });
        return b;
      },
      update: () => {},
    });
    const total = revisar ? estado.borradores().length : estado.todas().length;
    for (const b of chips.children) {
      if (b.hasAttribute('data-rad-leaving')) continue;
      const t = b.dataset.radKey.slice(2);
      b.setAttribute('aria-pressed', String((t || null) === S.tag));
      swapText(b.querySelector('.id-chip-n'), String(t ? conteo.get(t) : total));
    }
  }

  const filaHTML = (e) => (evitar ? `<span class="id-marca"></span>
    <span class="id-fila-main"><span class="id-fila-t">${esc(e.expresion) || '<span class="id-fila-vacia">Expresión nueva</span>'}</span><span class="id-fila-s">${e.mejor.trim() ? `Mejor: ${esc(e.mejor)}` : esc(e.notas) || '&nbsp;'}</span></span>` : `<span class="id-marca" ${e.confirmada ? '' : 'data-borrador'}></span>
    <span class="id-fila-main"><span class="id-fila-t">${esc(e.expresion) || '<span class="id-fila-vacia">Expresión nueva</span>'}</span><span class="id-fila-s">${esc(e.significa) || '&nbsp;'}</span></span>
    <span class="id-fila-tags">${e.etiquetas.slice(0, 1).map((t) => `<span class="id-tag">${esc(t)}</span>`).join('')}</span>`);

  function pintarFila(n, e) {
    const html = filaHTML(e);
    if (n._html !== html) { n.innerHTML = html; n._html = html; }
  }

  function renderLista() {
    const lista = visibles();
    // En Por revisar, la que se confirma se va de la lista: la ficha pasa a la
    // que quedó en su lugar.
    if (revisar && S.sel && !lista.some((e) => e.id === S.sel)) {
      const sig = lista[Math.min(S.ultimoIndice, lista.length - 1)];
      elegir(sig?.id ?? null, { lista: false });
    }
    reconcile(filas, lista, {
      key: (e) => e.id,
      create: (e) => {
        const r = h('div', 'id-fila', { role: 'option', tabindex: '-1' });
        pintarFila(r, e);
        r.addEventListener('click', () => elegir(e.id));
        return r;
      },
      update: (n, e) => pintarFila(n, e),
    });
    marcarElegida();
    const ind = lista.findIndex((e) => e.id === S.sel);
    if (ind >= 0) S.ultimoIndice = ind;
    const msg = lista.length ? ''
      : (S.q || S.tag) ? 'Ninguna expresión coincide con el filtro.'
        : revisar ? 'No hay borradores pendientes. Lo que Claude te proponga desde el chat aparece acá.'
          : evitar ? 'Todavía no hay ninguna. Sumá las expresiones que no querés leer de Claude ni de los otros agentes.'
            : 'El glosario está vacío.';
    swapText(vacio, msg);
    swapText(sub, subtitulo());
  }

  function marcarElegida() {
    for (const r of filas.children) {
      if (r.hasAttribute('data-rad-leaving')) continue;
      const si = r.dataset.radKey === S.sel;
      r.setAttribute('aria-selected', String(si));
      r.tabIndex = si ? 0 : -1;
    }
  }

  /* ── glosario.md ── */
  function textoMd() {
    const cab = cabecera(estado.info().texto);
    const renglones = estado.todas().filter(llega).sort(orden).map(renglon);
    const deEvitar = estado.evitadas().filter(llega).sort(orden).map(renglon);
    if (deEvitar.length) renglones.push('', ...CABEZA_EVITAR, ...deEvitar);
    return { cab, renglones, texto: [...cab, ...renglones, ''].join('\n') };
  }

  function renderMd({ centrar = false } = {}) {
    const { cab, renglones, texto } = textoMd();
    // Cada renglón de la cabecera sigue siendo el mismo por cómo empieza: el de
    // las que le gustan va y viene, y el que cambia se releva en su lugar.
    let huecos = 0;
    reconcile(mdCab, cab.map((l) => ({ l, k: l ? l.slice(0, 20) : `hueco-${++huecos}` })), {
      key: (x) => x.k,
      create: ({ l }) => {
        if (!l) return h('div', 'id-md-l id-md-hueco');
        const d = h('div', `id-md-l id-md-cab-l rad-swap ${claseCabecera(l)}`);
        swapText(d, l);
        return d;
      },
      update: (n, { l }) => { if (l) swapText(n, l); },
    });
    const deEvitar = estado.evitadas().filter(llega).sort(orden);
    const pintar = (caja, lista) => reconcile(caja, lista, {
      key: (e) => e.id,
      create: (e) => { const d = h('div', 'id-md-l'); d.innerHTML = renglonHTML(e); d._html = d.innerHTML; return d; },
      update: (n, e) => { const html = renglonHTML(e); if (n._html !== html) { n.innerHTML = html; n._html = html; } },
    });
    pintar(mdRenglones, estado.todas().filter(llega).sort(orden));
    // La cabeza de la sección va y viene como un renglón más: con la primera y con la última.
    reconcile(mdCabEvitar, deEvitar.length ? ['cabeza'] : [], {
      key: (k) => k,
      create: () => {
        const d = h('div', '');
        d.innerHTML = ['', ...CABEZA_EVITAR].map((l) => `<div class="id-md-l${l ? '' : ' id-md-hueco'}">${cabeceraHTML(l)}</div>`).join('');
        return d;
      },
      update: () => {},
    });
    pintar(mdEvitar, deEvitar);
    if (copiarSeccion) copiarSeccion.disabled = !deEvitar.length;
    for (const n of [...mdRenglones.children, ...mdEvitar.children]) n.toggleAttribute('data-elegida', n.dataset.radKey === S.sel && !n.hasAttribute('data-rad-leaving'));
    swapText(mdLineas, String(cab.length + renglones.length));
    swapText(mdTokens, tokens(texto).toLocaleString('es-AR'));
    const e = estado.una(S.sel);
    let aviso = '';
    if (e && !llega(e)) {
      aviso = !e.expresion.trim() ? (estado.esNueva(e.id) ? 'La nueva todavía no llega: le falta la expresión.' : 'Sin la expresión no se guarda: sigue la de antes.') : `«${e.expresion.trim()}» todavía no llega: le falta el significado.`;
    }
    if (!aviso && e) {
      const clave = plegar(e.expresion);
      if (clave && propias().some((x) => x.id !== e.id && plegar(x.expresion) === clave)) aviso = `«${limpia(e).expresion}» está dos veces${evitar ? '' : ' en el glosario'}.`;
    }
    swapText(mdAviso, aviso);
    if (centrar) centrarMd();
  }

  function centrarMd() {
    const fila = mdArchivo.querySelector('[data-elegida]');
    if (!fila) return;
    const y = fila.getBoundingClientRect().top - mdArchivo.getBoundingClientRect().top + mdArchivo.scrollTop;
    mdArchivo.scrollTo({ top: Math.max(0, y - mdArchivo.clientHeight / 2 + fila.offsetHeight / 2), behavior: suave() });
  }

  /* ── La ficha ── */
  let pedido = { misma: false, anim: true };
  let fichaViva = null; // { id, nodo }

  function fichaNodo(e) {
    if (!e) {
      return h('div', 'id-ficha id-ficha-nada', {},
        icono('lapiz'),
        h('span', '', {}, revisar ? 'Elegí un borrador para confirmarlo o corregirlo.'
          : evitar && !propias().length ? 'Con el botón de más sumás la primera.' : 'Elegí una expresión para verla y editarla.'));
    }
    const titulo = h('div', 'id-ficha-titulo');
    titulo.textContent = e.expresion;
    const meta = h('div', 'id-ficha-meta rad-swap');
    const mas = h('button', 'rad-iconbutton', { type: 'button', 'aria-label': 'Más acciones', 'data-rad-tip': 'Más acciones' }, icono('puntos'));
    const cuerpo = h('div', 'id-ficha-cuerpo rad-scroll', { 'data-rad-line': 'top' });

    if (!evitar && !e.confirmada) {
      const conf = h('button', 'rad-button', { type: 'button', 'data-variant': 'primary' }, icono('tilde'), 'Confirmar');
      const desc = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet' }, 'Descartar');
      conf.addEventListener('click', () => setConfirmada(e.id, true));
      desc.addEventListener('click', () => descartar(e.id));
      cuerpo.append(h('div', 'id-borrador', {},
        h('p', '', {}, h('b', '', {}, 'Borrador de Claude. '), 'Lo lee con reserva hasta que lo confirmes o lo corrijas.'),
        h('div', 'id-borrador-acciones', {}, conf, desc)));
    }

    if (!evitar) {
      const sw = h('input', '', { type: 'checkbox', role: 'switch', 'data-f': 'confirmada' });
      sw.checked = e.confirmada;
      sw.addEventListener('change', () => setConfirmada(e.id, sw.checked));
      cuerpo.append(h('div', 'id-conf', {},
        h('label', 'rad-switch', {}, sw, h('span', 'rad-switch-track'), 'Confirmada'),
        h('span', 'id-conf-nota', {}, e.confirmada ? 'Claude la usa tal cual.' : 'Claude la lee con reserva hasta que la confirmes.')));

      const gu = h('input', '', { type: 'checkbox', role: 'switch', 'data-f': 'gusta' });
      gu.checked = e.gusta === true;
      const nota = h('span', 'id-conf-nota rad-swap');
      swapText(nota, notaGusta(gu.checked));
      gu.addEventListener('change', () => { swapText(nota, notaGusta(gu.checked)); estado.gustar(e.id, gu.checked); });
      cuerpo.append(h('div', 'id-conf id-gusta', {},
        h('label', 'rad-switch', {}, gu, h('span', 'rad-switch-track'), 'Me gusta que la usen conmigo'), nota));
    }

    for (const c of campos) {
      const campo = c.tipo === 'input'
        ? h('input', 'rad-input', { type: 'text', spellcheck: 'false', autocomplete: 'off', 'data-k': c.k })
        : h('textarea', 'rad-input id-area', { rows: '1', spellcheck: 'false', 'data-k': c.k });
      campo.value = valorDe(e, c.k);
      campo.addEventListener('input', () => {
        estado.editar(e.id, { [c.k]: campo.value });
        if (c.k === 'expresion') titulo.textContent = campo.value;
      });
      campo.addEventListener('change', () => estado.guardar(e.id));
      campo.addEventListener('keydown', (ev) => {
        // Enter en un campo de una línea guarda y se va de la expresión nueva.
        if (ev.key === 'Enter' && c.tipo === 'input') { ev.preventDefault(); estado.guardar(e.id); }
      });
      cuerpo.append(h('label', 'rad-field', {},
        h('span', 'rad-field-label', {}, c.label), campo,
        c.hint ? h('span', 'rad-field-hint', {}, c.hint) : null));
    }

    menuButton(mas, () => {
      const x = estado.una(e.id);
      return [
        { label: 'Duplicar', icon: ICONOS.duplicar, onSelect: () => duplicar(e.id), disabled: !x || !x.expresion.trim() },
        { label: 'Copiar la línea del glosario', icon: ICONOS.copiar, disabled: !x || !llega(x), onSelect: () => copiarLinea(e.id) },
        { separator: true },
        { label: 'Borrar expresión', icon: ICONOS.tacho, danger: true, onSelect: () => borrar(e.id) },
      ];
    }, { align: 'end' });

    const nodo = h('div', 'id-ficha', { 'data-id': e.id },
      h('header', 'id-ficha-cabeza', {}, h('div', 'id-ficha-cabeza-t', {}, titulo, meta), mas),
      cuerpo);
    swapText(meta, metaDe(e));
    return nodo;
  }

  const metaDe = (e) => `${evitar ? 'A evitar' : e.origen === 'claude' ? 'Borrador de Claude' : 'Tuya'}${estado.esNueva(e.id) ? ' · sin guardar' : ` · ${haceCuanto(e.updatedAt)}`}`;

  // Cambiar de ficha es un relevo EN ORDEN: la vieja se va del todo y recién
  // ahí entra la nueva. Si se piden varias mientras una se va, entra la última.
  function renderFicha({ misma = false, anim = true } = {}) {
    pedido = { misma, anim };
    if (fichaHost.querySelector('[data-yendo]')) return; // al terminar de irse, entra la última pedida
    const vieja = fichaHost.querySelector('.id-ficha');
    const scrollPrevio = misma ? vieja?.querySelector('.id-ficha-cuerpo')?.scrollTop ?? 0 : 0;
    const entrar = () => {
      const e = estado.una(S.sel);
      const n = fichaNodo(e);
      fichaHost.append(n);
      fichaViva = e ? { id: e.id, nodo: n } : null;
      const cuerpo = n.querySelector('.id-ficha-cuerpo');
      if (cuerpo) { wireScroll(cuerpo); if (scrollPrevio) cuerpo.scrollTop = scrollPrevio; }
      if (pedido.anim) {
        n.animate([{ opacity: 0, transform: pedido.misma ? 'none' : 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
          { duration: ms('dur-base'), easing: token('ease-out') });
      }
    };
    if (vieja && anim) {
      vieja.setAttribute('data-yendo', '');
      vieja.inert = true;
      const desde = opacityNow(vieja);
      const dur = ms('dur-fast') * desde;
      const a = vieja.animate([{ opacity: desde }, { opacity: 0 }], { duration: dur, easing: token('ease-in'), fill: 'forwards' });
      whenDone(a, dur + SAFETY_MS, () => {
        vieja.remove();
        entrar();
      });
    } else {
      vieja?.remove();
      entrar();
    }
  }

  // Lo que llegó de afuera (el CLI, un JSON a mano) sobre la ficha abierta:
  // los campos se ponen al día en su lugar, salvo el que tiene el foco.
  function ponerAlDiaFicha() {
    const e = estado.una(S.sel);
    if (!fichaViva || !e || fichaViva.id !== e.id) return;
    const n = fichaViva.nodo;
    const sw = n.querySelector('[data-f="confirmada"]');
    // Cambió de borrador a confirmada (o al revés): la ficha cambia de forma.
    if (sw && sw.checked !== e.confirmada) { renderFicha({ misma: true }); return; }
    const gu = n.querySelector('[data-f="gusta"]');
    if (gu && gu.checked !== (e.gusta === true)) {
      gu.checked = e.gusta === true;
      swapText(n.querySelector('.id-gusta .id-conf-nota'), notaGusta(gu.checked));
    }
    for (const campo of n.querySelectorAll('[data-k]')) {
      if (campo === document.activeElement) continue;
      const v = valorDe(e, campo.dataset.k);
      if (campo.value !== v) campo.value = v;
    }
    const t = n.querySelector('.id-ficha-titulo');
    if (t.textContent !== e.expresion) t.textContent = e.expresion;
    swapText(n.querySelector('.id-ficha-meta'), metaDe(e));
  }

  /* ── Acciones ── */
  function elegir(id, { foco = false, lista = true } = {}) {
    if (id === S.sel) return;
    if (S.sel) estado.guardar(S.sel);
    const descartada = estado.descartarNueva(id);
    S.sel = id;
    if (lista && !descartada) marcarElegida();
    if (foco && id) {
      const r = [...filas.children].find((x) => x.dataset.radKey === id);
      r?.focus({ preventScroll: true });
      r?.scrollIntoView({ block: 'nearest', behavior: suave() });
    }
    renderFicha();
    renderMd({ centrar: true });
  }

  function mover(d) {
    const ids = visibles().map((e) => e.id);
    if (!ids.length) return;
    const i = ids.indexOf(S.sel);
    elegir(ids[Math.max(0, Math.min(ids.length - 1, i < 0 ? 0 : i + d))], { foco: true });
  }

  async function nueva() {
    if (S.sel) await estado.guardar(S.sel);
    S.q = '';
    buscar.value = '';
    S.tag = null;
    const e = await estado.crear(evitar ? { clase: 'evitar' } : {});
    S.sel = e.id;
    renderChips();
    renderLista();
    listaScroll.scrollTo({ top: 0, behavior: suave() });
    renderFicha();
    renderMd();
    setTimeout(() => fichaHost.querySelector('.id-ficha:not([data-yendo]) [data-k="expresion"]')?.focus(), ms('dur-fast') + ms('dur-base') / 2);
  }

  async function setConfirmada(id, si) {
    const e = estado.una(id);
    if (!e) return;
    if (!e.expresion.trim()) { toast({ text: 'Primero poné la expresión.', kind: 'warning' }); renderFicha({ misma: true, anim: false }); return; }
    if (!(await estado.confirmar(id, si))) return; // el fallo ya lo dice el aviso, con «Reintentar»
    toast({ text: si ? `«${e.expresion}» confirmada` : `«${e.expresion}» volvió a borrador`, kind: si ? 'success' : 'info' });
    if (!revisar || !si) renderFicha({ misma: true });
  }

  async function descartar(id) {
    const e = estado.una(id);
    if (!e) return;
    const copia = await sacar(id);
    if (copia) avisarBorrada(`Se descartó «${e.expresion}»`, copia);
  }

  async function sacar(id) {
    try { return await estado.borrar(id); }
    catch (err) { toast({ text: `No se pudo borrar: ${err.message}`, kind: 'danger', duration: 0 }); return null; }
  }

  // «Deshacer» la vuelve a crear igual, con un id nuevo (el de antes pudo
  // tomarlo otra en el medio).
  function avisarBorrada(text, { id: _id, ...copia }) {
    if (!copia.expresion?.trim()) { toast({ text, kind: 'danger' }); return; }
    toast({
      text, kind: 'danger', duration: 8000,
      action: {
        label: 'Deshacer',
        onClick: async () => {
          const e = await estado.crear(copia);
          S.sel = e.id;
          renderLista();
          renderFicha();
          renderMd({ centrar: true });
        },
      },
    });
  }

  async function borrar(id) {
    const e = estado.una(id);
    if (!e) return;
    const ok = await confirm({
      title: `¿Borrar «${e.expresion || 'la expresión nueva'}»?`,
      text: evitar ? 'Sale de la lista y de glosario.md: los agentes pueden volver a usarla.' : 'Se saca del glosario y de glosario.md: Claude deja de leerla.',
      confirmLabel: 'Borrar', cancelLabel: 'Cancelar', danger: true,
    });
    if (!ok) return;
    const lista = visibles().map((x) => x.id);
    const i = lista.indexOf(id);
    const copia = await sacar(id);
    if (!copia) return;
    const resto = visibles().map((x) => x.id);
    S.sel = resto[Math.min(Math.max(i, 0), resto.length - 1)] ?? null;
    renderFicha();
    renderMd({ centrar: true });
    marcarElegida();
    avisarBorrada(e.expresion.trim() ? `Se borró «${e.expresion}»` : 'Se borró la nueva', copia);
  }

  async function duplicar(id) {
    await estado.guardar(id);
    const e = estado.una(id);
    if (!e) return;
    const copia = await estado.crear(evitar
      ? { clase: 'evitar', expresion: `${e.expresion} (copia)`, mejor: e.mejor, notas: e.notas }
      : {
        expresion: `${e.expresion} (copia)`, significa: e.significa, ejemplo: e.ejemplo, notas: e.notas,
        etiquetas: [...e.etiquetas], confirmada: e.confirmada, origen: e.origen,
      });
    S.sel = copia.id;
    renderLista();
    renderFicha();
    renderMd({ centrar: true });
    toast({ text: `Se duplicó «${e.expresion}»` });
  }

  function copiarLinea(id) {
    const e = estado.una(id);
    if (!e) return;
    navigator.clipboard.writeText(renglon(e))
      .then(() => toast({ text: 'Línea del glosario copiada' }))
      .catch(() => toast({ text: 'No se pudo copiar', kind: 'danger' }));
  }

  copiarSeccion?.addEventListener('click', () => {
    const lista = estado.evitadas().filter(llega).sort(orden).map(renglon);
    navigator.clipboard.writeText([...CABEZA_EVITAR, ...lista, ''].join('\n'))
      .then(() => toast({ text: 'Sección copiada' }))
      .catch(() => toast({ text: 'No se pudo copiar', kind: 'danger' }));
  });

  /* ── Teclado y búsqueda ── */
  buscar.addEventListener('input', () => { S.q = buscar.value; renderLista(); });
  buscar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && buscar.value) { e.stopPropagation(); buscar.value = ''; S.q = ''; renderLista(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
  });
  filas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mover(e.key === 'ArrowDown' ? 1 : -1); }
    if (e.key === 'Enter') { e.preventDefault(); fichaHost.querySelector(`.id-ficha:not([data-yendo]) [data-k="${evitar ? 'mejor' : 'significa'}"]`)?.focus(); }
  });
  nuevaBtn.addEventListener('click', () => (revisar ? alCambiar({ ir: 'glosario', nueva: true }) : nueva()));

  /* ── Lo que cambia en el estado ── */
  estado.on('vivo', ({ id }) => {
    const e = estado.una(id);
    if (!e) return;
    const fila = [...filas.children].find((x) => x.dataset.radKey === id && !x.hasAttribute('data-rad-leaving'));
    if (fila) pintarFila(fila, e);
    renderMd();
    // La otra vista: si tiene abierta la misma, que la ponga al día.
    if (fichaViva?.id === id && !fichaViva.nodo.contains(document.activeElement)) ponerAlDiaFicha();
  });
  estado.on('cambio', ({ origen }) => {
    renderChips();
    renderLista();
    renderMd();
    if (S.sel && !estado.una(S.sel)) {
      const lista = visibles();
      S.sel = lista[Math.min(S.ultimoIndice, lista.length - 1)]?.id ?? null;
      renderFicha();
      marcarElegida();
    } else if (origen === 'afuera' || origen === 'guardado') {
      ponerAlDiaFicha();
    }
  });

  /* ── Primer llenado ── */
  S.sel = visibles()[0]?.id ?? null;
  renderChips();
  renderLista();
  renderFicha({ anim: false });
  renderMd();
  requestAnimationFrame(() => centrarMd());

  return {
    nueva,
    buscar: () => { buscar.focus(); buscar.select(); },
    mover,
    elegir,
    get sel() { return S.sel; },
  };
}
