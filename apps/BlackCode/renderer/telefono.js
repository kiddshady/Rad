// La llamada de voz (ElevenLabs Agents): lo que se dice entra a un chat, y la
// respuesta vuelve a la llamada mientras se escribe.
//
// El proceso principal atiende el endpoint de «custom LLM» que le pide cada
// respuesta ElevenLabs (main/telefono.cjs): comprueba la llave y la sesión, y
// le pasa acá cada cosa que se dijo (`telefono:turno`). Acá se manda al chat de
// esa llamada (uno por llamada, en Channels), y cada pedazo de texto que va
// escribiendo el agente vuelve al proceso principal (`telefono:tramo`), que lo
// manda por SSE para que ElevenLabs lo diga en voz alta. No cambia lo que hay en
// pantalla.
//
// Un turno de la llamada corre con las tools de lectura y, si Fran prendió
// alguno en Settings › Calls, con las de esos grupos («Let phone act»: lo
// decide el proceso principal desde _telefono, nunca este lado; ver
// main/tools/llamada-politica.cjs). Lo dicho en voz alta no aprueba nada: lo
// que pide permiso sale como la tarjeta de siempre, que se abre acá encima de
// la vista que sea (aunque ese chat no se esté viendo), trae la ventana al
// frente y se anuncia por la llamada. Si nadie contesta en 20 s, el proceso
// principal la da por rechazada y la cierra. Si la llamada viene del celu, ni
// se abre: se rechaza allá.
//
// Si del otro lado dejan de escuchar (le hablaron encima): con una tarjeta
// esperando, o si en el turno corrió o corre una tool que actúa, se frena
// todo (lo que no arrancó no arranca, y un comando en curso se mata). Con
// solo lectura o MCP, como antes: se frena salvo que ya haya corrido una tool,
// que termina y deja el resultado en el chat.

import * as datos from './datos.js';
import { abrirPermiso } from './tools.js';

const cola = [];            // turnos que esperan (el chat todavía contestaba el anterior)
let mandando = false;
const enCurso = new Map();  // chat → { turno, enviado: Map(mensaje → largo), ultimo, dijo, final, relleno, hablo }
const porTurno = new Map(); // turno → chat
const NO_PUDE = 'No pude contestarte eso.';
// Lo que se dice cuando el agente arranca una tool sin haber dicho nada. Sin
// esto la llamada queda muda: ElevenLabs espera la primera palabra 4 s, lo
// vuelve a pedir y al tercer intento vacío corta la llamada («custom_llm
// generation failed»). Pasó con Sonnet 5.5 el 30/11/2026: llamó a HomeDeck sin
// decir nada, las luces cambiaron y la llamada se cayó. Va por código porque
// la nota de la llamada ya se lo pide al modelo y no siempre lo hace.
const UN_SEGUNDO = 'Dale, un segundo.';
// Los emojis no se dicen: la voz los lee como puede (con GLM-5.3 Flash, «🔮»
// salió como «Deep», 30/11/2026) y pegados a una oración demoran que
// ElevenLabs la diga. La nota de la llamada ya le pide al modelo que no los
// use; esto lo asegura. También los modificadores que los arman (tono de piel,
// banderas, la unión de una familia) y una mitad de un par suelto, que en un
// pedazo del streaming puede quedar cortada. Números, °C, €, comillas y rayas
// quedan.
const NO_SE_DICE = /[\p{Extended_Pictographic}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uD800-\uDFFF]/gu;

// Un turno que llega solo con puntos («...») no es algo que se dijo:
// ElevenLabs lo manda cuando del otro lado hubo silencio (o un ruido sin
// palabras). Haiku 5.5 lo tomó como pedido y se puso a re-chequear el aire y a
// desdecirse (llamada del 03/12/2026). No va al modelo: se contesta esto, y el
// chat no cambia.
const SOLO_SILENCIO = /^[\s.…·]+$/u;
const SEGUIS_AHI = '¿Seguís ahí?';
// Lo que se dice cuando aparece una tarjeta de permiso: quien habla no está
// mirando la pantalla, y sin esto la llamada quedaba en «Ya casi.» hasta que
// la tarjeta venciera. Mientras espera, el proceso principal cambia sus
// frases de relleno por las del permiso (telefono:esperando).
const TE_DEJE_EL_PERMISO = 'Te dejé el permiso en la pantalla.';

// Las tools que actúan (las de los cuatro grupos de Settings › Calls, estén
// prendidos o no): con una de estas en el turno, hablarle encima frena todo.
// Llegan en la vista de telefono:estado; hasta que lleguen, ninguna cuenta y
// queda lo de antes (en el arranque no hay ningún turno de llamada en curso).
let actuarTools = new Set();
const tomarVista = (v) => { if (v && Array.isArray(v.actuarTools)) actuarTools = new Set(v.actuarTools.map(String)); };

// La tarjeta de permiso abierta acá, chat por chat: { callId, turno, cerrar }.
// Una sola por callId: chat.js no abre la de un turno de llamada.
const tarjetas = new Map();
/** El callId de la tarjeta de llamada abierta en ese chat, o null (para el humo). */
export const tarjetaDeLlamada = (chatId) => tarjetas.get(chatId)?.callId ?? null;
const FINES = new Set(['allow', 'deny', 'timeout']);

const elAgente = (id) => datos.agente(id) ?? datos.listaAgentes()[0];
const tramo = (turno, texto) => window.rad.invoke('telefono:tramo', { turno, texto }).catch(() => {});
const fin = (turno, extra = {}) => window.rad.invoke('telefono:fin', { turno, ...extra }).catch(() => {});
// (los tiempos de cada turno, para medir dónde se va la demora: main/telefono.cjs)
const marca = (turno, que) => window.rad.invoke('telefono:marca', { turno, que }).catch(() => {});
const esperando = (turno, permiso) => window.rad.invoke('telefono:esperando', { turno, permiso }).catch(() => {});

// Cierra la frase que venía diciendo (ElevenLabs no dice una oración hasta
// ver qué viene después del punto) y dice `frase` a continuación.
function decir(e, frase) {
  const cierre = !e.dijo || /\s$/.test(e.final) ? '' : /[.!?…:;]$/.test(e.final) ? ' ' : '. ';
  e.dijo = true;
  e.final = `${frase} `;
  tramo(e.turno, `${cierre}${frase} `);
}

// Una tool del turno de llamada pide permiso: la tarjeta de siempre, encima
// de lo que se esté viendo, y la ventana al frente (puede estar en la bandeja).
function abrirTarjeta(chatId, pide) {
  const e = enCurso.get(chatId);
  const t = { callId: pide.callId, turno: e?.turno ?? null, cerrar: () => {} };
  tarjetas.set(chatId, t);
  t.cerrar = abrirPermiso(chatId, pide).cerrar;
  // (para reconocerla en el DOM: es una tarjeta de llamada)
  document.querySelector(`[data-permiso="${CSS.escape(String(pide.callId))}"]`)?.setAttribute('data-llamada', '');
  window.rad.invoke('telefono:al-frente', {}).catch(() => {});
  if (!t.turno) return;
  marca(t.turno, 'permiso');
  decir(e, TE_DEJE_EL_PERMISO);
  esperando(t.turno, true);
}

// Esa tarjeta ya no espera: se contestó, venció, se frenó el turno o terminó.
// Se cierra si sigue a la vista (sin mandar respuesta: la de un clic ya salió),
// el relleno vuelve a «Ya casi.» y queda anotado cómo terminó. Frenada o con
// el turno terminado cuenta como rechazada: la tool no corrió.
function resolverTarjeta(chatId, como) {
  const t = tarjetas.get(chatId);
  if (!t) return;
  tarjetas.delete(chatId);
  t.cerrar();
  if (!t.turno) return;
  esperando(t.turno, false);
  marca(t.turno, `permiso-fin:${FINES.has(como) ? como : 'deny'}`);
}

async function atender() {
  if (mandando || !cola.length) return;
  const t = cola[0];
  const a = elAgente(t.agente);
  if (!a) { cola.shift(); fin(t.id, { texto: NO_PUDE }); return; }
  const c = datos.chatDeLlamada(a.id, t.conversacion);
  // ese chat todavía contesta lo anterior: esto sale cuando termine
  if (datos.respondiendo(c.id)) return;
  cola.shift();
  mandando = true;
  let mando = false;
  try {
    enCurso.set(c.id, { turno: t.id, enviado: new Map(), ultimo: null, dijo: false, final: '', relleno: false, hablo: false });
    porTurno.set(t.id, c.id);
    marca(t.id, 'enviar');
    // (con el modelo de las llamadas, si se eligió uno: el mismo agente, otro motor)
    mando = await datos.enviar(c.id, t.texto, null, { modo: 'auto', telefono: true, modelo: t.modelo ? { proveedor: t.proveedor || 'anthropic', modelo: t.modelo } : null });
  } catch { mando = false; } finally { mandando = false; }
  if (!mando) { enCurso.delete(c.id); porTurno.delete(t.id); fin(t.id, { texto: NO_PUDE }); }
  if (cola.length) atender();
}

/** Las filas de tools del turno que está en curso (o que acaba de terminar) en ese chat. */
async function toolsDelTurno(chatId) {
  const lista = (await datos.hilo(chatId)).get().mensajes;
  let i = lista.length - 1;
  while (i >= 0 && lista[i].rol !== 'user') i--;
  return lista.slice(i + 1).filter((m) => m.rol === 'tool');
}

export function montarTelefono() {
  window.rad.on('telefono:turno', (t) => {
    if (!t || typeof t.id !== 'string' || typeof t.texto !== 'string' || !t.texto.trim()) return;
    if (SOLO_SILENCIO.test(t.texto)) { marca(t.id, 'silencio'); fin(t.id, { texto: SEGUIS_AHI }); return; }
    cola.push({ id: t.id, texto: t.texto.trim(), conversacion: String(t.conversacion ?? ''), agente: String(t.agente ?? ''), modelo: typeof t.modelo === 'string' ? t.modelo : '', proveedor: typeof t.proveedor === 'string' ? t.proveedor : '' });
    atender();
  });
  // Del otro lado dejaron de escuchar (le hablaron encima). Lo que escriba ya
  // no se dice: queda en el chat pero no vuelve al modelo como algo que dijo
  // (datos.noSeOyo). Y se frena:
  // - siempre, si hay una tarjeta esperando o si en el turno corrió o corre
  //   una tool que actúa: Fran decidió que hablarle encima mientras actúa
  //   frena todo (la tarjeta se cierra, lo que no arrancó no arranca y un
  //   comando en curso se mata). Lo ya hecho queda en el registro que ve el
  //   turno siguiente;
  // - con solo lectura o MCP, como antes: si todavía no corrió nada. Si ya
  //   corrió, termina y el resultado queda en el chat.
  window.rad.on('telefono:cortado', async (t) => {
    const id = String(t?.id ?? '');
    // (uno que todavía esperaba en la cola no sale)
    const i = cola.findIndex((x) => x.id === id);
    if (i >= 0) { cola.splice(i, 1); fin(id); return; }
    const chatId = porTurno.get(id);
    if (!chatId || enCurso.get(chatId)?.turno !== id || !datos.respondiendo(chatId)) return;
    datos.noSeOyo(chatId);
    // (la tarjeta se mira antes de leer el chat: mientras se lee, se puede contestar)
    if (tarjetas.has(chatId) || datos.confirmacion(chatId)) { datos.frenar(chatId); return; }
    const filas = await toolsDelTurno(chatId);
    if (!filas.length || filas.some((f) => actuarTools.has(String(f.tool)))) datos.frenar(chatId);
  });
  // Las tools que actúan, para lo de arriba (la vista de Settings › Calls).
  window.rad.invoke('telefono:estado').then(tomarVista).catch(() => {});
  window.rad.on('telefono:estado', tomarVista);
  // Una tool del turno de llamada pide permiso, o dejó de pedirlo.
  datos.on('confirmar', ({ chat, callId, fin: como } = {}) => {
    if (!chat) return;
    const pide = datos.confirmacion(chat);
    const abierta = tarjetas.get(chat);
    // (si el aviso es de otra, la nuestra quedó sin contestar: no corrió)
    if (abierta && abierta.callId !== pide?.callId) resolverTarjeta(chat, callId === abierta.callId ? como : 'deny');
    if (pide && !tarjetas.has(chat) && datos.turnoDeLlamada(chat)) abrirTarjeta(chat, pide);
  });
  // Lo que va escribiendo el agente vuelve a la llamada: solo lo nuevo de cada
  // mensaje. (Lo que escribe antes de una tool queda como un mensaje aparte, y
  // lo de después es otro: entre los dos va un espacio, para que no se peguen.)
  datos.on('texto', ({ chat, mensaje }) => {
    const e = enCurso.get(chat);
    if (!e || !mensaje || typeof mensaje.texto !== 'string') return;
    // (después de colgar, si ya se había dicho algo, no se dice nada más: ver 'tool-pedida')
    if (e.colgoTras && mensaje.id !== e.colgoTras) return;
    const ya = e.enviado.get(mensaje.id) ?? 0;
    let nuevo = mensaje.texto.slice(ya);
    if (!nuevo) return;
    if (e.dijo && e.ultimo !== mensaje.id && !/^\s/.test(nuevo)) nuevo = ` ${nuevo}`;
    e.enviado.set(mensaje.id, mensaje.texto.length);
    e.ultimo = mensaje.id;
    // lo que no se puede decir no va a la voz (el chat lo guarda igual)
    nuevo = nuevo.replace(NO_SE_DICE, '');
    if (!nuevo) return;
    e.dijo = true;
    e.final = nuevo;
    if (!e.hablo) { e.hablo = true; marca(e.turno, 'texto'); }
    tramo(e.turno, nuevo);
  });
  // El agente arrancó una tool: la llamada no puede quedar callada mientras corre.
  // Si ya dijo algo, esa frase se cierra con un espacio: ElevenLabs no dice una
  // oración hasta ver qué viene después del punto, y lo que dijo antes de la
  // tool («Dale, apago todas.») salía recién con el resultado. Si no dijo nada,
  // se dice UN_SEGUNDO (una sola vez por turno). Colgar no cuenta: ahí lo que
  // queda es la despedida, y el fin del turno ya la cierra.
  datos.on('tool-pedida', ({ chat, tool }) => {
    const e = enCurso.get(chat);
    if (!e) return;
    marca(e.turno, `tool:${tool}`);
    // Colgó después de decir algo (la despedida): lo que escriba en otro
    // mensaje después ya no va a la voz. El resultado de hang_up le pide que no
    // escriba nada más, y Haiku 5.5 igual escribió «Ya me despedí antes de
    // colgar, así que no hace falta nada más», que se oyó antes del corte
    // (03/12/2026). Si colgó sin decir nada, la despedida de después sí va.
    if (tool === 'hang_up') { if (e.dijo && e.ultimo) e.colgoTras = e.ultimo; return; }
    if (!e.dijo) {
      if (e.relleno) return;
      e.relleno = true;
      e.final = `${UN_SEGUNDO} `;
      marca(e.turno, 'relleno');
      tramo(e.turno, e.final);
    } else if (!/\s$/.test(e.final)) {
      const cierre = /[.!?…:;]$/.test(e.final) ? ' ' : '. ';
      e.final += cierre;
      tramo(e.turno, cierre);
    }
  });
  // (cómo terminó, solo si no terminó bien: 'tool-fin:fs_write:declined'. Con
  // eso se comparan los modelos en tools sin anotar argumentos ni texto)
  datos.on('tool-hecha', ({ chat, tool, estado }) => {
    const e = enCurso.get(chat);
    if (e) marca(e.turno, !estado || estado === 'ok' ? `tool-fin:${tool}` : `tool-fin:${tool}:${estado}`);
  });
  // Terminó un turno: si era de la llamada, la respuesta se cierra; y si había otro esperando, sale.
  datos.on('turno', async (t) => {
    const e = enCurso.get(t.chat);
    // (datos ya avisó 'confirmar' al terminar; esto es por si algo quedó abierto)
    if (tarjetas.has(t.chat)) resolverTarjeta(t.chat, 'deny');
    if (e) {
      enCurso.delete(t.chat);
      porTurno.delete(e.turno);
      // ¿el agente decidió colgar? (su tool hang_up: en una llamada no hay frase de cierre)
      const colgar = t.estado === 'ok' && (await toolsDelTurno(t.chat).catch(() => [])).some((f) => f.tool === 'hang_up' && f.estado === 'ok');
      // (un error o una respuesta vacía no deja la llamada en silencio)
      const callado = !e.dijo;
      fin(e.turno, { ...(t.estado === 'error' || (callado && t.estado !== 'frenado' && !colgar) ? { texto: NO_PUDE } : {}), colgar });
    }
    atender();
  });
}
