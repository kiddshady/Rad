// El selector de modelos con buscador: para un proveedor con cientos de
// modelos (OpenRouter), donde un select común sería una lista de 374 renglones.
// Fran lo aprobó sobre una maqueta el 3/12/2026:
//   - sin escribir nada: los fijados arriba y, debajo, los 30 más nuevos o los
//     30 más baratos (el orden se elige), con «Show all N» al final;
//   - escribiendo: busca en TODOS, por nombre o fabricante;
//   - dos filtros, «Uses tools» y «Sees images»;
//   - la estrella fija o desfija un modelo (se guarda en datos.js);
//   - cada renglón dice el precio (entrada · salida por millón) y el contexto,
//     y uno que no acepta tools va atenuado con su marca.
//
// Tiene la misma forma que createSelect (/@core/controls.js): `el` es el botón
// (un .rad-select, así se ve igual que los demás), y `value`, `set` y `close`
// hacen lo mismo. El panel es un .rad-menu (la piel lo viste y lo anima como a
// un menú), con un buscador, los filtros y la lista adentro.

import { layer, place, pushOverlay, nextId } from '/@core/overlays.js';
import { present, dismiss, swapText } from '/@core/motion.js';
import { reconcile } from '/@core/list.js';
import { closeMenus } from '/@core/menu.js';
import { wireScroll } from '/@core/scroll.js';
import * as datos from './datos.js';
import { h, icono, ICONOS } from './piezas.js';

// Cuántos se ven sin buscar ni pedir todos (Fran: «30 es buen número»).
export const PRIMEROS = 30;

const contexto = (n) => (!n ? '' : n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}k`);
// ($1.40, $0.60, $15, $0.075: centavos enteros, y un tercer decimal solo si hace falta)
const dolares = (n) => (n === 0 ? '$0' : n < 0.1 ? `$${n.toFixed(3).replace(/(\.\d\d)0$/, '$1')}` : `$${n.toFixed(2).replace(/\.00$/, '')}`);
const precio = (m) => (m.gratis ? 'free' : m.entrada == null || m.salida == null ? 'price varies' : `${dolares(m.entrada)} · ${dolares(m.salida)}`);
// Lo que cuesta, para ordenar: la salida primero (es lo que más pesa en un
// chat largo con tools), después la entrada. Sin precio conocido, al final.
const costo = (m) => (m.gratis ? [0, 0] : m.entrada == null || m.salida == null ? [Infinity, Infinity] : [m.salida, m.entrada]);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * @param o.proveedor   el id del proveedor (los fijados son de él)
 * @param o.modelos     [{ id, nombre, fab?, nota?, tools?, vision?, entrada?, salida?, contexto?, creado?, gratis? }]
 * @param o.value       el id elegido
 * @param o.placeholder lo que dice sin ninguno elegido
 * @param o.onChange    (id) al elegir otro
 */
export function crearSelectorModelos({ proveedor, modelos, value, placeholder = 'No models yet', onChange } = {}) {
  const porId = new Map(modelos.map((m) => [m.id, m]));
  const nombreProv = datos.nombreProveedor(proveedor);

  // ---------- El botón (como el de createSelect) ----------
  const el = h('button', 'rad-select dm-selmod-boton', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  const texto = h('span', 'rad-select-value rad-swap');
  const chevron = h('span', 'rad-icon rad-select-chevron');
  chevron.innerHTML = ICONOS.chevron;
  el.append(texto, chevron);

  let current = porId.has(value) ? value : null;
  const mostrar = () => {
    const m = porId.get(current);
    el.toggleAttribute('data-empty', !m);
    swapText(texto, m ? m.nombre : placeholder);
  };
  mostrar();
  // La etiqueta cortada se lee entera en el tooltip, como en createSelect.
  let tipPropio = false;
  const syncTip = () => {
    if (el.hasAttribute('data-rad-tip') && !tipPropio) return;
    const vivo = texto.querySelector(':scope > :not(.rad-swap-out)');
    const cortado = Boolean(vivo) && vivo.scrollWidth > vivo.clientWidth;
    tipPropio = cortado;
    if (cortado) el.setAttribute('data-rad-tip', vivo.textContent);
    else el.removeAttribute('data-rad-tip');
  };
  el.addEventListener('pointerover', syncTip);
  el.addEventListener('focus', syncTip);

  // ---------- El panel ----------
  let abierto = null;

  function abrir() {
    closeMenus();
    const f = datos.filtrosModelos();
    const estado = { q: '', orden: f.orden, tools: f.tools, vision: f.vision, todos: false };

    const buscador = h('input', 'dm-selmod-buscar', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search models', placeholder: `Search ${modelos.length} models by name or maker`, 'data-campo': 'buscar-modelo' });
    const caja = h('label', 'dm-selmod-caja', {}, icono('lupa'), buscador);
    const chip = (id, ico, rotulo) => h('button', 'dm-selmod-chip', { type: 'button', 'data-filtro': id, 'aria-pressed': String(estado[id]) }, icono(ico), rotulo);
    const chipTools = chip('tools', 'tool', 'Uses tools');
    const chipVision = chip('vision', 'imagen', 'Sees images');
    const seg = (id, rotulo) => h('button', 'dm-selmod-seg', { type: 'button', 'data-orden': id, 'aria-pressed': String(estado.orden === id) }, rotulo);
    const segNuevos = seg('nuevos', 'Newest');
    const segBaratos = seg('baratos', 'Cheapest');
    const lista = h('div', 'dm-selmod-lista rad-scroll', { role: 'listbox', id: nextId('dm-selmod-lista'), 'aria-label': `Models on ${nombreProv}`, 'data-rad-line': 'both' });
    buscador.setAttribute('aria-controls', lista.id);
    const panel = h('div', 'rad-menu dm-selmod', { role: 'dialog', 'aria-label': `Choose a ${nombreProv} model` },
      h('div', 'dm-selmod-cabeza', {},
        caja,
        h('div', 'dm-selmod-filtros', {}, chipTools, chipVision, h('div', 'dm-selmod-orden', { role: 'group', 'aria-label': 'Sort' }, segNuevos, segBaratos))),
      lista,
      h('p', 'dm-selmod-pie', {}, 'Price per million tokens: input · output. A model marked “no tools” can chat but can’t use tools.'));
    layer().append(panel);
    panel.style.minWidth = `${el.offsetWidth}px`;
    place(panel, el, { side: 'bottom', align: 'end' });
    wireScroll(lista);

    // ----- Las filas -----
    let activa = -1; // índice entre las filas de modelo visibles
    const filas = () => [...lista.querySelectorAll(':scope > .dm-selmod-fila:not([data-rad-leaving])')];
    const marcar = (i, { ver = true } = {}) => {
      const todas = filas();
      todas.forEach((f, j) => f.classList.toggle('is-active', j === i));
      activa = i >= 0 && i < todas.length ? i : -1;
      if (activa >= 0) {
        buscador.setAttribute('aria-activedescendant', todas[activa].id);
        if (ver) todas[activa].scrollIntoView({ block: 'nearest' });
      } else buscador.removeAttribute('aria-activedescendant');
    };

    const fila = (m) => {
      const estrella = h('button', 'rad-iconbutton dm-selmod-fijar', { type: 'button', 'data-accion': 'fijar-modelo', tabindex: '-1' }, icono('estrella'));
      const marcas = h('span', 'dm-selmod-marcas', {},
        m.tools === false ? h('span', 'dm-selmod-marca', {}, 'no tools') : null,
        m.vision === true ? icono('imagen', 'dm-selmod-ve') : null);
      if (m.vision === true) marcas.lastChild.setAttribute('data-rad-tip', 'Sees images');
      const nodo = h('div', 'rad-menu-item dm-selmod-fila', { role: 'option', id: nextId('dm-selmod-op'), 'data-modelo': m.id },
        estrella,
        h('span', 'dm-selmod-quien', {}, h('span', 'dm-selmod-nombre', {}, m.nombre), h('span', 'dm-selmod-fab', {}, m.fab || m.nota || '')),
        marcas,
        h('span', 'dm-selmod-precio', {}, m.entrada === undefined && !m.gratis ? '' : precio(m)),
        h('span', 'dm-selmod-ctx', {}, contexto(m.contexto)),
        icono('tilde', 'dm-selmod-tilde'));
      if (m.tools === false) nodo.dataset.sinTools = '';
      return nodo;
    };
    const ponerFila = (nodo, m) => {
      const fijo = datos.fijados(proveedor).includes(m.id);
      const estrella = nodo.querySelector('.dm-selmod-fijar');
      estrella.setAttribute('aria-pressed', String(fijo));
      estrella.setAttribute('aria-label', `${fijo ? 'Unpin' : 'Pin'} ${m.nombre}`);
      estrella.dataset.radTip = fijo ? 'Unpin' : 'Pin to the top';
      nodo.setAttribute('aria-selected', String(m.id === current));
    };

    function pintar() {
      const q = norm(estado.q.trim());
      const pasa = (m) => (!q || norm(`${m.nombre} ${m.fab ?? ''} ${m.id}`).includes(q))
        && (!estado.tools || m.tools === true)
        && (!estado.vision || m.vision === true);
      const fij = datos.fijados(proveedor);
      const fijos = fij.map((id) => porId.get(id)).filter((m) => m && pasa(m));
      const resto = modelos.filter((m) => !fij.includes(m.id) && pasa(m));
      if (estado.orden === 'baratos') resto.sort((a, b) => { const x = costo(a); const y = costo(b); return x[0] - y[0] || x[1] - y[1]; });
      else resto.sort((a, b) => (b.creado ?? 0) - (a.creado ?? 0));
      const todos = Boolean(q) || estado.todos;
      const visibles = todos ? resto : resto.slice(0, PRIMEROS);
      const items = [];
      if (fijos.length) {
        items.push({ k: 't-fijos', tipo: 'titulo', texto: 'Pinned' });
        for (const m of fijos) items.push({ k: `m-${m.id}`, tipo: 'modelo', m });
      }
      if (resto.length) {
        const titulo = q ? `Matches · ${resto.length}` : estado.orden === 'baratos' ? 'Cheapest' : 'Newest';
        items.push({ k: 't-resto', tipo: 'titulo', texto: titulo });
        for (const m of visibles) items.push({ k: `m-${m.id}`, tipo: 'modelo', m });
      }
      if (visibles.length < resto.length) items.push({ k: 'mas', tipo: 'mas', texto: `Show all ${resto.length}` });
      if (!fijos.length && !resto.length) items.push({ k: 'vacio', tipo: 'vacio', texto: q ? `No model matches “${estado.q.trim()}”.` : 'No model matches these filters.' });
      reconcile(lista, items, {
        key: (it) => it.k,
        create: (it) => {
          if (it.tipo === 'modelo') { const n = fila(it.m); ponerFila(n, it.m); return n; }
          if (it.tipo === 'mas') return h('button', 'rad-button dm-selmod-mas', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'ver-todos', tabindex: '-1' }, it.texto);
          const n = h(it.tipo === 'vacio' ? 'p' : 'div', it.tipo === 'vacio' ? 'dm-selmod-vacio' : 'dm-selmod-titulo', { role: 'presentation' }, h('span', 'rad-swap'));
          swapText(n.firstChild, it.texto);
          return n;
        },
        update: (n, it) => {
          if (it.tipo === 'modelo') ponerFila(n, it.m);
          else if (it.tipo === 'mas') n.textContent = it.texto;
          else swapText(n.firstChild, it.texto);
        },
      });
      // la activa sigue siendo la primera mientras se escribe; sin buscar, ninguna
      marcar(q ? 0 : -1, { ver: false });
    }

    const elegir = (id) => {
      cerrar({ volver: true });
      api.set(id, { emit: true });
    };

    // ----- Lo que se toca -----
    buscador.addEventListener('input', () => { estado.q = buscador.value; pintar(); lista.scrollTop = 0; });
    buscador.addEventListener('keydown', (e) => {
      const n = filas().length;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (n) marcar(activa < 0 ? 0 : (activa + 1) % n); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) marcar(activa <= 0 ? n - 1 : activa - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const f = filas()[activa]; if (f) elegir(f.dataset.modelo); }
    });
    const alternar = (id, chipEl) => {
      estado[id] = !estado[id];
      chipEl.setAttribute('aria-pressed', String(estado[id]));
      datos.ponerFiltrosModelos({ [id]: estado[id] });
      pintar();
    };
    chipTools.addEventListener('click', () => alternar('tools', chipTools));
    chipVision.addEventListener('click', () => alternar('vision', chipVision));
    for (const s of [segNuevos, segBaratos]) {
      s.addEventListener('click', () => {
        if (estado.orden === s.dataset.orden) return;
        estado.orden = s.dataset.orden;
        segNuevos.setAttribute('aria-pressed', String(estado.orden === 'nuevos'));
        segBaratos.setAttribute('aria-pressed', String(estado.orden === 'baratos'));
        datos.ponerFiltrosModelos({ orden: estado.orden });
        pintar();
        lista.scrollTop = 0;
      });
    }
    lista.addEventListener('click', (e) => {
      if (e.target.closest('[data-accion="ver-todos"]')) { estado.todos = true; pintar(); buscador.focus({ preventScroll: true }); return; }
      const f = e.target.closest('.dm-selmod-fila');
      if (!f || f.hasAttribute('data-rad-leaving')) return;
      if (e.target.closest('[data-accion="fijar-modelo"]')) {
        datos.fijar(proveedor, f.dataset.modelo, !datos.fijados(proveedor).includes(f.dataset.modelo));
        buscador.focus({ preventScroll: true });
        return;
      }
      elegir(f.dataset.modelo);
    });
    lista.addEventListener('pointermove', (e) => {
      const f = e.target.closest('.dm-selmod-fila');
      const i = f ? filas().indexOf(f) : -1;
      if (i !== activa) marcar(i, { ver: false });
    });
    // los fijados cambian también desde otro selector abierto (o desde acá)
    const sinFijados = datos.on('fijados', (d) => { if (d.proveedor === proveedor) pintar(); });

    // ----- Cerrar -----
    let cerrado = false;
    const sacarEscape = pushOverlay({ onEscape: () => cerrar({ volver: true }) });
    const afuera = (e) => {
      if (panel.contains(e.target)) return;
      if (el.contains(e.target)) { el._radJustClosed = true; setTimeout(() => { el._radJustClosed = false; }, 400); }
      cerrar({ volver: false });
    };
    // (con el panel abierto, lo de atrás no se mueve: es fijo y quedaría lejos de su botón)
    const rueda = (e) => { if (!panel.contains(e.target)) e.preventDefault(); };
    const alBlur = () => cerrar({ volver: false });
    const alResize = () => cerrar({ volver: false });
    const alSalirFoco = (e) => { if (e.relatedTarget && !panel.contains(e.relatedTarget)) cerrar({ volver: false }); };
    function cerrar({ volver = true } = {}) {
      if (cerrado) return;
      cerrado = true;
      sacarEscape();
      sinFijados();
      document.removeEventListener('pointerdown', afuera, true);
      document.removeEventListener('wheel', rueda, true);
      window.removeEventListener('blur', alBlur);
      window.removeEventListener('resize', alResize);
      panel.removeEventListener('focusout', alSalirFoco);
      el.setAttribute('aria-expanded', 'false');
      const teniaFoco = panel.contains(document.activeElement);
      dismiss(panel);
      if (volver && teniaFoco) el.focus({ preventScroll: true });
      abierto = null;
    }
    document.addEventListener('pointerdown', afuera, true);
    document.addEventListener('wheel', rueda, { capture: true, passive: false });
    window.addEventListener('blur', alBlur);
    window.addEventListener('resize', alResize);
    panel.addEventListener('focusout', alSalirFoco);

    pintar();
    // el elegido, a la vista (si está entre los que se ven)
    lista.querySelector('.dm-selmod-fila[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    present(panel);
    el.setAttribute('aria-expanded', 'true');
    buscador.focus({ preventScroll: true });
    abierto = { panel, cerrar };
  }

  el.addEventListener('click', () => {
    if (el._radJustClosed) { el._radJustClosed = false; return; }
    if (abierto) abierto.cerrar({ volver: true });
    else abrir();
  });
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !abierto) { e.preventDefault(); abrir(); }
  });

  const api = {
    el,
    get value() { return current; },
    set value(v) { api.set(v); },
    set(v, { emit = false } = {}) {
      if (!porId.has(v) || v === current) return;
      current = v;
      mostrar();
      if (emit) onChange?.(v);
    },
    close: () => abierto?.cerrar({ volver: false }),
  };
  return api;
}

/**
 * Un select de modelos para ese proveedor: con buscador si tiene cientos
 * (datos.conBuscador), el createSelect de siempre si no. Las mismas opciones.
 */
export function selectDeModelos(createSelect, { proveedor, modelos, value, placeholder, onChange }) {
  if (datos.conBuscador(proveedor)) return crearSelectorModelos({ proveedor, modelos, value, placeholder, onChange });
  return createSelect({ options: modelos.map((m) => ({ value: m.id, label: m.nombre })), value, placeholder, onChange });
}
