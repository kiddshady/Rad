// Test de la llamada de voz de BlackCode de punta a punta, con node pelado:
// la conexión (main/llamada.cjs) contra un ElevenLabs de mentira
// (main/llamada-simulado.cjs) que, al «oír», le pide la respuesta al endpoint
// de custom LLM de verdad (main/telefono.cjs). Todo en 127.0.0.1: nada sale a
// internet y no se gastan minutos.
// Uso: node tools/test-blackcode-llamada.mjs

import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const telefono = require(path.join(APP, 'main', 'telefono.cjs'));
const llamada = require(path.join(APP, 'main', 'llamada.cjs'));
const falso = require(path.join(APP, 'main', 'llamada-simulado.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (await cond()) return true; await pausa(10); } return Boolean(await cond()); }

// ---------- Los cuadros de WebSocket del de mentira ----------
{
  const { cuadro, leerCuadros } = falso;
  for (const n of [5, 200, 70000]) {
    const t = 'x'.repeat(n);
    const { cuadros, resto } = leerCuadros(Buffer.concat([cuadro(t), cuadro('fin')]));
    ok(`cuadros: ida y vuelta de ${n} bytes`, cuadros.length === 2 && cuadros[0].datos.toString() === t && cuadros[1].datos.toString() === 'fin' && !resto.length);
  }
  const partido = cuadro('hola mundo');
  const a = leerCuadros(partido.subarray(0, 4));
  ok('cuadros: uno a medias queda para después', a.cuadros.length === 0 && a.resto.length === 4);
}

// ---------- El endpoint de BlackCode y el «agente» ----------
const LLAVE_EP = 'llave-del-endpoint-0123456789abcdefghijklmnopqrstuv';
const turnos = [];
let contestar = async (t) => { for (const x of ['Hola, ', 'acá ', 'Zac.']) { await pausa(20); ep.tramo(t.id, x); } ep.fin(t.id); };
const ep = telefono.crear({ config: () => ({ llave: LLAVE_EP, puerto: 0 }), alTurno: (t) => { turnos.push(t); contestar(t); }, respiroMs: 200 });
const { puerto } = await ep.escuchar();

// ---------- El ElevenLabs de mentira ----------
const LLAVE_EL = 'sk_de_mentira_elevenlabs';
const AGENTE = 'agent_de_mentira_1';
const el = falso.crear({ llave: LLAVE_EL, agente: AGENTE, endpoint: () => ({ base: `http://127.0.0.1:${puerto}`, llave: LLAVE_EP }) });
const BASE_EL = await el.escuchar();

// ---------- La conexión ----------
const eventos = [];
let llave = null;
const ll = llamada.crear({ base: BASE_EL, llave: () => llave, alEvento: (tipo, d) => eventos.push({ tipo, ...d }) });
const de = (tipo) => eventos.filter((x) => x.tipo === tipo);

// Lo que falta, lo dice
{
  const r = await ll.empezar({ agente: AGENTE, sesion: 's', clave: 'c' });
  ok('sin la llave de ElevenLabs, lo dice', !r.ok && /ElevenLabs key/.test(r.error) && ll.estado().fase === 'error', JSON.stringify(r));
  llave = 'otra';
  const r2 = await ll.empezar({ agente: AGENTE, sesion: 's', clave: 'c' });
  ok('con una llave que ElevenLabs rechaza, lo dice', !r2.ok && /rejected the key/.test(r2.error), JSON.stringify(r2));
  llave = LLAVE_EL;
  llave = 'sk_sin_permiso';
  const r403 = await ll.empezar({ agente: AGENTE, sesion: 's', clave: 'c' });
  ok('con un 403, dice el porqué que da ElevenLabs', !r403.ok && /does not let this key start calls/.test(r403.error) && /missing the permission convai_write/.test(r403.error), JSON.stringify(r403));
  llave = LLAVE_EL;
  const r3 = await ll.empezar({ agente: '', sesion: 's', clave: 'c' });
  ok('sin el id del agente, lo dice', !r3.ok && /can’t take calls/.test(r3.error), JSON.stringify(r3));
  const r4 = await ll.empezar({ agente: 'agent_que_no_existe', sesion: 's', clave: 'c' });
  ok('con un agente que no existe, lo dice', !r4.ok && /does not know that agent/.test(r4.error), JSON.stringify(r4));
  ok('nada de eso abrió una conexión', (await el.estado()).conexiones === 0);
}

// Una llamada de verdad
const ses = ep.abrirSesion({ conversacion: 'bc-llamada-1', agente: 'zac' });
{
  const r = await ll.empezar({ agente: AGENTE, sesion: ses.conversacion, clave: ses.clave });
  const s = ll.estado();
  ok('la llamada arranca', r.ok && s.fase === 'on' && s.conversacion === 'conv_fake_1' && s.salida === 'pcm_16000', JSON.stringify({ r, s }));
  const f = await el.estado();
  ok('lo primero que viaja es la sesión, en el cuerpo extra', f.inicio?.type === 'conversation_initiation_client_data' && f.extra?.conversation_id === 'bc-llamada-1' && f.extra?.session_key === ses.clave, JSON.stringify(f.inicio));
  ok('el ping se contesta', await hasta(async () => (await el.estado()).pongs === 1, 2000));
  ok('la URL firmada se pidió con la llave', f.pedidosUrl >= 1);
}
// El micrófono va de a 100 ms
{
  const cien = Buffer.alloc(3200);
  for (let i = 0; i < 3; i++) ok(`micrófono: tramo ${i + 1}`, ll.audio(cien) === true);
  ok('micrófono: un tramo vacío no viaja', ll.audio(Buffer.alloc(0)) === false);
  ok('micrófono: llega todo', await hasta(async () => (await el.estado()).audioBytes === 9600, 2000), String((await el.estado()).audioBytes));
}
// Lo que se dice: ElevenLabs le pide la respuesta a BlackCode y la «dice»
{
  const r = await el.simular({ que: 'decir', texto: 'Hola Zac' });
  ok('el endpoint recibió lo dicho, de esa sesión', turnos.length === 1 && turnos[0].texto === 'Hola Zac' && turnos[0].conversacion === 'bc-llamada-1', JSON.stringify(turnos));
  ok('ElevenLabs recibió la respuesta', r.texto === 'Hola, acá Zac.' && r.fin === 'stop', JSON.stringify(r));
  ok('lo oído y lo dicho llegan como eventos', await hasta(() => de('oido').some((x) => x.texto === 'Hola Zac') && de('dijo').some((x) => x.texto === 'Hola, acá Zac.'), 2000));
  ok('la voz llega como audio para reproducir', await hasta(() => de('audio').length >= 1, 2000) && de('audio').every((a) => a.sr === 16000 && typeof a.pcm === 'string' && a.pcm.length > 100), JSON.stringify(de('audio').map((a) => a.sr)));
}
// Le hablan encima: lo que sonaba se calla, y lo que venga es de otro turno
{
  const antes = de('audio').at(-1)?.turno;
  const callados = de('callar').length;
  await el.simular({ que: 'interrumpir' });
  ok('interrupción: se calla', await hasta(() => de('callar').length === callados + 1, 2000));
  await el.simular({ que: 'decir', texto: 'Otra cosa' });
  await hasta(() => de('audio').at(-1)?.turno !== antes, 2000);
  ok('interrupción: lo que viene después es de otro turno', de('audio').at(-1)?.turno !== antes, `${antes} → ${de('audio').at(-1)?.turno}`);
}
// Un ping más tarde también se contesta
{
  await el.simular({ que: 'ping', id: 42 });
  ok('otro ping, otro pong', await hasta(async () => (await el.estado()).pongs === 2, 2000));
}
// Colgar lo decide el agente (acá, uno que cuelga al oír «gracias»): BlackCode pide end_call y ElevenLabs corta
{
  contestar = async (t) => { await pausa(20); if (/gracias/i.test(t.texto)) { ep.tramo(t.id, 'Chau.'); ep.fin(t.id, { colgar: true }); } else { ep.tramo(t.id, 'Sigo.'); ep.fin(t.id); } };
  const r = await el.simular({ que: 'decir', texto: 'Gracias, Zac' });
  ok('colgar: le llegó al agente (no hay frase de cierre)', turnos.length === 3 && turnos.at(-1).texto === 'Gracias, Zac', JSON.stringify(turnos.at(-1)));
  ok('colgar: el endpoint pidió end_call', (r.toolCalls ?? []).some((t) => t.name === 'end_call'), JSON.stringify(r));
  ok('colgar: la llamada terminó sin error', await hasta(() => ll.estado().fase === 'off', 2000) && !ll.estado().error, JSON.stringify(ll.estado()));
  ok('colgar: el micrófono ya no viaja', ll.audio(Buffer.alloc(3200)) === false);
}
// Si ElevenLabs corta con un error, lo dice
{
  const s2 = ep.abrirSesion({ conversacion: 'bc-llamada-2' });
  const r = await ll.empezar({ agente: AGENTE, sesion: s2.conversacion, clave: s2.clave });
  ok('una segunda llamada abre otra conexión', r.ok && (await el.estado()).conexiones === 2 && ll.estado().conversacion === 'conv_fake_2');
  await el.simular({ que: 'cortar', codigo: 1011, motivo: 'server error' });
  ok('corte de ElevenLabs: lo dice', await hasta(() => ll.estado().fase === 'off' && /1011/.test(ll.estado().error), 2000), JSON.stringify(ll.estado()));
}
// Colgar desde BlackCode
{
  const s3 = ep.abrirSesion({ conversacion: 'bc-llamada-3' });
  await ll.empezar({ agente: AGENTE, sesion: s3.conversacion, clave: s3.clave });
  ok('tercera llamada en curso', ll.estado().fase === 'on');
  ll.colgar();
  ok('colgar: queda apagada', ll.estado().fase === 'off' && !ll.estado().error);
  ok('colgar: ElevenLabs ve la conexión cerrada', await hasta(async () => (await el.estado()).abiertas === 0, 2000));
}
// Un servidor que contesta el cierre con otro cierre (el defecto que tenía el de
// mentira): la llamada termina igual, sin error, aunque el aviso no llegue (el vigía).
{
  const el2 = falso.crear({ llave: LLAVE_EL, agente: AGENTE, endpoint: () => ({ base: `http://127.0.0.1:${puerto}`, llave: LLAVE_EP }), cierreDoble: true });
  const base2 = await el2.escuchar();
  const ll2 = llamada.crear({ base: base2, llave: () => LLAVE_EL });
  const s4 = ep.abrirSesion({ conversacion: 'bc-llamada-4' });
  await ll2.empezar({ agente: AGENTE, sesion: s4.conversacion, clave: s4.clave });
  ok('cierre doble: la llamada arranca', ll2.estado().fase === 'on');
  contestar = async (t) => { await pausa(20); ep.tramo(t.id, 'Chau.'); ep.fin(t.id, { colgar: true }); };
  await el2.simular({ que: 'decir', texto: 'chau' });
  ok('cierre doble: igual termina, sin error', await hasta(() => ll2.estado().fase === 'off', 6000) && !ll2.estado().error, JSON.stringify(ll2.estado()));
  await el2.parar();
}

// ---------- Lo que dejaba la llamada en «connecting» para siempre (auditoría del 02/12/2026) ----------
{
  // un WebSocket que abre y no dice nada (ni metadata ni cierre)
  class Mudo { constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 5); } send() {} close() { this.readyState = 3; } }
  const fetchOk = async () => ({ ok: true, status: 200, json: async () => ({ signed_url: 'wss://mentira/llamada' }) });
  const l1 = llamada.crear({ fetch: fetchOk, WebSocket: Mudo, llave: () => 'k', conectaMs: 150 });
  const t0 = Date.now();
  const r1 = await Promise.race([l1.empezar({ agente: 'agent_x', sesion: 'bc-1', clave: 'c' }), pausa(3000).then(() => 'colgada')]);
  ok('connecting: sin metadata, vence el plazo', r1 !== 'colgada' && r1.ok === false && l1.estado().fase === 'error' && Date.now() - t0 < 2000, JSON.stringify({ r1, e: l1.estado() }));
  ok('connecting: y lo dice', /did not start the call in time/.test(l1.estado().error), l1.estado().error);
  // colgar mientras conecta: `empezar` vuelve (antes la promesa no se resolvía nunca)
  const l2 = llamada.crear({ fetch: fetchOk, WebSocket: Mudo, llave: () => 'k', conectaMs: 60000 });
  const p2 = l2.empezar({ agente: 'agent_x', sesion: 'bc-2', clave: 'c' });
  await hasta(() => l2.estado().fase === 'connecting', 1000);
  await pausa(30);
  l2.colgar();
  const r2 = await Promise.race([p2, pausa(2000).then(() => 'colgada')]);
  ok('connecting: colgada mientras conecta, empezar vuelve', r2 !== 'colgada' && r2.ok === false && l2.estado().fase === 'off', JSON.stringify({ r2, e: l2.estado() }));
}

// ---------- Funnel: el link para habilitarlo ----------
{
  const funnel = require(path.join(APP, 'main', 'funnel.cjs'));
  const LINK = 'https://login.tailscale.com/f/funnel?node=abc123CNTRL';
  const f = funnel.frase(`\nFunnel is not enabled on your tailnet.\nTo enable, visit:\n\n         ${LINK}\n`);
  ok('funnel: sin habilitar, la frase trae el link', f === `Funnel is not enabled in your tailnet yet. Open ${LINK} to enable it, then turn this on again.`, f);
  ok('funnel: sin tailscale, lo dice', funnel.frase('ENOENT') === 'Tailscale is not installed on this PC.');
  // El de verdad se queda esperando con el link en pantalla: se corta apenas
  // aparece (acá, un node que imprime el link y se queda colgado un minuto).
  const t0 = Date.now();
  const guion = 'console.log("Funnel is not enabled on your tailnet."); console.log("To enable, visit:"); console.log("  https://login.tailscale.com/f/funnel?node=zz9CNTRL"); setTimeout(() => {}, 60000);';
  const r = await funnel.correrTailscale(process.execPath)(['-e', guion], { plazoMs: 20000 });
  ok('funnel: el comando que espera se corta al ver el link', !r.ok && r.error.includes('https://login.tailscale.com/f/funnel?node=zz9CNTRL') && Date.now() - t0 < 8000, JSON.stringify({ r, ms: Date.now() - t0 }));
  const r2 = await funnel.correrTailscale('comando-que-no-existe-xyz')(['status']);
  ok('funnel: un comando que no existe da ENOENT', !r2.ok && r2.error === 'ENOENT', JSON.stringify(r2));
  const ok0 = await funnel.correrTailscale(process.execPath)(['-e', 'console.log("hola")']);
  ok('funnel: un comando que termina bien', ok0.ok && ok0.salida.trim() === 'hola', JSON.stringify(ok0));
}

// ---------- Colgar: despedirse una sola vez ----------
// Haiku y Sonnet se despedían, pedían hang_up y, con el resultado («Say goodbye
// in one short sentence»), se despedían otra vez (03/12/2026). Todo lo que le
// habla de colgar al modelo tiene que decir que es UNA despedida.
{
  const { runners } = require(path.join(APP, 'main', 'tools', 'llamada.cjs'));
  const run = {};
  const dice = await runners.hang_up(run);
  ok('colgar: hang_up marca el turno', run.colgar === true);
  ok('colgar: el resultado de hang_up pide una sola despedida', /only once/i.test(dice) && /write nothing more/i.test(dice), dice);
  const { TOOL_DEFS } = require(path.join(APP, 'main', 'tools', 'defs.cjs'));
  const def = TOOL_DEFS.find((d) => d.name === 'hang_up');
  ok('colgar: la descripción de hang_up pide una sola despedida', /only once/i.test(def?.description ?? ''), def?.description);
  ok('colgar: la nota de la llamada pide una sola despedida', /hang_up and say one short goodbye: only once/.test(telefono.PHONE_NOTE), telefono.PHONE_NOTE.slice(-200));
  const guia = require('node:fs').readFileSync(path.join(APP, 'main', 'tools', 'guardas.cjs'), 'utf8').match(/`hang_up`:[^']*/)?.[0] ?? '';
  ok('colgar: la guía de tools pide una sola despedida', /only once/i.test(guia), guia);
}

await el.parar();
await ep.parar();

if (failures.length) {
  console.error(`test-blackcode-llamada: ${failures.length} de ${hechas} fallaron:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`test-blackcode-llamada: ${hechas} pruebas en verde`);
process.exit(0);
