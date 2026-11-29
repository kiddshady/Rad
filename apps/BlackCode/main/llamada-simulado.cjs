'use strict';
// Un ElevenLabs de mentira para la llamada de voz: hace de su API (la URL
// firmada) y de su WebSocket de agentes, y cuando «oye» algo le pide la
// respuesta al endpoint de custom LLM de BlackCode (main/telefono.cjs), como el
// de verdad. Así se prueba el circuito entero sin salir a internet ni gastar
// minutos: main/llamada.cjs ↔ esto ↔ main/telefono.cjs ↔ el chat.
//
// Lo usan tools/test-blackcode-llamada.mjs (con node pelado) y el humo (por
// `llamada:simular`). Node no trae un servidor de WebSocket: el saludo y los
// cuadros de texto van escritos acá, lo justo para este protocolo.

const http = require('node:http');
const crypto = require('node:crypto');
const { pedir } = require('./telefono-simulado.cjs');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// ---------- Cuadros de WebSocket (RFC 6455), solo texto ----------
function cuadro(texto, opcode = 1) {
  const datos = Buffer.from(texto);
  const n = datos.length;
  const cabeza = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([cabeza, datos]);
}
/** Lee los cuadros completos de un buffer. → { cuadros: [{ opcode, datos }], resto } */
function leerCuadros(buf) {
  const cuadros = [];
  let i = 0;
  while (buf.length - i >= 2) {
    const opcode = buf[i] & 0x0f;
    const conMascara = (buf[i + 1] & 0x80) !== 0;
    let n = buf[i + 1] & 0x7f;
    let p = i + 2;
    if (n === 126) { if (buf.length < p + 2) break; n = buf.readUInt16BE(p); p += 2; } else if (n === 127) { if (buf.length < p + 8) break; n = Number(buf.readBigUInt64BE(p)); p += 8; }
    const mascara = conMascara ? buf.subarray(p, p + 4) : null;
    if (conMascara) p += 4;
    if (buf.length < p + n) break;
    const datos = Buffer.from(buf.subarray(p, p + n));
    if (mascara) for (let k = 0; k < datos.length; k++) datos[k] ^= mascara[k & 3];
    cuadros.push({ opcode, datos });
    i = p + n;
  }
  return { cuadros, resto: buf.subarray(i) };
}

/** Un tono corto, como si fuera la voz: PCM de 16 bits a 16 kHz. */
function tono(ms = 120) {
  const n = Math.round(16 * ms);
  const b = Buffer.alloc(n * 2);
  for (let k = 0; k < n; k++) b.writeInt16LE(Math.round(Math.sin(k / 6) * 6000), k * 2);
  return b.toString('base64');
}

/**
 * @param {object} o
 * @param {string} o.llave     la llave de ElevenLabs que acepta
 * @param {string} o.agente    el id del agente que conoce
 * @param {Function} o.endpoint () → { base, llave }: el custom LLM de BlackCode
 */
function crear({ llave, agente, endpoint, cierreDoble = false }) {
  const firmas = new Set();
  const e = { agenteUrl: '', pedidosUrl: 0, conexiones: 0, abiertas: 0, extra: null, audioBytes: 0, cuadrosAudio: 0, pongs: 0, inicio: null, ultimo: null, charla: [], cerradas: [] };
  let sock = null;
  let serie = 0;
  let puerto = 0;

  const mandar = (obj) => { if (sock && !sock.destroyed) sock.write(cuadro(JSON.stringify(obj))); };
  // (un cierre por conexión, como un servidor de verdad: si el que cerró fue
  // este lado, al eco del cliente no se le contesta con otro cierre. Con ese
  // cuadro de más, el WebSocket de Node no avisaba nunca que se había cerrado:
  // costó una tarde en el humo, 29/11/2026)
  const cerrar = (codigo = 1000, motivo = '') => {
    // (`cierreDoble`: el defecto viejo, a propósito, para probar el vigía de llamada.cjs)
    if (!sock || sock.destroyed || (sock._cerrando && !cierreDoble)) return;
    sock._cerrando = true;
    const p = Buffer.alloc(2 + Buffer.byteLength(motivo));
    p.writeUInt16BE(codigo);
    p.write(motivo, 2);
    sock.write(Buffer.concat([Buffer.from([0x88, p.length]), p]));
    e.cerradas.push(codigo);
    const s = sock;
    setTimeout(() => s.destroy(), 50);
  };

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/v1/convai/conversation/get-signed-url') {
      e.pedidosUrl++;
      e.agenteUrl = url.searchParams.get('agent_id');
      // (una llave sin permiso para agentes: así contesta el de verdad, con el porqué adentro)
      if (req.headers['xi-api-key'] === 'sk_sin_permiso') { res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"detail":{"status":"missing_permissions","message":"The API key you used is missing the permission convai_write to execute this operation."}}'); return; }
      if (req.headers['xi-api-key'] !== llave) { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"detail":"invalid api key"}'); return; }
      if (url.searchParams.get('agent_id') !== (typeof agente === 'function' ? agente() : agente)) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"detail":"agent not found"}'); return; }
      const firma = crypto.randomBytes(8).toString('hex');
      firmas.add(firma);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ signed_url: `ws://127.0.0.1:${puerto}/v1/convai/conversation?agent_id=${url.searchParams.get('agent_id')}&conversation_signature=${firma}` }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  srv.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    const firma = url.searchParams.get('conversation_signature');
    if (url.pathname !== '/v1/convai/conversation' || !firmas.has(firma)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    firmas.delete(firma);
    const acepta = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acepta}\r\n\r\n`);
    e.conexiones++;
    e.abiertas++;
    sock = socket;
    const mia = ++serie;
    e.charla = [];
    let resto = Buffer.alloc(0);
    socket.on('data', (d) => {
      const { cuadros, resto: r } = leerCuadros(Buffer.concat([resto, d]));
      resto = r;
      for (const c of cuadros) {
        if (c.opcode === 8) { if (sock === socket) { if (socket._cerrando && !cierreDoble) socket.destroy(); else cerrar(1000); } continue; }
        if (c.opcode !== 1) continue;
        let m;
        try { m = JSON.parse(c.datos.toString('utf8')); } catch { continue; }
        if (m.type === 'conversation_initiation_client_data') {
          e.inicio = m;
          e.extra = m.custom_llm_extra_body ?? null;
          mandar({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: `conv_fake_${mia}`, agent_output_audio_format: 'pcm_16000', user_input_audio_format: 'pcm_16000' } });
          mandar({ type: 'ping', ping_event: { event_id: 1, ping_ms: 20 } });
        } else if (typeof m.user_audio_chunk === 'string') {
          e.cuadrosAudio++;
          e.audioBytes += Buffer.from(m.user_audio_chunk, 'base64').length;
        } else if (m.type === 'pong') {
          e.pongs++;
        }
      }
    });
    socket.on('close', () => { if (sock === socket) sock = null; e.abiertas = Math.max(0, e.abiertas - 1); });
    socket.on('error', () => {});
  });

  /** Lo que el guion le hace hacer a ElevenLabs. */
  async function simular(q = {}) {
    const que = String(q.que ?? '');
    if (que === 'decir') {
      // «oyó» una frase: la transcribe, le pide la respuesta al endpoint y la «dice»
      if (!sock) return { error: 'no call' };
      const texto = String(q.texto ?? '');
      mandar({ type: 'user_transcript', user_transcription_event: { user_transcript: texto, event_id: e.charla.length + 1 } });
      e.charla.push(texto);
      const ep = endpoint();
      const r = await pedir({ base: ep.base, llave: ep.llave, conversacion: e.extra?.conversation_id ?? '', clave: e.extra?.session_key ?? '', charla: e.charla, ...(q.cortarMs ? { cortarMs: q.cortarMs } : {}) });
      e.ultimo = r;
      e.charla.push(r.texto);
      if (r.texto) {
        mandar({ type: 'agent_response', agent_response_event: { agent_response: r.texto, event_id: e.charla.length, response_id: `r${e.charla.length}` } });
        for (let k = 0; k < Math.max(1, Math.min(6, Math.ceil(r.texto.length / 80))); k++) mandar({ type: 'audio', audio_event: { audio_base_64: tono(), event_id: e.charla.length * 10 + k } });
      }
      if (r.toolCalls.some((t) => t.name === 'end_call')) cerrar(1000, 'end_call');
      return r;
    }
    if (que === 'interrumpir') { mandar({ type: 'interruption', interruption_event: { event_id: 99 } }); return { ok: true }; }
    if (que === 'cortar') { cerrar(Number(q.codigo) || 1011, String(q.motivo ?? 'server error')); return { ok: true }; }
    if (que === 'ping') { mandar({ type: 'ping', ping_event: { event_id: Number(q.id) || 7 } }); return { ok: true }; }
    return { ...e, charla: [...e.charla], puerto };
  }

  return {
    escuchar: () => new Promise((r) => srv.listen(0, '127.0.0.1', () => { puerto = srv.address().port; r(`http://127.0.0.1:${puerto}`); })),
    parar: () => new Promise((r) => { if (sock) sock.destroy(); srv.close(() => r()); srv.closeAllConnections?.(); }),
    simular,
    estado: () => simular({}),
  };
}

module.exports = { crear, cuadro, leerCuadros };
