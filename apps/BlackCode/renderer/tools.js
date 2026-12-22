// Las tools en la conversación: la fila de cada llamada con su estado, el
// contador que va debajo de la respuesta y la tarjeta que pide permiso.
//
// La regla que viene de NeonCode: la interfaz dice HECHOS. Cada llamada deja
// su fila, también la que el usuario rechazó y la que la app cortó, y el
// contador aparece siempre que el turno tuvo tools, aunque no haya corrido
// ninguna. Si solo apareciera cuando algo anda mal, sería una acusación.

import { openModal } from '/@core/modal.js';
import { wireControls } from '/@core/controls.js';
import { swapText } from '/@core/motion.js';
import { contextMenu } from '/@core/menu.js';
import { abrirVisor, menuDeDato } from './visor.js';
import { toast } from '/@core/toast.js';
import * as datos from './datos.js';
import { h, icono } from './piezas.js';
import { iconoTool } from './iconos-tools.js';
import { vistaDe } from './vista-permiso.js';

const ESTADOS = {
  run: 'running',
  ok: 'done',
  error: 'failed',
  declined: 'declined',
  aborted: 'cancelled',
  blocked: 'blocked',
};

// Una imagen de generate_image. No viaja adentro del chat: está en un archivo
// y acá se la pide por su ruta, cuando la fila se acerca a la vista (un chat
// con muchas imágenes no las carga todas al abrir). Un clic la abre en el
// visor (visor.js) y el clic derecho, su menú: el mismo adentro del visor.
const vistas = new Map(); // archivo -> Promise<dataUrl | null>
const VISTAS_MAX = 60;
const verArchivo = (archivo) => {
  if (!vistas.has(archivo)) {
    // (un fallo no se recuerda: la próxima vez se vuelve a pedir)
    const pedida = window.rad.invoke('imagenes:ver', archivo).catch(() => null).then((url) => { if (!url) vistas.delete(archivo); return url; });
    vistas.set(archivo, pedida);
    if (vistas.size > VISTAS_MAX) vistas.delete(vistas.keys().next().value);
  }
  return vistas.get(archivo);
};
async function cargarGenerada(caja) {
  const url = await verArchivo(caja.dataset.archivo);
  if (url) { caja.querySelector('img').src = url; caja.setAttribute('data-lista', ''); } else { caja.setAttribute('data-falta', ''); caja.querySelector('.dm-generada-nota').textContent = 'This image file is gone.'; }
}
const alAcercarse = new IntersectionObserver((entradas) => {
  for (const e of entradas) if (e.isIntersecting) { alAcercarse.unobserve(e.target); cargarGenerada(e.target); }
}, { rootMargin: '600px 0px' });
function generada(im) {
  const caja = h('button', 'dm-generada', { type: 'button', 'data-archivo': im.archivo, 'aria-label': `Generated image ${im.name}: view`, 'data-rad-tip': im.name },
    h('img', 'dm-generada-img', { alt: im.name }), h('span', 'dm-generada-nota'));
  const pedir = (canal) => window.rad.invoke(canal, im.archivo).catch(() => null);
  const items = () => {
    const falta = caja.hasAttribute('data-falta');
    return [
      { id: 'abrir', label: 'Open', icon: icono('externo').innerHTML, disabled: falta, onSelect: async () => { if (!(await pedir('imagenes:abrir'))?.ok) toast({ text: 'That image file is gone.', kind: 'danger' }); } },
      { id: 'guardar', label: 'Save as…', icon: icono('bajar').innerHTML, disabled: falta, onSelect: async () => {
        const r = await pedir('imagenes:guardar-como');
        if (r?.ok) toast({ text: 'Saved' }); else if (!r?.cancelado) toast({ text: `Could not save the image: ${r?.error ?? 'unknown error'}`, kind: 'danger' });
      } },
      { id: 'mostrar', label: 'Show in folder', icon: icono('carpeta').innerHTML, disabled: falta, onSelect: async () => { if (!(await pedir('imagenes:mostrar'))?.ok) toast({ text: 'That image file is gone.', kind: 'danger' }); } },
      { id: 'copiar', label: 'Copy path', icon: icono('copiar').innerHTML, onSelect: () => navigator.clipboard.writeText(im.archivo).then(() => toast({ text: 'Copied' }), () => toast({ text: 'Could not copy', kind: 'danger' })) },
    ];
  };
  caja.addEventListener('click', (e) => {
    const src = caja.querySelector('.dm-generada-img').getAttribute('src');
    if (!src || caja.hasAttribute('data-falta')) return; // (todavía cargando, o el archivo ya no está: el menú lo dice)
    // (detail 0 = Enter o Espacio: abierto con el teclado, el anillo vuelve)
    abrirVisor({ src, nombre: nombreDeArchivo(im.archivo) || im.name, menu: items, origen: caja, conPuntero: e.detail > 0 });
  });
  contextMenu(caja, items);
  alAcercarse.observe(caja);
  return caja;
}
const nombreDeArchivo = (ruta) => String(ruta || '').split(/[\\/]/).pop();

// Una imagen que viaja adentro del chat (la captura de screen_capture, un
// gráfico de run_code): no tiene archivo propio. Un clic la abre en el visor;
// el clic derecho, su menú (menuDeDato, en visor.js).
function enChat(im) {
  const nombre = im.name || 'image.png';
  const caja = h('button', 'dm-tool-imagen-caja', { type: 'button', 'aria-label': `Image ${nombre}: view`, 'data-rad-tip': nombre },
    h('img', 'dm-tool-imagen', { src: im.dataUrl, alt: nombre }));
  const items = menuDeDato(im.dataUrl, nombre);
  caja.addEventListener('click', (e) => abrirVisor({ src: im.dataUrl, nombre, menu: items, origen: caja, conPuntero: e.detail > 0 }));
  contextMenu(caja, items);
  return caja;
}

/** La fila de una llamada: qué tool, sobre qué, y cómo terminó. Se abre para
 *  ver lo que devolvió. */
export function filaTool(m) {
  const cabeza = h('button', 'dm-tool-cabeza', { type: 'button', 'aria-expanded': 'false' },
    iconoTool(m.tool, 'dm-tool-icono'),
    h('span', 'dm-tool-nombre'),
    h('span', 'dm-tool-que rad-swap'),
    h('span', 'dm-tool-estado rad-swap'),
    icono('chevron', 'dm-tool-chevron'));
  const salida = h('pre', 'dm-tool-pre');
  // las imágenes que dejó la llamada (un gráfico de run_code): siempre a la vista
  const imagenes = h('div', 'dm-tool-imagenes');
  const nodo = h('div', 'dm-tool', {}, cabeza, h('div', 'dm-tool-salida', {}, h('div', 'dm-tool-salida-in', {}, salida)), imagenes);
  cabeza.addEventListener('click', () => {
    if (!nodo.hasAttribute('data-con-salida')) return;
    const abierto = !nodo.hasAttribute('data-abierto');
    nodo.toggleAttribute('data-abierto', abierto);
    cabeza.setAttribute('aria-expanded', String(abierto));
  });
  ponerTool(nodo, m);
  return nodo;
}

export function ponerTool(nodo, m) {
  nodo.dataset.estado = m.estado;
  nodo.dataset.tool = m.tool;
  // Lo que corrió un subagente cuelga de la fila de delegate que lo lanzó; con
  // varios a la vez, cada fila dice de cuál es.
  if (m.sub) {
    nodo.dataset.sub = m.sub;
    if (m.subN) nodo.dataset.subn = String(m.subN);
  }
  const nombre = nodo.querySelector('.dm-tool-nombre');
  if (nombre.textContent !== m.tool) nombre.textContent = m.tool;
  swapText(nodo.querySelector('.dm-tool-que'), m.texto || '');
  swapText(nodo.querySelector('.dm-tool-estado'), ESTADOS[m.estado] ?? m.estado);
  const texto = m.salida ? `${m.salida}${m.cortada ? '\n… (the rest was cut here; the agent got all of it)' : ''}` : '';
  const pre = nodo.querySelector('.dm-tool-pre');
  if (pre.textContent !== texto) pre.textContent = texto;
  nodo.toggleAttribute('data-con-salida', Boolean(texto));
  const caja = nodo.querySelector('.dm-tool-imagenes');
  const lista = Array.isArray(m.imagenes) ? m.imagenes : [];
  if (caja.childElementCount !== lista.length) {
    caja.replaceChildren(...lista.map((im) => (im.archivo ? generada(im) : enChat(im))));
  }
  nodo.toggleAttribute('data-con-imagenes', lista.length > 0);
  if (!texto) { nodo.removeAttribute('data-abierto'); nodo.querySelector('.dm-tool-cabeza').setAttribute('aria-expanded', 'false'); }
}

/** «3 tools · 2 done, 1 failed», o '' si el turno no usó ninguna. Un turno sin
 * tools no dice «no tools» (26/11/2026, Fran: casi todos son así, y que no
 * aparezca nada ya lo dice). */
export function cuentaTools(m) {
  if (!Array.isArray(m.tools)) return '';
  const agotado = m.agotado ? ' · tool steps ran out for this turn, so something may be unfinished' : '';
  if (!m.tools.length) return agotado.slice(3);
  const de = (s) => m.tools.filter((t) => t.status === s).length;
  const partes = [
    de('ok') && `${de('ok')} done`,
    de('error') && `${de('error')} failed`,
    de('declined') && `${de('declined')} declined`,
    de('aborted') && `${de('aborted')} cancelled`,
    de('blocked') && `${de('blocked')} blocked`,
  ].filter(Boolean);
  return `${m.tools.length} ${m.tools.length === 1 ? 'tool' : 'tools'} · ${partes.join(', ')}${agotado}`;
}

/**
 * La tarjeta de permiso: qué tool quiere correr, con qué, y qué va a cambiar.
 * Cerrarla sin elegir es decir que no. Devuelve { callId, cerrar() }: la app
 * la cierra sola si el turno se frena o la llamada deja de esperar.
 */
export function abrirPermiso(chatId, pide) {
  const confiar = h('input', '', { type: 'checkbox', id: `dm-confiar-${pide.callId}` });
  const args = h('dl', 'dm-permiso-args');
  for (const [k, v] of Object.entries(pide.args ?? {})) {
    args.append(h('dt', '', {}, k), h('dd', 'rad-mono', {}, typeof v === 'string' ? v : JSON.stringify(v)));
  }
  const vista = vistaDe(pide.vista);
  // En una llamada, «Allow for this call»: aprueba esta tool y deja de
  // preguntar por TODO su grupo hasta que la llamada termina (Fran,
  // 04/12/2026: en una llamada aprobó 15 tarjetas de 15, y 11 eran clics y
  // tipeos del navegador para mandar un solo WhatsApp). Va solo si el proceso
  // principal la ofrece (`porLlamada`): mandar a la papelera y subir un
  // archivo preguntan siempre, y las notas nunca preguntan. Lo aprobado vive
  // en la memoria del proceso principal y se olvida al cortar.
  const porLlamada = pide.porLlamada && typeof pide.porLlamada.etiqueta === 'string' ? pide.porLlamada : null;
  const cuerpo = h('div', 'dm-permiso', {},
    h('p', 'dm-permiso-que', pide.sub ? { 'data-sub': String(pide.sub) } : {}, pide.remoto ? `${pide.remoto.agente}, on ${pide.remoto.equipo}, wants to run ` : pide.sub ? (pide.sub === true ? 'A subagent wants to run ' : `Subagent ${pide.sub} wants to run `) : 'The agent wants to run ', h('strong', 'rad-mono', {}, pide.name), pide.label ? ' on ' : '.', pide.label ? h('strong', '', {}, pide.label) : null, pide.label ? '.' : null),
    // (la alarma de credenciales: por qué esta tarjeta sale aunque el chat esté en automático)
    typeof pide.sensible === 'string' && pide.sensible ? h('p', 'dm-permiso-frase', { 'data-tono': 'warning', 'data-estado': 'permiso-sensible' }, `This touches ${pide.sensible}. It asks every time, even in auto mode.`) : null,
    vista,
    // con un diff a la vista, los argumentos crudos repiten lo mismo en feo
    pide.vista?.mode === 'diff' || pide.vista?.mode === 'new' || pide.vista?.mode === 'tarea' ? null : (args.childElementCount ? args : null),
    // (sin la casilla cuando no vale: un turno de voz sin «Let voice act», un
    // servidor MCP que pregunta siempre y un turno de llamada, que tiene su
    // «Allow for this call», preguntan igual; ver chat.cjs)
    // (vale para ESTA tool, no para el chat entero: 1.40.0)
    pide.sinConfiar ? null : h('label', 'rad-check dm-permiso-confiar', {}, confiar, h('span', 'rad-check-box'), h('span', '', {}, 'Don’t ask again for ', h('span', 'rad-mono', {}, pide.name), ' in this chat')),
    // (justo encima de los botones: a qué alcanza «Allow for this call»)
    porLlamada ? h('p', 'dm-permiso-llamada', { 'data-estado': 'permiso-llamada', 'data-grupo': String(porLlamada.grupo ?? '') }, `Stops asking for ${porLlamada.etiqueta} until this call ends.`) : null);
  wireControls(cuerpo);

  let porLaApp = false;
  const modal = openModal({
    title: `Allow ${pide.name}?`,
    body: cuerpo,
    actions: [
      { id: 'no', label: 'Decline' },
      // (entre los dos: el primario sigue siendo «Allow», que aprueba solo esta)
      ...(porLlamada ? [{ id: 'llamada', label: 'Allow for this call' }] : []),
      { id: 'si', label: 'Allow', variant: 'primary' },
    ],
  });
  modal.el.dataset.permiso = pide.callId;
  // El foco va al panel y no a «Allow»: la tarjeta aparece sola, muchas veces
  // mientras el usuario escribe, y con el foco en el botón el Enter o la barra
  // de lo que venía tecleando la aprobaba sin que la leyera (auditoría del
  // 22/12/2026). Con Tab se llega a los botones.
  modal.el.focus({ preventScroll: true });
  // (el núcleo no marca los botones de un modal: este se busca por su lugar, el del medio)
  if (porLlamada) modal.el.querySelectorAll('.rad-modal-actions > .rad-button')[1]?.setAttribute('data-accion', 'permiso-llamada');
  modal.closed.then((r) => { if (!porLaApp) datos.confirmar(chatId, r === 'si' || r === 'llamada', r === 'si' && confiar.checked, r === 'llamada'); });
  return { callId: pide.callId, cerrar() { porLaApp = true; modal.close(); } };
}
