'use strict';

// El proveedor de Ollama Cloud (ollama.com), en streaming. Los modelos
// abiertos grandes (GLM, Kimi, DeepSeek, MiniMax, gpt-oss…) corriendo en los
// servidores de Ollama, con una llave de la cuenta. Fran lo pidió el 5/12/2026.
// No es el Ollama local: nada corre en la PC.
//
// Su API habla el formato de OpenAI en /v1 (docs.ollama.com/api/openai-compatibility),
// así que el stream y el loop de tools son los del motor común
// (openai-compat.cjs). Lo propio de Ollama (docs.ollama.com y medido contra
// ollama.com el 5/12/2026):
//   - la llave va en `Authorization: Bearer`; una llave que no sirve da 401
//     ({ "error": "invalid credentials" } en /api, el formato de OpenAI en /v1);
//   - la lista de modelos es GET /api/tags (no pide la llave): trae el id y
//     `capabilities` (completion, tools, vision, thinking); lo que no tiene
//     `completion` no conversa (un clasificador, por ejemplo) y no va;
//   - el contexto y cómo se le baja el razonamiento a cada modelo salen de
//     POST /api/show: `model_info["<arquitectura>.context_length"]` y
//     `thinking.values` (unos aceptan `false`, otros solo niveles: GLM 5.4
//     no puede dejar de pensar);
//   - el razonamiento se controla con `reasoning_effort` ('none' lo apaga en
//     los que pueden); lo que piensa llega aparte del texto (el motor lo lee en
//     `reasoning` o `reasoning_content`);
//   - imágenes solo en base64 (data:), que es como las manda BlackCode;
//   - GET /api/balance pide la llave y no gasta nada: con eso se comprueba;
//   - el uso tiene topes por plan: lo que se pasa vuelve como 429.
//
// BLACKCODE_OLLAMA_URL cambia la dirección: lo usan el test y el humo, que le
// apuntan a un servidor local. NO es OLLAMA_BASE_URL: esa la ponen Open WebUI,
// LangChain y compañía apuntando a un Ollama local, y con ella puesta la llave
// se comprobaba contra localhost («no connection to Ollama Cloud», dic 2026).

const { crear, detalleDe, contexto } = require('./openai-compat.cjs');

const BASE = () => (process.env.BLACKCODE_OLLAMA_URL || 'https://ollama.com').replace(/\/+$/, '');

// Cómo se le baja el razonamiento a cada modelo, de la lista (`recordar`):
// id → los valores que acepta (`thinking.values` de /api/show).
const PIENSA = new Map();
/** Anota cómo piensa cada modelo de una lista (la guardada o la recién traída). */
function recordar(lista) {
  for (const m of Array.isArray(lista) ? lista : []) if (m?.id && Array.isArray(m.razona)) PIENSA.set(m.id, m.razona);
}
/**
 * El `reasoning_effort` de un turno de llamada (lo que piensa es silencio en la
 * llamada): 'none' si el modelo puede dejar de pensar, 'low' si solo tiene
 * niveles, y nada si no piensa o no se sabe (un valor que el modelo no conoce
 * podría rebotar el pedido).
 */
function esfuerzoDeLlamada(modelo) {
  const valores = PIENSA.get(modelo);
  if (!valores?.length) return null;
  if (valores.includes(false)) return 'none';
  if (valores.includes('low')) return 'low';
  return null;
}

/** Un error de Ollama Cloud en una frase para Fran. */
function explicar(status, detalle) {
  if (status === 401) return 'The Ollama key is invalid or was deleted. Check it in Settings.';
  if (status === 402) return 'The Ollama account has no credit left for that model. Check your plan on ollama.com.';
  if (status === 403) return `Ollama refused this request${detalle ? `: ${detalle}` : '. That model may need another plan.'}`;
  if (status === 404) return `Ollama does not have that model (anymore)${detalle ? `: ${detalle}` : '.'} Pick another one for the agent.`;
  if (status === 429) return 'Ollama’s usage limit for your plan was reached, or too many requests went in a row. Wait a while and try again; ollama.com/settings shows the usage.';
  if (status === 413) return 'This chat is too big to send to Ollama (usually because of its images). Start a new chat to keep going.';
  if (status === 502 || status === 503) return 'Ollama cannot reach that model right now. Try again in a while, or use another one.';
  if (status === 400) return `Ollama rejected the request: ${detalle || status}`;
  return `Ollama answered with an error (${status}). Try again in a while.`;
}

const { responder } = crear({
  nombre: 'Ollama',
  base: () => `${BASE()}/v1`,
  explicar,
  detalleDe,
  cuerpo: ({ enLlamada, modelo }) => {
    const esfuerzo = enLlamada ? esfuerzoDeLlamada(modelo) : null;
    return esfuerzo ? { reasoning_effort: esfuerzo } : {};
  },
  // lo que pensó vuelve como llegó, en la ronda con tools
  razonado: (r) => (r.reasoning ? { reasoning: r.reasoning } : {}),
});

/** El contexto de un modelo según /api/show, o 0 si no se pudo saber. */
async function detalleDelModelo(id, { signal }) {
  try {
    const res = await fetch(`${BASE()}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: id }), signal });
    if (!res.ok) return { contexto: 0, razona: [] };
    const d = await res.json();
    const ctx = Object.entries(d?.model_info ?? {}).find(([k]) => k.endsWith('.context_length'))?.[1];
    const valores = Array.isArray(d?.thinking?.values) ? d.thinking.values.filter((x) => typeof x === 'string' || typeof x === 'boolean') : [];
    return { contexto: Number(ctx) || 0, razona: valores };
  } catch {
    return { contexto: 0, razona: [] };
  }
}

/** Lo que se lee de un modelo debajo del select. */
function notaDe(m) {
  const partes = [];
  if (m.contexto) partes.push(`${contexto(m.contexto)} context`);
  if (m.piensa) partes.push('thinks');
  partes.push('Ollama Cloud');
  return partes.join(' · ');
}

/**
 * Los modelos de la nube de Ollama, del más nuevo al más viejo:
 * [{ id, nombre, nota, tools, vision, piensa, razona, contexto, creado }].
 */
async function modelos({ signal } = {}) {
  const res = await fetch(`${BASE()}/api/tags`, { signal });
  if (!res.ok) throw new Error(explicar(res.status, await detalleDe(res)));
  const data = (await res.json())?.models ?? [];
  const base = data
    .filter((m) => typeof m?.name === 'string' && m.name && (m.capabilities ?? []).includes('completion'))
    .map((m) => ({
      id: m.name,
      nombre: m.name,
      tools: m.capabilities.includes('tools'),
      vision: m.capabilities.includes('vision'),
      piensa: m.capabilities.includes('thinking'),
      creado: Date.parse(m.modified_at) || 0,
    }));
  // El detalle de cada uno, todos a la vez: son unas decenas.
  const detalles = await Promise.all(base.map((m) => detalleDelModelo(m.id, { signal })));
  const lista = base
    .map((m, i) => {
      const modelo = { ...m, ...detalles[i] };
      return { ...modelo, nota: notaDe(modelo) };
    })
    .sort((a, b) => b.creado - a.creado || a.nombre.localeCompare(b.nombre, 'en', { numeric: true }));
  // El que se ofrece primero: el más nuevo que acepta tools.
  const inicial = (lista.find((m) => m.tools) ?? lista[0])?.id ?? '';
  recordar(lista);
  return { lista, inicial };
}

/**
 * ¿Sirve esta llave? Con la forma de llave.cjs: { fase: 'aceptada' } |
 * { fase: 'rechazada', motivo: 'invalida' } | { fase: 'sin-comprobar', motivo }.
 */
async function comprobar(key, { signal = AbortSignal.timeout(8000) } = {}) {
  let res;
  try {
    res = await fetch(`${BASE()}/api/balance`, { headers: { authorization: `Bearer ${key}` }, signal });
  } catch {
    return { fase: 'sin-comprobar', motivo: 'conexion' };
  }
  if (res.ok) return { fase: 'aceptada' };
  if (res.status === 401 || res.status === 403) return { fase: 'rechazada', motivo: 'invalida' };
  return { fase: 'sin-comprobar', motivo: 'servicio' };
}

module.exports = { responder, modelos, comprobar, notaDe, recordar, esfuerzoDeLlamada, explicar };
