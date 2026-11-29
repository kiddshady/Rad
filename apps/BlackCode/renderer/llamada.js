// La llamada de voz con ElevenLabs Agents, del lado de la interfaz: el botón de
// la cabecera del chat y el micrófono mientras dura la llamada.
//
// La conexión con ElevenLabs vive en el proceso principal (main/llamada.cjs, por
// WebSocket: lo eligió Fran el 29/11/2026). Acá se abre el micrófono con el
// cancelador de eco de Chromium (la voz del agente la reproduce esta misma
// página, habla.js, así que el cancelador la saca de lo que se oye) y se manda
// de a 100 ms, con el mismo worklet que la conversación por la webcam. Lo que
// dice el agente vuelve como `voz:audio`, que reproduce habla.js; una
// interrupción llega como `voz:callar`.
//
// En el humo no se abre el micrófono de verdad: el audio lo pone el guion.

import * as datos from './datos.js';
import { h, icono } from './piezas.js';
import { toast } from '/@core/toast.js';
import { setBusy } from '/@core/busy.js';

let estado = { fase: 'off', error: '', conversacion: '' };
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
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (err) {
    // (el elegido en Voice no está: se prueba con el de Windows)
    if (id && (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')) {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (err2) { err = err2; }
    }
    if (!stream) {
      toast({ text: err?.name === 'NotAllowedError' ? 'Windows is not letting BlackCode use the microphone (Settings › Privacy › Microphone).' : `The microphone could not be opened: ${err?.message ?? err}`, kind: 'danger' });
      return false;
    }
  }
  if (mio !== pedidoMic) { for (const t of stream.getTracks()) t.stop(); return false; }
  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule(new URL('./micro-worklet.js', import.meta.url));
  if (mio !== pedidoMic) { ctx.close().catch(() => {}); for (const t of stream.getTracks()) t.stop(); return false; }
  const fuente = ctx.createMediaStreamSource(stream);
  const nodo = new AudioWorkletNode(ctx, 'blackcode-micro', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1 });
  nodo.port.onmessage = (ev) => { window.rad.invoke('llamada:audio', new Uint8Array(ev.data)).catch(() => {}); };
  fuente.connect(nodo);
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  mic = { stream, ctx, nodo };
  return true;
}

const nombreAgente = () => datos.agenteDeVoz()?.nombre || 'the agent';
function pintar() {
  for (const b of botones) {
    const en = estado.fase === 'on';
    const yendo = estado.fase === 'connecting';
    b.setAttribute('aria-pressed', en ? 'true' : 'false');
    b.setAttribute('aria-label', en ? 'End call' : yendo ? 'Calling…' : `Call ${nombreAgente()}`);
    b.dataset.radTip = en ? 'End call' : yendo ? 'Calling…' : `Call ${nombreAgente()}`;
    b.dataset.fase = estado.fase;
    setBusy(b, yendo);
  }
}
function poner(nuevo) {
  const antes = estado.fase;
  if (nuevo && typeof nuevo === 'object') estado = { fase: String(nuevo.fase ?? 'off'), error: String(nuevo.error ?? ''), conversacion: String(nuevo.conversacion ?? '') };
  if (estado.fase !== 'on' && estado.fase !== 'connecting') cerrarMic();
  if (antes === 'on' && estado.fase === 'off') toast({ text: estado.error || 'Call ended.', kind: estado.error ? 'warning' : 'info' });
  if (estado.fase === 'error' && antes !== 'error' && estado.error) toast({ text: estado.error, kind: 'danger' });
  pintar();
}

async function alternar() {
  if (estado.fase === 'on' || estado.fase === 'connecting') {
    cerrarMic();
    await window.rad.invoke('llamada:colgar').catch(() => {});
    return;
  }
  // (el micrófono se abre con el clic: si Windows no lo deja, no se llama)
  poner({ fase: 'connecting' });
  if (!(await abrirMic())) { poner({ fase: 'off' }); return; }
  const r = await window.rad.invoke('llamada:empezar').catch((err) => ({ ok: false, error: String(err?.message ?? err), fase: 'error' }));
  if (!r?.ok) { cerrarMic(); poner({ fase: r?.fase === 'error' ? 'error' : 'off', error: r?.error ?? '' }); if (r?.fase !== 'error' && r?.error) toast({ text: r.error, kind: 'warning' }); return; }
  poner(r);
}

/** El botón de la cabecera del chat: llama al agente de la voz, o corta. */
export function botonLlamada() {
  const b = h('button', 'rad-iconbutton dm-conv-llamada', { type: 'button', 'data-accion': 'llamada', 'aria-pressed': 'false', 'data-rad-tip-side': 'bottom' }, icono('llamada'));
  b.addEventListener('click', () => { alternar(); });
  botones.add(b);
  pintar();
  return b;
}

/** El estado de la llamada (para el humo). */
export const estadoLlamada = () => ({ ...estado, mic: Boolean(mic) });

export function montarLlamada() {
  window.rad.on('llamada:evento', (e) => poner(e));
  datos.on('voz', pintar);
  datos.on('agentes', pintar);
  window.rad.invoke('llamada:estado').then(poner).catch(() => {});
}
