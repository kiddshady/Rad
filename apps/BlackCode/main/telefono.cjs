'use strict';
// Zac por voz con ElevenLabs Agents: el endpoint de «custom LLM».
//
// Lo pidió Fran el 29/11/2026, después de probar un agente de ElevenLabs con
// la voz de Zac («me gusta más el agente de elevenlabs»). El diseño entero, con
// sus fuentes y las decisiones de Fran, está en
// Documents\BlackCode-mockups\zac-telefono.md. En una línea: ElevenLabs pone el
// oído, la boca y los turnos; BlackCode pone el cerebro. Por cada cosa que se
// dice en la llamada, ElevenLabs le pide a este endpoint una respuesta en el
// formato de OpenAI Chat Completions; BlackCode corre un turno del Zac de
// verdad (sus instrucciones, su memoria, sus tools, sus chats) y le devuelve el
// texto de a poco, por SSE, para que ElevenLabs lo diga con la voz de Zac.
//
// Esta es la etapa 1 del doc: local y sin internet. El servidor escucha SOLO en
// 127.0.0.1 y en su propio puerto (nunca el del celu, que edita notas y
// agentes); a ElevenLabs le va a llegar por Tailscale Funnel en la etapa 2.
//
// Cómo se autentica cada pedido (los pedidos del custom LLM no vienen firmados):
//   1. La llave fija: un secreto largo que genera BlackCode y se carga en
//      ElevenLabs como `custom_llm.api_key`. Llega como `Authorization: Bearer`
//      (a confirmar con el ElevenLabs de verdad). Se compara en tiempo constante.
//   2. La sesión: cada pedido trae en `elevenlabs_extra_body` el id de una
//      conversación que BlackCode abrió (etapa 2: el token WebRTC trae el
//      `conversation_id` antes de la llamada) y la clave de un solo uso que
//      BlackCode le dio a esa sesión. El pedido de ElevenLabs NO trae el id de
//      la conversación por su cuenta: por eso lo pone BlackCode en el cuerpo
//      extra al arrancar la sesión del SDK.
//   Sin las dos cosas, el pedido recibe una frase fija y no corre nada.
//
// Lo demás que resuelve:
//   - De lo que manda ElevenLabs se toma solo el último mensaje del usuario: el
//     prompt del agente y la historia se ignoran (el pedido al modelo lo arma
//     BlackCode con el chat guardado).
//   - Un reintento no corre dos veces: ElevenLabs hace «al menos 3 intentos».
//     La clave del turno es la conversación más cuántos mensajes del usuario
//     trae el pedido; si ese turno ya existe, el pedido nuevo se cuelga de él
//     (recibe lo que ya salió y lo que siga).
//   - Un corte del otro lado (le hablaron encima) se avisa después de un
//     respiro: si en ese respiro llega el reintento del mismo turno, no se
//     cortó nada. Si llega el turno siguiente, el anterior se da por cortado
//     en el acto. Qué hacer con un turno cortado lo decide la interfaz (lo
//     frena si todavía no corrió ninguna tool).
//   - Colgar es una tool que tiene que pedir el «modelo»: con `end_call`
//     prendido en el agente, ElevenLabs la manda en `tools`. BlackCode la pide
//     cuando el agente usó su tool `hang_up` en el turno (lo decide él: en una
//     llamada no hay frase de cierre ni palabra clave, pedido de Fran del
//     29/11/2026) y cuando la sesión no es conocida.
//
// Lo que guarda: `_telefono`, un documento reservado (la interfaz no lo lee):
// { activo, llave (cifrada) }. Apagado de fábrica.
//
// `crear` es el servidor, sin Electron (tools/test-blackcode-telefono.mjs lo
// prueba con node pelado contra main/telefono-simulado.cjs). `wire` lo une con
// la app.

const http = require('node:http');
const crypto = require('node:crypto');

const DOC = '_telefono';
const PUERTO = 3840;
// (la doc de ElevenLabs no aclara si le agrega /chat/completions a la URL que
// se carga o la usa tal cual: se atienden las dos formas)
const RUTAS = new Set(['/eleven/v1/chat/completions', '/eleven/chat/completions', '/eleven/v1']);
const CUERPO_MAX = 512 * 1024;
const SESION_MS = 2 * 3600e3;    // una sesión que nadie cerró se olvida a las 2 h
const RESPIRO_MS = 1500;         // lo que se espera un reintento antes de dar un turno por cortado
const TURNO_TOPE_MS = 10 * 60e3; // un turno que nunca terminó se cierra solo
// Lo que se dice. ElevenLabs lo lee en voz alta con la voz del agente, que
// habla en castellano: por eso no va en inglés como la interfaz.
const NO_ATIENDE = 'Esta línea no atiende.';
const NO_PUDE = 'No pude contestarte eso.';
// Un turno que lleva ESPERA_MS sin decir nada dice una de estas (hasta tres por
// turno). ElevenLabs da un intento por fallado si no le llega nada nuevo en su
// plazo (`cascade_timeout_seconds`, 8 s desde el 30/11/2026), y al tercero corta
// la llamada: con GLM-5.3 Flash pasó a mitad de una respuesta, 20 s pensando
// después de leer una skill. Con esto nunca pasan 8 s callado.
const ESPERA_MS = 6000;
const ESPERAS = ['Sigo con esto.', 'Ya casi.', 'Un toque más.'];
// Lo que se le dice al agente en un turno que vino de la llamada.
const PHONE_NOTE = '[Voice call] The user is talking to you out loud in a live voice call: what they said was transcribed automatically (it may have small mistakes), and everything you write is read aloud by a text-to-speech voice as it arrives. Answer in the language the user spoke, in one to three short plain sentences, the way you would say it: no markdown, no lists, no code, no URLs, no emoji; write numbers, units and abbreviations the way they are said. The tools of connected services (MCP servers, like the home controls) work as usual: use them when asked. Your other tools can only read in a call: you cannot change files or run commands on the PC. Do not bring that up on your own; only if the user asks for one of those, tell them it has to be done from BlackCode on the PC. Before a tool that may take a while, say a few words, so the call is not silent. What you said in earlier turns of this call was based on the results you saw then: the record of earlier tools shows only the start of each result, and a detail missing from it is not a reason to doubt what you said. Do not take back or "correct" something you said earlier unless a new result in this turn contradicts it. When the user says goodbye or the conversation is over, call hang_up and say one short goodbye: only once, before or after calling it, not both.';

/** Compara dos secretos en tiempo constante (también si miden distinto). */
function igual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const h = (x) => crypto.createHash('sha256').update(x).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}
const nuevaClave = () => crypto.randomBytes(24).toString('base64url');
/** El texto de un mensaje de OpenAI: un string, o una lista de partes. */
function textoDe(m) {
  if (typeof m?.content === 'string') return m.content;
  if (Array.isArray(m?.content)) return m.content.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
  return '';
}
/** ¿El pedido ofrece la tool de colgar? */
const ofreceColgar = (tools) => Array.isArray(tools) && tools.some((t) => (t?.function?.name ?? t?.name) === 'end_call');

/**
 * El servidor del custom LLM.
 * @param {object} o
 * @param {Function} o.config   () → { llave: string | null, puerto: number }
 * @param {Function} o.alTurno  ({ id, conversacion, agente, texto, n }) un turno nuevo para el agente
 * @param {Function} o.alCortado ({ id }) del otro lado dejaron de escuchar un turno que no terminó
 */
function crear({ config, alTurno = () => {}, alCortado = () => {}, alMedir = () => {}, host = '127.0.0.1', respiroMs = RESPIRO_MS, esperaMs = ESPERA_MS, ahora = Date.now } = {}) {
  const sesiones = new Map(); // conversación → { clave, agente, nace, turnos: Map(n → turno) }
  const porId = new Map();    // id del turno → turno
  const e = { escuchando: false, puerto: 0, error: '', pedidos: 0, rechazados: 0, turnos: 0 };
  let servidor = null;
  let serie = 0;

  // ---------- Las sesiones ----------
  /** Abre una sesión (la llamada que BlackCode va a arrancar). → { conversacion, clave } */
  function abrirSesion({ conversacion, agente = '' } = {}) {
    const id = String(conversacion ?? '').trim();
    if (!id || id.length > 200) throw new Error('[telefono] la sesión necesita el id de la conversación');
    const s = { clave: nuevaClave(), agente: String(agente ?? ''), nace: ahora(), turnos: new Map() };
    sesiones.set(id, s);
    return { conversacion: id, clave: s.clave };
  }
  function cerrarSesion(conversacion) {
    const s = sesiones.get(String(conversacion ?? ''));
    if (!s) return false;
    sesiones.delete(String(conversacion));
    // (lo que quedaba corriendo ya no lo escucha nadie)
    for (const t of s.turnos.values()) if (!t.fin) { cortar(t); terminar(t, {}); }
    return true;
  }
  const vigente = (conversacion) => {
    const s = sesiones.get(conversacion);
    if (s && ahora() - s.nace > SESION_MS) { cerrarSesion(conversacion); return null; }
    return s ?? null;
  };

  // ---------- SSE en el formato de OpenAI ----------
  const trozo = (res, delta, finish = null) => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify({ id: res._idChunk, object: 'chat.completion.chunk', created: Math.floor(ahora() / 1000), model: 'blackcode', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  };
  function decir(res, texto) {
    if (!texto) return;
    trozo(res, res._dijo ? { content: texto } : { role: 'assistant', content: texto });
    res._dijo = true;
  }
  function cerrarRespuesta(res, { colgar = false } = {}) {
    if (res.writableEnded) return;
    if (colgar && res._colgable) {
      // (lo pide el «modelo», en el formato de OpenAI: ElevenLabs corre la tool y cuelga)
      trozo(res, { ...(res._dijo ? {} : { role: 'assistant' }), tool_calls: [{ index: 0, id: `call_${nuevaClave().slice(0, 12)}`, type: 'function', function: { name: 'end_call', arguments: JSON.stringify({ reason: 'The user said goodbye.' }) } }] });
      trozo(res, {}, 'tool_calls');
    } else {
      trozo(res, {}, 'stop');
    }
    res.end('data: [DONE]\n\n');
  }
  const abrirSSE = (res, cuerpo) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res._idChunk = `chatcmpl-${nuevaClave().slice(0, 16)}`;
    res._colgable = ofreceColgar(cuerpo?.tools);
    res.flushHeaders?.();
  };
  const json = (res, codigo, cuerpo) => {
    res.writeHead(codigo, { 'content-type': 'application/json' });
    res.end(JSON.stringify(cuerpo));
  };
  // Un rechazo antes de leer el cuerpo: sale la respuesta y se cierra la
  // conexión. Con `requestTimeout = 0`, alguien sin llave podía dejar el
  // socket abierto goteando el cuerpo para siempre (auditoría del 02/12/2026).
  const rechazar = (req, res, codigo, cuerpo) => {
    res.writeHead(codigo, { 'content-type': 'application/json', connection: 'close' });
    res.end(JSON.stringify(cuerpo));
    const corte = setTimeout(() => req.destroy(), 1000);
    corte.unref?.();
  };

  // ---------- Los turnos ----------
  function nuevoTurno(s, conversacion, n, texto) {
    // (`nace`, `intentos`, `marcas`, `primerTramo`: los tiempos del turno, ver medir)
    // (`ultimo`, `esperas`, `vigia`: el relleno de un turno callado, ver vigilar)
    const t = { id: `t${++serie}-${nuevaClave().slice(0, 6)}`, conversacion, n, texto, tramos: [], fin: null, oyentes: new Set(), cortado: false, reloj: null, respiro: null, nace: ahora(), intentos: 1, marcas: [], primerTramo: null, ultimo: ahora(), esperas: 0, vigia: null };
    s.turnos.set(n, t);
    porId.set(t.id, t);
    t.reloj = setTimeout(() => { if (!t.fin) { decir1(t, NO_PUDE); terminar(t, {}); } }, TURNO_TOPE_MS);
    t.reloj.unref?.();
    t.vigia = setInterval(() => vigilar(t), Math.max(50, Math.min(500, esperaMs / 4)));
    t.vigia.unref?.();
    e.turnos++;
    return t;
  }
  const decir1 = (t, texto) => {
    if (t.primerTramo == null) t.primerTramo = ahora() - t.nace;
    t.ultimo = ahora();
    t.tramos.push(texto);
    for (const res of t.oyentes) decir(res, texto);
  };
  // El turno lleva esperaMs sin decir nada (ni el modelo ni un relleno): dice
  // una de ESPERAS. Si lo último quedó a mitad de una oración, la corta con
  // puntos suspensivos antes, para que no se pegue. Uno cortado no rellena.
  function vigilar(t) {
    if (t.fin || t.cortado) { clearInterval(t.vigia); return; }
    if (ahora() - t.ultimo < esperaMs || t.esperas >= ESPERAS.length) return;
    const antes = t.tramos.join('');
    const pegado = antes && !/[.!?…:;]\s*$/.test(antes);
    const frase = ESPERAS[t.esperas++];
    marcar(t, 'espera');
    decir1(t, `${pegado ? '… ' : antes && !/\s$/.test(antes) ? ' ' : ''}${frase} `);
  }
  // Los tiempos de un turno, en ms desde que llegó el primer pedido de ElevenLabs:
  // sus reintentos, lo que marca la interfaz (cuándo salió al modelo, su primer
  // texto, cada tool y su fin, el relleno) y el primer pedazo que se le mandó.
  // Sin el texto de nadie: solo tiempos y nombres de tools.
  const marcar = (t, que) => { if (t.marcas.length < 200) t.marcas.push([String(que).slice(0, 80), ahora() - t.nace]); };
  function medir(t) {
    try {
      alMedir({ cuando: new Date(t.nace).toISOString(), conversacion: t.conversacion, turno: t.n, intentos: t.intentos, primerTramo: t.primerTramo, fin: ahora() - t.nace, cortado: t.cortado, colgar: t.fin?.colgar === true, marcas: t.marcas });
    } catch (err) { console.warn('[telefono]', err?.message ?? err); }
  }
  function terminar(t, { colgar = false } = {}) {
    if (t.fin) return;
    t.fin = { colgar: colgar === true };
    clearTimeout(t.reloj);
    clearTimeout(t.respiro);
    clearInterval(t.vigia);
    for (const res of t.oyentes) cerrarRespuesta(res, t.fin);
    t.oyentes.clear();
    medir(t);
    // (se olvida al rato: un reintento tardío todavía lo encuentra)
    setTimeout(() => porId.delete(t.id), 60e3).unref?.();
  }
  function cortar(t) {
    clearTimeout(t.respiro);
    if (t.fin || t.cortado) return;
    t.cortado = true;
    marcar(t, 'cortado');
    try { alCortado({ id: t.id }); } catch { /* idem */ }
  }
  /** Un pedido escucha un turno: recibe lo que ya salió y lo que siga. */
  function colgarDe(t, req, res) {
    for (const x of t.tramos) decir(res, x);
    if (t.fin) { cerrarRespuesta(res, t.fin); return; }
    clearTimeout(t.respiro);
    t.oyentes.add(res);
    res.on('close', () => {
      if (!t.oyentes.delete(res) || t.fin || t.oyentes.size) return;
      // nadie más lo escucha: ¿un corte, o el reintento viene en camino?
      t.respiro = setTimeout(() => { if (!t.oyentes.size) cortar(t); }, respiroMs);
      t.respiro.unref?.();
    });
  }

  // ---------- El pedido ----------
  /** El cuerpo entero, juntado en bytes (una ñ partida entre dos pedazos
   *  llegaba como «��» cuando se juntaba como texto), con tope.
   *  → { texto } | { grande: true } | null si se cortó. */
  function leerCuerpo(req) {
    return new Promise((resolve) => {
      const partes = [];
      let largo = 0;
      let grande = false;
      req.on('data', (parte) => {
        if (grande) return;
        largo += parte.length;
        if (largo > CUERPO_MAX) { grande = true; partes.length = 0; resolve({ grande: true }); return; }
        partes.push(Buffer.from(parte));
      });
      req.on('end', () => { if (!grande) resolve({ texto: Buffer.concat(partes).toString('utf8') }); });
      req.on('error', () => resolve(null));
      req.on('aborted', () => resolve(null));
    });
  }

  async function atender(req, res) {
    e.pedidos++;
    const url = new URL(req.url ?? '/', 'http://x');
    if (req.method !== 'POST' || !RUTAS.has(url.pathname)) { rechazar(req, res, 404, { error: { message: 'Not found.' } }); return; }
    const llave = config().llave;
    if (!llave) { rechazar(req, res, 503, { error: { message: 'This endpoint is not set up.' } }); return; }
    const bearer = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ''))?.[1]?.trim() ?? '';
    if (!igual(bearer, llave)) { e.rechazados++; rechazar(req, res, 401, { error: { message: 'Wrong key.' } }); return; }
    // el cuerpo, con tope
    const leido = await leerCuerpo(req);
    if (!leido) return;
    if (leido.grande) {
      // (antes se destruía el pedido en el acto y el 413 nunca llegaba: ElevenLabs
      // reintentaba; ahora sale la respuesta y después se cierra; auditoría del 02/12/2026)
      rechazar(req, res, 413, { error: { message: 'The request is too big.' } });
      return;
    }
    const crudo = leido.texto;
    let cuerpo;
    try { cuerpo = JSON.parse(crudo); } catch { json(res, 400, { error: { message: 'The body is not JSON.' } }); return; }
    if (cuerpo?.stream !== true) { json(res, 400, { error: { message: 'Only streaming requests are served.' } }); return; }
    abrirSSE(res, cuerpo);

    // ¿una sesión que abrió BlackCode, con su clave?
    const extra = cuerpo.elevenlabs_extra_body && typeof cuerpo.elevenlabs_extra_body === 'object' ? cuerpo.elevenlabs_extra_body : {};
    const conversacion = String(extra.conversation_id ?? '');
    const s = conversacion ? vigente(conversacion) : null;
    if (!s || !igual(String(extra.session_key ?? ''), s.clave)) {
      e.rechazados++;
      decir(res, NO_ATIENDE);
      cerrarRespuesta(res, { colgar: true });
      return;
    }
    const delUsuario = (Array.isArray(cuerpo.messages) ? cuerpo.messages : []).filter((m) => m?.role === 'user');
    const n = delUsuario.length;
    const texto = textoDe(delUsuario.at(-1)).trim();
    if (!n || !texto) { cerrarRespuesta(res); return; }
    // ¿un reintento de un turno que ya existe? (con el mismo texto: si ElevenLabs
    // lo manda de nuevo con la frase completada, es un turno nuevo, no la
    // respuesta vieja; auditoría del 02/12/2026)
    const ya = s.turnos.get(n);
    if (ya && ya.texto === texto) { ya.intentos++; marcar(ya, 'reintento'); colgarDe(ya, req, res); return; }
    if (ya && !ya.fin) cortar(ya);
    // llegó el turno siguiente: los de antes que siguen corriendo se cortaron
    for (const t of s.turnos.values()) if (t.n < n && !t.fin) cortar(t);
    const t = nuevoTurno(s, conversacion, n, texto);
    colgarDe(t, req, res);
    try { alTurno({ id: t.id, conversacion, agente: s.agente, texto, n }); } catch (err) { console.warn('[telefono]', err?.message ?? err); decir1(t, NO_PUDE); terminar(t, {}); }
  }

  // ---------- Lo que manda la interfaz ----------
  /** Un pedazo de la respuesta de un turno. */
  function tramo(id, texto) {
    const t = porId.get(String(id ?? ''));
    if (!t || t.fin || typeof texto !== 'string' || !texto) return false;
    decir1(t, texto);
    return true;
  }
  /** Una marca de tiempo del turno, desde la interfaz (ver medir). */
  function marca(id, que) {
    const t = porId.get(String(id ?? ''));
    if (!t || typeof que !== 'string' || !que) return false;
    marcar(t, que);
    return true;
  }
  /** El turno terminó (`colgar`: que ElevenLabs corte la llamada). */
  function fin(id, { colgar = false, texto = '' } = {}) {
    const t = porId.get(String(id ?? ''));
    if (!t || t.fin) return false;
    if (texto) decir1(t, texto);
    terminar(t, { colgar });
    return true;
  }

  // ---------- Prender y apagar ----------
  function escuchar() {
    if (servidor) return Promise.resolve({ puerto: e.puerto });
    return new Promise((resolve) => {
      const srv = http.createServer((req, res) => { atender(req, res).catch((err) => { console.warn('[telefono]', err?.message ?? err); if (!res.headersSent) json(res, 500, { error: { message: 'Something failed.' } }); else res.end(); }); });
      // (una llamada de voz deja la conexión abierta mientras el agente piensa)
      srv.requestTimeout = 0;
      srv.headersTimeout = 15000;
      srv.on('error', (err) => {
        e.error = err?.code === 'EADDRINUSE' ? `Port ${config().puerto} is already in use.` : String(err?.message ?? err);
        e.escuchando = false;
        servidor = null;
        resolve({ puerto: 0, error: e.error });
      });
      srv.listen(config().puerto, host, () => {
        servidor = srv;
        Object.assign(e, { escuchando: true, puerto: srv.address().port, error: '' });
        resolve({ puerto: e.puerto });
      });
    });
  }
  function parar() {
    for (const c of [...sesiones.keys()]) cerrarSesion(c);
    const srv = servidor;
    servidor = null;
    Object.assign(e, { escuchando: false, puerto: 0 });
    if (!srv) return Promise.resolve();
    return new Promise((r) => { srv.close(() => r()); srv.closeAllConnections?.(); });
  }

  /** La última vez que esa sesión tuvo algo (abrirse o un turno), o null si no existe. */
  function actividad(conversacion) {
    const s = sesiones.get(String(conversacion ?? ''));
    if (!s) return null;
    let ultima = s.nace;
    for (const t of s.turnos.values()) ultima = Math.max(ultima, t.nace ?? 0, t.ultimo ?? 0, t.fin ?? 0);
    return ultima;
  }

  return { escuchar, parar, abrirSesion, cerrarSesion, actividad, tramo, marca, fin, estado: () => ({ ...e, sesiones: sesiones.size }) };
}

// ---------- La app ----------
// Lo que la etapa 2 suma acá (zac-telefono.md): la llamada desde BlackCode
// (main/llamada.cjs, por WebSocket con ElevenLabs), Funnel (main/funnel.cjs) y
// lo que necesita la tarjeta «Voice call» de Settings › Integrations. El
// documento `_telefono` guarda { activo, llave (cifrada), agenteEl, funnel }.
// La llave del endpoint nunca llega a la interfaz: «Copy key» la pone en el
// portapapeles desde acá, para pegarla en ElevenLabs como secreto.
const AGENTE_EL = /^agent_[A-Za-z0-9]{8,64}$/;
// (los ids de modelo de Venice traen mayúsculas, guiones bajos o barras; los de
// OpenRouter, «fabricante/modelo», a veces con «:free» o con «~» adelante)
const MODELO = /^[A-Za-z0-9~][A-Za-z0-9._:/~-]{0,119}$/;
const PROVEEDOR = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * @param rad      el núcleo (store, handle, send)
 * @param o.cifrar / o.descifrar  safeStorage (los de chat.cjs)
 * @param o.taller el taller del humo (datos y proveedor de mentira): el puerto lo elige el sistema,
 *                 ElevenLabs y Tailscale son de mentira
 * @param o.voz    lo que devuelve voz.wire: durante una llamada, el Echo y la webcam no mandan frases
 * @param o.llaveElevenlabs () → la llave de ElevenLabs de Settings › Providers
 */
function wire(rad, { cifrar, descifrar, taller = null, voz = null, llaveElevenlabs = () => null, electron = require('electron'), funnelFalso = null }) {
  const leer = () => { const d = rad.store.read(DOC); return d && typeof d === 'object' ? d : {}; };
  const escribir = (d) => rad.store.write(DOC, d);
  const laLlave = () => { const d = leer(); return typeof d.llave === 'string' && d.llave ? descifrar(d.llave) : null; };
  // (el agente de la llamada es el de la voz: Settings › Voice)
  const agenteDeVoz = () => { const v = rad.store.read('_voz'); return typeof v?.agente === 'string' ? v.agente : ''; };
  // El modelo de las llamadas ('' = el del agente), con su proveedor. Hasta la
  // 1.32.4 era solo un id de Anthropic: con Zac en Venice (30/11/2026) la
  // llamada seguía yendo a Anthropic. Lo guardado sin proveedor es de Anthropic.
  const modeloLlamada = () => { const m = leer().modeloLlamada; return typeof m === 'string' && MODELO.test(m) ? m : ''; };
  const proveedorLlamada = () => { const p = leer().proveedorLlamada; return modeloLlamada() ? (typeof p === 'string' && PROVEEDOR.test(p) ? p : 'anthropic') : ''; };

  const tel = crear({
    config: () => ({ llave: laLlave(), puerto: taller ? 0 : PUERTO }),
    // (con el modelo de las llamadas, si se eligió uno: Settings › Calls)
    alTurno: (t) => rad.send('telefono:turno', { ...t, modelo: modeloLlamada(), proveedor: proveedorLlamada() }),
    alCortado: (t) => rad.send('telefono:cortado', t),
    // Los tiempos de cada turno, una línea JSON por turno, al lado de los datos
    // (solo tiempos y nombres de tools, sin nada de lo dicho). Pasado 1 MB, el
    // archivo viejo queda como .1 y se empieza otro.
    alMedir: (m) => {
      const fs = require('node:fs');
      const path = require('node:path');
      const archivo = path.join(rad.store.dir, 'llamadas-tiempos.jsonl');
      try { if (fs.statSync(archivo).size > 1024 * 1024) fs.renameSync(archivo, `${archivo}.1`); } catch { /* todavía no existe */ }
      fs.promises.appendFile(archivo, `${JSON.stringify(m)}\n`).catch((err) => console.warn('[telefono]', err?.message ?? err));
    },
  });

  // ---------- Funnel ----------
  // (funnelFalso: el test del cableado, en el modo de verdad sin tocar el Tailscale de la PC)
  const tsFalso = taller ? require('./funnel.cjs').deMentira() : funnelFalso;
  const funnel = require('./funnel.cjs').crear({ ...(tsFalso ? { correr: tsFalso.correr, soltar: tsFalso.soltar } : {}), destino: `http://127.0.0.1:${PUERTO}/eleven` });
  let fun = { disponible: false, activo: false, host: '', url: '', error: '' };
  let funError = '';

  // ---------- ElevenLabs (de mentira en el humo) ----------
  const LLAVE_EL_FALSA = 'sk_smoke_elevenlabs';
  let elFalso = null;
  let baseEl = process.env.ELEVENLABS_BASE_URL || require('./llamada.cjs').API;
  if (taller) {
    elFalso = require('./llamada-simulado.cjs').crear({
      llave: LLAVE_EL_FALSA,
      // (acepta el agente de ElevenLabs con el que se está llamando)
      agente: () => ultimoAgenteEl,
      endpoint: () => ({ base: `http://127.0.0.1:${tel.estado().puerto}`, llave: laLlave() }),
    });
  }
  const listoEl = elFalso ? elFalso.escuchar().then((b) => { baseEl = b; }) : Promise.resolve();

  // ---------- La llamada ----------
  let ultimoAgenteEl = '';
  let sesion = null; // { conversacion, clave } de la llamada en curso
  const ll = require('./llamada.cjs').crear({
    base: () => baseEl,
    llave: () => (taller ? LLAVE_EL_FALSA : llaveElevenlabs()),
    alEvento: (tipo, d) => {
      if (tipo === 'audio') rad.send('voz:audio', d);
      else if (tipo === 'callar') rad.send('voz:callar', {});
      else if (tipo === 'estado') {
        if (d.fase === 'off' || d.fase === 'error') terminarLlamada();
        rad.send('llamada:evento', vistaLlamada());
      } else rad.send('llamada:evento', { ...vistaLlamada(), [tipo]: d.texto ?? '' });
    },
  });
  function terminarLlamada() {
    if (sesion) { tel.cerrarSesion(sesion.conversacion); sesion = null; }
    voz?.enLlamada?.(false);
  }
  const vistaLlamada = () => { const s = ll.estado(); return { fase: s.fase, error: s.error, conversacion: s.conversacion }; };

  // El atajo de las llamadas (abajo): registrado solo con Calls prendido, y si
  // otro programa ya lo tiene, Settings lo dice (auditoría del 02/12/2026).
  const ATAJO = 'Control+Alt+C';
  let atajoTomado = false;
  let atajoOcupado = false;
  let appLista = false;
  const vista = () => {
    const d = leer();
    const s = tel.estado();
    return {
      activo: d.activo === true, hayLlave: typeof d.llave === 'string' && d.llave.length > 0, escuchando: s.escuchando, puerto: s.puerto, error: s.error, sesiones: s.sesiones,
      agenteEl: typeof d.agenteEl === 'string' ? d.agenteEl : '',
      modeloLlamada: modeloLlamada(),
      proveedorLlamada: proveedorLlamada(),
      funnel: { quiere: d.funnel === true, activo: fun.activo, url: fun.url, disponible: fun.disponible, error: funError || (d.funnel === true && !fun.activo ? fun.error : '') },
      hayLlaveEl: Boolean(taller ? LLAVE_EL_FALSA : llaveElevenlabs()),
      llamada: vistaLlamada(),
      atajo: taller ? (d.activo === true ? 'ok' : 'off') : atajoTomado ? 'ok' : atajoOcupado ? 'ocupado' : 'off',
    };
  };
  const avisar = () => rad.send('telefono:estado', vista());
  async function aplicar() {
    const d = leer();
    if (d.activo === true && laLlave()) await tel.escuchar();
    else { ll.colgar(); await tel.parar(); }
    await acomodarFunnel();
    acomodarAtajo();
    return vista();
  }
  // Funnel publicado solo mientras Calls está prendido: con Calls apagado (o la
  // app cerrada) nadie escucha en el puerto, y si otro programa lo tomaba
  // quedaba en internet. Al volver, se publica de nuevo si se lo quería
  // (auditoría del 02/12/2026).
  async function acomodarFunnel() {
    const d = leer();
    const quiere = d.funnel === true && d.activo === true;
    if (quiere && !fun.activo && fun.disponible) { fun = await funnel.prender(); funError = fun.error || ''; }
    else if (!quiere && fun.activo) fun = await funnel.apagar();
  }
  async function mirarFunnel() {
    fun = await funnel.estado().catch((err) => ({ disponible: false, activo: false, host: '', url: '', error: String(err?.message ?? err) }));
    return fun;
  }
  // Lo que dice `fun` puede ser viejo: la app que se cierra apaga Funnel sin
  // esperar (apagarYa), y si esta arrancó antes de que eso llegara (un reinicio
  // por actualización), lo vio prendido, no lo tocó, y quedó apagado con la
  // tarjeta diciendo «Public at». Pasó el 02/12/2026: ElevenLabs recibía «502
  // Upstream TLS handshake failed» y cada llamada se caía al primer turno. Por
  // eso se mira de verdad antes de cada llamada y un rato después de arrancar.
  async function asegurarFunnel() {
    await mirarFunnel();
    await acomodarFunnel();
    avisar();
  }

  rad.handle('telefono:estado', vista);
  rad.handle('telefono:tramo', (x) => tel.tramo(x?.turno, x?.texto));
  rad.handle('telefono:marca', (x) => tel.marca(x?.turno, x?.que));
  rad.handle('telefono:fin', (x) => tel.fin(x?.turno, { colgar: x?.colgar === true, texto: typeof x?.texto === 'string' ? x.texto : '' }));

  // ---------- Settings ----------
  rad.handle('telefono:guardar', async (cambio) => {
    const c = cambio && typeof cambio === 'object' ? cambio : {};
    const d = leer();
    if (typeof c.agenteEl === 'string') {
      const id = c.agenteEl.trim();
      if (id && !AGENTE_EL.test(id)) return { ...vista(), ok: false, error: 'That does not look like an ElevenLabs agent ID (it starts with agent_).' };
      d.agenteEl = id;
    }
    if (typeof c.modeloLlamada === 'string') {
      if (c.modeloLlamada && !MODELO.test(c.modeloLlamada)) return { ...vista(), ok: false, error: 'That is not a model.' };
      // (sin proveedor, como lo mandaba la 1.32.4, es de Anthropic)
      const prov = typeof c.proveedorLlamada === 'string' && c.proveedorLlamada ? c.proveedorLlamada : 'anthropic';
      if (c.modeloLlamada && !PROVEEDOR.test(prov)) return { ...vista(), ok: false, error: 'That is not a provider.' };
      d.modeloLlamada = c.modeloLlamada;
      d.proveedorLlamada = c.modeloLlamada ? prov : '';
    }
    if (typeof c.activo === 'boolean') {
      d.activo = c.activo;
      // (prender sin llave: se crea una, que después se copia a ElevenLabs)
      if (c.activo && !(typeof d.llave === 'string' && d.llave)) {
        const blob = cifrar(nuevaClave() + nuevaClave());
        if (!blob) return { ...vista(), ok: false, error: 'Windows could not encrypt the key, so it was not turned on.' };
        d.llave = blob;
      }
    }
    escribir(d);
    await aplicar();
    avisar();
    return { ok: true, ...vista() };
  });
  rad.handle('telefono:llave-nueva', async () => {
    const blob = cifrar(nuevaClave() + nuevaClave());
    if (!blob) return { ok: false, error: 'Windows could not encrypt the key.' };
    const d = leer();
    d.llave = blob;
    escribir(d);
    await aplicar();
    avisar();
    return { ok: true, ...vista() };
  });
  // La llave al portapapeles, para pegarla en ElevenLabs (en el humo, a la vista del guion y no al portapapeles de Fran)
  let copiada = null;
  rad.handle('telefono:copiar', async () => {
    const k = laLlave();
    if (!k) return false;
    if (taller) copiada = k;
    else await require('./portapapeles.cjs').copiarSecreto(electron.clipboard, k);
    return true;
  });
  rad.handle('telefono:copiar-url', () => {
    if (!fun.url) return false;
    if (taller) copiada = fun.url;
    else electron.clipboard.writeText(fun.url);
    return true;
  });
  rad.handle('telefono:funnel', async (si) => {
    const d = leer();
    d.funnel = si === true;
    escribir(d);
    funError = '';
    // (con Calls apagado queda anotado y se publica al prenderlo)
    if (si === true && d.activo !== true) { avisar(); return { ok: true, ...vista() }; }
    const r = si === true ? await funnel.prender() : await funnel.apagar();
    fun = r;
    if (r.error) funError = r.error;
    avisar();
    return { ok: !r.error, ...vista() };
  });
  // (lo pide Settings al abrirse: mira de verdad y, si se lo quería y no está, lo vuelve a publicar)
  rad.handle('telefono:mirar-funnel', async () => { await asegurarFunnel(); return vista(); });

  // ---------- La llamada ----------
  // Se llama al agente ACTIVO (el elegido en el chat), con SU agente de
  // ElevenLabs (Fran, 29/11/2026): lo manda la interfaz, que es la dueña de los
  // agentes. El que no tiene uno no llega acá: la interfaz dice que no se lo
  // puede llamar.
  rad.handle('llamada:empezar', async (pedido) => {
    const d = leer();
    if (!(d.activo === true && tel.estado().escuchando)) return { ok: false, error: 'Turn on calls in Settings › Calls first.' };
    const agente = typeof pedido?.agente === 'string' ? pedido.agente.slice(0, 80) : '';
    const agenteEl = typeof pedido?.agenteEl === 'string' ? pedido.agenteEl.trim() : '';
    if (!AGENTE_EL.test(agenteEl)) return { ok: false, error: 'That agent can’t take calls: it has no ElevenLabs agent.' };
    if (remota) return { ok: false, error: 'There is a call on the phone right now.' };
    await asegurarFunnel().catch(() => {});
    await listoEl;
    terminarLlamada();
    const id = `bc-${nuevaClave().slice(0, 16)}`;
    sesion = tel.abrirSesion({ conversacion: id, agente });
    voz?.enLlamada?.(true);
    ultimoAgenteEl = agenteEl;
    const r = await ll.empezar({ agente: agenteEl, sesion: sesion.conversacion, clave: sesion.clave });
    if (!r.ok) terminarLlamada();
    rad.send('llamada:evento', vistaLlamada());
    return { ...r, ...vistaLlamada() };
  });
  rad.handle('llamada:audio', (pcm) => ll.audio(Buffer.from(pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm ?? []))));
  rad.handle('llamada:colgar', () => { ll.colgar(); terminarLlamada(); rad.send('llamada:evento', vistaLlamada()); return true; });
  rad.handle('llamada:estado', vistaLlamada);

  // ---------- La llamada desde el celu (BlackCode Mobile) ----------
  // El celu se conecta DIRECTO con ElevenLabs (el audio no pasa por la PC): la
  // PC le da la URL firmada (con la llave de ElevenLabs, que no sale de acá) y
  // le abre la sesión del endpoint, con su clave de un solo uso, que el celu
  // manda en el cuerpo extra. Mientras dura, la voz de la PC queda en pausa
  // como en una llamada de la PC, y no se puede llamar desde la PC. Si el celu
  // se va sin avisar, se cierra sola pasado el tope de una llamada (10 min en
  // el agente) con margen.
  const REMOTA_TOPE_MS = 12 * 60e3;
  // …y una sin ningún turno en este rato se puede reemplazar por una nueva
  const REMOTA_QUIETA_MS = 90e3;
  let remota = null; // { conversacion, reloj }
  const terminarRemota = () => {
    if (!remota) return false;
    clearTimeout(remota.reloj);
    tel.cerrarSesion(remota.conversacion);
    remota = null;
    voz?.enLlamada?.(false);
    rad.send('llamada:remota', { activa: false });
    return true;
  };
  rad.handle('llamada:remota', async (pedido) => {
    const d = leer();
    if (!(d.activo === true && tel.estado().escuchando)) return { ok: false, error: 'Turn on calls in Settings › Calls on the PC first.' };
    if (ll.estado().fase === 'on' || ll.estado().fase === 'connecting') return { ok: false, error: 'There is a call on the PC right now.' };
    const agente = typeof pedido?.agente === 'string' ? pedido.agente.slice(0, 80) : '';
    const agenteEl = typeof pedido?.agenteEl === 'string' ? pedido.agenteEl.trim() : '';
    if (!AGENTE_EL.test(agenteEl)) return { ok: false, error: 'That agent can’t take calls: it has no ElevenLabs agent.' };
    await asegurarFunnel().catch(() => {});
    await listoEl;
    // Otro celu (o este, antes) ya está en una llamada: no se la corta. Solo
    // si quedó quieta un rato (el celu se fue sin avisar) se la da por
    // terminada; antes un segundo celu cortaba al primero (auditoría del 02/12/2026).
    if (remota) {
      const ultima = tel.actividad(remota.conversacion) ?? 0;
      if (Date.now() - ultima < REMOTA_QUIETA_MS) return { ok: false, error: 'There is a call from a phone right now. End it there first.' };
      terminarRemota();
    }
    ultimoAgenteEl = agenteEl;
    const u = await ll.urlFirmada({ agente: agenteEl });
    if (!u.ok) return { ok: false, error: u.error };
    const id = `bc-${nuevaClave().slice(0, 16)}`;
    const s = tel.abrirSesion({ conversacion: id, agente });
    remota = { conversacion: id, reloj: setTimeout(terminarRemota, REMOTA_TOPE_MS) };
    remota.reloj.unref?.();
    voz?.enLlamada?.(true);
    rad.send('llamada:remota', { activa: true });
    return { ok: true, url: u.url, conversacion: id, clave: s.clave };
  });
  // (con el id de la llamada que corta: un celu no corta la de otro)
  rad.handle('llamada:remota-fin', (conversacion) => {
    if (typeof conversacion === 'string' && conversacion && remota && conversacion !== remota.conversacion) return { ok: false };
    return { ok: terminarRemota() };
  });
  rad.handle('llamada:remota-estado', () => ({ activa: Boolean(remota) }));

  // Ctrl+Alt+C, desde cualquier lado: llama al agente activo si no hay llamada,
  // corta si la hay (elegido por Fran el 29/11/2026; Ctrl+Alt+B es mostrar la
  // app y Ctrl+Alt+V la voz). El micrófono lo abre la interfaz, así que el
  // atajo solo le avisa. En el humo no se registra: el guion lo dispara por
  // `llamada:atajo`.
  const alAtajo = () => rad.send('llamada:atajo', {});
  if (taller) rad.handle('llamada:atajo', () => { alAtajo(); return true; });
  function acomodarAtajo() {
    if (taller || !appLista) return;
    const quiere = leer().activo === true;
    if (quiere && !atajoTomado) {
      try { atajoTomado = electron.globalShortcut.register(ATAJO, alAtajo) === true; } catch { atajoTomado = false; }
      atajoOcupado = !atajoTomado;
    } else if (!quiere) {
      if (atajoTomado) { try { electron.globalShortcut.unregister(ATAJO); } catch { /* ya */ } }
      atajoTomado = false;
      atajoOcupado = false;
    }
  }
  electron.app.on('will-quit', () => { if (atajoTomado) { try { electron.globalShortcut.unregister(ATAJO); } catch { /* ya */ } } });

  // En el humo: lo que en la vida real hacen ElevenLabs y Tailscale, y un
  // ElevenLabs de mentira que le pide respuestas al endpoint de verdad, por HTTP.
  if (taller) {
    const simulado = require('./telefono-simulado.cjs');
    rad.handle('telefono:simular', async (q) => {
      const que = String(q?.que ?? '');
      if (que === 'prender') {
        const llave = nuevaClave() + nuevaClave();
        const d = leer();
        d.activo = true;
        d.llave = cifrar(llave);
        escribir(d);
        await aplicar();
        avisar();
        return { ...vista(), llave };
      }
      if (que === 'apagar') { const d = leer(); d.activo = false; escribir(d); await aplicar(); avisar(); return vista(); }
      if (que === 'abrir') return tel.abrirSesion({ conversacion: String(q.conversacion ?? `conv_${nuevaClave().slice(0, 10)}`), agente: typeof q.agente === 'string' ? q.agente : agenteDeVoz() });
      if (que === 'cerrar') return { ok: tel.cerrarSesion(q.conversacion) };
      if (que === 'pedir') {
        const s = tel.estado();
        if (!s.escuchando) return { error: 'not listening' };
        return simulado.pedir({ base: `http://127.0.0.1:${s.puerto}`, ...q });
      }
      if (que === 'copiada') { const c = copiada; copiada = null; return c; }
      if (que === 'llave') return laLlave();
      // (`borrar`: Funnel desaparece por fuera de la app, como cuando lo apagaba la que se cerraba)
      if (que === 'tailscale') { if (typeof q.permitido === 'boolean') tsFalso.permitir(q.permitido); if (q.borrar === true) for (const k of Object.keys(tsFalso.cfg)) delete tsFalso.cfg[k]; return { corridas: tsFalso.corridas.map((a) => a.join(' ')), cfg: tsFalso.cfg }; }
      return vista();
    });
    rad.handle('llamada:simular', async (q) => { await listoEl; return elFalso.simular(q && typeof q === 'object' ? q : {}); });
  }

  electron.app.on('before-quit', () => { ll.colgar(); tel.parar(); elFalso?.parar(); if (fun.activo) { funnel.apagarYa(); fun = { ...fun, activo: false }; } });
  // (recién con la app lista: antes, safeStorage no descifra la llave)
  electron.app.whenReady().then(async () => {
    appLista = true; await aplicar(); await mirarFunnel(); await acomodarFunnel(); avisar();
    // (otra vez al rato: el apagado de la app que se cerró puede llegar después)
    for (const ms of [5000, 20000]) setTimeout(() => { asegurarFunnel().catch(() => {}); }, ms).unref?.();
  });
  return { tel, vista, agenteDeVoz };
}

module.exports = { crear, wire, igual, PHONE_NOTE, NO_ATIENDE, NO_PUDE, DOC, PUERTO, RESPIRO_MS };
