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
// Un turno de la llamada corre en automático y solo con las tools de lectura
// (no hay pantalla para la tarjeta de permiso: ver motor.cjs). Si del otro lado
// dejan de escuchar (le hablaron encima), el turno se frena, salvo que ya haya
// corrido una tool: esa termina y el resultado queda en el chat.

import * as datos from './datos.js';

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

const elAgente = (id) => datos.agente(id) ?? datos.listaAgentes()[0];
const tramo = (turno, texto) => window.rad.invoke('telefono:tramo', { turno, texto }).catch(() => {});
const fin = (turno, extra = {}) => window.rad.invoke('telefono:fin', { turno, ...extra }).catch(() => {});
// (los tiempos de cada turno, para medir dónde se va la demora: main/telefono.cjs)
const marca = (turno, que) => window.rad.invoke('telefono:marca', { turno, que }).catch(() => {});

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
const corrioTool = async (chatId) => (await toolsDelTurno(chatId)).length > 0;

export function montarTelefono() {
  window.rad.on('telefono:turno', (t) => {
    if (!t || typeof t.id !== 'string' || typeof t.texto !== 'string' || !t.texto.trim()) return;
    if (SOLO_SILENCIO.test(t.texto)) { marca(t.id, 'silencio'); fin(t.id, { texto: SEGUIS_AHI }); return; }
    cola.push({ id: t.id, texto: t.texto.trim(), conversacion: String(t.conversacion ?? ''), agente: String(t.agente ?? ''), modelo: typeof t.modelo === 'string' ? t.modelo : '', proveedor: typeof t.proveedor === 'string' ? t.proveedor : '' });
    atender();
  });
  // Del otro lado dejaron de escuchar: si todavía no corrió nada, se frena. Y
  // haya corrido o no, lo que escriba ya no se dice: queda en el chat pero no
  // vuelve al modelo como algo que dijo (datos.noSeOyo).
  window.rad.on('telefono:cortado', async (t) => {
    const id = String(t?.id ?? '');
    // (uno que todavía esperaba en la cola no sale)
    const i = cola.findIndex((x) => x.id === id);
    if (i >= 0) { cola.splice(i, 1); fin(id); return; }
    const chatId = porTurno.get(id);
    if (!chatId || enCurso.get(chatId)?.turno !== id || !datos.respondiendo(chatId)) return;
    datos.noSeOyo(chatId);
    if (!(await corrioTool(chatId))) datos.frenar(chatId);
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
  datos.on('tool-hecha', ({ chat, tool }) => {
    const e = enCurso.get(chat);
    if (e) marca(e.turno, `tool-fin:${tool}`);
  });
  // Terminó un turno: si era de la llamada, la respuesta se cierra; y si había otro esperando, sale.
  datos.on('turno', async (t) => {
    const e = enCurso.get(t.chat);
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
