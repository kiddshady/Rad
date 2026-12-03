// Test de la voz de Fish Audio de BlackCode (main/fishaudio.cjs): comprobar la
// llave, traer las voces de la cuenta, y decir un texto por tramos, contra un
// Fish Audio de mentira en 127.0.0.1. Con node pelado: sin red y sin gastar.
// Uso: node tools/test-blackcode-fishaudio.mjs

import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await pausa(5); } return Boolean(cond()); }

// ---------- El Fish Audio de mentira ----------
// Voces de la cuenta: 3 que hablan, una entrenándose y una que falló; de a dos por página.
const pedidos = [];
const VOCES = [
  { _id: 'a'.repeat(32), title: 'Fran', state: 'trained', visibility: 'private' },
  { _id: 'b'.repeat(32), title: 'Zac', state: 'trained', visibility: 'private' },
  { _id: 'c'.repeat(32), title: 'Nueva', state: 'training', visibility: 'private' },
  { _id: 'd'.repeat(32), title: 'Rota', state: 'failed', visibility: 'private' },
  { _id: 'e'.repeat(32), title: 'Wisin', state: 'trained', visibility: 'unlist' },
];
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const auth = String(req.headers.authorization ?? '');
  const key = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const trozos = [];
  for await (const c of req) trozos.push(c);
  const crudo = Buffer.concat(trozos);
  pedidos.push({ metodo: req.method, ruta: url.pathname, query: Object.fromEntries(url.searchParams), key, modelo: req.headers.model, tipo: req.headers['content-type'], cuerpo: crudo.length ? JSON.parse(crudo.toString()) : null });
  const error = (status, message) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status, message })); };
  if (key === 'llave-mala') return error(401, 'Invalid token');
  if (url.pathname === '/model' && req.method === 'GET') {
    if (key === 'llave-rota') return error(500, 'boom');
    if (url.searchParams.get('self') !== 'true') return error(400, 'only own voices here');
    const tam = Number(url.searchParams.get('page_size'));
    const pagina = Number(url.searchParams.get('page_number'));
    // (el test pide de a 100; para probar las páginas, el de mentira da de a 2)
    const deA = tam === 1 ? 1 : 2;
    const items = VOCES.slice((pagina - 1) * deA, pagina * deA);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ total: VOCES.length, items, has_more: pagina * deA < VOCES.length }));
  }
  if (url.pathname === '/v1/tts' && req.method === 'POST') {
    const c = pedidos.at(-1).cuerpo;
    if (key === 'sin-saldo') return error(402, 'Insufficient balance');
    if (key === 'ocupada') return error(429, 'Too many concurrent requests');
    if (c.reference_id === 'borrada') return error(404, 'Model not found');
    if (c.format !== 'pcm' || c.sample_rate !== 24000) return error(400, 'wrong format');
    // 0,5 s de audio (24000 bytes) en pedazos impares, para probar que no parte una muestra
    res.writeHead(200, { 'content-type': 'audio/pcm', 'transfer-encoding': 'chunked' });
    const lenta = c.reference_id === 'lenta';
    const total = Buffer.alloc(24000);
    for (let i = 0; i < total.length; i += 2) total.writeInt16LE(i % 512, i);
    for (let i = 0; i < total.length; i += 4801) {
      if (res.destroyed) return;
      res.write(total.subarray(i, i + 4801));
      await pausa(lenta ? 120 : 2);
    }
    return res.end();
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
process.env.FISHAUDIO_BASE_URL = `http://127.0.0.1:${servidor.address().port}/`;
const fish = require(path.join(APP, 'main', 'fishaudio.cjs'));

// ---------- La llave ----------
{
  ok('llave: la que sirve, la acepta', (await fish.comprobar('llave-buena')).fase === 'aceptada');
  const p = pedidos.at(-1);
  ok('llave: lo pregunta con un pedido que no gasta (la primera voz propia), con Bearer', p.ruta === '/model' && p.query.self === 'true' && p.query.page_size === '1' && p.key === 'llave-buena', JSON.stringify(p));
  const mala = await fish.comprobar('llave-mala');
  ok('llave: la inválida, la rechaza', mala.fase === 'rechazada' && mala.motivo === 'invalida' && mala.detalle === 'Invalid token', JSON.stringify(mala));
  ok('llave: si Fish Audio falla, no es un rechazo', (await fish.comprobar('llave-rota')).fase === 'sin-comprobar');
  ok('llave: sin conexión, no es un rechazo', (await fish.comprobar('x', { fetch: async () => { throw new TypeError('fetch failed'); } })).motivo === 'conexion');
  // Un servicio que no contesta no deja Settings esperando para siempre (auditoría funcional, red 17).
  {
    const colgado = (_url, init = {}) => new Promise((_, rechazar) => init.signal?.addEventListener('abort', () => rechazar(init.signal.reason)));
    const cuerpoColgado = async (_url, init = {}) => ({ ok: true, status: 200, json: () => new Promise((_, rechazar) => init.signal?.addEventListener('abort', () => rechazar(init.signal.reason))) });
    const aTiempo = (p) => Promise.race([p.then((v) => ({ v }), (e) => ({ e })), new Promise((r) => setTimeout(() => r({ colgo: true }), 2000))]);
    const c1 = await aTiempo(fish.comprobar('x', { fetch: colgado, plazoMs: 60 }));
    ok('plazo: comprobar la llave no espera para siempre', c1.v?.fase === 'sin-comprobar', JSON.stringify(c1));
    const c2 = await aTiempo(fish.catalogo('x', { fetch: colgado, plazoMs: 60 }));
    ok('plazo: el catálogo no espera para siempre', /did not answer in time/.test(c2.e?.message ?? ''), JSON.stringify(c2.e?.message ?? c2));
    const c3 = await aTiempo(fish.catalogo('x', { fetch: cuerpoColgado, plazoMs: 60 }));
    ok('plazo: …tampoco cuando el cuerpo no termina de llegar', /did not answer in time/.test(c3.e?.message ?? ''), JSON.stringify(c3.e?.message ?? c3));
  }
}

// ---------- Las voces y los modelos ----------
{
  const n0 = pedidos.length;
  // (con 100 por página el de mentira contesta de a 2: se piden todas las páginas hasta has_more falso)
  const c = await fish.catalogo('llave-buena');
  ok('catálogo: solo las voces propias que pueden hablar, página tras página', c.voces.map((v) => v.nombre).join() === 'Fran,Zac,Wisin' && c.voces[0].id === 'a'.repeat(32), JSON.stringify(c.voces));
  ok('catálogo: nunca pide la biblioteca de la comunidad', pedidos.slice(n0).every((p) => p.query.self === 'true'));
  ok('catálogo: los modelos son los tres escritos, con S2.1 Pro Free primero', c.modelos.map((m) => m.id).join() === 's2.1-pro-free,s2.1-pro,drama-3' && fish.MODELO === 's2.1-pro-free', JSON.stringify(c.modelos));
  let error = '';
  try { await fish.catalogo('llave-mala'); } catch (e) { error = e.message; }
  ok('catálogo: con una llave mala, lo dice', /rejected the key/.test(error), error);
}

// ---------- Decir ----------
{
  let config = { voz: 'a'.repeat(32), modelo: 's2.1-pro-free', idioma: 'es' };
  let key = 'llave-buena';
  const audios = [];
  const fines = [];
  const h = fish.crear({ llave: () => key, config: () => config, alAudio: (a) => audios.push(a), alFin: (f) => fines.push(f) });
  ok('decir: de fábrica está apagada y sin error', h.estado().estado === 'off' && h.estado().error === '' && h.estado().hablando === false);
  ok('decir: un texto vacío no pide nada', h.decir('   ') === null);
  const antes = pedidos.length;
  // (dos frases largas: las cortitas van juntas en un solo pedido, ver habla.enFrases)
  const t = h.decir('Hola Fran, ¿cómo andás? Hoy estuve probando voces nuevas para contestarte en voz alta. Esta es la segunda frase, que va en otro pedido porque las dos juntas son largas.');
  ok('decir: devuelve el turno y se sabe que habla', typeof t === 'string' && h.estado().hablando === true);
  await hasta(() => fines.length === 1);
  const mios = pedidos.slice(antes);
  ok('decir: una frase por pedido, en orden', mios.length === 2 && mios[0].cuerpo.text.startsWith('Hola Fran') && mios[1].cuerpo.text.startsWith('Esta es la segunda'), JSON.stringify(mios.map((p) => p.cuerpo?.text)));
  ok('decir: POST /v1/tts en JSON, con Bearer y el modelo en el encabezado', mios.every((p) => p.ruta === '/v1/tts' && p.metodo === 'POST' && p.tipo === 'application/json' && p.key === 'llave-buena' && p.modelo === 's2.1-pro-free'), JSON.stringify(mios.map((p) => [p.ruta, p.modelo, p.tipo])));
  ok('decir: pide PCM a 24 kHz con la voz elegida y el idioma', mios.every((p) => p.cuerpo.reference_id === 'a'.repeat(32) && p.cuerpo.format === 'pcm' && p.cuerpo.sample_rate === 24000 && p.cuerpo.language === 'es' && p.cuerpo.latency === 'balanced'), JSON.stringify(mios[0].cuerpo));
  const bytes = audios.filter((a) => a.turno === t).reduce((s, a) => s + a.pcm.length, 0);
  ok('decir: llega todo el audio, sin perder bytes', bytes === 48000, `${bytes}`);
  ok('decir: ningún tramo parte una muestra, y van a 24 kHz', audios.every((a) => a.pcm.length % 2 === 0 && a.sr === 24000));
  ok('decir: los tramos se juntan (no uno por pedazo) y se numeran de corrido', audios.length >= 4 && audios.length < 12 && audios.every((a, i) => a.n === i), audios.map((a) => a.pcm.length).join());
  ok('decir: al terminar avisa, sin error, y deja de hablar', fines[0].turno === t && fines[0].callado === false && !fines[0].error && h.estado().hablando === false && h.estado().estado === 'idle');

  // otro modelo; «Detect it» no manda el idioma; un modelo desconocido cae en el de fábrica
  config = { ...config, modelo: 'drama-3', idioma: 'auto' };
  const n0 = pedidos.length;
  h.decir('Una sola.');
  await hasta(() => fines.length === 2);
  ok('decir: con Drama 3 lo dice en el encabezado, y sin idioma con «Detect it»', pedidos[n0].modelo === 'drama-3' && !('language' in pedidos[n0].cuerpo), JSON.stringify(pedidos[n0]));
  config = { ...config, modelo: 'inventado', idioma: 'en' };
  const n1 = pedidos.length;
  h.decir('Otra.');
  await hasta(() => fines.length === 3);
  ok('decir: un modelo que no conoce, cae en S2.1 Pro Free', pedidos[n1].modelo === 's2.1-pro-free' && pedidos[n1].cuerpo.language === 'en');

  // callar a mitad
  config = { ...config, voz: 'lenta', modelo: 's2.1-pro-free', idioma: 'es' };
  const a0 = audios.length;
  const n2 = pedidos.length;
  const t2 = h.decir('Esta frase llega despacio, de a poquito, para que haya tiempo de callarla a la mitad. Y esta otra no se tendría que pedir nunca, porque la callaron antes.');
  await hasta(() => audios.length > a0);
  ok('callar: dice que había algo', h.callar() === true && h.estado().hablando === false);
  await hasta(() => fines.length === 4);
  await pausa(300);
  ok('callar: el turno se cierra callado, sin error', fines[3].turno === t2 && fines[3].callado === true && !fines[3].error, JSON.stringify(fines[3]));
  ok('callar: lo que faltaba no se pide', pedidos.length === n2 + 1, `${pedidos.length - n2} pedidos`);
  ok('callar: lo que llega después no suena', audios.slice(a0).every((a) => a.turno === t2) && audios.length - a0 < 5);
  ok('callar: sin nada que callar no hace nada', h.callar() === false);

  // los errores, en una frase
  const probarError = async (cambio, re, nombre) => {
    Object.assign(config, cambio.config ?? {});
    if ('key' in cambio) key = cambio.key;
    const n = fines.length;
    h.decir('Hola.');
    await hasta(() => fines.length === n + 1);
    ok(nombre, re.test(fines[n]?.error ?? '') && h.estado().estado === 'error' && re.test(h.estado().error), fines[n]?.error);
  };
  await probarError({ config: { voz: 'borrada' } }, /no longer exists/, 'error: una voz que ya no está, lo dice');
  await probarError({ config: { voz: 'a'.repeat(32) }, key: 'sin-saldo' }, /balance is empty.*S2\.1 Pro Free/, 'error: sin saldo en la API, lo dice y nombra el modelo gratis');
  await probarError({ key: 'ocupada' }, /too many requests/, 'error: con demasiados pedidos a la vez, lo dice');
  await probarError({ key: 'llave-mala' }, /Providers/, 'error: con la llave rechazada, dice dónde cambiarla');
  const sinRed = fish.crear({ llave: () => 'x', config: () => ({ voz: 'v' }), fetch: async () => { throw new TypeError('fetch failed'); }, alFin: (f) => fines.push(f) });
  const n3 = fines.length;
  sinRed.decir('Hola.');
  await hasta(() => fines.length === n3 + 1);
  ok('error: sin conexión, lo dice así', fines[n3].error === 'There is no connection to Fish Audio.', fines[n3].error);

  // (auditoría del 02/12/2026) una voz que deja de mandar audio se corta sola
  {
    const finesM = [];
    const colgado = (url, o) => Promise.resolve({ ok: true, status: 200, body: (async function* () { yield Buffer.alloc(4800); await new Promise((r, x) => o.signal.addEventListener('abort', () => x(Object.assign(new Error('aborted'), { name: 'AbortError' })))); })() });
    const mudo = fish.crear({ llave: () => 'x', config: () => ({ voz: 'v' }), fetch: colgado, inactivoMs: 60, alFin: (f) => finesM.push(f) });
    const t0 = Date.now();
    mudo.decir('Hola.');
    await hasta(() => finesM.length === 1, 2000);
    ok('vigía: si deja de mandar audio, el turno termina con un error', finesM[0]?.error === 'Fish Audio stopped sending audio.' && Date.now() - t0 < 1500 && mudo.estado().hablando === false, JSON.stringify(finesM));
  }

  // lo que falta para poder hablar
  key = null;
  ok('falta: sin llave, no pide nada y dice dónde ponerla', h.decir('Hola.') === null && /Settings › Providers/.test(h.estado().error));
  key = 'llave-buena';
  config = { ...config, voz: '' };
  ok('falta: sin voz elegida, lo dice', h.decir('Hola.') === null && h.estado().error === 'No Fish Audio voice chosen yet.');
  h.apagar();
  ok('apagar: limpia el error de antes', h.estado().estado === 'off' && h.estado().error === '');
}

// ---------- En modo simulado no sale a internet ----------
{
  const antes = process.env.FISHAUDIO_BASE_URL;
  delete process.env.FISHAUDIO_BASE_URL;
  process.env.BLACKCODE_PROVEEDOR = 'simulado';
  let pidio = false;
  const f = async () => { pidio = true; throw new Error('no'); };
  const h = fish.crear({ llave: () => 'x', config: () => ({ voz: 'v' }), fetch: f });
  ok('simulado: no dice nada sin un servidor de mentira', h.decir('Hola.') === null && /simulated/.test(h.estado().error));
  let error = '';
  try { await fish.catalogo('x', { fetch: f }); } catch (e) { error = e.message; }
  ok('simulado: no pide las voces', /simulated/.test(error) && !pidio);
  ok('simulado: la llave no se comprueba contra internet', (await fish.comprobar('x', { fetch: f })).fase === 'aceptada' && !pidio);
  delete process.env.BLACKCODE_PROVEEDOR;
  process.env.FISHAUDIO_BASE_URL = antes;
}

servidor.close();
if (failures.length) {
  console.error(`fishaudio: ${failures.length} de ${hechas} fallaron:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`fishaudio: ${hechas} pruebas, todas bien`);
process.exit(0);
