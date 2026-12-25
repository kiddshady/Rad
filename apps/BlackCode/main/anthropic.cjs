'use strict';

// El proveedor de verdad: la API de Anthropic, en streaming.
//
// Lo que hay que saber de estos modelos (está en la skill claude-api, no es
// de memoria):
//   - el pensamiento está siempre prendido y no lleva presupuesto: lo único
//     que se regula es el esfuerzo (output_config.effort). De fábrica viene
//     en medium o en high según el modelo, así que se manda siempre
//     explícito;
//   - no se mandan temperature / top_p / top_k (400);
//   - un pedido puede terminar en stop_reason "refusal" (HTTP 200): se mira
//     antes de dar el texto por bueno. Con `fallbacks: "default"` la API
//     reintenta sola con otro modelo cuando el que se pidió declina; Haiku
//     5.5 no lo tiene.
//
// El historial viaja como texto pelado. Los bloques de pensamiento de los
// turnos anteriores no se guardan ni se reenvían, y eso es válido: quitarlos
// TODOS no rompe nada (lo que la API rechaza es reenviar un bloque después de
// tocar lo que tenía atrás, por ejemplo las instrucciones del agente). Sin
// herramientas, lo que se pierde es poco.

const Anthropic = require('@anthropic-ai/sdk');

// La lista de reserva (diciembre de 2026): la que se ve sin llave, sin conexión
// o antes de que llegue la de Anthropic. La de verdad se le pide a la API
// (`modelos`, más abajo): hasta la 1.62.3 solo existía esta, y los 5.6 no
// aparecían. `respaldo`: si acepta fallbacks.
const MODELOS = [
  { id: 'claude-opus-5-6', nombre: 'Claude Opus 5.6', nota: 'the most capable of the Opus line', esfuerzo: 'medium', respaldo: true },
  { id: 'claude-sonnet-5-6', nombre: 'Claude Sonnet 5.6', nota: 'fast and cheaper', esfuerzo: 'medium', respaldo: true },
  { id: 'claude-haiku-5-5', nombre: 'Claude Haiku 5.5', nota: 'the fastest and the cheapest', esfuerzo: 'medium', respaldo: false },
  { id: 'claude-fable-5-2', nombre: 'Claude Fable 5.2', nota: 'the most capable, and the most expensive', esfuerzo: 'high', respaldo: true },
  { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5', nota: 'an earlier Opus', esfuerzo: 'medium', respaldo: true },
  { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5', nota: 'an earlier Sonnet', esfuerzo: 'medium', respaldo: true },
];
const MODELO_INICIAL = 'claude-opus-5-6';

// En streaming no hay apuro por el timeout HTTP: se le da lugar al modelo.
const MAX_TOKENS = 64000;

// Con qué se arma el pedido de cada modelo: id → { esfuerzo, respaldo, salida }.
// Arranca con la lista de reserva y se completa con la de la API (`recordar`).
const INFO = new Map(MODELOS.map((m) => [m.id, m]));
/** Anota cómo se le pide a cada modelo de una lista (la guardada o la recién traída). */
function recordar(lista) {
  for (const m of Array.isArray(lista) ? lista : []) if (m?.id) INFO.set(m.id, m);
}

// Lo que se dice del más nuevo de cada línea, y en qué orden van. Los demás de
// la línea son «an earlier …». Una línea que no está acá aparece igual, sin nota.
const NOTAS = {
  opus: 'the most capable of the Opus line',
  sonnet: 'fast and cheaper',
  haiku: 'the fastest and the cheapest',
  fable: 'the most capable, and the most expensive',
};
const LINEAS = Object.keys(NOTAS);
// Fable y Mythos rinden desde high; los demás, desde medium (skill claude-api).
const esfuerzoDe = (linea) => (['fable', 'mythos'].includes(linea) ? 'high' : 'medium');
const BETA_RESPALDO = 'server-side-fallback-2026-07-01';

/**
 * Los modelos que Anthropic ofrece ahora con esta llave: { lista, inicial }.
 * El pedido no gasta nada. La API los da del más nuevo al más viejo, y ese
 * orden es el que vale (`created_at` puede venir en cero). La línea sale de
 * `line`, nunca del id: así lo pide la documentación.
 *
 * Entran los vigentes (`active`) que aceptan `effort`, que va en todos los
 * pedidos: a uno que no lo acepta (Haiku 4.5), la API lo rechazaría. Primero
 * el más nuevo de cada línea, después los anteriores.
 */
async function modelos({ key, signal } = {}) {
  const client = new Anthropic({ apiKey: key, maxRetries: 1 });
  const vigentes = [];
  // (el beta es para que diga a qué modelos puede pasar cada uno si se niega)
  for await (const m of client.beta.models.list({ limit: 100, betas: [BETA_RESPALDO] }, { signal })) {
    if (!m?.id || (m.lifecycle && m.lifecycle !== 'active')) continue;
    if (m.capabilities?.effort && !(m.capabilities.effort.supported && m.capabilities.effort[esfuerzoDe(m.line)]?.supported)) continue;
    vigentes.push(m);
  }
  const vistas = new Set();
  const nuevos = [];
  const anteriores = [];
  for (const m of vigentes) {
    const nuevo = !m.line || !vistas.has(m.line);
    if (m.line) vistas.add(m.line);
    const Linea = m.line ? m.line[0].toUpperCase() + m.line.slice(1) : '';
    (nuevo ? nuevos : anteriores).push({
      id: m.id,
      nombre: m.display_name || m.id,
      nota: nuevo ? NOTAS[m.line] ?? '' : `an earlier ${Linea}`,
      linea: m.line ?? '',
      esfuerzo: esfuerzoDe(m.line),
      respaldo: Array.isArray(m.allowed_fallback_models) ? m.allowed_fallback_models.length > 0 : INFO.get(m.id)?.respaldo === true,
      ...(m.max_tokens > 0 ? { salida: m.max_tokens } : {}),
    });
  }
  const puesto = (m) => (LINEAS.includes(m.linea) ? LINEAS.indexOf(m.linea) : LINEAS.length);
  const lista = [...nuevos.sort((a, b) => puesto(a) - puesto(b)), ...anteriores];
  return { lista, inicial: (lista.find((m) => m.linea === 'opus') ?? lista[0])?.id ?? '' };
}

// Un turno de una LLAMADA de voz (main/telefono.cjs) es de los que tienen apuro:
// cada segundo antes de la primera palabra es silencio en el teléfono (Fran lo
// notó el 29/11/2026: «piensa mucho hasta con haiku 5.5»). Va con el esfuerzo
// más bajo (el pensamiento de estos modelos no se apaga: low es lo mínimo, y la
// skill claude-api lo recomienda para charla), y con un recordatorio corto al
// final de lo que dijo el usuario: la nota de llamada va al final de un system
// largo (personaje, memoria, skills) y con el historial lleno de respuestas
// largas el modelo la perdía de vista. El recordatorio viaja solo a la API: el
// chat guarda lo que se dijo, tal cual.
const ESFUERZO_LLAMADA = 'low';
const RECORDATORIO_LLAMADA = '(Voice call: this is read aloud as it arrives. Answer right away, in one to three short spoken sentences: no lists, no emoji, no markdown.)';

// Un corte de la conexión a mitad de la respuesta: el SDK no lo envuelve, y
// llega como el error crudo de undici («terminated», «other side closed»).
const esCorte = (err) => !(err instanceof Anthropic.APIError) && (/\b(terminated|other side closed|socket hang up|ECONNRESET)\b/i.test(String(err?.message ?? ''))
  || ['ECONNRESET', 'UND_ERR_SOCKET', 'EPIPE'].includes(err?.cause?.code));
// Un error que llegó como evento ADENTRO del stream (status 200 ya dado): el
// SDK lo arma sin status, y lo único que dice qué fue es su `type`.
const delStream = (err) => err instanceof Anthropic.APIError && err.status == null && !(err instanceof Anthropic.APIConnectionError);

/** ¿Vale pedir la ronda de nuevo? Un corte de la conexión o una saturación
 *  pasajera, sí; un pedido mal armado o una llave mala, no (fallaría igual).
 *  (Hasta la 1.36.0 la condición era «no es un APIError», y APIConnectionError
 *  HEREDA de APIError: un corte nunca se reintentaba. Auditoría, 02/12/2026.) */
function reintentable(err) {
  if (err instanceof Anthropic.APIUserAbortError) return false;
  if (err instanceof Anthropic.APIConnectionError || esCorte(err)) return true;
  // (unos argumentos de tool que el SDK no pudo leer ni a medias: no es un
  // error de la API, y la ronda pedida de nuevo suele salir bien)
  if (err instanceof Anthropic.AnthropicError && !(err instanceof Anthropic.APIError)) return true;
  return delStream(err) && ['overloaded_error', 'api_error'].includes(err.type);
}

/** Un error de la API en una frase para Fran. Por clase, nunca por el texto.
 *  (`apiMessage` es lo que dijo la API, sin el JSON crudo alrededor.) */
function explicar(err) {
  const dijo = err?.apiMessage || err?.error?.error?.message || '';
  if (err instanceof Anthropic.AuthenticationError) return 'The key is invalid or was revoked. Check it in Settings.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'This key does not have permission to use that model.';
  if (err instanceof Anthropic.NotFoundError) return 'That model does not exist for this key.';
  if (err instanceof Anthropic.RateLimitError) return 'Too many requests in a row. Wait a moment and try again.';
  if (err instanceof Anthropic.ContentTooLargeError) return 'This chat is too big to send to Anthropic (usually because of its images). Start a new chat to keep going.';
  if (err instanceof Anthropic.BadRequestError) return `The API rejected the request: ${dijo || err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return 'Could not connect to Anthropic. Is there an internet connection?';
  if (esCorte(err)) return 'The connection to Anthropic dropped in the middle of the answer. Try again.';
  if (err instanceof Anthropic.OverloadedError || (delStream(err) && err.type === 'overloaded_error')) return 'Anthropic is overloaded right now. Try again in a moment.';
  if (delStream(err)) return `Anthropic cut the answer short (${err.type || 'no details'}${dijo ? `: ${dijo}` : ''}). Try again.`;
  if (err instanceof Anthropic.APIError) return `Anthropic answered with an error (${err.status}${dijo ? `: ${dijo}` : ''}). Try again in a while.`;
  return `Something failed while requesting the answer: ${err?.message ?? err}`;
}

/** Espera un rato antes de reintentar (un Stop la corta). */
const esperar = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) { resolve(); return; }
  const listo = () => { clearTimeout(t); signal?.removeEventListener('abort', listo); resolve(); };
  const t = setTimeout(listo, ms);
  signal?.addEventListener('abort', listo, { once: true });
});

// Cuánto se espera la respuesta al comprobar una llave.
const COMPROBAR_MS = 10000;

/**
 * Le pregunta a la API si acepta la llave, con un pedido que no gasta nada
 * (listar un modelo). El prefijo de una llave no dice si sirve: la Console
 * crea llaves personales que andan o no según se las haya atado a un
 * workspace al crearlas, y eso solo lo sabe la API.
 *
 * Devuelve { fase, motivo?, detalle? }:
 *   'aceptada'
 *   'rechazada'      motivo 'invalida' (401: no existe, se deshabilitó o
 *                    venció), 'sin-workspace' (400: no está atada a un
 *                    workspace y el pedido no dice cuál usar) o 'sin-permiso'
 *                    (403). `detalle` es lo que dijo la API.
 *   'sin-comprobar'  no se pudo saber (sin conexión, o la API anda mal):
 *                    NO es un rechazo.
 * Decide por la clase del error, nunca por su texto.
 */
async function comprobar(key) {
  const client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: COMPROBAR_MS });
  try {
    await client.models.list({ limit: 1 });
    return { fase: 'aceptada' };
  } catch (err) {
    const detalle = err?.error?.error?.message ?? '';
    if (err instanceof Anthropic.AuthenticationError) return { fase: 'rechazada', motivo: 'invalida', detalle };
    // Un pedido tan simple no puede estar mal armado: un 400 acá es la llave.
    if (err instanceof Anthropic.BadRequestError) return { fase: 'rechazada', motivo: 'sin-workspace', detalle };
    if (err instanceof Anthropic.PermissionDeniedError) return { fase: 'rechazada', motivo: 'sin-permiso', detalle };
    if (err instanceof Anthropic.APIConnectionError) return { fase: 'sin-comprobar', motivo: 'conexion' };
    return { fase: 'sin-comprobar', motivo: 'servicio', detalle };
  }
}

// Dos mensajes `user` seguidos no entran en Anthropic (la alternancia es
// estricta): se funden en uno. Pasa con el registro de tools de un turno
// anterior, que viaja como un mensaje de la app justo después del del usuario.
//
// Cada mensaje del usuario va como una lista de bloques, y al fundirse se
// SUMAN los bloques (no se pega el texto). Es por el caché: el turno en que se
// mandó, el mensaje viajó como [su texto, la nota de la app]; en los turnos
// siguientes viaja como [su texto, el registro de sus tools]. Con el texto en
// su propio bloque, lo de antes de la nota es idéntico byte a byte y el caché
// marcado ahí (marcarCache) se reusa. Pegado en un solo texto, el mensaje
// cambiaba y el turno pagaba de nuevo el historial entero (auditoría, 02/12/2026).
function fusionarUsersSeguidos(mensajes) {
  const out = [];
  for (const m of mensajes) {
    const prev = out[out.length - 1];
    if (m.role !== 'user') { out.push({ role: m.role, content: m.content }); continue; }
    const bloques = bloquesDeUser(m);
    if (prev && prev.role === 'user') prev.content.push(...bloques);
    else out.push({ role: 'user', content: bloques });
  }
  return out;
}

// Un mensaje del usuario con imágenes adjuntas: los bloques de imagen primero
// y el texto al final (si no escribió nada, una frase: el contenido no puede
// ir vacío).
function bloquesDeUser(m) {
  const imagenes = (m.images ?? []).map(bloqueDeImagen).filter(Boolean);
  const texto = String(m.content ?? '');
  if (texto.trim()) return [...imagenes, { type: 'text', text: texto }];
  return imagenes.length ? [...imagenes, { type: 'text', text: 'Look at this image.' }] : [{ type: 'text', text: texto || '(empty message)' }];
}

// Agrega un bloque de texto al final del último mensaje `user` (el que lleva
// los tool_result). Anthropic no acepta otro `user` detrás, así que el bloque
// de la app va adentro de ese.
function agregarAlUltimoUser(convo, texto) {
  const last = convo[convo.length - 1];
  if (!last || last.role !== 'user') { convo.push({ role: 'user', content: [{ type: 'text', text: texto }] }); return; }
  const blocks = Array.isArray(last.content) ? last.content : [{ type: 'text', text: String(last.content ?? '') }];
  last.content = [...blocks, { type: 'text', text: texto }];
}

// Un punto de caché explícito en el último bloque de lo que escribió el
// usuario, ANTES de que la app le pegue su nota o el recordatorio de la
// llamada. El caché automático (el `cache_control` del pedido) marca el final,
// que incluye esa nota; en el turno siguiente ese mensaje ya no la trae, y sin
// esta marca no quedaba ningún prefijo guardado que coincidiera.
function marcarCache(convo) {
  const last = convo[convo.length - 1];
  if (!last || last.role !== 'user' || !Array.isArray(last.content) || !last.content.length) return;
  const i = last.content.length - 1;
  last.content[i] = { ...last.content[i], cache_control: { type: 'ephemeral' } };
}

/**
 * Pide la respuesta. Sin tools es un solo pedido, como siempre. Con tools
 * (opts.sesion, ver tools/sesion.cjs) es un loop: el modelo pide llamadas, se
 * corren, se le devuelven los resultados y sigue, hasta que contesta sin pedir
 * ninguna o se acaba el presupuesto de rondas.
 *
 * Lo del loop que viene de la documentación de la API (skill claude-api, no de
 * memoria):
 *   - el contenido de cada respuesta se devuelve ENTERO y sin tocar en el
 *     pedido siguiente (también los bloques de pensamiento: van atados a esta
 *     conversación), salvo lo de antes de un bloque `fallback`: de ahí solo el
 *     texto, y sus tool_use no corren (eran del modelo que se negó; DAT-1);
 *   - todos los tool_result de una ronda van en UN mensaje `user`;
 *   - con un `refusal` no se corre nada de esa ronda, y con `max_tokens` y una
 *     llamada a medio escribir tampoco: los argumentos llegaron cortados;
 *   - los argumentos llegan mientras se generan (eager_input_streaming) y la
 *     API no los valida: los valida la sesión antes de correr la tool.
 *
 * Y lo que viene de NeonCode: el registro del turno se agrega al último
 * mensaje `user` y QUEDA en la conversación del turno (cada ronda declara solo
 * los pasos nuevos). No es efímero como en el loop de Venice: acá cambiar lo
 * ya enviado invalida el pensamiento que el modelo dejó atrás.
 */
async function responder({ modelo, instrucciones, mensajes }, { key, signal, onTexto, onPensando, onVida = null, sesion = null }) {
  const info = INFO.get(modelo);
  const client = new Anthropic({ apiKey: key });
  const conTools = Boolean(sesion?.activa);
  const convo = fusionarUsersSeguidos(mensajes.map((m) => ({ role: m.rol, content: m.texto, images: m.imagenes })));
  marcarCache(convo);
  // lo que cambia de un turno al otro (jobs, canvas, la pestaña del browser) va
  // detrás de la marca: en el system rompía la caché del chat entero (motor 13)
  const contexto = conTools && typeof sesion.contexto === 'function' ? sesion.contexto() : '';
  if (contexto) agregarAlUltimoUser(convo, contexto);
  const enLlamada = Boolean(sesion?.run?.telefono);
  if (enLlamada) agregarAlUltimoUser(convo, RECORDATORIO_LLAMADA);
  const base = {
    model: modelo,
    max_tokens: Math.min(MAX_TOKENS, info?.salida ?? MAX_TOKENS),
    output_config: { effort: enLlamada ? ESFUERZO_LLAMADA : (info?.esfuerzo ?? 'medium') },
    // Cada turno reenvía el chat entero: con esto lo ya enviado se cobra a
    // un décimo cuando el turno siguiente llega dentro de los cinco minutos.
    cache_control: { type: 'ephemeral' },
  };
  const system = conTools ? sesion.sistema(instrucciones) : instrucciones;
  if (system) base.system = system;
  if (conTools) base.tools = sesion.paraAnthropic();

  const uso = { entrada: 0, salida: 0 };
  let declarados = 0; // pasos que ya figuran en un registro que quedó en la conversación
  let reintentos = 0;
  // ¿Ya se pegó la nota de esta ronda? Un reintento (o una pausa del servidor)
  // repite la MISMA ronda: pegarla otra vez la mandaba duplicada.
  let colaPuesta = false;

  for (;;) {
    const final = conTools && sesion.esFinal();
    const params = { ...base, messages: convo };
    if (conTools) {
      if (!colaPuesta) {
        const cola = sesion.cola({ final, desde: declarados });
        if (cola) {
          agregarAlUltimoUser(convo, cola);
          declarados = sesion.run.steps.length;
        }
        colaPuesta = true;
      }
      if (final) {
        // La última ronda: las tools siguen declaradas (sacarlas cambiaría lo ya
        // enviado) pero no se pueden pedir.
        params.tool_choice = { type: 'none' };
        sesion.marcarAgotado();
      }
    }

    // (de un modelo que no está en ninguna lista no se sabe si tiene respaldo:
    // pedirlo sin que lo tenga puede rebotar el turno, así que no se pide)
    const stream = info?.respaldo
      ? client.beta.messages.stream({ ...params, betas: [BETA_RESPALDO], fallbacks: 'default' }, { signal })
      : client.messages.stream(params, { signal });

    let message;
    let salio = false; // ¿esta ronda ya mostró algo?
    try {
      for await (const event of stream) {
        // (cualquier evento es señal de vida: el vigía del turno, en chat.cjs)
        onVida?.();
        if (event.type === 'content_block_start' && event.content_block.type === 'thinking') onPensando();
        else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') { salio = true; onTexto(event.delta.text); }
      }
      message = await stream.finalMessage();
      reintentos = 0;
    } catch (err) {
      if (signal.aborted) return { motivo: 'frenado', uso };
      // La conexión que se cortó o una saturación pasajera a mitad del stream:
      // la ronda se pide de nuevo, pero solo si todavía no mostró nada (si no,
      // el texto saldría dos veces). Lo demás (una llave mala, un pedido mal
      // armado) fallaría igual: se explica.
      if (salio || !reintentable(err) || reintentos++ >= 2) throw new Error(explicar(err));
      await esperar(800 * reintentos, signal);
      if (signal.aborted) return { motivo: 'frenado', uso };
      continue;
    }
    uso.entrada += message.usage?.input_tokens ?? 0;
    uso.salida += message.usage?.output_tokens ?? 0;
    const fin = (motivo) => ({ motivo, modelo: message.model, uso });

    // DAT-1 (auditoría del 09/12/2026). Con los fallbacks del servidor, si el
    // modelo se niega a mitad de la respuesta, el stream sigue con el de
    // respaldo y un bloque `fallback` marca el corte. Lo de antes del ÚLTIMO
    // corte es del modelo que se negó: su texto queda (ya se mostró y el de
    // respaldo lo continúa), pero sus tool_use no corren, y al reenviar la
    // ronda se omiten sus thinking, tool_use y demás bloques internos (así lo
    // pide la API). El bloque `fallback` se reenvía donde estaba.
    const corte = message.content.findLastIndex((b) => b.type === 'fallback');
    const contenido = corte < 0 ? message.content : message.content.filter((b, i) => i >= corte || b.type === 'text');
    if (message.stop_reason === 'refusal') return fin('rechazo');
    if (!conTools) return fin(cortada(message) ? 'largo' : 'fin');

    // Una tool del servidor que llegó a su tope de vueltas: se devuelve lo que
    // hay y se sigue.
    if (message.stop_reason === 'pause_turn') {
      convo.push({ role: 'assistant', content: contenido });
      continue;
    }
    const usos = contenido.filter((b) => b.type === 'tool_use');
    if (!usos.length || final) return fin(cortada(message) ? 'largo' : 'fin');
    // Cortado por largo con una llamada a medio escribir: sus argumentos son
    // un pedazo. No se corre nada.
    if (cortada(message)) return fin('largo');

    convo.push({ role: 'assistant', content: contenido });
    const resultados = [];
    for (const u of usos) {
      // en serie: runTool anota como canceladas las que queden detrás de un Stop
      const r = await sesion.correr(u.name, u.input);
      resultados.push({ type: 'tool_result', tool_use_id: u.id, content: conImagenes(r), ...(r.error ? { is_error: true } : {}) });
    }
    convo.push({ role: 'user', content: resultados });
    sesion.cerrarRonda(usos.map((u) => u.name));
    colaPuesta = false;
    if (signal.aborted) return { motivo: 'frenado', modelo: message.model, uso };
  }
}

// Cortada por largo: por el tope de salida (max_tokens) o porque se llenó la
// ventana de contexto del modelo. Las dos dejan la respuesta a medias (DAT-2,
// auditoría del 09/12/2026: la segunda se guardaba como completa).
const cortada = (m) => m.stop_reason === 'max_tokens' || m.stop_reason === 'model_context_window_exceeded';

// El contenido de un tool_result: el texto, o el texto y las imágenes que la
// tool le muestra al modelo (una captura de pantalla), como bloques.
function conImagenes(r) {
  const bloques = (r.imagenes ?? []).map(bloqueDeImagen).filter(Boolean);
  return bloques.length ? [{ type: 'text', text: r.out }, ...bloques] : r.out;
}
function bloqueDeImagen(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/s.exec(String(dataUrl));
  return m ? { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } } : null;
}

// (RECORDATORIO_LLAMADA: lo usa también venice.cjs, para que los dos digan lo mismo)
module.exports = { responder, comprobar, modelos, recordar, MODELOS, MODELO_INICIAL, RECORDATORIO_LLAMADA };
