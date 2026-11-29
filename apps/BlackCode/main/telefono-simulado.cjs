'use strict';
// Un ElevenLabs de mentira: le pide respuestas al endpoint de main/telefono.cjs
// como lo haría el agente de ElevenLabs con un custom LLM. Lo usan
// tools/test-blackcode-telefono.mjs (con node pelado) y el humo (por
// `telefono:simular`, que corre esto desde el proceso principal).
//
// Lo que imita, de la doc de ElevenLabs (custom LLM): un POST en el formato de
// OpenAI Chat Completions con `stream: true`, el prompt del agente como primer
// mensaje y la charla entera atrás, `tools` con las tools de sistema prendidas
// (acá, `end_call`), la llave del custom LLM como Bearer y el cuerpo extra que
// mandó el cliente al arrancar la sesión (`elevenlabs_extra_body`). Lee la
// respuesta como SSE. Puede cortar a mitad de camino (como cuando le hablan
// encima) y mandar el mismo pedido dos veces (un reintento).

const PROMPT = 'You are Zac. (This prompt is ignored by BlackCode.)';
const END_CALL = { type: 'function', function: { name: 'end_call', description: 'End the call.', parameters: { type: 'object', properties: { reason: { type: 'string' }, message: { type: 'string' } }, required: ['reason'] } } };

/**
 * Un pedido. → { status, texto, toolCalls: [{ name, args }], fin, done, cortado, error }
 * @param {object} o
 * @param {string} o.base         http://127.0.0.1:<puerto>
 * @param {string} o.llave        la llave del custom LLM (Bearer)
 * @param {string} o.conversacion el id de la conversación (va en el cuerpo extra)
 * @param {string} o.clave        la clave de un solo uso de la sesión (ídem)
 * @param {string[]} o.charla     lo dicho, alternando usuario y agente, terminando en el usuario
 * @param {number} o.cortarMs     cortar la conexión a los tantos ms (null: leer hasta el final)
 */
async function pedir({ base, llave = '', conversacion = '', clave = '', charla = [], ruta = '/eleven/v1/chat/completions', conTools = true, stream = true, cortarMs = null, sinExtra = false, plazoMs = 30000, fetch: f = globalThis.fetch } = {}) {
  const messages = [{ role: 'system', content: PROMPT }, ...charla.map((texto, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: String(texto) }))];
  const cuerpo = {
    model: 'custom', messages, stream, temperature: 0, max_tokens: 5000, user_id: 'smoke-user',
    ...(conTools ? { tools: [END_CALL] } : {}),
    ...(sinExtra ? {} : { elevenlabs_extra_body: { conversation_id: conversacion, session_key: clave } }),
  };
  const ctrl = new AbortController();
  const plazo = setTimeout(() => ctrl.abort(), plazoMs);
  const corte = cortarMs !== null ? setTimeout(() => ctrl.abort(), cortarMs) : null;
  const r = { status: 0, texto: '', toolCalls: [], fin: null, done: false, cortado: false, error: '' };
  try {
    const resp = await f(base + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...(llave ? { authorization: `Bearer ${llave}` } : {}) }, body: JSON.stringify(cuerpo), signal: ctrl.signal });
    r.status = resp.status;
    if (!String(resp.headers.get('content-type') ?? '').startsWith('text/event-stream')) {
      r.error = (await resp.json().catch(() => null))?.error?.message ?? '';
      return r;
    }
    const lector = resp.body.getReader();
    const dec = new TextDecoder();
    let resto = '';
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      resto += dec.decode(value, { stream: true });
      let i;
      while ((i = resto.indexOf('\n\n')) >= 0) {
        const bloque = resto.slice(0, i);
        resto = resto.slice(i + 2);
        const dato = bloque.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
        if (!dato) continue;
        if (dato === '[DONE]') { r.done = true; continue; }
        const c = JSON.parse(dato);
        const ch = c.choices?.[0] ?? {};
        if (typeof ch.delta?.content === 'string') r.texto += ch.delta.content;
        for (const tc of ch.delta?.tool_calls ?? []) r.toolCalls.push({ name: tc.function?.name ?? '', args: JSON.parse(tc.function?.arguments || '{}') });
        if (ch.finish_reason) r.fin = ch.finish_reason;
      }
    }
  } catch (err) {
    if (ctrl.signal.aborted) r.cortado = true;
    else r.error = String(err?.message ?? err);
  } finally {
    clearTimeout(plazo);
    clearTimeout(corte);
  }
  return r;
}

module.exports = { pedir, PROMPT };
