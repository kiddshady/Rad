// Test del endpoint de la llamada de voz de BlackCode (main/telefono.cjs): el
// servidor del custom LLM de ElevenLabs contra el ElevenLabs de mentira
// (main/telefono-simulado.cjs). Con node pelado: el servidor escucha en
// 127.0.0.1 en un puerto que elige el sistema, y nada sale a internet.
// Uso: node tools/test-blackcode-telefono.mjs

import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const telefono = require(path.join(APP, 'main', 'telefono.cjs'));
const { pedir } = require(path.join(APP, 'main', 'telefono-simulado.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (await cond()) return true; await pausa(10); } return Boolean(await cond()); }

// ---------- La comparación de secretos ----------
ok('igual: la misma llave', telefono.igual('abc123', 'abc123'));
ok('igual: otra llave', !telefono.igual('abc123', 'abc124'));
ok('igual: largos distintos no tiran', !telefono.igual('abc', 'abcdef'));
ok('igual: vacías no valen', !telefono.igual('', '') && !telefono.igual(undefined, 'x'));

// ---------- El servidor ----------
const LLAVE = 'llave-de-prueba-0123456789-abcdefghijklmnop';
let llave = LLAVE;
const turnos = [];
const cortados = [];
const medidas = [];
// el «agente»: contesta en tramos, como una respuesta que llega de a poco
let contestar = async (t) => { for (const x of ['Hola, ', 'acá ', 'Zac.']) { await pausa(30); srv.tramo(t.id, x); } srv.fin(t.id); };
const srv = telefono.crear({
  config: () => ({ llave, puerto: 0 }),
  alTurno: (t) => { turnos.push(t); contestar(t); },
  alCortado: (t) => cortados.push(t.id),
  alMedir: (m) => medidas.push(m),
  respiroMs: 200,
});
const { puerto } = await srv.escuchar();
ok('escucha en un puerto', puerto > 0 && srv.estado().escuchando, JSON.stringify(srv.estado()));
const base = `http://127.0.0.1:${puerto}`;
const p = (o) => pedir({ base, llave: LLAVE, ...o });

// Lo que no se atiende
{
  const r = await p({ ruta: '/otra/cosa', charla: ['hola'] });
  ok('una ruta que no es la del custom LLM da 404', r.status === 404, JSON.stringify(r));
  const g = await fetch(`${base}/eleven/v1/chat/completions`);
  ok('un GET da 404', g.status === 404);
  const r2 = await p({ llave: 'otra', charla: ['hola'] });
  ok('una llave equivocada da 401', r2.status === 401 && !turnos.length, JSON.stringify(r2));
  const r3 = await pedir({ base, charla: ['hola'] });
  ok('sin llave da 401', r3.status === 401);
  const r4 = await p({ stream: false, charla: ['hola'] });
  ok('un pedido sin streaming da 400', r4.status === 400, JSON.stringify(r4));
  const grande = await fetch(`${base}/eleven/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${LLAVE}`, 'content-type': 'application/json' }, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'x'.repeat(600 * 1024) }] }) }).catch(() => ({ status: 'cortado' }));
  ok('un cuerpo de más de 512 KB da 413 (y la respuesta llega: antes se cortaba antes de mandarla)', grande.status === 413, String(grande.status));
  // alguien sin llave que gotea el cuerpo: recibe el 401 y se le cierra el
  // socket (antes quedaba abierto para siempre: requestTimeout = 0)
  {
    const net = await import('node:net');
    const r = await new Promise((resolve) => {
      const so = net.connect(puerto, '127.0.0.1');
      let dicho = '';
      const goteo = setInterval(() => { try { so.write('x'); } catch { /* ya */ } }, 100);
      const tope = setTimeout(() => { clearInterval(goteo); so.destroy(); resolve({ dicho, cerrado: false }); }, 4000);
      so.on('data', (d) => { dicho += d; });
      so.on('close', () => { clearInterval(goteo); clearTimeout(tope); resolve({ dicho, cerrado: true }); });
      so.on('error', () => {});
      so.write(['POST /eleven/v1/chat/completions HTTP/1.1', 'host: x', 'authorization: Bearer otra', 'content-length: 100000', '', ''].join('\r\n'));
    });
    ok('sin llave y goteando el cuerpo: 401 y el socket se cierra', r.cerrado && / 401 /.test(r.dicho), JSON.stringify(r).slice(0, 200));
  }
  const roto = await fetch(`${base}/eleven/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${LLAVE}` }, body: '{no es json' });
  ok('un cuerpo que no es JSON da 400', roto.status === 400);
}

// Una sesión que BlackCode no abrió: frase fija, cuelga, y no corre nada
{
  const r = await p({ conversacion: 'conv_x', clave: 'cualquiera', charla: ['hola'] });
  ok('sin sesión: dice que no atiende', r.status === 200 && r.texto === telefono.NO_ATIENDE && r.done, JSON.stringify(r));
  ok('sin sesión: pide colgar', r.toolCalls.length === 1 && r.toolCalls[0].name === 'end_call' && r.fin === 'tool_calls', JSON.stringify(r.toolCalls));
  ok('sin sesión: no llega ningún turno', turnos.length === 0);
  const r2 = await p({ sinExtra: true, charla: ['hola'] });
  ok('sin el cuerpo extra: tampoco', r2.texto === telefono.NO_ATIENDE && turnos.length === 0);
  const r3 = await p({ conversacion: 'conv_x', clave: 'cualquiera', charla: ['hola'], conTools: false });
  ok('sin la tool de colgar ofrecida, no la pide', r3.texto === telefono.NO_ATIENDE && r3.toolCalls.length === 0 && r3.fin === 'stop', JSON.stringify(r3));
}

// Una sesión de verdad
const s = srv.abrirSesion({ conversacion: 'conv_1', agente: 'zac' });
ok('abrir una sesión da su clave', s.conversacion === 'conv_1' && typeof s.clave === 'string' && s.clave.length >= 30);
{
  // (el último carácter cambiado por otro: si ya era una «x», poner «x» la dejaba igual)
  const mala = await p({ conversacion: 'conv_1', clave: s.clave.slice(0, -1) + (s.clave.endsWith('x') ? 'y' : 'x'), charla: ['hola'] });
  ok('con la clave de la sesión equivocada no atiende', mala.texto === telefono.NO_ATIENDE && turnos.length === 0);
  const otra = srv.abrirSesion({ conversacion: 'conv_2' });
  const cruzada = await p({ conversacion: 'conv_1', clave: otra.clave, charla: ['hola'] });
  ok('la clave de otra sesión no sirve', cruzada.texto === telefono.NO_ATIENDE && turnos.length === 0);
  srv.cerrarSesion('conv_2');
}
{
  const r = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['Hola Zac, ¿qué onda?'] });
  ok('el turno llega con lo último que se dijo', turnos.length === 1 && turnos[0].texto === 'Hola Zac, ¿qué onda?' && turnos[0].conversacion === 'conv_1' && turnos[0].agente === 'zac' && turnos[0].n === 1, JSON.stringify(turnos));
  ok('la respuesta vuelve entera, de a tramos, y termina', r.status === 200 && r.texto === 'Hola, acá Zac.' && r.fin === 'stop' && r.done && !r.toolCalls.length, JSON.stringify(r));
}
// La ruta sin /v1 también
{
  const r = await p({ ruta: '/eleven/chat/completions', conversacion: 'conv_1', clave: s.clave, charla: ['uno', 'Hola, acá Zac.', 'dos'] });
  ok('sin /v1 en la ruta, también atiende', r.texto === 'Hola, acá Zac.' && turnos.length === 2 && turnos[1].texto === 'dos' && turnos[1].n === 2, JSON.stringify(r));
}
// Un mensaje en partes (la otra forma del formato de OpenAI)
{
  const r = await fetch(`${base}/eleven/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${LLAVE}` }, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'd' }, { role: 'user', content: [{ type: 'text', text: 'en ' }, { type: 'text', text: 'partes' }] }], elevenlabs_extra_body: { conversation_id: 'conv_1', session_key: s.clave } }) });
  await r.text();
  ok('un mensaje en partes se junta', turnos.at(-1)?.texto === 'en partes' && turnos.at(-1)?.n === 3, JSON.stringify(turnos.at(-1)));
}

// Un reintento del mismo turno no corre dos veces: el segundo se cuelga del primero
{
  const antes = turnos.length;
  contestar = async (t) => { srv.marca(t.id, 'enviar'); for (const x of ['Me ', 'fijo ', 'y ', 'listo.']) { await pausa(80); srv.tramo(t.id, x); } srv.fin(t.id); };
  const charla = ['a', 'x', 'b', 'x', 'c', 'x', 'otra vez'];
  const medidasAntes = medidas.length;
  const [r1, r2] = await Promise.all([p({ conversacion: 'conv_1', clave: s.clave, charla }), pausa(120).then(() => p({ conversacion: 'conv_1', clave: s.clave, charla }))]);
  ok('reintento: un solo turno', turnos.length === antes + 1, `${turnos.length - antes} turnos`);
  ok('reintento: los dos reciben la respuesta entera', r1.texto === 'Me fijo y listo.' && r2.texto === 'Me fijo y listo.' && r1.done && r2.done, JSON.stringify([r1.texto, r2.texto]));
  // Los tiempos del turno: una medida al terminar, con el reintento contado y sin nada de lo dicho
  const m = medidas.at(-1);
  ok('medir: una medida por turno terminado', medidas.length === medidasAntes + 1, `${medidas.length - medidasAntes} medidas`);
  ok('medir: cuenta el reintento', m?.intentos === 2 && m.marcas.some(([q]) => q === 'reintento'), JSON.stringify(m));
  ok('medir: guarda las marcas de la interfaz', m?.marcas.some(([q, ms]) => q === 'enviar' && ms >= 0), JSON.stringify(m?.marcas));
  ok('medir: primer pedazo antes del fin', Number.isFinite(m?.primerTramo) && m.primerTramo >= 60 && m.fin >= m.primerTramo, JSON.stringify(m));
  ok('medir: sin el texto de nadie', !/Me fijo|listo|otra vez/.test(JSON.stringify(m)), JSON.stringify(m));
  ok('medir: sin modelo de las llamadas, modelo y proveedor vacíos (va con el del agente)', m?.modelo === '' && m?.proveedor === '', JSON.stringify(m));
  ok('marca de un turno que no existe: no hace nada', srv.marca('t0-nada', 'x') === false);
  // y uno que llega cuando el turno ya terminó recibe lo mismo, sin correr nada
  const r3 = await p({ conversacion: 'conv_1', clave: s.clave, charla });
  ok('reintento tardío: lo mismo, sin otro turno', r3.texto === 'Me fijo y listo.' && turnos.length === antes + 1);
}

// (auditoría del 02/12/2026) el mismo turno con la frase completada es un turno nuevo
{
  const antes = turnos.length;
  contestar = async (t) => { await pausa(20); srv.tramo(t.id, `Sobre «${t.texto}».`); srv.fin(t.id); };
  const r1 = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['a', 'x', 'b', 'x', 'c', 'x', 'otra vez', 'x', 'poné la'] });
  const r2 = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['a', 'x', 'b', 'x', 'c', 'x', 'otra vez', 'x', 'poné la alarma'] });
  ok('el mismo número de turno con otro texto no devuelve la respuesta vieja', turnos.length === antes + 2 && r1.texto === 'Sobre «poné la».' && r2.texto === 'Sobre «poné la alarma».', JSON.stringify([r1.texto, r2.texto, turnos.length - antes]));
}
// (auditoría del 02/12/2026) una ñ partida entre dos pedazos del cuerpo llega entera
{
  const http = await import('node:http');
  const cuerpo = Buffer.from(JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'b' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'otra vez' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'poné la alarma' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'mañana temprano' }], elevenlabs_extra_body: { conversation_id: 'conv_1', session_key: s.clave } }));
  const enMedio = cuerpo.indexOf(Buffer.from('ñ')) + 1; // (entre los dos bytes de la ñ)
  await new Promise((resolve) => {
    const q = http.request(`${base}/eleven/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${LLAVE}`, 'content-length': cuerpo.length } }, (r) => { r.resume(); r.on('end', resolve); });
    q.write(cuerpo.subarray(0, enMedio));
    setTimeout(() => { q.end(cuerpo.subarray(enMedio)); }, 30);
  });
  ok('una ñ partida entre dos pedazos llega entera', turnos.at(-1)?.texto === 'mañana temprano', JSON.stringify(turnos.at(-1)?.texto));
}

// En una llamada no hay frase de cierre (pedido de Fran, 29/11/2026): «gracias,
// Zac» le llega al agente como cualquier cosa, y el que cuelga es él (acá, un
// agente que cuelga al oír «gracias»).
{
  const antes = turnos.length;
  contestar = async (t) => { await pausa(20); if (/gracias/i.test(t.texto)) { srv.tramo(t.id, 'Chau, hablamos.'); srv.fin(t.id, { colgar: true }); } else { srv.tramo(t.id, 'Sigo.'); srv.fin(t.id); } };
  const r = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['a', 'x', 'b', 'x', 'c', 'x', 'd', 'x', 'Gracias, Zac.'] });
  ok('sin frase de cierre: «gracias, Zac» le llega al agente', turnos.length === antes + 1 && turnos.at(-1).texto === 'Gracias, Zac.', JSON.stringify(turnos.at(-1)));
  ok('el agente decide colgar: se despide y pide end_call', r.texto === 'Chau, hablamos.' && r.toolCalls[0]?.name === 'end_call' && typeof r.toolCalls[0]?.args?.reason === 'string' && r.fin === 'tool_calls', JSON.stringify(r));
  const r2 = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['a', 'x', 'b', 'x', 'c', 'x', 'd', 'x', 'e', 'x', 'y otra cosa'] });
  ok('si no decide colgar, sigue', r2.texto === 'Sigo.' && !r2.toolCalls.length && r2.fin === 'stop', JSON.stringify(r2));
}

// Un corte del otro lado: se avisa después del respiro, si no vuelve el reintento
{
  contestar = async () => {}; // (un turno que tarda: no contesta solo)
  const charla = (n) => Array.from({ length: n * 2 - 1 }, (_, i) => (i % 2 ? 'x' : `m${i}`));
  const r = await p({ conversacion: 'conv_1', clave: s.clave, charla: charla(7), cortarMs: 150 });
  const t = turnos.at(-1);
  ok('corte: el pedido quedó cortado', r.cortado === true, JSON.stringify(r));
  await pausa(80); // (el servidor ya se enteró del corte; el respiro es de 200 ms)
  ok('corte: no se avisa antes del respiro', !cortados.includes(t.id));
  ok('corte: se avisa después', await hasta(() => cortados.includes(t.id), 2000), JSON.stringify(cortados));
  // …pero si vuelve el reintento dentro del respiro, no se cortó nada
  const r2 = p({ conversacion: 'conv_1', clave: s.clave, charla: charla(8), cortarMs: 100 });
  await r2;
  const t2 = turnos.at(-1);
  await pausa(80); // (el reintento llega dentro del respiro, no en el mismo instante)
  const r3 = p({ conversacion: 'conv_1', clave: s.clave, charla: charla(8) });
  await pausa(400);
  ok('corte con reintento a tiempo: no se avisa', !cortados.includes(t2.id), JSON.stringify(cortados));
  srv.tramo(t2.id, 'Ya está.');
  srv.fin(t2.id);
  const fin3 = await r3;
  ok('corte con reintento a tiempo: el reintento recibe la respuesta', fin3.texto === 'Ya está.' && fin3.done, JSON.stringify(fin3));
  // el turno siguiente corta en el acto al anterior que seguía
  const r4 = p({ conversacion: 'conv_1', clave: s.clave, charla: charla(9) });
  await hasta(() => turnos.at(-1).n === 9);
  const t4 = turnos.at(-1);
  const r5 = p({ conversacion: 'conv_1', clave: s.clave, charla: charla(10) });
  ok('el turno siguiente corta al anterior en el acto', await hasta(() => cortados.includes(t4.id), 150), JSON.stringify(cortados));
  await hasta(() => turnos.at(-1).n === 10);
  srv.fin(t4.id);
  srv.fin(turnos.at(-1).id, { texto: 'Chau.' });
  await Promise.all([r4, r5]);
  ok('fin con texto: el texto sale antes del fin', (await r5).texto === 'Chau.');
}

// Colgar desde el turno (lo decide el agente)
{
  contestar = async (t) => { srv.tramo(t.id, 'Listo, corto.'); srv.fin(t.id, { colgar: true }); };
  const r = await p({ conversacion: 'conv_1', clave: s.clave, charla: Array.from({ length: 21 }, (_, i) => (i % 2 ? 'x' : `m${i}`)) });
  ok('el turno puede pedir colgar', r.texto === 'Listo, corto.' && r.toolCalls[0]?.name === 'end_call' && r.fin === 'tool_calls', JSON.stringify(r));
  ok('un tramo o un fin de un turno que no existe no hace nada', srv.tramo('t999', 'x') === false && srv.fin('t999') === false);
}

// Cerrar la sesión: lo que siga ya no se atiende
{
  ok('cerrar la sesión', srv.cerrarSesion('conv_1') === true && srv.estado().sesiones === 0);
  const r = await p({ conversacion: 'conv_1', clave: s.clave, charla: ['hola'] });
  ok('con la sesión cerrada no atiende', r.texto === telefono.NO_ATIENDE);
}

// Sin llave configurada: no atiende a nadie
{
  llave = null;
  const r = await p({ charla: ['hola'] });
  ok('sin llave configurada da 503', r.status === 503, JSON.stringify(r));
  llave = LLAVE;
}

await srv.parar();
ok('parar suelta el puerto', !srv.estado().escuchando);
const despues = await p({ charla: ['hola'] });
ok('parado no atiende', despues.status === 0 && Boolean(despues.error), JSON.stringify(despues));

// El puerto ocupado: dice cuál, sin tirar
{
  const a = telefono.crear({ config: () => ({ llave: LLAVE, puerto: 0 }) });
  const { puerto: pa } = await a.escuchar();
  const b = telefono.crear({ config: () => ({ llave: LLAVE, puerto: pa }) });
  const rb = await b.escuchar();
  ok('puerto ocupado: lo dice', rb.puerto === 0 && /already in use/.test(rb.error ?? ''), JSON.stringify(rb));
  await a.parar();
}

// Un turno callado dice un relleno cada `esperaMs` (hasta tres), para que
// ElevenLabs no lo dé por fallado y corte la llamada (con GLM-5.3 Flash: 20 s
// pensando a mitad de una respuesta, 30/11/2026).
{
  let responde = async () => {};
  const c = telefono.crear({ config: () => ({ llave: LLAVE, puerto: 0 }), alTurno: (t) => responde(t), esperaMs: 120, respiroMs: 200 });
  const { puerto: pc } = await c.escuchar();
  const sc = c.abrirSesion({ conversacion: 'conv_espera' });
  const pe = (charla) => pedir({ base: `http://127.0.0.1:${pc}`, llave: LLAVE, conversacion: 'conv_espera', clave: sc.clave, charla });
  // callado del todo un buen rato (más de siete esperas): NUNCA se queda mudo.
  // Sin nada dicho todavía, el primero es «Dame un segundo.» (1.44.0: arrancar
  // con «Sigo con esto.» no tenía sentido), después las tres de siempre, y
  // después alterna las de ESPERAS_LARGAS hasta que llega la respuesta. Hasta
  // la 1.43.0 se callaba tras la tercera: con un grupo en «Allow» una cadena
  // larga de tools pasaba los 8 s de ElevenLabs sin texto nuevo.
  const L = telefono.ESPERAS_LARGAS;
  const cola = (n) => Array.from({ length: n }, (_, i) => L[i % L.length]).join(' ');
  // cuántas de la cola hay entre `antes` y `despues` (alternadas, desde la primera); -1 si el texto no es ese
  const conCola = (antes, texto, despues) => { for (let n = 0; n < 60; n++) if (texto === `${antes}${n ? ` ${cola(n)}` : ''}${despues}`) return n; return -1; };
  ok('espera: las largas son dos, distintas, y no prometen nada', L.length === 2 && L[0] !== L[1] && L.every((f) => !/casi|toque|segundo/i.test(f)), JSON.stringify(L));
  ok('espera: la primera de un turno callado es «Dame un segundo.»', telefono.ESPERA_PRIMERA === 'Dame un segundo.' && !telefono.ESPERAS.includes(telefono.ESPERA_PRIMERA), JSON.stringify(telefono.ESPERA_PRIMERA));
  responde = async (t) => { await pausa(900); c.tramo(t.id, 'Listo.'); c.fin(t.id); };
  const r1 = await pe(['uno']);
  ok('espera: sin nada dicho, «Dame un segundo.», las tres de siempre y sigue con las largas hasta la respuesta', conCola('Dame un segundo. Sigo con esto. Ya casi. Un toque más.', r1.texto, ' Listo.') >= 1, JSON.stringify(r1.texto));
  // con algo dicho antes de callarse (una oración entera): las de siempre, desde la primera
  responde = async (t) => { c.tramo(t.id, 'Ahí me fijo.'); await pausa(900); c.tramo(t.id, ' Listo.'); c.fin(t.id); };
  const r1b = await pe(['uno', 'x', 'dos', 'x', 'tres', 'x', 'cuatro']);
  ok('espera: con algo dicho, las tres de siempre sin «Dame un segundo.», y no se queda mudo', conCola('Ahí me fijo. Sigo con esto. Ya casi. Un toque más.', r1b.texto, '  Listo.') >= 1, JSON.stringify(r1b.texto));
  // a mitad de una oración: la corta antes de rellenar, y la respuesta sigue después
  responde = async (t) => { c.tramo(t.id, 'Las luces quedaron'); await pausa(200); c.tramo(t.id, ' en magenta.'); c.fin(t.id); };
  const r2 = await pe(['uno', 'x', 'dos']);
  ok('espera: a mitad de una oración la corta con puntos suspensivos', r2.texto.startsWith('Las luces quedaron… Sigo con esto. ') && r2.texto.endsWith('en magenta.'), JSON.stringify(r2.texto));
  // uno que contesta a tiempo no dice nada de más
  responde = async (t) => { await pausa(40); c.tramo(t.id, 'Hola.'); c.fin(t.id); };
  const r3 = await pe(['uno', 'x', 'dos', 'x', 'tres']);
  ok('espera: a tiempo, sin relleno', r3.texto === 'Hola.', JSON.stringify(r3.texto));
  await c.parar();
}

// Mientras una tarjeta de permiso espera en la pantalla (la interfaz lo avisa
// con `telefono:esperando`), el relleno es el del permiso, con la misma
// cadencia y su propio contador: no gasta los comunes, que siguen al volver a
// false, y cada tarjeta nueva tiene sus tres frases. La medida lleva el modelo
// y el proveedor del turno.
{
  let responde = async () => {};
  const vistos = [];
  const medidas2 = [];
  const c = telefono.crear({ config: () => ({ llave: LLAVE, puerto: 0, modelo: 'zai-org-glm-5.4', proveedor: 'venice' }), alTurno: (t) => { vistos.push(t); responde(t); }, alMedir: (m) => medidas2.push(m), esperaMs: 120, respiroMs: 200 });
  const { puerto: pc } = await c.escuchar();
  const sc = c.abrirSesion({ conversacion: 'conv_permiso' });
  const pe = (charla) => pedir({ base: `http://127.0.0.1:${pc}`, llave: LLAVE, conversacion: 'conv_permiso', clave: sc.clave, charla });
  const P = telefono.ESPERAS_PERMISO;
  ok('permiso: tres frases propias, en castellano y distintas de las comunes', P.length === 3 && P.every((f) => !telefono.ESPERAS.includes(f)) && P.includes('Sigo esperando el permiso.'), JSON.stringify(P));
  // una tarjeta que espera de entrada: sus tres frases y no más; al cerrarse, las comunes enteras
  responde = async (t) => {
    c.esperando(t.id, true);
    await pausa(560);
    c.esperando(t.id, false);
    await pausa(560);
    c.tramo(t.id, 'Listo.');
    c.fin(t.id);
  };
  const r1 = await pe(['uno']);
  const L = telefono.ESPERAS_LARGAS;
  // (después de las tres comunes pueden entrar una o dos de las largas, según el reloj)
  const largas = (antes, texto, despues) => { for (let n = 0; n < 60; n++) if (texto === `${antes}${Array.from({ length: n }, (_, i) => ` ${L[i % L.length]}`).join('')}${despues}`) return n; return -1; };
  ok('permiso: las del permiso mientras espera, y después las comunes sin gastar', largas(`${P.join(' ')} Sigo con esto. Ya casi. Un toque más.`, r1.texto, ' Listo.') >= 0, JSON.stringify(r1.texto));
  // dos tarjetas en el mismo turno: cada una con sus tres frases
  responde = async (t) => {
    c.esperando(t.id, true);
    await pausa(560);
    c.esperando(t.id, false);
    c.esperando(t.id, true);
    await pausa(560);
    c.esperando(t.id, false);
    c.tramo(t.id, 'Hecho.');
    c.fin(t.id);
  };
  const r2 = await pe(['uno', 'x', 'dos']);
  ok('permiso: una tarjeta nueva arranca sus tres frases', r2.texto === `${P.join(' ')} ${P.join(' ')} Hecho.`, JSON.stringify(r2.texto));
  ok('permiso: un turno que no existe no hace nada', c.esperando('t0-nada', true) === false);
  // el modelo y el proveedor del turno: a la interfaz y a la medida
  ok('medir: el turno lleva el modelo de las llamadas a la interfaz', vistos.at(-1)?.modelo === 'zai-org-glm-5.4' && vistos.at(-1)?.proveedor === 'venice', JSON.stringify(vistos.at(-1)));
  const m = medidas2.at(-1);
  ok('medir: cada línea lleva modelo y proveedor', m?.modelo === 'zai-org-glm-5.4' && m?.proveedor === 'venice', JSON.stringify(m));
  ok('medir: los rellenos quedan marcados, sin su texto', m?.marcas.filter(([q]) => q === 'espera').length === 6 && !/pantalla|permiso\.|Hecho/.test(JSON.stringify(m)), JSON.stringify(m?.marcas));
  // El modelo con el que el turno sale DE VERDAD (1.44.0): lo dice la interfaz
  // con anotarModelo y es el que queda en la medida. Hasta la 1.43.0, con el
  // modelo del agente, la línea quedaba con modelo y proveedor vacíos.
  {
    let turnoVivo = null;
    responde = async (t) => { turnoVivo = t; await pausa(60); c.tramo(t.id, 'Ok.'); c.fin(t.id); };
    const pr = pe(['uno', 'x', 'dos', 'x', 'tres']);
    await hasta(() => turnoVivo);
    const id = turnoVivo.id;
    const malos = [
      ['sin datos', null],
      ['modelo vacío', { modelo: '', proveedor: 'venice' }],
      ['proveedor vacío', { modelo: 'deepseek-v3.2', proveedor: '' }],
      ['un salto de línea', { modelo: 'deepseek\nv3', proveedor: 'venice' }],
      ['un retorno', { modelo: 'deepseek-v3.2', proveedor: 'ven\rice' }],
      ['más de 120 caracteres', { modelo: 'x'.repeat(121), proveedor: 'venice' }],
      ['un número', { modelo: 42, proveedor: 'venice' }],
    ];
    for (const [nombre, d] of malos) ok(`modelo del turno, ${nombre}: se ignora`, c.anotarModelo(id, d) === false);
    ok('modelo del turno: 120 caracteres justos valen', c.anotarModelo(id, { modelo: 'y'.repeat(120), proveedor: 'openrouter' }) === true);
    ok('modelo del turno: el que sale de verdad se anota', c.anotarModelo(id, { modelo: 'deepseek-v3.2', proveedor: 'venice' }) === true);
    ok('modelo del turno: un turno que no existe no hace nada', c.anotarModelo('t0-nada', { modelo: 'a', proveedor: 'b' }) === false);
    await pr;
    ok('modelo del turno: queda en la medida (y lo ignorado no la tocó)', medidas2.at(-1)?.modelo === 'deepseek-v3.2' && medidas2.at(-1)?.proveedor === 'venice', JSON.stringify(medidas2.at(-1)));
    ok('modelo del turno: con el turno terminado ya no se toca', c.anotarModelo(id, { modelo: 'otro', proveedor: 'venice' }) === false);
  }
  await c.parar();
}
// Sin «Model during calls», un turno nace con modelo y proveedor vacíos; si
// la interfaz dice con cuál salió (el del agente), la medida lo lleva.
{
  const medidas3 = [];
  let responde = async () => {};
  const c = telefono.crear({ config: () => ({ llave: LLAVE, puerto: 0 }), alTurno: (t) => responde(t), alMedir: (m) => medidas3.push(m), esperaMs: 5000, respiroMs: 200 });
  const { puerto: pc } = await c.escuchar();
  const sc = c.abrirSesion({ conversacion: 'conv_modelo' });
  responde = async (t) => { c.anotarModelo(t.id, { modelo: 'deepseek-v3.2', proveedor: 'venice' }); await pausa(20); c.tramo(t.id, 'Ok.'); c.fin(t.id); };
  await pedir({ base: `http://127.0.0.1:${pc}`, llave: LLAVE, conversacion: 'conv_modelo', clave: sc.clave, charla: ['hola'] });
  ok('modelo del turno: con el modelo del agente, la medida ya no queda vacía', medidas3.at(-1)?.modelo === 'deepseek-v3.2' && medidas3.at(-1)?.proveedor === 'venice', JSON.stringify(medidas3.at(-1)));
  // el cierre de la sesión se avisa (alCerrarSesion), y un oyente que tira no rompe el cierre
  await c.parar();
}
{
  const cierres = [];
  const c = telefono.crear({ config: () => ({ llave: LLAVE, puerto: 0 }), alCerrarSesion: (x) => { cierres.push(x.conversacion); throw new Error('oyente roto'); } });
  c.abrirSesion({ conversacion: 'conv_a' });
  c.abrirSesion({ conversacion: 'conv_b' });
  const avisoAntes = console.warn;
  console.warn = () => {};
  const cerro = c.cerrarSesion('conv_a');
  ok('cierre de sesión: se avisa con su conversación, y un oyente que tira no lo rompe', cerro === true && cierres.join() === 'conv_a' && c.estado().sesiones === 1, JSON.stringify(cierres));
  ok('cierre de sesión: cerrar una que no existe no avisa', c.cerrarSesion('conv_a') === false && cierres.length === 1);
  await c.parar();
  console.warn = avisoAntes;
  ok('cierre de sesión: parar avisa las que quedaban', cierres.join() === 'conv_a,conv_b', JSON.stringify(cierres));
}

// La nota de la llamada: con todo en 'off', la de solo lectura (PHONE_NOTE:
// cada palabra viaja en cada turno, y el humo la usa); con grupos prendidos,
// qué puede, qué corre sin preguntar, qué muestra la tarjeta, y las reglas de
// la voz. Desde la 1.44.0 ya no le pide decir algo antes de una tool: le pide
// que NO lo anuncie (B4 del 04/12/2026: «a veces es mejor un buen silencio»).
{
  const DE_ANTES = '[Voice call] The user is talking to you out loud in a live voice call: what they said was transcribed automatically (it may have small mistakes), and everything you write is read aloud by a text-to-speech voice as it arrives. Answer in the language the user spoke, in one to three short plain sentences, the way you would say it: no markdown, no lists, no code, no URLs, no emoji; write numbers, units and abbreviations the way they are said. The tools of connected services (MCP servers, like the home controls) work as usual: use them when asked. Your other tools can only read in a call: you cannot change files or run commands on the PC. Do not bring that up on your own; only if the user asks for one of those, tell them it has to be done from BlackCode on the PC. Do not announce a tool (no "one moment", "let me see" or "I will do it now"): call it right away and speak after it, with the result in one short sentence. The call fills long silences on its own. What you said in earlier turns of this call was based on the results you saw then: the record of earlier tools shows only the start of each result, and a detail missing from it is not a reason to doubt what you said. Do not take back or "correct" something you said earlier unless a new result in this turn contradicts it. When the user says goodbye or the conversation is over, call hang_up and say one short goodbye: only once, before or after calling it, not both.';
  const { notaLlamada, PHONE_NOTE } = telefono;
  ok('nota: PHONE_NOTE es la de solo lectura, con «no anunciar»', PHONE_NOTE === DE_ANTES, PHONE_NOTE);
  // (ninguna frase le pide avisar o rellenar antes de una tool, con ningún nivel)
  const TODOS_LOS_NIVELES = [PHONE_NOTE, notaLlamada({ notas: 'allow', archivos: 'ask', comandos: 'ask', escritorio: 'ask' }, 'C:\\calls'), notaLlamada({ notas: 'allow', archivos: 'allow', comandos: 'allow', escritorio: 'allow' }, 'C:\\calls')];
  ok('nota: no le pide avisar antes de una tool, ni anunciar la tarjeta', TODOS_LOS_NIVELES.every((n) => !/Before a tool|say a few words|so the call is not silent|Before acting|tell the user in a few words/.test(n) && n.includes('Do not announce a tool')), TODOS_LOS_NIVELES.join('\n\n'));
  ok('nota: con todo en off (o con lo viejo o roto) es la de solo lectura', [undefined, null, false, true, {}, { notas: false, archivos: false }, { notas: 'off', archivos: 'off', comandos: 'off', escritorio: 'off' }, { archivos: 'true' }, { comandos: 1 }, { escritorio: 'yes' }, { archivos: 'ASK' }].every((a) => notaLlamada(a, 'C:\\calls') === DE_ANTES));
  const CARPETA = 'C:\\Users\\x\\Documents\\blackcode-space';
  // Files en ask (y un true viejo, que es lo mismo)
  const archivos = notaLlamada({ archivos: 'ask' }, CARPETA);
  ok('nota: un true viejo se lee como ask', notaLlamada({ archivos: true }, CARPETA) === archivos);
  ok('nota con Files en ask: dice qué puede y qué no', archivos.includes('In this call you can also: create and change files.') && /Still not in a call: write notes and memories; run commands and code; open files and links, and use the browser\./.test(archivos) && !archivos.includes('can only read in a call'), archivos);
  ok('nota con Files en ask: no adivinar una ruta oída, y el nombre exacto con el resultado', archivos.includes('Never guess a path you heard') && archivos.includes('listing the folder') && archivos.includes('When you give the result, say the exact name of the file or folder.'), archivos);
  ok('nota con Files en ask: lo nuevo va a la carpeta de las llamadas, con su ruta', archivos.includes(`Create new files in the call folder, ${CARPETA}`), archivos);
  ok('nota con Files en ask: muestra la tarjeta, salvo crear en la carpeta', archivos.includes('These show a permission card on the PC screen and wait for a click: create and change files (creating a new file in the call folder does not).') && !archivos.includes('run without asking'), archivos);
  ok('nota con Files en ask: la papelera siempre, y nada de subir archivos (escritorio está en off)', archivos.includes('Moving a file to the Recycle Bin always shows the card.') && !archivos.includes('uploading'), archivos);
  ok('nota con Files en ask: la tarjeta la anuncia la llamada, no reintentar, lo dicho no la reemplaza', archivos.includes('The call tells the user about the card on its own: do not announce it.') && archivos.includes('do not retry') && archivos.includes('never replace the card'), archivos);
  ok('nota con Files en ask: el principio y el final de siempre', archivos.startsWith('[Voice call] ') && archivos.endsWith('only once, before or after calling it, not both.'), archivos.slice(-120));
  // Files en allow: corre sin preguntar, pero la papelera sigue con tarjeta
  const archivosAllow = notaLlamada({ archivos: 'allow' }, CARPETA);
  ok('nota con Files en allow: corre sin preguntar', archivosAllow.includes('These run without asking: create and change files.') && !archivosAllow.includes('wait for a click'), archivosAllow);
  ok('nota con Files en allow: la papelera igual muestra la tarjeta, y vale la regla de la tarjeta', archivosAllow.includes('Moving a file to the Recycle Bin always shows a permission card on the PC screen.') && archivosAllow.includes('never replace the card'), archivosAllow);
  // Commands en allow solo: sin ninguna tarjeta posible, no se habla de tarjetas
  const comandosAllow = notaLlamada({ comandos: 'allow' }, CARPETA);
  ok('nota con solo Commands en allow: sin tarjeta, y con la carpeta (ahí corre)', comandosAllow.includes('These run without asking: run commands and code.') && !comandosAllow.includes('permission card') && !comandosAllow.includes('Recycle Bin') && comandosAllow.includes(`call folder, ${CARPETA}`), comandosAllow);
  // Browser en ask: tarjeta, y subir un archivo siempre; sin carpeta (no crea archivos)
  const escritorio = notaLlamada({ escritorio: 'ask' }, CARPETA);
  ok('nota con solo Browser en ask: tarjeta sí, subir siempre, carpeta no', escritorio.includes('wait for a click: open files and links, and use the browser.') && escritorio.includes('Uploading a file to a page always shows the card.') && !escritorio.includes('call folder'), escritorio);
  // mezcla: allow y ask juntos, y las dos que preguntan siempre
  const mezcla = notaLlamada({ notas: 'allow', archivos: 'allow', comandos: 'ask', escritorio: 'allow' }, CARPETA);
  ok('nota mezclada: cada grupo en su lista', mezcla.includes('These run without asking: create and change files; open files and links, and use the browser.') && mezcla.includes('wait for a click: run commands and code.') && mezcla.includes('Moving a file to the Recycle Bin and uploading a file to a page always show the card.'), mezcla);
  ok('nota mezclada: notas no va en ninguna lista (nunca preguntó)', !/without asking:[^.]*notes/.test(mezcla) && !/wait for a click:[^.]*notes/.test(mezcla), mezcla);
  // la papelera y subir un archivo se nombran solo si el agente tiene esa tool (cuando se sabe cuáles tiene)
  const todoAllow = { archivos: 'allow', escritorio: 'allow' };
  ok('nota: sin fs_delete ni browser_upload no se nombran sus tarjetas', !/Recycle Bin|uploading a file/.test(notaLlamada(todoAllow, CARPETA, ['fs_write', 'browser_click'])) && !/permission card/.test(notaLlamada(todoAllow, CARPETA, ['fs_write', 'browser_click'])));
  ok('nota: con una sola de las dos se nombra esa', /Moving a file to the Recycle Bin always shows a permission card/.test(notaLlamada(todoAllow, CARPETA, ['fs_write', 'fs_delete'])) && !/uploading a file/i.test(notaLlamada(todoAllow, CARPETA, ['fs_write', 'fs_delete'])), notaLlamada(todoAllow, CARPETA, ['fs_write', 'fs_delete']));
  ok('nota: sin la lista de tools se nombran las dos, como antes', notaLlamada(todoAllow, CARPETA) === notaLlamada(todoAllow, CARPETA, ['fs_delete', 'browser_upload']) && /Recycle Bin and uploading a file to a page always show/.test(notaLlamada(todoAllow, CARPETA)));
  const notas = notaLlamada({ notas: 'allow' }, CARPETA);
  ok('nota con solo Notes: sin tarjeta ni carpeta (no hay qué aprobar)', notas.includes('write notes and memories') && !notas.includes('permission card') && !notas.includes('call folder') && !notas.includes('without asking'), notas);
  ok('nota: un grupo que el agente no tiene llega como off y se dice que no está', notaLlamada({ archivos: 'off', comandos: 'allow' }, CARPETA).includes('Still not in a call: write notes and memories; create and change files; open files'));
  const todos = notaLlamada({ notas: 'allow', archivos: 'ask', comandos: 'ask', escritorio: 'ask' }, '');
  ok('nota con todo: sin «Still not», y sin carpeta si no hay una (ni la excepción de crear)', !todos.includes('Still not') && !todos.includes('call folder') && todos.includes('run commands and code'), todos);
  const larga = notaLlamada({ notas: 'allow', archivos: 'ask', comandos: 'allow', escritorio: 'ask' }, CARPETA);
  ok('nota: corta (viaja en cada turno)', larga.length - DE_ANTES.length < 900, String(larga.length - DE_ANTES.length));
}

if (failures.length) {
  console.error(`test-blackcode-telefono: ${failures.length} de ${hechas} fallaron:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`test-blackcode-telefono: ${hechas} pruebas en verde`);
process.exit(0);
