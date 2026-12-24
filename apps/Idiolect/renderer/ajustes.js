// Idiolect · Ajustes, en un modal que flota sobre la vista.
// No hay mucho que ajustar: dónde vive el glosario, qué archivos escribe,
// cómo anota Claude desde el chat y las actualizaciones.

import * as estado from './estado.js';
import { ICONOS } from './iconos.js';
import { openModal } from '/@core/modal.js';
import { toast } from '/@core/toast.js';
import { setBusy } from '/@core/busy.js';
import { swapText } from '/@core/motion.js';

const CLI = 'node S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs --expresion "…" --significa "…"';
const CLI_EVITAR = 'node S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs --evitar "…" --mejor "…"';

function h(tag, className, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of hijos) if (c != null) el.append(c);
  return el;
}
const icono = (n) => { const s = h('span', 'rad-icon'); s.innerHTML = ICONOS[n]; return s; };

function copiable(texto, tip) {
  const b = h('button', 'rad-iconbutton', { type: 'button', 'aria-label': tip, 'data-rad-tip': tip }, icono('copiar'));
  b.addEventListener('click', () => {
    navigator.clipboard.writeText(texto)
      .then(() => toast({ text: 'Copiado' }))
      .catch(() => toast({ text: 'No se pudo copiar', kind: 'danger' }));
  });
  return h('div', 'id-ruta', {}, h('code', 'id-ruta-t', { 'data-rad-tip': texto }, texto), b);
}

let abierto = null;

export function abrirAjustes() {
  if (abierto) return abierto;
  const g = estado.info();
  const nombre = (ruta) => String(ruta).split(/[\\/]/).pop();

  // Una celda de relevo nace VACÍA y se llena con swapText: el relevo solo ve
  // los elementos hijos, y un texto suelto adentro quedaba para siempre (al
  // volver de «Buscando…» se leía «Buscar actualizaciones» dos veces).
  const rotulo = h('span', 'rad-swap');
  swapText(rotulo, 'Buscar actualizaciones');
  const busca = h('button', 'rad-button', { type: 'button' }, icono('recargar'), rotulo);
  const msg = h('span', 'id-aj-msg rad-swap');
  swapText(msg, `Versión ${g.version}`);
  busca.addEventListener('click', async () => {
    if (busca.getAttribute('aria-busy') === 'true') return;
    setBusy(busca, true);
    swapText(busca.querySelector('.rad-swap'), 'Buscando…');
    let texto = '';
    try {
      const r = await window.rad.updates.check();
      if (!r.supported) texto = r.reason === 'dev' ? 'La de desarrollo no se actualiza: solo la instalada.' : 'Esta copia no se puede actualizar sola.';
      else if (r.error) texto = `No se pudo saber: ${r.error}`;
      else if (r.available) texto = `Hay una versión nueva: ${r.version}`;
      else texto = `Al día · ${g.version}`;
    } catch (err) {
      texto = `No se pudo saber: ${err?.message || err}`;
    }
    setBusy(busca, false);
    swapText(busca.querySelector('.rad-swap'), 'Buscar actualizaciones');
    swapText(msg, texto);
  });

  const cuerpo = h('div', 'id-ajustes', {},
    h('section', 'id-aj-grupo', {},
      h('h3', 'id-aj-h', {}, 'Archivos'),
      h('div', 'rad-field', {},
        h('span', 'rad-field-label', {}, 'Carpeta de datos'),
        copiable(g.datos, 'Copiar la ruta'),
        h('span', 'rad-field-hint', {}, 'Fija para la app, el CLI y Claude Code. Cada guardado regenera los dos glosarios.')),
      h('ul', 'id-aj-archivos', {},
        h('li', '', {}, icono('archivo'), h('span', '', {}, h('b', '', {}, nombre(g.archivo)), ' lo importa el CLAUDE.md global')),
        h('li', '', {}, icono('archivo'), h('span', '', {}, h('b', '', {}, nombre(g.agentes)), ' lo leen los agentes de BlackCode')))),
    h('section', 'id-aj-grupo', {},
      h('h3', 'id-aj-h', {}, 'Desde el chat'),
      h('div', 'rad-field', {},
        h('span', 'rad-field-label', {}, 'Claude anota con'),
        copiable(CLI, 'Copiar el comando'),
        copiable(CLI_EVITAR, 'Copiar el comando'),
        h('span', 'rad-field-hint', {}, 'Con el primero, una expresión tuya: lo que propone Claude entra como borrador y aparece en Por revisar. Con el segundo, una a evitar. La app abierta se entera sola.'))),
    h('section', 'id-aj-grupo', {},
      h('h3', 'id-aj-h', {}, 'Actualizaciones'),
      h('div', 'id-aj-fila', {}, busca, msg)));

  const m = openModal({ title: 'Ajustes', body: cuerpo, className: 'id-modal-ajustes', actions: [{ label: 'Listo', variant: 'primary' }] });
  abierto = m;
  m.closed.then(() => { abierto = null; });
  return m;
}

export const cerrarAjustes = () => abierto?.close();
