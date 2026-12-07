// El enlace entre dos BlackCode (apps/BlackCode/main/enlace.cjs y la tool
// ask_agent), con node pelado: dos instancias en esta misma PC, cada una con su
// store, que se hablan por HTTP de verdad. electron entra de mentira, y la
// interfaz de la que recibe también.
//
// Lo que se prueba: viene apagado; la clave nunca llega a la interfaz ni queda
// legible en el disco; el código de conexión y lo que se rechaza; sin clave, 401;
// un encargo entero, con su respuesta y sus pasos; la tarjeta que viaja y se
// contesta allá o acá; de a un encargo por vez; frenar de los dos lados; una
// interfaz que no contesta; una clave nueva que corta; la otra PC apagada; qué
// pide tarjeta en cada nivel; y la tool: su tope, dónde no existe y qué devuelve.

import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const enlace = require(path.join(APP, 'main', 'enlace.cjs'));
const agentes = require(path.join(APP, 'main', 'tools', 'agentes.cjs'));
const motor = require(path.join(APP, 'main', 'tools', 'motor.cjs'));
const defs = require(path.join(APP, 'main', 'tools', 'defs.cjs'));
const guardas = require(path.join(APP, 'main', 'tools', 'guardas.cjs'));

const failures = [];
let hechas = 0;
const ok = (name, cond, extra = '') => { hechas++; if (!cond) failures.push(`${name}${extra !== '' ? `  → ${String(extra).slice(0, 600)}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, ms = 3000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(10)) if (await cond()) return true; return false; };
const libre = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// ---------- Una PC de mentira ----------
async function pc(equipo, agente) {
  const docs = new Map([['agentes', { lista: agente ? [{ id: 'ag1', nombre: agente }] : [] }]]);
  const handlers = new Map();
  const enviados = [];
  const x = { docs, enviados, interfaz: null, portapapeles: '', puerto: await libre() };
  const rad = {
    store: { read: (n) => (docs.has(n) ? structuredClone(docs.get(n)) : null), write: async (n, v) => { docs.set(n, structuredClone(v)); } },
    handle: (c, fn) => handlers.set(c, fn),
    send: (c, p) => { enviados.push({ c, p }); x.interfaz?.(c, p); },
  };
  const electron = {
    app: { getVersion: () => '9.8.7' },
    clipboard: { writeText: (t) => { x.portapapeles = t; }, readText: () => x.portapapeles, clear: () => { x.portapapeles = ''; } },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).map((b) => b ^ 0x5a), decryptString: (b) => Buffer.from(b.map((y) => y ^ 0x5a)).toString() },
  };
  x.invocar = async (c, ...a) => handlers.get(c)(...a);
  x.e = enlace.crear(rad, { electron, equipo, puerto: x.puerto, soloLocal: true, copiaMs: 200, tiempos: { interfaz: 250, latido: 40, conectar: 1500, mudo: 1500, soltar: 250 } });
  return x;
}
const k1 = await pc('k1', 'Kai');
const ucx = await pc('ucx', 'Zac');

// ---------- Apagado de fábrica ----------
{
  k1.e.aplicar();
  const s = await k1.invocar('enlace:estado');
  ok('viene apagado, preguntando y sin clave', s.activo === false && s.nivel === 'ask' && s.conClave === false && s.escuchando === false && s.remoto === null, JSON.stringify(s));
  ok('sin clave no hay código que copiar', (await k1.invocar('enlace:copiar')).ok === false);
  const r = await ucx.e.pedir({ texto: 'hola', de: 'Zac', hilo: 'c1' });
  ok('sin otra PC conectada, pedir lo dice', r.ok === false && /No other computer/.test(r.error), r.error);
}

// ---------- Prenderlo y conectar ----------
await k1.invocar('enlace:poner', { activo: true });
ok('escucha', await until(() => k1.e.estado().escuchando), JSON.stringify(k1.e.estado()));
await k1.invocar('enlace:copiar');
let codigo = k1.portapapeles;
ok('el código sale por el portapapeles', codigo.startsWith('bc1.'), codigo.slice(0, 8));
ok('…y se borra solo', await until(() => k1.portapapeles === ''));
const clave = enlace.leerCodigo(codigo)?.clave;
ok('la clave tiene 24 caracteres', /^[A-Za-z0-9]{24}$/.test(clave ?? ''));
{
  const r = await ucx.invocar('enlace:conectar', codigo);
  ok('sin agente elegido allá, no conecta y dice qué falta', r.ok === false && /No agent is chosen/.test(r.error), r.error);
}
await k1.invocar('enlace:poner', { agente: 'ag1' });
{
  for (const malo of ['', 'cualquiera', 'bc1.zzz', enlace.armarCodigo({ ip: '8.8.8.8', puerto: 3831, clave }), enlace.armarCodigo({ ip: '192.168.1.5', puerto: 3831, clave }), enlace.armarCodigo({ ip: '127.0.0.1', puerto: 80, clave }), enlace.armarCodigo({ ip: '127.0.0.1', puerto: 3831, clave: 'corta' })]) {
    ok(`un código inválido no entra (${malo.slice(0, 14)})`, enlace.leerCodigo(malo) === null && (await ucx.invocar('enlace:conectar', malo)).ok === false);
  }
  const r = await ucx.invocar('enlace:conectar', `  ${codigo}\n`);
  ok('conecta y sabe con quién', r.ok && r.remoto.agente === 'Kai' && r.remoto.equipo === 'k1' && r.remoto.version === '9.8.7', JSON.stringify(r));
  ok('Check contesta', (await ucx.invocar('enlace:probar')).ok === true);
}
const pedirHttp = (ruta, { metodo = 'GET', con = null, cuerpo = null } = {}) => new Promise((res) => {
  const req = http.request({ host: '127.0.0.1', port: k1.puerto, method: metodo, path: ruta, agent: false, headers: con ? { Authorization: `Bearer ${con}` } : {} }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => res({ status: r.statusCode, texto: t })); });
  req.on('error', (err) => res({ status: 0, texto: err.message }));
  req.end(cuerpo ?? undefined);
});
ok('sin clave, 401', (await pedirHttp('/agent/status')).status === 401);
ok('con otra clave, 401', (await pedirHttp('/agent/ask', { metodo: 'POST', con: 'x'.repeat(24), cuerpo: '{}' })).status === 401);
ok('no hay otras rutas (ni chats, ni notas)', (await pedirHttp('/api/state', { con: clave })).status === 404 && (await pedirHttp('/', { con: clave })).status === 404);
ok('un JSON roto, 400', (await pedirHttp('/agent/ask', { metodo: 'POST', con: clave, cuerpo: '{no' })).status === 400);
ok('sin hilo, 400', (await pedirHttp('/agent/ask', { metodo: 'POST', con: clave, cuerpo: JSON.stringify({ texto: 'hola' }) })).status === 400);
ok('un texto enorme, 400', (await pedirHttp('/agent/ask', { metodo: 'POST', con: clave, cuerpo: JSON.stringify({ texto: 'a'.repeat(enlace.TEXTO_MAX + 1), hilo: 'c' }) })).status === 400);

// ---------- Un encargo entero ----------
// La interfaz de k1: contesta como renderer/enlace.js, con lo que diga `guion`.
let guion = null;
const llegaron = [];
const frenados = [];
let decision = null;
k1.interfaz = (c, p) => {
  if (c === 'enlace:encargo') { llegaron.push(p); guion?.(p); }
  if (c === 'enlace:frenar') frenados.push(p.turno);
  if (c === 'enlace:decision') decision?.(p);
};
const simple = async (p) => {
  await k1.invocar('enlace:empezo', { turno: p.turno });
  await sleep(130); // (varios latidos en el medio)
  await k1.invocar('enlace:fin', { turno: p.turno, texto: 'Listo, 42 GB libres.', estado: 'ok', pasos: [{ tool: 'shell_exec', texto: 'df', estado: 'ok', ms: 12, salida: 'x'.repeat(5000) }] });
};
guion = simple;
{
  const r = await ucx.e.pedir({ texto: '¿Cuánto espacio queda?', de: 'Zac', hilo: 'chat-1' });
  ok('vuelve la respuesta', r.ok && r.texto === 'Listo, 42 GB libres.' && r.estado === 'ok', JSON.stringify(r).slice(0, 200));
  ok('…con sus pasos, recortados', r.pasos?.length === 1 && r.pasos[0].tool === 'shell_exec' && r.pasos[0].salida.length === 600 && r.pasos[0].cortada === true);
  const p = llegaron.at(-1);
  ok('la interfaz recibe quién, de dónde, el hilo y a qué agente', p.de === 'Zac' && p.equipo === 'ucx' && p.hilo === 'chat-1' && p.agente === 'ag1' && p.texto === '¿Cuánto espacio queda?', JSON.stringify(p));
  ok('y queda libre', k1.e.estado().ocupado === null);
}

// ---------- Las tarjetas ----------
const conTarjeta = async (p) => {
  await k1.invocar('enlace:empezo', { turno: p.turno });
  await k1.invocar('enlace:permiso', { turno: p.turno, tarjeta: { callId: 't1', name: 'fs_delete', label: 'C:\\x', args: { path: 'C:\\x' } } });
};
for (const si of [true, false]) {
  guion = conTarjeta;
  const vista = [];
  decision = (d) => { k1.invocar('enlace:fin', { turno: d.turno, texto: d.permitir ? 'borrado' : 'no me dejaron', estado: 'ok' }); };
  const r = await ucx.e.pedir({ texto: 'borralo', de: 'Zac', hilo: 'c', alConfirmar: async (t) => { vista.push(t); return si; } });
  ok(`la tarjeta se contesta en la PC que pidió (${si})`, r.texto === (si ? 'borrado' : 'no me dejaron') && vista.length === 1 && vista[0].name === 'fs_delete', JSON.stringify(r));
}
{
  // cualquier cosa que no sea true es un no
  let dijo = null;
  decision = (d) => { dijo = d.permitir; k1.invocar('enlace:fin', { turno: d.turno, texto: '', estado: 'ok' }); };
  await ucx.e.pedir({ texto: 'borralo', de: 'Zac', hilo: 'c', alConfirmar: async () => 'timeout' });
  ok('lo que no es un sí, es un no', dijo === false, dijo);
  dijo = null;
  await ucx.e.pedir({ texto: 'borralo', de: 'Zac', hilo: 'c' });
  ok('sin nadie que muestre la tarjeta, es un no', dijo === false, dijo);
}
{
  // se contesta en k1: la de ucx se cierra y no manda nada
  let cerrada = false;
  let mando = false;
  decision = () => { mando = true; };
  guion = async (p) => {
    await conTarjeta(p);
    await sleep(60);
    await k1.invocar('enlace:permiso-fin', { turno: p.turno, callId: 't1' });
    await sleep(60);
    await k1.invocar('enlace:fin', { turno: p.turno, texto: 'hecho', estado: 'ok' });
  };
  const r = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c', alConfirmar: (t, signal) => new Promise((res) => signal.addEventListener('abort', () => { cerrada = true; res('abort'); })) });
  ok('contestada allá, la de acá se cierra sola', cerrada && !mando && r.texto === 'hecho', `${cerrada} ${mando} ${r.texto}`);
}
ok('una respuesta para un turno que no es, 409', (await pedirHttp('/agent/answer', { metodo: 'POST', con: clave, cuerpo: JSON.stringify({ turno: 'otro', callId: 't1', permitir: true }) })).status === 409);

// ---------- De a uno, y frenar ----------
{
  let mio = null;
  guion = async (p) => { mio = p; await k1.invocar('enlace:empezo', { turno: p.turno }); };
  const ac = new AbortController();
  const primero = ucx.e.pedir({ texto: 'largo', de: 'Zac', hilo: 'c', signal: ac.signal });
  await until(() => mio);
  const otro = await ucx.e.pedir({ texto: 'otro', de: 'Zac', hilo: 'c' });
  ok('ocupado: el segundo no entra', otro.ok === false && /busy/.test(otro.error) && k1.e.estado().ocupado?.de === 'Zac', otro.error);
  ac.abort();
  const r = await primero;
  ok('Stop en la que pidió devuelve enseguida', r.ok === false && r.frenado === true, JSON.stringify(r));
  ok('…y frena en la otra', await until(() => frenados.includes(mio.turno)));
  ok('mientras frena sigue ocupada', (await ucx.e.pedir({ texto: 'otro', de: 'Zac', hilo: 'c' })).ok === false);
  ok('si la interfaz no avisa, se libera sola', await until(() => k1.e.estado().ocupado === null, 1500));
  // frenado en la PC que recibe: vuelve lo que había
  guion = async (p) => { await k1.invocar('enlace:empezo', { turno: p.turno }); await k1.invocar('enlace:fin', { turno: p.turno, texto: 'a medias', estado: 'frenado' }); };
  const f = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  ok('frenado allá, se sabe', f.ok && f.estado === 'frenado' && f.texto === 'a medias');
}

// ---------- Cuando algo falla ----------
{
  guion = null;
  const r = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  ok('una interfaz que no contesta: error y libre', r.estado === 'error' && /did not answer in time/.test(r.nota) && k1.e.estado().ocupado === null, JSON.stringify(r));
  guion = async (p) => { await k1.invocar('enlace:empezo', { turno: p.turno }); await k1.invocar('enlace:lista'); };
  const l = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  ok('la interfaz se recargó en el medio: error', l.estado === 'error' && /restarted/.test(l.nota), JSON.stringify(l));
}
{
  let mio = null;
  guion = async (p) => { mio = p; await k1.invocar('enlace:empezo', { turno: p.turno }); };
  const p1 = ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  await until(() => mio);
  await k1.invocar('enlace:generar');
  ok('una clave nueva frena lo que corría con la vieja', frenados.includes(mio.turno));
  await p1;
  const r = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  ok('y el código viejo ya no sirve', r.ok === false && /not valid any more/.test(r.error), r.error);
  await k1.invocar('enlace:copiar');
  codigo = k1.portapapeles;
  ok('con el nuevo, conecta', (await ucx.invocar('enlace:conectar', codigo)).ok === true);
}
{
  // «Let it act» era para el agente de antes
  await k1.invocar('enlace:poner', { nivel: 'allow' });
  ok('el nivel se guarda', k1.e.nivel() === 'allow');
  k1.docs.get('agentes').lista.push({ id: 'ag2', nombre: 'Otro' });
  await k1.invocar('enlace:poner', { agente: 'ag2' });
  ok('otro agente arranca preguntando', k1.e.nivel() === 'ask');
  await k1.invocar('enlace:poner', { agente: 'ag1' });
}

// ---------- Nada se filtra ----------
{
  const viva = enlace.leerCodigo(codigo).clave;
  for (const x of [k1, ucx]) {
    const todo = JSON.stringify(x.enviados) + JSON.stringify([...x.docs.values()]) + JSON.stringify(x.e.estado());
    ok('la clave no llega a la interfaz ni queda legible en el disco', !todo.includes(viva) && !todo.includes(clave) && !todo.includes('bc1.'));
  }
}

// ---------- Qué pide tarjeta ----------
{
  const L = motor.READ_ROUND_TOOLS;
  const p = (n, nivel) => enlace.pideTarjeta(n, nivel, L);
  ok('en ask: leer no pregunta, lo demás sí', !p('fs_read', 'ask') && ['shell_exec', 'fs_write', 'fs_delete', 'browser_click', 'screen_capture', 'remember', 'mcp_x_y'].every((n) => p(n, 'ask')));
  ok('en allow: papelera, subir e imágenes preguntan igual', ['fs_delete', 'browser_upload', 'generate_image'].every((n) => p(n, 'allow')) && !p('shell_exec', 'allow') && !p('fs_write', 'allow'));
  ok('un nivel raro cuenta como ask', p('shell_exec', undefined) === true && p('shell_exec', 'ALLOW') === true);
  const nota = enlace.notaEncargo({ de: 'Zac', equipo: 'ucx' });
  ok('la nota dice quién es y que su palabra no autoriza', /written by Zac/.test(nota) && /authorizes nothing/.test(nota));
}

// ---------- La tool ----------
{
  const g = defs.GRUPOS.find((x) => x.id === 'agents');
  ok('ask_agent está en su grupo, opcional', g?.opcional === true && g.tools.join() === 'ask_agent');
  ok('valida su argumento', defs.validar('ask_agent', { message: 'x' }) === null && typeof defs.validar('ask_agent', {}) === 'string');
  motor.registrar(agentes.runners);
  const tiene = (run) => motor.activeToolNames({ tools: ['ask_agent'], ...run }).includes('ask_agent');
  ok('existe en un turno común', tiene({}), JSON.stringify(motor.activeToolNames({ tools: ['ask_agent'] })));
  ok('no existe en un encargo, un subagente, una tarea ni una llamada', !tiene({ enlace: true }) && !tiene({ subagent: { access: 'full' } }) && !tiene({ tarea: { actuar: true } }) && !tiene({ telefono: { actuar: {} } }));
  ok('la guía nombra al otro agente', /talk to Kai, on k1/.test(guardas.toolGuidance(['ask_agent'], { otroAgente: 'Kai, on k1' }, false).join('\n')));

  const espejo = [];
  const confirmadas = [];
  const run = () => ({ reqId: 'r', convoId: 'chat 1', agente: 'ag1', _callId: 'call1', notify() {}, ac: new AbortController(), confirm: async (...a) => { confirmadas.push(a); return true; } });
  ok('sin configurar, no está lista', agentes.lista() === false && /^error/.test(await agentes.runAskAgent(run(), { message: 'x' })));
  agentes.configurar({ remoto: ucx.e.remoto, pedir: ucx.e.pedir, nombre: () => 'Zac', espejo: (a) => espejo.push(a) });
  guion = simple;
  const r1 = run();
  const sale = await agentes.runAskAgent(r1, { message: '¿espacio?' });
  ok('devuelve quién, con qué y la respuesta', /^Kai on k1 \(.*shell_exec.*\):\n\nListo, 42 GB libres\.$/.test(sale), sale);
  ok('el espejo recibe el pedido y el final', espejo.length === 2 && espejo[0].tipo === 'pide' && espejo[0].de === 'Zac' && espejo[0].remoto.agente === 'Kai' && espejo[1].tipo === 'fin' && espejo[1].id === espejo[0].id && espejo[1].pasos.length === 1, JSON.stringify(espejo).slice(0, 300));
  ok('el hilo va limpio', llegaron.at(-1).hilo === 'chat_1', llegaron.at(-1).hilo);
  guion = conTarjeta;
  decision = (d) => k1.invocar('enlace:fin', { turno: d.turno, texto: `permitir=${d.permitir}`, estado: 'ok' });
  ok('la tarjeta pasa por la del turno, marcada como remota', /permitir=true/.test(await agentes.runAskAgent(run(), { message: 'borrá' })) && confirmadas[0][0] === 'fs_delete' && confirmadas[0][3].remoto.agente === 'Kai' && confirmadas[0][2] !== 'call1');
  guion = async (p) => { await k1.invocar('enlace:empezo', { turno: p.turno }); await k1.invocar('enlace:fin', { turno: p.turno, texto: '', estado: 'error', nota: 'sin crédito' }); };
  ok('si el otro falla, es un error', /^error: Kai failed: sin crédito/.test(await agentes.runAskAgent(run(), { message: 'x' })));
  guion = simple;
  for (let i = r1._encargos; i < agentes.ENCARGOS_MAX; i++) await agentes.runAskAgent(r1, { message: 'x' });
  ok('tiene un tope por turno', /already sent/.test(await agentes.runAskAgent(r1, { message: 'x' })));
  ok('vacío o larguísimo, error', /^error/.test(await agentes.runAskAgent(run(), { message: ' ' })) && /too long/.test(await agentes.runAskAgent(run(), { message: 'a'.repeat(20001) })));
}

// ---------- Apagarlo ----------
{
  await k1.invocar('enlace:poner', { activo: false });
  ok('apagado no escucha', await until(async () => (await pedirHttp('/agent/status', { con: clave })).status === 0));
  const r = await ucx.e.pedir({ texto: 'x', de: 'Zac', hilo: 'c' });
  ok('la que pide dice que allá no está', r.ok === false && /not listening there/.test(r.error), r.error);
  await ucx.invocar('enlace:olvidar');
  ok('Disconnect la olvida', ucx.e.remoto() === null && ucx.docs.get('_enlace').remoto === null && agentes.lista() === false);
}

if (failures.length) { console.error(`test-blackcode-enlace: ${failures.length} de ${hechas} fallaron\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`test-blackcode-enlace: ${hechas} ok`);
process.exit(0);
