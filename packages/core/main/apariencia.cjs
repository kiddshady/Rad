'use strict';

// Rad · la apariencia que elige el usuario (core 0.31.0, pedido de Fran el
// 16/12/2026: «una parte de apariencia en settings para elegir un theme en base
// a las pieles»). La app ofrece pieles y deja elegir fuentes; el usuario elige
// en el panel del renderer (renderer/appearance.js) y la app se reabre:
//
//   rad.start({
//     skin: require('@rad/skin-mono'),              // la de fábrica
//     appearance: {
//       skins: [require('@rad/skin-mono'), require('@rad/skin-graphite')],
//       fonts: true,                                  // interfaz y código
//     },
//   });
//
// Por qué se reabre y no cambia en caliente: la piel fija el backgroundColor
// con que nace la ventana (lo que pinta Electron antes del primer cuadro). Y el
// acento libre NO está, a propósito: Fran no lo quiere (16/12/2026).
//
// Lo elegido vive en _apariencia (un documento del proceso principal): el
// renderer lo pide y lo cambia solo por los canales de acá, que validan.
//
// Quién gana: lo elegido por el usuario > lo que pide la app > lo de fábrica.
// RAD_SKIN le gana a todo (el humo y las capturas lo usan para fijar una piel
// sin tocar lo guardado) y tiene que ser una de las ofrecidas.

const { app, ipcMain } = require('electron');

const DOC = '_apariencia';
const FONT_ROLES = ['ui', 'mono'];

function loadCatalog() {
  try { return require('@rad/fonts/catalog.json'); } catch { return {}; }
}

const fontsFor = (catalog, role) => Object.entries(catalog)
  .filter(([, f]) => f.roles.includes(role))
  .map(([id, f]) => ({ id, family: f.family }));

/** Arma la apariencia antes de abrir la ventana: la piel y las fuentes con que
    arranca, y el estado que necesitan los canales. Sin `appearance` en las
    opciones, todo queda como lo pidió la app. */
function prepare(options, deps) {
  const { checkSkin } = deps;
  const conf = options.appearance;
  if (!conf) return { skin: options.skin, fonts: options.fonts, state: null };

  const byId = new Map();
  for (const s of [options.skin, ...(conf.skins ?? [])]) {
    checkSkin(s);
    const seen = byId.get(s.id);
    if (seen && seen !== s) throw new Error(`[rad] dos pieles distintas con el id "${s.id}"`);
    byId.set(s.id, s);
  }

  const forced = process.env.RAD_SKIN;
  if (forced && !byId.has(forced)) {
    throw new Error(`[rad] RAD_SKIN pide la piel "${forced}", que la app no ofrece (hay: ${[...byId.keys()].join(', ')})`);
  }

  const saved = sanitize(deps.store.read(DOC), byId, conf.fonts ? loadCatalog() : null);
  const skin = byId.get(forced || saved.skin) ?? options.skin;

  let fonts = options.fonts;
  if (conf.fonts && fonts !== false) {
    fonts = { ...(fonts ?? {}) };
    if (saved.fonts.ui) { fonts.ui = saved.fonts.ui; fonts.display = saved.fonts.ui; }
    if (saved.fonts.mono) fonts.mono = saved.fonts.mono;
  }
  return { skin, fonts, state: { byId, skin, withFonts: Boolean(conf.fonts) && options.fonts !== false } };
}

// Lo guardado puede ser de otra versión de la app (una piel que ya no está,
// una fuente que salió del catálogo, como Cascadia): lo que no sirve se ignora
// con un aviso, no frena el arranque.
function sanitize(raw, byId, catalog) {
  const out = { skin: null, fonts: {} };
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.skin === 'string') {
    if (byId.has(raw.skin)) out.skin = raw.skin;
    else console.warn(`[rad] la piel guardada "${raw.skin}" ya no se ofrece: se usa la de fábrica`);
  }
  if (catalog && raw.fonts && typeof raw.fonts === 'object') {
    for (const role of FONT_ROLES) {
      const id = raw.fonts[role];
      if (typeof id !== 'string') continue;
      if (catalog[id]?.roles.includes(role)) out.fonts[role] = id;
      else console.warn(`[rad] la fuente guardada "${id}" ya no sirve para ${role}: se usa la de la app`);
    }
  }
  return out;
}

/** Los canales del panel. `fonts` son las que quedaron en uso (con su id). */
function wire(state, { store, fonts, lang = 'es' }) {
  ipcMain.handle('rad:appearance:get', () => {
    if (!state) return null;
    const catalog = state.withFonts ? loadCatalog() : null;
    return {
      skins: [...state.byId.values()].map((s) => ({
        id: s.id,
        name: s.name,
        // (una app en inglés muestra la descripción en inglés, si la piel la trae)
        description: (lang === 'en' && s.descriptionEn) || s.description || '',
        preview: (Array.isArray(s.preview) && s.preview.length ? s.preview : [s.base]).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)),
        active: s === state.skin,
      })),
      fonts: catalog ? Object.fromEntries(FONT_ROLES.map((role) => [role, {
        current: fonts[role]?.id ?? null,
        options: fontsFor(catalog, role),
      }])) : null,
    };
  });

  ipcMain.handle('rad:appearance:set', async (_e, choice) => {
    if (!state) throw new Error('[rad] esta app no ofrece elegir la apariencia');
    if (!choice || typeof choice !== 'object') throw new Error('[rad] apariencia inválida');
    const next = sanitize(store.read(DOC), state.byId, state.withFonts ? loadCatalog() : null);
    if (choice.skin != null) {
      if (!state.byId.has(choice.skin)) throw new Error(`[rad] no hay ninguna piel "${choice.skin}"`);
      next.skin = choice.skin;
    }
    if (choice.fonts != null) {
      if (!state.withFonts) throw new Error('[rad] esta app no deja elegir las fuentes');
      const catalog = loadCatalog();
      for (const [role, id] of Object.entries(choice.fonts)) {
        if (!FONT_ROLES.includes(role)) throw new Error(`[rad] rol de fuente desconocido: ${role}`);
        if (!catalog[id]?.roles.includes(role)) throw new Error(`[rad] la fuente "${id}" no sirve para ${role}`);
        next.fonts[role] = id;
      }
    }
    await store.write(DOC, next);
    // En el humo solo guarda: la pasada siguiente comprueba que se acordó.
    if (process.env.RAD_SMOKE) return { reopen: false };
    // El guardado ya está en disco; relaunch arranca la nueva cuando esta
    // termina de salir (before-quit baja lo demás), así que no chocan por la
    // instancia única. Con bandeja, before-quit también la deja salir.
    app.relaunch();
    app.quit();
    return { reopen: true };
  });
}

module.exports = { prepare, wire, DOC };
