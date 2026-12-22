// La llamada de voz con ElevenLabs Agents, del lado de la interfaz: el botón de
// la cabecera del chat, el atajo, la pastilla de la titlebar y el micrófono
// mientras dura la llamada.
//
// La conexión con ElevenLabs vive en el proceso principal (main/llamada.cjs, por
// WebSocket: lo eligió Fran el 29/11/2026). Acá se abre el micrófono con el
// cancelador de eco de Chromium (la voz del agente la reproduce esta misma
// página, habla.js, así que el cancelador la saca de lo que se oye) y se manda
// de a 100 ms, con el mismo worklet que la conversación por la webcam. Lo que
// dice el agente vuelve como `voz:audio`, que reproduce habla.js; una
// interrupción llega como `voz:callar`.
//
// Lo que decidió Fran al probarla (29/11/2026):
//   - Se llama al agente ACTIVO, con su propio agente de ElevenLabs (su
//     «celular», en su formulario). El que no tiene uno no se puede llamar: el
//     botón se ve apagado y avisa en vez de llamar.
//   - Ctrl+Alt+C llama y corta desde cualquier lado.
//   - Llamada y voz nunca a la vez: mientras dura, la voz está en pausa (eso lo
//     hace el proceso principal, voz.enLlamada).
//   - No la indica la isla de la voz: tiene su pastilla propia en el medio de la
//     titlebar (la eligió en Documents\BlackCode-mockups\llamada-ui.html), con
//     barritas cuando habla el agente, su nombre, el tiempo y el botón rojo
//     para cortar.
//
// En el humo no se abre el micrófono de verdad: el audio lo pone el guion.

import * as datos from './datos.js';
import * as habla from './habla.js';
import { h, icono } from './piezas.js';
import { toast } from '/@core/toast.js';
import { setBusy } from '/@core/busy.js';
import { layer } from '/@core/overlays.js';
import { ms, raf2 } from '/@core/motion.js';

let estado = { fase: 'off', error: '', conversacion: '' };
let conQuien = null; // { id, nombre } del agente de la llamada en curso
let mic = null;      // { stream, ctx, nodo }
let pedidoMic = 0;
const botones = new Set();
// (en el taller del humo la voz dice `capturar: false`: el micrófono de verdad no se abre)
const enHumo = () => datos.voz().capturar === false;

function cerrarMic() {
  pedidoMic++;
  const m = mic;
  mic = null;
  if (!m) return;
  try { m.nodo.port.onmessage = null; m.nodo.disconnect(); } catch { /* ya */ }
  for (const t of m.stream.getTracks()) { try { t.stop(); } catch { /* idem */ } }
  m.ctx.close().catch(() => {});
}
async function abrirMic() {
  cerrarMic();
  if (enHumo()) return true;
  const mio = pedidoMic;
  const id = datos.voz().micro?.id ?? '';
  let stream;
  let falla = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (err) {
    falla = err;
    // (el elegido en Voice no está: se prueba con el de Windows)
    if (id && (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')) {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (err2) { falla = err2; }
    }
  }
  if (!stream) {
    toast({ text: falla?.name === 'NotAllowedError' ? 'Windows is not letting BlackCode use the microphone (Settings › Privacy › Microphone).' : `The microphone could not be opened: ${falla?.message ?? falla}`, kind: 'danger' });
    return false;
  }
  if (mio !== pedidoMic) { for (const t of stream.getTracks()) t.stop(); return false; }
  let ctx = null;
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule(new URL('./micro-worklet.js', import.meta.url));
  } catch (err) {
    // (sin esto el micrófono quedaba tomado y la llamada, muda)
    ctx?.close().catch(() => {});
    for (const t of stream.getTracks()) t.stop();
    toast({ text: `The microphone could not be opened: ${err?.message ?? err}`, kind: 'danger' });
    return false;
  }
  if (mio !== pedidoMic) { ctx.close().catch(() => {}); for (const t of stream.getTracks()) t.stop(); return false; }
  const fuente = ctx.createMediaStreamSource(stream);
  const nodo = new AudioWorkletNode(ctx, 'blackcode-micro', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1 });
  nodo.port.onmessage = (ev) => { window.rad.invoke('llamada:audio', new Uint8Array(ev.data)).catch(() => {}); };
  fuente.connect(nodo);
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  mic = { stream, ctx, nodo };
  return true;
}

// ---------- La pastilla de la titlebar ----------
// En el medio de la titlebar, como la isla de la voz (ese lugar siempre está
// vacío), pero propia: el teléfono no es la voz. Vive en la capa de overlays,
// debajo de todo lo de ahí; entra al abrirse la llamada y sale del documento
// cuando terminó de irse. Solo el botón de cortar se toca: el resto deja pasar
// el arrastre de la titlebar.
let pastilla = null; // { el, nombre, reloj, cortar }
let quitarPastilla = 0;
let tic = 0;
let desde = 0;
const reloj = () => {
  const s = Math.max(0, Math.floor((Date.now() - desde) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
function crearPastilla() {
  const nombre = h('span', 'dm-llamada-nombre');
  const tiempo = h('span', 'dm-llamada-reloj');
  const cortar = h('button', 'dm-llamada-cortar', { type: 'button', 'aria-label': 'End call', 'data-rad-tip': 'End call', 'data-rad-tip-key': 'Ctrl+Alt+C', 'data-accion': 'llamada-cortar' }, icono('colgar'));
  cortar.addEventListener('click', () => { alternar(); });
  const el = h('div', 'dm-llamada', { role: 'status', 'aria-live': 'polite', 'data-llamada': '' },
    h('span', 'dm-llamada-ondas', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
    nombre, tiempo, cortar);
  return { el, nombre, tiempo, cortar };
}
function mostrarPastilla() {
  clearTimeout(quitarPastilla);
  const nueva = !pastilla;
  if (nueva) { pastilla = crearPastilla(); layer().append(pastilla.el); }
  pastilla.nombre.textContent = conQuien?.nombre ?? '';
  pastilla.tiempo.textContent = reloj();
  pastilla.el.toggleAttribute('data-hablando', habla.hablando());
  if (nueva) raf2().then(() => { if (pastilla) pastilla.el.setAttribute('data-visible', ''); });
  else pastilla.el.setAttribute('data-visible', '');
  // (el reloj es un reloj: avanza solo, sin relevo, con cifras de ancho fijo)
  clearInterval(tic);
  tic = setInterval(() => { if (pastilla) pastilla.tiempo.textContent = reloj(); }, 250);
}
function esconderPastilla() {
  clearInterval(tic);
  if (!pastilla) return;
  const el = pastilla.el;
  if (el.dataset.visible === undefined && !el.isConnected) { pastilla = null; return; }
  el.removeAttribute('data-visible');
  clearTimeout(quitarPastilla);
  quitarPastilla = setTimeout(() => {
    if (pastilla?.el !== el || el.dataset.visible !== undefined) return;
    el.remove();
    pastilla = null;
  }, ms('dur-base') + 80);
}

// ---------- El botón y el estado ----------
const elActivo = () => datos.agenteActual();
const sinCelular = (a) => `${a?.nombre || 'This agent'} can’t take calls right now`;
function pintar() {
  const a = elActivo();
  const tiene = Boolean(datos.agenteElDe(a));
  const en = estado.fase === 'on';
  const yendo = estado.fase === 'connecting';
  for (const b of botones) {
    b.setAttribute('aria-pressed', en ? 'true' : 'false');
    const dice = en ? 'End call' : yendo ? 'Calling…' : tiene ? `Call ${a.nombre}` : `${sinCelular(a)}: no ElevenLabs agent`;
    b.setAttribute('aria-label', dice);
    b.dataset.radTip = dice;
    b.dataset.radTipKey = tiene || en || yendo ? 'Ctrl+Alt+C' : '';
    if (!b.dataset.radTipKey) delete b.dataset.radTipKey;
    // (sin celular se ve apagado, pero se puede tocar: avisa en vez de llamar)
    b.toggleAttribute('data-sin-celular', !tiene && !en && !yendo);
    b.dataset.fase = estado.fase;
    setBusy(b, yendo);
  }
  if (en || yendo) mostrarPastilla(); else esconderPastilla();
}
function poner(nuevo) {
  const antes = estado.fase;
  if (nuevo && typeof nuevo === 'object' && 'fase' in nuevo) estado = { fase: String(nuevo.fase ?? 'off'), error: String(nuevo.error ?? ''), conversacion: String(nuevo.conversacion ?? '') };
  if (estado.fase !== 'on' && estado.fase !== 'connecting') { cerrarMic(); if (antes !== 'off' || estado.fase === 'error') conQuien = null; }
  if (antes !== 'on' && estado.fase === 'on') desde = Date.now();
  if (antes === 'on' && estado.fase === 'off') toast({ text: estado.error || 'Call ended.', kind: estado.error ? 'warning' : 'info' });
  if (estado.fase === 'error' && antes !== 'error' && estado.error) toast({ text: estado.error, kind: 'danger' });
  pintar();
}

/** Llama al agente activo, o corta la llamada en curso (el botón, la pastilla y Ctrl+Alt+C). */
async function alternar() {
  if (estado.fase === 'on' || estado.fase === 'connecting') {
    cerrarMic();
    await window.rad.invoke('llamada:colgar').catch(() => {});
    return;
  }
  const a = elActivo();
  const agenteEl = datos.agenteElDe(a);
  if (!agenteEl) { toast({ text: `${sinCelular(a)}. Give ${a?.nombre || 'it'} an ElevenLabs agent in its form (Agents).`, kind: 'warning' }); return; }
  conQuien = { id: a.id, nombre: a.nombre };
  desde = Date.now();
  // (el micrófono se abre con el clic: si Windows no lo deja, no se llama)
  poner({ fase: 'connecting' });
  if (!(await abrirMic())) { poner({ fase: 'off' }); return; }
  const r = await window.rad.invoke('llamada:empezar', { agente: a.id, agenteEl }).catch((err) => ({ ok: false, error: String(err?.message ?? err), fase: 'error' }));
  if (!r?.ok) { cerrarMic(); poner({ fase: r?.fase === 'error' ? 'error' : 'off', error: r?.error ?? '' }); if (r?.fase !== 'error' && r?.error) toast({ text: r.error, kind: 'warning' }); return; }
  poner(r);
}

/** El botón de la cabecera del chat: llama al agente activo, o corta. */
export function botonLlamada() {
  const b = h('button', 'rad-iconbutton dm-conv-llamada', { type: 'button', 'data-accion': 'llamada', 'aria-pressed': 'false', 'data-rad-tip-side': 'bottom' }, icono('llamada'));
  b.addEventListener('click', () => { alternar(); });
  botones.add(b);
  pintar();
  return b;
}

/** El estado de la llamada (para el humo). */
export const estadoLlamada = () => ({ ...estado, mic: Boolean(mic), con: conQuien?.nombre ?? '', pastilla: pastilla ? { enDocumento: pastilla.el.isConnected, visible: pastilla.el.dataset.visible !== undefined, nombre: pastilla.nombre.textContent, reloj: pastilla.tiempo.textContent, hablando: pastilla.el.hasAttribute('data-hablando') } : null });

export function montarLlamada() {
  window.rad.on('llamada:evento', (e) => poner(e));
  window.rad.on('llamada:atajo', () => { alternar(); });
  datos.on('agentes', pintar);
  datos.on('seleccion', pintar);
  // las barritas: cuando habla el agente (lo que suena es suyo)
  habla.alCambiar((si) => { if (pastilla) pastilla.el.toggleAttribute('data-hablando', si); });
  // El agente de ElevenLabs que se guardaba en Settings hasta la 1.29.1 pasa al
  // agente de la voz (era el que se llamaba), si ninguno tiene uno todavía.
  window.rad.invoke('telefono:estado').then((v) => {
    if (datos.esAgenteEl(v?.agenteEl) && !datos.listaAgentes().some((a) => datos.agenteElDe(a))) {
      const a = datos.agenteDeVoz();
      if (a) datos.ponerAgenteEl(a.id, v.agenteEl);
    }
  }).catch(() => {});
  window.rad.invoke('llamada:estado').then(poner).catch(() => {});
}
