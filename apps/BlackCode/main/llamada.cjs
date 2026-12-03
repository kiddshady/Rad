'use strict';
// La llamada de voz con ElevenLabs Agents, del lado de BlackCode: la conexión.
//
// Es la etapa 2 de Documents\BlackCode-mockups\zac-telefono.md. Fran eligió el
// 29/11/2026 hablar con ElevenLabs por su protocolo de WebSocket desde este
// proceso, en vez de su SDK en la interfaz («WebSocket propio»): no hay que bajar
// nada (el SDK trae LiveKit, unos 21 MB, y pide un empaquetador) y la CSP de la
// interfaz no se toca. Los turnos, las interrupciones, el oído y la voz siguen
// siendo de ElevenLabs; acá solo viaja el audio.
//
// Cómo va una llamada:
//   1. Se pide una URL firmada (`GET /v1/convai/conversation/get-signed-url`,
//      con la llave de ElevenLabs de Settings › Providers): el agente es
//      privado y sin ella no se puede abrir.
//   2. Se abre el WebSocket y lo primero que se manda es
//      `conversation_initiation_client_data`, con el cuerpo extra del custom LLM:
//      el id de la sesión y su clave de un solo uso (main/telefono.cjs). Así cada
//      pedido que ElevenLabs le haga al endpoint de BlackCode trae con qué
//      sesión va.
//   3. ElevenLabs contesta `conversation_initiation_metadata` (el id de su
//      conversación y los formatos de audio). Desde ahí, el micrófono va de a
//      100 ms como `user_audio_chunk` (PCM de 16 bits) y la voz del agente vuelve
//      en eventos `audio`, que la interfaz reproduce (renderer/habla.js).
//   4. `interruption`: le hablaron encima; lo que sonaba se calla en el acto.
//      `ping` se contesta con `pong`. Al colgar (o si ElevenLabs corta, por
//      ejemplo con `end_call`), se cierra el WebSocket.
//
// `crear` no usa Electron (tools/test-blackcode-llamada.mjs lo prueba con node
// pelado contra main/llamada-simulado.cjs).

const API = 'https://api.elevenlabs.io';
const PLAZO_MS = 15000;
const VIGIA_MS = 3000; // lo que puede quedar «cerrándose» una conexión antes de darla por cerrada
const CONECTA_MS = 20000; // lo que puede tardar ElevenLabs en abrir la llamada (de pedirla a la metadata)
const FORMATOS = new Set(['pcm_8000', 'pcm_16000', 'pcm_22050', 'pcm_24000', 'pcm_44100', 'pcm_48000']);
const srDe = (f) => (FORMATOS.has(f) ? Number(f.slice(4)) : 0);

/**
 * @param {object} o
 * @param {Function} o.llave    () → la llave de ElevenLabs, o null
 * @param {Function} o.alEvento (tipo, datos): 'estado' { fase, error }, 'audio' { pcm, sr, turno }, 'callar', 'oido' { texto }, 'dijo' { texto }
 */
function crear({ fetch: f = globalThis.fetch, WebSocket: WS = globalThis.WebSocket, base = API, llave = () => null, alEvento = () => {}, conectaMs = CONECTA_MS } = {}) {
  let ws = null;
  // La que todavía conecta: colgar la contesta. Antes, colgada mientras
  // conectaba, `empezar` no volvía nunca y la PC quedaba «en llamada»
  // (auditoría del 02/12/2026).
  let pendiente = null;
  let serie = 0;     // sube con cada llamada: lo que llega de una vieja no cuenta
  let turno = 0;     // sube con cada interrupción: lo que sonaba se calla y no vuelve
  const e = { fase: 'off', error: '', conversacion: '', entrada: '', salida: '', sesion: '', enviado: 0, recibido: 0 };
  const poner = (cambio) => { Object.assign(e, cambio); try { alEvento('estado', { ...e }); } catch { /* idem */ } };
  const avisar = (tipo, datos) => { try { alEvento(tipo, datos); } catch { /* el que escucha no frena esto */ } };

  /** La URL firmada de una llamada con ese agente (el agente es privado). La
   *  usan la llamada de la PC y la del celu (que se conecta directo con ella).
   *  → { ok, url } o { ok: false, error } con una frase para el usuario. */
  async function urlFirmada({ agente, key = llave() }) {
    if (!key) return { ok: false, error: 'Add your ElevenLabs key in Settings › Providers first.' };
    if (!agente) return { ok: false, error: 'That agent can’t take calls: it has no ElevenLabs agent.' };
    try {
      const r = await f(`${typeof base === 'function' ? base() : base}/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agente)}`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(PLAZO_MS) });
      const cuerpo = await r.json().catch(() => null);
      // (lo que dice ElevenLabs, tal cual: con un 403 es lo único que dice el porqué)
      const dice = String(cuerpo?.detail?.message ?? (typeof cuerpo?.detail === 'string' ? cuerpo.detail : cuerpo?.message ?? '')).trim().slice(0, 300);
      if (r.status === 401) return { ok: false, error: `ElevenLabs rejected the key. Check it in Settings › Providers.${dice ? ` (ElevenLabs: ${dice})` : ''}` };
      if (r.status === 403) return { ok: false, error: `ElevenLabs does not let this key start calls with that agent${dice ? `: ${dice}` : '. The key may belong to another account than the agent, or lack access to Agents'}.` };
      if (r.status === 404 || r.status === 422) return { ok: false, error: `ElevenLabs does not know that agent ID.${dice ? ` (ElevenLabs: ${dice})` : ''}` };
      if (!r.ok || typeof cuerpo?.signed_url !== 'string') return { ok: false, error: `ElevenLabs did not give a call address (${r.status}${dice ? `: ${dice}` : ''}).` };
      return { ok: true, url: cuerpo.signed_url };
    } catch (err) {
      return { ok: false, error: err?.name === 'TimeoutError' ? 'ElevenLabs did not answer in time.' : /fetch failed/.test(String(err?.message)) ? 'No connection to ElevenLabs.' : String(err?.message ?? err) };
    }
  }

  /** Arranca una llamada con ese agente y esa sesión. → { ok } o { ok: false, error } */
  async function empezar({ agente, sesion, clave }) {
    colgar({ silencio: true });
    const mia = ++serie;
    const key = llave();
    if (!key) { poner({ fase: 'error', error: 'Add your ElevenLabs key in Settings › Providers first.' }); return { ok: false, error: e.error }; }
    if (!agente) { poner({ fase: 'error', error: 'That agent can’t take calls: it has no ElevenLabs agent.' }); return { ok: false, error: e.error }; }
    poner({ fase: 'connecting', error: '', conversacion: '', entrada: '', salida: '', sesion, enviado: 0, recibido: 0 });
    const u = await urlFirmada({ agente, key });
    if (mia !== serie) return { ok: false, error: 'superseded' };
    if (!u.ok) { poner({ fase: 'error', error: u.error }); return { ok: false, error: u.error }; }
    const url = u.url;
    return new Promise((resolve) => {
      let abierto = false;
      const sock = new WS(url);
      ws = sock;
      const terminar = (resultado) => { clearTimeout(plazo); if (pendiente === terminar) pendiente = null; resolve(resultado); };
      pendiente = terminar;
      // El plazo: un WebSocket que abre y no manda la metadata (o no abre ni
      // cierra) no deja la llamada en «connecting» para siempre.
      const plazo = setTimeout(() => {
        if (mia !== serie || e.fase !== 'connecting') return;
        serie++;
        if (ws === sock) ws = null;
        try { sock.close(1000); } catch { /* idem */ }
        avisar('callar', {});
        poner({ fase: 'error', error: 'ElevenLabs did not start the call in time.' });
        terminar({ ok: false, error: e.error });
      }, conectaMs);
      plazo.unref?.();
      // El vigía: si la conexión queda cerrándose o cerrada y el aviso de cierre
      // no llega, la llamada termina igual (no se queda «on» para siempre). Pasó
      // con un servidor que contestaba el cierre con otro cierre: el WebSocket
      // de Node no avisaba nunca (29/11/2026).
      let cerrandoDesde = 0;
      const vigia = setInterval(() => {
        if (mia !== serie || ws !== sock) { clearInterval(vigia); return; }
        if (sock.readyState < 2) { cerrandoDesde = 0; return; }
        cerrandoDesde ||= Date.now();
        if (sock.readyState === 3 || Date.now() - cerrandoDesde >= VIGIA_MS) {
          clearInterval(vigia);
          // (sin código: «terminó» a secas, como un cierre sin estado)
          sock.onclose?.({ code: 1005, reason: '' });
        }
      }, 250);
      vigia.unref?.();
      sock.onopen = () => {
        if (mia !== serie) { try { sock.close(1000); } catch { /* idem */ } return; }
        abierto = true;
        sock.send(JSON.stringify({ type: 'conversation_initiation_client_data', custom_llm_extra_body: { conversation_id: sesion, session_key: clave } }));
      };
      sock.onmessage = (ev) => {
        if (mia !== serie) return;
        let m;
        try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
        if (m.type === 'conversation_initiation_metadata') {
          const d = m.conversation_initiation_metadata_event ?? {};
          const entrada = String(d.user_input_audio_format ?? '');
          if (entrada && entrada !== 'pcm_16000') {
            // (el micrófono va a 16 kHz: otro formato habría que remuestrearlo)
            poner({ fase: 'error', error: `The agent expects ${entrada} from the microphone; set it to PCM 16000 Hz in ElevenLabs.` });
            try { sock.close(1000); } catch { /* idem */ }
            terminar({ ok: false, error: e.error });
            return;
          }
          poner({ fase: 'on', conversacion: String(d.conversation_id ?? ''), entrada: entrada || 'pcm_16000', salida: String(d.agent_output_audio_format ?? 'pcm_16000') });
          terminar({ ok: true });
        } else if (m.type === 'audio') {
          const a = m.audio_event ?? {};
          if (typeof a.audio_base_64 === 'string' && a.audio_base_64) {
            e.recibido++;
            avisar('audio', { pcm: a.audio_base_64, sr: srDe(e.salida) || 16000, turno: `llamada-${mia}-${turno}` });
          }
        } else if (m.type === 'interruption') {
          turno++;
          avisar('callar', {});
        } else if (m.type === 'ping') {
          const id = m.ping_event?.event_id;
          if (id !== undefined) { try { sock.send(JSON.stringify({ type: 'pong', event_id: id })); } catch { /* idem */ } }
        } else if (m.type === 'user_transcript') {
          avisar('oido', { texto: String(m.user_transcription_event?.user_transcript ?? '') });
        } else if (m.type === 'agent_response') {
          avisar('dijo', { texto: String(m.agent_response_event?.agent_response ?? '') });
        } else if (m.type === 'client_error') {
          poner({ error: String(m.error_event?.message ?? 'ElevenLabs reported an error.') });
        }
      };
      sock.onerror = () => {};
      let cerrado = false;
      sock.onclose = (ev) => {
        // (una vez: el vigía y el aviso de verdad pueden llegar los dos)
        if (cerrado) return;
        cerrado = true;
        clearInterval(vigia);
        if (ws === sock) ws = null;
        if (mia !== serie) return;
        avisar('callar', {});
        if (!abierto || e.fase === 'connecting') {
          poner({ fase: 'error', error: e.error || `The call could not start (${ev?.code ?? 'closed'}${ev?.reason ? `: ${ev.reason}` : ''}).` });
          terminar({ ok: false, error: e.error });
          return;
        }
        poner({ fase: 'off', error: ev?.code && ev.code !== 1000 && ev.code !== 1005 && !e.error ? `The call ended (${ev.code}${ev.reason ? `: ${ev.reason}` : ''}).` : e.error });
      };
    });
  }

  /** 100 ms de micrófono (PCM de 16 bits a 16 kHz). */
  function audio(pcm) {
    if (!ws || e.fase !== 'on' || ws.readyState !== 1) return false;
    const buf = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
    if (!buf.length) return false;
    ws.send(JSON.stringify({ user_audio_chunk: buf.toString('base64') }));
    e.enviado++;
    return true;
  }

  function colgar({ silencio = false } = {}) {
    serie++;
    const p = pendiente;
    pendiente = null;
    const sock = ws;
    ws = null;
    if (sock) { try { sock.close(1000); } catch { /* ya */ } }
    if (sock || e.fase !== 'off') { avisar('callar', {}); if (!silencio || e.fase !== 'off') poner({ fase: 'off', error: '' }); }
    p?.({ ok: false, error: 'The call was ended before it started.' });
  }

  return { empezar, urlFirmada, audio, colgar, estado: () => ({ ...e }) };
}

module.exports = { crear, API };
