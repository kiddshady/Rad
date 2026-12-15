'use strict';

// ask_agent: encargarle algo a un agente del usuario que vive en OTRA PC y
// esperar su respuesta. El transporte y las reglas están en main/enlace.cjs.
//
// Lo que vuelve es lo último que escribió el otro agente, con la cuenta de las
// tools que corrió (la evidencia, como en delegate). La charla queda además en
// un chat espejo de este lado, en Channels › Agents: lo escribe la interfaz con
// lo que se le avisa acá (`espejo`).

const { resumenPasos } = require('./delegar.cjs');
const { resumir } = require('./base.cjs');

const ENCARGOS_MAX = 6;        // por turno: dos modelos conversando no tienen fin
const RESPUESTA_CHARS = 24000; // lo que entra al contexto del que pidió
const TEXTO_MAX = 20000;

// Lo que la app pone: remoto() → { agente, equipo } | null, pedir(…) (enlace.cjs),
// nombre(idAgente) → cómo se llama el que pide, y espejo(aviso).
const deps = { remoto: () => null, pedir: null, nombre: () => '', espejo: () => {} };
function configurar(d = {}) {
  for (const k of Object.keys(deps)) if (d[k] !== undefined) deps[k] = d[k];
}
/** ¿Hay a quién encargarle algo? Si no, la tool no se ofrece. */
const lista = () => Boolean(deps.pedir && deps.remoto());

async function runAskAgent(run, { message } = {}) {
  const texto = String(message ?? '').trim();
  const r = deps.remoto();
  run.notify('tool:activity', { reqId: run.reqId, kind: 'ask_agent', label: `${r ? `${r.agente} · ` : ''}${resumir(texto)}` });
  if (run.enlace || run.subagent || run.tarea || run.telefono) return 'error: ask_agent is not available in this run';
  if (!r || !deps.pedir) return 'error: no other computer is connected (Settings › Integrations › Other agents)';
  if (!texto) return 'error: write what you need in `message`';
  if (texto.length > TEXTO_MAX) return `error: the message is too long (${texto.length} characters, the limit is ${TEXTO_MAX})`;
  if ((run._encargos ?? 0) >= ENCARGOS_MAX) return `error: you already sent ${ENCARGOS_MAX} messages to ${r.agente} in this turn. Tell the user where things stand`;
  run._encargos = (run._encargos ?? 0) + 1;

  const id = `${run._callId || run.reqId}.a`;
  const de = deps.nombre(run.agente) || 'Agent';
  const t0 = Date.now();
  let n = 0;
  deps.espejo({ tipo: 'pide', id, chat: run.convoId, agente: run.agente, de, texto, remoto: r });
  let x;
  try {
    x = await deps.pedir({
      texto, de, hilo: String(run.convoId || run.reqId).replace(/[^\w-]/g, '_').slice(0, 80), signal: run.ac?.signal,
      // la tarjeta del otro agente: la contesta una persona, también con este chat en automático
      alConfirmar: (tarjeta, signal) => run.confirm(tarjeta.name, tarjeta.args ?? {}, `${id}${++n}`, { remoto: { tarjeta, signal, agente: r.agente, equipo: r.equipo } }),
    });
  } catch (err) { x = { ok: false, error: String(err?.message ?? err) }; }
  deps.espejo(x.ok
    ? { tipo: 'fin', id, texto: x.texto, estado: x.estado, nota: x.nota, pasos: x.pasos }
    : { tipo: 'fin', id, texto: '', estado: x.frenado ? 'frenado' : 'error', nota: x.frenado ? '' : x.error, pasos: [] });
  if (!x.ok) return `error: ${x.frenado ? `stopped while ${r.agente} was working; part of the work may be done` : x.error}`;

  const secs = Math.round((Date.now() - t0) / 1000);
  const escrito = x.texto.trim();
  const cuerpo = escrito.slice(0, RESPUESTA_CHARS) || `(${r.agente} ended without writing an answer)`;
  if (x.estado === 'error') return `error: ${r.agente} failed: ${x.nota || 'there was no answer'}${escrito ? `\n\nWhat it wrote before failing:\n${cuerpo}` : ''}`;
  const notas = [
    escrito.length > RESPUESTA_CHARS && `[answer cut at ${RESPUESTA_CHARS} characters]`,
    x.estado === 'frenado' && `[${r.agente} was stopped on the other computer: the work may be unfinished]`,
    x.estado === 'largo' && '[the answer hit the length limit and is cut short]',
    x.estado === 'rechazo' && '[the model declined this request]',
  ].filter(Boolean);
  const pasos = resumenPasos(x.pasos.map((p) => ({ name: p.tool, status: p.estado })));
  return [`${r.agente} on ${r.equipo} (${pasos}, ${secs} s):`, '', cuerpo, ...(notas.length ? ['', ...notas] : [])].join('\n');
}

module.exports = { runners: { ask_agent: (run, a) => runAskAgent(run, a) }, configurar, lista, quien: () => deps.remoto(), runAskAgent, ENCARGOS_MAX };
