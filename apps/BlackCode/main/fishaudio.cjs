'use strict';
// El habla con Fish Audio: otra voz de la nube con la que puede contestar un
// agente, con las voces de la cuenta del usuario («Mis voces»: las que clonó
// en su web). Solo esas: las de la biblioteca de la comunidad no se listan
// (Fran, 29/11/2026). BlackCode no crea ni sube nada a la cuenta: lista las
// voces y pide el audio.
//
// Tiene la misma forma que habla.cjs y elevenlabs.cjs (calentar, decir,
// callar, apagar, estado), así voz.cjs elige uno u otro sin que el resto se
// entere, y el audio sale por el mismo camino: PCM de 16 bits mono a 24 kHz,
// por tramos mientras llega (`format: 'pcm'`; el mismo POST /v1/tts va en
// streaming), que la interfaz pega uno detrás del otro.
//
// La API cobra por el texto, no por el audio, y aparte de los créditos de la
// web. El modelo de fábrica es S2.1 Pro Free, que no cobra (lo eligió Fran):
// anda aunque la cuenta no tenga saldo en la API.
//
// En modo simulado (BLACKCODE_PROVEEDOR=simulado) no sale a internet: si no le
// dan FISHAUDIO_BASE_URL (el servidor de mentira del humo y de los tests), no
// habla con nadie.
//
// Sin Electron: la llave llega por una función y `fetch` se puede cambiar.
// La API: docs.fish.audio, leída el 29/11/2026.

const { enFrases } = require('./habla.cjs');

// Los modelos que hablan. Fish no tiene un pedido que los liste: van escritos
// acá (el modelo viaja en el encabezado `model`; uno que no conoce, Fish lo
// toma como S2.1 Pro).
const MODELOS = [
  { id: 's2.1-pro-free', nombre: 'S2.1 Pro Free' },
  { id: 's2.1-pro', nombre: 'S2.1 Pro' },
  { id: 'drama-3', nombre: 'Drama 3' },
];
const MODELO = MODELOS[0].id;
const SR = 24000;
const TRAMO = SR * 2 / 5;         // 0,2 s de audio: lo que se junta antes de mandar un tramo
const POR_PAGINA = 100;
const PAGINAS = 10;               // de a 100 voces: más que eso no tiene nadie
// Comprobar la llave y traer el catálogo tienen plazo: sin él, un Fish Audio que no
// contesta dejaba Settings esperando para siempre (auditoría funcional, red 17).
// El plazo vale también para leer el cuerpo.
const PLAZO_MS = 15000;
// (una voz que todavía se está entrenando, o que falló, no puede hablar)
const NO_HABLA = new Set(['training', 'failed']);

const SIMULADO = () => process.env.BLACKCODE_PROVEEDOR === 'simulado';
function base() {
  const propia = process.env.FISHAUDIO_BASE_URL;
  if (propia) return propia.replace(/\/+$/, '');
  if (SIMULADO()) return null;
  return 'https://api.fish.audio';
}

/** Lo que dijo Fish Audio de un pedido que no salió: { status, mensaje }. */
async function leerError(res) {
  let cuerpo = null;
  try { cuerpo = await res.json(); } catch { /* no era JSON (un 413 o un 5xx del borde de la red) */ }
  const d = cuerpo?.detail;
  const mensaje = String((typeof d === 'string' ? d : Array.isArray(d) ? d[0]?.msg : '') || cuerpo?.message || cuerpo?.reason || '');
  return { status: res.status, mensaje: mensaje.slice(0, 300) };
}

/** El error de un pedido de voz, en una frase para el usuario. */
function frase(e) {
  if (e.status === 401) return 'Fish Audio rejected the key. Paste it again in Settings › Providers.';
  if (e.status === 402) return 'Your Fish Audio API balance is empty: add credit on their site, or pick S2.1 Pro Free in Settings › Voice.';
  if (e.status === 404) return 'That Fish Audio voice no longer exists: choose another one in Settings › Voice.';
  if (e.status === 429) return 'Fish Audio is busy right now (too many requests at once). Try again in a moment.';
  if (e.status === 503) return 'Fish Audio is overloaded right now. Try again in a moment.';
  return `Fish Audio could not speak (${e.status})${e.mensaje ? `: ${e.mensaje}` : '.'}`;
}

const encabezados = (key) => ({ authorization: `Bearer ${key}` });

/**
 * ¿Sirve la llave? Se pide la primera voz de la cuenta, que no gasta nada.
 * { fase: 'aceptada' } | { fase: 'rechazada', motivo, detalle } | { fase: 'sin-comprobar', motivo }
 */
async function comprobar(key, { fetch: f = globalThis.fetch, plazoMs = PLAZO_MS } = {}) {
  const b = base();
  if (!b) return { fase: 'aceptada' };
  let res;
  try {
    res = await f(`${b}/model?self=true&page_size=1&page_number=1`, { headers: encabezados(key), signal: AbortSignal.timeout(plazoMs) });
  } catch {
    return { fase: 'sin-comprobar', motivo: 'conexion' };
  }
  if (res.ok) return { fase: 'aceptada' };
  const e = await leerError(res);
  if (e.status === 401 || e.status === 403) return { fase: 'rechazada', motivo: 'invalida', detalle: e.mensaje };
  return { fase: 'sin-comprobar', motivo: 'servicio', detalle: e.mensaje };
}

/** Las voces de la cuenta y los modelos: { voces: [{ id, nombre }], modelos: [{ id, nombre }] }. */
async function catalogo(key, { fetch: f = globalThis.fetch, plazoMs = PLAZO_MS } = {}) {
  const b = base();
  if (!b) throw new Error('Fish Audio is not reachable in simulated mode.');
  const voces = [];
  let vistas = 0;
  for (let pagina = 1; pagina <= PAGINAS; pagina++) {
    let res;
    const signal = AbortSignal.timeout(plazoMs);
    try { res = await f(`${b}/model?self=true&page_size=${POR_PAGINA}&page_number=${pagina}`, { headers: encabezados(key), signal }); } catch { throw new Error(signal.aborted ? 'Fish Audio did not answer in time.' : 'There is no connection to Fish Audio.'); }
    if (!res.ok) throw new Error(frase(await leerError(res)));
    let r;
    try { r = await res.json(); } catch { throw new Error(signal.aborted ? 'Fish Audio did not answer in time.' : 'Fish Audio sent an answer that could not be read.'); }
    const items = Array.isArray(r?.items) ? r.items : [];
    for (const v of items) {
      const id = typeof v?._id === 'string' && v._id ? v._id : typeof v?.id === 'string' ? v.id : '';
      if (!id || NO_HABLA.has(v?.state)) continue;
      voces.push({ id, nombre: String(v.title ?? id).slice(0, 80) });
    }
    // ¿Hay otra página? Lo dice `has_more`; si no viene, `total`; si tampoco,
    // una página incompleta. (Una página corta con `has_more` en true sigue:
    // Fish puede dar menos de las que se le piden.)
    vistas += items.length;
    const total = Number(r?.total);
    if (!items.length || r?.has_more === false) break;
    if (r?.has_more !== true && (Number.isFinite(total) ? vistas >= total : items.length < POR_PAGINA)) break;
  }
  return { voces, modelos: MODELOS };
}

// Sin un pedazo de audio en este rato, la voz se dio por colgada.
const INACTIVO_MS = 20000;

/**
 * @param {object} o
 * @param {() => string|null} o.llave   la llave en claro (o null)
 * @param {() => object} o.config       { voz, modelo, idioma }
 * @param {Function} o.alAudio          ({ turno, n, sr, pcm }) un tramo de audio
 * @param {Function} o.alFin            ({ turno, callado, error }) terminó de decir ese turno
 */
function crear({ llave = () => null, config = () => ({}), fetch: f = globalThis.fetch, alAudio = () => {}, alFin = () => {}, alCambiar = () => {}, inactivoMs = INACTIVO_MS } = {}) {
  let cuenta = 0;
  const turnos = new Map(); // turno → { callado, ctrl }
  const e = { estado: 'off', error: '' };
  const estado = () => ({ ...e, hablando: [...turnos.values()].some((t) => !t.callado) });
  const poner = (cambio) => { Object.assign(e, cambio); try { alCambiar(estado()); } catch { /* el que escucha no frena esto */ } };

  // Lo que falta para poder hablar, o null.
  function falta() {
    if (!base()) return 'Fish Audio is not reachable in simulated mode.';
    if (!llave()) return 'No Fish Audio key yet: paste one in Settings › Providers.';
    if (!String(config()?.voz ?? '').trim()) return 'No Fish Audio voice chosen yet.';
    return null;
  }

  // Una frase: el audio llega por pedazos de cualquier largo; se juntan de a
  // 0,2 s y nunca se parte una muestra (dos bytes) entre un tramo y el otro.
  async function unaFrase(turno, t, texto, { modelo, idioma, voz, key }) {
    const cuerpo = { text: texto, reference_id: voz, format: 'pcm', sample_rate: SR, latency: 'balanced', normalize: true };
    // (el idioma solo cambia cómo se leen números y fechas; sin él, Fish lo detecta)
    if (idioma) cuerpo.language = idioma;
    // (un vigía: si no llega nada en un rato, el turno se corta con un error;
    // antes quedaba «hablando» y la conversación esperaba 180 s; auditoría del
    // 02/12/2026)
    const vigilar = () => { clearTimeout(t.vigia); t.vigia = setTimeout(() => { t.mudo = true; t.ctrl.abort(); }, inactivoMs); t.vigia.unref?.(); };
    vigilar();
    const res = await f(`${base()}/v1/tts`, {
      method: 'POST',
      headers: { ...encabezados(key), 'content-type': 'application/json', model: modelo },
      body: JSON.stringify(cuerpo),
      signal: t.ctrl.signal,
    });
    if (!res.ok) throw new Error(frase(await leerError(res)));
    let junto = Buffer.alloc(0);
    const soltar = (todo) => {
      const largo = todo ? junto.length - (junto.length % 2) : Math.floor(junto.length / TRAMO) * TRAMO;
      if (!largo || t.callado) return;
      alAudio({ turno, n: t.n++, sr: SR, pcm: junto.subarray(0, largo) });
      junto = junto.subarray(largo);
    };
    for await (const pedazo of res.body) {
      if (t.callado) break;
      vigilar();
      junto = Buffer.concat([junto, Buffer.from(pedazo)]);
      soltar(false);
    }
    soltar(true);
    clearTimeout(t.vigia);
  }

  async function correr(turno, t, frases, datos) {
    let error = '';
    try {
      for (const texto of frases) {
        if (t.callado) break;
        await unaFrase(turno, t, texto, datos);
      }
    } catch (err) {
      if (t.mudo && !t.callado) error = 'Fish Audio stopped sending audio.';
      else if (!t.callado) error = err?.name === 'AbortError' ? '' : err?.message === 'fetch failed' ? 'There is no connection to Fish Audio.' : String(err?.message ?? err).slice(0, 300);
    }
    clearTimeout(t.vigia);
    turnos.delete(turno);
    poner(error ? { estado: 'error', error } : { estado: 'idle', error: '' });
    try { alFin({ turno, callado: t.callado, ...(error ? { error } : {}) }); } catch { /* idem */ }
  }

  /** Dice un texto. Devuelve el turno, o null si no hay nada que decir o no se puede. */
  function decir(texto) {
    const frases = enFrases(texto);
    if (!frases.length) return null;
    const porque = falta();
    if (porque) { poner({ estado: 'error', error: porque }); return null; }
    const c = config() ?? {};
    const turno = `f${++cuenta}`;
    const t = { callado: false, n: 0, ctrl: new AbortController() };
    turnos.set(turno, t);
    poner({ estado: 'idle', error: '' });
    correr(turno, t, frases, {
      voz: String(c.voz).trim(),
      modelo: MODELOS.some((m) => m.id === c.modelo) ? c.modelo : MODELO,
      idioma: c.idioma === 'es' || c.idioma === 'en' ? c.idioma : '',
      key: llave(),
    });
    return turno;
  }

  /** Deja de hablar: corta el pedido en curso y lo que esperaba no se pide. */
  function callar() {
    let alguno = false;
    for (const t of turnos.values()) {
      if (t.callado) continue;
      t.callado = true;
      alguno = true;
      t.ctrl.abort();
    }
    if (alguno) poner({});
    return alguno;
  }

  // (no hay nada que cargar: el error de antes se olvida, para que no quede
  // dicho uno que ya no es verdad cuando cambian la voz o la llave)
  const calentar = () => !falta();
  const apagar = () => { callar(); poner({ estado: 'off', error: '' }); };

  return { calentar, decir, callar, apagar, estado, vivo: () => turnos.size > 0 };
}

module.exports = { crear, comprobar, catalogo, frase, MODELO, MODELOS, base, leerError };
