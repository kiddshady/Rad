'use strict';

// El motor de los proveedores que hablan el formato de OpenAI (Venice y
// OpenRouter): POST /chat/completions con `stream: true` devuelve eventos SSE
// (`data: {…}` y al final `data: [DONE]`) y cada pedazo trae
// `choices[0].delta`. Se habla con fetch, sin SDK.
//
// Hasta la 1.41.3 vivía adentro de venice.cjs. Con OpenRouter (3/12/2026) se
// sacó acá: lo que cambia de un proveedor al otro (el nombre en los errores,
// la dirección, lo que se suma al cuerpo, cómo se le devuelve lo que pensó) lo
// pone cada uno con `crear(...)`.

/**
 * @param o.nombre      cómo se lo nombra en los errores («Venice»)
 * @param o.base        () → la dirección de la API, sin la barra final
 * @param o.explicar    (status, detalle) → un error en una frase
 * @param o.detalleDe   (res) → el detalle del error que mandó el proveedor
 * @param o.cuerpo      ({ enLlamada, modelo }) → lo que se suma al cuerpo de cada pedido
 * @param o.cabeceras   cabeceras de más (además de la llave)
 * @param o.razonado    (r) → los campos con que vuelve lo que pensó, en el
 *                      mensaje del modelo de una ronda con tools
 */
function crear({ nombre, base, explicar, detalleDe, cuerpo = () => ({}), cabeceras = {}, razonado = () => ({}) }) {
  const CAIDA = `The connection to ${nombre} dropped in the middle of the answer.`;

  // Lee el stream de UNA ronda y devuelve lo que trajo: el texto, lo que
  // pensó, las llamadas a tools y cómo terminó. Los eventos llegan partidos en
  // cualquier lado: se junta hasta el salto de línea y se lee renglón por
  // renglón. (Un renglón que empieza con «:» es un comentario SSE, como el
  // «: OPENROUTER PROCESSING» que manda OpenRouter mientras espera: se saltea.)
  async function leerRonda(res, ronda, { signal, onTexto, onPensando, onVida }) {
    const r = { content: '', reasoning: '', reasoningDetails: [], calls: [], motivo: 'fin', uso: null };
    let pensando = false;
    // ¿El modelo dijo que terminó? (un `finish_reason` o el `[DONE]`). Sin
    // ninguno de los dos, el stream se cortó: hasta la 1.36.0 eso se guardaba
    // como una respuesta completa (auditoría, 02/12/2026).
    let cerrada = false;
    // Las llamadas se arman de a pedazos. La documentación de Venice avisa que
    // dos llamadas en paralelo pueden compartir el `index` y que lo único que
    // las distingue es el `id`: un id nuevo en un índice ya usado abre otra.
    const porIndice = new Map();
    const alLlegar = (dato) => {
      if (dato.error) throw new Error(`${nombre} cut the answer short: ${typeof dato.error === 'string' ? dato.error : dato.error.message ?? 'no details'}`);
      if (dato.usage) r.uso = { entrada: dato.usage.prompt_tokens ?? 0, salida: dato.usage.completion_tokens ?? 0 };
      const opcion = dato.choices?.[0];
      if (!opcion) return;
      const delta = opcion.delta ?? {};
      // (Venice lo manda en `reasoning_content`; OpenRouter, en `reasoning`)
      const piensa = delta.reasoning_content || delta.reasoning;
      if (typeof piensa === 'string' && piensa) {
        r.reasoning += piensa;
        if (!pensando) { pensando = true; onPensando(); }
      }
      if (Array.isArray(delta.reasoning_details)) r.reasoningDetails.push(...delta.reasoning_details);
      if (delta.content) { pensando = false; r.content += delta.content; onTexto(delta.content); }
      for (const tc of delta.tool_calls || []) {
        const i = tc.index ?? 0;
        let call = porIndice.get(i);
        if (!call || (tc.id && call.idReal && tc.id !== call.id)) {
          // el id de reserva lleva la ronda adentro: numerado solo por índice, la
          // ronda siguiente repetiría `call_0` y el historial quedaría con dos
          // tool_call_id iguales
          call = { id: tc.id || `call_r${ronda}_${r.calls.length}`, idReal: Boolean(tc.id), type: 'function', function: { name: '', arguments: '' } };
          porIndice.set(i, call);
          r.calls.push(call);
        } else if (tc.id && !call.idReal) { call.id = tc.id; call.idReal = true; }
        if (tc.function?.name) call.function.name += tc.function.name;
        if (tc.function?.arguments) call.function.arguments += tc.function.arguments;
      }
      if (opcion.finish_reason) cerrada = true;
      if (opcion.finish_reason === 'length') r.motivo = 'largo';
      else if (opcion.finish_reason === 'content_filter') r.motivo = 'rechazo';
    };

    const decoder = new TextDecoder();
    let resto = '';
    let fin = false;
    const renglon = (linea) => {
      if (!linea.startsWith('data:')) return;
      const texto = linea.slice(5).trim();
      if (texto === '[DONE]') { fin = true; cerrada = true; return; }
      if (!texto) return;
      let dato;
      try { dato = JSON.parse(texto); } catch { return; } // un renglón roto no tira la respuesta
      alLlegar(dato);
    };
    try {
      for await (const trozo of res.body) {
        onVida?.();
        resto += decoder.decode(trozo, { stream: true });
        const lineas = resto.split(/\r?\n/);
        resto = lineas.pop();
        for (const linea of lineas) renglon(linea);
        if (fin) break;
      }
      if (!fin && resto) renglon(resto);
    } catch (err) {
      if (signal.aborted) return { ...r, motivo: 'frenado' };
      if (err.message.startsWith(`${nombre} `)) throw err;
      throw new Error(CAIDA);
    }
    if (signal.aborted) return { ...r, motivo: 'frenado' };
    if (!cerrada) throw new Error(CAIDA);
    for (const c of r.calls) delete c.idReal;
    return r;
  }

  /**
   * Pide la respuesta. Sin tools es un solo pedido. Con tools (opts.sesion, ver
   * tools/sesion.cjs) es un loop con el formato de OpenAI: el modelo pide
   * `tool_calls`, se corren, cada resultado vuelve como un mensaje `role: tool`,
   * y sigue hasta que contesta sin pedir ninguna o se acaba el presupuesto.
   *
   * Lo que viene de NeonCode (chatOpenAI):
   *   - el registro del turno va como un mensaje `user` AL FINAL de cada pedido
   *     y es efímero: nunca entra a la conversación;
   *   - la última ronda sale sin tools, con su aviso;
   *   - unos argumentos que no son JSON vuelven al proveedor como `{}` (si no,
   *     rechaza el pedido entero) pero la tool no corre: el modelo se entera por
   *     el resultado;
   *   - una llamada que el modelo escribió como texto (un bloque ```tool) se
   *     rescata y se corre, en vez de quedar como una respuesta que no hizo nada.
   *
   * Y de la documentación de los dos: el mensaje del modelo se devuelve con lo
   * que pensó tal cual llegó (`razonado`).
   */
  async function responder({ modelo, instrucciones, mensajes }, { key, signal, onTexto, onPensando, onVida = null, sesion = null }) {
    const conTools = Boolean(sesion?.activa);
    // Un mensaje del usuario con imágenes adjuntas va en partes: el texto y,
    // después, cada imagen (el formato de OpenAI).
    const convo = mensajes.map((m) => (m.rol === 'user' && m.imagenes?.length
      ? { role: 'user', content: [{ type: 'text', text: String(m.texto ?? '').trim() ? m.texto : 'Look at this image.' }, ...m.imagenes.map((u) => ({ type: 'image_url', image_url: { url: u } }))] }
      : { role: m.rol, content: m.texto }));
    // Un turno de una LLAMADA de voz (main/telefono.cjs): lo que el modelo piensa
    // es silencio en la llamada. GLM-5.3 Flash pensó 20 s después de leer una
    // skill y ElevenLabs cortó (30/11/2026). Cada proveedor dice cómo se le pide
    // que no piense (`cuerpo`), y va el mismo recordatorio corto que el de
    // Anthropic al final de lo que dijo el usuario: sin él, GLM contestaba con
    // emojis.
    const enLlamada = Boolean(sesion?.run?.telefono);
    const u = convo[convo.length - 1];
    // lo que cambia de un turno al otro (jobs, canvas, la pestaña del browser) va
    // al final de lo que dijo el usuario y no en el system (motor 13, ver sesion.cjs)
    const contexto = conTools && typeof sesion.contexto === 'function' ? sesion.contexto() : '';
    if (contexto && u?.role === 'user') u.content = Array.isArray(u.content) ? [...u.content, { type: 'text', text: contexto }] : `${u.content}\n\n${contexto}`;
    if (enLlamada && u?.role === 'user') {
      const recordatorio = require('./anthropic.cjs').RECORDATORIO_LLAMADA;
      u.content = Array.isArray(u.content) ? [...u.content, { type: 'text', text: recordatorio }] : `${u.content}\n\n${recordatorio}`;
    }
    const system = conTools ? sesion.sistema(instrucciones) : instrucciones;
    if (system) convo.unshift({ role: 'system', content: system });

    const uso = { entrada: 0, salida: 0 };
    for (let ronda = 0; ; ronda++) {
      const final = conTools && sesion.esFinal();
      const cola = conTools ? sesion.cola({ final }) : null;
      if (final) sesion.marcarAgotado();
      const body = {
        model: modelo,
        messages: cola ? [...convo, { role: 'user', content: cola }] : convo,
        stream: true,
        stream_options: { include_usage: true },
        ...cuerpo({ enLlamada, modelo }),
      };
      if (conTools && !final) body.tools = sesion.paraOpenAI();

      let res;
      try {
        res = await fetch(`${base()}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...cabeceras },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (signal.aborted) return { motivo: 'frenado', uso };
        throw new Error(`Could not connect to ${nombre}. Is there an internet connection?`);
      }
      if (!res.ok) throw new Error(explicar(res.status, await detalleDe(res)));

      const r = await leerRonda(res, ronda, { signal, onTexto, onPensando, onVida });
      if (r.uso) { uso.entrada += r.uso.entrada; uso.salida += r.uso.salida; }
      if (r.motivo === 'frenado') return { motivo: 'frenado', modelo, uso };
      if (!conTools || final) return { motivo: r.motivo, modelo, uso };

      let calls = r.calls.filter((c) => c.function.name);
      let rescatada = false;
      if (!calls.length) {
        // (con la ronda en el id: dos rondas que rescatan una llamada cada una
        // daban `salvaged_1` las dos, y el historial quedaba con dos ids iguales)
        const rescate = sesion.rescatar(r.content, `salvaged_r${ronda}`);
        if (rescate?.length) { calls = rescate; rescatada = true; }
      }
      if (!calls.length || r.motivo !== 'fin') return { motivo: r.motivo, modelo, uso };

      // El proveedor VALIDA los tool_calls que se le devuelven: unos argumentos
      // que no son JSON hacen rebotar el pedido entero. Salen normalizados; la
      // tool se corre (o no) con los ORIGINALES.
      convo.push({
        role: 'assistant',
        content: r.content || null,
        tool_calls: calls.map((c) => {
          let args = c.function.arguments || '{}';
          try { JSON.parse(args); } catch { args = '{}'; }
          return { id: c.id, type: 'function', function: { name: c.function.name, arguments: args } };
        }),
        ...razonado(r),
      });
      const fotos = []; // las imágenes que las tools de esta ronda le muestran al modelo, en orden
      for (const c of calls) {
        let args = null;
        let crudo = null;
        try { args = JSON.parse(c.function.arguments || '{}'); } catch { crudo = c.function.arguments; }
        const out = await sesion.correr(c.function.name, args, { crudo });
        convo.push({ role: 'tool', tool_call_id: c.id, content: out.out });
        fotos.push(...(out.imagenes ?? []));
      }
      // En este formato un mensaje `tool` no puede llevar imágenes, así que las
      // capturas viajan en un `user` DESPUÉS de todos los resultados (antes
      // rompería el pareo tool_call → tool). Dos `user` seguidos son legales acá.
      // (De NeonCode, con su mismo texto.)
      if (fotos.length) {
        convo.push({
          role: 'user',
          content: [
            { type: 'text', text: `[The app attaches the ${fotos.length === 1 ? 'screenshot' : `${fotos.length} screenshots`} taken by screen_capture above, in call order. This message is not from the user.]` },
            ...fotos.map((u) => ({ type: 'image_url', image_url: { url: u } })),
          ],
        });
      }
      sesion.cerrarRonda(calls.map((c) => c.function.name));
      if (rescatada) sesion.run.rescatadas = (sesion.run.rescatadas || 0) + calls.length;
      if (signal.aborted) return { motivo: 'frenado', modelo, uso };
    }
  }

  return { responder, leerRonda };
}

/** El detalle de un error en el formato de OpenAI: `{ error: "…" }` o `{ error: { message } }`. */
async function detalleDe(res) {
  try {
    const cuerpo = await res.json();
    const e = cuerpo?.error;
    return typeof e === 'string' ? e : e?.message ?? '';
  } catch {
    return '';
  }
}

/** Un tamaño de contexto corto: 1M, 128k. */
const contexto = (n) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}k`);

module.exports = { crear, detalleDe, contexto };
