'use strict';
// La escucha con ElevenLabs Scribe: la otra forma de pasar a texto lo que se
// dijo, en la nube, con la llave de ElevenLabs de Settings › Providers.
//
// Tiene la forma de escucha.cjs (calentar, transcribir, apagar, estado), así
// voz.cjs elige una u otra y el Echo, el micrófono de la PC y los audios de
// Telegram no se enteran. No hay nada que cargar: cada frase es un pedido a
// `POST /v1/speech-to-text` con el PCM tal cual llega (16 kHz, mono, 16 bits:
// `file_format=pcm_s16le_16`, sin armar un WAV).
//
// Los nombres que puede oír (los de los agentes, «gracias Zac») van como
// `keyterms`: es lo que en Whisper hace la pista del prompt.
//
// Cada frase gasta créditos de la cuenta. Igual que la voz de ElevenLabs, en
// modo simulado no sale a internet salvo que le den ELEVENLABS_BASE_URL (el
// servidor de mentira del humo y de los tests).
//
// Sin Electron: la llave llega por una función y `fetch` se puede cambiar.

const { base, leerError } = require('./elevenlabs.cjs');

const MODELO = 'scribe_v3';
const MODELOS = [{ id: 'scribe_v3', nombre: 'Scribe v3' }, { id: 'scribe_v2', nombre: 'Scribe v2' }];
const PLAZO_MS = 30000;
// Lo que ElevenLabs acepta de un keyterm: hasta 50 caracteres y 5 palabras, sin estos signos.
const PROHIBIDOS = /[<>{}[\]\\]/g;
const MAX_TERMINOS = 100; // (más de 100 cobran 20 s por pedido como mínimo)

/** Los términos limpios y sin repetir, como los acepta ElevenLabs. */
function terminosDe(lista) {
  const vistos = new Set();
  const salen = [];
  for (const crudo of Array.isArray(lista) ? lista : []) {
    const t = String(crudo ?? '').replace(PROHIBIDOS, ' ').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 50 || t.split(' ').length > 5) continue;
    const clave = t.toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salen.push(t);
    if (salen.length >= MAX_TERMINOS) break;
  }
  return salen;
}

/** El error de un pedido de transcripción, en una frase para el usuario. */
function frase(e) {
  if (e.codigo === 'quota_exceeded' || e.status === 402) return 'You are out of ElevenLabs credits for now.';
  if (e.codigo === 'missing_permissions') return 'The ElevenLabs key does not have the Speech to Text permission.';
  if (e.status === 401) return 'ElevenLabs rejected the key. Paste it again in Settings › Providers.';
  if (e.status === 429) return 'ElevenLabs is busy right now (too many requests). Try again in a moment.';
  return `ElevenLabs could not transcribe (${e.status})${e.mensaje ? `: ${e.mensaje}` : '.'}`;
}

/**
 * @param {object} o
 * @param {() => string|null} o.llave   la llave en claro (o null)
 * @param {() => object} o.config       { modelo }
 * @param {Function} o.alCambiar        cambió el estado
 */
function crear({ llave = () => null, config = () => ({}), fetch: f = globalThis.fetch, plazoMs = PLAZO_MS, ahora = () => Date.now(), alCambiar = () => {} } = {}) {
  const e = { estado: 'off', error: '' };
  let enCurso = 0;
  const modelo = () => { const m = config()?.modelo; return MODELOS.some((x) => x.id === m) ? m : MODELO; };
  const estado = () => ({ ...e, modelo: modelo(), trabajando: enCurso > 0 });
  const poner = (cambio) => { Object.assign(e, cambio); try { alCambiar(estado()); } catch { /* el que escucha no frena esto */ } };

  // Lo que falta para poder transcribir, o null.
  function falta() {
    if (!base()) return 'ElevenLabs is not reachable in simulated mode.';
    if (!llave()) return 'No ElevenLabs key yet: paste one in Settings › Providers.';
    return null;
  }

  /** PCM de 16 kHz, mono, 16 bits → { texto, tardo, idioma }. Rechaza si no se pudo. */
  async function transcribir(pcm, { idioma = 'es', terminos = [] } = {}) {
    const porque = falta();
    if (porque) { poner({ estado: 'error', error: porque }); throw new Error(porque); }
    const datos = Buffer.from(pcm);
    // (menos de 100 ms ElevenLabs no lo acepta: no se dijo nada)
    if (datos.length < 3200) return { texto: '', tardo: 0, idioma: null };
    const form = new FormData();
    form.append('model_id', modelo());
    form.append('file', new Blob([datos], { type: 'application/octet-stream' }), 'phrase.pcm');
    form.append('file_format', 'pcm_s16le_16');
    if (idioma === 'es' || idioma === 'en') form.append('language_code', idioma);
    // (ni «(risas)» ni tiempos por palabra: solo el texto)
    form.append('tag_audio_events', 'false');
    form.append('timestamps_granularity', 'none');
    for (const t of terminosDe(terminos)) form.append('keyterms', t);
    const ctrl = new AbortController();
    const plazo = setTimeout(() => ctrl.abort(), plazoMs);
    plazo.unref?.();
    const t0 = ahora();
    enCurso++;
    poner({});
    try {
      let res;
      try {
        res = await f(`${base()}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': llave() }, body: form, signal: ctrl.signal });
      } catch (err) {
        throw new Error(err?.name === 'AbortError' ? 'ElevenLabs took too long to transcribe.' : 'There is no connection to ElevenLabs.');
      }
      if (!res.ok) throw new Error(frase(await leerError(res)));
      const r = await res.json().catch(() => null);
      const texto = String(r?.text ?? '').replace(/\s+/g, ' ').trim();
      // (solo signos —«...»— no es texto)
      const limpio = /[\p{L}\p{N}]/u.test(texto) ? texto : '';
      poner({ estado: 'idle', error: '' });
      return { texto: limpio, tardo: ahora() - t0, idioma: typeof r?.language_code === 'string' ? r.language_code : null };
    } catch (err) {
      poner({ estado: 'error', error: String(err?.message ?? err).slice(0, 300) });
      throw err;
    } finally {
      clearTimeout(plazo);
      enCurso--;
      poner({});
    }
  }

  // (no hay nada que cargar: dice si se puede, y el error de antes se olvida)
  const calentar = () => { const porque = falta(); if (!porque && e.estado !== 'idle') poner({ estado: 'idle', error: '' }); return !porque; };
  const apagar = () => poner({ estado: 'off', error: '' });

  return { calentar, transcribir, apagar, estado, vivo: () => enCurso > 0 };
}

module.exports = { crear, terminosDe, frase, MODELO, MODELOS };
