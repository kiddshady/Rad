'use strict';

// El puente al celular: una API HTTP para BlackCode Mobile (S:\tools\BlackCodeMobile),
// que llega por Tailscale. Sale del de NeonCode (mobile-bridge.js) con lo que
// cambia en BlackCode:
//
//   - Los chats y los turnos los lleva la INTERFAZ (renderer/datos.js), no este
//     proceso. Así que acá no se arma ningún turno: cada pedido del celu se le
//     pasa a la interfaz (renderer/movil.js), que contesta con su estado vivo,
//     igual que entra lo que se le dice al Atom Echo. Este archivo es transporte:
//     el servidor, la clave, el ruteo y los eventos.
//   - Los eventos van por UN canal por celu (GET /api/events, Server-Sent Events)
//     y no atados al POST que manda el mensaje. El celu ve también lo que se
//     escribe en la PC, y si se corta la conexión no se pierde nada: al volver
//     pide el chat de nuevo. Desconectarse nunca frena un turno; solo el Stop.
//   - Varios agentes: cada chat dice de quién es, y el celu elige con cuál hablar.
//
// Lo que se mantiene de NeonCode:
//   - las imágenes viajan por referencia (GET /api/image/...), nunca adentro del
//     chat: una captura son cientos de KB de base64;
//   - la clave es la frontera: todo pide `Authorization: Bearer <clave>` salvo
//     GET /api/ping, que existe para que el celu distinga «no llego a la PC» de
//     «llego pero la clave no sirve»;
//   - sin clave la API está CERRADA, y el puente viene apagado de fábrica;
//   - escucha en 0.0.0.0 para que llegue el celu por la malla de Tailscale: va
//     detrás de Tailscale, nunca de un port-forward. No habla TLS. Y le contesta
//     SOLO a la malla (100.64.0.0/10, fd7a:115c:a1e0::/48) y a la misma PC: por
//     la IP del Wi-Fi la clave viajaría en claro, y cualquiera en esa red podría
//     probar claves (auditoría del 05/12/2026). El celu, además, no la manda
//     a una dirección que no sea de la malla (Puente.kt).
//
// Lo que guarda: `movil` { activo, puerto } (lo ve la interfaz) y `_movil_llave`
// { blob } con la clave cifrada (safeStorage). La interfaz nunca ve la clave:
// «Copy key» la pone en el portapapeles desde acá.

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PUERTO = 3830;               // 3810 es de Umbra y 3820 de NeonCode: conviven
const CUERPO_MAX = 24 * 1024 * 1024; // un mensaje con fotos del celu viaja en base64
const ESPERA_MS = 15000;           // lo que se espera a la interfaz
const LATIDO_MS = 15000;
// Lo que puede quedar sin salir hacia un celu. Un celu congelado con el socket
// vivo no lee, y cada evento se apilaba en memoria sin fin (auditoría
// funcional, red 18). Pasado el tope se le corta el canal: al volver, el celu
// se reconecta y pide el estado de nuevo.
const ATRASO_MAX = 8 * 1024 * 1024;
const MINIATURA = 640;
const DOC = 'movil';
const DOC_LLAVE = '_movil_llave';

class Fallo extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** El tipo de una imagen por sus primeros bytes (PNG, JPEG, GIF o WebP); null si no es ninguna. */
function tipoImagen(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** ¿Esta IP de origen es de Tailscale o de la misma PC? (Node da las IPv4 como ::ffff:a.b.c.d) */
function deLaMalla(ip) {
  const x = String(ip ?? '').toLowerCase().replace(/^::ffff:/, '');
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(x);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return a === 127 || (a === 100 && b >= 64 && b < 128);
  }
  return x === '::1' || x.startsWith('fd7a:115c:a1e0:');
}

/**
 * rad: el núcleo (store, handle, send). `electron` y `esperaMs` se pasan en las
 * pruebas (tools/test-blackcode-movil.mjs), que corren con node pelado.
 */
function crear(rad, { electron = require('electron'), esperaMs = ESPERA_MS, copiaMs = undefined } = {}) {
  const { app, clipboard, nativeImage, safeStorage } = electron;
  let servidor = null;
  let escuchando = null; // el puerto, cuando está andando
  let error = null;
  const clientes = new Set(); // las respuestas SSE abiertas
  const pendientes = new Map(); // id -> { resolve, reject, timer }
  let serie = 0;

  // ---------- Ajustes y clave ----------
  const ajustes = () => {
    const d = rad.store.read(DOC) ?? {};
    const p = Number(d.puerto);
    return { activo: d.activo === true, puerto: Number.isInteger(p) && p > 1023 && p < 65536 ? p : PUERTO };
  };

  function llave() {
    const doc = rad.store.read(DOC_LLAVE);
    if (!doc?.blob || !safeStorage.isEncryptionAvailable()) return null;
    try { return safeStorage.decryptString(Buffer.from(doc.blob, 'base64')); } catch { return null; }
  }

  async function generarLlave() {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the key right now.');
    // 24 caracteres sin los que se confunden al tipearlos (0/O, 1/l/I): unos 138 bits
    const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let clave = '';
    for (const b of crypto.randomBytes(24)) clave += ALFABETO[b % ALFABETO.length];
    await rad.store.write(DOC_LLAVE, { blob: safeStorage.encryptString(clave).toString('base64'), creada: Date.now() });
    // una clave nueva corta a los celus que entraron con la vieja
    for (const res of clientes) res.end();
    clientes.clear();
    avisarClientes();
  }

  /** Por dónde llega el celu: el nombre de la PC y su IP de Tailscale (100.64.0.0/10), si hay. */
  function direcciones() {
    const ips = [];
    for (const lista of Object.values(os.networkInterfaces())) {
      for (const x of lista ?? []) {
        if (x.family !== 'IPv4' || x.internal) continue;
        const [a, b] = x.address.split('.').map(Number);
        if (a === 100 && b >= 64 && b < 128) ips.push(x.address);
      }
    }
    return { equipo: os.hostname().toLowerCase(), tailscale: ips };
  }

  function estado() {
    const a = ajustes();
    return {
      ...a,
      escuchando: escuchando !== null,
      error,
      conLlave: Boolean(rad.store.read(DOC_LLAVE)?.blob),
      clientes: clientes.size,
      ...direcciones(),
    };
  }
  const avisarEstado = () => rad.send('movil:estado', estado());
  const avisarClientes = () => { rad.send('movil:clientes', clientes.size); avisarEstado(); };

  // ---------- La interfaz ----------
  /** Le pasa un pedido a renderer/movil.js y espera lo que conteste. */
  function preguntar(que, datos = {}) {
    return new Promise((resolve, reject) => {
      const id = ++serie;
      const timer = setTimeout(() => {
        pendientes.delete(id);
        if (que === 'llamadaEmpezar') vencidos.set(id, que);
        reject(new Fallo(503, 'BlackCode did not answer in time.'));
      }, esperaMs);
      pendientes.set(id, { resolve, reject, timer });
      // (el número del pedido y qué es van al final: un dato que se llame igual no los pisa)
      rad.send('movil:pedido', { ...datos, id, que });
    });
  }
  // Lo que vence sin respuesta. Una llamada que la PC abrió DESPUÉS de que el
  // celu recibió el 503 se corta: nadie la va a usar, y bloqueaba las demás
  // durante 12 minutos (auditoría del 02/12/2026).
  const vencidos = new Map(); // id → qué se preguntó
  rad.handle('movil:respuesta', (r) => {
    const p = pendientes.get(r?.id);
    if (!p) {
      const que = vencidos.get(r?.id);
      vencidos.delete(r?.id);
      if (que === 'llamadaEmpezar' && r.ok && typeof r.datos?.conversacion === 'string') rad.send('movil:pedido', { conversacion: r.datos.conversacion, id: ++serie, que: 'llamadaCortar' });
      return;
    }
    pendientes.delete(r.id);
    clearTimeout(p.timer);
    if (r.ok) p.resolve(r.datos);
    else p.reject(new Fallo(Number(r.status) || 400, String(r.error ?? 'error')));
  });
  // lo que pasa en los chats, para los celus conectados
  rad.handle('movil:evento', (ev) => { if (ev && typeof ev.tipo === 'string') difundir(ev.tipo, ev); });
  rad.handle('movil:clientes', () => clientes.size);

  function difundir(tipo, datos) {
    const linea = `event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`;
    for (const res of clientes) mandar(res, linea);
  }

  /** Un evento a un celu; si tiene demasiado sin leer, se le corta el canal. */
  function mandar(res, linea) {
    if (res.writableLength > ATRASO_MAX) {
      clientes.delete(res);
      try { res.destroy(); } catch { /* ya cerrada */ }
      avisarClientes();
      return;
    }
    try { res.write(linea); } catch { /* se fue: lo saca el close */ }
  }

  // ---------- Settings ----------
  rad.handle('movil:estado', () => estado());
  rad.handle('movil:poner', async (cambio) => {
    const a = ajustes();
    const nuevo = { activo: typeof cambio?.activo === 'boolean' ? cambio.activo : a.activo, puerto: a.puerto };
    if (cambio?.puerto !== undefined) {
      const p = Number(cambio.puerto);
      if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error('The port goes from 1024 to 65535.');
      nuevo.puerto = p;
    }
    await rad.store.write(DOC, nuevo);
    // la primera vez que se prende, ya con su clave
    if (nuevo.activo && !rad.store.read(DOC_LLAVE)?.blob) await generarLlave();
    aplicar();
    return estado();
  });
  rad.handle('movil:generar', async () => { await generarLlave(); return estado(); });
  rad.handle('movil:copiar', async () => {
    const k = llave();
    if (!k) return false;
    // (fuera del historial de Win+V: tarda un poco más, ver portapapeles.cjs)
    return require('./portapapeles.cjs').copiarSecreto(clipboard, k, { ms: copiaMs });
  });

  // ---------- El servidor ----------
  function aplicar() {
    const a = ajustes();
    if (!a.activo) return parar();
    if (servidor && escuchando === a.puerto) return avisarEstado();
    parar();
    error = null;
    servidor = http.createServer((req, res) => {
      atender(req, res).catch((err) => {
        const status = err instanceof Fallo ? err.status : 500;
        if (!(err instanceof Fallo)) console.error('[movil]', err);
        json(res, status, { error: err.message });
      });
    });
    servidor.on('error', (err) => {
      error = err.code === 'EADDRINUSE' ? `Port ${a.puerto} is already in use.` : err.message;
      servidor = null;
      escuchando = null;
      avisarEstado();
    });
    servidor.listen(a.puerto, '0.0.0.0', () => { escuchando = a.puerto; avisarEstado(); });
  }

  function parar() {
    for (const res of clientes) { try { res.end(); } catch { /* ya cerrada */ } }
    clientes.clear();
    if (servidor) { try { servidor.close(); } catch { /* ya se cerraba */ } }
    servidor = null;
    escuchando = null;
    avisarClientes();
  }

  const RUTAS = [];
  const ruta = (metodo, patron, fn, abierta = false) => {
    const claves = [];
    const re = new RegExp(`^${patron.replace(/:(\w+)/g, (_, k) => { claves.push(k); return '([^/]+)'; })}$`);
    RUTAS.push({ metodo, re, claves, fn, abierta });
  };

  ruta('GET', '/api/ping', () => ({ app: 'BlackCode', version: app.getVersion() }), true);
  ruta('GET', '/api/state', () => preguntar('estado'));
  ruta('GET', '/api/chats/:id', ({ p, q }) => preguntar('chat', { chat: p.id, antes: q.get('antes') }));
  ruta('POST', '/api/chats', ({ b }) => preguntar('crear', { agente: String(b.agente ?? '') }));
  ruta('POST', '/api/chats/:id/send', ({ p, b }) => preguntar('enviar', {
    chat: p.id,
    texto: String(b.texto ?? ''),
    imagenes: Array.isArray(b.imagenes) ? b.imagenes.filter((x) => typeof x === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(x)).slice(0, 8) : [],
  }));
  ruta('POST', '/api/chats/:id/stop', ({ p }) => preguntar('frenar', { chat: p.id }));
  // la llamada de voz desde el celu (la URL firmada y la sesión; el audio va directo a ElevenLabs)
  ruta('POST', '/api/call/start', ({ b }) => preguntar('llamadaEmpezar', { agente: String(b.agente ?? '') }));
  ruta('POST', '/api/call/end', ({ b }) => preguntar('llamadaCortar', { conversacion: typeof b.conversacion === 'string' ? b.conversacion.slice(0, 200) : '' }));
  // borrar un chat desde el celu (1.13.3): lo hace la interfaz, como el tacho de la PC
  ruta('DELETE', '/api/chats/:id', ({ p }) => preguntar('borrar', { chat: p.id }));
  // (con el callId de la tarjeta que se vio: sin él, el toque aprobaba la que
  // estuviera pendiente, que podía ser otra; ver renderer/movil.js)
  ruta('POST', '/api/chats/:id/confirm', ({ p, b }) => preguntar('confirmar', { chat: p.id, callId: String(b.callId ?? ''), permitir: b.permitir === true, confiar: b.confiar === true }));
  // los canvas de un agente (en el celu se leen, no se editan)
  ruta('GET', '/api/canvases', ({ q }) => preguntar('canvases', { agente: String(q.get('agente') ?? '') }));
  ruta('GET', '/api/canvases/:id', ({ p, q }) => preguntar('canvas', { canvas: p.id, agente: String(q.get('agente') ?? '') }));
  // las tareas programadas y su bandeja
  ruta('GET', '/api/tasks', () => preguntar('tareas'));
  ruta('GET', '/api/tasks/results/:id', ({ p }) => preguntar('resultado', { resultado: p.id }));
  ruta('POST', '/api/tasks/:id/active', ({ p, b }) => preguntar('tareaActivar', { tarea: p.id, activa: b.activa === true }));
  ruta('POST', '/api/tasks/:id/run', ({ p }) => preguntar('tareaCorrer', { tarea: p.id }));
  // las notas (1.14.0): leer, escribir, fijar, mover a una carpeta que ya existe y borrar
  const carpetaDe = (b) => (typeof b.carpeta === 'string' && b.carpeta ? b.carpeta : null);
  ruta('GET', '/api/notes', () => preguntar('notas'));
  ruta('POST', '/api/notes', ({ b }) => preguntar('notaCrear', { contenido: typeof b.contenido === 'string' ? b.contenido : '', carpeta: carpetaDe(b) }));
  ruta('POST', '/api/notes/:id', ({ p, b }) => preguntar('notaGuardar', { nota: p.id, contenido: typeof b.contenido === 'string' ? b.contenido : '', base: typeof b.base === 'string' ? b.base : null }));
  ruta('POST', '/api/notes/:id/pin', ({ p, b }) => preguntar('notaFijar', { nota: p.id, fijada: b.fijada === true }));
  ruta('POST', '/api/notes/:id/folder', ({ p, b }) => preguntar('notaMover', { nota: p.id, carpeta: carpetaDe(b) }));
  ruta('DELETE', '/api/notes/:id', ({ p }) => preguntar('notaBorrar', { nota: p.id }));
  // los agentes (1.19.0): el formulario entero, crear, mover y borrar
  const texto = (x) => (typeof x === 'string' ? x : '');
  const camposAgente = (b) => ({ nombre: texto(b.nombre), proveedor: texto(b.proveedor), modelo: texto(b.modelo), instrucciones: texto(b.instrucciones), tools: Array.isArray(b.tools) ? b.tools.filter((t) => typeof t === 'string') : undefined });
  ruta('GET', '/api/agents/catalog', () => preguntar('agentesCatalogo'));
  ruta('POST', '/api/agents', ({ b }) => preguntar('agenteGuardar', camposAgente(b)));
  ruta('GET', '/api/agents/:id', ({ p }) => preguntar('agente', { agente: p.id }));
  ruta('POST', '/api/agents/:id', ({ p, b }) => preguntar('agenteGuardar', { ...camposAgente(b), agente: p.id }));
  ruta('POST', '/api/agents/:id/move', ({ p, b }) => preguntar('agenteMover', { agente: p.id, hacia: Number(b.hacia) < 0 ? -1 : 1 }));
  ruta('DELETE', '/api/agents/:id', ({ p }) => preguntar('agenteBorrar', { agente: p.id }));
  // la memoria de un agente (1.19.0): «About you» y la lista
  ruta('GET', '/api/memory/:agente', ({ p }) => preguntar('memoria', { agente: p.agente }));
  ruta('POST', '/api/memory/:agente/core', ({ p, b }) => preguntar('memoriaCore', { agente: p.agente, texto: texto(b.texto), base: typeof b.base === 'string' ? b.base : null }));
  ruta('POST', '/api/memory/:agente', ({ p, b }) => preguntar('memoriaAgregar', { agente: p.agente, hecho: texto(b.hecho), detalle: texto(b.detalle) }));
  ruta('POST', '/api/memory/:agente/:id', ({ p, b }) => preguntar('memoriaEditar', { agente: p.agente, recuerdo: p.id, hecho: texto(b.hecho), detalle: texto(b.detalle) }));
  ruta('DELETE', '/api/memory/:agente/:id', ({ p }) => preguntar('memoriaBorrar', { agente: p.agente, recuerdo: p.id }));
  // las skills (1.19.0): escribir, cambiar, apagar, borrar, importar y revisar propuestas
  ruta('GET', '/api/skills', () => preguntar('skills'));
  ruta('POST', '/api/skills', ({ b }) => preguntar('skillGuardar', { nombre: texto(b.nombre), descripcion: texto(b.descripcion), cuerpo: texto(b.cuerpo), original: texto(b.original) || null }));
  ruta('POST', '/api/skills/from-md', ({ b }) => preguntar('skillDeMd', { texto: texto(b.texto), archivo: texto(b.archivo) }));
  ruta('GET', '/api/skills/:nombre/review', ({ p }) => preguntar('skillRevisar', { skill: p.nombre }));
  ruta('POST', '/api/skills/:nombre/active', ({ p, b }) => preguntar('skillActivar', { skill: p.nombre, activa: b.activa === true }));
  // (con la huella de lo que se leyó en el celu: si el agente la cambió mientras
  // tanto, no se aprueba otra cosa; SEC-3 llegaba solo a la PC, auditoría UI-4)
  ruta('POST', '/api/skills/:nombre/approve', ({ p, b }) => preguntar('skillAprobar', { skill: p.nombre, huella: texto(b.huella) || null }));
  ruta('POST', '/api/skills/:nombre/discard', ({ p }) => preguntar('skillDescartar', { skill: p.nombre }));
  ruta('DELETE', '/api/skills/:nombre', ({ p }) => preguntar('skillBorrar', { skill: p.nombre }));
  ruta('GET', '/api/image/:chat/:msg/:n', async ({ p, q, res }) => {
    const im = await preguntar('imagen', { chat: p.chat, msg: p.msg, n: Number(p.n) });
    let buf = null;
    if (typeof im?.dataUrl === 'string') {
      const i = im.dataUrl.indexOf(',');
      if (i > 0) buf = Buffer.from(im.dataUrl.slice(i + 1), 'base64');
    } else if (typeof im?.archivo === 'string') {
      // solo lo que dejó generate_image, en la carpeta de la app
      const dir = path.join(path.dirname(rad.store.dir), 'tools');
      const abs = path.resolve(im.archivo);
      if (!abs.startsWith(dir + path.sep)) throw new Fallo(403, 'outside the app folder');
      buf = await fs.promises.readFile(abs).catch(() => null);
    }
    if (!buf) throw new Fallo(404, 'no such image');
    // ?original=1: los bytes tal cual (el visor del celu la guarda en la galería
    // así, sin achicarla ni pasarla a JPEG). Lo que no se reconoce como imagen
    // sigue por el camino de siempre, que lo rechaza.
    const tipo = q.get('original') === '1' ? tipoImagen(buf) : null;
    if (tipo) {
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': buf.length, 'Cache-Control': 'private, max-age=86400' });
      return res.end(buf);
    }
    const max = Number(q.get('max')) || MINIATURA;
    let img = nativeImage.createFromBuffer(buf);
    if (img.isEmpty()) throw new Fallo(415, 'not an image');
    const { width, height } = img.getSize();
    if (max > 0 && Math.max(width, height) > max) img = img.resize(width >= height ? { width: max, quality: 'good' } : { height: max, quality: 'good' });
    const salida = img.toJPEG(85);
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': salida.length, 'Cache-Control': 'private, max-age=86400' });
    res.end(salida);
  });
  ruta('GET', '/api/events', ({ res, req }) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: hola\ndata: ${JSON.stringify({ version: app.getVersion() })}\n\n`);
    clientes.add(res);
    avisarClientes();
    const latido = setInterval(() => mandar(res, ': latido\n\n'), LATIDO_MS);
    req.on('close', () => { clearInterval(latido); clientes.delete(res); avisarClientes(); });
  });

  async function atender(req, res) {
    // (antes que nada, ni la ruta: por fuera de la malla no se contesta)
    if (!deLaMalla(req.socket?.remoteAddress)) throw new Fallo(403, 'This bridge only answers over Tailscale. Connect the phone with the PC’s Tailscale name or its 100.x address.');
    const u = new URL(req.url ?? '/', 'http://x');
    const camino = u.pathname.replace(/\/+$/, '') || '/';
    const metodo = (req.method ?? 'GET').toUpperCase();
    let r = null;
    let crudos = null;
    for (const x of RUTAS) {
      if (x.metodo !== metodo) continue;
      const m = x.re.exec(camino);
      if (m) { r = x; crudos = m; break; }
    }
    if (!r) throw new Fallo(404, `no route for ${metodo} ${camino}`);
    if (!r.abierta && !autorizado(req)) {
      throw new Fallo(401, rad.store.read(DOC_LLAVE)?.blob ? 'Wrong key.' : 'The bridge has no key yet: generate one in BlackCode › Settings › Integrations.');
    }
    // (recién con la clave, y un % roto es un 400: antes se decodificaba antes
    // de mirar la clave y una URL rota sin clave daba 500 con el stack en el
    // log; auditoría del 02/12/2026)
    const p = {};
    try { r.claves.forEach((k, i) => { p[k] = decodeURIComponent(crudos[i + 1]); }); } catch { throw new Fallo(400, 'bad address'); }
    let b = {};
    if (metodo === 'POST') {
      const crudo = await leer(req);
      if (crudo) { try { b = JSON.parse(crudo); } catch { throw new Fallo(400, 'invalid JSON'); } }
    }
    const salida = await r.fn({ p, q: u.searchParams, b, req, res });
    if (!res.headersSent) json(res, 200, salida ?? { ok: true });
  }

  /** Bearer en tiempo constante. Sin clave, nada pasa. */
  function autorizado(req) {
    const esperada = llave();
    if (!esperada) return false;
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? '').trim());
    if (!m) return false;
    const a = Buffer.from(m[1]);
    const b = Buffer.from(esperada);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  function leer(req) {
    return new Promise((resolve, reject) => {
      const partes = [];
      let n = 0;
      req.on('data', (c) => {
        n += c.length;
        if (n > CUERPO_MAX) { reject(new Fallo(413, 'too large')); req.destroy(); return; }
        partes.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(partes).toString('utf8')));
      req.on('error', reject);
    });
  }

  function json(res, status, obj) {
    if (res.headersSent) { try { res.end(); } catch { /* ya */ } return; }
    const cuerpo = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(cuerpo) });
    res.end(cuerpo);
  }

  return { aplicar, parar, estado };
}

module.exports = { crear, PUERTO, deLaMalla, tipoImagen };
