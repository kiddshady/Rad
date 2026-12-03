'use strict';

// El proveedor de Venice (api.venice.ai), en streaming.
//
// Su API es compatible con la de OpenAI: POST /chat/completions con
// `stream: true` devuelve eventos SSE (`data: {…}` y al final `data: [DONE]`)
// y cada pedazo trae `choices[0].delta`. Se habla con fetch, sin SDK.
//
// Lo propio de Venice (docs.venice.ai, noviembre de 2026):
//   - `venice_parameters.include_venice_system_prompt` viene en true: Venice
//     antepone SU system prompt al del agente. Se manda en false, o las
//     instrucciones del agente dejan de ser las únicas;
//   - los modelos que razonan mandan lo que piensan en `delta.reasoning_content`,
//     aparte del texto. Acá no se muestra: solo se avisa que está pensando.
//     `strip_thinking_response` saca además las etiquetas <think> de los que
//     las escriben adentro del texto;
//   - los modelos cambian seguido: la lista se pide a GET /models (no hace
//     falta la llave) en vez de escribirla acá.
//
// VENICE_BASE_URL cambia la dirección: lo usa el test, que le apunta a un
// servidor local.

const { crear, detalleDe, contexto } = require('./openai-compat.cjs');

const BASE = (process.env.VENICE_BASE_URL || 'https://api.venice.ai/api/v1').replace(/\/+$/, '');

/** Un error de Venice en una frase para Fran. */
function explicar(status, detalle) {
  if (status === 401) return 'The Venice key is invalid, or that model requires a Pro account. Check it in Settings.';
  if (status === 402) return 'The Venice account has no balance left.';
  if (status === 403) return 'This Venice key cannot be used from this network.';
  if (status === 429) return 'Too many requests in a row to Venice. Wait a moment and try again.';
  if (status === 413) return 'This chat is too big to send to Venice (usually because of its images). Start a new chat to keep going.';
  if (status === 503) return 'That Venice model is overloaded. Try again in a while, or use another one.';
  if (status === 400 || status === 404 || status === 415) return `Venice rejected the request: ${detalle || status}`;
  return `Venice answered with an error (${status}). Try again in a while.`;
}

/** Los modelos de texto que Venice ofrece ahora, ordenados por nombre. */
async function modelos({ key, signal } = {}) {
  const res = await fetch(`${BASE}/models?type=text`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal });
  if (!res.ok) throw new Error(explicar(res.status, await detalleDe(res)));
  const data = (await res.json())?.data ?? [];
  const lista = data
    .filter((m) => m?.id && m.type === 'text' && !m.model_spec?.offline)
    .map((m) => {
      const spec = m.model_spec ?? {};
      const partes = [spec.privacy === 'private' ? 'private, no retention' : 'anonymized'];
      if (spec.availableContextTokens) partes.push(`${contexto(spec.availableContextTokens)} context`);
      return { id: m.id, nombre: spec.name || m.id, nota: partes.join(' · '), tools: spec.capabilities?.supportsFunctionCalling === true, vision: spec.capabilities?.supportsVision === true, rasgos: spec.traits ?? [] };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'en', { numeric: true }));
  // El que se ofrece primero: el que Venice marca como predeterminado, o el
  // más capaz, o el primero de la lista.
  const marcado = (rasgo) => lista.find((m) => m.rasgos.includes(rasgo));
  const inicial = (marcado('default') ?? marcado('most_intelligent') ?? lista[0])?.id ?? '';
  return { lista: lista.map(({ rasgos, ...m }) => m), inicial };
}

// El stream, el loop de tools y los errores a mitad de camino son los del
// motor común (openai-compat.cjs). Lo de Venice es lo que se suma al cuerpo:
// apagar su system prompt, sacar las etiquetas <think> y, en una llamada, no
// razonar (`reasoning.enabled: false`, lo que recomienda su doc; un modelo que
// no puede dejar de razonar lo ignora). Lo que pensó vuelve como llegó
// (`reasoning_content`, `reasoning_details`).
const { responder } = crear({
  nombre: 'Venice',
  base: () => BASE,
  explicar,
  detalleDe,
  cuerpo: ({ enLlamada }) => ({
    venice_parameters: { include_venice_system_prompt: false, strip_thinking_response: true },
    ...(enLlamada ? { reasoning: { enabled: false } } : {}),
  }),
  razonado: (r) => ({
    ...(r.reasoning ? { reasoning_content: r.reasoning } : {}),
    ...(r.reasoningDetails.length ? { reasoning_details: r.reasoningDetails } : {}),
  }),
});

module.exports = { responder, modelos };
