// Los agentes de dos PCs que se hablan, del lado de la interfaz.
//
// El transporte y los permisos son del proceso principal (main/enlace.cjs).
// Acá pasan dos cosas:
//   - Esta PC RECIBE un encargo (`enlace:encargo`): se le manda al agente
//     elegido en Settings, en su chat de Channels › Agents, como si llegara de
//     Telegram. Si una tool pide permiso, la tarjeta viaja a la PC que lo pidió
//     y la contesta una persona, allá o acá. Al terminar, vuelve lo último que
//     escribió el agente con los pasos que dio.
//   - Esta PC PIDE (la tool ask_agent): la charla se copia a un chat espejo,
//     también en Channels › Agents (`enlace:espejo`).
// Nada de esto cambia lo que hay en pantalla.

import * as datos from './datos.js';
import { vistaAlCelu } from './movil.js';

const ARG_MAX = 4000;    // lo que viaja de cada argumento de una tarjeta
let actual = null;       // { turno, chat, tarjeta, frenado }: el encargo que está corriendo acá

const decir = (canal, datos_ = {}) => window.rad.invoke(canal, datos_).catch(() => {});
const recortar = (args) => Object.fromEntries(Object.entries(args ?? {}).map(([k, v]) => {
  const t = typeof v === 'string' ? v : JSON.stringify(v) ?? '';
  return [k, t.length > ARG_MAX ? `${t.slice(0, ARG_MAX)}…` : t];
}));

async function atender(e) {
  const turno = String(e?.turno ?? '');
  const falla = (nota) => decir('enlace:fin', { turno, estado: 'error', nota });
  const a = datos.agente(e?.agente);
  if (!a) { falla('That agent does not exist any more.'); return; }
  if (actual) { falla(`${a.nombre} is busy with another request.`); return; }
  const c = datos.chatDeEncargo(a.id, { hilo: e.hilo, de: e.de, equipo: e.equipo });
  // (el usuario le está escribiendo ahí en este momento)
  if (datos.respondiendo(c.id)) { falla(`${a.nombre} is answering the user in that chat right now.`); return; }
  const mio = { turno, chat: c.id, tarjeta: null, frenado: false };
  actual = mio;
  decir('enlace:empezo', { turno });
  // (en manual: lo que puede hacer sin preguntar lo decide el proceso principal, con lo elegido en Settings)
  const salio = await datos.enviar(c.id, String(e.texto ?? ''), null, { modo: 'manual', enlace: { turno, de: e.de, equipo: e.equipo } }).catch(() => false);
  if (!salio) {
    if (actual === mio) actual = null;
    falla('The message could not be delivered.');
  } else if (mio.frenado) datos.frenar(c.id); // frenaron mientras salía
}

/** Lo que hizo y escribió el agente en el último turno de un chat. */
async function delTurno(chatId) {
  const lista = (await datos.hilo(chatId)).get().mensajes;
  let i = lista.length - 1;
  while (i >= 0 && lista[i].rol !== 'user') i--;
  const turno = lista.slice(i + 1);
  return {
    // (los de un subagente cuelgan de su fila: no son pasos de este agente)
    pasos: turno.filter((m) => m.rol === 'tool' && !m.sub).map(({ tool, texto, estado, ms, salida, cortada }) => ({ tool, texto, estado, ms, salida, cortada })),
    escrito: turno.filter((m) => m.rol === 'assistant' && m.texto?.trim()).map((m) => m.texto.trim()).join('\n\n'),
  };
}

export function montarEnlace() {
  window.rad.on('enlace:encargo', (e) => { atender(e); });
  window.rad.on('enlace:frenar', (d) => {
    if (!actual || d?.turno !== actual.turno) return;
    actual.frenado = true;
    datos.frenar(actual.chat);
  });
  // La respuesta a una tarjeta, dada en la otra PC.
  window.rad.on('enlace:decision', (d) => {
    if (!actual || d?.turno !== actual.turno || datos.confirmacion(actual.chat)?.callId !== d.callId) return;
    actual.tarjeta = null;
    datos.confirmar(actual.chat, d.permitir === true);
  });
  datos.on('confirmar', ({ chat }) => {
    if (!actual || chat !== actual.chat) return;
    const { turno, tarjeta } = actual;
    const pide = datos.confirmacion(chat);
    // se contestó acá: la de la otra PC se cierra
    if (tarjeta && tarjeta !== pide?.callId) { actual.tarjeta = null; decir('enlace:permiso-fin', { turno, callId: tarjeta }); }
    if (!pide || pide.callId === tarjeta) return;
    actual.tarjeta = pide.callId;
    decir('enlace:permiso', { turno, tarjeta: { callId: pide.callId, name: pide.name, label: pide.label ?? '', args: recortar(pide.args), vista: vistaAlCelu(pide.vista), ...(pide.sensible ? { sensible: pide.sensible } : {}) } });
  });
  datos.on('turno', async (t) => {
    if (!actual || t.chat !== actual.chat || t.enlace !== actual.turno) return;
    const { turno } = actual;
    const lo = await delTurno(t.chat).catch(() => ({ pasos: [], escrito: '' }));
    actual = null;
    // (lo último que escribió es la respuesta; si terminó sin escribir, va lo que había dicho antes)
    decir('enlace:fin', { turno, texto: t.texto.trim() || lo.escrito, estado: t.estado, nota: t.nota, pasos: lo.pasos });
  });
  // Borraron el chat (o al agente) mientras trabajaba: ese turno ya no avisa que terminó.
  datos.on('chats', () => {
    if (!actual || datos.chat(actual.chat)) return;
    const { turno } = actual;
    actual = null;
    decir('enlace:fin', { turno, estado: 'error', nota: 'The chat was deleted on that computer while the agent was working.' });
  });
  // Lo que se encargó desde acá.
  window.rad.on('enlace:espejo', (x) => {
    if (x?.tipo === 'pide' && x.remoto) datos.espejoPide(x).catch(() => {});
    else if (x?.tipo === 'fin') datos.espejoFin(x).catch(() => {});
  });
  // (lo que hubiera quedado a medias de antes de recargar ya no termina)
  decir('enlace:lista');
}
