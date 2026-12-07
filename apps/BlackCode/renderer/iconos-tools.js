// Un ícono por tool, para las filas del chat. Es el sistema de NeonCode
// (1.11.3): los paths vienen de su renderer/js/icons.js, tal cual, y qué ícono
// lleva cada tool, de su TOOL_CHIP (renderer/js/chat/messages.js). Fran pidió
// traerlo el 24/11/2026.
//
// Puntas redondas, viewBox 24; se tiñen con currentColor. Los paths son de la
// grilla de 24 con trazo 2, pero se dibujan con 2,25: a 16 px eso da 1,5, el
// trazo de los de la app (piezas.js) y el de los que vinieron de 24 a la app
// (agentes, varita, canvas…). Con 2 quedaban en 1,33 y las filas se veían más
// finas que el resto (Fran lo eligió el 01/12/2026, comparando capturas en
// Documents\BlackCode-mockups\grosor-iconos).
//
// Origen: varios de estos paths vienen de Feather Icons (MIT, © Cole Bemis) —
// mismo trazo 2 / viewBox 24, así que encajan sin retocar. Otros son propios de
// NeonCode o modificados a partir de esos. La licencia MIT de Feather pide que
// el aviso viaje con las copias: acá está.
//
//   Feather Icons — https://github.com/feathericons/feather
//   Copyright (c) 2013-2023 Cole Bemis. MIT License.
//   Texto completo en THIRD-PARTY.md.

import { h, icono } from './piezas.js';

// 2,25 en la grilla de 24 = 1,5 a 16 px (ver arriba)
const TRAZO = 2.25;

const PATHS = {
  // fetch: el eslabón de la cadena en diagonal (el `link` de Feather). Fran lo
  // eligió en su maqueta el 28/11/2026 (Documents\BlackCode-mockups\
  // fetch-iconos.html): la flecha contra la barra de NeonCode se leía como Tab,
  // no como «traer una URL».
  cadena: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  library: "M4 4v16M8 8v12M12 6v14l4 0M16 6l4 14",
  db: "M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM20 12c0 1.7-3.6 3-8 3s-8-1.3-8-3M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5",
  drive: "M22 12H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6.5 16h.01",
  exchange: "M3 8h14M14 5l3 3-3 3M21 16H7M10 13l-3 3 3 3",
  delegate: "M12 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M12 8v3M12 11c-4 0-6 1.5-6 5M12 11c4 0 6 1.5 6 5M6 16a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M18 16a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  // hang_up: el tubo colgado. Es el MISMO dibujo que `colgar` de piezas.js (el
  // del botón rojo de la llamada): su tubo girado 135° y bajado 0,81, pasado a
  // esta grilla (×1,5) con cada punto ya calculado. No va el de piezas.js tal
  // cual porque aquel es relleno, para leerse sobre el rojo, y en una fila de
  // íconos de trazo quedaba una mancha. Antes la fila llevaba la llave
  // genérica (Fran, 04/12/2026: pidió un teléfono).
  colgar: "M20.38 16.5L22.18 14.7A2.1 2.1 0 0 0 22.08 11.62A14.4 14.4 0 0 0 1.92 11.62A2.1 2.1 0 0 0 1.82 14.7L3.62 16.5L7.55 14.91V12.15A10.73 10.73 0 0 1 16.45 12.15V14.91Z",
};

// El ícono AGRUPA: las tools de una misma familia comparten el suyo (los jobs
// con el shell, que son el mismo PowerShell; las del navegador entre sí) y lo
// que cuenta qué pasó es el resto de la fila. Están también las tools que BlackCode
// todavía no tiene: llegan con su ícono puesto.
const DE_TOOL = {
  fs_read: 'carpeta', fs_view: 'ojo', fs_write: 'lapiz', fs_edit: 'lapiz', fs_delete: 'tacho',
  code_search: 'lupa', web_search: 'lupa',
  shell_exec: 'terminal', cmd_exec: 'terminal',
  job_start: 'terminal', job_output: 'terminal', job_kill: 'terminal',
  run_code: 'codigo', db_query: 'db', sqlite_query: 'drive',
  fetch: 'cadena', http_request: 'exchange',
  os_open: 'externo', screen_capture: 'ojo',
  browser_navigate: 'globo', browser_read: 'globo', browser_click: 'globo',
  browser_type: 'globo', browser_press: 'globo', browser_upload: 'globo',
  canvas: 'canvas', notepad: 'cuaderno', notepad_write: 'cuaderno',
  chat_search: 'chat', chat_read: 'chat', rag_search: 'library', schedule: 'reloj',
  skill: 'skills', create_skill: 'skills', list_skills: 'skills',
  mcp: 'enchufe', delegate: 'delegate',
  remember: 'memoria', recall: 'memoria',
  generate_image: 'varita',
  ask_agent: 'agentes',
  hang_up: 'colgar',
};

/** El nombre del ícono de una tool, o null si no tiene uno propio. */
// (las tools de un servidor MCP se llaman `mcp_<servidor>_<tool>`: todas llevan el enchufe)
const nombreDe = (tool) => DE_TOOL[tool] ?? (typeof tool === 'string' && tool.startsWith('mcp_') ? 'enchufe' : null);

// Los que la app ya tiene (la carpeta, el lápiz, el tacho, la lupa, el globo,
// el reloj, la terminal, el ojo, la memoria, el chat, las skills, el cuaderno,
// el canvas, la varita, el código, el enchufe…) van tal cual los dibuja
// piezas.js, en su grilla de 16: UN ícono por idea en toda la app y en todo
// Rad (Fran, 3/12/2026; antes las filas tenían su propia copia de NeonCode).
// Acá, en la grilla de 24, quedan solo los que no tienen pareja en la app.
export const iconoDeTool = (tool) => nombreDe(tool);

/** El ícono de una tool en su caja, como icono() de piezas.js. Una tool sin
 *  ícono propio lleva el genérico: la llave fija. */
export function iconoTool(tool, extra = '') {
  const nombre = nombreDe(tool);
  if (!nombre) return icono('tool', extra);
  if (!(nombre in PATHS)) {
    const caja = icono(nombre, extra);
    caja.dataset.icono = nombre;
    return caja;
  }
  const caja = h('span', `rad-icon ${extra}`.trim(), { 'data-icono': nombre });
  caja.innerHTML = `<svg viewBox="0 0 24 24" stroke-width="${TRAZO}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[nombre]}"/></svg>`;
  return caja;
}
