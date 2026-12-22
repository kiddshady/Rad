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
// { activo, llave (cifrada) }. Apagado de fábrica. Desde la etapa 3 (1.43.0)
// también qué puede HACER el agente en una llamada: `actuar` (el nivel de cada
// uno de los cuatro grupos de main/tools/llamada-politica.cjs: 'off', 'ask' o
// 'allow' desde la 1.44.0; todos 'off' de fábrica, y los booleanos de la
// 1.43.0 se leen como 'ask' y 'off') y `carpeta` (la de las llamadas; '' =
// <Documentos>\blackcode-space). Ver wire.
//
// Lo que la llamada dice sola, sin el modelo (1.44.0, después de las primeras
// llamadas de verdad de Fran: «a veces es mejor un buen silencio»): NADA al
// arrancar una tool (la frase de antes salía cuando la tool ya había
// terminado), y el relleno del vigía solo cuando el turno lleva ESPERA_MS
// callado, que es obligatorio (ver ESPERAS).
//
// `crear` es el servidor, sin Electron (tools/test-blackcode-telefono.mjs lo
// prueba con node pelado contra main/telefono-simulado.cjs). `wire` lo une con
// la app.

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// qué puede hacer el agente en una llamada: la nota, la vista de Settings y lo que lee chat.cjs
const politica = require('./tools/llamada-politica.cjs');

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
// Un turno que lleva ESPERA_MS sin decir nada dice una de estas, en orden, y
// cuando se acaban sigue con las de ESPERAS_LARGAS. ElevenLabs da un intento por fallado si no le llega nada nuevo en su
// plazo (`cascade_timeout_seconds`, 8 s desde el 30/11/2026), y al tercero corta
// la llamada: con GLM-5.3 Flash pasó a mitad de una respuesta, 20 s pensando
// después de leer una skill. Con esto nunca pasan 8 s callado. Es el ÚNICO
// relleno de la llamada desde la 1.44.0: el de «Dale, un segundo.» al arrancar
// cada tool (la interfaz) se fue, porque salía en el mismo milisegundo que la
// tool y la tool tardaba 0–450 ms (Fran pidió apagar las luces y oyó «un
// segundo» con las luces ya apagadas). Este solo habla tras 6 s de silencio.
const ESPERA_MS = 6000;
const ESPERAS = ['Sigo con esto.', 'Ya casi.', 'Un toque más.'];
// Un turno que sigue callado después de esas tres no se queda mudo: alterna
// estas dos cada ESPERA_MS hasta que el modelo hable o el turno termine. Hasta
// la 1.43.0 el vigía se callaba tras la tercera y no se notaba, porque la
// tarjeta de cada paso lo frenaba todo; con un grupo en «Allow» una cadena
// larga de tools (abrir una página, leerla, escribir, apretar) corre de un
// tirón sin que el modelo diga nada, y 8 s sin texto nuevo son un intento
// fallado para ElevenLabs. Sin promesas («ya casi»): solo que sigue.
const ESPERAS_LARGAS = ['Todavía estoy con esto.', 'Sigo con esto.'];
// …salvo la primera de un turno que todavía no dijo NADA (ni el modelo ni un
// relleno): arrancar con «Sigo con esto.» no tiene sentido si no se dijo con
// qué. Después siguen las de ESPERAS desde el principio (ver vigilar).
const ESPERA_PRIMERA = 'Dame un segundo.';
// Mientras una tarjeta de permiso espera en la pantalla de la PC (la interfaz
// lo avisa con `telefono:esperando`), el relleno es este y no «Ya casi.»: el
// turno no está pensando, está esperando un clic, y decir «ya casi» a alguien
// que tiene que aprobar algo lo confunde. Misma cadencia (ESPERA_MS, para que
// ElevenLabs no corte a los 8 s) y su propio contador, que vuelve a cero con
// cada tarjeta nueva: tres frases cubren los 20 s que dura una (ver chat.cjs).
const ESPERAS_PERMISO = ['Cuando puedas, está en la pantalla.', 'Sigo esperando el permiso.', 'Lo dejo unos segundos más.'];
// Lo que se le dice al agente en un turno que vino de la llamada. Va en tres
// pedazos porque el del medio cambia con lo que Fran prendió en Settings ›
// Calls (ver notaLlamada); con todo apagado es EXACTAMENTE la nota de antes de
// la etapa 3, y PHONE_NOTE la sigue exportando así (el humo y los tests la usan).
// Desde la 1.44.0 la nota ya no le pide decir algo antes de una tool: le pide
// lo contrario, que no anuncie («un momento», «a ver», «ya lo hago»), que
// llame a la tool de una y hable después, con el resultado. Lo que decía antes
// de la tool salía cuando la tool ya había corrido (las luces apagadas
// mientras decía «un momento»), y los silencios largos los llena el vigía.
const NOTA_ANTES = '[Voice call] The user is talking to you out loud in a live voice call: what they said was transcribed automatically (it may have small mistakes), and everything you write is read aloud by a text-to-speech voice as it arrives. Answer in the language the user spoke, in one to three short plain sentences, the way you would say it: no markdown, no lists, no code, no URLs, no emoji; write numbers, units and abbreviations the way they are said. The tools of connected services (MCP servers, like the home controls) work as usual: use them when asked.';
const NOTA_SOLO_LEE = 'Your other tools can only read in a call: you cannot change files or run commands on the PC. Do not bring that up on your own; only if the user asks for one of those, tell them it has to be done from BlackCode on the PC.';
const NOTA_DESPUES = 'Do not announce a tool (no "one moment", "let me see" or "I will do it now"): call it right away and speak after it, with the result in one short sentence. The call fills long silences on its own. What you said in earlier turns of this call was based on the results you saw then: the record of earlier tools shows only the start of each result, and a detail missing from it is not a reason to doubt what you said. Do not take back or "correct" something you said earlier unless a new result in this turn contradicts it. When the user says goodbye or the conversation is over, call hang_up and say one short goodbye: only once, before or after calling it, not both.';
const PHONE_NOTE = [NOTA_ANTES, NOTA_SOLO_LEE, NOTA_DESPUES].join(' ');
// Qué se le dice que puede cada grupo (en el orden de la política).
const PUEDE = { notas: 'write notes and memories', archivos: 'create and change files', comandos: 'run commands and code', escritorio: 'open files and links, and use the browser' };
// Las dos que muestran la tarjeta en cualquier nivel (SIEMPRE_PIDE), con el
// grupo del que dependen: solo se nombran si ese grupo se ofrece y, cuando se
// sabe qué tools tiene el agente, si tiene esa (nombrarle una tarjeta para algo
// que no puede hacer lo invita a ofrecerlo).
const SIEMPRE = [['archivos', 'fs_delete', 'moving a file to the Recycle Bin'], ['escritorio', 'browser_upload', 'uploading a file to a page']];
/**
 * La nota de un turno de llamada, según el nivel de cada grupo que el agente
 * puede usar de verdad (`actuar`: los niveles de llamada-politica.cjs, 'off'
 * para los que no tiene; un booleano viejo se lee como en normalizar) y la
 * carpeta de las llamadas. Corta a propósito: viaja entera en cada turno de la
 * llamada. Lo que agrega con algún grupo prendido son las reglas del plan del
 * 04/12/2026, porque la voz es un canal que se equivoca:
 *   - no adivinar una ruta que se oyó (la transcripción cambia nombres):
 *     buscarla primero, leyendo la carpeta;
 *   - decir el nombre exacto de lo que tocó (así Fran oye si entendió mal).
 *     Hasta la 1.43.0 era ANTES de actuar; desde la 1.44.0 va con el
 *     resultado, porque anunciar antes salía con la tool ya corrida;
 *   - lo nuevo va a la carpeta de las llamadas (ahí crear no pide tarjeta);
 *   - qué corre sin preguntar ('allow') y qué muestra la tarjeta en la PC
 *     ('ask', y siempre la papelera y subir un archivo). La tarjeta la anuncia
 *     la llamada sola («Te dejé el permiso en la pantalla.», la interfaz): el
 *     agente no la anuncia. Si no se aprobó o venció, no reintentar; y un «sí»
 *     dicho no la reemplaza.
 * Con solo notas no hay tarjeta ni rutas: esas reglas no van.
 */
function notaLlamada(actuar, carpeta = '', tools = null) {
  const a = politica.normalizar(actuar);
  // (con niveles, `a[g]` es siempre un texto, y 'off' también es verdadero: se compara)
  const si = politica.NOMBRES_GRUPOS.filter((g) => a[g] !== 'off');
  if (!si.length) return PHONE_NOTE;
  const no = politica.NOMBRES_GRUPOS.filter((g) => a[g] === 'off');
  const hayCarpeta = typeof carpeta === 'string' && carpeta !== '';
  const partes = [`In this call you can also: ${si.map((g) => PUEDE[g]).join('; ')}.`];
  if (no.length) partes.push(`Still not in a call: ${no.map((g) => PUEDE[g]).join('; ')}. Do not bring that up on your own; only if the user asks for one of those, tell them it has to be done from BlackCode on the PC.`);
  if (si.some((g) => g !== 'notas')) {
    partes.push('Never guess a path you heard (the transcription gets names wrong): find it first by listing the folder. When you give the result, say the exact name of the file or folder.');
    if ((a.archivos !== 'off' || a.comandos !== 'off') && hayCarpeta) partes.push(`Create new files in the call folder, ${carpeta} (your working folder).`);
    // (notas no entra en ninguna de las dos listas: nunca pidió tarjeta)
    const solas = si.filter((g) => g !== 'notas' && a[g] === 'allow');
    const preguntan = si.filter((g) => a[g] === 'ask');
    const siempre = SIEMPRE.filter(([g, tool]) => a[g] !== 'off' && (!Array.isArray(tools) || tools.includes(tool))).map(([, , que]) => que);
    if (solas.length) partes.push(`These run without asking: ${solas.map((g) => PUEDE[g]).join('; ')}.`);
    if (preguntan.length) partes.push(`These show a permission card on the PC screen and wait for a click: ${preguntan.map((g) => PUEDE[g]).join('; ')}${a.archivos === 'ask' && hayCarpeta ? ' (creating a new file in the call folder does not)' : ''}.`);
    if (siempre.length) partes.push(`${siempre.join(' and ').replace(/^./, (c) => c.toUpperCase())} always ${siempre.length > 1 ? 'show' : 'shows'} ${preguntan.length ? 'the card' : 'a permission card on the PC screen'}.`);
    if (preguntan.length || siempre.length) partes.push('The call tells the user about the card on its own: do not announce it. If it was not approved or it expired, do not retry; say so. Words spoken in the call never replace the card.');
  }
  return [NOTA_ANTES, partes.join(' '), NOTA_DESPUES].join(' ');
}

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
 * @param {Function} o.config   () → { llave: string | null, puerto: number, modelo?, proveedor? }
 *                              (modelo y proveedor: los de las llamadas, '' = el del agente;
 *                              cada turno los anota al nacer y los manda en alTurno y en la medida)
 * @param {Function} o.alTurno  ({ id, conversacion, agente, texto, n }) un turno nuevo para el agente
 * @param {Function} o.alCortado ({ id }) del otro lado dejaron de escuchar un turno que no terminó
 * @param {Function} o.alCerrarSesion ({ conversacion }) una sesión se cerró, por el camino que
 *                              sea (colgar, vencer, apagar la línea, salir): es el ÚNICO lugar
 *                              donde una sesión deja de existir. wire cuelga ahí alCerrarLlamada.
 */
function crear({ config, alTurno = () => {}, alCortado = () => {}, alMedir = () => {}, alCerrarSesion = () => {}, host = '127.0.0.1', respiroMs = RESPIRO_MS, esperaMs = ESPERA_MS, ahora = Date.now } = {}) {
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
    // (quien escucha el cierre no puede romper el cierre)
    try { alCerrarSesion({ conversacion: String(conversacion) }); } catch (err) { console.warn('[telefono]', err?.message ?? err); }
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
    // (`ultimo`, `esperas`, `vigia`: el relleno de un turno callado, ver vigilar;
    // `permiso`, `esperasPermiso`: el de uno que espera una tarjeta, ver esperando)
    // (`primera`: si el vigía ya dijo ESPERA_PRIMERA en este turno)
    // (`modelo`, `proveedor`: con qué modelo va el turno, para comparar modelos en
    // la medida. Al nacer, el de «Model during calls» (o '' si no hay uno); la
    // interfaz, al mandar el turno al chat, dice con cuál sale de verdad
    // (anotarModelo): hasta la 1.43.0 quedaban vacíos con el modelo del agente)
    const c = config() ?? {};
    const t = { id: `t${++serie}-${nuevaClave().slice(0, 6)}`, conversacion, n, texto, tramos: [], fin: null, oyentes: new Set(), cortado: false, reloj: null, respiro: null, nace: ahora(), intentos: 1, marcas: [], primerTramo: null, ultimo: ahora(), esperas: 0, primera: false, vigia: null, permiso: false, esperasPermiso: 0, modelo: typeof c.modelo === 'string' ? c.modelo : '', proveedor: typeof c.proveedor === 'string' ? c.proveedor : '' };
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
  // Mientras espera una tarjeta de permiso, las frases son las del permiso, con
  // su propio contador: no gastan las de ESPERAS, que siguen después.
  // Si el turno todavía no dijo NADA, la primera es ESPERA_PRIMERA, y después
  // siguen las de ESPERAS desde la primera (el índice es lo dicho menos esa).
  // Las del permiso son tres y se terminan: la tarjeta vence a los 20 s y ahí
  // vuelven las comunes. Las comunes NO se terminan: pasadas las de ESPERAS
  // alterna las de ESPERAS_LARGAS mientras el turno siga vivo y callado, para
  // que nunca pasen los 8 s de ElevenLabs sin texto nuevo.
  function vigilar(t) {
    if (t.fin || t.cortado) { clearInterval(t.vigia); return; }
    if (ahora() - t.ultimo < esperaMs) return;
    if (t.permiso && t.esperasPermiso >= ESPERAS_PERMISO.length) return;
    const antes = t.tramos.join('');
    const pegado = antes && !/[.!?…:;]\s*$/.test(antes);
    let frase;
    if (!t.permiso && !antes.trim()) { frase = ESPERA_PRIMERA; t.primera = true; t.esperas++; }
    else if (t.permiso) frase = ESPERAS_PERMISO[t.esperasPermiso++];
    else {
      const i = t.esperas++ - (t.primera ? 1 : 0);
      frase = i < ESPERAS.length ? ESPERAS[i] : ESPERAS_LARGAS[(i - ESPERAS.length) % ESPERAS_LARGAS.length];
    }
    marcar(t, 'espera');
    decir1(t, `${pegado ? '… ' : antes && !/\s$/.test(antes) ? ' ' : ''}${frase} `);
  }
  // Los tiempos de un turno, en ms desde que llegó el primer pedido de ElevenLabs:
  // sus reintentos, lo que marca la interfaz (cuándo salió al modelo, su primer
  // texto, cada tool y su fin, cada tarjeta y cómo terminó: 'permiso-fin:call'
  // es «Allow for this call»), los rellenos del vigía ('espera') y el primer
  // pedazo que se le mandó. Desde la 1.44.0 no hay marca 'relleno': la frase al
  // arrancar una tool se fue. Sin el texto de nadie: solo tiempos y nombres de
  // tools. Con el modelo y el proveedor con que salió el turno (anotarModelo),
  // para comparar modelos con datos de llamadas reales (etapa 3: DeepSeek
  // contra GLM 5.4 usando tools).
  const marcar = (t, que) => { if (t.marcas.length < 200) t.marcas.push([String(que).slice(0, 80), ahora() - t.nace]); };
  function medir(t) {
    try {
      alMedir({ cuando: new Date(t.nace).toISOString(), conversacion: t.conversacion, turno: t.n, modelo: t.modelo, proveedor: t.proveedor, intentos: t.intentos, primerTramo: t.primerTramo, fin: ahora() - t.nace, cortado: t.cortado, colgar: t.fin?.colgar === true, marcas: t.marcas });
    } catch (err) { console.warn('[telefono]', err?.message ?? err); }
  }
  function terminar(t, { colgar = false } = {}) {
    if (t.fin) return;
    t.fin = { colgar: colgar === true };
    t.finEn = ahora();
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
    try { alTurno({ id: t.id, conversacion, agente: s.agente, texto, n, modelo: t.modelo, proveedor: t.proveedor }); } catch (err) { console.warn('[telefono]', err?.message ?? err); decir1(t, NO_PUDE); terminar(t, {}); }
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
  /** El turno espera (o ya no) una tarjeta de permiso en la pantalla de la PC:
   *  cambia el relleno (ver vigilar). Una tarjeta nueva arranca sus tres frases. */
  function esperando(id, permiso) {
    const t = porId.get(String(id ?? ''));
    if (!t || t.fin) return false;
    const si = permiso === true;
    if (si && !t.permiso) t.esperasPermiso = 0;
    t.permiso = si;
    return true;
  }
  /** Con qué modelo salió el turno de verdad (lo dice la interfaz justo antes
   *  de mandarlo al chat: el de «Model during calls», o el del agente). Solo
   *  para su línea de la medida; nada más lo usa. Solo textos de 1 a 120
   *  caracteres sin saltos de línea ni otros caracteres de control (van a una
   *  línea de un .jsonl); si no, no se toca nada. */
  const textoCorto = (x) => typeof x === 'string' && x.length > 0 && x.length <= 120 && !/[\u0000-\u001f\u007f\u2028\u2029]/.test(x);
  function anotarModelo(id, datos) {
    const { modelo, proveedor } = datos && typeof datos === 'object' ? datos : {};
    const t = porId.get(String(id ?? ''));
    if (!t || t.fin || !textoCorto(modelo) || !textoCorto(proveedor)) return false;
    t.modelo = modelo;
    t.proveedor = proveedor;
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
    for (const t of s.turnos.values()) ultima = Math.max(ultima, t.nace ?? 0, t.ultimo ?? 0, t.finEn ?? 0);
    return ultima;
  }

  return { escuchar, parar, abrirSesion, cerrarSesion, actividad, tramo, marca, esperando, anotarModelo, fin, estado: () => ({ ...e, sesiones: sesiones.size }) };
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

  // ---------- Qué puede hacer el agente en una llamada (etapa 3) ----------
  // El nivel de cada uno de los cuatro grupos de Settings › Calls ('off',
  // 'ask' o 'allow'; notas, 'off' o 'allow'), todos 'off' de fábrica. Lo de la
  // 1.43.0 eran booleanos: true se lee 'ask' ('allow' en notas) y false, 'off';
  // un documento viejo sin `actuar`, con el `actuar: true` suelto de antes o con
  // basura no prende nada (ver normalizar en llamada-politica.cjs). Se guarda
  // ya con niveles la próxima vez que Settings cambia algo. chat.cjs los lee de
  // ACÁ, en el proceso principal, para cada turno: nunca del pedido que manda
  // la interfaz.
  const actuarLlamada = () => politica.normalizar(leer().actuar);
  // La carpeta de las llamadas: donde el agente crea lo nuevo sin tarjeta, y el
  // cwd de cada turno de llamada. De fábrica <Documentos>\blackcode-space (en
  // el humo, adentro del taller: la de Documentos es la de Fran).
  const carpetaDeFabrica = () => {
    if (typeof taller === 'string' && taller) return path.join(taller, 'blackcode-space');
    let docs = '';
    try { docs = electron.app.getPath('documents'); } catch { docs = ''; }
    return path.join(docs || path.join(os.homedir(), 'Documents'), 'blackcode-space');
  };
  // Lo que no puede ser la carpeta de las llamadas (el texto va a Settings):
  //   - una ruta de red: un realpath sobre ella ya sale a la red (ver esDeRed en base.cjs);
  //   - una relativa, o `\algo` / `C:algo` en Windows, que dependen del cwd del momento;
  //   - una adentro de la carpeta de datos de la app: crear ahí sin tarjeta sería
  //     escribir sus documentos (la regla es la de las tools, esDeLaApp de base.cjs);
  //   - una demasiado ancha: la raíz de una unidad, la carpeta del usuario o una
  //     que la contenga, o una que contenga los datos de la app. «Crear adentro
  //     sin tarjeta» valdría entonces para media PC;
  //   - el menú Inicio (con su carpeta de arranque) o una que lo contenga: un
  //     archivo nuevo ahí corre solo en el próximo inicio de sesión;
  //   - un archivo que ya existe.
  const base = require('./tools/base.cjs');
  const real = (p) => { const r = base.caminoReal(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
  const dentroDe = (padre, hijo) => { const r = path.relative(padre, hijo); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  const menusInicio = () => [process.env.APPDATA, process.env.ProgramData].filter(Boolean).map((d) => path.join(d, 'Microsoft', 'Windows', 'Start Menu'));
  const absoluta = (p) => (process.platform === 'win32' ? /^[a-zA-Z]:[\\/]/.test(p) : path.isAbsolute(p));
  function carpetaInvalida(c) {
    if (base.esDeRed(c)) return 'The call folder cannot be a network folder.';
    if (!absoluta(c) || c.length > 400 || c.includes('\0')) return 'Choose a full folder path for the call folder, like C:\\Users\\you\\Documents\\calls.';
    const abs = path.resolve(c);
    try { if (base.esDeLaApp(abs)) return 'The call folder cannot be inside BlackCode’s own data folder.'; } catch { return 'That folder cannot be used as the call folder.'; }
    try {
      const r = real(abs);
      if (path.parse(r).root === r) return 'The call folder cannot be a whole drive. Choose a folder inside it.';
      if (dentroDe(r, real(os.homedir()))) return 'The call folder cannot be your user folder or one that contains it. Choose a folder inside it.';
      if (base.contieneLoDeLaApp(abs)) return 'The call folder cannot contain BlackCode’s own data folder.';
      if (process.platform === 'win32' && menusInicio().some((m) => { const mr = real(m); return dentroDe(mr, r) || dentroDe(r, mr); })) return 'The call folder cannot be the Start menu or a folder that contains it.';
    } catch { return 'That folder cannot be used as the call folder.'; }
    try { if (!fs.statSync(abs).isDirectory()) return 'That is a file, not a folder.'; } catch { /* todavía no existe: se crea en la primera llamada que actúe */ }
    return '';
  }
  // (una guardada que ya no vale, por un documento tocado a mano, vuelve a la de fábrica)
  const carpetaLlamadas = () => { const c = leer().carpeta; return typeof c === 'string' && c && !carpetaInvalida(c) ? path.resolve(c) : carpetaDeFabrica(); };

  // Quien quiere enterarse de que una llamada terminó (alCerrarLlamada, abajo):
  // chat.cjs olvida ahí lo aprobado con «Allow for this call». Se avisa desde
  // el cierre de la sesión del endpoint, que es por donde pasan TODOS los
  // finales: colgar desde la PC o desde el agente (terminarLlamada), el celu
  // (terminarRemota: su «end», su tope o una que la reemplaza), una sesión
  // vencida, apagar la línea (aplicar → parar) y salir de la app (parar). Un
  // oyente que tira no corta a los demás.
  const alCerrar = new Set();
  const avisarCierre = () => {
    for (const fn of [...alCerrar]) {
      try { fn(); } catch (err) { console.warn('[telefono]', err?.message ?? err); }
    }
  };

  const tel = crear({
    // (con el modelo de las llamadas, si se eligió uno: Settings › Calls. El
    // turno lo anota al nacer y lo manda en alTurno; el que sale de verdad lo
    // dice la interfaz por `telefono:modelo`, para la medida)
    config: () => ({ llave: laLlave(), puerto: taller ? 0 : PUERTO, modelo: modeloLlamada(), proveedor: proveedorLlamada() }),
    alTurno: (t) => rad.send('telefono:turno', t),
    alCortado: (t) => rad.send('telefono:cortado', t),
    alCerrarSesion: avisarCierre,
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
      // (lo que el agente puede hacer en una llamada: el nivel de cada grupo,
      // ya normalizado, la carpeta EFECTIVA, todas las tools que actúan,
      // prendidas o no, y las que preguntan siempre, para Settings)
      actuar: actuarLlamada(),
      carpeta: carpetaLlamadas(),
      actuarTools: politica.todas(),
      siemprePide: [...politica.SIEMPRE_PIDE],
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
  // (la interfaz avisa cuando una tarjeta de permiso de ese turno se abre y se cierra: cambia el relleno)
  rad.handle('telefono:esperando', (x) => tel.esperando(x?.turno, x?.permiso === true));
  // (la interfaz dice con qué modelo sale el turno de verdad: solo para su línea
  // de llamadas-tiempos.jsonl, ver anotarModelo; no decide nada más)
  rad.handle('telefono:modelo', (x) => tel.anotarModelo(x?.turno, { modelo: x?.modelo, proveedor: x?.proveedor }));
  // Una tarjeta de permiso apareció en medio de una llamada: la ventana viene
  // al frente para que Fran la vea, esté escondida en la bandeja (show),
  // minimizada (restore) o detrás de otra (moveTop). En el humo no se toca la
  // ventana (no le roba el foco a nadie): queda anotado que se pidió, y el
  // guion lo lee con `telefono:simular` { que: 'al-frente' }.
  let alFrentePedidos = 0;
  rad.handle('telefono:al-frente', (arg, ctx) => {
    alFrentePedidos++;
    if (taller) return { ok: true };
    // (sin argumento, el núcleo pasa el contexto primero: ver chat:elegir-carpeta)
    const v = ctx?.window ?? arg?.window ?? electron.BrowserWindow?.getAllWindows?.()[0] ?? null;
    if (!v || v.isDestroyed()) return { ok: false };
    if (!v.isVisible()) v.show();
    if (v.isMinimized()) v.restore();
    v.moveTop();
    return { ok: true };
  });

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
    // Los grupos, de a uno: solo cambian los que vienen, y solo con uno de los
    // tres niveles en texto ('off', 'ask', 'allow'). Un booleano ya no cuenta
    // (la interfaz nueva manda textos, y un true no dice si es 'ask' o
    // 'allow'), ni un texto que no es un nivel. 'ask' en notas se guarda
    // 'allow' (nivelDe). Lo que ya estaba guardado con booleanos pasa a
    // niveles al guardar cualquier cambio.
    if (c.actuar && typeof c.actuar === 'object' && !Array.isArray(c.actuar)) {
      const a = politica.normalizar(d.actuar);
      for (const g of politica.NOMBRES_GRUPOS) {
        const v = Object.hasOwn(c.actuar, g) ? c.actuar[g] : undefined;
        if (typeof v === 'string' && politica.NIVELES.includes(v)) a[g] = politica.nivelDe(g, v);
      }
      d.actuar = a;
    }
    // La carpeta de las llamadas ('' vuelve a la de fábrica). Una que no vale
    // no se guarda, y no se guarda nada más del cambio.
    if (typeof c.carpeta === 'string') {
      const pedida = c.carpeta.trim();
      if (pedida) {
        const malo = carpetaInvalida(pedida);
        if (malo) return { ...vista(), ok: false, error: malo };
        d.carpeta = path.resolve(pedida);
      } else d.carpeta = '';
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
  let pidiendoRemota = false; // (mientras se pide la dirección: dos celus a la vez no entran los dos)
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
    if (pidiendoRemota) return { ok: false, error: 'There is a call from a phone right now. End it there first.' };
    ultimoAgenteEl = agenteEl;
    pidiendoRemota = true;
    let u;
    try { u = await ll.urlFirmada({ agente: agenteEl }); } finally { pidiendoRemota = false; }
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
      // (cuántas veces la interfaz pidió traer la ventana al frente)
      if (que === 'al-frente') return { pedidos: alFrentePedidos };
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
  // Lo que chat.cjs lee al armar cada turno de llamada (en el proceso
  // principal, de `_telefono`): el nivel de cada grupo, la carpeta efectiva, y
  // si la llamada en curso es la del celu (ahí no hay pantalla para la
  // tarjeta: lo que la pide se rechaza de entrada; lo que está en 'allow'
  // corre). PC y celu no pueden estar en llamada a la vez (ver llamada:empezar
  // y llamada:remota), así que «hay una del celu» alcanza.
  const hayRemota = () => Boolean(remota);
  const paraElTurno = () => ({ actuar: actuarLlamada(), carpeta: carpetaLlamadas(), remota: hayRemota() });
  // alCerrarLlamada(fn): fn (sin argumentos) se llama cada vez que una llamada
  // termina o su sesión se cierra, por el camino que sea (ver avisarCierre).
  // Devuelve con qué dejar de escuchar.
  const alCerrarLlamada = (fn) => {
    if (typeof fn !== 'function') return () => {};
    alCerrar.add(fn);
    return () => alCerrar.delete(fn);
  };
  return { tel, vista, agenteDeVoz, paraElTurno, hayRemota, alCerrarLlamada };
}

module.exports = { crear, wire, igual, notaLlamada, PHONE_NOTE, ESPERAS, ESPERAS_LARGAS, ESPERA_PRIMERA, ESPERAS_PERMISO, NO_ATIENDE, NO_PUDE, DOC, PUERTO, RESPIRO_MS };
