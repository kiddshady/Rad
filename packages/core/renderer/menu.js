// Rad · menús.
//
//   import { menuButton } from '/@core/menu.js';
//   menuButton(boton, () => [
//     { id: 'dup', label: 'Duplicar', icon: '<svg…>', shortcut: 'Ctrl+D', onSelect() { … } },
//     { separator: true },
//     { id: 'del', label: 'Eliminar', danger: true, onSelect() { … } },
//   ]);
//
// Contextual, en el punto del click derecho (o de la tecla de menú):
//
//   import { contextMenu } from '/@core/menu.js';
//   contextMenu(lista, (e) => {
//     const fila = e.target.closest('.fila');
//     return fila && [{ label: 'Renombrar', onSelect() { … } }];
//   });
//
// Un item puede tener su propio menú contextual (`menu: () => items`): sale con
// el click derecho sobre él, o con la tecla de menú, en lugar del primero
// (renombrar o quitar una entrada de una lista, sin otra ventana).
//
// Uno solo abierto a la vez. Se maneja con el teclado (flechas, Inicio, Fin,
// Enter, Escape) y el foco queda en el menú, no en los items: el item activo
// se marca con aria-activedescendant. Mover el foco item por item por código
// prendería el anillo de teclado aunque se esté usando el mouse.
//
// La trampa del ancla: el menú se cierra con un pointerdown afuera, y si ese
// afuera es su propio botón, el click que sigue lo volvería a abrir. El botón
// se acuerda de que acaba de cerrarlo y se traga ese click.

import { present, dismiss } from './motion.js';
import { layer, place, pushOverlay, nextId } from './overlays.js';
import { ICONOS } from './iconos.js';

let openMenuHandle = null;

export function closeMenus() {
  openMenuHandle?.close({ restoreFocus: false });
}

// (el tilde de todas las apps: /@core/iconos.js)
const CHECK_ICON = ICONOS.tilde;

// activate: 'first' | 'last' | un índice (entre los items, sin contar
// separadores). matchAnchorWidth: el menú es por lo menos tan ancho como su
// ancla, para un desplegable que calza con su botón; un contextual no lo usa.
// at: { x, y } en vez de anchor abre el menú con la esquina en ese punto (un
// contextual), o un DOMRect, junto a esa caja; al cerrar, el foco vuelve a
// donde estaba.
export function openMenu({ anchor, at, items, side = 'bottom', align = 'start', activate = null, matchAnchorWidth = false, onClose } = {}) {
  closeMenus();
  const previous = document.activeElement;

  const el = document.createElement('div');
  el.className = 'rad-menu';
  el.id = nextId('rad-menu');
  el.tabIndex = -1;
  el.setAttribute('role', 'menu');

  const rows = [];
  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'rad-menu-sep';
      sep.setAttribute('role', 'separator');
      el.append(sep);
      continue;
    }
    const row = document.createElement('div');
    row.className = 'rad-menu-item';
    row.id = nextId('rad-menu-item');
    row.setAttribute('role', item.checked !== undefined ? 'menuitemradio' : 'menuitem');
    if (item.checked !== undefined) row.setAttribute('aria-checked', String(Boolean(item.checked)));
    if (item.danger) row.dataset.variant = 'danger';
    if (item.disabled) row.setAttribute('aria-disabled', 'true');
    const icon = document.createElement('span');
    icon.className = 'rad-icon';
    if (item.checked) icon.innerHTML = CHECK_ICON;
    else if (item.icon) icon.innerHTML = item.icon;
    const label = document.createElement('span');
    label.className = 'rad-menu-label';
    label.textContent = item.label;
    row.append(icon, label);
    if (item.shortcut) {
      const kbd = document.createElement('kbd');
      kbd.className = 'rad-menu-key';
      kbd.textContent = item.shortcut;
      row.append(kbd);
    }
    el.append(row);
    rows.push({ row, item });
  }

  layer().append(el);
  if (matchAnchorWidth && anchor instanceof Element) el.style.minWidth = `${anchor.offsetWidth}px`;
  if (at instanceof DOMRect) place(el, at, { side, align });
  else if (at) place(el, new DOMRect(at.x, at.y, 0, 0), { side, align, gap: 0 });
  else place(el, anchor, { side, align });
  // (al cambiar el tamaño de la ventana se cierra, pero antes vuelve a su
  // ancla: si no, se esfumaba en el lugar viejo, lejos de su botón y hasta
  // fuera de un modal que ya se había corrido al centro nuevo; core 0.23.0)
  const replace = () => { if (!at && anchor instanceof Element && anchor.isConnected) place(el, anchor, { side, align }); };
  present(el);
  anchor?.setAttribute('aria-expanded', 'true');
  anchor?.setAttribute('aria-controls', el.id);

  let active = -1;
  const enabled = (i) => rows[i] && !rows[i].item.disabled;
  const setActive = (i) => {
    if (active >= 0) rows[active]?.row.classList.remove('is-active');
    active = i;
    if (i >= 0) {
      rows[i].row.classList.add('is-active');
      el.setAttribute('aria-activedescendant', rows[i].row.id);
      rows[i].row.scrollIntoView({ block: 'nearest' });
    } else {
      el.removeAttribute('aria-activedescendant');
    }
  };
  const step = (dir) => {
    if (!rows.length) return;
    let i = active;
    for (let n = 0; n < rows.length; n++) {
      i = (i + dir + rows.length) % rows.length;
      if (enabled(i)) return setActive(i);
    }
  };
  const edge = (fromEnd) => {
    const order = rows.map((_, i) => i);
    if (fromEnd) order.reverse();
    const i = order.find(enabled);
    if (i !== undefined) setActive(i);
  };

  let closed = false;
  const popStack = pushOverlay({ onEscape: () => close({ restoreFocus: true }) });

  const onOutside = (e) => {
    if (el.contains(e.target)) return;
    if (anchor && anchor.contains(e.target)) {
      anchor._radJustClosed = true;
      setTimeout(() => { if (anchor) anchor._radJustClosed = false; }, 400);
    }
    close({ restoreFocus: false });
  };
  const onBlur = () => close({ restoreFocus: false });
  const onResize = () => { replace(); close({ restoreFocus: false }); };
  // Con un menú abierto, lo de atrás no se mueve. La rueda fuera del menú no
  // scrollea la página (el menú es fijo: quedaba flotando lejos de su botón
  // mientras la vista corría por debajo), y adentro pasa solo si el menú
  // tiene para dónde ir: en su tope, o si no scrollea, tampoco sigue de largo
  // a la página. Fran lo vio en un select de 52 modelos, 25/11/2026.
  const onWheel = (e) => {
    if (!el.contains(e.target)) { e.preventDefault(); return; }
    const tope = el.scrollHeight - el.clientHeight;
    if (tope <= 0 || (e.deltaY < 0 && el.scrollTop <= 0) || (e.deltaY > 0 && el.scrollTop >= tope - 1)) e.preventDefault();
  };

  function close({ restoreFocus = true } = {}) {
    if (closed) return;
    closed = true;
    popStack();
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('wheel', onWheel, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', onResize);
    anchor?.setAttribute('aria-expanded', 'false');
    if (openMenuHandle === handle) openMenuHandle = null;
    const hadFocus = el.contains(document.activeElement);
    dismiss(el);
    if (restoreFocus && hadFocus) {
      const back = anchor ?? (previous instanceof HTMLElement && previous.isConnected ? previous : null);
      back?.focus({ preventScroll: true });
    }
    onClose?.();
  }

  const select = (i) => {
    if (!enabled(i)) return;
    const { item } = rows[i];
    close({ restoreFocus: true });
    item.onSelect?.(item);
  };

  el.addEventListener('pointermove', (e) => {
    const i = rows.findIndex((r) => r.row.contains(e.target));
    if (i !== active) setActive(enabled(i) ? i : -1);
  });
  el.addEventListener('pointerleave', () => setActive(-1));
  el.addEventListener('click', (e) => {
    const i = rows.findIndex((r) => r.row.contains(e.target));
    if (i >= 0) select(i);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); edge(false); }
    else if (e.key === 'End') { e.preventDefault(); edge(true); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (active >= 0) select(active); }
    else if (e.key === 'Tab') { e.preventDefault(); close({ restoreFocus: true }); }
  });

  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const mouse = e.button === 2;
    const i = mouse ? rows.findIndex((r) => r.row.contains(e.target)) : active;
    const suyos = enabled(i) ? rows[i].item.menu?.() : null;
    // (con la misma ancla: al cerrar, el foco vuelve a su botón)
    if (suyos?.length) openMenu({ anchor, at: mouse ? { x: e.clientX, y: e.clientY } : rows[i].row.getBoundingClientRect(), items: suyos, activate: mouse ? null : 'first' });
  });

  document.addEventListener('pointerdown', onOutside, true);
  // (no pasivo: tiene que poder frenar el scroll)
  document.addEventListener('wheel', onWheel, { capture: true, passive: false });
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', onResize);
  el.focus({ preventScroll: true });
  if (activate === 'first') edge(false);
  else if (activate === 'last') edge(true);
  else if (Number.isInteger(activate) && enabled(activate)) setActive(activate);

  const handle = { el, anchor, close };
  openMenuHandle = handle;
  return handle;
}

/**
 * Menú contextual: el click derecho (o la tecla de menú, o Shift+F10) sobre
 * target abre un menú en ese punto. getItems(evento) se llama en cada
 * apertura y dice qué items van para lo que se clickeó; si no devuelve
 * ninguno, no se abre nada. Sirve delegado: se engancha una vez en la lista
 * y getItems mira en qué fila cayó el click. Devuelve la función que lo saca.
 */
export function contextMenu(target, getItems, options = {}) {
  const onContext = (e) => {
    e.preventDefault();
    const items = getItems(e);
    if (!items?.length) return;
    // Desde el teclado no hay puntero. Chromium manda el punto del elemento
    // con foco; un evento sin punto sale junto al elemento, como de un ancla.
    const pointless = e.clientX === 0 && e.clientY === 0;
    openMenu({
      at: pointless ? (e.target instanceof Element ? e.target : target).getBoundingClientRect() : { x: e.clientX, y: e.clientY },
      items,
      activate: e.button === 2 ? null : 'first',
      ...options,
    });
  };
  target.addEventListener('contextmenu', onContext);
  return () => target.removeEventListener('contextmenu', onContext);
}

/** Engancha un botón que abre y cierra un menú. getItems() se llama en cada
    apertura, así el menú refleja el estado del momento. */
export function menuButton(anchor, getItems, options = {}) {
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'false');
  const open = (activate) => openMenu({ anchor, items: getItems(), activate, ...options });
  anchor.addEventListener('click', (e) => {
    if (anchor._radJustClosed) { anchor._radJustClosed = false; return; }
    if (openMenuHandle?.anchor === anchor) { openMenuHandle.close(); return; }
    // detail 0 = el click vino del teclado (Enter o Espacio): se activa el primero.
    open(e.detail === 0 ? 'first' : null);
  });
  anchor.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (openMenuHandle?.anchor !== anchor) open(e.key === 'ArrowDown' ? 'first' : 'last');
    }
  });
}
