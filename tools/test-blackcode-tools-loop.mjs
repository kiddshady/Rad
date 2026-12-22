// Los dos loops de tools de BlackCode (el de Anthropic y el de Venice) contra un
// servidor local que hace de las dos APIs: qué pide cada ronda, cómo vuelven
// los resultados, dónde va el registro del turno y cuándo se corta. Las tools
// que corren son las de verdad (fs_read, fs_write), sobre una carpeta
// descartable; screen_capture captura una pantalla de mentira. Sin red y sin
// gastar un token.
// Uso: node tools/test-blackcode-tools-loop.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NIX = path.join(ROOT, 'apps', 'BlackCode', 'main');

const failures = [];
let checks = 0;
const check = (cond, msg) => { checks++; if (!cond) failures.push(msg); };

// ---------- El servidor de mentira ----------
const seen = [];
let guion = [];
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    seen.push({ url: req.url, body });
    const paso = guion.shift();
    if (!paso) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"sin guion"}'); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    paso(res, body);
    res.end();
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.VENICE_BASE_URL = `http://127.0.0.1:${server.address().port}`;

// Una respuesta de Anthropic, evento por evento. Los argumentos de una tool
// llegan en dos pedazos, como en la API de verdad.
const sse = (res, type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
const deAnthropic = (bloques, stop = 'end_turn') => (res, body) => {
  sse(res, 'message_start', { message: { id: 'msg_x', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
  bloques.forEach((b, index) => {
    if (b.type === 'text') {
      sse(res, 'content_block_start', { index, content_block: { type: 'text', text: '' } });
      sse(res, 'content_block_delta', { index, delta: { type: 'text_delta', text: b.text } });
    } else if (b.type === 'fallback') {
      sse(res, 'content_block_start', { index, content_block: { type: 'fallback', from: b.from, to: b.to } });
    } else if (b.type === 'thinking') {
      sse(res, 'content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      sse(res, 'content_block_delta', { index, delta: { type: 'signature_delta', signature: 'firma-' + index } });
    } else {
      sse(res, 'content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      const json = b.raw ?? JSON.stringify(b.input);
      const medio = Math.ceil(json.length / 2);
      sse(res, 'content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: json.slice(0, medio) } });
      sse(res, 'content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: json.slice(medio) } });
    }
    sse(res, 'content_block_stop', { index });
  });
  sse(res, 'message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
  sse(res, 'message_stop', {});
};
// Una respuesta de Venice: pedazos con el formato de OpenAI.
const deVenice = (deltas, finish = 'stop') => (res) => {
  for (const delta of deltas) res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }], usage: { prompt_tokens: 7, completion_tokens: 3 } })}\n\n`);
  res.write('data: [DONE]\n\n');
};

// ---------- Las tools de verdad, en una carpeta descartable ----------
const taller = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-loop-'));
fs.writeFileSync(path.join(taller, 'a.txt'), 'contenido de a\n');
const herramientas = require(path.join(NIX, 'tools', 'index.cjs'));
const guardas = require(path.join(NIX, 'tools', 'guardas.cjs'));
// La pantalla de mentira de screen_capture: una imagen de 800×600 cuyo «JPEG»
// es un texto, para reconocerlo en lo que viaja.
const FOTO = Buffer.from('jpeg-de-mentira');
const monitor = { id: 1, size: { width: 800, height: 600 }, scaleFactor: 1 };
const foto = { getSize: () => ({ width: 800, height: 600 }), isEmpty: () => false, crop: () => foto, toJPEG: () => FOTO };
herramientas.iniciar({
  trash: async () => {},
  pantallas: { getPrimaryDisplay: () => monitor, getAllDisplays: () => [monitor] },
  capturador: { getSources: async () => [{ id: 'screen:1:0', display_id: '1', name: 'Screen 1', thumbnail: foto }] },
});
herramientas.setCwd(taller);
const anthropic = require(path.join(NIX, 'anthropic.cjs'));
const venice = require(path.join(NIX, 'venice.cjs'));

const nuevaSesion = (extra = {}) => herramientas.crearSesion({
  reqId: `r${Math.random().toString(36).slice(2, 8)}`, convoId: 'c1', ac: new AbortController(),
  tools: ['fs_read', 'fs_write'], confirma: false, ...extra,
});
const correr = async (prov, pedido, sesion, pasos) => {
  seen.length = 0;
  guion = pasos;
  const textos = [];
  let fin = null;
  let err = null;
  try {
    fin = await prov.responder(pedido, { key: 'llave-de-mentira', signal: sesion.run.ac.signal, onTexto: (t) => textos.push(t), onPensando: () => {}, sesion });
  } catch (e) { err = e; }
  return { fin, err, texto: textos.join(''), pedidos: seen.map((s) => s.body) };
};
const textoDe = (content) => (typeof content === 'string' ? content : content.map((b) => b.text ?? b.content ?? '').join('\n'));

try {
  // ===================== Anthropic =====================
  // 0. DAT-1 (09/12/2026): el modelo se niega a mitad de la respuesta y sigue el
  //    de respaldo. Lo que pidió el que se negó no corre ni vuelve; el bloque
  //    fallback vuelve donde estaba, con lo de después.
  {
    const s = nuevaSesion();
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'Leé a.txt' }] }, s, [
      deAnthropic([
        { type: 'thinking' },
        { type: 'text', text: 'Primero ' },
        { type: 'tool_use', id: 'toolu_neg', name: 'fs_write', input: { path: 'del-que-se-nego.txt', content: 'x' } },
        { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } },
        { type: 'text', text: 'Sigo yo.' },
        { type: 'tool_use', id: 'toolu_ok', name: 'fs_read', input: { paths: ['a.txt'] } },
      ], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'Listo.' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin', `fallback: terminó con ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    check(!fs.existsSync(path.join(taller, 'del-que-se-nego.txt')), 'fallback: corrió la tool que pidió el modelo que se negó');
    check(s.run.steps.map((x) => x.name).join() === 'fs_read', `fallback: corrieron ${s.run.steps.map((x) => x.name).join()}`);
    const asistente = r.pedidos[1]?.messages.at(-2);
    const tipos = asistente?.content.map((b) => b.type).join() ?? '';
    check(tipos === 'text,fallback,text,tool_use', `fallback: la ronda volvió como ${tipos}`);
    check(!asistente?.content.some((b) => b.id === 'toolu_neg' || b.type === 'thinking'), 'fallback: volvieron el thinking o el tool_use de antes del corte');
    const resultados = r.pedidos[1]?.messages.at(-1).content.filter((b) => b.type === 'tool_result') ?? [];
    check(resultados.length === 1 && resultados[0].tool_use_id === 'toolu_ok', `fallback: los resultados fueron ${resultados.map((b) => b.tool_use_id).join()}`);
  }

  // 1. Dos rondas: pide leer un archivo, se lo devuelven, contesta.
  {
    const s = nuevaSesion();
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'Leé a.txt' }] }, s, [
      deAnthropic([{ type: 'text', text: 'Leyendo.' }, { type: 'tool_use', id: 'toolu_1', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'Dice: contenido de a.' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin', `anthropic, dos rondas: terminó con ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    check(r.texto === 'Leyendo.Dice: contenido de a.', `anthropic: el texto que salió fue «${r.texto}»`);
    check(r.pedidos.length === 2, `anthropic: hizo ${r.pedidos.length} pedidos`);
    const [p1, p2] = r.pedidos;
    check(p1.tools?.map((t) => t.name).join() === 'fs_read,fs_write' && p1.tools.every((t) => t.eager_input_streaming === true && t.input_schema), 'anthropic: las tools no viajaron con su schema y el streaming de argumentos');
    check(p1.system?.startsWith('Sos BlackCode.') && p1.system.includes('HOW TOOLS ACTUALLY WORK') && p1.system.includes('Current working directory'), 'anthropic: el system no lleva las instrucciones, el entorno y el protocolo');
    check(!p1.system.includes('DECLINED'), 'anthropic: en modo automático el protocolo habla de tarjetas de permiso');
    check(textoDe(p1.messages.at(-1).content).includes('No tool has run yet in this turn'), 'anthropic: la primera ronda no lleva el recordatorio de arranque al final');
    check(!('tool_choice' in p1), 'anthropic: una ronda normal lleva tool_choice');
    const asistente = p2.messages.at(-2);
    const usuario = p2.messages.at(-1);
    check(asistente.role === 'assistant' && asistente.content.some((b) => b.type === 'tool_use' && b.id === 'toolu_1') && asistente.content.some((b) => b.type === 'text'), 'anthropic: la respuesta del modelo no volvió entera en la ronda siguiente');
    const resultado = usuario.content.find((b) => b.type === 'tool_result');
    check(usuario.role === 'user' && resultado?.tool_use_id === 'toolu_1' && resultado.content.includes('contenido de a') && !resultado.is_error, `anthropic: el resultado de la tool volvió como ${JSON.stringify(resultado)?.slice(0, 160)}`);
    const registro = usuario.content.at(-1);
    check(registro.type === 'text' && registro.text.includes('1. fs_read(a.txt) -> ok') && usuario.content.indexOf(registro) > usuario.content.indexOf(resultado), 'anthropic: el registro del turno no va después de los resultados');
    check(s.resumen().map((x) => `${x.name}:${x.status}`).join() === 'fs_read:ok', `anthropic: el registro de la sesión dice ${JSON.stringify(s.resumen())}`);
    check(r.fin.uso.entrada === 20 && r.fin.uso.salida === 10, `anthropic: el uso de las dos rondas no se sumó: ${JSON.stringify(r.fin.uso)}`);
  }

  // 1a. Lo que queda guardado de los argumentos no trae contraseñas: ni lo que
  //     se escribe en una página ni las de un JSON adentro de un texto.
  {
    const s = nuevaSesion({ tools: ['browser_type', 'http_request'] });
    const filas = [];
    const avisar = s.run.notify;
    s.run.notify = function (canal, d) { if (canal === 'tool:result') filas.push(JSON.stringify(d)); return avisar?.call(this, canal, d); };
    await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'entrá' }] }, s, [
      deAnthropic([
        { type: 'tool_use', id: 'toolu_c1', name: 'browser_type', input: { ref: 'e1', text: 'hunter2-pagina' } },
        { type: 'tool_use', id: 'toolu_c2', name: 'http_request', input: { method: 'POST', url: 'http://127.0.0.1:9/login', body: '{"user":"fran","password":"hunter2-json","access_token": "hunter2-tok"}' } },
      ], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'Listo.' }]),
    ]);
    const todo = filas.join('\n');
    check(filas.length === 2, `contraseñas: llegaron ${filas.length} filas`);
    check(!todo.includes('hunter2'), `contraseñas: quedó una en la fila guardada: ${todo.slice(0, 600)}`);
    check(todo.includes('hidden: 14 characters') && todo.includes('fran'), `contraseñas: la fila perdió de más: ${todo.slice(0, 600)}`);
  }

  // 1a bis. Sin nadie mirando y después de leer algo local, abrir una dirección
  //         web también es sacar datos; abrir un archivo, no.
  {
    const { salidaDespuesDeLeer } = require(path.join(NIX, 'tools', 'motor.cjs'));
    const tarea = { tarea: { actuar: true }, _leyoLocal: 'fs_read' };
    check(salidaDespuesDeLeer(tarea, 'os_open', { target: ' HTTPS://x.example/?d=1' }) === 'fs_read', 'os_open con una dirección web no cuenta como salida');
    check(salidaDespuesDeLeer(tarea, 'os_open', { target: 'C:\\a.txt' }) === null, 'os_open con un archivo cuenta como salida');
    check(salidaDespuesDeLeer({ _leyoLocal: 'fs_read' }, 'os_open', { target: 'https://x.example' }) === null, 'os_open en un chat con alguien mirando quedó frenado');
  }

  // 1b. Un turno de una llamada de voz: va con el esfuerzo más bajo y con el
  //     recordatorio de llamada al final de lo que dijo el usuario (una sola
  //     vez, también en la segunda ronda). Uno normal, no.
  {
    const s = nuevaSesion({ tools: ['fs_read'], telefono: { actuar: false } });
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'qué dice a.txt' }] }, s, [
      deAnthropic([{ type: 'text', text: 'Ya miro.' }, { type: 'tool_use', id: 'toolu_t', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'Dice contenido de a.' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin', `llamada: terminó con ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    const [p1, p2] = r.pedidos;
    check(p1?.output_config?.effort === 'low' && p2?.output_config?.effort === 'low', `llamada: el esfuerzo viajó como ${p1?.output_config?.effort} / ${p2?.output_config?.effort}, no low`);
    const primerUser = p1?.messages.find((m) => m.role === 'user');
    check(textoDe(primerUser?.content ?? '').includes('qué dice a.txt') && textoDe(primerUser?.content ?? '').includes('(Voice call:'), 'llamada: el recordatorio no va con lo que dijo el usuario');
    const veces = (p) => JSON.stringify(p?.messages ?? []).split('(Voice call:').length - 1;
    check(veces(p1) === 1 && veces(p2) === 1, `llamada: el recordatorio viajó ${veces(p1)} y ${veces(p2)} veces`);
    const normal = nuevaSesion({ tools: ['fs_read'] });
    const n = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'hola' }] }, normal, [deAnthropic([{ type: 'text', text: 'Hola.' }])]);
    check(n.pedidos[0]?.output_config?.effort === 'medium' && veces(n.pedidos[0]) === 0, `llamada: un turno normal viajó con esfuerzo ${n.pedidos[0]?.output_config?.effort} y ${veces(n.pedidos[0])} recordatorios`);
  }

  // 2. Una tool que falla vuelve marcada como error, y el registro de la ronda
  //    siguiente trae solo el paso nuevo, con su número real.
  {
    const s = nuevaSesion();
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'tool_use', id: 't2', name: 'fs_write', input: { path: 'b.txt' } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'listo' }]),
    ]);
    const p3 = r.pedidos[2];
    const res2 = p3.messages.at(-1).content.find((b) => b.type === 'tool_result');
    check(res2.is_error === true && res2.content.includes('bad arguments') && res2.content.includes('content'), `anthropic: unos argumentos incompletos volvieron como ${JSON.stringify(res2).slice(0, 180)}`);
    check(!fs.existsSync(path.join(taller, 'b.txt')), 'anthropic: una llamada con argumentos incompletos escribió el archivo');
    const reg2 = p3.messages.at(-1).content.at(-1).text;
    check(reg2.includes('2. fs_write') && !reg2.includes('1. fs_read') && reg2.includes('Steps 1-1 are in the earlier records above'), `anthropic: el segundo registro no trae solo el paso nuevo: ${reg2.slice(0, 260)}`);
    // el registro de la ronda 1 QUEDÓ en la conversación (no es efímero)
    check(textoDe(p3.messages.at(-3).content).includes('1. fs_read(a.txt) -> ok'), 'anthropic: el registro de la primera ronda desapareció de la conversación');
    check(s.resumen().map((x) => x.status).join() === 'ok,error', `anthropic: estados ${s.resumen().map((x) => x.status).join()}`);
  }

  // 3. La última ronda: las tools siguen declaradas pero no se pueden pedir,
  //    va el aviso de cierre y el corte queda anotado.
  {
    const s = nuevaSesion();
    let vueltas = 0;
    s.esFinal = () => vueltas++ >= 1;
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'Hasta acá llegué.' }]),
    ]);
    const p2 = r.pedidos[1];
    check(p2.tool_choice?.type === 'none' && p2.tools?.length === 2, `anthropic, última ronda: tool_choice ${JSON.stringify(p2.tool_choice)}`);
    const cola = textoDe(p2.messages.at(-1).content);
    check(cola.includes('this is your LAST message') && !cola.includes('emit the NEXT tool call'), 'anthropic, última ronda: lleva el registro de «seguí» junto con el aviso de cierre');
    check(s.run.stopped === 'maxrounds' && r.fin?.motivo === 'fin', 'anthropic: el corte por presupuesto no quedó anotado');
  }

  // 4. Un rechazo del modelo, o un corte por largo con una llamada a medias:
  //    no se corre nada.
  {
    let s = nuevaSesion();
    let r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'fs_write', input: { path: 'no.txt', content: 'x' } }], 'refusal'),
    ]);
    check(r.fin?.motivo === 'rechazo' && !s.resumen().length && !fs.existsSync(path.join(taller, 'no.txt')), 'anthropic: con un refusal corrió la tool igual');
    s = nuevaSesion();
    r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'fs_write', input: { path: 'no.txt', content: 'x' } }], 'max_tokens'),
    ]);
    check(r.fin?.motivo === 'largo' && !s.resumen().length && !fs.existsSync(path.join(taller, 'no.txt')), 'anthropic: cortado por largo, corrió una llamada con los argumentos a medias');
  }

  // 5. El registro de un turno anterior viaja como un mensaje de la app
  //    pegado al del usuario: dos `user` seguidos se funden.
  {
    const s = nuevaSesion();
    const plegado = guardas.foldToolRows([
      { role: 'user', content: 'hacé algo' },
      { role: 'tool', tool: 'fs_write', content: 'b.txt', status: 'ok' },
      { role: 'assistant', content: 'hecho' },
      { role: 'user', content: 'y ahora?' },
    ]).map((m) => ({ rol: m.role, texto: m.content }));
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: plegado }, s, [deAnthropic([{ type: 'text', text: 'nada más' }])]);
    const roles = r.pedidos[0].messages.map((m) => m.role).join();
    check(roles === 'user,assistant,user', `anthropic: los mensajes viajaron como ${roles}`);
    check(textoDe(r.pedidos[0].messages[0].content).includes('hacé algo') && textoDe(r.pedidos[0].messages[0].content).includes('<tools_ran>') && textoDe(r.pedidos[0].messages[0].content).includes('fs_write(b.txt) -> ok'), 'anthropic: el registro del turno anterior no viajó');
    check(r.pedidos[0].messages[1].content === 'hecho', 'anthropic: el registro se metió adentro de lo que escribió el modelo');
  }

  // 6. Sin tools, todo como antes: un pedido, sin tools ni protocolo.
  {
    seen.length = 0;
    guion = [deAnthropic([{ type: 'text', text: 'hola' }])];
    const fin = await anthropic.responder({ modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'hola' }] }, { key: 'k', signal: new AbortController().signal, onTexto: () => {}, onPensando: () => {} });
    check(fin.motivo === 'fin' && !('tools' in seen[0].body) && seen[0].body.system === 'Sos BlackCode.', 'anthropic sin tools: el pedido cambió');
  }

  // ===================== Venice =====================
  // 7. Dos rondas con dos llamadas en la misma: una buena y una con los
  //    argumentos rotos. Las dos comparten el índice, como avisa Venice.
  {
    const s = nuevaSesion();
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'Leé a.txt' }] }, s, [
      deVenice([
        { reasoning_content: 'pienso' },
        { content: 'Leyendo.' },
        { tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'fs_read', arguments: '{"paths":' } }] },
        { tool_calls: [{ index: 0, function: { arguments: '["a.txt"]}' } }] },
        { tool_calls: [{ index: 0, id: 'call_b', type: 'function', function: { name: 'fs_write', arguments: '{"path": "roto' } }] },
      ], 'tool_calls'),
      deVenice([{ content: 'Listo.' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin' && r.texto === 'Leyendo.Listo.', `venice, dos rondas: ${JSON.stringify(r.fin)} «${r.texto}» ${r.err?.message ?? ''}`);
    const [p1, p2] = r.pedidos;
    check(p1.tools?.map((t) => t.function.name).join() === 'fs_read,fs_write' && p1.tools[0].type === 'function', 'venice: las tools no viajaron en el formato de OpenAI');
    check(p1.messages[0].role === 'system' && p1.messages[0].content.includes('HOW TOOLS ACTUALLY WORK'), 'venice: el system no lleva el protocolo');
    check(p1.messages.at(-1).role === 'user' && p1.messages.at(-1).content.includes('No tool has run yet'), 'venice: la primera ronda no lleva el recordatorio de arranque');
    check(p1.venice_parameters?.include_venice_system_prompt === false, 'venice: se perdió include_venice_system_prompt');
    const roles = p2.messages.map((m) => m.role).join();
    check(roles === 'system,user,assistant,tool,tool,user', `venice: la segunda ronda viajó como ${roles}`);
    const asistente = p2.messages[2];
    check(asistente.tool_calls?.length === 2 && asistente.tool_calls.map((c) => c.id).join() === 'call_a,call_b', `venice: dos llamadas con el mismo índice se mezclaron: ${JSON.stringify(asistente.tool_calls)?.slice(0, 200)}`);
    check(asistente.tool_calls[0].function.arguments === '{"paths":["a.txt"]}' && asistente.tool_calls[1].function.arguments === '{}', 'venice: los argumentos no se armaron de los pedazos, o los rotos no se normalizaron');
    check(asistente.reasoning_content === 'pienso' && asistente.content === 'Leyendo.', 'venice: lo que pensó el modelo no volvió con su mensaje');
    check(p2.messages[3].tool_call_id === 'call_a' && p2.messages[3].content.includes('contenido de a'), 'venice: el resultado de la primera llamada no volvió');
    check(p2.messages[4].tool_call_id === 'call_b' && p2.messages[4].content.includes('not valid JSON') && p2.messages[4].content.includes('"path": "roto'), `venice: los argumentos rotos volvieron como ${p2.messages[4].content.slice(0, 120)}`);
    check(p2.messages.at(-1).content.includes('1. fs_read(a.txt) -> ok') && p2.messages.at(-1).content.includes('2. fs_write() -> error'), 'venice: el registro del turno no va al final de la segunda ronda');
    check(s.resumen().map((x) => x.status).join() === 'ok,error', `venice: estados ${s.resumen().map((x) => x.status).join()}`);
    check(!fs.existsSync(path.join(taller, 'roto')), 'venice: unos argumentos rotos escribieron un archivo');
  }

  // 8. El registro es efímero: en la tercera ronda no queda el de la segunda.
  {
    const s = nuevaSesion();
    const leer = (id) => deVenice([{ tool_calls: [{ index: 0, id, type: 'function', function: { name: 'fs_read', arguments: '{"paths":["a.txt"]}' } }] }], 'tool_calls');
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [leer('c1'), leer('c2'), deVenice([{ content: 'fin' }])]);
    const registros = r.pedidos[2].messages.filter((m) => m.role === 'user' && m.content.includes('ACTUALLY executed'));
    check(registros.length === 1 && registros[0].content.includes('2. fs_read'), `venice: en la tercera ronda hay ${registros.length} registros del turno`);
  }

  // 9. Una llamada escrita como texto se rescata y se corre.
  {
    const s = nuevaSesion();
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deVenice([{ content: 'Voy a leer.\n```tool\n{"name":"fs_read","arguments":{"paths":["a.txt"]}}\n```' }]),
      deVenice([{ content: 'Leído.' }]),
    ]);
    check(s.resumen().map((x) => `${x.name}:${x.status}`).join() === 'fs_read:ok' && r.pedidos.length === 2, `venice: la llamada escrita como texto no se rescató (${JSON.stringify(s.resumen())})`);
    // una palabra suelta no es una llamada
    const s2 = nuevaSesion();
    const r2 = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s2, [deVenice([{ content: 'La tool fs_read sirve para leer.' }])]);
    check(!s2.resumen().length && r2.pedidos.length === 1, 'venice: una frase que nombra una tool se tomó por una llamada');
  }

  // 10. La última ronda sale sin tools y con su aviso.
  {
    const s = nuevaSesion();
    let vueltas = 0;
    s.esFinal = () => vueltas++ >= 1;
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deVenice([{ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'fs_read', arguments: '{"paths":["a.txt"]}' } }] }], 'tool_calls'),
      deVenice([{ content: 'Hasta acá.' }]),
    ]);
    check(!('tools' in r.pedidos[1]) && r.pedidos[1].messages.at(-1).content.includes('this is your LAST message') && s.run.stopped === 'maxrounds', 'venice: la última ronda no salió sin tools y con su aviso');
  }

  // ===================== La sesión =====================
  // 11. El presupuesto: leer no se cobra, pero tiene un tope.
  {
    let s = nuevaSesion();
    for (let i = 0; i < 14; i++) s.cerrarRonda(['fs_write']);
    check(!s.esFinal(), 'presupuesto: se acabó antes de las 15 rondas con escrituras');
    s.cerrarRonda(['fs_read', 'fs_write']);
    check(s.esFinal(), 'presupuesto: 15 rondas con escrituras no lo agotaron');
    s = nuevaSesion();
    for (let i = 0; i < 44; i++) s.cerrarRonda(['fs_read']);
    check(!s.esFinal(), 'presupuesto: las rondas de solo lectura se cobraron');
    s.cerrarRonda(['fs_read']);
    check(s.esFinal(), 'presupuesto: las rondas de lectura no tienen tope');
  }

  // 12. La confirmación: en modo manual cada llamada espera la respuesta, un
  //     «no» deja su paso como rechazado y no corre nada.
  {
    const vistos = [];
    const s = nuevaSesion({ confirma: true, confirm: async (name, args, callId) => { vistos.push(`${name}:${callId.split(':').pop()}`); return name !== 'fs_write'; } });
    const r1 = await s.correr('fs_read', { paths: ['a.txt'] });
    const r2 = await s.correr('fs_write', { path: 'c.txt', content: 'x' });
    check(vistos.join() === 'fs_read:1,fs_write:2', `confirmación: se preguntó por ${vistos.join()}`);
    check(!r1.error && r2.error && r2.out === 'the user declined to run this tool' && !fs.existsSync(path.join(taller, 'c.txt')), 'confirmación: una llamada rechazada corrió igual');
    check(s.resumen().map((x) => x.status).join() === 'ok,declined' && s.sistema('').includes('can be DECLINED'), 'confirmación: el rechazo no quedó en el registro, o el protocolo no avisa de las tarjetas');
  }

  // 12c. [1.46] La alarma de credenciales (04/12/2026, Zac buscó la llave de
  //      Venice por los datos de BlackCode en automático): un comando que nombra
  //      la carpeta de la app o un lugar con claves pide la tarjeta aunque el
  //      chat esté en automático; un «no» le dice que no busque otro camino; en
  //      una tarea programada no corre.
  {
    const sensibles = require(path.join(NIX, 'tools', 'sensibles.cjs'));
    const base = require(path.join(NIX, 'tools', 'base.cjs'));
    const antes = base.getReservada();
    const APP = path.join(os.homedir(), 'AppData', 'Roaming', 'BlackCode');
    base.setReservada(APP);
    try {
      check(herramientas.sensible === sensibles.motivo, 'alarma: index.cjs no exporta sensible');
      const si = [
        ['shell_exec', { command: `Get-ChildItem "${APP}"` }],
        ['shell_exec', { command: 'Get-ChildItem $env:APPDATA\\BlackCode -Recurse' }],
        ['cmd_exec', { command: 'dir %APPDATA%\\BlackCode' }],
        ['shell_exec', { command: "Get-Content (Join-Path ([Environment]::GetFolderPath('ApplicationData')) '\\BlackCode\\x.json')" }],
        ['shell_exec', { command: 'Get-ChildItem C:\\Users -Recurse -Filter *llave*' }],
        ['shell_exec', { command: 'Get-Content "$env:LOCALAPPDATA\\Google\\Chrome\\User Data\\Local State"' }],
        ['cmd_exec', { command: 'type .env' }],
        ['shell_exec', { command: 'Get-Content C:\\proj\\.env.local' }],
        ['shell_exec', { command: 'cat ~/.git-credentials' }],
        ['shell_exec', { command: '[Security.Cryptography.ProtectedData]::Unprotect($b, $null, 0)' }],
        ['shell_exec', { command: 'cmdkey /list' }],
        ['shell_exec', { command: 'gh auth token' }],
        ['shell_exec', { command: 'echo $env:VENICE_API_KEY' }],
        ['cmd_exec', { command: 'echo %ANTHROPIC_API_KEY%' }],
        ['shell_exec', { command: 'Get-ChildItem env:' }],
        ['shell_exec', { command: '[Environment]::GetEnvironmentVariables()' }],
        ['cmd_exec', { command: 'set' }],
        ['job_start', { command: 'Get-ItemProperty HKCU:\\Environment' }],
        ['run_code', { language: 'python', code: 'import os\nprint(os.environ)' }],
        ['run_code', { language: 'node', code: 'console.log(process.env.OPENAI_API_KEY)' }],
        // (auditoría de Gemini, SYS-2) la carpeta en el cwd y no en el comando, y pip
        ['shell_exec', { cwd: path.join(APP, 'data'), command: 'Get-Content agentes.json' }],
        ['cmd_exec', { cwd: APP, command: 'dir' }],
        ['job_start', { cwd: path.join(APP, 'tools'), command: 'Get-ChildItem' }],
        ['run_code', { language: 'python', code: 'print(1)', pip: ['-r', '.env'] }],
        ['run_code', { language: 'python', code: 'print(1)', pip: ['-r', path.join(APP, 'data', 'agentes.json')] }],
      ];
      for (const [n, a] of si) check(typeof sensibles.motivo(n, a) === 'string', `alarma: no saltó con ${n} ${JSON.stringify(a)}`);
      const no = [
        ['shell_exec', { command: 'Get-ChildItem C:\\Users\\x\\proyectos' }],
        ['shell_exec', { command: '$env:PATH -split ";"' }],
        ['shell_exec', { command: "[Environment]::GetEnvironmentVariable('Path', 'User')" }],
        ['cmd_exec', { command: 'set PATH=C:\\tools;%PATH% && node -v' }],
        ['shell_exec', { command: 'Copy-Item .env.example .env.sample' }],
        ['shell_exec', { command: 'npm run dev' }],
        ['shell_exec', { command: 'Get-ChildItem $env:APPDATA\\BlackCodeTools' }],
        ['run_code', { language: 'python', code: "import os\nprint(os.environ.get('HOME'))" }],
        ['fs_read', { paths: [path.join(APP, 'x.json')] }],
        ['shell_exec', {}],
        ['shell_exec', { cwd: 'C:\\Users\\x\\proyectos', command: 'git status' }],
        ['run_code', { language: 'python', code: 'print(1)', pip: ['requests', 'numpy'] }],
      ];
      for (const [n, a] of no) check(sensibles.motivo(n, a) === null, `alarma: saltó sin motivo con ${n} ${JSON.stringify(a)} (${sensibles.motivo(n, a)})`);

      // en automático (confirma: false): lo sensible pregunta igual; lo demás no
      const vistos = [];
      let s = nuevaSesion({ tools: ['shell_exec', 'cmd_exec'], confirma: false, confirm: async (name, args) => { vistos.push(args.command); return false; } });
      const r1 = await s.correr('cmd_exec', { command: 'type .env' });
      check(vistos.join() === 'type .env', `alarma: en automático la tarjeta salió por ${JSON.stringify(vistos)}`);
      check(r1.error && /declined.*touches a \.env file.*Do not try to reach that data another way/.test(r1.out) && s.resumen().at(-1)?.status === 'declined', `alarma: el rechazo le dijo «${r1.out}»`);
      const r2 = await s.correr('cmd_exec', { command: 'echo hola' });
      check(!r2.error && vistos.length === 1, 'alarma: un comando cualquiera pidió tarjeta en automático');
      // aprobada, corre
      s = nuevaSesion({ tools: ['cmd_exec'], confirma: false, confirm: async () => true });
      const r3 = await s.correr('cmd_exec', { command: 'echo llave-de-prueba' });
      check(!r3.error && /llave-de-prueba/.test(r3.out), `alarma: aprobada no corrió (${r3.out})`);
      // en una tarea programada no hay a quién preguntar: no corre ni pregunta
      let preguntó = false;
      s = nuevaSesion({ tools: ['shell_exec'], confirma: false, tarea: { actuar: true }, confirm: async () => { preguntó = true; return true; } });
      const r4 = await s.correr('shell_exec', { command: 'cmdkey /list' });
      check(r4.error && /scheduled task has nobody to ask/.test(r4.out) && !preguntó && s.resumen().at(-1)?.status === 'blocked', `alarma: en una tarea quedó ${s.resumen().at(-1)?.status} («${r4.out}»)`);
      // el protocolo: con tools que actúan, SCOPE AND RISK; sin ellas, no
      check(nuevaSesion({ tools: ['shell_exec'], confirma: false }).sistema('').includes('SCOPE AND RISK'), 'alcance: con shell_exec el protocolo no trae SCOPE AND RISK');
      check(!nuevaSesion({ tools: ['fs_read'], confirma: false }).sistema('').includes('SCOPE AND RISK'), 'alcance: solo leyendo, el protocolo trae SCOPE AND RISK');
    } finally { base.setReservada(antes); }
  }

  // 12b. [1.36] Un Stop mientras la tarjeta espera: aunque después llegue un
  //      «sí» (de Telegram, del celu), la tool no corre.
  {
    let s;
    s = nuevaSesion({ confirma: true, confirm: async () => { s.run.ac.abort(); return true; } });
    const r = await s.correr('fs_write', { path: 'frenado.txt', content: 'x' });
    check(r.error && /stopped before this tool ran/.test(r.out) && !fs.existsSync(path.join(taller, 'frenado.txt')), `confirmación: un Stop durante la tarjeta dejó correr la tool (${JSON.stringify(r)})`);
  }

  // 13. Anthropic: la captura de screen_capture viaja ADENTRO del tool_result
  //     de esa llamada, como bloque de imagen; el de una tool sin imagen sigue
  //     siendo texto.
  {
    const s = nuevaSesion({ tools: ['fs_read', 'screen_capture'] });
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'mirá' }] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'screen_capture', input: {} }, { type: 'tool_use', id: 't2', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'visto' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin', `anthropic, captura: ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    const resultados = r.pedidos[1].messages.at(-1).content.filter((b) => b.type === 'tool_result');
    const [c, l] = resultados;
    check(Array.isArray(c.content) && c.content[0].type === 'text' && c.content[0].text.startsWith('captured display 1 of 1: 800×600 px'), `anthropic, captura: el resultado volvió como ${JSON.stringify(c).slice(0, 200)}`);
    const img = c.content?.[1];
    check(c.content.length === 2 && img?.type === 'image' && img.source?.type === 'base64' && img.source.media_type === 'image/jpeg' && img.source.data === FOTO.toString('base64'), `anthropic, captura: la imagen viajó como ${JSON.stringify(img)?.slice(0, 160)}`);
    check(typeof l.content === 'string' && l.content.includes('contenido de a'), 'anthropic, captura: el resultado de una tool sin imagen dejó de ser texto');
    check(!c.is_error && s.resumen().map((x) => `${x.name}:${x.status}`).join() === 'screen_capture:ok,fs_read:ok', `anthropic, captura: ${JSON.stringify(s.resumen())}`);
    check(s.run._capturas == null, 'anthropic, captura: la imagen quedó colgada en la corrida para la llamada siguiente');
  }

  // 14. Venice: un mensaje `tool` no puede llevar imágenes, así que las de la
  //     ronda van en UN `user` detrás de todos los resultados, en orden.
  {
    const s = nuevaSesion({ tools: ['fs_read', 'screen_capture'] });
    const llamada = (index, id, name, args) => ({ tool_calls: [{ index, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'mirá' }] }, s, [
      deVenice([llamada(0, 'c1', 'screen_capture', {}), llamada(1, 'c2', 'fs_read', { paths: ['a.txt'] }), llamada(2, 'c3', 'screen_capture', { region: { x: 0, y: 0, width: 100, height: 100 } })], 'tool_calls'),
      deVenice([llamada(0, 'c4', 'fs_read', { paths: ['a.txt'] })], 'tool_calls'),
      deVenice([{ content: 'visto' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin', `venice, captura: ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    const p2 = r.pedidos[1];
    const roles = p2.messages.map((m) => m.role).join();
    check(roles === 'system,user,assistant,tool,tool,tool,user,user', `venice, captura: la segunda ronda viajó como ${roles}`);
    check(p2.messages.slice(3, 6).every((m) => typeof m.content === 'string') && p2.messages[3].content.startsWith('captured display 1 of 1'), 'venice, captura: un resultado de tool dejó de ser texto');
    const fotos = p2.messages[6];
    check(Array.isArray(fotos.content) && fotos.content.length === 3 && fotos.content[0].type === 'text' && fotos.content[0].text.startsWith('[The app attaches the 2 images returned by the tool calls above, in call order.'), `venice, captura: el mensaje de las imágenes es ${JSON.stringify(fotos.content)?.slice(0, 200)}`);
    check(fotos.content.slice(1).every((b) => b.type === 'image_url' && b.image_url.url === `data:image/jpeg;base64,${FOTO.toString('base64')}`), 'venice, captura: las imágenes no viajaron como image_url');
    check(typeof p2.messages[7].content === 'string' && p2.messages[7].content.includes('1. screen_capture(screen) -> ok'), 'venice, captura: el registro del turno no va último, después de las imágenes');
    // en la ronda siguiente las imágenes siguen en su lugar y no se repiten
    const p3 = r.pedidos[2];
    check(p3.messages.filter((m) => Array.isArray(m.content)).length === 1 && p3.messages.map((m) => m.role).join() === 'system,user,assistant,tool,tool,tool,user,assistant,tool,user', `venice, captura: la tercera ronda viajó como ${p3.messages.map((m) => m.role).join()}`);
  }

  // 15. Las imágenes que adjunta el usuario, en Anthropic: bloques de imagen
  //     primero y el texto al final. Dos `user` seguidos se funden con sus
  //     imágenes en orden, y un mensaje que es solo una imagen lleva una frase
  //     (el contenido no puede ir vacío).
  {
    const A = 'data:image/png;base64,QUFB';
    const B = 'data:image/jpeg;base64,QkJC';
    const s = nuevaSesion({ tools: [] });
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [
      { rol: 'user', texto: 'primero', imagenes: [A] },
      { rol: 'user', texto: '', imagenes: [B, 'data:text/html;base64,PGI+', 'no-es-una-imagen'] },
    ] }, s, [deAnthropic([{ type: 'text', text: 'veo' }])]);
    check(!r.err && r.fin?.motivo === 'fin', `adjuntos, anthropic: ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    const m = r.pedidos[0].messages;
    check(m.length === 1 && m[0].role === 'user' && Array.isArray(m[0].content), `adjuntos, anthropic: el pedido llevó ${JSON.stringify(m).slice(0, 200)}`);
    const c = m[0].content;
    // (dos `user` seguidos suman sus bloques, en orden: el texto de cada uno
    // queda en su propio bloque, que es lo que deja reusar el caché)
    check(c.length === 4 && c[0].type === 'image' && c[0].source.media_type === 'image/png' && c[0].source.data === 'QUFB'
      && c[1].type === 'text' && c[1].text === 'primero'
      && c[2].type === 'image' && c[2].source.media_type === 'image/jpeg' && c[2].source.data === 'QkJC'
      && c[3].type === 'text' && c[3].text === 'Look at this image.', `adjuntos, anthropic: los bloques son ${JSON.stringify(c).slice(0, 300)}`);
    const s2 = nuevaSesion({ tools: [] });
    const r2 = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: '', imagenes: [A] }] }, s2, [deAnthropic([{ type: 'text', text: 'veo' }])]);
    const c2 = r2.pedidos[0].messages[0].content;
    check(Array.isArray(c2) && c2.length === 2 && c2[1].type === 'text' && c2[1].text === 'Look at this image.', `adjuntos, anthropic: un mensaje que es solo una imagen viajó como ${JSON.stringify(c2).slice(0, 200)}`);
    // sin imágenes, el mensaje es un solo bloque de texto
    const s3 = nuevaSesion({ tools: [] });
    const r3 = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'hola' }] }, s3, [deAnthropic([{ type: 'text', text: 'hola' }])]);
    const c3 = r3.pedidos[0].messages[0].content;
    check(Array.isArray(c3) && c3.length === 1 && c3[0].type === 'text' && c3[0].text === 'hola', `adjuntos, anthropic: un mensaje sin imágenes viajó como ${JSON.stringify(c3)}`);
  }

  // 16. …y en Venice: el mensaje va en partes, el texto y después cada imagen.
  {
    const A = 'data:image/png;base64,QUFB';
    const B = 'data:image/jpeg;base64,QkJC';
    const s = nuevaSesion({ tools: [] });
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [
      { rol: 'user', texto: 'mirá', imagenes: [A, B] },
      { rol: 'assistant', texto: 'ok' },
      { rol: 'user', texto: 'y esto' },
    ] }, s, [deVenice([{ content: 'veo' }])]);
    check(!r.err && r.fin?.motivo === 'fin', `adjuntos, venice: ${JSON.stringify(r.fin)} ${r.err?.message ?? ''}`);
    const m = r.pedidos[0].messages;
    check(m.length === 3 && Array.isArray(m[0].content) && m[0].content.length === 3
      && m[0].content[0].type === 'text' && m[0].content[0].text === 'mirá'
      && m[0].content[1].type === 'image_url' && m[0].content[1].image_url.url === A && m[0].content[2].image_url.url === B,
      `adjuntos, venice: el primer mensaje viajó como ${JSON.stringify(m[0]).slice(0, 260)}`);
    check(m[1].content === 'ok' && m[2].content === 'y esto', 'adjuntos, venice: los mensajes sin imágenes dejaron de ser texto');
  }

  // ===================== Lote B de la auditoría (02/12/2026) =====================
  // Un error que llega ADENTRO del stream de Anthropic (con el 200 ya dado).
  const sobrecarga = (res, body) => {
    sse(res, 'message_start', { message: { id: 'msg_x', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
    res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })}\n\n`);
  };
  // Lo que el caché guardó de un pedido: los mensajes de antes y, del último,
  // los bloques hasta el que lleva la marca (sin la marca).
  const sinMarca = (b) => { const { cache_control: _c, ...r } = b; return r; };
  const prefijoCacheado = (messages) => {
    const ultimo = messages.at(-1);
    const i = ultimo.content.findIndex((b) => b.cache_control);
    return i < 0 ? null : [...messages.slice(0, -1), { role: ultimo.role, content: ultimo.content.slice(0, i + 1).map(sinMarca) }];
  };
  const cuantasNotas = (content) => content.filter((b) => b.type === 'text' && b.text.includes('<blackcode>')).length;

  // 17. El caché de Anthropic con tools: lo que el turno N marcó para el caché
  //     es, byte a byte, el principio del pedido del turno N+1, aunque en el
  //     turno N el mensaje viajó con la nota de la app y en el N+1 con el
  //     registro de sus tools. Hasta la 1.36.0 el texto se pegaba en uno solo y
  //     cada turno pagaba el historial entero de nuevo.
  {
    const s = nuevaSesion();
    const turnoN = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [
      { rol: 'user', texto: 'hola' }, { rol: 'assistant', texto: 'buenas' }, { rol: 'user', texto: 'leé a.txt' },
    ] }, s, [
      deAnthropic([{ type: 'tool_use', id: 't1', name: 'fs_read', input: { paths: ['a.txt'] } }], 'tool_use'),
      deAnthropic([{ type: 'text', text: 'dice contenido de a' }]),
    ]);
    check(!turnoN.err && turnoN.pedidos.length === 2, `caché: el turno N ${turnoN.err?.message ?? turnoN.pedidos.length}`);
    const marcado = prefijoCacheado(turnoN.pedidos[0].messages);
    check(Array.isArray(marcado), 'caché: el pedido del turno N no marcó nada antes de la nota de la app');
    check(cuantasNotas(turnoN.pedidos[0].messages.at(-1).content) === 1, 'caché: la nota de arranque no viajó (o viajó dos veces)');
    // el turno siguiente, con el historial como lo guarda la app
    const plegado = guardas.foldToolRows([
      { role: 'user', content: 'hola' }, { role: 'assistant', content: 'buenas' }, { role: 'user', content: 'leé a.txt' },
      { role: 'tool', tool: 'fs_read', content: 'a.txt', status: 'ok' },
      { role: 'assistant', content: 'dice contenido de a' }, { role: 'user', content: 'gracias' },
    ]).map((m) => ({ rol: m.role, texto: m.content }));
    const turnoN1 = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: plegado }, nuevaSesion(), [deAnthropic([{ type: 'text', text: 'de nada' }])]);
    const m1 = turnoN1.pedidos[0].messages;
    const principio = [...m1.slice(0, marcado.length - 1), { role: m1[marcado.length - 1].role, content: m1[marcado.length - 1].content.slice(0, marcado.at(-1).content.length).map(sinMarca) }];
    check(JSON.stringify(principio) === JSON.stringify(marcado), `caché: el turno N+1 no empieza con lo que el turno N guardó\n    N:   ${JSON.stringify(marcado).slice(0, 300)}\n    N+1: ${JSON.stringify(principio).slice(0, 300)}`);
  }

  // 17b. Lo que cambia de un turno al otro (jobs con su duración, los canvas,
  //      la pestaña abierta) no va en el system: viaja al final del último
  //      mensaje, detrás de la marca de caché. En el system cambiaba el
  //      principio del pedido y el chat entero se pagaba de nuevo en cada turno
  //      (auditoría funcional, motor 13).
  {
    const conContexto = (texto) => { const s = nuevaSesion({ tools: ['fs_read', 'job_output'] }); s.contexto = () => texto; return s; };
    const pedido = { modelo: 'claude-opus-5-5', instrucciones: 'Sos BlackCode.', mensajes: [{ rol: 'user', texto: 'hola' }] };
    const a1 = await correr(anthropic, pedido, conContexto('## Background jobs still running\n- job j1 · running · 1m'), [deAnthropic([{ type: 'text', text: 'a' }])]);
    const a2 = await correr(anthropic, pedido, conContexto('## Background jobs still running\n- job j1 · running · 4m'), [deAnthropic([{ type: 'text', text: 'b' }])]);
    const [q1, q2] = [a1.pedidos[0], a2.pedidos[0]];
    check(q1 && q2 && q1.system === q2.system, 'contexto, anthropic: el system cambió entre dos turnos que solo difieren en la duración de un job');
    check(q1 && !q1.system.includes('Background jobs still running'), 'contexto, anthropic: los jobs siguen en el system');
    const ultimo = q1?.messages.at(-1).content ?? [];
    const marca = ultimo.findIndex((b) => b.cache_control);
    const dondeCtx = ultimo.findIndex((b) => b.type === 'text' && b.text.includes('- job j1 · running · 1m'));
    check(marca >= 0 && dondeCtx > marca, `contexto, anthropic: el contexto no va detrás de la marca de caché (marca ${marca}, contexto ${dondeCtx})`);
    const v1 = await correr(venice, { ...pedido, modelo: 'zai-org-glm-5.3-flash' }, conContexto('## Background jobs still running\n- job j1 · running · 2m'), [deVenice([{ content: 'ok' }])]);
    const vm = v1.pedidos[0]?.messages ?? [];
    check(vm[0]?.role === 'system' && !vm[0].content.includes('Background jobs still running'), 'contexto, venice: los jobs siguen en el system');
    check(textoDe(vm.find((m, i) => m.role === 'user' && i > 0)?.content ?? '').includes('- job j1 · running · 2m'), 'contexto, venice: el contexto no viajó con el mensaje del usuario');
    // el armado de verdad: el system no recibe jobs, canvas ni la pestaña
    const idx = fs.readFileSync(path.join(NIX, 'tools', 'index.cjs'), 'utf8');
    const linea = idx.split('\n').find((l) => l.includes('s.sistema = (instrucciones) =>')) ?? '';
    check(linea && !/trabajos|canvas\(|pestana|migaja/.test(linea), `contexto: index.cjs le sigue pasando lo que cambia al system: ${linea.trim().slice(0, 160)}`);
  }

  // 18. Un error que llega a mitad del stream sin texto mostrado (Anthropic
  //     saturado) se reintenta, y la ronda pedida de nuevo NO suma otra copia
  //     de la nota de la app.
  {
    const s = nuevaSesion();
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'hola' }] }, s, [
      sobrecarga,
      deAnthropic([{ type: 'text', text: 'listo' }]),
    ]);
    check(!r.err && r.fin?.motivo === 'fin' && r.texto === 'listo' && r.pedidos.length === 2, `reintento: ${r.err?.message ?? JSON.stringify(r.fin)} (${r.pedidos.length} pedidos)`);
    check(r.pedidos.length === 2 && cuantasNotas(r.pedidos[1].messages.at(-1).content) === 1, `reintento: la nota viajó ${r.pedidos[1] ? cuantasNotas(r.pedidos[1].messages.at(-1).content) : '?'} veces en el reintento`);
    // siempre saturado: un error que se entiende, no «error (no code)»
    const s2 = nuevaSesion();
    const r2 = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: [{ rol: 'user', texto: 'hola' }] }, s2, [sobrecarga, sobrecarga, sobrecarga]);
    check(r2.err?.message === 'Anthropic is overloaded right now. Try again in a moment.' && r2.pedidos.length === 3, `saturado: «${r2.err?.message}» tras ${r2.pedidos.length} pedidos`);
  }

  // 19. Las tools de un turno frenado (o fallido) antes de que el modelo
  //     contestara: corrieron, y el turno siguiente lo sabe. Hasta la 1.36.0
  //     esas filas se tiraban.
  {
    const plegado = guardas.foldToolRows([
      { role: 'user', content: 'borrá b.txt' },
      { role: 'tool', tool: 'fs_delete', content: 'b.txt', status: 'ok' },
      { role: 'user', content: '¿qué pasó?' },
    ]);
    check(plegado.length === 3 && plegado[1].role === 'user' && plegado[1].appRecord === true, `frenado: el registro quedó como ${JSON.stringify(plegado).slice(0, 200)}`);
    check(String(plegado[1]?.content).includes('fs_delete(b.txt) -> ok') && /stopped or failed before you replied/.test(String(plegado[1]?.content)), `frenado: el registro dice «${String(plegado[1]?.content).slice(0, 300)}»`);
    // …y viaja: en Anthropic, fundido con los mensajes del usuario
    const r = await correr(anthropic, { modelo: 'claude-opus-5-5', instrucciones: '', mensajes: plegado.map((m) => ({ rol: m.role, texto: m.content })) }, nuevaSesion({ tools: [] }), [deAnthropic([{ type: 'text', text: 'lo borré' }])]);
    check(r.pedidos[0].messages.length === 1 && textoDe(r.pedidos[0].messages[0].content).includes('fs_delete(b.txt) -> ok'), 'frenado: el registro no llegó al modelo');
    // un turno que SÍ contestó sigue igual: su registro va antes de la respuesta
    const normal = guardas.foldToolRows([
      { role: 'user', content: 'a' }, { role: 'tool', tool: 'fs_read', content: 'a.txt', status: 'ok' }, { role: 'assistant', content: 'leído' }, { role: 'user', content: 'b' },
    ]);
    check(normal.map((m) => m.role).join() === 'user,user,assistant,user' && /before the reply that follows/.test(normal[1].content), 'frenado: cambió el registro de un turno que contestó');
  }

  // 20. Venice: dos rondas que rescatan una llamada escrita como texto cada una
  //     no repiten el id (`salvaged_1` las dos, hasta la 1.36.0).
  {
    const s = nuevaSesion();
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      deVenice([{ content: '```tool\n{"name":"fs_read","arguments":{"paths":["a.txt"]}}\n```' }]),
      deVenice([{ content: '```tool\n{"name":"fs_write","arguments":{"path":"rescate.txt","content":"hola"}}\n```' }]),
      deVenice([{ content: 'Listo.' }]),
    ]);
    const ids = (r.pedidos[2]?.messages ?? []).flatMap((m) => (m.tool_calls ?? []).map((c) => c.id));
    check(r.pedidos.length === 3 && ids.length === 2 && new Set(ids).size === 2, `venice, rescate: los ids de las llamadas rescatadas son ${JSON.stringify(ids)}`);
  }

  // 21. Venice: un stream que se corta sin `[DONE]` ni `finish_reason` es un
  //     error, no una respuesta completa.
  {
    const s = nuevaSesion();
    const r = await correr(venice, { modelo: 'alfa-2', instrucciones: '', mensajes: [{ rol: 'user', texto: 'x' }] }, s, [
      (res) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'a medias' } }] })}\n\n`),
    ]);
    check(r.err?.message === 'The connection to Venice dropped in the middle of the answer.' && r.texto === 'a medias', `venice, cortado: ${r.err?.message ?? JSON.stringify(r.fin)}`);
  }

  // 22. Qué imágenes del chat viajan (achicar.cjs): las de los mensajes más
  //     recientes, con tope; las de antes, una nota. Hasta la 1.36.0 viajaban
  //     todas, y un chat con muchas quedaba roto para siempre.
  {
    const { recortar, pesoDe } = require(path.join(NIX, 'achicar.cjs'));
    const img = (n) => `data:image/png;base64,${'A'.repeat(n)}`;
    const msgs = Array.from({ length: 10 }, (_, i) => ({ rol: 'user', texto: `m${i}`, imagenes: [img(400)], t: 1000 + i }));
    const r = recortar(msgs, { max: 8, peso: 1e9 });
    check(r.slice(2).every((m) => m.imagenes?.length === 1) && r.slice(0, 2).every((m) => !m.imagenes && /no longer sent/.test(m.texto) && m.texto.startsWith(`m`)), `imágenes: viajaron ${r.map((m) => m.imagenes?.length ?? 0).join()}`);
    check(r[0].t === 1000, 'imágenes: el mensaje recortado perdió su hora');
    check(msgs.every((m) => m.imagenes.length === 1), 'imágenes: recortar cambió los mensajes que recibió');
    // por peso: el corte es contiguo desde el final
    const r2 = recortar([{ rol: 'user', texto: 'a', imagenes: [img(400)] }, { rol: 'user', texto: 'b', imagenes: [img(4000)] }, { rol: 'user', texto: 'c', imagenes: [img(400)] }], { max: 99, peso: pesoDe(img(400)) * 2 });
    check(r2.map((m) => m.imagenes?.length ?? 0).join() === '0,0,1', `imágenes, por peso: viajaron ${r2.map((m) => m.imagenes?.length ?? 0).join()}`);
    // el último mensaje viaja siempre con las suyas, aunque pasen el tope
    const r3 = recortar([{ rol: 'user', texto: 'a', imagenes: [img(400), img(400), img(400)] }], { max: 1, peso: 1 });
    check(r3[0].imagenes?.length === 3, 'imágenes: el último mensaje no viajó con sus imágenes');
    // una imagen que pasa el tope de una se achica
    let achicadas = 0;
    const r4 = recortar([{ rol: 'user', texto: 'a', imagenes: [img(4000)] }], { imagenMax: 100, achicarla: () => { achicadas++; return img(8); } });
    check(achicadas === 1 && r4[0].imagenes[0] === img(8), 'imágenes: una imagen pesada no se achicó');
    // un mensaje sin texto queda solo con la nota
    const r5 = recortar([{ rol: 'user', texto: '', imagenes: [img(4)] }, { rol: 'user', texto: 'x', imagenes: [img(4)] }], { max: 1 });
    check(/^\[1 image was attached/.test(r5[0].texto), `imágenes: un mensaje sin texto quedó «${r5[0].texto}»`);
  }

  // 23. El cableado en chat.cjs: el turno se arma adentro de un try (un error
  //     al armarlo ya no deja `activos` colgado), con un vigía de inactividad
  //     que no cuenta mientras corre una tool, y la rama de un modelo que no
  //     ve conserva la hora de cada mensaje.
  {
    const chat = fs.readFileSync(path.join(NIX, 'chat.cjs'), 'utf8');
    check(/try \{\s*return empezarTurno\(pedido, control, avisar\);\s*\} catch \(err\) \{\s*activos\.delete\(pedido\.id\);/.test(chat), 'cableado: armar el turno no está protegido (activos puede quedar colgado)');
    check(/sesion\.correr = async \(\.\.\.a\) => \{ pausar\(\);/.test(chat) && /onVida: toque/.test(chat), 'cableado: el vigía del turno no está conectado');
    check(/const \{ imagenes: _fuera, \.\.\.resto \} = m;\s*return \{ \.\.\.resto, texto:/.test(chat), 'cableado: la rama de un modelo que no ve pierde la hora');
    check(chat.includes("require('./achicar.cjs').recortar(pedido.mensajes)"), 'cableado: las imágenes del chat viajan sin tope');
    // el redactor: si el envío no sale, lo escrito y lo adjuntado vuelven
    const redactor = fs.readFileSync(path.join(NIX, '..', 'renderer', 'chat.js'), 'utf8');
    check(/const salio = await datos\.enviar\(c\.id, texto, adjuntos\.tomar\([^;]*\)\)\.catch\(\(\) => false\);\s*[\s\S]{0,300}if \(!salio && datos\.chatActual\(\)\?\.id === c\.id\) \{\s*if \(!area\.value\.trim\(\)\) \{ area\.value = texto;[\s\S]{0,80}adjuntos\.restaurar\(guardados\)/.test(redactor), 'cableado: si el envío no sale, el texto se pierde');
  }

  // 24. Un turno de LLAMADA que puede actuar (etapa 3, 1.43.0): con los grupos
  //     que Fran prendió en Settings › Calls, las tools de esos grupos se
  //     ofrecen, y la tarjeta la decide la política (llamada-politica.cjs), no
  //     el modo automático ni «no preguntar más». La tarjeta de una llamada va
  //     sin la casilla y con plazo: vencida, la tool queda 'declined' con el
  //     texto de timeout y la interfaz recibe 'confirmar-fin'. Si la llamada
  //     viene del celu, ni se muestra. Se arma como lo arma chat.cjs (con sus
  //     funciones de verdad, reglaDeLlamada y esperarTarjeta) y el cableado se
  //     mira en su fuente.
  {
    const { esperarTarjeta, contestarTarjeta, reglaDeLlamada, PLAZO_TARJETA_MS } = require(path.join(NIX, 'chat.cjs'));
    check(PLAZO_TARJETA_MS === 20000, `llamada que actúa: el plazo de la tarjeta es ${PLAZO_TARJETA_MS} ms, no 20 s`);
    const carpetaLl = path.join(taller, 'blackcode-space');
    fs.mkdirSync(carpetaLl, { recursive: true });
    fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
    const PLAZO = 120;
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    const hasta = async (cond, ms = 2000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (cond()) return true; await pausa(5); } return cond(); };
    // `comoSiempre`: la regla de un chat (manual sin confiar pide; automático no).
    // `aprobados`: lo aprobado «for this call» (chat → Set de grupos), como el
    // Map de chat.cjs; `epoca()`: la de la llamada en curso. Las dos se leen en
    // cada tool, como en chat.cjs.
    const turno = ({ actuar, modo = 'auto', confiados = [], remota = false, carpeta = carpetaLl, aprobados = new Map(), epoca = () => 0, vigente = null }) => {
      const pendientes = new Map();
      const eventos = [];
      const avisar = (tipo, extra = {}) => eventos.push({ tipo, ...extra });
      const ac = new AbortController();
      const armados = [];
      const comoSiempre = (name) => modo !== 'auto' && !confiados.includes(name);
      const s = herramientas.crearSesion({
        reqId: `rl${Math.random().toString(36).slice(2, 8)}`, convoId: 'c-llamada', ac, cwd: carpeta,
        tools: ['fs_read', 'fs_write', 'fs_edit', 'fs_delete', 'shell_exec', 'hang_up'],
        telefono: { actuar },
        confirma: reglaDeLlamada(comoSiempre, { carpeta, actuar, confiados: () => aprobados.get('c-llamada'), ...(vigente ? { vigente } : {}) }),
        confirm: (name, args, callId) => esperarTarjeta({ pendientes, signal: ac.signal, callId, name, chat: 'c-llamada', avisar, armar: async () => { armados.push(name); return { callId, name }; }, sinConfiar: true, plazoMs: PLAZO, remota: () => remota, ofrecerLlamada: true, epoca: epoca() }),
      });
      // (lo que hace 'chat:confirmar' con la respuesta de la interfaz)
      const contestar = (respuesta, { epocaAhora = epoca(), confiadosChat = new Map() } = {}) => contestarTarjeta(respuesta, { pendientes, confiados: confiadosChat, aprobados, epoca: epocaAhora });
      return { s, pendientes, eventos, ac, armados, aprobados, contestar };
    };

    // todo apagado: como antes, no hay con qué escribir
    const apagado = turno({ actuar: false });
    check(!apagado.s.nombres.includes('fs_write') && apagado.s.nombres.includes('fs_read') && apagado.s.nombres.includes('hang_up'), `llamada que actúa: con todo apagado se ofrecen ${apagado.s.nombres.join()}`);

    const prendido = turno({ actuar: { archivos: true } });
    const ofrece = prendido.s.nombres.includes('fs_write') && prendido.s.nombres.includes('fs_edit');
    check(ofrece, `llamada que actúa: con «Files» prendido la sesión no ofrece fs_write ni fs_edit (ofrece ${prendido.s.nombres.join()}). ¿main/tools/sesion.cjs sigue aplastando telefono.actuar a booleano?`);
    check(!prendido.s.nombres.includes('shell_exec'), 'llamada que actúa: un grupo apagado (comandos) se ofrece igual');
    if (ofrece) {
      // crear uno nuevo adentro de la carpeta de las llamadas: corre solo
      {
        const { s, eventos } = turno({ actuar: { archivos: true } });
        const r = await s.correr('fs_write', { path: 'nuevo.txt', content: 'hola\n' });
        check(!r.error && fs.readFileSync(path.join(carpetaLl, 'nuevo.txt'), 'utf8') === 'hola\n', `llamada que actúa: crear adentro de la carpeta no corrió (${r.out})`);
        check(!eventos.some((e) => e.tipo === 'confirmar'), 'llamada que actúa: crear un archivo nuevo adentro de la carpeta mostró la tarjeta');
      }
      // pisar uno que existe: tarjeta, sin casilla y con plazo; aprobada, corre (y en automático igual pregunta)
      {
        const { s, eventos, pendientes } = turno({ actuar: { archivos: true } });
        const corrida = s.correr('fs_write', { path: 'viejo.txt', content: 'pisado\n' });
        await hasta(() => eventos.some((e) => e.tipo === 'confirmar'));
        const tarjeta = eventos.find((e) => e.tipo === 'confirmar');
        check(tarjeta?.sinConfiar === true && tarjeta?.plazoMs === PLAZO, `llamada que actúa: la tarjeta salió como ${JSON.stringify(tarjeta)} (sin sinConfiar o sin plazoMs)`);
        check(pendientes.get(tarjeta?.callId)?.sinConfiar === true, 'llamada que actúa: la tarjeta que espera no queda marcada sin casilla (un «confiar» falso contaría)');
        pendientes.get(tarjeta?.callId)?.resolver(true);
        const r = await corrida;
        check(!r.error && fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'pisado\n', `llamada que actúa: aprobada, no corrió (${r.out})`);
        await pausa(PLAZO + 60);
        check(!eventos.some((e) => e.tipo === 'confirmar-fin') && pendientes.size === 0, 'llamada que actúa: contestada a tiempo, el reloj siguió vivo y la dio por vencida igual');
      }
      // nadie contesta: vence, 'declined' con el texto de timeout, y 'confirmar-fin'
      {
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
        const { s, eventos, pendientes } = turno({ actuar: { archivos: true } });
        const t0 = Date.now();
        const r = await s.correr('fs_write', { path: 'viejo.txt', content: 'vencido\n' });
        const tarjeta = eventos.find((e) => e.tipo === 'confirmar');
        const fin = eventos.find((e) => e.tipo === 'confirmar-fin');
        check(r.error && /expired with no answer/.test(r.out) && /Do not retry/.test(r.out), `llamada que actúa: vencida, el modelo leyó «${r.out}»`);
        check(s.resumen().at(-1)?.status === 'declined', `llamada que actúa: vencida quedó ${s.resumen().at(-1)?.status}, no declined`);
        check(fin?.callId === tarjeta?.callId && fin?.motivo === 'timeout' && Date.now() - t0 >= PLAZO - 5, `llamada que actúa: el fin de la tarjeta llegó como ${JSON.stringify(fin)}`);
        check(pendientes.size === 0 && fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'viejo\n', 'llamada que actúa: vencida, la tarjeta quedó esperando o la tool corrió igual');
      }
      // «no preguntar más en este chat» y el modo manual no cambian lo que decide la política
      {
        const confiado = turno({ actuar: { archivos: true }, modo: 'manual', confiados: ['fs_write', 'fs_edit'] });
        check(confiado.s.run.needsConfirm('fs_write', { path: path.join(carpetaLl, 'viejo.txt'), content: 'x' }) === true, 'llamada que actúa: «no preguntar más» salteó la tarjeta de pisar un archivo');
        check(confiado.s.run.needsConfirm('fs_edit', { path: path.join(carpetaLl, 'nuevo.txt'), old_string: 'a', new_string: 'b' }) === true, 'llamada que actúa: «no preguntar más» salteó la tarjeta de fs_edit');
        check(confiado.s.run.needsConfirm('fs_write', { path: path.join(carpetaLl, 'otro-nuevo.txt'), content: 'x' }) === false, 'llamada que actúa: en manual, crear adentro de la carpeta pidió tarjeta');
        check(confiado.s.run.needsConfirm('fs_write', { path: path.join(taller, 'afuera-nuevo.txt'), content: 'x' }) === true, 'llamada que actúa: crear AFUERA de la carpeta corrió sin tarjeta');
        // las que no actúan siguen con la regla de siempre
        check(turno({ actuar: { archivos: true }, modo: 'manual', confiados: ['fs_read'] }).s.run.needsConfirm('fs_read', { paths: ['a.txt'] }) === false && turno({ actuar: { archivos: true }, modo: 'manual' }).s.run.needsConfirm('fs_read', { paths: ['a.txt'] }) === true, 'llamada que actúa: una de lectura no sigue la regla de siempre');
        check(prendido.s.run.needsConfirm('fs_read', { paths: ['a.txt'] }) === false && prendido.s.run.needsConfirm('hang_up', {}) === false, 'llamada que actúa: en automático, leer o colgar pide tarjeta');
        // sin carpeta (no se pudo crear): todo lo de archivos pide
        const sinCarpeta = turno({ actuar: { archivos: true }, carpeta: '' });
        check(sinCarpeta.s.run.needsConfirm('fs_write', { path: path.join(carpetaLl, 'otro-nuevo.txt'), content: 'x' }) === true, 'llamada que actúa: sin carpeta de las llamadas, crear corrió sin tarjeta');
      }
      // la llamada del celu: ni se muestra, y el modelo sabe por qué
      {
        const { s, eventos, pendientes, armados } = turno({ actuar: { archivos: true }, remota: true });
        const r = await s.correr('fs_write', { path: 'viejo.txt', content: 'desde el celu\n' });
        check(r.error && /comes from the phone/.test(r.out) && s.resumen().at(-1)?.status === 'declined', `llamada del celu: el modelo leyó «${r.out}»`);
        check(!eventos.some((e) => e.tipo === 'confirmar') && !armados.length && pendientes.size === 0, 'llamada del celu: se mandó (o se armó) la tarjeta');
        check(fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'viejo\n', 'llamada del celu: la tool corrió');
        // …y crear adentro, que no pide tarjeta, corre igual desde el celu
        const r2 = await s.correr('fs_write', { path: 'del-celu.txt', content: 'x' });
        check(!r2.error && fs.existsSync(path.join(carpetaLl, 'del-celu.txt')), `llamada del celu: crear adentro de la carpeta no corrió (${r2.out})`);
      }
      // un Stop con la tarjeta abierta: 'abort', y el reloj no queda vivo
      {
        const { s, eventos, pendientes, ac } = turno({ actuar: { archivos: true } });
        const corrida = s.correr('fs_write', { path: 'viejo.txt', content: 'frenado\n' });
        await hasta(() => eventos.some((e) => e.tipo === 'confirmar'));
        ac.abort();
        const r = await corrida;
        await pausa(PLAZO + 60);
        check(r.error && s.resumen().at(-1)?.status === 'aborted', `llamada que actúa: un Stop con la tarjeta abierta dio ${s.resumen().at(-1)?.status}`);
        check(!eventos.some((e) => e.tipo === 'confirmar-fin') && pendientes.size === 0, 'llamada que actúa: después de un Stop el reloj de la tarjeta siguió vivo');
      }

      // ----- 1.44.0: niveles por grupo y «Allow for this call» -----
      // (Fran aprobó 15 tarjetas de 15 en una llamada, 11 para mandar un WhatsApp)
      const pisar = { path: path.join(carpetaLl, 'viejo.txt'), content: 'x' };
      const borrar = { path: path.join(carpetaLl, 'viejo.txt') };
      // nivel allow: corre sin tarjeta (también pisar, que en ask pide); en ask, pide
      {
        const allow = turno({ actuar: { archivos: 'allow', comandos: 'ask' } });
        check(allow.s.run.needsConfirm('fs_write', pisar) === false && allow.s.run.needsConfirm('fs_edit', { path: pisar.path, old_string: 'a', new_string: 'b' }) === false, 'niveles: con Files en allow, pisar o editar pidió tarjeta');
        check(allow.s.run.needsConfirm('shell_exec', { command: 'echo' }) === true, 'niveles: Commands en ask no pidió tarjeta');
        check(allow.s.run.needsConfirm('fs_delete', borrar) === true, 'niveles: con Files en allow, mandar a la papelera no pidió tarjeta (es de SIEMPRE_PIDE)');
        check(turno({ actuar: { comandos: 'allow' } }).s.run.needsConfirm('shell_exec', { command: 'echo' }) === false, 'niveles: Commands en allow pidió tarjeta');
        // (y corre de verdad, sin ningún evento de tarjeta)
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
        const r = await allow.s.correr('fs_write', { path: 'viejo.txt', content: 'pisado sin tarjeta\n' });
        check(!r.error && fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'pisado sin tarjeta\n' && !allow.eventos.some((e) => e.tipo === 'confirmar'), `niveles: en allow, pisar no corrió solo (${r.out})`);
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
        check(turno({ actuar: { archivos: 'ask' } }).s.run.needsConfirm('fs_write', pisar) === true, 'niveles: con Files en ask, pisar no pidió tarjeta');
        // la llamada del celu: lo que está en allow corre, lo que pide tarjeta se rechaza
        const celu = turno({ actuar: { archivos: 'allow' }, remota: true });
        const rc = await celu.s.correr('fs_write', { path: 'viejo.txt', content: 'desde el celu, en allow\n' });
        check(!rc.error && fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'desde el celu, en allow\n', `niveles: desde el celu, lo que está en allow no corrió (${rc.out})`);
        const rd = await celu.s.correr('fs_delete', borrar);
        check(rd.error && /comes from the phone/.test(rd.out) && fs.existsSync(path.join(carpetaLl, 'viejo.txt')) && !celu.eventos.some((e) => e.tipo === 'confirmar'), `niveles: desde el celu, la papelera no se rechazó de entrada (${rd.out})`);
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
      }
      // bajar un nivel en Settings a mitad de un turno frena desde la tool
      // siguiente: vale lo más cauto entre la foto del turno y lo vigente.
      // Subirlo no afloja nada, y si lo vigente no se puede leer, pregunta.
      {
        let ahora = { archivos: 'allow', comandos: 'allow' };
        const t = turno({ actuar: { archivos: 'allow', comandos: 'allow' }, vigente: () => ahora });
        const pisar = { path: path.join(carpetaLl, 'viejo.txt'), content: 'x' };
        const crear = { path: path.join(carpetaLl, 'nuevo-a-mitad.txt'), content: 'x' };
        check(t.s.run.needsConfirm('fs_write', pisar) === false && t.s.run.needsConfirm('shell_exec', { command: 'echo hola' }) === false, 'a mitad de turno: con «Allow» en la foto y vigente, pidió tarjeta');
        ahora = { archivos: 'ask', comandos: 'allow' };
        check(t.s.run.needsConfirm('fs_write', pisar) === true && t.s.run.needsConfirm('fs_write', crear) === false && t.s.run.needsConfirm('shell_exec', { command: 'echo hola' }) === false, 'a mitad de turno: bajar «Files» a «Ask» no hizo preguntar al pisar (o tocó otro grupo)');
        ahora = { archivos: 'off', comandos: 'off' };
        check(t.s.run.needsConfirm('fs_write', crear) === true && t.s.run.needsConfirm('shell_exec', { command: 'echo hola' }) === true, 'a mitad de turno: apagar un grupo no frenó lo que quedaba del turno');
        ahora = null;
        check(t.s.run.needsConfirm('fs_write', crear) === true, 'a mitad de turno: sin niveles vigentes que leer, corrió solo');
        const sube = turno({ actuar: { archivos: 'ask' }, vigente: () => ({ archivos: 'allow' }) });
        check(sube.s.run.needsConfirm('fs_write', pisar) === true, 'a mitad de turno: subir un nivel aflojó el turno que ya estaba corriendo');
        const tira = turno({ actuar: { archivos: 'allow', comandos: 'allow' }, vigente: () => { throw new Error('no se pudo leer'); } });
        check(tira.s.run.needsConfirm('fs_write', pisar) === true && tira.s.run.needsConfirm('fs_write', crear) === false && tira.s.run.needsConfirm('shell_exec', { command: 'echo hola' }) === true, 'a mitad de turno: si lo vigente tira, no cayó en «Ask» para todo');
      }
      // la tarjeta ofrece «Allow for this call» solo donde la política lo deja
      {
        const t = turno({ actuar: { archivos: 'ask' } });
        const corrida = t.s.correr('fs_write', { path: 'viejo.txt', content: 'x\n' });
        await hasta(() => t.eventos.some((e) => e.tipo === 'confirmar'));
        const tarjeta = t.eventos.find((e) => e.tipo === 'confirmar');
        check(JSON.stringify(tarjeta?.porLlamada) === JSON.stringify({ grupo: 'archivos', etiqueta: 'Files' }), `por llamada: la tarjeta de fs_write salió con porLlamada ${JSON.stringify(tarjeta?.porLlamada)}`);
        t.contestar({ callId: tarjeta?.callId, permitir: false, porLlamada: true });
        await corrida;
        check(!t.aprobados.size, 'por llamada: un rechazo con porLlamada aprobó el grupo');
        // fs_delete (SIEMPRE_PIDE): sin porLlamada, y un porLlamada que igual llega no cuenta
        const corrida2 = t.s.correr('fs_delete', borrar);
        await hasta(() => t.eventos.filter((e) => e.tipo === 'confirmar').length === 2);
        const tarjeta2 = t.eventos.filter((e) => e.tipo === 'confirmar')[1];
        check(tarjeta2?.name === 'fs_delete' && !('porLlamada' in (tarjeta2 ?? {})), `por llamada: la tarjeta de fs_delete ofrece «Allow for this call» (${JSON.stringify(tarjeta2)})`);
        const r2 = t.contestar({ callId: tarjeta2?.callId, permitir: true, confiar: false, porLlamada: true });
        const fin2 = await corrida2;
        check(r2.ok && !fin2.error && !t.aprobados.size, `por llamada: un porLlamada sobre una tarjeta que no lo ofrecía aprobó algo (${JSON.stringify([...t.aprobados])})`);
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
        // el evento lo arma esperarTarjeta: un porLlamada que traiga `armar` no pasa
        const pend = new Map();
        const ev = [];
        const pr = esperarTarjeta({ pendientes: pend, callId: 'y:1', name: 'fs_delete', avisar: (tipo, e) => ev.push({ tipo, ...e }), armar: async () => ({ callId: 'y:1', porLlamada: { grupo: 'archivos', etiqueta: 'Files' } }), sinConfiar: true, ofrecerLlamada: true });
        await hasta(() => ev.length);
        check(!('porLlamada' in ev[0]) && !('porLlamada' in pend.get('y:1')), 'por llamada: un porLlamada que traía el evento armado pasó a la tarjeta');
        pend.get('y:1').resolver(false);
        await pr;
        // y fuera de una llamada (sin ofrecerLlamada), nunca
        const pr2 = esperarTarjeta({ pendientes: pend, callId: 'y:2', name: 'fs_write', avisar: (tipo, e) => ev.push({ tipo, ...e }), armar: async () => ({ callId: 'y:2' }) });
        await hasta(() => ev.length === 2);
        check(!('porLlamada' in ev[1]) && !pend.get('y:2').porLlamada, 'por llamada: una tarjeta de chat ofrece «Allow for this call»');
        pend.get('y:2').resolver(false);
        await pr2;
      }
      // «Allow for this call»: corre, y el grupo deja de preguntar en lo que queda
      // del turno y en los turnos siguientes de la llamada; NO una de SIEMPRE_PIDE
      // ni una de otro grupo. Lo de otro chat no cuenta.
      {
        const aprobados = new Map();
        const t = turno({ actuar: { archivos: 'ask', comandos: 'ask' }, aprobados });
        check(t.s.run.needsConfirm('fs_edit', { path: pisar.path, old_string: 'a', new_string: 'b' }) === true, 'por llamada: antes de aprobar, fs_edit no pedía tarjeta');
        const corrida = t.s.correr('fs_write', { path: 'viejo.txt', content: 'por la llamada\n' });
        await hasta(() => t.eventos.some((e) => e.tipo === 'confirmar'));
        const tarjeta = t.eventos.find((e) => e.tipo === 'confirmar');
        const r = t.contestar({ callId: tarjeta?.callId, permitir: true, confiar: false, porLlamada: true });
        const fin = await corrida;
        check(r.ok && r.confio === false && !fin.error && fs.readFileSync(path.join(carpetaLl, 'viejo.txt'), 'utf8') === 'por la llamada\n', `por llamada: aprobada así, no corrió (${fin.out})`);
        check(JSON.stringify([...(aprobados.get('c-llamada') ?? [])]) === '["archivos"]' && aprobados.size === 1, `por llamada: quedó aprobado ${JSON.stringify([...aprobados].map(([c, s]) => [c, [...s]]))}`);
        // en lo que queda del MISMO turno (la regla consulta en cada tool)
        check(t.s.run.needsConfirm('fs_edit', { path: pisar.path, old_string: 'a', new_string: 'b' }) === false && t.s.run.needsConfirm('fs_write', pisar) === false, 'por llamada: la siguiente del grupo en el mismo turno pidió tarjeta');
        check(t.s.run.needsConfirm('fs_delete', borrar) === true, 'por llamada: la papelera dejó de preguntar al aprobar el grupo');
        check(t.s.run.needsConfirm('shell_exec', { command: 'echo' }) === true, 'por llamada: una de otro grupo dejó de preguntar');
        // en un turno siguiente de la misma llamada
        const t2 = turno({ actuar: { archivos: 'ask', comandos: 'ask' }, aprobados });
        check(t2.s.run.needsConfirm('fs_write', pisar) === false && t2.s.run.needsConfirm('fs_delete', borrar) === true, 'por llamada: en el turno siguiente, el grupo aprobado volvió a preguntar (o la papelera dejó de hacerlo)');
        // con el grupo en off, una aprobación vieja no lo suelta (ni se ofrece)
        const t3 = turno({ actuar: { comandos: 'ask' }, aprobados });
        check(!t3.s.nombres.includes('fs_write'), 'por llamada: un grupo en off se ofrece por estar aprobado');
        // se olvida al terminar la llamada (chat.cjs vacía el Map en alCerrarLlamada)
        aprobados.clear();
        check(t2.s.run.needsConfirm('fs_write', pisar) === true, 'por llamada: terminada la llamada, el grupo siguió sin preguntar');
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
      }
      // una tarjeta mostrada en una llamada que ya terminó (otra época) no aprueba nada para la siguiente
      {
        let epocaLlamada = 0;
        const aprobados = new Map();
        const t = turno({ actuar: { archivos: 'ask' }, aprobados, epoca: () => epocaLlamada });
        const corrida = t.s.correr('fs_write', { path: 'viejo.txt', content: 'tarde\n' });
        await hasta(() => t.eventos.some((e) => e.tipo === 'confirmar'));
        const tarjeta = t.eventos.find((e) => e.tipo === 'confirmar');
        aprobados.clear();
        epocaLlamada++;
        t.contestar({ callId: tarjeta?.callId, permitir: true, confiar: false, porLlamada: true }, { epocaAhora: epocaLlamada });
        await corrida;
        check(!aprobados.size, 'por llamada: un clic sobre la tarjeta de una llamada ya terminada aprobó el grupo para la siguiente');
        fs.writeFileSync(path.join(carpetaLl, 'viejo.txt'), 'viejo\n');
      }
    }
    // contestarTarjeta suelta: lo que se aprueba es lo que se mostró
    {
      const pendientes = new Map();
      const confiadosChat = new Map();
      const aprobados = new Map();
      let resuelto = null;
      pendientes.set('z:1', { name: 'fs_read', chat: 'c1', sinConfiar: false, resolver: (v) => { resuelto = v; } });
      const r = contestarTarjeta({ callId: 'z:1', permitir: true, confiar: true, porLlamada: true }, { pendientes, confiados: confiadosChat, aprobados, epoca: 0 });
      check(r.ok && r.confio && resuelto === true && confiadosChat.get('c1')?.has('fs_read') && !aprobados.size, `contestarTarjeta: la de un chat (${JSON.stringify(r)})`);
      check(contestarTarjeta({ callId: 'z:nada', permitir: true }, { pendientes, confiados: confiadosChat, aprobados }).ok === false, 'contestarTarjeta: una tarjeta que no espera contestó ok');
      check(contestarTarjeta(null, { pendientes, confiados: confiadosChat, aprobados }).ok === false, 'contestarTarjeta: sin respuesta no dio ok false');
      // porLlamada tiene que ser true de verdad (un 'true' de texto no aprueba)
      pendientes.set('z:2', { name: 'fs_write', chat: 'c2', sinConfiar: true, porLlamada: 'archivos', epoca: 3, resolver: () => {} });
      contestarTarjeta({ callId: 'z:2', permitir: true, porLlamada: 'true' }, { pendientes, confiados: confiadosChat, aprobados, epoca: 3 });
      check(!aprobados.size, 'contestarTarjeta: un porLlamada de texto aprobó el grupo');
      // una tarjeta de llamada que NO lo ofrecía (sin la marca de su grupo), aunque sea de esta época
      pendientes.set('z:4', { name: 'fs_write', chat: 'c2', sinConfiar: true, epoca: 3, resolver: () => {} });
      contestarTarjeta({ callId: 'z:4', permitir: true, porLlamada: true }, { pendientes, confiados: confiadosChat, aprobados, epoca: 3 });
      check(!aprobados.size, 'contestarTarjeta: un porLlamada sobre una tarjeta sin la marca de su grupo aprobó algo');
      pendientes.set('z:3', { name: 'fs_write', chat: 'c2', sinConfiar: true, porLlamada: 'archivos', epoca: 3, resolver: () => {} });
      contestarTarjeta({ callId: 'z:3', permitir: true, confiar: true, porLlamada: true }, { pendientes, confiados: confiadosChat, aprobados, epoca: 3 });
      check(aprobados.get('c2')?.has('archivos') && !confiadosChat.get('c2'), 'contestarTarjeta: «Allow for this call» no aprobó el grupo, o un confiar en la tarjeta sin casilla contó');
    }
    // esperarTarjeta suelta: un turno frenado no arma nada; sin plazo, no vence
    {
      const pendientes = new Map();
      const eventos = [];
      const ac = new AbortController();
      ac.abort();
      let armo = false;
      const r = await esperarTarjeta({ pendientes, signal: ac.signal, callId: 'x:1', name: 'fs_write', avisar: (t, e) => eventos.push({ t, ...e }), armar: async () => { armo = true; return {}; }, plazoMs: PLAZO, remota: () => true });
      check(r === 'abort' && !armo && !eventos.length, `esperarTarjeta: frenado dio ${r}`);
      const ac2 = new AbortController();
      const p = esperarTarjeta({ pendientes, signal: ac2.signal, callId: 'x:2', name: 'fs_read', avisar: (t, e) => eventos.push({ t, ...e }), armar: async () => ({ callId: 'x:2' }) });
      await pausa(PLAZO + 40);
      check(pendientes.has('x:2') && !eventos.some((e) => e.t === 'confirmar-fin') && eventos.find((e) => e.t === 'confirmar')?.plazoMs === undefined && eventos.find((e) => e.t === 'confirmar')?.sinConfiar === undefined, 'esperarTarjeta: una tarjeta de chat (sin plazo) venció o salió sin casilla');
      pendientes.get('x:2').resolver(false);
      check((await p) === false && !pendientes.size, 'esperarTarjeta: un rechazo no volvió como false');
    }
    // el cableado en chat.cjs
    const chat = fs.readFileSync(path.join(NIX, 'chat.cjs'), 'utf8');
    check(chat.includes('if (llamada) opcionesSesion.confirma = reglaDeLlamada(opcionesSesion.confirma, { carpeta: llamada.carpeta, actuar: llamada.actuar, confiados: () => aprobadosLlamada.get(pedido.chat), vigente: () => llamadas.paraElTurno().actuar });'), 'cableado de la llamada: la regla de la tarjeta no se monta en el turno con los niveles y lo aprobado para la llamada');
    // («Allow for this call» no va si la tool toca credenciales: la alarma se aprueba de a una)
    check(chat.includes('...(llamada ? { sinConfiar: true, plazoMs: plazoTarjeta, remota: llamadas.hayRemota, ofrecerLlamada: !herramientas.sensible(name, args), epoca: epocaLlamada } : {}),'), 'cableado de la llamada: la tarjeta no va sin casilla, con plazo, rechazando la del celu y ofreciendo «Allow for this call» (salvo con la alarma)');
    check(chat.includes('...(pedido.voz || mcp.pregunta(name) || sensible ? { sinConfiar: true } : {}), ...(sensible ? { sensible } : {})'), 'cableado de la alarma: la tarjeta no dice por qué salió, o tiene «no preguntar más»');
    // lo aprobado para la llamada: en memoria, se vacía al terminar la llamada, y nunca se escribe
    check(chat.includes('llamadas.alCerrarLlamada?.(() => { aprobadosLlamada.clear(); epocaLlamada++; });'), 'cableado de la llamada: lo aprobado «for this call» no se olvida al terminar la llamada');
    check(chat.includes("const r = contestarTarjeta(respuesta, { pendientes, confiados, aprobados: aprobadosLlamada, epoca: epocaLlamada });"), 'cableado de la llamada: chat:confirmar no pasa por contestarTarjeta');
    check((chat.match(/aprobadosLlamada/g) ?? []).length >= 3 && !/store\.write\([^)]*aprobados/i.test(chat) && !/aprobadosLlamada\.(set|add)\(/.test(chat), 'cableado de la llamada: lo aprobado «for this call» se escribe en algún lado o se toca fuera de contestarTarjeta');
    check(/politica\.prendido\(actuar, g\)/.test(chat.slice(chat.indexOf('function laLlamada('), chat.indexOf("rad.handle('chat:enviar'"))) && !/actuar\[g\] &&/.test(chat), 'cableado de la llamada: laLlamada pregunta «¿prendido?» con actuar[g] (con niveles, \'off\' también es verdadero)');
    check(chat.includes('...(llamada ? { telefono: { actuar: llamada.actuar } } : {}),') && chat.includes('if (pedido.telefono) pedido.llamada = laLlamada(pedido);') && chat.includes('const t = llamadas.paraElTurno();'), 'cableado de la llamada: los grupos no se leen en el main');
    check(chat.indexOf('// ---------- La tarjeta de permiso') > chat.indexOf('function limpiar(') && !/actuar/.test(chat.slice(chat.indexOf('function limpiar('), chat.indexOf('// ---------- La tarjeta de permiso'))),'cableado de la llamada: limpiar deja pasar algo de `actuar` del pedido de la interfaz');
    check(chat.includes('if (permitir === true && confiar === true && espera.chat && !espera.sinConfiar) {'), 'cableado de la llamada: un «confiar» en una tarjeta sin casilla cuenta igual');
    check(chat.includes("notaLlamada(pedido.llamada.grupos, pedido.llamada.carpeta, pedido.tools)") && chat.includes('cwd: llamada?.carpeta || (esCarpeta(pedido.carpeta) ? pedido.carpeta : carpetaInicio),'), 'cableado de la llamada: la nota o el cwd no salen de lo que leyó el main');
  }
} finally {
  server.close();
  fs.rmSync(taller, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`test-blackcode-tools-loop: ${failures.length} falla(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-tools-loop: ok (${checks} comprobaciones: los dos loops, el registro del turno, la última ronda, el rescate, el presupuesto, la confirmación, las imágenes de una tool y los adjuntos del usuario)`);
