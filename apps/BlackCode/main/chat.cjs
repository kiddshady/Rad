'use strict';

// El pedido al modelo. El renderer manda el pedido armado (proveedor, modelo,
// instrucciones del agente y el chat hasta ahí) y el texto vuelve de a poco
// por el puente:
//
//   rad.invoke('chat:enviar', { id, proveedor, modelo, instrucciones, mensajes })
//   rad.on('chat:evento', ({ id, tipo, … }))
//     tipo 'pensando'            el modelo está pensando, todavía sin texto
//     tipo 'texto'  { texto }    un pedazo más de la respuesta
//     tipo 'fin'    { motivo }   'fin' | 'frenado' | 'largo' | 'rechazo'
//     tipo 'error'  { mensaje }  no hubo respuesta, y por qué
//   rad.invoke('chat:frenar', id)
//
// Con tools (el agente las tiene prendidas y el modelo las acepta) el pedido
// trae además { chat, tools, modo } y aparecen tres eventos:
//     tipo 'tool'      { callId, kind, label }             se pidió una tool
//     tipo 'tool-fin'  { callId, status, ms, out, outCut, args?, argsCut? } cómo terminó (args: el JSON de lo que se pidió, con tope)
//     tipo 'tool-imagenes' { callId, imagenes }            dejó imágenes: [{ name, dataUrl }], o
//                                                          [{ name, archivo }] las de generate_image
//     tipo 'canvas'    { canvas }                          el agente creó o cambió un canvas
//     tipo 'confirmar' { callId, name, label, args, vista } pide permiso;
//                      se contesta con rad.invoke('chat:confirmar', { callId, permitir, confiar, chat })
//                      (`sinConfiar`: sin «no preguntar más»; `plazoMs`: la de un turno de
//                      llamada, que vence sola a ese tiempo; `porLlamada` { grupo, etiqueta }:
//                      la de una llamada que ofrece «Allow for this call», que se contesta
//                      con { callId, permitir: true, confiar: false, porLlamada: true })
//     tipo 'confirmar-fin' { callId, motivo }  esa tarjeta venció ('timeout') o la contestaron en la otra PC ('remoto'):
//                      la interfaz la cierra sin contestar (ver esperarTarjeta)
//   y 'fin' y 'error' llevan `tools`: lo que corrió en el turno.
//   rad.invoke('chat:tools')    los grupos de tools y la carpeta de trabajo
//
//   rad.invoke('chat:modelos')   los proveedores con sus modelos
//   rad.on('chat:modelos', …)    la lista cambió (llegó la de Venice o la de OpenRouter)
//
// Las tools viven en main/tools (ver su index.cjs).

const fs = require('node:fs');
const path = require('node:path');
const anthropic = require('./anthropic.cjs');
const venice = require('./venice.cjs');
const openrouter = require('./openrouter.cjs');
const ollama = require('./ollama.cjs');
const simulado = require('./simulado.cjs');
const herramientas = require('./tools/index.cjs');

const NOMBRES = { anthropic: 'Anthropic', venice: 'Venice', openrouter: 'OpenRouter', ollama: 'Ollama Cloud' };
const RESPONDER = { anthropic: anthropic.responder, venice: venice.responder, openrouter: openrouter.responder, ollama: ollama.responder };
// La hora de cada mensaje viaja adelante de su texto (hora.cjs). Se pone acá,
// al salir hacia el proveedor: lo guardado y lo que se ve quedan limpios. Los
// tres pedidos pasan por esto: el del chat, el de un subagente y el de una
// tarea programada. El que le pone nombre a un chat (titulo.cjs), no.
const hora = require('./hora.cjs');
const { pideTarjeta, notaEncargo } = require('./enlace.cjs');
const ROLES = new Set(['user', 'assistant']);
// Las imágenes que adjunta el usuario: data URLs de los cuatro tipos que
// aceptan los modelos. La interfaz deja hasta 4 por mensaje; acá el tope es
// más flojo, por si un chat viejo trae otra cuenta.
const IMAGEN_OK = /^data:image\/(png|jpeg|gif|webp);base64,/;
const IMAGENES_POR_MENSAJE = 8;
const imagenesDe = (m) => (m.rol === 'user' && Array.isArray(m.imagenes)
  ? m.imagenes.filter((u) => typeof u === 'string' && IMAGEN_OK.test(u.slice(0, 40))).slice(0, IMAGENES_POR_MENSAJE)
  : []);

// La lista de Venice se guarda (en un documento del main) para no pedirla en
// cada arranque: se vuelve a pedir si tiene más de unas horas.
const DOC_VENICE = '_venice_modelos';
const VENCE_MS = 6 * 60 * 60 * 1000;
// Las notas de cada modelo se guardan ya escritas. Si cambia cómo se
// escriben (hasta la 0.1.1 iban en castellano), lo guardado se vuelve a pedir.
const FORMATO_VENICE = 4;
// La de OpenRouter, igual (con su formato propio: precio, contexto y fecha de
// cada modelo, para el selector con buscador). El 2 suma `maxSalida`, lo
// más que cada modelo puede escribir: de ahí sale el tope de cada pedido.
const DOC_OPENROUTER = '_openrouter_modelos';
const FORMATO_OPENROUTER = 2;
const DOC_OLLAMA = '_ollama_modelos';
const FORMATO_OLLAMA = 1;
// La de Anthropic. Mientras no llegó, vale la de reserva (anthropic.MODELOS).
const DOC_ANTHROPIC = '_anthropic_modelos';
const FORMATO_ANTHROPIC = 1;
// Cada cuánto se mira si alguna lista venció. La app vive en la bandeja: solo
// con el pedido del arranque, un modelo nuevo tardaba días en aparecer.
const REPASO_MS = 60 * 60 * 1000;

// Donde se guarda la carpeta de trabajo de las tools, para el arranque siguiente.
const DOC_TOOLS = '_tools';
// Lo más largo que la tarjeta de confirmación muestra de un argumento.
const ARG_MAX = 1500;
// Cuántas imágenes de una llamada se muestran (y se guardan con el chat).
const IMAGENES_MAX = 4;
const ESPERA_MODELOS_MS = 8000;

// En una llamada de voz, el registro de las tools de los turnos anteriores
// lleva el principio de lo que devolvió cada una (1.41.1). Sin eso, Haiku 5.5
// releyó «el aire está a 18 °C», no encontró el dato al lado de la tool y se
// desdijo dos veces de algo que era cierto (llamada del 03/12/2026), aunque la
// nota de la llamada le pide que no lo haga. Una llamada es corta y sus tools
// devuelven poco (HomeDeck: una línea de estado), así que cuesta poco. En el
// chat escrito sigue sin viajar: ahí los resultados son archivos enteros.
const RESULTADO_LLAMADA = 300;

function limpiar(pedido) {
  const { id, chat = '', agente = '', proveedor = 'anthropic', modelo, instrucciones, mensajes, tools = [], modo = 'manual', memoria = false, glosario = false, carpeta = '', voz = false, telegram = '', telefono = false, enlace = null, adjuntos = [] } = pedido ?? {};
  if (typeof id !== 'string' || !id) throw new Error('[blackcode] el pedido no trae id');
  if (!RESPONDER[proveedor]) throw new Error(`[blackcode] proveedor desconocido: ${JSON.stringify(proveedor)}`);
  if (typeof modelo !== 'string' || !modelo) throw new Error('[blackcode] el pedido no trae modelo');
  if (!Array.isArray(mensajes) || !mensajes.length) throw new Error('[blackcode] el pedido no trae mensajes');
  // Las filas de tools de los turnos anteriores (rol 'tool') viajan plegadas:
  // un mensaje de la app, justo antes de la respuesta que las siguió, con qué
  // corrió y cómo terminó. Es la evidencia entre turnos: sin ella, la única
  // memoria que el modelo tiene de lo que hizo es su propia prosa.
  const lista = herramientas.plegar(mensajes
    // (un mensaje del usuario puede venir sin texto si trae imágenes)
    .filter((m) => m && (m.rol === 'tool' ? typeof m.tool === 'string' : ROLES.has(m.rol) && typeof m.texto === 'string' && (m.texto.trim() || imagenesDe(m).length)))
    .map((m) => {
      // (`dejo`: las rutas de los archivos que dejó esa llamada; van al registro)
      if (m.rol === 'tool') {
        const saved = (Array.isArray(m.dejo) ? m.dejo : []).filter((p) => typeof p === 'string' && p && p.length <= 400).slice(0, 8);
        // (`detalle`: lo que generate_image dejó anotado para los turnos
        // siguientes. El prompt va ENTERO en vez del recorte de la fila, y lo
        // demás, como datos sueltos.)
        const d = m.detalle && typeof m.detalle === 'object' ? m.detalle : null;
        const corto = (x, n) => (typeof x === 'string' && x ? x.slice(0, n) : '');
        const facts = d ? [
          corto(d.modelo, 80) && `model ${corto(d.modelo, 80)}`,
          corto(d.aspecto, 12),
          corto(d.resolucion, 8),
          Number.isSafeInteger(d.semilla) && `seed ${d.semilla}`,
          // (una edición: de qué imágenes salió)
          Array.isArray(d.entradas) && d.entradas.length ? `edited from ${d.entradas.filter((x) => typeof x === 'string').slice(0, 8).map((x) => x.slice(0, 200)).join(', ')}` : '',
          d.visto === true ? 'you looked at it' : 'you did not look at it',
        ].filter(Boolean) : [];
        const devolvio = telefono === true && typeof m.salida === 'string' ? m.salida.replace(/\s+/g, ' ').trim() : '';
        const result = devolvio.length > RESULTADO_LLAMADA ? `${devolvio.slice(0, RESULTADO_LLAMADA)}…` : devolvio;
        return { role: 'tool', tool: m.tool, content: corto(d?.prompt, 2000) || String(m.texto ?? ''), status: m.estado, ...(facts.length ? { facts } : {}), ...(saved.length ? { saved } : {}), ...(result ? { result } : {}) };
      }
      const images = imagenesDe(m);
      // (`t`: cuándo se mandó. Solo en los del usuario: ver hora.cjs)
      return { role: m.rol, content: m.texto, ...(images.length ? { images } : {}), ...(m.rol === 'user' && hora.sello(m.t) ? { t: m.t } : {}) };
    }))
    .map((m) => ({ rol: m.role, texto: m.content, ...(m.images?.length ? { imagenes: m.images } : {}), ...(m.t ? { t: m.t } : {}) }));
  if (!lista.length || lista[0].rol !== 'user') throw new Error('[blackcode] el chat tiene que empezar con un mensaje del usuario');
  return {
    id,
    chat: String(chat ?? ''),
    // de qué agente es el turno (la tool schedule le deja la tarea a él)
    agente: typeof agente === 'string' ? agente : '',
    proveedor,
    modelo,
    instrucciones: typeof instrucciones === 'string' ? instrucciones.trim() : '',
    mensajes: lista,
    tools: Array.isArray(tools) ? tools.filter((t) => typeof t === 'string') : [],
    modo: modo === 'auto' ? 'auto' : 'manual',
    // ¿este agente ve la memoria de la app? (lo decide la interfaz: su grupo Memory)
    memoria: memoria === true,
    // ¿este agente sabe cómo habla el usuario? (su glosario va en el system)
    glosario: glosario === true,
    // la carpeta de trabajo de ese chat ('' = la de inicio)
    carpeta: typeof carpeta === 'string' ? carpeta : '',
    // las rutas de los archivos que el usuario adjuntó en este chat (ver esAdjunto)
    adjuntos: Array.isArray(adjuntos) ? adjuntos.filter((x) => typeof x === 'string' && x) : [],
    // ¿lo último se dijo por el micrófono? (si además se contesta en voz alta, el agente lo sabe)
    voz: voz === true,
    // ¿vino de Telegram? 'texto', o 'voz' si era un audio y se contesta con otro
    telegram: telegram === 'texto' || telegram === 'voz' ? telegram : '',
    // ¿vino de una llamada de voz (ElevenLabs)? Solo la bandera: qué puede
    // hacer el agente en la llamada lo lee el main de `_telefono` (laLlamada),
    // nunca de lo que mande la interfaz (main/telefono.cjs)
    telefono: telefono === true,
    // ¿lo encargó el agente de otra PC? { de, equipo }: quién es. Lo que puede
    // hacer sin preguntar lo lee el main de `_enlace`, en cada tool (main/enlace.cjs)
    enlace: enlace && typeof enlace === 'object' ? { de: String(enlace.de ?? '').slice(0, 40), equipo: String(enlace.equipo ?? '').slice(0, 64) } : null,
  };
}

// ---------- La tarjeta de permiso ----------
/** ¿Esa llamada solo abre archivos que el usuario adjuntó en este chat? Esa no
 *  pregunta: adjuntarlo ya fue dárselo (hasta la 1.52.1 viajaba adentro del
 *  mensaje). Vale para ese archivo exacto, y solo para leerlo. */
function esAdjunto(name, args, adjuntos) {
  const pide = name === 'fs_read' ? [args?.paths].flat() : name === 'fs_view' ? [args?.path] : [];
  const clave = (p) => path.resolve(p).toLowerCase();
  const dados = new Set((adjuntos ?? []).map(clave));
  return pide.length > 0 && pide.every((p) => typeof p === 'string' && path.isAbsolute(p) && dados.has(clave(p)));
}

// En una LLAMADA de voz lo dicho en voz alta nunca autoriza nada (decidido por
// Fran el 04/12/2026): autoriza el nivel que él dejó en Settings › Calls para
// cada grupo, o un clic suyo en la tarjeta («Allow», o «Allow for this call»,
// que aprueba todo el grupo hasta que la llamada termina). La tabla de qué
// actúa y qué pide tarjeta es UNA, main/tools/llamada-politica.cjs; acá se la
// monta sobre las reglas de siempre.
const politica = require('./tools/llamada-politica.cjs');
// Lo que espera una tarjeta de un turno de llamada antes de darse por
// rechazada: la llamada no puede quedar muda mucho (el relleno del permiso
// cubre tres frases cada 6 s, ver telefono.cjs) y quien está hablando por
// teléfono puede no estar mirando la PC.
const PLAZO_TARJETA_MS = 20000;

/**
 * La regla de la tarjeta de un turno de llamada, montada sobre la de siempre
 * (`comoSiempre`: schedule, un MCP que pregunta, el modo y «no preguntar más»).
 * Para las tools que ACTÚAN (las de los cuatro grupos) decide SOLO la política:
 * ni el modo automático que manda la interfaz en una llamada, ni «no preguntar
 * más en este chat» la saltean. Las demás (lectura, hang_up, MCP) siguen con
 * la de siempre: pideTarjeta da true para todo lo que no es de un grupo, y
 * cada fs_read de la llamada mostraría una tarjeta.
 * `carpeta`: la de las llamadas, efectiva y ya creada; '' si no se pudo, y
 * entonces lo de archivos en 'ask' pide tarjeta también para crear.
 * `actuar`: los niveles de Settings › Calls, leídos en el main (laLlamada). Si
 * no vienen, pideTarjeta toma 'ask' para todo: lo más cauto de lo ofrecido.
 * `confiados`: () → los grupos aprobados con «Allow for this call» en ESTA
 * llamada (un Set). Es una función y se consulta en cada tool, no una foto del
 * principio del turno: una tarjeta aprobada así a mitad de un turno ya vale
 * para la tool siguiente de ese mismo turno (once clics para mandar un
 * WhatsApp fue lo que Fran no quiso más). Si tira, no hay nada aprobado.
 * `vigente`: () → los niveles de Settings › Calls AHORA. `actuar` es la foto
 * del principio del turno (con ella se armó la lista de tools), y un turno con
 * un grupo en «Allow» puede encadenar muchas tools: si a mitad de camino Fran
 * baja ese grupo a «Ask» o a «Off» para frenarlo, vale lo más cauto de los dos
 * desde la tool siguiente (en 'off' la tool ya está ofrecida, así que pide la
 * tarjeta siempre). Subir un nivel no afloja nada hasta el turno que viene. Si
 * no se puede leer, ante la duda: nada corre solo por estar en «Allow».
 */
const TODO_PREGUNTA = Object.freeze({ notas: 'allow', archivos: 'ask', comandos: 'ask', escritorio: 'ask' });
function reglaDeLlamada(comoSiempre, { carpeta = '', actuar, confiados = () => null, vigente = null } = {}) {
  const vigentes = () => { try { return typeof confiados === 'function' ? confiados() : null; } catch { return null; } };
  const niveles = () => {
    if (actuar == null || typeof vigente !== 'function') return actuar;
    try { return politica.masCauto(actuar, vigente()); } catch { return politica.masCauto(actuar, TODO_PREGUNTA); }
  };
  return (name, args) => (politica.actua(name) ? politica.pideTarjeta(name, args, { carpeta, actuar: niveles(), confiados: vigentes() }) === true : comoSiempre(name, args));
}

/**
 * Muestra la tarjeta de permiso y espera la respuesta.
 * → true | false | 'abort' | 'timeout' | 'remote'
 *   pendientes  callId → { name, chat, sinConfiar, resolver }: lo que contesta 'chat:confirmar'
 *   signal      el del turno: un Stop la cierra con 'abort' (también antes de mostrarla)
 *   armar       async () → el evento 'confirmar' (la vista previa se arma recién acá,
 *               después de saber que la tarjeta se va a mostrar)
 *   avisar      (tipo, extra) → un evento de chat
 *   sinConfiar  la tarjeta no ofrece «no preguntar más», y si igual llega un
 *               `confiar`, no cuenta (ver 'chat:confirmar')
 *   plazoMs     > 0: a ese tiempo sin respuesta se da por rechazada ('timeout'),
 *               sale de pendientes y la interfaz recibe 'confirmar-fin'
 *   remota      () → ¿la llamada viene del celu? Ahí no hay pantalla donde
 *               mostrarla: 'remote' de entrada, sin mandar 'confirmar' (la
 *               tarjeta en el celu es otra etapa)
 *   ofrecerLlamada  la de un turno de llamada: si la política lo deja para esa
 *               tool (ofreceLlamada: archivos, comandos o escritorio, y no
 *               SIEMPRE_PIDE), el evento suma `porLlamada { grupo, etiqueta }`
 *               y la que espera queda marcada con su grupo. Solo ESA marca
 *               hace caso a un `porLlamada` en la respuesta (contestarTarjeta).
 *   epoca       la de la llamada cuando se mostró (ver contestarTarjeta)
 * Cuando contestan, frenan o vence, el reloj se apaga y el oyente del Stop se
 * saca: nada queda vivo después de la respuesta.
 */
async function esperarTarjeta({ pendientes, signal, callId, name, chat = '', armar, avisar, sinConfiar = false, plazoMs = 0, remota = () => false, ofrecerLlamada = false, epoca = 0 }) {
  if (signal?.aborted) return 'abort';
  if (remota()) return 'remote';
  const evento = await armar();
  // (un Stop mientras se armaba el diff: la tarjeta ya no se muestra, si no un
  // Allow corría la tool con el turno frenado)
  if (signal?.aborted) return 'abort';
  const sinCasilla = sinConfiar || evento?.sinConfiar === true;
  // (el grupo que «Allow for this call» aprobaría; '' si esta tarjeta no lo ofrece)
  const grupoLlamada = ofrecerLlamada === true && politica.ofreceLlamada(String(name)) ? politica.grupoDe(String(name)) : '';
  return new Promise((resolve) => {
    let reloj = null;
    let listo = false;
    const cerrar = (v) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      signal?.removeEventListener('abort', alFrenar);
      pendientes.delete(callId);
      resolve(v);
    };
    const alFrenar = () => cerrar('abort');
    signal?.addEventListener('abort', alFrenar, { once: true });
    pendientes.set(callId, { name: String(name), chat: String(chat ?? ''), sinConfiar: sinCasilla, ...(grupoLlamada ? { porLlamada: grupoLlamada, epoca } : {}), resolver: (permitir) => cerrar(permitir) });
    if (plazoMs > 0) {
      reloj = setTimeout(() => {
        if (listo) return;
        cerrar('timeout');
        avisar('confirmar-fin', { callId, motivo: 'timeout' });
      }, plazoMs);
    }
    // (`porLlamada` lo pone SOLO esto, nunca `armar`: el evento que arma el turno no lo decide)
    const { porLlamada: _armado, ...limpio } = evento ?? {};
    avisar('confirmar', { ...limpio, ...(sinCasilla ? { sinConfiar: true } : {}), ...(plazoMs > 0 ? { plazoMs } : {}), ...(grupoLlamada ? { porLlamada: { grupo: grupoLlamada, etiqueta: politica.ETIQUETAS[grupoLlamada] } } : {}) });
  });
}

/**
 * La respuesta a una tarjeta ('chat:confirmar'). → { ok, confio }
 *   respuesta   { callId, permitir, confiar, porLlamada } de la interfaz
 *   pendientes  los de esperarTarjeta
 *   confiados   chat → Set de tools («no preguntar más en este chat»)
 *   aprobados   chat de la llamada → Set de grupos («Allow for this call»)
 *   epoca       la de la llamada en curso
 * La tool, el chat y el grupo son los de la tarjeta que espera, nunca los que
 * diga la respuesta: se aprueba lo que se mostró. Un `porLlamada` cuenta solo
 * si ESA tarjeta lo ofrecía (esperarTarjeta la marcó con su grupo), la
 * respuesta es permitir, y la llamada en la que se mostró sigue siendo la de
 * ahora (`epoca`): un clic sobre una tarjeta que quedó de una llamada que ya
 * terminó no deja nada aprobado para la siguiente. Lo aprobado vive en memoria
 * y nunca se escribe: se olvida al terminar la llamada (alCerrarLlamada).
 */
function contestarTarjeta(respuesta, { pendientes, confiados, aprobados, epoca = 0 }) {
  const { callId, permitir, confiar, porLlamada } = respuesta ?? {};
  const espera = pendientes.get(callId);
  if (!espera) return { ok: false, confio: false };
  let confio = false;
  // (la tool y el chat son los de la tarjeta que espera, no los que diga la
  // respuesta: confiar vale para lo que se mostró). Una tarjeta sin la
  // casilla (la de una llamada, la de la voz, la de un MCP que pregunta) no
  // confía aunque la respuesta lo diga: si no, un Allow en una llamada
  // dejaba esa tool sin tarjeta en los turnos escritos de ese chat.
  if (permitir === true && confiar === true && espera.chat && !espera.sinConfiar) {
    if (!confiados.has(espera.chat)) confiados.set(espera.chat, new Set());
    confiados.get(espera.chat).add(espera.name);
    confio = true;
  }
  if (permitir === true && porLlamada === true && espera.porLlamada && espera.chat && espera.epoca === epoca) {
    if (!aprobados.has(espera.chat)) aprobados.set(espera.chat, new Set());
    aprobados.get(espera.chat).add(espera.porLlamada);
  }
  espera.resolver(permitir === true);
  return { ok: true, confio };
}

function wire(rad, { llave, enlace = null }) {
  const activos = new Map(); // id del pedido -> AbortController

  // ---------- Las tools ----------
  const { shell } = require('electron');
  // Con el proveedor de mentira (el humo, las capturas) las tools no tocan
  // nada de verdad: trabajan en una carpeta adentro de los datos descartables
  // y lo que «borran» va a una papelera que es otra carpeta ahí mismo.
  // Tampoco abren nada: os_open anota lo que habría abierto.
  const taller = llave.SIMULADO && process.env.RAD_DATA ? path.join(process.env.RAD_DATA, 'workspace') : null;
  // La memoria: lo que cada agente recuerda del usuario de un chat a otro. Es
  // POR AGENTE desde la 1.18.0: ninguno ve ni anota en la de otro. Vive en un
  // documento que la interfaz no puede leer (empieza con _): el único que lo
  // escribe es este proceso, y la vista Memory pide cada cambio por su canal,
  // diciendo de qué agente. Una memoria de antes (una sola para todos) se
  // reparte la primera vez que se lee: ver `repartir` en memoria.cjs.
  const DOC_MEMORIA = '_memoria';
  const moduloMemoria = require('./memoria.cjs');
  const memoria = moduloMemoria.crearPorAgente({
    leer: () => rad.store.read(DOC_MEMORIA),
    escribir: (doc) => { rad.store.write(DOC_MEMORIA, doc).catch(() => {}); },
    alCambiar: (agente) => rad.send('memoria:evento', { agente }),
    migrar: (viejo) => moduloMemoria.repartir(viejo, {
      agentes: (rad.store.read('agentes')?.lista ?? []).map((a) => a?.id),
      chats: Array.isArray(rad.store.read('chats')?.lista) ? rad.store.read('chats').lista : [],
      leerChat: (id) => (/^[\w-]+$/.test(String(id)) ? rad.store.read(`chat-${id}`) : null),
    }),
  });
  /** La memoria de un agente que existe, o null. */
  const memoriaDe = (agente) => ((rad.store.read('agentes')?.lista ?? []).some((a) => a?.id === agente) ? memoria.de(agente) : null);
  // Las skills: procedimientos que el usuario les deja a sus agentes. Como la
  // memoria, en un documento que la interfaz no lee. Cuando un agente propone
  // una, la interfaz se entera para avisarle al usuario que hay algo que revisar.
  const DOC_SKILLS = '_skills';
  const skills = require('./skills.cjs').crear({
    leer: () => rad.store.read(DOC_SKILLS),
    escribir: (doc) => { rad.store.write(DOC_SKILLS, doc).catch(() => {}); },
    alCambiar: (aviso) => rad.send('skills:evento', { propuesta: aviso?.propuesta ?? null }),
  });
  // El glosario del usuario (main/glosario.cjs): un archivo suyo que va en el
  // system de los agentes que «saben cómo habla». Qué archivo, en un
  // documento que la interfaz no lee: le pregunta el estado por su canal.
  const DOC_GLOSARIO = '_glosario';
  const glosario = require('./glosario.cjs').crear({
    leer: () => rad.store.read(DOC_GLOSARIO),
    escribir: (doc) => rad.store.write(DOC_GLOSARIO, doc),
  });
  rad.handle('glosario:estado', () => glosario.estado());
  /** Pone el glosario en el pedido de un turno o de una tarea. */
  function ponerGlosario(pedido, sesion) {
    const bloque = glosario.bloque();
    if (!bloque) return;
    if (sesion) sesion.run.glosario = bloque;
    else pedido.instrucciones = [pedido.instrucciones, bloque].filter(Boolean).join('\n\n');
  }
  rad.handle('glosario:quitar', () => glosario.quitar());
  // Elegir el archivo: el diálogo del sistema. En el taller no se abre ningún
  // diálogo: «elige» un glosario de mentira de la corrida.
  rad.handle('glosario:elegir', async (_que, ctx) => {
    let ruta;
    if (taller) {
      ruta = path.join(taller, 'glossary.md');
      fs.mkdirSync(taller, { recursive: true });
      fs.writeFileSync(ruta, '<!-- written by the smoke test -->\n# Test glossary\n\n- **holi** — hello, said warmly.\n- **toy** — I am in; also short for "estoy".\n- **meno** — okay, said gently.\n', 'utf8');
    } else {
      const { dialog } = require('electron');
      const opciones = { title: 'User glossary', properties: ['openFile'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }], ...(glosario.archivo() ? { defaultPath: glosario.archivo() } : {}) };
      const r = ctx?.window ? await dialog.showOpenDialog(ctx.window, opciones) : await dialog.showOpenDialog(opciones);
      if (r.canceled || !r.filePaths[0]) return { ok: false, cancelado: true };
      ruta = r.filePaths[0];
    }
    return glosario.poner(ruta);
  });
  // Los chats de antes, para chat_search y chat_read: los documentos que guarda
  // la interfaz (`chats` con la lista y `chat-<id>` con los mensajes). Cada
  // agente ve solo los suyos: eso lo hace cumplir main/tools/chats.cjs.
  const chats = {
    lista: () => (Array.isArray(rad.store.read('chats')?.lista) ? rad.store.read('chats').lista : []),
    leer: (id) => (/^[\w-]+$/.test(String(id)) ? rad.store.read(`chat-${id}`) : null),
  };
  const paraLaMemoria = { memoria, skills, chats };
  // El canvas: los títulos de los chats (para su biblioteca) salen del
  // documento que guarda la interfaz, y cuando el agente borra uno se avisa
  // fuera del turno (el panel puede estar mirando otro chat).
  const paraElCanvas = {
    titulosDeChats: () => new Map((rad.store.read('chats')?.lista ?? []).map((c) => [c.id, c.titulo])),
    avisar: (canal, datos) => {
      if (canal === 'canvas:deleted') rad.send('canvas:evento', { tipo: 'borrado', convoId: datos?.convoId ?? null, canvas: datos?.canvas ?? null });
      // el agente cambió o borró una nota: el panel de notas se pone al día
      else if (canal === 'notes:changed') rad.send('notas:evento', { tipo: 'cambio' });
      else if (canal === 'notes:deleted') rad.send('notas:evento', { tipo: 'borrada', id: datos?.id ?? null, title: datos?.title ?? '' });
      // lo del navegador va con su mismo nombre: browser:state, :open, :atajo
      else if (String(canal).startsWith('browser:')) rad.send(canal, datos);
    },
  };
  // web_search: con qué busca lo elige el usuario en Settings (el documento
  // `busqueda`), y la llave es la del buscador elegido. DuckDuckGo no pide.
  const CON_LLAVE = new Set(['tavily', 'brave']);
  const buscador = () => { const p = rad.store.read('busqueda')?.proveedor; return CON_LLAVE.has(p) ? p : 'duckduckgo'; };
  const paraLaBusqueda = {
    webSearch: () => ({ provider: buscador(), maxResults: 5 }),
    getKey: (nombre) => (nombre === 'websearch' && CON_LLAVE.has(buscador()) ? llave.leer(rad.store, buscador()) : null),
  };
  // Los subagentes (la tool delegate): con qué modelo corre un hijo y cómo se
  // lo llama. De fábrica, el mismo del agente; en Settings se puede elegir
  // otro (el documento `subagentes`: { proveedor, modelo }).
  const destinoDeSubagentes = (run) => {
    const sa = rad.store.read('subagentes') ?? {};
    const elegido = RESPONDER[sa.proveedor] ? sa.proveedor : null;
    const proveedor = elegido ?? run.proveedor;
    const p = proveedores().proveedores.find((x) => x.id === proveedor);
    const modelo = elegido ? (String(sa.modelo ?? '').trim() || p?.inicial || '') : run.modelo;
    const m = p?.modelos.find((x) => x.id === modelo);
    const nombre = NOMBRES[proveedor] ?? String(proveedor ?? '');
    let error = null;
    if (!RESPONDER[proveedor]) error = 'the subagent provider is not set (Settings → Subagents)';
    else if (!modelo) error = `no model chosen for ${nombre}, the subagent provider (Settings → Subagents)`;
    else if (elegido && !m) error = `the subagent model '${modelo}' is not in ${nombre}'s list any more (Settings → Subagents)`;
    else if (m?.tools === false) error = `the subagent model '${modelo}' cannot use tools: pick another one (Settings → Subagents)`;
    else if (!llave.SIMULADO && !llave.leer(rad.store, proveedor)) error = `no API key set for ${nombre}, the subagent provider`;
    return { proveedor, modelo, nombre, mismo: !elegido, ve: proveedor === 'anthropic' || m?.vision === true, error };
  };
  const paraLosSubagentes = {
    subagentes: {
      destino: destinoDeSubagentes,
      // (el encargo de un subagente lleva la hora en que se le dio: es lo único que sabe del día)
      responder: (crudo, opciones) => {
        const viaja = hora.paraElProveedor({ ...crudo, mensajes: crudo.mensajes.map((m) => (m.rol === 'user' ? { ...m, t: Date.now() } : m)) });
        return llave.SIMULADO
          ? simulado.responder(viaja, opciones)
          : RESPONDER[viaja.proveedor](viaja, { ...opciones, key: llave.leer(rad.store, viaja.proveedor) });
      },
    },
  };
  // El navegador pinta su página encima de la ventana principal: hay que
  // saber cuál es (las ventanas de login que abre una página también son
  // ventanas) y dormirle la capa cuando la ventana no se ve.
  const electron = require('electron');
  // las páginas eligen su tema oscuro
  try { electron.nativeTheme.themeSource = 'dark'; } catch { /* sin nativeTheme: seguimos */ }
  let principal = null;
  const adoptar = (w) => {
    if (principal || !w || w.isDestroyed()) return;
    principal = w;
    for (const ev of ['minimize', 'hide']) w.on(ev, () => { try { herramientas.navegador.dormir(); } catch { /* sin navegador abierto */ } });
    for (const ev of ['restore', 'show']) w.on(ev, () => { try { herramientas.navegador.despertar(); } catch { /* sin navegador abierto */ } });
    w.on('closed', () => { principal = null; });
  };
  adoptar(electron.BrowserWindow.getAllWindows()[0]);
  electron.app.on('browser-window-created', (_e, w) => adoptar(w));
  const paraElNavegador = {
    ventana: () => (principal && !principal.isDestroyed() ? principal : null),
    // la corrida sabe si su modelo ve (lo anota el pedido, más abajo)
    modeloVe: (run) => run?.ve === true,
  };
  // ---------- Los servidores MCP ----------
  // Su configuración va en un documento reservado (`_mcp`: la interfaz no lo
  // puede leer) y sus secretos —variables de entorno y encabezados, que suelen
  // ser llaves— cifrados con safeStorage, como las llaves de las APIs. A la
  // interfaz le llega el estado sin esos valores. Ver main/mcp.cjs.
  const DOC_MCP = '_mcp';
  let avisarMcp = () => {}; // se arma más abajo, con el catálogo de tools
  const { safeStorage } = require('electron');
  // (el mismo cifrado guarda la llave del Atom Echo: ver voz.cjs)
  const cifrar = (texto) => { try { return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(texto).toString('base64') : null; } catch { return null; } };
  const descifrar = (blob) => { try { return safeStorage.decryptString(Buffer.from(String(blob), 'base64')); } catch { return null; } };
  const mcp = require('./mcp.cjs').crear({
    leer: () => rad.store.read(DOC_MCP),
    escribir: (doc) => rad.store.write(DOC_MCP, doc),
    cifrar,
    descifrar,
    alCambiar: () => avisarMcp(),
  });
  const paraMcp = { mcp };
  // la página escondida con la que fs_read y fs_view abren PDF, imágenes y videos
  const ojos = require('./ojos.cjs').crear();
  // ---------- Las tareas programadas ----------
  // Un pedido que un agente corre solo, a una hora o cada tanto; el resultado
  // queda en una bandeja (la pestaña Tasks). Las tareas y sus resultados van
  // en documentos reservados: el único que los escribe es este proceso. Ver
  // main/tareas.cjs; cómo corre cada una, en correrTarea, más abajo.
  const losAgentes = () => (Array.isArray(rad.store.read('agentes')?.lista) ? rad.store.read('agentes').lista : []);
  let corrimiento = 0; // (el humo adelanta el reloj de las tareas; en la app es 0)
  let ultimoAviso = null; // el último aviso de Windows que se mandó (o se habría mandado, en el humo)
  const tareas = require('./tareas.cjs').crear({
    leer: () => rad.store.read('_tareas'),
    escribir: (doc) => rad.store.write('_tareas', doc),
    leerBandeja: () => rad.store.read('_tareas_bandeja'),
    escribirBandeja: (doc) => rad.store.write('_tareas_bandeja', doc),
    correr: (tarea, o) => correrTarea(tarea, o),
    // una tarea no compite con un turno de chat en curso
    // (uno que espera un permiso no está trabajando: sin contestar, frenaba
    // todas las tareas hasta que alguien volviera a la PC)
    ocupado: () => activos.size > new Set([...pendientes.values()].map((p) => p.chat)).size,
    existeAgente: (id) => losAgentes().some((a) => a.id === id),
    ahora: () => Date.now() + corrimiento,
    alCambiar: (que) => rad.send('tareas:evento', { que }),
    // Terminó una corrida: un aviso de Windows, que al tocarlo trae la app a la pestaña Tasks.
    alTerminar: (r) => {
      // (el resultado es markdown: en el aviso va sin sus marcas)
      const cuerpo = (r.error ? `It failed: ${r.error}` : r.salida || 'It finished with no text.').replace(/^#+\s*/gm, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').slice(0, 220);
      ultimoAviso = { id: r.id, titulo: `BlackCode · ${r.titulo}`, cuerpo };
      if (taller) return; // (en el humo no se le manda un aviso de verdad al usuario)
      const { Notification } = require('electron');
      if (!Notification.isSupported()) return;
      const aviso = new Notification({ title: ultimoAviso.titulo, body: cuerpo, silent: false });
      aviso.on('click', () => { rad.tray?.show(); rad.send('tareas:abrir', { id: r.id }); });
      aviso.show();
    },
  });
  const paraLasTareas = { tareas: { tareas, agentes: losAgentes, alBorrar: (t) => rad.send('tareas:borrada', { id: t.id, titulo: t.titulo }) } };
  // …y el agente de otra PC, para ask_agent (main/enlace.cjs)
  const paraLosAgentes = enlace ? { otrosAgentes: { remoto: enlace.remoto, pedir: enlace.pedir, nombre: (id) => losAgentes().find((a) => a?.id === id)?.nombre ?? '', espejo: (aviso) => rad.send('enlace:espejo', aviso) } } : {};
  // ---------- La voz ----------
  // Darle una orden a un agente hablándole al Atom Echo: BlackCode se
  // conecta al Echo, transcribe la frase en esta máquina y se la pasa a la
  // interfaz, que la manda a un chat. Apagada de fábrica. Ver main/voz.cjs.
  // En el humo no hay ni Echo ni Whisper: los dos son de mentira, y el
  // guion los maneja por `voz:simular`.
  const ecoDeMentira = taller ? require('./eco-simulado.cjs').paraElHumo() : null;
  // (la respuesta hablada puede ir con ElevenLabs o Fish Audio: sus llaves son las de Settings › Providers)
  const voz = require('./voz.cjs').wire(rad, { taller, cifrar, descifrar, agentes: losAgentes, simulada: ecoDeMentira, llaveElevenlabs: () => llave.leer(rad.store, 'elevenlabs'), llaveFishaudio: () => llave.leer(rad.store, 'fishaudio') });
  // ---------- Telegram ----------
  // Hablarle a un agente desde Telegram, con un bot propio: este proceso lee
  // los mensajes del bot y le pasa a la interfaz los del dueño, como la voz.
  // Apagado de fábrica. Ver main/telegram.cjs. En el humo, Telegram es de
  // mentira (main/telegram-simulado.cjs) y el guion lo maneja por `telegram:simular`.
  require('./telegram.cjs').wire(rad, { cifrar, descifrar, voz, taller, simulado: taller ? require('./telegram-simulado.cjs').crear() : null });
  // ---------- La llamada de voz (ElevenLabs Agents) ----------
  // El endpoint de «custom LLM» al que ElevenLabs le pide cada respuesta: escucha
  // solo en 127.0.0.1, apagado de fábrica. Ver main/telefono.cjs. En el humo el
  // puerto lo elige el sistema y un ElevenLabs de mentira le pide respuestas
  // por `telefono:simular`.
  // (durante una llamada la voz entera queda en pausa: ver voz.enLlamada)
  // (`llamadas.paraElTurno`: qué puede hacer el agente en un turno de llamada, ver laLlamada)
  const llamadas = require('./telefono.cjs').wire(rad, { cifrar, descifrar, taller, voz, llaveElevenlabs: () => llave.leer(rad.store, 'elevenlabs') });
  if (taller) rad.handle('voz:simular', (que) => ({ ...ecoDeMentira.simular(que && typeof que === 'object' ? que : {}), llaveDeMentira: ecoDeMentira.llave }));
  // generate_image: la llave de Venice (la misma de los agentes de Venice), lo
  // que el usuario eligió en Settings (el modelo y el filtro de contenido
  // adulto) y, en el humo, sin red.
  const paraLasImagenes = { imagenes: { getKey: () => llave.leer(rad.store, 'venice'), ajustes: () => rad.store.read('imagenes') ?? {}, deMentira: Boolean(taller) } };
  // run_code dejó imágenes: van a la fila de esa llamada, en el chat.
  const alProducir = (run, imagenes) => run.notify('tool:artifact', { images: imagenes });
  if (taller) {
    fs.mkdirSync(path.join(taller, '.trash'), { recursive: true });
    const abiertos = path.join(taller, '.opened.log');
    const anotar = (que) => fs.promises.appendFile(abiertos, `${que}\n`);
    herramientas.iniciar({
      carpeta: taller,
      ojos,
      // (lo reservado es la carpeta entera de la app, no solo sus documentos;
      // en el humo el taller vive adentro y es del agente)
      reservada: path.dirname(rad.store.dir), permitidas: [taller],
      alProducir,
      ...paraElCanvas,
      ...paraElNavegador,
      ...paraLaBusqueda,
      ...paraLosSubagentes, ...paraLaMemoria, ...paraLasImagenes, ...paraMcp, ...paraLasTareas, ...paraLosAgentes,
      abrirAfuera: (u) => anotar(`url ${u}`),
      // las descargas del navegador, al taller y no a las Descargas de nadie
      descargas: path.join(taller, 'downloads'),
      // (y el margen en que una descarga se toma como del agente, 10 s, el humo
      // lo acorta para no esperarlo de verdad; fuera del humo, nunca)
      margenDescargaAgente: Number(process.env.BLACKCODE_MARGEN_DESCARGA_MS) || null,
      trash: (ruta) => fs.promises.rename(ruta, path.join(taller, '.trash', `${Date.now()}-${path.basename(ruta)}`)),
      // y no miran la pantalla de nadie: capturan una de mentira
      ...simulado.pantallaDeMentira(),
      shell: {
        openPath: async (p) => { await anotar(`open ${p}`); return ''; },
        openExternal: (u) => anotar(`url ${u}`),
        showItemInFolder: (p) => { anotar(`reveal ${p}`); },
      },
    });
    herramientas.setCwd(taller);
  } else {
    // Lo que las tools guardan (el taller de run_code, la base del agente)
    // va al lado de los documentos de la app, en su propia carpeta.
    const carpeta = path.join(path.dirname(rad.store.dir), 'tools');
    fs.mkdirSync(carpeta, { recursive: true });
    const { desktopCapturer, screen } = require('electron');
    herramientas.iniciar({ carpeta, ojos, reservada: path.dirname(rad.store.dir), alProducir, trash: (ruta) => shell.trashItem(ruta), shell, capturador: desktopCapturer, pantallas: screen, ...paraElCanvas, ...paraElNavegador, ...paraLaBusqueda, ...paraLosSubagentes, ...paraLaMemoria, ...paraLasImagenes, ...paraMcp, ...paraLasTareas, ...paraLosAgentes, abrirAfuera: (u) => shell.openExternal(u) });
    herramientas.setCwd(rad.store.read(DOC_TOOLS)?.carpeta);
  }
  // Al salir, lo que quedó corriendo en segundo plano se mata.
  require('electron').app.on('before-quit', () => { herramientas.cerrar(); ojos.cerrar(); });
  // Los servidores MCP activos se conectan al abrir la app, de a uno y sin
  // frenar nada (un local puede tardar: npx baja el paquete la primera vez).
  // Al salir se cierran: los locales son procesos hijos.
  mcp.conectarActivos().catch(() => {});
  // La salida los espera (con tope): bajar lo que lanzó un `npx` lleva un
  // momento, y si la app se iba antes quedaba corriendo para siempre.
  {
    const { app } = require('electron');
    let cerrados = false;
    let cerrando = null;
    app.on('before-quit', (ev) => {
      if (cerrados || (!cerrando && !mcp.hayProcesos())) { if (!cerrando) mcp.cerrar().catch(() => {}); return; }
      ev.preventDefault();
      cerrando ??= Promise.race([mcp.cerrar().catch(() => {}), new Promise((r) => setTimeout(r, 4000))])
        .then(() => { cerrados = true; app.quit(); });
    });
  }
  // El latido de las tareas programadas: cada 30 s, y una vez a los 3 s de
  // abrir (lo que tocaba con la app cerrada corre ahí, una vez).
  tareas.arrancar();
  require('electron').app.on('before-quit', () => { tareas.parar(); tareas.frenar(); });
  // La terminal del panel: una shell del USUARIO, que abre donde están
  // trabajando las tools. Ninguna tool llega a ella (ver terminal.cjs). En el
  // humo es una shell sin el profile de nadie.
  // ---------- La carpeta de trabajo ----------
  // Cada chat tiene la suya (la guarda la interfaz, con el chat) y viaja en
  // cada pedido. Lo que se guarda acá es la de INICIO: donde arranca un chat
  // nuevo. Hasta la 0.16.0 había una sola carpeta para toda la app, que se
  // movía con el `cd` de cualquier agente y no se veía en ningún lado: un
  // agente terminaba parado donde lo había dejado otro. Esa última carpeta
  // global es la de inicio con la que arranca quien actualiza.
  const esCarpeta = (d) => { try { return typeof d === 'string' && Boolean(d) && fs.statSync(d).isDirectory(); } catch { return false; } };
  let carpetaInicio = herramientas.getCwd();
  require('./terminal.cjs').wire(rad, { getCwd: () => carpetaInicio, deMentira: Boolean(taller) });
  rad.handle('chat:carpeta-inicio', (dir) => {
    if (typeof dir !== 'string') return { ok: true, carpeta: carpetaInicio };
    if (!esCarpeta(dir)) return { ok: false, error: 'That folder does not exist.' };
    carpetaInicio = path.resolve(dir);
    herramientas.setCwd(carpetaInicio);
    if (!taller) rad.store.write(DOC_TOOLS, { carpeta: carpetaInicio }).catch(() => {});
    return { ok: true, carpeta: carpetaInicio };
  });
  rad.handle('chat:carpeta-existe', (dir) => esCarpeta(dir));
  // Elegir una carpeta: el diálogo del sistema. En el humo no se abre ningún
  // diálogo: «elige» una carpeta de la corrida.
  rad.handle('chat:elegir-carpeta', async (desde, ctx) => {
    if (taller) { const d = path.join(taller, 'picked'); fs.mkdirSync(d, { recursive: true }); return d; }
    const { dialog } = require('electron');
    const ventana = ctx?.window ?? desde?.window ?? null;
    const opciones = { title: 'Choose a folder', defaultPath: esCarpeta(desde) ? desde : carpetaInicio, properties: ['openDirectory'] };
    const r = ventana ? await dialog.showOpenDialog(ventana, opciones) : await dialog.showOpenDialog(opciones);
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  rad.handle('chat:abrir-carpeta', async (dir) => {
    if (!esCarpeta(dir)) return { ok: false };
    if (!taller) await shell.openPath(dir);
    return { ok: true };
  });
  const pendientes = new Map(); // callId -> { name, chat, sinConfiar, porLlamada?, epoca?, resolver } de la tarjeta que espera (ver esperarTarjeta)
  // Lo aprobado con «Allow for this call» (1.44.0): chat de la llamada → Set de
  // grupos de llamada-politica.cjs. SOLO en memoria, nunca en un documento:
  // vale para esa llamada y nada más. Se vacía entero cada vez que una llamada
  // termina o su sesión se cierra (alCerrarLlamada de telefono.cjs, por el
  // camino que sea), y `epocaLlamada` avanza: una tarjeta que se mostró en una
  // llamada ya terminada no aprueba nada para la siguiente (contestarTarjeta).
  // (a la defensiva: un telefono.cjs sin alCerrarLlamada no rompe el chat)
  const aprobadosLlamada = new Map();
  let epocaLlamada = 0;
  llamadas.alCerrarLlamada?.(() => { aprobadosLlamada.clear(); epocaLlamada++; });
  // El plazo de la tarjeta de una llamada. En el humo se puede acortar con
  // BLACKCODE_PLAZO_TARJETA_MS, para no esperar 20 s de verdad; fuera del humo, nunca.
  const plazoTarjeta = taller && Number(process.env.BLACKCODE_PLAZO_TARJETA_MS) > 0 ? Number(process.env.BLACKCODE_PLAZO_TARJETA_MS) : PLAZO_TARJETA_MS;
  // Las tools que el usuario dejó de confirmar, chat por chat: chat → Set de
  // nombres. Por tool y no por chat (1.40.0): tildar «no preguntar más» en un
  // fs_read dejaba correr sin tarjeta también el shell y el fs_delete de ese
  // chat (auditoría, 02/12/2026). En memoria: al reabrir la app, vuelve a
  // preguntar. Settings > Tools las muestra y las olvida.
  const confiados = new Map();
  const confiada = (chat, name) => confiados.get(String(chat))?.has(String(name)) === true;
  const listaConfiados = () => [...confiados].filter(([, s]) => s.size).map(([chat, s]) => ({ chat, tools: [...s].sort() }));
  const avisarConfiados = () => rad.send('chat:confiados', listaConfiados());
  rad.handle('chat:confiados', listaConfiados);
  // (sin chat: todas; con chat: las de ese chat; con tool también: solo esa)
  rad.handle('chat:olvidar-confiados', (que) => {
    const chat = typeof que?.chat === 'string' ? que.chat : null;
    const tool = typeof que?.tool === 'string' ? que.tool : null;
    if (!chat) confiados.clear();
    else if (tool) confiados.get(chat)?.delete(tool);
    else confiados.delete(chat);
    avisarConfiados();
    return { ok: true, confiados: listaConfiados() };
  });
  const recortar = (args) => Object.fromEntries(Object.entries(args || {}).map(([k, v]) => {
    const t = typeof v === 'string' ? v : JSON.stringify(v);
    return [k, t.length > ARG_MAX ? `${t.slice(0, ARG_MAX)}… (${t.length - ARG_MAX} more characters)` : t];
  }));

  // (la carpeta del catálogo es la de inicio, no la última por donde anduvo un agente)
  const catalogoTools = () => ({ ...herramientas.catalogo(), carpeta: carpetaInicio });
  rad.handle('chat:tools', catalogoTools);
  // Un servidor MCP conectó, se cayó, se quitó o cambió: a la interfaz le llega
  // su estado (sin secretos) y el catálogo de tools, que trae un grupo por servidor.
  avisarMcp = () => { rad.send('mcp:estado', mcp.lista()); rad.send('chat:tools', catalogoTools()); };
  // El nombre de un chat, puesto por un modelo (ver titulo.cjs). Es un pedido
  // suelto, sin tools ni sesión, al mismo `responder` de un turno. La
  // interfaz lo pide una vez, con el primer mensaje, si el usuario lo tiene
  // prendido en Settings.
  const titular = require('./titulo.cjs').crear({
    responder: (proveedor, pedido, opciones) => RESPONDER[proveedor](pedido, opciones),
    getKey: (proveedor) => (RESPONDER[proveedor] ? llave.leer(rad.store, proveedor) : null),
    deMentira: llave.SIMULADO,
  });
  rad.handle('chat:titular', (que) => titular(que && typeof que === 'object' ? que : {}));

  // En el humo, el guion hace que guardar una nota o el Core falle (un disco
  // lleno): es la única forma de ver qué pasa con lo que se escribió.
  let fallaGuardar = false;
  const fallar = () => { if (fallaGuardar) throw new Error('smoke: could not write'); };

  // ---------- Las notas ----------
  // Los canales de su vista. Los cuerpos son los de NeonCode (notas.cjs): cada
  // uno ataja sus errores y contesta un valor que la vista puede leer.
  {
    const n = herramientas.notas.ipc;
    if (taller) rad.handle('humo:fallar', (que) => { fallaGuardar = que === true; });
    rad.handle('notas:lista', () => n.list());
    rad.handle('notas:crear', (que) => n.create(que ?? {}));
    rad.handle('notas:guardar', (que) => { fallar(); return n.update(que ?? {}); });
    rad.handle('notas:borrar', (id) => n.remove(id));
    rad.handle('notas:fijar', (que) => n.pin(que ?? {}));
    rad.handle('notas:mover', (que) => n.setFolder(que ?? {}));
    rad.handle('notas:restaurar', (id) => n.restore(id));
    rad.handle('notas:carpetas', () => n.foldersList());
    rad.handle('notas:carpeta-crear', (nombre) => n.foldersCreate(nombre));
    rad.handle('notas:carpeta-renombrar', (que) => n.foldersRename(que ?? {}));
    rad.handle('notas:carpeta-borrar', (id) => n.foldersDelete(id));
  }

  // ---------- La memoria ----------
  // Los canales de su vista. La lista se cambia de a una entrada; el Core es
  // un texto y viaja con la `base` con la que se abrió (ver memoria.cjs).
  // (cada pedido dice de qué agente: la vista muestra uno a la vez)
  const NO_AGENTE = { ok: false, error: 'no such agent' };
  // Los documentos que al abrir estaban rotos o tomados (packages/core/main/store.cjs,
  // `issues`): la interfaz los cuenta, para que un agentes.json perdido no sea
  // un agente nuevo sin explicación (auditoría del 02/12/2026).
  rad.handle('datos:problemas', () => rad.store.issues.map((p) => ({ ...p })));
  rad.handle('memoria:leer', (que) => memoriaDe(que?.agente)?.estado() ?? null);
  rad.handle('memoria:core', (que) => { fallar(); const m = memoriaDe(que?.agente); return m ? m.ponerCore(que?.texto, que?.base) : null; });
  rad.handle('memoria:agregar', (que) => memoriaDe(que?.agente)?.agregar({ hecho: que?.hecho, detalle: que?.detalle, de: 'user' }) ?? NO_AGENTE);
  rad.handle('memoria:editar', (que) => memoriaDe(que?.agente)?.editar(String(que?.id ?? ''), { hecho: que?.hecho, detalle: que?.detalle }) ?? NO_AGENTE);
  rad.handle('memoria:borrar', (que) => memoriaDe(que?.agente)?.borrar(String(que?.id ?? '')) ?? NO_AGENTE);

  // ---------- Las skills ----------
  // Los canales de su vista. Aprobar y descartar una propuesta son del
  // usuario: no hay tool que llegue a esos dos.
  rad.handle('skills:leer', () => skills.estado());
  rad.handle('skills:guardar', (que) => skills.guardar({ nombre: que?.nombre, descripcion: que?.descripcion, cuerpo: que?.cuerpo, original: que?.original ?? null }));
  rad.handle('skills:activar', (que) => skills.activar(String(que?.nombre ?? ''), que?.activa === true));
  rad.handle('skills:borrar', (nombre) => skills.borrar(String(nombre ?? '')));
  rad.handle('skills:revisar', (nombre) => skills.revisar(String(nombre ?? '')));
  // (con la huella de lo que se leyó; un celu viejo manda solo el nombre)
  rad.handle('skills:aprobar', (p) => (p && typeof p === 'object' ? skills.aprobar(String(p.nombre ?? ''), typeof p.huella === 'string' ? p.huella : null) : skills.aprobar(String(p ?? ''))));
  rad.handle('skills:descartar', (nombre) => skills.descartar(String(nombre ?? '')));
  rad.handle('skills:de-md', (que) => require('./skills.cjs').deMd(que?.texto, que?.archivo));

  // ---------- El navegador ----------
  // Los canales de su panel. Los cuerpos son los de NeonCode (navegador.cjs).
  {
    const nav = herramientas.navegador.ipc;
    const canales = {
      attach: 'attach', bounds: 'bounds', panel: 'panel', visible: 'visible', state: 'state', navigate: 'navigate',
      'tab-new': 'tabNew', 'tab-go': 'tabGo', 'tab-close': 'tabClose',
      back: 'back', forward: 'forward', reload: 'reload', stop: 'stop',
      capture: 'capture', freeze: 'freeze', external: 'external', 'download-show': 'descargaMostrar',
      'fav-list': 'favList', 'fav-toggle': 'favToggle', 'fav-remove': 'favRemove', 'fav-rename': 'favRename', 'fav-open': 'favOpen',
      'hist-list': 'histList', 'hist-remove': 'histRemove', 'hist-clear': 'histClear', 'hist-open': 'histOpen',
    };
    for (const [canal, fn] of Object.entries(canales)) rad.handle(`browser:${canal}`, async (arg) => (await nav[fn](arg)) ?? null);
  }

  // ---------- Los servidores MCP, para Settings ----------
  rad.handle('mcp:lista', () => ({ disponible: mcp.disponible(), servidores: mcp.lista() }));
  rad.handle('mcp:guardar', (entrada) => mcp.guardar(entrada && typeof entrada === 'object' ? entrada : {}));
  rad.handle('mcp:quitar', (id) => mcp.quitar(String(id ?? '')));
  rad.handle('mcp:ajustar', (que) => mcp.ajustar(String(que?.id ?? ''), que && typeof que === 'object' ? que : {}));
  rad.handle('mcp:reconectar', async (id) => { await mcp.reconectar(String(id ?? '')); return { ok: true }; });
  rad.handle('mcp:pegar', (crudo) => mcp.pegar(typeof crudo === 'string' ? crudo.slice(0, 200000) : ''));

  // ---------- Las imágenes generadas ----------
  // Lo que generate_image guarda son archivos; la interfaz los pide por su
  // ruta, y solo se le dan los de esa carpeta (imagenes.esMia).
  {
    const img = herramientas.imagenes;
    const esta = (archivo) => img.esMia(archivo) && fs.existsSync(path.resolve(archivo));
    rad.handle('imagenes:modelos', async (fresco) => {
      const corto = ({ id, nombre, precio }) => ({ id, nombre, precio });
      try {
        const modelos = (await img.modelos({ fresco: fresco === true })).map(corto);
        // (los que editan son otra lista; si esa falla, generar sigue andando)
        const edicion = await img.modelosEdicion({ fresco: fresco === true }).then((l) => l.map(corto), () => []);
        return { ok: true, modelos, edicion };
      } catch (err) { return { ok: false, error: String(err?.message || err) }; }
    });
    rad.handle('imagenes:ver', (archivo) => img.leer(archivo));
    // En el humo no se abre nada del sistema: se contesta como si.
    rad.handle('imagenes:abrir', async (archivo) => { if (!esta(archivo)) return { ok: false }; if (!taller) await shell.openPath(path.resolve(archivo)); return { ok: true }; });
    rad.handle('imagenes:mostrar', (archivo) => { if (!esta(archivo)) return { ok: false }; if (!taller) shell.showItemInFolder(path.resolve(archivo)); return { ok: true }; });
    rad.handle('imagenes:guardar-como', async (archivo, ctx) => {
      if (!esta(archivo)) return { ok: false, error: 'That image file is gone.' };
      let destino;
      if (taller) {
        destino = path.join(taller, 'exports', path.basename(archivo));
        fs.mkdirSync(path.dirname(destino), { recursive: true });
      } else {
        const { dialog, app } = require('electron');
        const opciones = { title: 'Save image', defaultPath: path.join(app.getPath('pictures'), path.basename(archivo)) };
        const r = ctx?.window ? await dialog.showSaveDialog(ctx.window, opciones) : await dialog.showSaveDialog(opciones);
        if (r.canceled || !r.filePath) return { ok: false, cancelado: true };
        destino = r.filePath;
      }
      try { fs.copyFileSync(path.resolve(archivo), destino); return { ok: true, destino }; } catch (err) { return { ok: false, error: String(err?.message || err) }; }
    });

    // Las imágenes que viajan adentro del chat (la captura de screen_capture,
    // un gráfico de run_code) no tienen archivo: para abrirlas afuera se
    // escriben en la temporal (una por contenido), y «Save as…» las escribe
    // donde diga el usuario. Solo se acepta una imagen en base64, con tope.
    const EXT_DATO = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
    const deDato = (pedido) => {
      const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(pedido?.dataUrl ?? ''));
      if (!m || m[2].length > 60 * 1024 * 1024) return null;
      const ext = EXT_DATO[m[1]];
      const base = String(pedido?.nombre ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'image';
      return { bytes: Buffer.from(m[2], 'base64'), nombre: `${base}.${ext}` };
    };
    rad.handle('imagenes:abrir-dato', async (pedido) => {
      const d = deDato(pedido);
      if (!d) return { ok: false };
      const hash = require('node:crypto').createHash('sha1').update(d.bytes).digest('hex').slice(0, 12);
      const dir = path.join(taller ?? require('node:os').tmpdir(), 'BlackCode-images');
      const archivo = path.join(dir, `${path.parse(d.nombre).name}-${hash}${path.extname(d.nombre)}`);
      try {
        fs.mkdirSync(dir, { recursive: true });
        if (!fs.existsSync(archivo)) fs.writeFileSync(archivo, d.bytes);
        if (!taller) { const err = await shell.openPath(archivo); if (err) return { ok: false, error: err }; }
        return { ok: true };
      } catch (err) { return { ok: false, error: String(err?.message || err) }; }
    });
    // Exportar un chat (1.9.0; el .html desde la 1.45.0): el texto lo arma la
    // interfaz (renderer/exportar.js); acá se elige dónde y se escribe. En el
    // humo va a la carpeta de mentira, sin diálogo.
    rad.handle('chat:exportar', async (pedido, ctx) => {
      const texto = typeof pedido?.texto === 'string' ? pedido.texto : '';
      const ext = pedido?.formato === 'html' ? 'html' : 'md';
      const base = path.basename(String(pedido?.nombre ?? `Chat.${ext}`)).replace(/[<>:"/\\|?*]+/g, ' ').trim() || `Chat.${ext}`;
      const nombre = base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
      if (!texto) return { ok: false, error: 'There is nothing to export.' };
      let destino;
      if (taller) {
        destino = path.join(taller, 'exports', nombre);
        fs.mkdirSync(path.dirname(destino), { recursive: true });
      } else {
        const { dialog, app } = require('electron');
        const filtro = ext === 'html' ? { name: 'Web page', extensions: ['html'] } : { name: 'Markdown', extensions: ['md'] };
        const opciones = { title: 'Export chat', defaultPath: path.join(app.getPath('documents'), nombre), filters: [filtro] };
        const r = ctx?.window ? await dialog.showSaveDialog(ctx.window, opciones) : await dialog.showSaveDialog(opciones);
        if (r.canceled || !r.filePath) return { ok: false, cancelado: true };
        destino = r.filePath;
      }
      try { fs.writeFileSync(destino, texto, 'utf8'); return { ok: true, destino }; } catch (err) { return { ok: false, error: String(err?.message || err) }; }
    });
    rad.handle('imagenes:guardar-dato', async (pedido, ctx) => {
      const d = deDato(pedido);
      if (!d) return { ok: false, error: 'That is not an image.' };
      let destino;
      if (taller) {
        destino = path.join(taller, 'exports', d.nombre);
        fs.mkdirSync(path.dirname(destino), { recursive: true });
      } else {
        const { dialog, app } = require('electron');
        const opciones = { title: 'Save image', defaultPath: path.join(app.getPath('pictures'), d.nombre) };
        const r = ctx?.window ? await dialog.showSaveDialog(ctx.window, opciones) : await dialog.showSaveDialog(opciones);
        if (r.canceled || !r.filePath) return { ok: false, cancelado: true };
        destino = r.filePath;
      }
      try { fs.writeFileSync(destino, d.bytes); return { ok: true, destino }; } catch (err) { return { ok: false, error: String(err?.message || err) }; }
    });
  }

  // ---------- El canvas ----------
  // Lo que usa su panel. A diferencia de la tool, estos canales no están
  // acotados a un chat: la biblioteca muestra los de todos.
  const lienzo = herramientas.canvas;
  rad.handle('canvas:lista', (chat) => (chat ? lienzo.store.listByConversation(String(chat)) : []));
  rad.handle('canvas:todos', () => lienzo.listarTodos());
  rad.handle('canvas:abrir', (id) => lienzo.store.get(String(id ?? '')) ?? null);
  rad.handle('canvas:guardar', (cambio) => lienzo.guardar(cambio ?? {}) ?? null);
  rad.handle('canvas:borrar', (que) => lienzo.store.remove(String(que?.id ?? ''), que?.convoId ?? null));
  rad.handle('canvas:restaurar', (id) => lienzo.store.restore(String(id ?? '')) ?? null);
  // Se borró un chat: sus canvas quedan sueltos, en la biblioteca.
  // (con el agente de esos chats: sus canvas siguen siendo de él, 1.8.2)
  rad.handle('canvas:huerfanos', (pedido) => {
    const chats = Array.isArray(pedido) ? pedido : Array.isArray(pedido?.chats) ? pedido.chats : [];
    const agente = typeof pedido?.agente === 'string' ? pedido.agente : null;
    for (const c of chats) lienzo.store.orphanConversation(String(c), agente);
    return { ok: true };
  });
  // Se borró un AGENTE (1.18.1): se lleva todo lo suyo. Sus canvas (también los
  // de la papelera) y su memoria entera, About you incluido. Fran: «que se
  // lleve todo a la tumba». `chats` son los suyos, que la interfaz ya soltó:
  // con ellos se reconocen los canvas de antes de la 1.8.2, que no anotaban
  // su agente. Las tareas se van por su lado (tareas:sin-agente).
  rad.handle('agente:enterrar', (pedido) => {
    const agente = typeof pedido?.agente === 'string' ? pedido.agente.trim() : '';
    if (!agente) return { ok: false, error: 'no such agent' };
    const chats = Array.isArray(pedido?.chats) ? pedido.chats.map(String) : [];
    let canvas = 0;
    try { canvas = lienzo.store.removeByAgent(agente, chats); } catch { canvas = 0; }
    const memoriaBorrada = memoria.olvidar(agente);
    return { ok: true, canvas, memoria: memoriaBorrada };
  });
  rad.handle('canvas:exportar', async (c) => {
    let nombre = lienzo.nombreDeExport({ title: c?.title, kind: c?.kind, language: c?.language });
    // un canvas que ya se llama «sum.js» no sale como «sum.js.js»
    const ext = path.extname(nombre);
    if (ext && nombre.slice(0, -ext.length).toLowerCase().endsWith(ext.toLowerCase())) nombre = nombre.slice(0, -ext.length);
    try {
      let destino;
      if (taller) {
        // en el humo no se abre un diálogo: va a una carpeta de la corrida
        destino = path.join(taller, 'exports', nombre);
        fs.mkdirSync(path.dirname(destino), { recursive: true });
      } else {
        const { dialog, BrowserWindow } = require('electron');
        const ventana = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
        const r = await dialog.showSaveDialog(ventana, { title: 'Export canvas', defaultPath: nombre });
        if (r.canceled || !r.filePath) return { ok: false, canceled: true };
        destino = r.filePath;
      }
      await fs.promises.writeFile(destino, String(c?.content ?? ''), 'utf8');
      return { ok: true, path: destino };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });
  // (qué cuenta de la respuesta lo decide contestarTarjeta, arriba)
  rad.handle('chat:confirmar', (respuesta) => {
    const r = contestarTarjeta(respuesta, { pendientes, confiados, aprobados: aprobadosLlamada, epoca: epocaLlamada });
    if (r.confio) avisarConfiados();
    return { ok: r.ok };
  });

  // ---------- Los modelos ----------
  const guardado = (doc, deMentira) => (llave.SIMULADO ? deMentira : rad.store.read(doc) ?? { lista: [], inicial: '' });
  const proveedores = () => {
    const deLaApi = guardado(DOC_ANTHROPIC, null);
    const a = deLaApi?.lista?.length && deLaApi.formato === FORMATO_ANTHROPIC ? deLaApi : { lista: anthropic.MODELOS, inicial: anthropic.MODELO_INICIAL };
    // (el proveedor necesita saber con qué esfuerzo va cada uno y si tiene respaldo)
    anthropic.recordar(a.lista);
    const v = guardado(DOC_VENICE, simulado.VENICE);
    const o = guardado(DOC_OPENROUTER, simulado.OPENROUTER);
    // (el proveedor necesita saber cuánto puede escribir cada modelo: ver openrouter.cjs)
    openrouter.recordar(o.lista);
    const ol = guardado(DOC_OLLAMA, simulado.OLLAMA);
    // (y el de Ollama, cómo se le apaga el razonamiento a cada uno: ver ollama.cjs)
    ollama.recordar(ol.lista);
    return {
      proveedores: [
        { id: 'anthropic', nombre: NOMBRES.anthropic, modelos: a.lista, inicial: a.inicial },
        { id: 'venice', nombre: NOMBRES.venice, modelos: v.lista ?? [], inicial: v.inicial ?? '' },
        // (con buscador en la interfaz: son cientos)
        { id: 'openrouter', nombre: NOMBRES.openrouter, modelos: o.lista ?? [], inicial: o.inicial ?? '', buscador: true },
        { id: 'ollama', nombre: NOMBRES.ollama, modelos: ol.lista ?? [], inicial: ol.inicial ?? '' },
      ],
    };
  };

  // Trae la lista de un proveedor y avisa. Solo si hay una llave de ese
  // proveedor: sin ella nadie va a usar esos modelos, y la app no llama a
  // nadie por las dudas. (Las de OpenRouter y Ollama no piden la llave, pero
  // tampoco se traen sin ella.)
  const LISTAS = {
    anthropic: { doc: DOC_ANTHROPIC, formato: FORMATO_ANTHROPIC, traer: (key, signal) => anthropic.modelos({ key, signal }) },
    venice: { doc: DOC_VENICE, formato: FORMATO_VENICE, traer: (key, signal) => venice.modelos({ key, signal }) },
    openrouter: { doc: DOC_OPENROUTER, formato: FORMATO_OPENROUTER, traer: (_key, signal) => openrouter.modelos({ signal }) },
    ollama: { doc: DOC_OLLAMA, formato: FORMATO_OLLAMA, traer: (_key, signal) => ollama.modelos({ signal }) },
  };
  const trayendo = new Set();
  async function traerLista(id, { forzar = false } = {}) {
    const l = LISTAS[id];
    if (llave.SIMULADO || trayendo.has(id)) return;
    const key = llave.leer(rad.store, id);
    if (!key) return;
    const viejo = rad.store.read(l.doc);
    if (!forzar && viejo?.lista?.length && viejo.formato === l.formato && Date.now() - (viejo.cuando ?? 0) < VENCE_MS) return;
    trayendo.add(id);
    try {
      const nuevo = await l.traer(key, AbortSignal.timeout(ESPERA_MODELOS_MS));
      if (nuevo.lista.length) {
        await rad.store.write(l.doc, { ...nuevo, formato: l.formato, cuando: Date.now() });
        // (si vino igual no se avisa: Settings rearma sus selects con cada aviso,
        // y uno que esté abierto se cerraría solo)
        const igual = viejo?.formato === l.formato && JSON.stringify([viejo.lista, viejo.inicial]) === JSON.stringify([nuevo.lista, nuevo.inicial]);
        if (!igual) rad.send('chat:modelos', proveedores());
      }
    } catch (err) {
      console.warn(`[blackcode] no se pudo traer la lista de modelos de ${NOMBRES[id]}: ${err.message}`);
    } finally {
      trayendo.delete(id);
    }
  }

  const repasarListas = () => { for (const id of Object.keys(LISTAS)) traerLista(id); };
  setInterval(repasarListas, REPASO_MS).unref();

  rad.handle('chat:modelos', () => {
    // en segundo plano: el arranque no espera a la red
    repasarListas();
    return proveedores();
  });

  // El saldo de la cuenta de OpenRouter, para su tarjeta en Settings. Se pide
  // cada vez que se mira (no se guarda): es plata, y cambia con cada turno.
  rad.handle('openrouter:saldo', async () => {
    if (llave.SIMULADO) return { saldo: llave.leer(rad.store, 'openrouter') ? 7.5 : null };
    const key = llave.leer(rad.store, 'openrouter');
    return { saldo: key ? await openrouter.saldo(key) : null };
  });

  // ---------- El pedido ----------
  // Lo que puede hacer el agente en un turno de llamada, leído en el proceso
  // principal de lo que Fran dejó en Settings › Calls (`_telefono`), nunca del
  // pedido de la interfaz: la interfaz es la que recibe lo que se dijo, y que
  // ella decidiera los permisos sería que lo dicho decida. Nunca tira: ante un
  // error, todo apagado (por defecto, negar).
  //   actuar   el nivel de cada grupo, 'off' | 'ask' | 'allow' (van a
  //            run.telefono: qué tools se ofrecen; y a reglaDeLlamada: cuáles
  //            piden tarjeta)
  //   carpeta  la de las llamadas, creada si faltaba; '' si todos los grupos
  //            están en 'off' (el turno queda en la carpeta del chat, como
  //            antes, y Documentos no se toca) o si no se pudo crear (y
  //            entonces lo de archivos en 'ask' pide tarjeta también para crear)
  //   grupos   el nivel de los grupos que el agente puede usar de verdad (alguna
  //            de sus tools es de ese grupo), 'off' para los demás: para la
  //            nota, que no prometa lo que no hay y diga qué pregunta y qué no
  // Con niveles, `actuar[g]` es SIEMPRE un texto ('off' también es verdadero):
  // «¿está prendido?» se pregunta con politica.prendido.
  function laLlamada(pedido) {
    let actuar = politica.normalizar(null);
    let carpeta = '';
    try {
      const t = llamadas.paraElTurno();
      actuar = politica.normalizar(t.actuar);
      if (politica.NOMBRES_GRUPOS.some((g) => politica.prendido(actuar, g)) && typeof t.carpeta === 'string' && t.carpeta) {
        try { fs.mkdirSync(t.carpeta, { recursive: true }); } catch (err) { console.warn(`[blackcode] no se pudo crear la carpeta de las llamadas: ${err?.message ?? err}`); }
        if (esCarpeta(t.carpeta)) carpeta = t.carpeta;
      }
    } catch (err) {
      console.warn(`[blackcode] no se pudo leer qué puede la llamada: ${err?.message ?? err}`);
      actuar = politica.normalizar(null);
      carpeta = '';
    }
    const grupos = Object.fromEntries(politica.NOMBRES_GRUPOS.map((g) => [g, politica.prendido(actuar, g) && politica.GRUPOS[g].some((n) => pedido.tools.includes(n)) ? actuar[g] : 'off']));
    return { actuar, carpeta, grupos };
  }

  rad.handle('chat:enviar', (crudo) => {
    const pedido = limpiar(crudo);
    // (antes de las notas: la de la llamada depende de esto)
    if (pedido.telefono) pedido.llamada = laLlamada(pedido);
    // Un turno que se dijo y que se va a contestar en voz alta: el agente lo
    // sabe, así contesta para ser oído (corto, sin markdown).
    if (pedido.voz && voz.hablaActiva()) pedido.instrucciones = [pedido.instrucciones, require('./voz.cjs').VOICE_NOTE].filter(Boolean).join('\n\n');
    // Uno que vino de Telegram: el agente sabe que lo leen en el celu (y, si
    // era un audio, que lo que conteste se va a oír).
    else if (pedido.telegram) pedido.instrucciones = [pedido.instrucciones, pedido.telegram === 'voz' ? require('./telegram.cjs').TELEGRAM_VOICE_NOTE : require('./telegram.cjs').TELEGRAM_NOTE].filter(Boolean).join('\n\n');
    // Uno de una llamada de voz: lo que escriba se dice en voz alta mientras
    // llega, y la nota le dice qué puede hacer en la llamada (con todo
    // apagado, que sus tools solo leen).
    else if (pedido.telefono) pedido.instrucciones = [pedido.instrucciones, require('./telefono.cjs').notaLlamada(pedido.llamada.grupos, pedido.llamada.carpeta, pedido.tools)].filter(Boolean).join('\n\n');
    // Uno que encargó el agente de otra PC: quién habla, y que su palabra no autoriza nada.
    if (pedido.enlace) pedido.instrucciones = [pedido.instrucciones, notaEncargo(pedido.enlace)].filter(Boolean).join('\n\n');
    const avisar =(tipo, extra = {}) => rad.send('chat:evento', { id: pedido.id, tipo, ...extra });
    const control = new AbortController();
    activos.set(pedido.id, control);
    // Todo lo que arma el turno va en un try: si algo tira antes de que el
    // trabajo arranque (un MCP al listar sus tools, una sesión que no se puede
    // armar), el turno se cierra con su error. Hasta la 1.36.0 el pedido
    // quedaba en `activos` para siempre: el chat no terminaba nunca y las
    // tareas programadas no volvían a correr hasta reiniciar (auditoría, 02/12/2026).
    try {
      return empezarTurno(pedido, control, avisar);
    } catch (err) {
      activos.delete(pedido.id);
      avisar('error', { mensaje: `The turn could not start: ${err?.message ?? err}` });
      return { ok: true };
    }
  });

  // El vigía del turno: lo corta si el proveedor se queda mudo. Es de
  // inactividad, no de duración (una respuesta larga es legítima), y mientras
  // corre una tool o espera una tarjeta no cuenta: eso no es el proveedor.
  // Sin él, una respuesta que nunca cerraba dejaba el chat «respondiendo» y
  // las tareas programadas frenadas detrás (auditoría, 02/12/2026).
  const TURNO_MUDO_MS = 5 * 60 * 1000;
  const MUDO = `It was cut after ${TURNO_MUDO_MS / 60000} minutes with no activity from the provider.`;
  function empezarTurno(pedido, control, avisar) {
    let reloj = null;
    let mudo = false;
    const toque = () => { clearTimeout(reloj); reloj = setTimeout(() => { mudo = true; control.abort(); }, TURNO_MUDO_MS); };
    const pausar = () => { clearTimeout(reloj); reloj = null; };

    // Las tools, si el agente las tiene prendidas y el modelo las acepta (un
    // modelo de Venice que no las soporta conversa como siempre).
    const elModelo = proveedores().proveedores.find((p) => p.id === pedido.proveedor)?.modelos.find((m) => m.id === pedido.modelo);
    // Un modelo que no ve no recibe las imágenes adjuntas: el proveedor
    // rebotaría el pedido entero. Quedan en el chat, y el modelo se entera de
    // que estaban (así no contesta como si no le hubieran mandado nada).
    const ve = pedido.proveedor === 'anthropic' || elModelo?.vision === true;
    // Las imágenes que el usuario adjuntó en este chat, en orden. Un agente
    // con generate_image las puede editar, y para eso cada una tiene un
    // número: se lo dice una nota al pie del mensaje que la trajo (así no
    // las cuenta a ojo). No se copian a ningún lado: la tool las toma de
    // acá (run.adjuntas), y sirve también con un modelo que no ve.
    const adjuntas = pedido.mensajes.flatMap((m) => (m.rol === 'user' && Array.isArray(m.imagenes) ? m.imagenes : []));
    if (adjuntas.length && pedido.tools.includes('generate_image') && elModelo?.tools !== false) {
      let n = 0;
      pedido.mensajes = pedido.mensajes.map((m) => {
        if (m.rol !== 'user' || !m.imagenes?.length) return m;
        const marcas = m.imagenes.map(() => `attachment:${++n}`);
        const nota = `[For generate_image, the image${marcas.length === 1 ? '' : 's'} attached to this message ${marcas.length === 1 ? 'is' : 'are'} ${marcas.join(', ')}.]`;
        return { ...m, texto: m.texto.trim() ? `${m.texto}\n\n${nota}` : nota };
      });
    }
    if (!ve) {
      pedido.mensajes = pedido.mensajes.map((m) => {
        if (!m.imagenes?.length) return m;
        const n = m.imagenes.length;
        const nota = `[${n} image${n === 1 ? ' was' : 's were'} attached to this message, but this model cannot see images.]`;
        // (sin las imágenes, pero con su hora: hasta la 1.36.0 esta rama la perdía)
        const { imagenes: _fuera, ...resto } = m;
        return { ...resto, texto: m.texto.trim() ? `${m.texto}\n\n${nota}` : nota };
      });
    } else {
      // Las imágenes que viajan: las de los mensajes más recientes, con tope
      // (ver achicar.cjs). Las de antes quedan en el chat, con una nota.
      pedido.mensajes = require('./achicar.cjs').recortar(pedido.mensajes);
    }
    let sesion = null;
    if ((pedido.tools.length || pedido.telefono) && elModelo?.tools !== false) {
      // (un turno de llamada: lo que leyó laLlamada en chat:enviar)
      const llamada = pedido.telefono ? pedido.llamada ?? { actuar: politica.normalizar(null), carpeta: '' } : null;
      const opcionesSesion = {
        reqId: pedido.id,
        convoId: pedido.chat,
        ac: control,
        // la carpeta de ESTE chat; si ya no existe, la de inicio. En una
        // llamada que puede actuar, la de las llamadas: ahí van las rutas
        // relativas y ahí crear no pide tarjeta.
        cwd: llamada?.carpeta || (esCarpeta(pedido.carpeta) ? pedido.carpeta : carpetaInicio),
        // un modelo sin ojos no puede usar una captura: la imagen le llegaría
        // igual y el proveedor rebotaría el pedido entero. Los de Anthropic ven
        // todos; uno de Venice, solo si Venice lo declara (ante la duda, no:
        // no ofrecerla a uno que ve solo le quita una tool)
        // (en una llamada se suma hang_up, la de colgar: no está en ningún grupo)
        // (y sin las de un servidor MCP que pregunta antes de cada llamada: en
        // una llamada no hay pantalla para la tarjeta, como en una tarea)
        tools: [...(pedido.proveedor === 'anthropic' || elModelo?.vision === true ? pedido.tools : pedido.tools.filter((n) => !herramientas.conOjos.has(n))), ...(pedido.telefono ? ['hang_up'] : [])]
          .flatMap((n) => (pedido.telefono ? mcp.expandir([n]).filter((x) => !mcp.pregunta(x)) : [n])),
        // (un turno de una llamada de voz: las de lectura, y las de los grupos
        // que Fran prendió en Settings › Calls; ver motor.cjs y llamada-politica.cjs)
        ...(llamada ? { telefono: { actuar: llamada.actuar } } : {}),
        // (uno que encargó el agente de otra PC no le encarga nada a nadie)
        enlace: Boolean(pedido.enlace),
        // (las tools de un servidor MCP con «preguntar» piden permiso también en automático)
        // …y agendar o borrar una tarea pide permiso SIEMPRE: ni el modo automático ni «no preguntar más en este chat» lo saltean
        // «No preguntar más en este chat» tampoco saltea a un servidor MCP que
        // pregunta antes de cada llamada, ni el manual de un turno de voz sin
        // «Let voice act»: el chat de voz se reusa media hora y lo dicho cerca
        // del Echo (o un video) corría tools sin tarjeta (auditoría, 02/12/2026).
        confirma: (name, args) => (name === 'schedule' && herramientas.agendaPide(args)) || mcp.pregunta(name) || (pedido.modo !== 'auto' && (pedido.voz || (!confiada(pedido.chat, name) && !esAdjunto(name, args, pedido.adjuntos)))),
        // los runners avisan sin saber su callId: se lo pone la corrida
        notify(canal, datos) {
          const callId = datos.callId ?? this._callId;
          // (`sub`: la corrió un subagente, y cuelga de esa fila de delegate)
          if (canal === 'tool:activity') avisar('tool', { callId, kind: datos.kind, label: datos.label, ...(datos.sub ? { sub: datos.sub, subN: datos.subN || 0 } : {}) });
          else if (canal === 'tool:result') avisar('tool-fin', { callId, status: datos.status, ms: datos.ms, out: datos.out, outCut: datos.outCut, ...(typeof datos.args === 'string' && datos.args ? { args: datos.args, argsCut: datos.argsCut === true } : {}) });
          else if (canal === 'canvas:opened') avisar('canvas', { canvas: datos.canvas });
          else if (canal === 'tool:artifact') avisar('tool-imagenes', { callId, imagenes: (datos.images || []).slice(0, IMAGENES_MAX), ...(datos.detalle && typeof datos.detalle === 'object' ? { detalle: datos.detalle } : {}) });
        },
        // La tarjeta: se le manda a la interfaz qué se va a correr (y, si es
        // un archivo, qué cambia) y se espera la respuesta. Un Stop la cierra.
        // (`quien`: { sub } si la pide un subagente, para que la tarjeta lo diga)
        // En un turno de llamada va sin «no preguntar más» y con plazo: vencida,
        // se da por rechazada. Si la llamada es la del celu, ni se muestra. Y
        // ofrece «Allow for this call» si la política lo deja para esa tool,
        // con la época de la llamada en que se mostró.
        confirm(name, args, callId, quien = null) {
          // La tarjeta del agente de OTRA PC, al que este le encargó algo
          // (ask_agent): se muestra tal como la armó allá, acá no hay nada que
          // mirar. Si la contestan del otro lado, esta se cierra.
          if (quien?.remoto) {
            const { tarjeta, signal, agente, equipo } = quien.remoto;
            return esperarTarjeta({
              pendientes, signal: AbortSignal.any([control.signal, signal]), callId, name, chat: pedido.chat, avisar, sinConfiar: true,
              armar: async () => ({ callId, name, label: String(tarjeta.label ?? '').slice(0, 400), args: recortar(args), vista: tarjeta.vista ?? null, ...(tarjeta.sensible ? { sensible: String(tarjeta.sensible).slice(0, 200) } : {}), remoto: { agente, equipo } }),
            }).then((v) => {
              if (v === 'abort' && !control.signal.aborted) avisar('confirmar-fin', { callId, motivo: 'remoto' });
              return v;
            });
          }
          return esperarTarjeta({
            pendientes, signal: control.signal, callId, name, chat: pedido.chat, avisar,
            armar: async () => {
              const vista = await herramientas.vistaPrevia(sesion.run, name, args);
              // (la alarma de credenciales: la tarjeta dice por qué salió, y sin «no preguntar más»)
              const sensible = herramientas.sensible(name, args);
              return { callId, name, label: String(name).startsWith('mcp_') ? '' : herramientas.argsDigest(name, args), args: recortar(args), vista, ...(quien?.sub ? { sub: quien.sub } : {}), ...(pedido.voz || mcp.pregunta(name) || sensible ? { sinConfiar: true } : {}), ...(sensible ? { sensible } : {}) };
            },
            // (ni en un turno que encargó el agente de otra PC: ahí esa casilla no cuenta)
            ...(pedido.enlace ? { sinConfiar: true } : {}),
            // (sin «Allow for this call» si la tool toca credenciales: eso se aprueba de a una)
            ...(llamada ? { sinConfiar: true, plazoMs: plazoTarjeta, remota: llamadas.hayRemota, ofrecerLlamada: !herramientas.sensible(name, args), epoca: epocaLlamada } : {}),
          });
        },
      };
      // La regla de la tarjeta de una llamada va montada sobre la de siempre
      // (reglaDeLlamada): las que actúan las decide la política con los niveles
      // de Settings (la foto del turno y lo vigente: el más cauto) y lo
      // aprobado «for this call» en este chat, consultados en cada tool, y ni
      // el modo automático ni «no preguntar más» las saltean.
      if (llamada) opcionesSesion.confirma = reglaDeLlamada(opcionesSesion.confirma, { carpeta: llamada.carpeta, actuar: llamada.actuar, confiados: () => aprobadosLlamada.get(pedido.chat), vigente: () => llamadas.paraElTurno().actuar });
      // Un turno que encargó el agente de otra PC: manda el nivel que el usuario
      // dejó en ESTA (Settings › Integrations), leído en cada tool. Ni el modo
      // automático ni «no preguntar más en este chat» cuentan.
      if (pedido.enlace) opcionesSesion.confirma = (name, args) => (name === 'schedule' && herramientas.agendaPide(args)) || mcp.pregunta(name) || pideTarjeta(name, enlace?.nivel() ?? 'ask', herramientas.lectura);
      sesion = herramientas.crearSesion(opcionesSesion);
      // ¿este modelo acepta imágenes? Lo usa la foto de browser_read
      sesion.run.ve = ve;
      // las imágenes adjuntas del chat, para editarlas (generate_image con input_images)
      sesion.run.adjuntas = adjuntas;
      // de qué agente es este turno: una tarea que agende queda a su nombre
      sesion.run.agente = pedido.agente;
      // lo que un subagente hereda de esta corrida, y con qué modelo va a
      // hablar (se lo dice la guía de delegate)
      Object.assign(sesion.run, { proveedor: pedido.proveedor, modelo: pedido.modelo, instrucciones: pedido.instrucciones });
      if (sesion.nombres.includes('delegate')) {
        const d = destinoDeSubagentes(sesion.run);
        sesion.run.etiquetaSubagente = d.mismo ? 'the same model as you' : `running on ${d.modelo || '(no model chosen)'} via ${d.nombre}`;
      }
      if (!sesion.activa) sesion = null;
    }
    // (mientras corre una tool, o su tarjeta espera al usuario, el vigía no cuenta)
    if (sesion) {
      const correr = sesion.correr;
      sesion.correr = async (...a) => { pausar(); try { return await correr(...a); } finally { if (!control.signal.aborted) toque(); } };
    }
    // La memoria, si el agente la tiene prendida: su Core y su lista van en el
    // system. Se arma UNA vez, al empezar el turno (lo que el agente anote en
    // este turno ya lo sabe: lo acaba de escribir). Con tools, la lleva la
    // corrida; sin tools (un modelo que no las acepta), va con las instrucciones.
    if (pedido.memoria) {
      const bloque = memoriaDe(pedido.agente)?.bloque({ recall: sesion?.nombres.includes('recall') === true, remember: sesion?.nombres.includes('remember') === true }) ?? '';
      if (sesion) sesion.run.memoria = bloque;
      else if (bloque) pedido.instrucciones = [pedido.instrucciones, bloque].filter(Boolean).join('\n\n');
    }
    // Las skills: su índice va en el system del agente que puede cargarlas (la
    // tool `skill`). Sin tools no hay cómo leer el cuerpo de una, así que no va.
    if (sesion?.nombres.includes('skill')) sesion.run.skills = skills.bloque();
    // El glosario del usuario, si el agente lo tiene prendido: con tools, en la
    // corrida (sesion.cjs lo pone en el system); sin tools, con las instrucciones.
    if (pedido.glosario) ponerGlosario(pedido, sesion);
    // (con dónde quedó parado el agente: la interfaz lo guarda con el chat)
    const corrio = () => (sesion ? { tools: sesion.resumen(), agotado: sesion.run.stopped === 'maxrounds', ...(typeof sesion.run.cwd === 'string' ? { carpeta: sesion.run.cwd } : {}) } : {});

    const opciones = {
      signal: control.signal,
      onPensando: () => { toque(); avisar('pensando'); },
      onTexto: (texto) => { toque(); avisar('texto', { texto }); },
      onVida: toque,
      sesion,
    };
    let trabajo;
    // (recién acá: las instrucciones ya tienen todo lo que el turno les sumó)
    const viaja = hora.paraElProveedor(pedido);
    if (llave.SIMULADO) {
      trabajo = simulado.responder(viaja, opciones);
    } else {
      const key = llave.leer(rad.store, pedido.proveedor);
      trabajo = key
        ? RESPONDER[pedido.proveedor](viaja, { ...opciones, key })
        : Promise.reject(new Error(`The ${NOMBRES[pedido.proveedor]} key is missing. Paste it in Settings and try again.`));
    }

    // No se espera acá: el invoke vuelve enseguida y lo demás llega por eventos.
    // (el corte del vigía lo declara la app: no se disfraza de Stop)
    toque();
    trabajo
      .then((fin) => (mudo ? avisar('error', { mensaje: MUDO, ...corrio() }) : avisar('fin', { ...fin, ...corrio() })), (err) => avisar('error', { mensaje: mudo ? MUDO : err.message, ...corrio() }))
      .finally(() => { clearTimeout(reloj); activos.delete(pedido.id); });
    return { ok: true };
  }

  // ---------- Una tarea programada, corriendo ----------
  // El mismo camino que un turno de chat, sin nadie mirando: el agente de la
  // tarea (su modelo, sus instrucciones, su memoria y sus skills), un solo
  // mensaje con el pedido, y nada que pida permiso: lo que no puede correr solo
  // no está entre sus tools (motor.cjs). Se corta si el proveedor se queda
  // mudo: sin ese reloj, una respuesta que nunca cierra dejaría colgadas TODAS
  // las tareas hasta reiniciar la app (le pasó a NeonCode). Es de inactividad
  // y no de duración: una búsqueda larga es legítima.
  const TAREA_MUDA_MS = 5 * 60 * 1000;
  const TAREA_TOOL_MS = 30 * 60 * 1000;
  async function correrTarea(tarea, { signal }) {
    const agente = (rad.store.read('agentes')?.lista ?? []).find((a) => a.id === tarea.agente);
    if (!agente) return { error: 'The agent of this task no longer exists.' };
    const nombre = String(agente.nombre ?? '');
    if (!RESPONDER[agente.proveedor]) return { agente: nombre, error: 'The provider of that agent is not available.' };
    const elModelo = proveedores().proveedores.find((p) => p.id === agente.proveedor)?.modelos.find((m) => m.id === agente.modelo);
    const ve = agente.proveedor === 'anthropic' || elModelo?.vision === true;
    const control = new AbortController();
    const alFrenar = () => control.abort();
    if (signal.aborted) control.abort(); else signal.addEventListener('abort', alFrenar, { once: true });
    let reloj = null;
    let muda = false;
    // (con una tool corriendo la espera es más larga: un comando de diez minutos
    // no manda señales, y no es el proveedor el que está mudo)
    const corriendo = new Set();
    const toque = () => { clearTimeout(reloj); reloj = setTimeout(() => { muda = true; control.abort(); }, corriendo.size ? TAREA_TOOL_MS : TAREA_MUDA_MS); };
    const id = 'task-' + tarea.id + '-' + Date.now().toString(36);
    const actuar = tarea.actuar === true;
    const pedido = { id, chat: '', proveedor: agente.proveedor, modelo: agente.modelo, instrucciones: String(agente.instrucciones ?? '').trim(), mensajes: [{ rol: 'user', texto: tarea.prompt, t: Date.now() }], tools: [], modo: 'auto' };
    // Las tools del agente, sin las de un servidor MCP que pregunta antes de
    // cada llamada (acá no hay quién conteste).
    const suyas = mcp.expandir(Array.isArray(agente.tools) ? agente.tools.filter((t) => typeof t === 'string') : []).filter((n) => !mcp.pregunta(n));
    let sesion = null;
    if (suyas.length && elModelo?.tools !== false) {
      sesion = herramientas.crearSesion({
        reqId: id,
        convoId: '',
        ac: control,
        cwd: carpetaInicio,
        tools: ve ? suyas : suyas.filter((n) => !herramientas.conOjos.has(n)),
        tarea: { actuar },
        confirma: false,
        // (sin interfaz que mostrar filas: cada aviso cuenta como señal de vida)
        notify(canal, d) {
          const callId = d?.callId ?? this._callId;
          if (canal === 'tool:activity' && callId) corriendo.add(callId);
          else if (canal === 'tool:result') corriendo.delete(callId);
          toque();
        },
      });
      sesion.run.ve = ve;
      // (de qué agente es la corrida: chat_search y chat_read buscan solo en sus chats)
      Object.assign(sesion.run, { agente: tarea.agente, proveedor: agente.proveedor, modelo: agente.modelo, instrucciones: pedido.instrucciones });
      if (!sesion.activa) sesion = null;
    }
    const tiene = (t) => Array.isArray(agente.tools) && agente.tools.includes(t);
    if (tiene('remember') || tiene('recall')) {
      const bloque = memoriaDe(tarea.agente)?.bloque({ recall: sesion?.nombres.includes('recall') === true, remember: sesion?.nombres.includes('remember') === true }) ?? '';
      if (sesion) sesion.run.memoria = bloque;
      else if (bloque) pedido.instrucciones = [pedido.instrucciones, bloque].filter(Boolean).join('\n\n');
    }
    if (sesion?.nombres.includes('skill')) sesion.run.skills = skills.bloque();
    // (el glosario: prendido salvo que el usuario lo haya apagado en el agente)
    if (agente.glosario !== false) ponerGlosario(pedido, sesion);
    // (sin tools, lo que la corrida sabe de sí misma va con las instrucciones)
    if (!sesion) pedido.instrucciones = [pedido.instrucciones, herramientas.notaDeTarea].filter(Boolean).join('\n\n');

    let texto = '';
    let error = null;
    // cómo terminó el proveedor: cortada por largo o rechazada no es «completa» (DAT-4)
    let final = null;
    const opciones = { signal: control.signal, onPensando: toque, onTexto: (t) => { texto += t; toque(); }, onVida: toque, sesion };
    toque();
    try {
      // (la corrida sabe a qué hora arrancó: la hora va adelante de su encargo)
      const viaja = hora.paraElProveedor(pedido);
      if (llave.SIMULADO) final = await simulado.responder(viaja, opciones);
      else {
        const key = llave.leer(rad.store, agente.proveedor);
        if (!key) throw new Error('The ' + NOMBRES[agente.proveedor] + ' key is missing. Paste it in Settings.');
        final = await RESPONDER[agente.proveedor](viaja, { ...opciones, key });
      }
    } catch (err) {
      // (el corte lo declara la app: no se disfraza de error del proveedor)
      if (!muda && !signal.aborted) error = String(err?.message ?? err);
    } finally {
      clearTimeout(reloj);
      signal.removeEventListener('abort', alFrenar);
    }
    if (muda) error = 'It was cut after ' + (TAREA_MUDA_MS / 60000) + ' minutes with no activity from the provider.';
    return {
      agente: nombre,
      salida: texto.trim(),
      // sin interfaz que muestre filas, esto es el único registro de lo que una corrida desatendida ejecutó
      pasos: sesion ? sesion.resumen().map(({ name, args, status }) => ({ name, label: herramientas.argsDigest(name, args), status })) : [],
      error,
      cortada: muda ? 'idle' : signal.aborted ? 'stopped' : sesion?.run.stopped === 'maxrounds' ? 'maxrounds' : final?.motivo === 'largo' ? 'length' : final?.motivo === 'rechazo' ? 'refusal' : null,
    };
  }

  // ---------- Las tareas, para la pestaña Tasks ----------
  const estadoTareas = () => ({ tareas: tareas.lista(), resultados: tareas.resultados(), sinLeer: tareas.sinLeer(), corriendo: tareas.corriendo(), aviso: ultimoAviso });
  rad.handle('tareas:leer', estadoTareas);
  rad.handle('tareas:guardar', (e) => (e?.id ? tareas.cambiar(String(e.id), e) : tareas.agregar({ ...e, de: 'user' })).then((r) => (r.ok ? { ok: true, id: r.tarea.id } : r)));
  rad.handle('tareas:activar', (que) => tareas.activar(String(que?.id ?? ''), que?.activa === true));
  rad.handle('tareas:quitar', (id) => tareas.quitar(String(id ?? '')).then((r) => ({ ok: r.ok })));
  rad.handle('tareas:restaurar', (id) => tareas.restaurar(String(id ?? '')));
  rad.handle('tareas:correr', (id) => { const r = tareas.correrAhora(String(id ?? '')); r.trabajo?.catch(() => {}); return { ok: r.ok, ...(r.error ? { error: r.error } : {}) }; });
  rad.handle('tareas:frenar', () => tareas.frenar());
  rad.handle('tareas:leida', (id) => tareas.marcarLeida(String(id ?? '')));
  rad.handle('tareas:leidas', () => tareas.marcarTodas());
  rad.handle('tareas:quitar-resultado', (id) => tareas.quitarResultado(String(id ?? '')));
  rad.handle('tareas:vaciar', () => tareas.vaciarBandeja());
  rad.handle('tareas:sin-agente', (id) => tareas.alBorrarAgente(String(id ?? '')).then(() => ({ ok: true })));
  // (solo en el humo: corre el reloj de las tareas hacia adelante y late una vez)
  if (taller) rad.handle('tareas:adelantar', async (minutos) => { corrimiento += (Number(minutos) || 0) * 60000; return { corrieron: await tareas.tic() }; });

  // ---------- La bandeja del sistema, para Settings ----------
  rad.handle('bandeja:estado', () => ({ hay: Boolean(rad.tray), visible: rad.tray?.visible() ?? true, icono: rad.tray?.iconOk() ?? false }));
  rad.handle('bandeja:mostrar', () => { rad.tray?.show(); return { ok: Boolean(rad.tray) }; });

  rad.handle('chat:frenar', (id) => {
    activos.get(id)?.abort();
    return { ok: true };
  });

  return {
    // Cambió una llave: si es la de un proveedor de modelos, su lista se pide ya; si
    // es la de ElevenLabs o la de Fish Audio, las voces de esa cuenta.
    alCambiarLlave: (proveedor) => {
      if (LISTAS[proveedor]) traerLista(proveedor, { forzar: true });
      if (proveedor === 'elevenlabs') voz.alCambiarLlave();
      if (proveedor === 'fishaudio') voz.alCambiarLlaveFish();
    },
  };
}

// (esperarTarjeta y reglaDeLlamada, sueltas para tools/test-blackcode-tools-loop.mjs)
module.exports = { wire, esAdjunto, esperarTarjeta, contestarTarjeta, reglaDeLlamada, PLAZO_TARJETA_MS };
