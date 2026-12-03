'use strict';

// El proveedor de OpenRouter (openrouter.ai), en streaming. Una llave para
// cientos de modelos de otros fabricantes (Z.ai, DeepSeek, Qwen, Google…).
// Fran lo pidió el 3/12/2026, para probar GLM 5.4 con el saldo que tenía ahí.
//
// Su API es la de OpenAI, así que el stream y el loop de tools son los del
// motor común (openai-compat.cjs). Lo propio de OpenRouter (openrouter.ai/docs,
// diciembre de 2026):
//   - lo que piensa un modelo llega en `delta.reasoning` (y el detalle en
//     `delta.reasoning_details`), y en una ronda con tools se le devuelve igual;
//   - mientras espera al modelo manda comentarios SSE («: OPENROUTER
//     PROCESSING»): el motor saltea todo renglón que no empieza con `data:`;
//   - en una llamada de voz se le pide que piense poco (`reasoning.effort:
//     'low'`), no que no piense: en algunos modelos (GLM 5.4) razonar es
//     obligatorio y un `enabled: false` rebota;
//   - la lista de modelos (GET /models) no pide la llave, trae el precio por
//     token, el contexto, si acepta tools (`supported_parameters`) y si ve
//     imágenes (`architecture.input_modalities`);
//   - GET /key dice si una llave sirve, y GET /credits cuánto saldo queda.
//
// OPENROUTER_BASE_URL cambia la dirección: lo usan el test y el humo, que le
// apuntan a un servidor local.

const { crear, detalleDe, contexto } = require('./openai-compat.cjs');

const BASE = () => (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
// Con qué nombre aparece BlackCode en la actividad de la cuenta de OpenRouter.
// La app se reconoce por la dirección (`http-referer`): con el nombre solo,
// en «Top Apps» salía «Unknown» (Fran lo vio el 3/12/2026). Es la del repo,
// que es público.
const CABECERAS = { 'http-referer': 'https://github.com/kiddshady/Rad', 'x-title': 'BlackCode' };

/** Un error de OpenRouter en una frase para Fran. */
function explicar(status, detalle) {
  if (status === 401) return 'The OpenRouter key is invalid or was disabled. Check it in Settings.';
  if (status === 402) return 'The OpenRouter account has no credit left. Add credit on openrouter.ai to keep going.';
  if (status === 403) return `OpenRouter’s moderation blocked this request${detalle ? `: ${detalle}` : '.'}`;
  if (status === 408) return 'OpenRouter took too long to answer. Try again.';
  if (status === 429) return 'Too many requests in a row to OpenRouter (or that model is rate limited right now). Wait a moment and try again.';
  if (status === 413) return 'This chat is too big to send to OpenRouter (usually because of its images). Start a new chat to keep going.';
  if (status === 502 || status === 503) return 'No provider can run that OpenRouter model right now. Try again in a while, or use another one.';
  if (status === 400 || status === 404) return `OpenRouter rejected the request: ${detalle || status}`;
  return `OpenRouter answered with an error (${status}). Try again in a while.`;
}

const { responder } = crear({
  nombre: 'OpenRouter',
  base: BASE,
  explicar,
  detalleDe,
  cabeceras: CABECERAS,
  cuerpo: ({ enLlamada }) => (enLlamada ? { reasoning: { effort: 'low' } } : {}),
  razonado: (r) => ({
    ...(r.reasoning ? { reasoning: r.reasoning } : {}),
    ...(r.reasoningDetails.length ? { reasoning_details: r.reasoningDetails } : {}),
  }),
});

// Las variantes de un modelo (`:batch`, `:tee`, `:nitro`…) son el mismo modelo
// servido de otra forma: no van como renglones aparte. La gratis sí, porque
// es otra cuenta (con su marca «free»).
const VARIANTE_QUE_VA = new Set(['free']);
/** Por millón de tokens, en dólares, o null si no se sabe (los enrutadores ponen -1). */
const porMillon = (x) => {
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 1e4) / 1e4 : null;
};
// ($1.40, $0.60, $15, $0.075: centavos enteros, y un tercer decimal solo si hace falta)
const dolares = (n) => (n === 0 ? '$0' : n < 0.1 ? `$${n.toFixed(3).replace(/(\.\d\d)0$/, '$1')}` : `$${n.toFixed(2).replace(/\.00$/, '')}`);

/** Lo que se lee de un modelo debajo del select: contexto y precio. */
function notaDe(m) {
  const partes = [];
  if (m.contexto) partes.push(`${contexto(m.contexto)} context`);
  if (m.gratis) partes.push('free');
  else if (m.entrada === null || m.salida === null) partes.push('price varies');
  else partes.push(`${dolares(m.entrada)} in · ${dolares(m.salida)} out per M tokens`);
  return partes.join(' · ');
}

/**
 * Los modelos de texto que OpenRouter ofrece ahora, del más nuevo al más viejo:
 * [{ id, nombre, fab, nota, tools, vision, entrada, salida, contexto, creado, gratis }].
 * `nombre` sin el fabricante («GLM 5.4»), que va aparte en `fab` («Z.ai»).
 */
async function modelos({ signal } = {}) {
  const res = await fetch(`${BASE()}/models`, { headers: CABECERAS, signal });
  if (!res.ok) throw new Error(explicar(res.status, await detalleDe(res)));
  const data = (await res.json())?.data ?? [];
  const lista = data
    .filter((m) => typeof m?.id === 'string' && m.id && (m.architecture?.output_modalities ?? ['text']).includes('text'))
    .filter((m) => { const v = m.id.split(':')[1]; return !v || VARIANTE_QUE_VA.has(v); })
    .map((m) => {
      const completo = String(m.name || m.id);
      const i = completo.indexOf(': ');
      const gratis = m.id.endsWith(':free');
      const modelo = {
        id: m.id,
        nombre: i > 0 ? completo.slice(i + 2) : completo,
        fab: i > 0 ? completo.slice(0, i) : m.id.split('/')[0],
        tools: Array.isArray(m.supported_parameters) && m.supported_parameters.includes('tools'),
        vision: Array.isArray(m.architecture?.input_modalities) && m.architecture.input_modalities.includes('image'),
        entrada: porMillon(m.pricing?.prompt),
        salida: porMillon(m.pricing?.completion),
        contexto: Number(m.context_length) || 0,
        creado: Number(m.created) || 0,
        gratis,
      };
      return { ...modelo, nota: notaDe(modelo) };
    })
    .sort((a, b) => b.creado - a.creado || a.nombre.localeCompare(b.nombre, 'en', { numeric: true }));
  // El que se ofrece primero: el más nuevo que acepta tools y no es gratis
  // (los gratis tienen un tope de pedidos por día).
  const inicial = (lista.find((m) => m.tools && !m.gratis) ?? lista[0])?.id ?? '';
  return { lista, inicial };
}

/**
 * ¿Sirve esta llave? Con la forma de llave.cjs: { fase: 'aceptada' } |
 * { fase: 'rechazada', motivo: 'invalida' } | { fase: 'sin-comprobar', motivo }.
 */
async function comprobar(key, { signal = AbortSignal.timeout(8000) } = {}) {
  let res;
  try {
    res = await fetch(`${BASE()}/key`, { headers: { authorization: `Bearer ${key}`, ...CABECERAS }, signal });
  } catch {
    return { fase: 'sin-comprobar', motivo: 'conexion' };
  }
  if (res.ok) return { fase: 'aceptada' };
  if (res.status === 401 || res.status === 403) return { fase: 'rechazada', motivo: 'invalida' };
  return { fase: 'sin-comprobar', motivo: 'servicio' };
}

/** El saldo de la cuenta en dólares (lo comprado menos lo usado), o null si no se pudo saber. */
async function saldo(key, { signal = AbortSignal.timeout(8000) } = {}) {
  try {
    const res = await fetch(`${BASE()}/credits`, { headers: { authorization: `Bearer ${key}`, ...CABECERAS }, signal });
    if (!res.ok) return null;
    const d = (await res.json())?.data;
    const total = Number(d?.total_credits);
    const usado = Number(d?.total_usage);
    return Number.isFinite(total) && Number.isFinite(usado) ? Math.max(0, total - usado) : null;
  } catch {
    return null;
  }
}

module.exports = { responder, modelos, comprobar, saldo, notaDe };
