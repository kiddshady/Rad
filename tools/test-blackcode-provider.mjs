// Test del proveedor de Anthropic de BlackCode (apps/BlackCode/main/anthropic.cjs),
// con node pelado y SIN tocar la API: levanta un servidor local que habla el
// mismo protocolo (eventos SSE de /v1/messages) y le apunta el SDK. No gasta
// un token; lo que prueba es el uso que BlackCode hace del SDK: qué manda, cómo
// lee el streaming, cómo frena y qué dice cuando algo falla.
// Uso: node tools/test-blackcode-provider.mjs

import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// No es una llave: es un texto con su forma.
const KEY = 'sk-ant-api03-prueba-del-proveedor-no-es-una-llave';
const TROZOS = ['Hola', ', soy ', 'una respuesta ', 'de mentira', '.'];

// Lo que el servidor hace con el próximo pedido, y lo que recibió.
let mode = 'ok';
const seen = [];
// Los próximos `fallarVeces` pedidos a /v1/messages fallan como dice `modoFallo`.
let fallarVeces = 0;
let modoFallo = '';

const sse = (res, type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);

// Venice habla el protocolo de OpenAI: pedazos con choices[0].delta y un
// [DONE] al final.
const VENICE_MODELOS = {
  object: 'list',
  type: 'text',
  data: [
    { id: 'zeta-9', type: 'text', model_spec: { name: 'Zeta 9', privacy: 'anonymized', availableContextTokens: 1000000, traits: [] } },
    { id: 'alfa-2', type: 'text', model_spec: { name: 'Alfa 2', privacy: 'private', availableContextTokens: 128000, traits: ['most_intelligent'] } },
    { id: 'alfa-10', type: 'text', model_spec: { name: 'Alfa 10', privacy: 'private', availableContextTokens: 256000, traits: [] } },
    { id: 'apagado', type: 'text', model_spec: { name: 'Apagado', privacy: 'private', offline: true } },
    { id: 'pintor', type: 'image', model_spec: { name: 'Pintor', privacy: 'private' } },
  ],
};
async function venice(req, res, json) {
  if (req.url.startsWith('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(VENICE_MODELOS));
    return;
  }
  const fallo = { 401: 'Authentication failed', 402: 'Insufficient balance', 400: 'Invalid model', 413: 'Request entity too large' }[mode];
  if (fallo) {
    res.writeHead(Number(mode), { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: fallo }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  const pedazo = (delta, finish = null) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: json.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  res.write(pedazo({ role: 'assistant', content: '' }));
  res.write(pedazo({ reasoning_content: 'a ver…' }));
  res.write(pedazo({ reasoning_content: ' ya está' }));
  for (const t of TROZOS) {
    if (res.destroyed) return;
    // Cada evento sale partido en dos escrituras, como puede llegar por la red.
    const entero = pedazo({ content: t });
    res.write(entero.slice(0, 17));
    await sleep(mode === 'lento' ? 150 : 3);
    res.write(entero.slice(17));
  }
  // (se corta sin `finish_reason` ni `[DONE]`)
  if (mode === 'cortado') { res.end(); return; }
  if (mode === 'roto') {
    res.write(`data: ${JSON.stringify({ error: 'se cayó el modelo' })}\n\n`);
    res.end();
    return;
  }
  res.write(pedazo({}, mode === 'largo' ? 'length' : mode === 'rechazo' ? 'content_filter' : 'stop'));
  res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', choices: [], usage: { prompt_tokens: 21, completion_tokens: 8, total_tokens: 29 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

// OpenRouter, bajo /or: también el protocolo de OpenAI, pero lo que piensa
// llega en `delta.reasoning`, manda comentarios SSE mientras espera, y tiene
// /models (sin llave), /key y /credits.
const OR_MODELOS = {
  data: [
    { id: 'viejo/uno', name: 'Viejo: Uno', created: 100, context_length: 32000, pricing: { prompt: '0.000001', completion: '0.000002' }, supported_parameters: ['tools'], top_provider: { context_length: 32000, max_completion_tokens: 4096 }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
    { id: 'z-ai/glm-5.4', name: 'Z.ai: GLM 5.4', created: 300, context_length: 1048576, pricing: { prompt: '0.0000014', completion: '0.0000044' }, supported_parameters: ['tools', 'reasoning'], top_provider: { context_length: 1048576, max_completion_tokens: 943718 }, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } },
    { id: 'z-ai/glm-5.4:batch', name: 'Z.ai: GLM 5.4 (batch)', created: 300, context_length: 1048576, pricing: { prompt: '0.0000007', completion: '0.0000022' }, supported_parameters: ['tools'], architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
    { id: 'gratis/flint:free', name: 'Gratis: Flint (free)', created: 200, context_length: 262144, pricing: { prompt: '0', completion: '0' }, supported_parameters: [], architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
    { id: 'openrouter/auto', name: 'Auto Router', created: 250, context_length: 2000000, pricing: { prompt: '-1', completion: '-1' }, supported_parameters: ['tools'], architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
    { id: 'pintor/imagen', name: 'Pintor: Imagen', created: 400, context_length: 8000, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['image'] } },
  ],
};
async function openrouter(req, res, json) {
  const url = req.url.slice(3);
  const auth = req.headers.authorization;
  const jsonDe = (status, cuerpo) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(cuerpo)); };
  if (url.startsWith('/models')) { jsonDe(200, OR_MODELOS); return; }
  if (url.startsWith('/key')) { auth === `Bearer ${KEY_OR}` ? jsonDe(200, { data: { label: 'x', usage: 1 } }) : jsonDe(401, { error: { code: 401, message: 'No auth credentials found' } }); return; }
  if (url.startsWith('/credits')) { jsonDe(200, { data: { total_credits: 10, total_usage: 2.5 } }); return; }
  const fallo = { 401: 'User not found.', 402: 'Insufficient credits', 503: 'No endpoints found', 400: 'z-ai/nada is not a valid model ID' }[mode];
  if (fallo) { jsonDe(Number(mode), { error: { code: Number(mode), message: fallo } }); return; }
  // Los 402 con saldo: lo retenido por los pedidos recién hechos (pasajero, con
  // su Retry-After), el pedido que solo no entra, y el límite propio de la llave.
  const credito = {
    '402-vuelo': [402, { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget' }, 'Insufficient credits'],
    '402-caro': [402, { reason: 'weight_exceeds_budget', limit_source: 'openrouter_credits' }, 'This request requires more credits, or fewer max_tokens.'],
    '403-llave': [403, { limit_source: 'openrouter_key_limit' }, 'Key limit exceeded'],
  }[mode];
  if (credito) {
    res.writeHead(credito[0], { 'content-type': 'application/json', ...(mode === '402-vuelo' ? { 'retry-after': '3' } : {}) });
    res.end(JSON.stringify({ error: { code: credito[0], message: credito[2], metadata: credito[1] } }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const pedazo = (delta, finish = null) => `data: ${JSON.stringify({ id: 'g1', model: json.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  res.write(': OPENROUTER PROCESSING\n\n');
  res.write(pedazo({ role: 'assistant', content: '', reasoning: 'pienso' }));
  res.write(pedazo({ reasoning: ' un poco', reasoning_details: [{ type: 'reasoning.text', text: 'pienso un poco' }] }));
  for (const t of TROZOS) { res.write(pedazo({ content: t })); await sleep(mode === 'lento' ? 150 : 3); }
  if (mode === 'roto') { res.write(`data: ${JSON.stringify({ error: { code: 502, message: 'Provider returned error' }, choices: [{ index: 0, delta: {}, finish_reason: 'error' }] })}\n\n`); res.end(); return; }
  res.write(pedazo({}, 'stop'));
  res.write(`data: ${JSON.stringify({ id: 'g1', choices: [], usage: { prompt_tokens: 30, completion_tokens: 6 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

// Ollama Cloud, bajo /ol: el protocolo de OpenAI en /v1, y su API propia en
// /api: /api/tags (la lista, sin llave), /api/show (el detalle de un modelo) y
// /api/balance (con la llave: así se comprueba).
const OL_TAGS = {
  models: [
    { name: 'viejo:7b', model: 'viejo:7b', modified_at: '2026-01-02T00:00:00Z', capabilities: ['completion'] },
    { name: 'glm-5.4', model: 'glm-5.4', modified_at: '2026-11-20T00:00:00Z', capabilities: ['completion', 'tools', 'thinking', 'vision'] },
    { name: 'clasificador:27b', model: 'clasificador:27b', modified_at: '2026-12-01T00:00:00Z', capabilities: ['decision', 'vision'] },
    { name: 'gemma4:31b', model: 'gemma4:31b', modified_at: '2026-10-01T00:00:00Z', capabilities: ['completion', 'vision', 'thinking'] },
    { name: 'kimi-k3.1-pro', model: 'kimi-k3.1-pro', modified_at: '2026-11-25T00:00:00Z', capabilities: ['completion', 'tools', 'thinking'] },
  ],
};
const OL_SHOW = {
  'glm-5.4': { model_info: { 'glm5.context_length': 1048576 }, thinking: { values: ['low', 'high', 'max'], default: 'max' } },
  'kimi-k3.1-pro': { model_info: { '.context_length': 262144 }, thinking: { values: [false, 'low', 'medium', 'high', 'max'] } },
  'gemma4:31b': { model_info: { 'gemma4.context_length': 262144 }, thinking: { values: [false, true], default: false } },
};
async function ollama(req, res, json) {
  const url = req.url.slice(3);
  const auth = req.headers.authorization;
  const jsonDe = (status, cuerpo) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(cuerpo)); };
  if (url.startsWith('/api/tags')) { jsonDe(200, OL_TAGS); return; }
  if (url.startsWith('/api/show')) { const d = OL_SHOW[json.model]; d ? jsonDe(200, d) : jsonDe(404, { error: `model '${json.model}' not found` }); return; }
  if (url.startsWith('/api/balance')) { auth === `Bearer ${KEY_OL}` ? jsonDe(200, { balance: 0 }) : jsonDe(401, { error: 'invalid credentials' }); return; }
  if (!url.startsWith('/v1/chat/completions')) { jsonDe(404, { error: 'not found' }); return; }
  if (mode === '401') { jsonDe(401, { error: { message: 'Unauthorized', type: 'api_error', param: null, code: null } }); return; }
  if (mode === '429') { jsonDe(429, { error: 'you (kidd) have reached your session usage limit' }); return; }
  if (mode === '502') { jsonDe(502, { error: 'cloud model unreachable' }); return; }
  if (mode === '400') { jsonDe(400, { error: { message: 'invalid reasoning_effort', type: 'invalid_request_error' } }); return; }
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const pedazo = (delta, finish = null) => `data: ${JSON.stringify({ id: 'chatcmpl-1', object: 'chat.completion.chunk', model: json.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  res.write(pedazo({ role: 'assistant', content: '', reasoning: 'pienso' }));
  res.write(pedazo({ role: 'assistant', content: '', reasoning: ' un poco' }));
  for (const t of TROZOS) { res.write(pedazo({ role: 'assistant', content: t })); await sleep(mode === 'lento' ? 150 : 3); }
  res.write(pedazo({ role: 'assistant', content: '' }, 'stop'));
  res.write(`data: ${JSON.stringify({ id: 'chatcmpl-1', choices: [], usage: { prompt_tokens: 40, completion_tokens: 7, total_tokens: 47 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

// GET /v1/models: el pedido gratis con el que se comprueba una llave.
const SIN_WORKSPACE = 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use. Add the header, or use an API key that is scoped to a workspace.';
// La lista como la da la API: del más nuevo al más viejo, con las líneas
// mezcladas. Los tres primeros no existen: son «los que salgan mañana».
const conEsfuerzo = (si) => ({ effort: { supported: si, low: { supported: si }, medium: { supported: si }, high: { supported: si }, max: { supported: si }, xhigh: null } });
const deLista = (id, line, extra = {}) => ({ id, type: 'model', display_name: id.replace('claude-', 'Claude '), line, lifecycle: 'active', created_at: '1970-01-01T00:00:00Z', max_tokens: 128000, max_input_tokens: 1000000, capabilities: conEsfuerzo(true), allowed_fallback_models: ['claude-opus-4-8'], ...extra });
const LISTA_ANTHROPIC = [
  deLista('claude-fable-9', 'fable'),
  deLista('claude-nuevalinea-1', null, { allowed_fallback_models: [], max_tokens: 32000 }),
  deLista('claude-opus-9', 'opus'),
  deLista('claude-sonnet-5-6', 'sonnet'),
  deLista('claude-opus-5-6', 'opus'),
  deLista('claude-haiku-5-5', 'haiku', { allowed_fallback_models: [] }),
  deLista('claude-opus-de-salida', 'opus', { lifecycle: 'deprecated' }),
  deLista('claude-haiku-sin-esfuerzo', 'haiku', { capabilities: conEsfuerzo(false) }),
];
function modelosDeAnthropic(res) {
  const fallos = {
    401: ['authentication_error', 'invalid x-api-key'],
    400: ['invalid_request_error', SIN_WORKSPACE],
    403: ['permission_error', 'Your API key does not have permission to use the specified resource.'],
    500: ['api_error', 'Internal server error'],
  };
  const fallo = fallos[mode];
  if (fallo) {
    res.writeHead(Number(mode), { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type: fallo[0], message: fallo[1] } }));
    return;
  }
  if (mode === 'lista') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: LISTA_ANTHROPIC, has_more: false, first_id: LISTA_ANTHROPIC[0].id, last_id: LISTA_ANTHROPIC.at(-1).id }));
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ data: [{ id: 'claude-opus-5-5', type: 'model', display_name: 'Claude Opus 5.5', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: 'claude-opus-5-5', last_id: 'claude-opus-5-5' }));
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    const json = JSON.parse(body || '{}');
    seen.push({ url: req.url, headers: req.headers, body: json });
    if (req.url.startsWith('/v1/models')) { modelosDeAnthropic(res); return; }
    if (req.url.startsWith('/or/')) { openrouter(req, res, json); return; }
    if (req.url.startsWith('/ol/')) { ollama(req, res, json); return; }
    if (!req.url.startsWith('/v1/messages')) { venice(req, res, json); return; }
    if (mode === '401') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
      return;
    }
    if (mode === '400') {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'API key is not scoped to a workspace' } }));
      return;
    }
    if (fallarVeces > 0) {
      fallarVeces--;
      if (modoFallo === '413') {
        res.writeHead(413, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'request_too_large', message: 'Request exceeds the maximum allowed number of bytes.' } }));
        return;
      }
      if (modoFallo === '400img') {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'messages.0.content.0.image.source.base64: image exceeds 5 MB maximum' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      sse(res, 'message_start', { message: { id: 'msg_prueba', type: 'message', role: 'assistant', model: json.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 0 } } });
      if (modoFallo === 'sobrecarga') {
        res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })}\n\n`);
        res.end();
        return;
      }
      // la conexión se corta: antes de escribir nada, o con un pedazo de texto ya mostrado
      sse(res, 'content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      if (modoFallo === 'corte-con-texto') sse(res, 'content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Hola' } });
      await sleep(30);
      res.socket.destroy();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const usage = { input_tokens: 12, output_tokens: 0 };
    sse(res, 'message_start', { message: { id: 'msg_prueba', type: 'message', role: 'assistant', model: json.model, content: [], stop_reason: null, stop_sequence: null, usage } });
    // Primero piensa (con el texto vacío, como llega por defecto) y después escribe.
    sse(res, 'content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    sse(res, 'content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'firma' } });
    sse(res, 'content_block_stop', { index: 0 });
    sse(res, 'content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
    for (const t of TROZOS) {
      if (res.destroyed) return;
      sse(res, 'content_block_delta', { index: 1, delta: { type: 'text_delta', text: t } });
      await sleep(mode === 'lento' ? 150 : 5);
    }
    sse(res, 'content_block_stop', { index: 1 });
    const stop = mode === 'rechazo' ? 'refusal' : mode === 'largo' ? 'max_tokens' : mode === 'ventana' ? 'model_context_window_exceeded' : 'end_turn';
    sse(res, 'message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } });
    sse(res, 'message_stop', {});
    res.end();
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
// El SDK toma la dirección del entorno: hay que ponerla antes de cargarlo.
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.VENICE_BASE_URL = `http://127.0.0.1:${server.address().port}`;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
const { responder, comprobar, modelos, recordar, MODELOS, MODELO_INICIAL } = require(path.join(ROOT, 'apps', 'BlackCode', 'main', 'anthropic.cjs'));
const deVenice = require(path.join(ROOT, 'apps', 'BlackCode', 'main', 'venice.cjs'));
const KEY_VENICE = 'venice-prueba-del-proveedor-no-es-una-llave';
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${server.address().port}/or`;
const deOpenRouter = require(path.join(ROOT, 'apps', 'BlackCode', 'main', 'openrouter.cjs'));
const KEY_OR = 'sk-or-v1-prueba-del-proveedor-no-es-una-llave';
// una OLLAMA_BASE_URL ajena (Open WebUI y compañía) no tiene que desviar nada
process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:9';
process.env.BLACKCODE_OLLAMA_URL = `http://127.0.0.1:${server.address().port}/ol`;
const deOllama = require(path.join(ROOT, 'apps', 'BlackCode', 'main', 'ollama.cjs'));
const KEY_OL = 'ollama-prueba-del-proveedor-no-es-una-llave';

const pedido = (modelo, extra = {}) => ({
  modelo,
  instrucciones: 'Sos de prueba.',
  mensajes: [{ rol: 'user', texto: 'hola' }, { rol: 'assistant', texto: 'buenas' }, { rol: 'user', texto: 'seguí' }],
  ...extra,
});
const correr = async (p, { abortAfter, con = responder, key = KEY, sesion = null } = {}) => {
  const control = new AbortController();
  const textos = [];
  let pensando = 0;
  if (abortAfter) setTimeout(() => control.abort(), abortAfter);
  try {
    const fin = await con(p, { key, signal: control.signal, onTexto: (t) => textos.push(t), onPensando: () => { pensando++; }, ...(sesion ? { sesion } : {}) });
    return { fin, textos, pensando };
  } catch (err) {
    return { err, textos, pensando };
  }
};

// 1. Un pedido normal a Opus 5.5: el texto llega en orden y de a pedazos, se
//    avisa que está pensando, y el pedido lleva lo que tiene que llevar (y
//    nada de lo que estos modelos rechazan).
{
  mode = 'ok';
  const r = await correr(pedido('claude-opus-5-5'));
  const req = seen.at(-1);
  check(!r.err, `normal: falló: ${r.err?.message}`);
  check(r.textos.join('|') === TROZOS.join('|'), `normal: el texto llegó como ${JSON.stringify(r.textos)}`);
  check(r.pensando === 1, `normal: avisó que piensa ${r.pensando} veces`);
  check(r.fin?.motivo === 'fin' && r.fin?.modelo === 'claude-opus-5-5', `normal: terminó con ${JSON.stringify(r.fin)}`);
  check(r.fin?.uso?.entrada === 12 && r.fin?.uso?.salida === 9, `normal: el uso dice ${JSON.stringify(r.fin?.uso)}`);
  const b = req.body;
  check(b.model === 'claude-opus-5-5' && b.stream === true, 'normal: el pedido no es un streaming a ese modelo');
  check(b.system === 'Sos de prueba.', `normal: las instrucciones viajaron como ${JSON.stringify(b.system)}`);
  // (lo del usuario va en bloques, y el último lleva la marca del caché: ver marcarCache en anthropic.cjs)
  check(JSON.stringify(b.messages) === JSON.stringify([{ role: 'user', content: [{ type: 'text', text: 'hola' }] }, { role: 'assistant', content: 'buenas' }, { role: 'user', content: [{ type: 'text', text: 'seguí', cache_control: { type: 'ephemeral' } }] }]), `normal: los mensajes viajaron como ${JSON.stringify(b.messages)}`);
  check(b.output_config?.effort === 'medium', `normal: el esfuerzo viajó como ${JSON.stringify(b.output_config)}`);
  check(b.max_tokens >= 16000, `normal: max_tokens es ${b.max_tokens}`);
  check(b.fallbacks === 'default' && String(req.headers['anthropic-beta']).includes('server-side-fallback-2026-07-01'), `normal: sin respaldo ante un rechazo (fallbacks ${JSON.stringify(b.fallbacks)}, beta ${req.headers['anthropic-beta']})`);
  check(b.cache_control?.type === 'ephemeral', 'normal: el pedido no pide caché');
  for (const no of ['temperature', 'top_p', 'top_k', 'thinking', 'tools', 'tool_choice', 'betas']) check(!(no in b), `normal: el cuerpo del pedido lleva ${no}`);
  // Según la versión del SDK, la llave va en x-api-key o en Authorization.
  check(req.headers['x-api-key'] === KEY || req.headers.authorization === `Bearer ${KEY}`, 'normal: la llave no viajó en la cabecera de autenticación');
  check(!req.url.includes(KEY) && !JSON.stringify(b).includes(KEY), 'normal: la llave viajó en la dirección o en el cuerpo');
}

// 2. Haiku 5.5 no tiene respaldo: no lo pide. Y sin instrucciones no manda system.
{
  mode = 'ok';
  const r = await correr(pedido('claude-haiku-5-5', { instrucciones: '' }));
  const req = seen.at(-1);
  check(!r.err && r.fin?.motivo === 'fin', `haiku: ${r.err?.message ?? JSON.stringify(r.fin)}`);
  check(!('fallbacks' in req.body) && !String(req.headers['anthropic-beta'] ?? '').includes('fallback'), 'haiku: pidió un respaldo que ese modelo no tiene');
  check(!('system' in req.body), 'haiku: mandó un system vacío');
}

// 3. Cada modelo de la lista lleva su esfuerzo, y el inicial está en la lista.
{
  check(MODELOS.some((m) => m.id === MODELO_INICIAL), 'modelos: el inicial no está en la lista');
  // (25/12/2026: faltaban los 5.6. Los 5.5 siguen: hay agentes que los usan)
  for (const id of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5']) {
    check(MODELOS.some((m) => m.id === id), `modelos: falta ${id} en la lista`);
  }
  mode = 'ok';
  for (const m of MODELOS) {
    await correr(pedido(m.id));
    check(seen.at(-1).body.output_config?.effort === m.esfuerzo, `modelos: ${m.id} viajó con esfuerzo ${seen.at(-1).body.output_config?.effort}, no ${m.esfuerzo}`);
  }
}

// 3b. La lista de la API (1.63.0): un modelo que la app no conoce aparece solo,
//     y su pedido se arma con lo que la API dice de él.
{
  // antes de la lista, un modelo desconocido no pide un respaldo que quizás no tiene
  mode = 'ok';
  await correr(pedido('claude-nuevalinea-1'));
  check(!('fallbacks' in seen.at(-1).body), 'lista: un modelo desconocido pidió respaldo a ciegas');

  mode = 'lista';
  const r = await modelos({ key: KEY, signal: AbortSignal.timeout(5000) });
  const req = seen.at(-1);
  check(req.url.startsWith('/v1/models') && String(req.headers['anthropic-beta']).includes('server-side-fallback'), `lista: pidió ${req.url} con beta ${req.headers['anthropic-beta']}`);
  const ids = r.lista.map((m) => m.id).join();
  check(ids === 'claude-opus-9,claude-sonnet-5-6,claude-haiku-5-5,claude-fable-9,claude-nuevalinea-1,claude-opus-5-6', `lista: quedó ${ids}`);
  check(r.inicial === 'claude-opus-9', `lista: el inicial es ${r.inicial}, no el Opus más nuevo`);
  const de = (id) => r.lista.find((m) => m.id === id);
  check(de('claude-opus-9')?.nota === 'the most capable of the Opus line' && de('claude-opus-5-6')?.nota === 'an earlier Opus', `lista: las notas de los Opus son «${de('claude-opus-9')?.nota}» y «${de('claude-opus-5-6')?.nota}»`);

  recordar(r.lista);
  mode = 'ok';
  await correr(pedido('claude-fable-9'));
  const f = seen.at(-1).body;
  check(f.output_config?.effort === 'high' && f.fallbacks === 'default' && f.max_tokens === 64000, `lista: fable-9 viajó con ${JSON.stringify([f.output_config, f.fallbacks, f.max_tokens])}`);
  await correr(pedido('claude-nuevalinea-1'));
  const n = seen.at(-1).body;
  check(n.output_config?.effort === 'medium' && !('fallbacks' in n) && n.max_tokens === 32000, `lista: nuevalinea-1 viajó con ${JSON.stringify([n.output_config, n.fallbacks, n.max_tokens])}`);

  mode = '401';
  const e = await modelos({ key: KEY, signal: AbortSignal.timeout(5000) }).then(() => null, (err) => err);
  check(e && !String(e.message).includes(KEY), 'lista: una llave rechazada no dio error, o el error trae la llave');
}

// 4. Frenar a mitad de camino: termina como «frenado», con lo que había
//    llegado, y no como un error.
{
  mode = 'lento';
  const r = await correr(pedido('claude-opus-5-5'), { abortAfter: 240 });
  check(!r.err, `frenar: salió como error: ${r.err?.message}`);
  check(r.fin?.motivo === 'frenado', `frenar: terminó con ${JSON.stringify(r.fin)}`);
  check(r.textos.length >= 1 && r.textos.length < TROZOS.length, `frenar: llegaron ${r.textos.length} de ${TROZOS.length} pedazos`);
}

// 5. Un rechazo y un corte por largo no se dan por una respuesta completa.
{
  mode = 'rechazo';
  check((await correr(pedido('claude-opus-5-5'))).fin?.motivo === 'rechazo', 'rechazo: no se marcó como rechazo');
  mode = 'largo';
  check((await correr(pedido('claude-opus-5-5'))).fin?.motivo === 'largo', 'largo: no se marcó como cortado por largo');
  // (DAT-2: llenarse la ventana de contexto también la deja a medias)
  mode = 'ventana';
  check((await correr(pedido('claude-opus-5-5'))).fin?.motivo === 'largo', 'ventana: una respuesta cortada por la ventana de contexto quedó como completa');
}

// 6. Los errores, en una frase que se entienda y sin la llave adentro.
{
  mode = '401';
  const a = await correr(pedido('claude-opus-5-5'));
  check(a.err?.message.startsWith('The key is invalid'), `401: el error dice «${a.err?.message}»`);
  mode = '400';
  const b = await correr(pedido('claude-opus-5-5'));
  check(b.err?.message.startsWith('The API rejected the request') && b.err.message.includes('not scoped to a workspace'), `400: el error dice «${b.err?.message}»`);
  check(![a.err?.message, b.err?.message].some((m) => m?.includes(KEY)), 'errores: el mensaje trae la llave');
}

// 6b. Comprobar una llave: se le pregunta a la API con un pedido que no gasta
//     nada (listar un modelo), y lo que decide es lo que la API contesta, no
//     cómo empieza la llave. Una llave «de usuario» que la API acepta, sirve.
{
  mode = 'ok';
  const antes = seen.length;
  for (const key of [KEY, 'sk-ant-usr01-prueba-del-proveedor-no-es-una-llave', 'cualquier-cosa-que-la-api-acepte-0000']) {
    const r = await comprobar(key);
    check(r.fase === 'aceptada', `comprobar: una llave que la API acepta (${key.slice(0, 10)}…) salió ${JSON.stringify(r)}`);
  }
  const pedidos = seen.slice(antes);
  check(pedidos.every((p) => p.url.startsWith('/v1/models') && p.url.includes('limit=1')), `comprobar: pidió ${pedidos.map((p) => p.url).join(', ')}`);
  check(!seen.slice(antes).some((p) => p.url.startsWith('/v1/messages')), 'comprobar: mandó un mensaje (eso gasta créditos)');

  mode = '401';
  const a = await comprobar(KEY);
  check(a.fase === 'rechazada' && a.motivo === 'invalida', `comprobar 401: ${JSON.stringify(a)}`);
  mode = '400';
  const b = await comprobar(KEY);
  check(b.fase === 'rechazada' && b.motivo === 'sin-workspace' && b.detalle === SIN_WORKSPACE, `comprobar 400: ${JSON.stringify(b)}`);
  mode = '403';
  const c = await comprobar(KEY);
  check(c.fase === 'rechazada' && c.motivo === 'sin-permiso', `comprobar 403: ${JSON.stringify(c)}`);
  // Que la API ande mal no es un rechazo de la llave, y no se reintenta solo.
  mode = '500';
  const veces = seen.length;
  const d = await comprobar(KEY);
  check(d.fase === 'sin-comprobar' && d.motivo === 'servicio', `comprobar 500: ${JSON.stringify(d)}`);
  check(seen.length - veces === 1, `comprobar 500: hizo ${seen.length - veces} pedidos`);
  check(![a, b, c, d].some((x) => JSON.stringify(x).includes(KEY)), 'comprobar: el resultado trae la llave');
}

// ---------- Venice ----------
const aVenice ={ con: deVenice.responder, key: KEY_VENICE };

// 7. Un pedido normal a Venice: el texto llega en orden aunque los eventos
//    vengan partidos, lo que el modelo piensa no se mezcla con la respuesta,
//    y el pedido apaga el system prompt de Venice.
{
  mode = 'ok';
  const r = await correr(pedido('alfa-2'), aVenice);
  const req = seen.at(-1);
  check(!r.err, `venice: falló: ${r.err?.message}`);
  check(r.textos.join('|') === TROZOS.join('|'), `venice: el texto llegó como ${JSON.stringify(r.textos)}`);
  check(r.pensando === 1, `venice: avisó que piensa ${r.pensando} veces`);
  check(r.fin?.motivo === 'fin' && r.fin?.uso?.entrada === 21 && r.fin?.uso?.salida === 8, `venice: terminó con ${JSON.stringify(r.fin)}`);
  const b = req.body;
  check(req.url === '/chat/completions' && b.model === 'alfa-2' && b.stream === true, `venice: el pedido fue a ${req.url} con ${b.model}`);
  check(JSON.stringify(b.messages) === JSON.stringify([{ role: 'system', content: 'Sos de prueba.' }, { role: 'user', content: 'hola' }, { role: 'assistant', content: 'buenas' }, { role: 'user', content: 'seguí' }]), `venice: los mensajes viajaron como ${JSON.stringify(b.messages)}`);
  check(b.venice_parameters?.include_venice_system_prompt === false, 'venice: no apagó el system prompt de Venice');
  check(b.venice_parameters?.strip_thinking_response === true, 'venice: no pidió sacar las etiquetas de pensamiento del texto');
  check(b.stream_options?.include_usage === true, 'venice: no pidió el uso');
  check(req.headers.authorization === `Bearer ${KEY_VENICE}`, 'venice: la llave no viajó en Authorization');
  check(!JSON.stringify(b).includes(KEY_VENICE) && !req.url.includes(KEY_VENICE), 'venice: la llave viajó en la dirección o en el cuerpo');
  check(b.reasoning === undefined, 'venice: un turno común le apagó el razonamiento');
}

// 7b. Un turno de una llamada de voz: sin razonar (es silencio en la llamada) y
//     con el recordatorio corto al final de lo que dijo el usuario. El chat
//     guardado no cambia.
{
  mode = 'ok';
  const p = pedido('alfa-2');
  await correr(p, { ...aVenice, sesion: { run: { telefono: { actuar: false } } } });
  const b = seen.at(-1).body;
  check(b.reasoning?.enabled === false, `venice: en una llamada no apagó el razonamiento: ${JSON.stringify(b.reasoning)}`);
  const ultimo = b.messages.at(-1);
  check(ultimo.role === 'user' && ultimo.content.startsWith('seguí') && ultimo.content.includes('Voice call') && ultimo.content.includes('no emoji'), `venice: en una llamada el recordatorio no fue al final: ${JSON.stringify(ultimo)}`);
  check(p.mensajes.at(-1).texto === 'seguí', 'venice: el recordatorio se metió en el chat guardado');
}

// 8. Sin instrucciones no manda un system vacío.
{
  mode = 'ok';
  await correr(pedido('alfa-2', { instrucciones: '' }), aVenice);
  check(seen.at(-1).body.messages[0].role === 'user', 'venice: mandó un system vacío');
}

// 9. Frenar, el corte por largo y el filtro de contenido.
{
  mode = 'lento';
  const r = await correr(pedido('alfa-2'), { ...aVenice, abortAfter: 260 });
  check(!r.err && r.fin?.motivo === 'frenado', `venice, frenar: ${r.err?.message ?? JSON.stringify(r.fin)}`);
  check(r.textos.length >= 1 && r.textos.length < TROZOS.length, `venice, frenar: llegaron ${r.textos.length} de ${TROZOS.length} pedazos`);
  mode = 'largo';
  check((await correr(pedido('alfa-2'), aVenice)).fin?.motivo === 'largo', 'venice: el corte por largo no se marcó');
  mode = 'rechazo';
  check((await correr(pedido('alfa-2'), aVenice)).fin?.motivo === 'rechazo', 'venice: el filtro de contenido no se marcó como rechazo');
}

// 10. Los errores de Venice, en una frase, y el que llega a mitad del stream.
{
  mode = '401';
  const a = await correr(pedido('alfa-2'), aVenice);
  check(a.err?.message.startsWith('The Venice key is invalid'), `venice 401: «${a.err?.message}»`);
  mode = '402';
  const b = await correr(pedido('alfa-2'), aVenice);
  check(b.err?.message === 'The Venice account has no balance left.', `venice 402: «${b.err?.message}»`);
  mode = '400';
  const c = await correr(pedido('alfa-2'), aVenice);
  check(c.err?.message === 'Venice rejected the request: Invalid model', `venice 400: «${c.err?.message}»`);
  mode = 'roto';
  const d = await correr(pedido('alfa-2'), aVenice);
  check(d.err?.message === 'Venice cut the answer short: se cayó el modelo' && d.textos.length === TROZOS.length, `venice, error a mitad: «${d.err?.message}» con ${d.textos.length} pedazos`);
  check(![a, b, c, d].some((x) => x.err?.message.includes(KEY_VENICE)), 'venice: un mensaje de error trae la llave');
}

// 11. La lista de modelos: solo los de texto que están en línea, por nombre
//     (Alfa 2 antes que Alfa 10), y el primero que se ofrece es el que Venice
//     marca como el más capaz.
{
  const m = await deVenice.modelos({ key: KEY_VENICE });
  check(m.lista.map((x) => x.id).join() === 'alfa-2,alfa-10,zeta-9', `venice, modelos: ${m.lista.map((x) => x.id).join()}`);
  check(m.inicial === 'alfa-2', `venice, modelos: el inicial es ${m.inicial}`);
  check(m.lista[0].nota === 'private, no retention · 128k context' && m.lista[2].nota === 'anonymized · 1M context', `venice, modelos: las notas son «${m.lista[0].nota}» y «${m.lista[2].nota}»`);
  check(seen.at(-1).url === '/models?type=text', `venice, modelos: pidió ${seen.at(-1).url}`);
}

// 13. Lote B de la auditoría (02/12/2026): qué se reintenta y cómo se dice
//     lo que falló.
{
  mode = 'ok';
  const pedidosDe = async (p, opciones) => { const antes = seen.length; const r = await correr(p, opciones); return { ...r, pedidos: seen.length - antes }; };
  // a) saturado a mitad del stream, sin texto mostrado: se pide de nuevo y sale
  modoFallo = 'sobrecarga'; fallarVeces = 1;
  const a = await pedidosDe(pedido('claude-opus-5-5'));
  check(!a.err && a.fin?.motivo === 'fin' && a.textos.join('') === TROZOS.join('') && a.pedidos === 2, `saturado una vez: ${a.err?.message ?? JSON.stringify(a.fin)} en ${a.pedidos} pedidos`);
  // b) siempre saturado: una frase que se entiende (era «error (no code)»)
  modoFallo = 'sobrecarga'; fallarVeces = 9;
  const b = await pedidosDe(pedido('claude-opus-5-5'));
  check(b.err?.message === 'Anthropic is overloaded right now. Try again in a moment.' && b.pedidos === 3, `saturado siempre: «${b.err?.message}» en ${b.pedidos} pedidos`);
  // c) la conexión se corta antes del texto: se pide de nuevo (hasta la 1.36.0 no: APIConnectionError hereda de APIError)
  modoFallo = 'corte'; fallarVeces = 1;
  const c = await pedidosDe(pedido('claude-opus-5-5'));
  check(!c.err && c.fin?.motivo === 'fin' && c.pedidos === 2, `corte: ${c.err?.message ?? JSON.stringify(c.fin)} en ${c.pedidos} pedidos`);
  // d) se corta con texto ya mostrado: no se pide de nuevo (saldría dos veces), y el error lo dice
  modoFallo = 'corte-con-texto'; fallarVeces = 1;
  const d = await pedidosDe(pedido('claude-opus-5-5'));
  check(d.err && d.pedidos === 1 && d.textos.join('') === 'Hola' && !/terminated/i.test(d.err.message) && /connection to Anthropic dropped/i.test(d.err.message), `corte con texto: «${d.err?.message}» en ${d.pedidos} pedidos`);
  // e) 413: el chat no entra (era «Try again in a while», y no hay «en un rato» que lo arregle)
  modoFallo = '413'; fallarVeces = 1;
  const e = await pedidosDe(pedido('claude-opus-5-5'));
  check(/too big to send/.test(e.err?.message ?? '') && /new chat/.test(e.err?.message ?? '') && e.pedidos === 1, `413: «${e.err?.message}» en ${e.pedidos} pedidos`);
  // f) 400: lo que dijo la API, sin el JSON crudo alrededor
  modoFallo = '400img'; fallarVeces = 1;
  const f = await pedidosDe(pedido('claude-opus-5-5'));
  check(f.err?.message === 'The API rejected the request: messages.0.content.0.image.source.base64: image exceeds 5 MB maximum', `400: «${f.err?.message}»`);
  fallarVeces = 0;
  // g) Venice: un stream que se corta sin terminar es un error, no una respuesta completa
  mode = 'cortado';
  const g = await correr(pedido('alfa-2'), aVenice);
  check(g.err?.message === 'The connection to Venice dropped in the middle of the answer.' && g.textos.length === TROZOS.length, `venice cortado: «${g.err?.message}» ${JSON.stringify(g.fin)}`);
  // h) Venice 413
  mode = '413';
  const h = await correr(pedido('alfa-2'), aVenice);
  check(/too big to send to Venice/.test(h.err?.message ?? ''), `venice 413: «${h.err?.message}»`);
  mode = 'ok';
}

// ---------- OpenRouter ----------
const aOR = { con: deOpenRouter.responder, key: KEY_OR };

// 13. Un pedido normal: lo que piensa llega en `reasoning` (no se mezcla con
//     el texto), el comentario SSE se saltea, y el cuerpo no lleva nada de
//     Venice ni apaga el razonamiento.
{
  mode = 'ok';
  const r = await correr(pedido('z-ai/glm-5.4'), aOR);
  const req = seen.at(-1);
  check(!r.err, `openrouter: falló: ${r.err?.message}`);
  check(r.textos.join('|') === TROZOS.join('|'), `openrouter: el texto llegó como ${JSON.stringify(r.textos)}`);
  check(r.pensando === 1, `openrouter: avisó que piensa ${r.pensando} veces`);
  check(r.fin?.motivo === 'fin' && r.fin?.uso?.entrada === 30 && r.fin?.uso?.salida === 6, `openrouter: terminó con ${JSON.stringify(r.fin)}`);
  const b = req.body;
  check(req.url === '/or/chat/completions' && b.model === 'z-ai/glm-5.4' && b.stream === true, `openrouter: el pedido fue a ${req.url} con ${b.model}`);
  check(!('venice_parameters' in b) && b.reasoning === undefined, `openrouter: el cuerpo lleva ${JSON.stringify({ v: b.venice_parameters, r: b.reasoning })}`);
  // (todavía nadie trajo la lista: de un modelo del que no se sabe cuánto
  // puede escribir no se manda tope, como hasta la 1.44.1)
  check(!('max_tokens' in b), `openrouter: sin conocer el modelo mandó max_tokens ${b.max_tokens}`);
  check(req.headers.authorization === `Bearer ${KEY_OR}` && req.headers['x-title'] === 'BlackCode' && req.headers['http-referer'] === 'https://github.com/kiddshady/Rad', 'openrouter: faltan la llave, el nombre o la dirección de la app en las cabeceras');
  check(!JSON.stringify(b).includes(KEY_OR) && !req.url.includes(KEY_OR), 'openrouter: la llave viajó en la dirección o en el cuerpo');
}

// 14. En una llamada se le pide que piense poco (no que no piense: en GLM 5.4
//     es obligatorio y un `enabled: false` rebota).
{
  mode = 'ok';
  await correr(pedido('z-ai/glm-5.4'), { ...aOR, sesion: { run: { telefono: { actuar: false } } } });
  const b = seen.at(-1).body;
  check(b.reasoning?.effort === 'low' && b.reasoning.enabled === undefined, `openrouter: en una llamada el razonamiento viajó como ${JSON.stringify(b.reasoning)}`);
}

// 15. Los errores, en una frase y sin la llave.
{
  const e = {};
  for (const m of ['401', '402', '402-vuelo', '402-caro', '403-llave', '503', '400', 'roto']) { mode = m; e[m] = (await correr(pedido('z-ai/glm-5.4'), aOR)).err?.message ?? ''; }
  mode = 'ok';
  check(e[401].startsWith('The OpenRouter key is invalid'), `openrouter 401: «${e[401]}»`);
  // El 402 trae lo que dijo OpenRouter: a Fran le dijo tres veces «no credit
  // left» con USD 1,84 en la cuenta, y no había forma de saber por qué.
  check(e[402] === 'OpenRouter refused this request for lack of credit: Insufficient credits. Add credit on openrouter.ai, or try again in a moment.', `openrouter 402: «${e[402]}»`);
  check(e['402-vuelo'].startsWith('OpenRouter is still holding credit for the requests just made') && e['402-vuelo'].includes('The balance is fine: wait 3 s'), `openrouter 402 pasajero: «${e['402-vuelo']}»`);
  check(e['402-caro'] === 'OpenRouter refused this request for lack of credit: This request requires more credits, or fewer max_tokens. Add credit on openrouter.ai, or try again in a moment.', `openrouter 402 de un pedido caro: «${e['402-caro']}»`);
  check(e['403-llave'].startsWith('This OpenRouter key reached its own credit limit'), `openrouter, límite de la llave: «${e['403-llave']}»`);
  check(deOpenRouter.explicar(402, '') === 'The OpenRouter account has no credit left. Add credit on openrouter.ai to keep going.', 'openrouter 402 sin detalle: cambió la frase');
  check(e[503].startsWith('No provider can run that OpenRouter model'), `openrouter 503: «${e[503]}»`);
  check(e[400] === 'OpenRouter rejected the request: z-ai/nada is not a valid model ID', `openrouter 400: «${e[400]}»`);
  check(e.roto === 'OpenRouter cut the answer short: Provider returned error', `openrouter, error a mitad: «${e.roto}»`);
  check(!Object.values(e).some((x) => x.includes(KEY_OR)), 'openrouter: un error trae la llave');
}

// 16. La lista: sin las variantes ni lo que no escribe texto, la gratis como
//     un modelo más, el fabricante aparte, del más nuevo al más viejo, y el
//     precio por millón.
{
  const { lista, inicial } = await deOpenRouter.modelos();
  check(lista.map((m) => m.id).join() === 'z-ai/glm-5.4,openrouter/auto,gratis/flint:free,viejo/uno', `openrouter, modelos: ${lista.map((m) => m.id).join()}`);
  check(inicial === 'z-ai/glm-5.4', `openrouter, modelos: el inicial es ${inicial}`);
  const glm = lista[0];
  check(glm.nombre === 'GLM 5.4' && glm.fab === 'Z.ai' && glm.tools && glm.vision && glm.entrada === 1.4 && glm.salida === 4.4 && glm.contexto === 1048576, `openrouter, modelos: GLM quedó ${JSON.stringify(glm)}`);
  check(glm.nota === '1M context · $1.40 in · $4.40 out per M tokens', `openrouter, modelos: la nota es «${glm.nota}»`);
  check(lista[1].entrada === null && lista[1].nota.endsWith('price varies') && lista[1].fab === 'openrouter', `openrouter, modelos: el enrutador quedó ${JSON.stringify(lista[1])}`);
  check(lista[2].gratis && !lista[2].tools && lista[2].nota === '262k context · free', `openrouter, modelos: el gratis quedó ${JSON.stringify(lista[2])}`);
  check(!seen.at(-1).headers.authorization, 'openrouter, modelos: la lista viajó con la llave');
  check(glm.maxSalida === 943718 && lista[3].maxSalida === 4096 && lista[1].maxSalida === 0, `openrouter, modelos: lo que puede escribir cada uno quedó ${lista.map((m) => m.maxSalida).join()}`);
}

// 16b. El tope de salida. OpenRouter retiene crédito por lo que un pedido
//      PODRÍA costar, y eso sale de `max_tokens`: sin tope, con poco saldo
//      rebota con 402 (ver openrouter.cjs). Con la lista ya traída, cada
//      pedido lleva el suyo: generoso en el chat, corto en una llamada, y
//      nunca más que lo que el modelo puede escribir.
{
  mode = 'ok';
  const tope = async (modelo, sesion = null) => { await correr(pedido(modelo), { ...aOR, ...(sesion ? { sesion } : {}) }); return seen.at(-1).body.max_tokens; };
  const enLlamada = { run: { telefono: { actuar: false } } };
  const chat = await tope('z-ai/glm-5.4');
  const llamada = await tope('z-ai/glm-5.4', enLlamada);
  check(chat === deOpenRouter.TOPE_CHAT && chat === 32000, `openrouter, tope: en el chat viajó ${chat}`);
  check(llamada === deOpenRouter.TOPE_LLAMADA && llamada === 8192, `openrouter, tope: en una llamada viajó ${llamada}`);
  check((await tope('viejo/uno')) === 4096 && (await tope('viejo/uno', enLlamada)) === 4096, 'openrouter, tope: pasó de lo que el modelo puede escribir');
  check((await tope('openrouter/auto')) === undefined && (await tope('no/esta-en-la-lista')) === undefined, 'openrouter, tope: mandó uno para un modelo del que no se sabe');
  // la lista GUARDADA de un arranque anterior también sirve (chat.cjs la pasa al abrir)
  deOpenRouter.recordar([{ id: 'guardado/dos', maxSalida: 16000 }, { id: 'sin/dato', maxSalida: 0 }, null]);
  check((await tope('guardado/dos')) === 16000 && (await tope('sin/dato')) === undefined, 'openrouter, tope: no tomó la lista guardada');
  // Venice no retiene crédito así: su cuerpo sigue sin tope.
  await correr(pedido('alfa-2'), aVenice);
  check(!('max_tokens' in seen.at(-1).body), 'venice: el cuerpo lleva max_tokens');
}

// 17. La llave y el saldo.
{
  const si = await deOpenRouter.comprobar(KEY_OR);
  const no = await deOpenRouter.comprobar('sk-or-v1-otra-que-no-sirve-0000');
  check(si.fase === 'aceptada' && no.fase === 'rechazada' && no.motivo === 'invalida', `openrouter, comprobar: ${JSON.stringify({ si, no })}`);
  check((await deOpenRouter.saldo(KEY_OR)) === 7.5, 'openrouter: el saldo no es lo comprado menos lo usado');
}

// ---------- Ollama Cloud ----------
const aOL = { con: deOllama.responder, key: KEY_OL };

// 18. Un pedido normal: va a /v1/chat/completions con la llave en Bearer, lo
//     que piensa llega en `reasoning` y no se mezcla con el texto, y el uso
//     se lee del último pedazo. En el chat no se toca el razonamiento.
{
  mode = 'ok';
  const r = await correr(pedido('glm-5.4'), aOL);
  const req = seen.at(-1);
  check(!r.err, `ollama: falló: ${r.err?.message}`);
  check(r.textos.join('|') === TROZOS.join('|'), `ollama: el texto llegó como ${JSON.stringify(r.textos)}`);
  check(r.pensando === 1, `ollama: avisó que piensa ${r.pensando} veces`);
  check(r.fin?.motivo === 'fin' && r.fin?.uso?.entrada === 40 && r.fin?.uso?.salida === 7, `ollama: terminó con ${JSON.stringify(r.fin)}`);
  const b = req.body;
  check(req.url === '/ol/v1/chat/completions' && b.model === 'glm-5.4' && b.stream === true, `ollama: el pedido fue a ${req.url} con ${b.model}`);
  check(!('reasoning_effort' in b) && !('venice_parameters' in b) && !('reasoning' in b), `ollama: el cuerpo lleva ${JSON.stringify({ e: b.reasoning_effort, v: b.venice_parameters, r: b.reasoning })}`);
  check(req.headers.authorization === `Bearer ${KEY_OL}`, 'ollama: la llave no viajó en Bearer');
  check(!JSON.stringify(b).includes(KEY_OL) && !req.url.includes(KEY_OL), 'ollama: la llave viajó en la dirección o en el cuerpo');
}

// 19. La lista: sin lo que no conversa (un clasificador), del más nuevo al
//     más viejo, con el contexto y cómo piensa cada uno de /api/show, y el
//     inicial es el más nuevo que acepta tools. Sin la llave.
{
  const { lista, inicial } = await deOllama.modelos();
  check(lista.map((m) => m.id).join() === 'kimi-k3.1-pro,glm-5.4,gemma4:31b,viejo:7b', `ollama, modelos: ${lista.map((m) => m.id).join()}`);
  check(inicial === 'kimi-k3.1-pro', `ollama, modelos: el inicial es ${inicial}`);
  const glm = lista[1];
  check(glm.tools && glm.vision && glm.piensa && glm.contexto === 1048576 && glm.razona.join() === 'low,high,max', `ollama, modelos: GLM quedó ${JSON.stringify(glm)}`);
  check(glm.nota === '1M context · thinks · Ollama Cloud', `ollama, modelos: la nota es «${glm.nota}»`);
  check(lista[0].contexto === 262144, `ollama, modelos: el contexto sin arquitectura en la clave quedó ${lista[0].contexto}`);
  check(!lista[2].tools && lista[2].vision, `ollama, modelos: gemma quedó ${JSON.stringify(lista[2])}`);
  // el que /api/show no conoce queda sin contexto, pero queda
  check(lista[3].contexto === 0 && lista[3].nota === 'Ollama Cloud' && lista[3].razona.length === 0, `ollama, modelos: el viejo quedó ${JSON.stringify(lista[3])}`);
  check(!seen.filter((p) => p.url.startsWith('/ol/api/')).some((p) => p.headers.authorization), 'ollama, modelos: la lista viajó con la llave');
}

// 20. En una llamada se le baja el razonamiento según lo que el modelo acepta:
//     'none' si puede dejar de pensar, 'low' si solo tiene niveles (GLM 5.4),
//     y nada si no se sabe (un valor que no conoce podría rebotar).
{
  mode = 'ok';
  const enLlamada = { run: { telefono: { actuar: false } } };
  const esfuerzo = async (modelo) => { await correr(pedido(modelo), { ...aOL, sesion: enLlamada }); return seen.at(-1).body.reasoning_effort; };
  check((await esfuerzo('kimi-k3.1-pro')) === 'none', 'ollama, llamada: a Kimi no le apagó el razonamiento');
  check((await esfuerzo('glm-5.4')) === 'low', 'ollama, llamada: a GLM 5.4 no le pidió que piense poco');
  check((await esfuerzo('gemma4:31b')) === 'none', 'ollama, llamada: a Gemma no le apagó el razonamiento');
  check((await esfuerzo('viejo:7b')) === undefined && (await esfuerzo('no-esta')) === undefined, 'ollama, llamada: mandó un esfuerzo a un modelo del que no se sabe');
  // la lista GUARDADA también sirve (chat.cjs la pasa al abrir)
  deOllama.recordar([{ id: 'guardado:1b', razona: ['low', 'medium', 'high'] }, { id: 'raro', razona: ['max'] }, null]);
  check((await esfuerzo('guardado:1b')) === 'low' && (await esfuerzo('raro')) === undefined, 'ollama, llamada: no tomó la lista guardada');
}

// 21. Los errores, en una frase y sin la llave (los dos formatos de Ollama:
//     el de OpenAI en /v1 y el { error: "…" } de su API).
{
  const e = {};
  for (const m of ['401', '429', '502', '400']) { mode = m; e[m] = (await correr(pedido('glm-5.4'), aOL)).err?.message ?? ''; }
  mode = 'ok';
  check(e[401].startsWith('The Ollama key is invalid'), `ollama 401: «${e[401]}»`);
  check(e[429].startsWith('Ollama’s usage limit for your plan was reached'), `ollama 429: «${e[429]}»`);
  check(e[502].startsWith('Ollama cannot reach that model right now'), `ollama 502: «${e[502]}»`);
  check(e[400] === 'Ollama rejected the request: invalid reasoning_effort', `ollama 400: «${e[400]}»`);
  check(!Object.values(e).some((x) => x.includes(KEY_OL)), 'ollama: un error trae la llave');
}

// 22. La llave: /api/balance la acepta o la rechaza, sin gastar nada.
{
  const si = await deOllama.comprobar(KEY_OL);
  const no = await deOllama.comprobar('ollama-otra-que-no-sirve-000000');
  check(si.fase === 'aceptada' && no.fase === 'rechazada' && no.motivo === 'invalida', `ollama, comprobar: ${JSON.stringify({ si, no })}`);
  check(seen.at(-1).url === '/ol/api/balance', `ollama, comprobar: pidió ${seen.at(-1).url}`);
}

// 12. Sin red, cada uno dice que no se pudo conectar.
{
  server.close();
  server.closeAllConnections();
  const c = await correr(pedido('claude-haiku-5-5'));
  check(c.err?.message.startsWith('Could not connect to Anthropic'), `sin red: el error dice «${c.err?.message}»`);
  const v = await correr(pedido('alfa-2'), aVenice);
  check(v.err?.message.startsWith('Could not connect to Venice'), `venice, sin red: el error dice «${v.err?.message}»`);
  const o = await correr(pedido('z-ai/glm-5.4'), aOR);
  check(o.err?.message.startsWith('Could not connect to OpenRouter'), `openrouter, sin red: el error dice «${o.err?.message}»`);
  const ol = await correr(pedido('glm-5.4'), aOL);
  check(ol.err?.message.startsWith('Could not connect to Ollama'), `ollama, sin red: el error dice «${ol.err?.message}»`);
  const kol = await deOllama.comprobar(KEY_OL);
  check(kol.fase === 'sin-comprobar' && kol.motivo === 'conexion', `ollama, comprobar sin red: ${JSON.stringify(kol)}`);
  const ko = await deOpenRouter.comprobar(KEY_OR);
  check(ko.fase === 'sin-comprobar' && ko.motivo === 'conexion', `openrouter, comprobar sin red: ${JSON.stringify(ko)}`);
  check((await deOpenRouter.saldo(KEY_OR)) === null, 'openrouter: sin red el saldo no es null');
  // Sin conexión, de una llave no se sabe nada: no es un rechazo.
  const k = await comprobar(KEY);
  check(k.fase === 'sin-comprobar' && k.motivo === 'conexion', `comprobar sin red: ${JSON.stringify(k)}`);
}

if (failures.length) {
  console.error(`test-blackcode-provider: ${failures.length} falla(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log('test-blackcode-provider: ok (Anthropic, Venice, OpenRouter y Ollama Cloud: pedido, streaming, modelos, frenar, rechazo, largo, errores, comprobar la llave)');
