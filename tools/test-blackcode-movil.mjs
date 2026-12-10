// El puente al celular (apps/BlackCode/main/movil.cjs), con node pelado: electron
// entra de mentira (safeStorage que «cifra» con base64, un portapapeles, un
// nativeImage que no achica de verdad) y la interfaz también, contestando los
// pedidos que el puente le pasa. Se le pega por HTTP de verdad, en un puerto alto.
//
// Lo que se prueba: viene apagado y sin escuchar; al prenderlo nace la clave y
// escucha; /api/ping sin clave y todo lo demás con clave (sin ella, 401); que la
// interfaz nunca reciba la clave; los pedidos que van y vuelven por la interfaz
// con sus errores; que una interfaz que no contesta dé 503; el canal de eventos
// y que una clave nueva lo corte; las imágenes por referencia (data URL y
// archivo), y que un archivo fuera de la carpeta de la app no salga; un JSON
// roto; y apagarlo.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const movil = require(process.env.BLACKCODE_MOVIL || path.join(ROOT, 'apps', 'BlackCode', 'main', 'movil.cjs'));

const failures = [];
let hechas = 0;
const ok = (name, cond, extra = '') => { hechas++; if (!cond) failures.push(`${name}${extra ? `  → ${String(extra).slice(0, 600)}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, ms = 3000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(20)) if (await cond()) return true; return false; };

// ---------- Los dobles ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-movil-'));
const datos = path.join(tmp, 'data');
fs.mkdirSync(path.join(tmp, 'tools', 'images'), { recursive: true });
const docs = new Map();
const handlers = new Map();
const enviados = []; // lo que el principal le manda a la interfaz
let interfaz = null; // (canal, payload) => void: la interfaz de mentira
const rad = {
  store: {
    dir: datos,
    read: (n) => (docs.has(n) ? structuredClone(docs.get(n)) : null),
    write: async (n, v) => { docs.set(n, structuredClone(v)); },
  },
  handle: (canal, fn) => handlers.set(canal, fn),
  send: (canal, payload) => { enviados.push({ canal, payload }); interfaz?.(canal, payload); },
};
let portapapeles = '';
const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const achicados = [];
const electron = {
  app: { getVersion: () => '9.8.7' },
  clipboard: { writeText: (t) => { portapapeles = t; }, readText: () => portapapeles, clear: () => { portapapeles = ''; } },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`cifrado:${s}`),
    decryptString: (b) => b.toString().replace(/^cifrado:/, ''),
  },
  nativeImage: {
    createFromBuffer: (buf) => {
      const vacia = !buf.length || buf[0] !== 0x89;
      const img = (w, h) => ({
        isEmpty: () => vacia,
        getSize: () => ({ width: w, height: h }),
        // (como el de Electron: con un solo lado, el otro sigue la proporción)
        resize: (o) => { achicados.push(o); return o.width ? img(o.width, Math.round((h * o.width) / w)) : img(Math.round((w * o.height) / h), o.height); },
        toJPEG: () => Buffer.from(`jpeg:${w}x${h}`),
      });
      return img(3000, 1500);
    },
  },
};
const invocar = (canal, ...args) => handlers.get(canal)(...args);

const PUERTO = 38000 + Math.floor(Math.random() * 1500);
const m = movil.crear(rad, { electron, esperaMs: 400, copiaMs: 300 });

function pedir(metodo, ruta, { clave = null, cuerpo = null, crudo = null } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PUERTO, method: metodo, path: ruta, headers: { ...(clave ? { Authorization: `Bearer ${clave}` } : {}), 'Content-Type': 'application/json' } }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString();
        let json = null;
        try { json = JSON.parse(texto); } catch { /* no era JSON */ }
        resolve({ status: res.statusCode, tipo: res.headers['content-type'] ?? '', texto, json });
      });
    });
    req.on('error', (err) => resolve({ status: 0, texto: err.message, json: null }));
    if (crudo !== null) req.write(crudo);
    else if (cuerpo !== null) req.write(JSON.stringify(cuerpo));
    req.end();
  });
}

// ---------- Apagado de fábrica ----------
m.aplicar();
ok('de fábrica viene apagado', invocar('movil:estado').activo === false && invocar('movil:estado').escuchando === false);
ok('apagado no escucha', (await pedir('GET', '/api/ping')).status === 0);
ok('de fábrica no hay clave', invocar('movil:estado').conLlave === false && (await invocar('movil:copiar')) === false);

// ---------- Prenderlo ----------
let estado = await invocar('movil:poner', { activo: true, puerto: PUERTO });
ok('al prenderlo nace su clave', estado.conLlave === true && Boolean(docs.get('_movil_llave')?.blob));
ok('la clave se guarda cifrada', !JSON.stringify(docs.get('_movil_llave')).includes(portapapeles || '§') && docs.get('_movil_llave').blob !== '');
ok('escucha en el puerto elegido', await until(() => invocar('movil:estado').escuchando), JSON.stringify(invocar('movil:estado')));
ok('el ajuste guarda prendido y puerto', docs.get('movil')?.activo === true && docs.get('movil')?.puerto === PUERTO);
let falloPuerto = null;
try { await invocar('movil:poner', { puerto: 80 }); } catch (err) { falloPuerto = err.message; }
ok('un puerto reservado se rechaza', /1024/.test(falloPuerto ?? ''), falloPuerto);
ok('la interfaz se entera del estado', enviados.some((e) => e.canal === 'movil:estado' && e.payload.escuchando));
ok('el estado nunca lleva la clave', !enviados.some((e) => JSON.stringify(e.payload).includes(electron.safeStorage.decryptString(Buffer.from(docs.get('_movil_llave').blob, 'base64')))));

const ping = await pedir('GET', '/api/ping');
ok('/api/ping contesta sin clave', ping.status === 200 && ping.json?.app === 'BlackCode' && ping.json?.version === '9.8.7', ping.texto);
ok('sin clave lo demás da 401', (await pedir('GET', '/api/state')).status === 401);
ok('con una clave equivocada da 401', (await pedir('GET', '/api/state', { clave: 'x'.repeat(24) })).status === 401);
ok('una ruta que no existe da 404', (await pedir('GET', '/api/nada', { clave: 'x' })).status === 404);

ok('«Copy key» la pone en el portapapeles', (await invocar('movil:copiar')) === true && /^[A-Za-z2-9]{24}$/.test(portapapeles), portapapeles);
const clave = portapapeles;
// (y no se queda en el portapapeles: al rato se vacía, si sigue ahí)
await new Promise((r) => setTimeout(r, 450));
ok('«Copy key»: al rato el portapapeles ya no la tiene', portapapeles === '', portapapeles);
await invocar('movil:copiar');
portapapeles = 'otra cosa que copió Fran';
await new Promise((r) => setTimeout(r, 450));
ok('«Copy key»: lo que copiaste después no se borra', portapapeles === 'otra cosa que copió Fran', portapapeles);
ok('la clave no tiene caracteres que se confunden', !/[01lIO]/.test(clave), clave);

// ---------- Los pedidos pasan por la interfaz ----------
const pedidos = [];
interfaz = (canal, p) => {
  if (canal !== 'movil:pedido') return;
  pedidos.push(p);
  const responder = (r) => setTimeout(() => invocar('movil:respuesta', { id: p.id, ...r }), 5);
  if (p.que === 'estado') responder({ ok: true, datos: { agentes: [{ id: 'z', nombre: 'Zac' }], chats: [] } });
  else if (p.que === 'chat') responder(p.chat === 'c1' ? { ok: true, datos: { chat: { id: 'c1' }, mensajes: [], antes: p.antes } } : { ok: false, status: 404, error: 'That chat does not exist anymore.' });
  else if (p.que === 'crear') responder({ ok: true, datos: { id: 'nuevo' } });
  else if (p.que === 'enviar') responder({ ok: true, datos: { ok: true } });
  else if (p.que === 'confirmar') responder({ ok: true, datos: { ok: true } });
  else if (p.que === 'borrar') responder(p.chat === 'c1' ? { ok: true, datos: { ok: true } } : { ok: false, status: 404, error: 'That chat does not exist anymore.' });
  else if (p.que === 'canvases') responder({ ok: true, datos: [{ id: 'cv1', agente: p.agente }] });
  else if (p.que === 'canvas') responder(p.canvas === 'cv1' ? { ok: true, datos: { id: 'cv1', contenido: '# hola' } } : { ok: false, status: 404, error: 'That canvas does not exist anymore.' });
  else if (p.que === 'tareas') responder({ ok: true, datos: { tareas: [], resultados: [], sinLeer: 2 } });
  else if (p.que === 'resultado') responder({ ok: true, datos: { id: p.resultado } });
  else if (p.que === 'tareaActivar') responder({ ok: true, datos: { ok: true, tarea: p.tarea, activa: p.activa } });
  else if (p.que === 'tareaCorrer') responder({ ok: true, datos: { ok: true, tarea: p.tarea } });
  else if (p.que === 'notas') responder({ ok: true, datos: { notas: [{ id: 'n1', contenido: '# Compras' }], carpetas: [] } });
  else if (p.que === 'notaCrear') responder({ ok: true, datos: { id: 'n2' } });
  else if (['notaGuardar', 'notaFijar', 'notaMover', 'notaBorrar'].includes(p.que)) responder(p.nota === 'n1' ? { ok: true, datos: { ok: true } } : { ok: false, status: 404, error: 'That note does not exist anymore.' });
  else if (p.que === 'agentesCatalogo') responder({ ok: true, datos: { proveedores: [{ id: 'anthropic' }], grupos: [] } });
  else if (['agente', 'agenteMover', 'agenteBorrar'].includes(p.que)) responder(p.agente === 'z' ? { ok: true, datos: { id: 'z', hacia: p.hacia } } : { ok: false, status: 404, error: 'That agent does not exist anymore.' });
  else if (p.que === 'agenteGuardar') responder({ ok: true, datos: { id: p.agente ?? 'a2' } });
  else if (p.que === 'memoria') responder(p.agente === 'z' ? { ok: true, datos: { core: '', entradas: [] } } : { ok: false, status: 404, error: 'That agent does not exist anymore.' });
  else if (['memoriaCore', 'memoriaAgregar', 'memoriaEditar', 'memoriaBorrar'].includes(p.que)) responder({ ok: true, datos: { ok: true } });
  else if (p.que === 'skills') responder({ ok: true, datos: { skills: [{ nombre: 'informe' }] } });
  else if (p.que === 'skillRevisar') responder(p.skill === 'informe' ? { ok: true, datos: { nombre: 'informe' } } : { ok: false, status: 404, error: 'That proposal is gone.' });
  else if (['skillGuardar', 'skillActivar', 'skillBorrar', 'skillAprobar', 'skillDescartar', 'skillDeMd'].includes(p.que)) responder({ ok: true, datos: { ok: true } });
  else if (p.que === 'imagen') {
    if (p.msg === 'data') responder({ ok: true, datos: { dataUrl: `data:image/png;base64,${PNG_1x1}` } });
    else if (p.msg === 'archivo') responder({ ok: true, datos: { archivo: path.join(tmp, 'tools', 'images', 'a.png') } });
    else if (p.msg === 'afuera') responder({ ok: true, datos: { archivo: path.join(tmp, 'secreto.png') } });
    else responder({ ok: false, status: 404, error: 'no such image' });
  }
  // 'frenar' no contesta: es la interfaz colgada
  // (una llamada que la PC abre tarde: contesta después del plazo de 400 ms)
  else if (p.que === 'llamadaEmpezar') setTimeout(() => invocar('movil:respuesta', { id: p.id, ok: true, datos: { ok: true, url: 'wss://x', conversacion: 'bc-tarde', clave: 'k' } }), 600);
  else if (p.que === 'llamadaCortar') responder({ ok: true, datos: { ok: true } });
};
const st = await pedir('GET', '/api/state', { clave });
ok('/api/state con clave sale de la interfaz', st.status === 200 && st.json?.agentes?.[0]?.nombre === 'Zac', st.texto);
ok('a la interfaz no le llega la clave', !pedidos.some((p) => JSON.stringify(p).includes(clave)) && !enviados.some((e) => JSON.stringify(e.payload).includes(clave)));
const ch = await pedir('GET', '/api/chats/c1?antes=40', { clave });
ok('un chat, con su página', ch.status === 200 && ch.json?.chat?.id === 'c1' && pedidos.at(-1).antes === '40', ch.texto);
const no = await pedir('GET', '/api/chats/otro', { clave });
ok('el error de la interfaz llega con su código', no.status === 404 && no.json?.error === 'That chat does not exist anymore.', no.texto);
const nuevo = await pedir('POST', '/api/chats', { clave, cuerpo: { agente: 'z' } });
ok('crear un chat', nuevo.status === 200 && nuevo.json?.id === 'nuevo' && pedidos.at(-1).agente === 'z');
await pedir('POST', '/api/chats/c1/send', { clave, cuerpo: { texto: 'hola', imagenes: [`data:image/png;base64,${PNG_1x1}`, 'data:text/html;base64,PHNjcmlwdD4=', 'javascript:alert(1)', 42] } });
const env = pedidos.at(-1);
ok('mandar pasa el texto y solo las imágenes de verdad', env.que === 'enviar' && env.chat === 'c1' && env.texto === 'hola' && env.imagenes.length === 1 && env.imagenes[0].startsWith('data:image/png'), JSON.stringify(env).slice(0, 200));
ok('un JSON roto da 400', (await pedir('POST', '/api/chats', { clave, crudo: '{roto' })).status === 400);
// [1.36] el permiso desde el celu dice A QUÉ tarjeta contesta: sin eso, un
// «Allow» tardío aprobaba la tarjeta siguiente, que era otra tool
await pedir('POST', '/api/chats/c1/confirm', { clave, cuerpo: { callId: 'call-7', permitir: true, confiar: 'si' } });
const conf = pedidos.at(-1);
ok('confirmar pasa el callId, y solo un true es true', conf.que === 'confirmar' && conf.chat === 'c1' && conf.callId === 'call-7' && conf.permitir === true && conf.confiar === false, JSON.stringify(conf));
{
  const rend = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'renderer', 'movil.js'), 'utf8');
  ok('la interfaz rechaza un permiso sin callId (una app del celu vieja) o de otra tarjeta', rend.includes("'Update BlackCode Mobile to answer permissions from the phone.'") && rend.includes("'That permission was already answered. Look at the chat again.'"));
  // [1.58] una tarjeta cortada dice cuánto falta y no se aprueba «para siempre» (PERM-2)
  ok('la tarjeta del celu dice cuánto quedó afuera y, cortada, va sin «Don\'t ask again»', rend.includes('more characters not shown: check them on the PC') && rend.includes('sinConfiar: c.sinConfiar === true || cortado') && rend.includes('/… \\(\\d+ more characters\\)/.test(args)'));
  ok('…y un «confiar» del celu para esa tarjeta no cuenta', rend.includes('confiar === true && tarjeta(id)?.sinConfiar !== true'));
  const apk = path.join(ROOT, '..', 'BlackCodeMobile', 'app', 'src', 'main', 'assets', 'app', 'movil.js');
  if (fs.existsSync(apk)) ok('la app del celu manda el callId de la tarjeta que mostró', /const \{ callId \} = hilo\.confirmacion;/.test(fs.readFileSync(apk, 'utf8')) && /\{ callId, permitir: si(, confiar)? \}/.test(fs.readFileSync(apk, 'utf8')));
}
const colgada = await pedir('POST', '/api/chats/c1/stop', { clave });
ok('si la interfaz no contesta, 503 (y no se cuelga)', colgada.status === 503, colgada.texto);

// ---------- La llamada del celu que llega tarde (auditoría del 02/12/2026) ----------
{
  const tarde = await pedir('POST', '/api/call/start', { clave, cuerpo: { agente: 'z' } });
  ok('una llamada que la PC no abre a tiempo da 503', tarde.status === 503, String(tarde.status));
  await new Promise((r) => setTimeout(r, 400));
  const corte = pedidos.at(-1);
  ok('y cuando la PC la abre tarde, la corta sola (no bloquea 12 minutos)', corte?.que === 'llamadaCortar' && corte.conversacion === 'bc-tarde', JSON.stringify(corte));
  const fin = await pedir('POST', '/api/call/end', { clave, cuerpo: { conversacion: 'bc-de-este-celu' } });
  const rendM = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'renderer', 'movil.js'), 'utf8');
  ok('la interfaz corta la llamada del celu con su id', rendM.includes("llamadaCortar({ conversacion } = {}) { return window.rad.invoke('llamada:remota-fin', typeof conversacion === 'string' ? conversacion : ''); }"));
  const apkL = path.join(ROOT, '..', 'BlackCodeMobile', 'app', 'src', 'main', 'assets', 'app', 'llamada.js');
  if (fs.existsSync(apkL)) ok('la app del celu manda el id de su llamada al cortar', fs.readFileSync(apkL, 'utf8').includes("red.pedir('POST', '/api/call/end', { conversacion })"));
  ok('«end» del celu lleva el id de su llamada', fin.status === 200 && pedidos.at(-1).que === 'llamadaCortar' && pedidos.at(-1).conversacion === 'bc-de-este-celu', JSON.stringify(pedidos.at(-1)));
}

// ---------- Borrar un chat (1.13.3) ----------
ok('borrar un chat pide la clave', (await pedir('DELETE', '/api/chats/c1')).status === 401);
const borrado = await pedir('DELETE', '/api/chats/c1', { clave });
ok('borrar un chat lo pide a la interfaz', borrado.status === 200 && pedidos.at(-1).que === 'borrar' && pedidos.at(-1).chat === 'c1', borrado.texto);
ok('borrar uno que no existe da 404', (await pedir('DELETE', '/api/chats/otro', { clave })).status === 404);
// una dirección con un % roto: sin clave, 401 (antes 500 con el stack en el log); con clave, 400
{
  const errAntes = console.error;
  let stack = 0;
  console.error = (...x) => { stack++; errAntes(...x); };
  const sin = await pedir('DELETE', '/api/chats/%E0%A4%A');
  const con = await pedir('DELETE', '/api/chats/%E0%A4%A', { clave });
  console.error = errAntes;
  ok('un % roto sin clave da 401 y nada en el log', sin.status === 401 && stack === 0, `${sin.status} ${stack}`);
  ok('un % roto con clave da 400', con.status === 400, `${con.status} ${con.texto}`);
}

// ---------- Canvases y tareas ----------
const cvs = await pedir('GET', '/api/canvases?agente=z', { clave });
ok('los canvas de un agente', cvs.status === 200 && cvs.json?.[0]?.agente === 'z' && pedidos.at(-1).que === 'canvases', cvs.texto);
const cv = await pedir('GET', '/api/canvases/cv1?agente=z', { clave });
// (el bug de la 1.12.0 en desarrollo: el id del canvas viajaba como `id` y pisaba el número del pedido, que se quedaba sin respuesta)
ok('un canvas: su id no pisa el número del pedido', cv.status === 200 && cv.json?.contenido === '# hola' && pedidos.at(-1).canvas === 'cv1' && typeof pedidos.at(-1).id === 'number', cv.texto);
ok('un canvas que no existe da 404', (await pedir('GET', '/api/canvases/nada?agente=z', { clave })).status === 404);
const tt = await pedir('GET', '/api/tasks', { clave });
ok('las tareas y su bandeja', tt.status === 200 && tt.json?.sinLeer === 2);
const res = await pedir('GET', '/api/tasks/results/r9', { clave });
ok('un resultado, por su id', res.status === 200 && res.json?.id === 'r9' && typeof pedidos.at(-1).id === 'number', res.texto);
const act = await pedir('POST', '/api/tasks/t7/active', { clave, cuerpo: { activa: false } });
ok('pausar una tarea', act.status === 200 && act.json?.tarea === 't7' && act.json?.activa === false, act.texto);
const cor = await pedir('POST', '/api/tasks/t7/run', { clave });
ok('correr una tarea ahora', cor.status === 200 && cor.json?.tarea === 't7', cor.texto);

// ---------- Notas (1.14.0) ----------
ok('las notas piden la clave', (await pedir('GET', '/api/notes')).status === 401);
const nts = await pedir('GET', '/api/notes', { clave });
ok('las notas salen de la interfaz', nts.status === 200 && nts.json?.notas?.[0]?.id === 'n1' && pedidos.at(-1).que === 'notas', nts.texto);
const nn = await pedir('POST', '/api/notes', { clave, cuerpo: { contenido: 'hola', carpeta: 'f1' } });
ok('crear una nota, con su carpeta', nn.status === 200 && nn.json?.id === 'n2' && pedidos.at(-1).contenido === 'hola' && pedidos.at(-1).carpeta === 'f1', nn.texto);
await pedir('POST', '/api/notes', { clave, cuerpo: { contenido: 42, carpeta: '' } });
ok('crear: lo que no es texto viaja vacío y sin carpeta', pedidos.at(-1).contenido === '' && pedidos.at(-1).carpeta === null);
const ng = await pedir('POST', '/api/notes/n1', { clave, cuerpo: { contenido: 'otra' } });
// (la nota viaja como `nota`: un `id` pisaría el número del pedido, como pasó con los canvas)
ok('guardar una nota: su id no pisa el número del pedido', ng.status === 200 && pedidos.at(-1).que === 'notaGuardar' && pedidos.at(-1).nota === 'n1' && pedidos.at(-1).contenido === 'otra' && typeof pedidos.at(-1).id === 'number', ng.texto);
await pedir('POST', '/api/notes/n1', { clave, cuerpo: { contenido: 'otra', base: 'como estaba' } });
ok('guardar una nota: la base viaja', pedidos.at(-1).base === 'como estaba');
await pedir('POST', '/api/notes/n1', { clave, cuerpo: { contenido: 'otra', base: 7 } });
ok('guardar una nota: una base que no es texto viaja null', pedidos.at(-1).base === null);
ok('guardar una que no existe da 404', (await pedir('POST', '/api/notes/nada', { clave, cuerpo: { contenido: 'x' } })).status === 404);
const nf = await pedir('POST', '/api/notes/n1/pin', { clave, cuerpo: { fijada: true } });
ok('fijar una nota', nf.status === 200 && pedidos.at(-1).que === 'notaFijar' && pedidos.at(-1).fijada === true, nf.texto);
const nm = await pedir('POST', '/api/notes/n1/folder', { clave, cuerpo: { carpeta: null } });
ok('sacar una nota de su carpeta', nm.status === 200 && pedidos.at(-1).que === 'notaMover' && pedidos.at(-1).carpeta === null, nm.texto);
ok('borrar una nota pide la clave', (await pedir('DELETE', '/api/notes/n1')).status === 401);
const nb = await pedir('DELETE', '/api/notes/n1', { clave });
ok('borrar una nota', nb.status === 200 && pedidos.at(-1).que === 'notaBorrar' && pedidos.at(-1).nota === 'n1', nb.texto);
ok('borrar una que no existe da 404', (await pedir('DELETE', '/api/notes/nada', { clave })).status === 404);

// ---------- Agentes, memoria y skills (1.19.0) ----------
ok('los agentes piden la clave', (await pedir('GET', '/api/agents/catalog')).status === 401 && (await pedir('POST', '/api/agents', { cuerpo: { nombre: 'x' } })).status === 401);
const cat = await pedir('GET', '/api/agents/catalog', { clave });
// (catalog va antes que /api/agents/:id: si no, «catalog» sería un agente)
ok('el catálogo del formulario', cat.status === 200 && pedidos.at(-1).que === 'agentesCatalogo' && cat.json?.proveedores?.[0]?.id === 'anthropic', cat.texto);
const ag = await pedir('GET', '/api/agents/z', { clave });
ok('un agente: viaja como agente, no como id', ag.status === 200 && pedidos.at(-1).agente === 'z' && typeof pedidos.at(-1).id === 'number', ag.texto);
ok('un agente que no existe da 404', (await pedir('GET', '/api/agents/nada', { clave })).status === 404);
await pedir('POST', '/api/agents', { clave, cuerpo: { nombre: 'Mat', proveedor: 'venice', modelo: 'm', instrucciones: 'hola', tools: ['fs_read', 42, null], id: 'pisado' } });
const altaA = pedidos.at(-1);
ok('crear un agente: los campos, solo tools de texto y sin agente', altaA.que === 'agenteGuardar' && altaA.nombre === 'Mat' && altaA.proveedor === 'venice' && altaA.instrucciones === 'hola' && JSON.stringify(altaA.tools) === '["fs_read"]' && altaA.agente === undefined && typeof altaA.id === 'number', JSON.stringify(altaA));
await pedir('POST', '/api/agents/z', { clave, cuerpo: { nombre: 7, tools: 'todo' } });
ok('guardar un agente: lo que no es texto viaja vacío, y tools que no son lista no viajan (quedan las que tenía)', pedidos.at(-1).agente === 'z' && pedidos.at(-1).nombre === '' && pedidos.at(-1).tools === undefined, JSON.stringify(pedidos.at(-1)));
await pedir('POST', '/api/agents/z', { clave, cuerpo: { nombre: 'Zac', tools: [] } });
ok('guardar un agente con tools: [] sí viaja vacío (es «sin tools»)', Array.isArray(pedidos.at(-1).tools) && pedidos.at(-1).tools.length === 0, JSON.stringify(pedidos.at(-1)));
await pedir('POST', '/api/agents/z/move', { clave, cuerpo: { hacia: -5 } });
ok('mover un agente: solo un lugar', pedidos.at(-1).que === 'agenteMover' && pedidos.at(-1).hacia === -1);
ok('borrar un agente pide la clave', (await pedir('DELETE', '/api/agents/z')).status === 401);
ok('borrar un agente', (await pedir('DELETE', '/api/agents/z', { clave })).status === 200 && pedidos.at(-1).que === 'agenteBorrar');
const mem = await pedir('GET', '/api/memory/z', { clave });
ok('la memoria de un agente', mem.status === 200 && pedidos.at(-1).que === 'memoria' && pedidos.at(-1).agente === 'z', mem.texto);
ok('la memoria de un agente que no existe da 404', (await pedir('GET', '/api/memory/nada', { clave })).status === 404);
await pedir('POST', '/api/memory/z/core', { clave, cuerpo: { texto: 'soy Fran', base: 'soy' } });
ok('«About you» con su base', pedidos.at(-1).que === 'memoriaCore' && pedidos.at(-1).texto === 'soy Fran' && pedidos.at(-1).base === 'soy');
await pedir('POST', '/api/memory/z', { clave, cuerpo: { hecho: 'toma mate', detalle: '' } });
ok('agregar un recuerdo', pedidos.at(-1).que === 'memoriaAgregar' && pedidos.at(-1).hecho === 'toma mate');
await pedir('POST', '/api/memory/z/m3', { clave, cuerpo: { hecho: 'toma matitos' } });
ok('cambiar un recuerdo: viaja como recuerdo, no como id', pedidos.at(-1).que === 'memoriaEditar' && pedidos.at(-1).recuerdo === 'm3' && pedidos.at(-1).agente === 'z' && typeof pedidos.at(-1).id === 'number');
await pedir('DELETE', '/api/memory/z/m3', { clave });
ok('borrar un recuerdo', pedidos.at(-1).que === 'memoriaBorrar' && pedidos.at(-1).recuerdo === 'm3');
const sk = await pedir('GET', '/api/skills', { clave });
ok('las skills', sk.status === 200 && sk.json?.skills?.[0]?.nombre === 'informe', sk.texto);
ok('revisar una propuesta', (await pedir('GET', '/api/skills/informe/review', { clave })).status === 200 && pedidos.at(-1).skill === 'informe');
ok('una propuesta que no existe da 404', (await pedir('GET', '/api/skills/nada/review', { clave })).status === 404);
await pedir('POST', '/api/skills', { clave, cuerpo: { nombre: 'informe', descripcion: 'd', cuerpo: 'c', original: '' } });
ok('guardar una skill nueva: sin original', pedidos.at(-1).que === 'skillGuardar' && pedidos.at(-1).original === null);
await pedir('POST', '/api/skills/from-md', { clave, cuerpo: { texto: '---\nname: x\n---\nhola', archivo: 'SKILL.md' } });
ok('importar un .md (no es una skill llamada from-md)', pedidos.at(-1).que === 'skillDeMd' && pedidos.at(-1).archivo === 'SKILL.md');
await pedir('POST', '/api/skills/informe/active', { clave, cuerpo: { activa: 'si' } });
ok('apagar una skill: solo true la prende', pedidos.at(-1).que === 'skillActivar' && pedidos.at(-1).activa === false);
for (const [ruta, que] of [['approve', 'skillAprobar'], ['discard', 'skillDescartar']]) {
  await pedir('POST', `/api/skills/informe/${ruta}`, { clave });
  ok(`${ruta} de una propuesta`, pedidos.at(-1).que === que && pedidos.at(-1).skill === 'informe');
}
ok('aprobar sin huella (un celu viejo) no la inventa', pedidos.findLast((x) => x.que === 'skillAprobar').huella === null);
await pedir('POST', '/api/skills/informe/approve', { clave, cuerpo: { huella: 'abc123' } });
ok('aprobar desde el celu lleva la huella de lo leído (SEC-3)', pedidos.at(-1).que === 'skillAprobar' && pedidos.at(-1).huella === 'abc123');
await pedir('DELETE', '/api/skills/informe', { clave });
ok('borrar una skill', pedidos.at(-1).que === 'skillBorrar');

// ---------- Imágenes ----------
const img =await pedir('GET', '/api/image/c1/data/0?max=480', { clave });
ok('una imagen del chat sale achicada en JPEG', img.status === 200 && img.tipo === 'image/jpeg' && img.texto === 'jpeg:480x240' && achicados.at(-1)?.width === 480, `${img.status} ${img.tipo} ${img.texto}`);
fs.writeFileSync(path.join(tmp, 'tools', 'images', 'a.png'), Buffer.from(PNG_1x1, 'base64'));
const arch = await pedir('GET', '/api/image/c1/archivo/0', { clave });
ok('una generada sale de su archivo', arch.status === 200 && arch.texto.startsWith('jpeg:'), arch.texto);
fs.writeFileSync(path.join(tmp, 'secreto.png'), Buffer.from(PNG_1x1, 'base64'));
ok('un archivo fuera de la carpeta de la app no sale', (await pedir('GET', '/api/image/c1/afuera/0', { clave })).status === 403);
ok('una imagen que no existe da 404', (await pedir('GET', '/api/image/c1/ninguna/0', { clave })).status === 404);
// ?original=1 (el visor del celu la guarda en la galería): los bytes tal cual, con su tipo
{
  const antes = achicados.length;
  const orig = await pedir('GET', '/api/image/c1/data/0?max=8192&original=1', { clave });
  ok('el original sale tal cual, sin achicar ni pasar a JPEG', orig.status === 200 && orig.tipo === 'image/png' && orig.texto.includes('IHDR') && achicados.length === antes, `${orig.status} ${orig.tipo} ${orig.texto.slice(0, 20)}`);
  const origArch = await pedir('GET', '/api/image/c1/archivo/0?original=1', { clave });
  ok('el original de una generada sale de su archivo', origArch.status === 200 && origArch.tipo === 'image/png', `${origArch.status} ${origArch.tipo}`);
  ok('el original no salta la carpeta de la app', (await pedir('GET', '/api/image/c1/afuera/0?original=1', { clave })).status === 403);
  const t = movil.tipoImagen;
  const b = (s) => Buffer.from(s, 'latin1');
  ok('reconoce PNG, JPEG, GIF y WebP por sus bytes',
    t(Buffer.from(PNG_1x1, 'base64')) === 'image/png' && t(b('\xff\xd8\xff\xe0aaaaaaaa')) === 'image/jpeg'
    && t(b('GIF89aaaaaaaa')) === 'image/gif' && t(b('RIFF\0\0\0\0WEBPVP8 ')) === 'image/webp');
  ok('lo demás no es una imagen', t(b('<svg xmlns="x"/>')) === null && t(b('RIFF\0\0\0\0WAVEfmt ')) === null && t(b('\x89PN')) === null && t(null) === null);
}

// ---------- El canal de eventos ----------
const recibido = [];
let cerrado = false;
await new Promise((resolve) => {
  http.get({ host: '127.0.0.1', port: PUERTO, path: '/api/events', headers: { Authorization: `Bearer ${clave}` } }, (res) => {
    res.setEncoding('utf8');
    res.on('data', (c) => recibido.push(c));
    res.on('end', () => { cerrado = true; });
    res.on('close', () => { cerrado = true; });
    resolve();
  });
});
ok('el canal saluda', await until(() => recibido.join('').includes('event: hola')));
ok('la interfaz sabe que hay un celu', await until(() => enviados.some((e) => e.canal === 'movil:clientes' && e.payload === 1)) && invocar('movil:clientes') === 1);
invocar('movil:evento', { tipo: 'texto', chat: 'c1', id: 'm', desde: 0, texto: 'hola' });
ok('lo que pasa en los chats llega al celu', await until(() => recibido.join('').includes('event: texto\ndata: {"tipo":"texto","chat":"c1","id":"m","desde":0,"texto":"hola"}')));
// Un celu congelado (no lee) no puede hacer crecer la memoria sin fin: pasado
// el tope de lo que queda sin salir, se le corta el canal (auditoría funcional, red 18).
{
  let quieto = null;
  let cortado = false;
  await new Promise((resolve) => {
    const pedido = http.get({ host: '127.0.0.1', port: PUERTO, path: '/api/events', headers: { Authorization: `Bearer ${clave}` } }, (res) => {
      quieto = res;
      res.once('data', () => { res.pause(); pedido.socket?.pause(); resolve(); });
      res.on('close', () => { cortado = true; });
      res.on('error', () => { cortado = true; });
    });
    pedido.on('error', () => { cortado = true; });
    pedido.on('close', () => { cortado = true; });
  });
  ok('hay dos celus', await until(() => invocar('movil:clientes') === 2));
  const grande = 'x'.repeat(512 * 1024);
  for (let i = 0; i < 40; i++) { invocar('movil:evento', { tipo: 'texto', chat: 'c1', id: 'g' + i, desde: 0, texto: grande }); await new Promise((r) => setImmediate(r)); }
  ok('un celu que no lee queda afuera pasado el tope', await until(() => invocar('movil:clientes') === 1, 5000), 'clientes: ' + invocar('movil:clientes'));
  // al volver a leer, lo que había quedado en camino llega y el canal se cierra
  quieto?.on('data', () => {});
  quieto?.resume();
  quieto?.socket?.resume();
  ok('…y se le corta el canal', await until(() => cortado, 5000));
  quieto?.destroy();
}
estado = await invocar('movil:generar');
ok('una clave nueva corta a los celus conectados', await until(() => cerrado) && invocar('movil:clientes') === 0);
ok('la clave vieja ya no sirve', (await pedir('GET', '/api/state', { clave })).status === 401);
invocar('movil:copiar');
ok('la nueva sí', portapapeles !== clave && (await pedir('GET', '/api/state', { clave: portapapeles })).status === 200);

// ---------- Apagarlo ----------
estado = await invocar('movil:poner', { activo: false });
ok('al apagarlo deja de escuchar', estado.escuchando === false && (await pedir('GET', '/api/ping')).status === 0);
ok('apagarlo no borra la clave', estado.conLlave === true);

// ---------- Solo por la malla ----------
// (auditoría del 05/12/2026: por la IP del Wi-Fi la clave viajaría en claro)
{
  const si = ['127.0.0.1', '::ffff:127.0.0.1', '::1', '100.64.0.1', '::ffff:100.101.2.3', '100.127.255.255', 'fd7a:115c:a1e0:ab12::1'];
  const no = ['192.168.0.10', '::ffff:192.168.1.5', '10.0.0.2', '172.16.3.4', '100.63.9.9', '100.128.0.1', 'fe80::1', '2800:810::1', '', undefined];
  ok('le contesta a Tailscale y a la misma PC', si.every((ip) => movil.deLaMalla(ip)), si.filter((ip) => !movil.deLaMalla(ip)).join(', '));
  ok('no le contesta a la red local ni a otras', no.every((ip) => !movil.deLaMalla(ip)), no.filter((ip) => movil.deLaMalla(ip)).join(', '));
  const src = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'main', 'movil.cjs'), 'utf8');
  ok('lo mira antes que la ruta y la clave', /async function atender\(req, res\) \{[^}]*?deLaMalla\(req\.socket\?\.remoteAddress\)/.test(src));
}

// ---------- El cableado ----------
const main = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'main.cjs'), 'utf8');
ok('main.cjs crea el puente y lo aplica al arrancar', main.includes("require('./main/movil.cjs').crear(rad)") && main.includes('movil.aplicar();'));
const app = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'renderer', 'blackcode.js'), 'utf8');
ok('la interfaz monta su mitad', app.includes("import { montarMovil } from './movil.js';") && /\nmontarMovil\(\);/.test(app));
const aj = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'renderer', 'ajustes.js'), 'utf8');
ok('la tarjeta Phone está en Integrations', /integrations: \[tarjetaMcp\(\), tarjetaMovil\(\)[,\]]/.test(aj));

fs.rmSync(tmp, { recursive: true, force: true });
if (failures.length) {
  console.log(`test-blackcode-movil: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.log('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-movil: ok (${hechas} comprobaciones: apagado de fábrica, la clave al prender y cifrada, ping abierto y lo demás con clave, la clave nunca en la interfaz, los pedidos por la interfaz y sus errores, una interfaz colgada, borrar un chat, canvases, tareas, notas, agentes, memoria y skills (y que un dato llamado id no pise el pedido), las imágenes y la carpeta de la app, el canal de eventos y la clave nueva, apagarlo, solo por la malla, y el cableado)`);
process.exit(0);
