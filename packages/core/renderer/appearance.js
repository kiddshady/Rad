// Rad · el panel de apariencia (core 0.31.0).
//
// Lo que el usuario elige de cómo se ve la app: la piel, entre las que la app
// ofrece, y (si la app lo deja) la fuente de la interfaz y la del código. La
// app lo pone donde quiera, casi siempre en su Settings:
//
//   import { appearancePanel } from '/@core/appearance.js';
//   seccion.append(appearancePanel({ beforeApply: () => !agenteContestando }));
//
// y del lado del main, rad.start({ appearance: { skins: [...], fonts: true } })
// (main/apariencia.cjs). Elegir no cambia nada todavía: «Aplicar» guarda y la
// app se cierra y vuelve a abrir con lo elegido, porque la piel fija el color
// con que nace la ventana. `beforeApply` puede devolver false (o una promesa)
// para no reabrir: lo mismo que el beforeInstall de una actualización.
//
// El acento libre no está a propósito: Fran no lo quiere (16/12/2026).

import { createSelect } from './controls.js';
import { ms, token, SAFETY_MS } from './motion.js';
import { t } from './strings.js';

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const wait = (time) => new Promise((r) => setTimeout(r, time));

/** El panel entero. Devuelve el elemento enseguida y se llena cuando llega el
    estado del main (entra fundiéndose). `panel.ready` se cumple al llenarse. */
export function appearancePanel({ beforeApply } = {}) {
  const panel = make('div', 'rad-appearance');
  panel.setAttribute('data-loading', '');
  panel.ready = (window.rad?.appearance?.get() ?? Promise.resolve(null)).then((state) => {
    if (!state) {
      console.warn('[rad] appearancePanel: la app no ofrece apariencia (rad.start({ appearance }))');
      return;
    }
    fill(panel, state, beforeApply);
    panel.removeAttribute('data-loading');
  });
  return panel;
}

function fill(panel, state, beforeApply) {
  const activeSkin = state.skins.find((s) => s.active)?.id ?? state.skins[0]?.id;
  const current = { skin: activeSkin, fonts: {} };
  for (const [role, f] of Object.entries(state.fonts ?? {})) current.fonts[role] = f.current;
  const pending = { skin: current.skin, fonts: { ...current.fonts } };

  // ---------- Pieles: un grupo de radios hecho de tarjetas ----------
  const skinLabel = make('span', 'rad-field-label', t.appearanceSkin);
  skinLabel.id = `rad-appearance-skin-${Math.random().toString(36).slice(2, 8)}`;
  const group = make('div', 'rad-appearance-skins');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', skinLabel.id);
  const cards = state.skins.map((s) => {
    const card = make('button', 'rad-appearance-skin');
    card.type = 'button';
    card.dataset.skin = s.id;
    card.setAttribute('role', 'radio');
    card.toggleAttribute('data-active', s.active);
    const swatches = make('span', 'rad-appearance-swatches');
    swatches.setAttribute('aria-hidden', 'true');
    for (const color of s.preview) {
      const i = make('i');
      i.style.backgroundColor = color; // por CSSOM: la CSP no deja estilos en atributos
      swatches.append(i);
    }
    const head = make('span', 'rad-appearance-skin-head');
    head.append(make('span', 'rad-appearance-skin-name', s.name));
    if (s.active) head.append(make('span', 'rad-appearance-chip', t.appearanceInUse));
    card.append(swatches, head);
    if (s.description) card.append(make('span', 'rad-appearance-skin-desc', s.description));
    card.addEventListener('click', () => choose(s.id));
    return card;
  });
  group.append(...cards);
  // Las flechas recorren y eligen, como en un grupo de radios: Tab entra y sale.
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let index = cards.findIndex((c) => c.dataset.skin === pending.skin);
    if (step) index = (index + step + cards.length) % cards.length;
    else if (e.key === 'Home') index = 0;
    else if (e.key === 'End') index = cards.length - 1;
    else return;
    e.preventDefault();
    choose(cards[index].dataset.skin);
    cards[index].focus();
  });
  const skinField = make('div', 'rad-field rad-appearance-field');
  skinField.append(skinLabel, group);
  panel.append(skinField);

  // ---------- Fuentes ----------
  const selects = {};
  if (state.fonts) {
    const fontsRow = make('div', 'rad-appearance-fonts');
    for (const [role, label] of [['ui', t.appearanceFontUi], ['mono', t.appearanceFontMono]]) {
      const f = state.fonts[role];
      if (!f) continue;
      const field = make('div', 'rad-field rad-appearance-field');
      field.dataset.role = role;
      const select = createSelect({
        label,
        value: f.current,
        options: f.options.map((o) => ({ value: o.id, label: o.family })),
        onChange: (v) => { pending.fonts[role] = v; sync(); },
      });
      selects[role] = select;
      field.append(make('span', 'rad-field-label', label), select.el);
      fontsRow.append(field);
    }
    panel.append(fontsRow);
  }

  // ---------- Aplicar ----------
  const foot = make('div', 'rad-appearance-foot');
  const note = make('p', 'rad-field-hint rad-appearance-note', t.appearanceNote);
  const apply = make('button', 'rad-button', t.appearanceApply);
  apply.type = 'button';
  apply.dataset.variant = 'primary';
  apply.classList.add('rad-appearance-apply');
  foot.append(note, apply);
  panel.append(foot);

  const dirty = () => pending.skin !== current.skin
    || Object.keys(pending.fonts).some((role) => pending.fonts[role] !== current.fonts[role]);

  function sync() {
    for (const card of cards) {
      const on = card.dataset.skin === pending.skin;
      card.setAttribute('aria-checked', String(on));
      card.tabIndex = on ? 0 : -1;
    }
    apply.disabled = !dirty();
    panel.toggleAttribute('data-dirty', dirty());
  }
  function choose(id) {
    if (pending.skin === id) return;
    pending.skin = id;
    sync();
  }
  sync();

  apply.addEventListener('click', async () => {
    if (!dirty()) return;
    const choice = { skin: pending.skin };
    if (state.fonts) choice.fonts = { ...pending.fonts };
    if (beforeApply && (await beforeApply(choice)) === false) return;
    apply.disabled = true;
    // La app se va antes de cerrar la ventana: nada desaparece de golpe.
    const app = document.querySelector('.rad-root');
    const dur = ms('dur-base');
    const fade = app?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: token('ease-in-out'), fill: 'forwards' });
    await wait(dur + SAFETY_MS / 2);
    const back = () => {
      app?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, easing: token('ease-in-out') });
      fade?.cancel();
      sync();
    };
    try {
      const result = await window.rad.appearance.set(choice);
      // (en el humo se guarda sin reabrir: la app vuelve)
      if (!result?.reopen) {
        Object.assign(current, { skin: choice.skin, fonts: { ...(choice.fonts ?? {}) } });
        back();
      }
    } catch (err) {
      console.error(`[rad] no se pudo aplicar la apariencia: ${err.message}`);
      back();
    }
  });

  panel.radAppearance = { choose, get pending() { return structuredClone(pending); }, apply, cards, selects };
}
