// Test de la política de una llamada de voz de BlackCode
// (apps/BlackCode/main/tools/llamada-politica.cjs) y de cómo la usa el motor
// (activeToolNames y los rechazos de runTool en main/tools/motor.cjs): qué
// tools se ofrecen con cada grupo, cuáles nunca, que ninguna quede sin
// clasificar, y cuándo un fs_write corre sin tarjeta, sobre carpetas de
// verdad en el temporal (con una junction que lleva afuera). Con node pelado:
// no abre la app, no sale a la red ni llama a un modelo.
// Uso: node tools/test-blackcode-llamada-politica.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const P = require(process.env.BLACKCODE_POLITICA || path.join(APP, 'main', 'tools', 'llamada-politica.cjs'));
const motor = require(process.env.BLACKCODE_MOTOR || path.join(APP, 'main', 'tools', 'motor.cjs'));
const defs = require(path.join(APP, 'main', 'tools', 'defs.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const ordenado = (a) => [...a].sort().join();
const enWindows = process.platform === 'win32';
const LECTURA = motor.READ_ROUND_TOOLS;

// ---------- 1. toda tool tiene su lugar en una llamada ----------
{
  const nombres = defs.TOOL_DEFS.map((t) => t.name);
  // (hang_up está en TOOL_DEFS hoy; se suma igual por si algún día sale de ahí)
  const sinClasificar = [...new Set([...nombres, 'hang_up'])].filter((n) => P.clasificar(n, LECTURA) === null);
  ok('toda tool de TOOL_DEFS, y hang_up, está clasificada (una nueva va a la tabla de llamada-politica.cjs)', sinClasificar.length === 0, sinClasificar.join());
  ok('las de los grupos existen de verdad (sin nombres mal escritos)', P.todas().every((n) => nombres.includes(n)), P.todas().filter((n) => !nombres.includes(n)).join());
  ok('…y las de «nunca» también', P.NUNCA.every((n) => nombres.includes(n)));
  ok('ninguna está en dos grupos', new Set(P.todas()).size === P.todas().length);
  ok('ninguna de las que actúan pasa por lectura', P.todas().every((n) => !LECTURA.has(n)));
  ok('los cuatro grupos, con su nombre', P.NOMBRES_GRUPOS.join() === 'notas,archivos,comandos,escritorio');
  ok('la tabla del plan, grupo por grupo',
    P.GRUPOS.notas.join() === 'notepad_write,remember,create_skill'
    && P.GRUPOS.archivos.join() === 'fs_write,fs_edit,fs_delete'
    && P.GRUPOS.comandos.join() === 'shell_exec,cmd_exec,job_start,job_kill,run_code,db_query,sqlite_query,http_request'
    && P.GRUPOS.escritorio.join() === 'os_open,browser_navigate,browser_click,browser_type,browser_press,browser_upload');
  ok('las categorías', P.clasificar('fs_read', LECTURA) === 'lectura' && P.clasificar('hang_up', LECTURA) === 'colgar'
    && P.clasificar('mcp_casa_luz', LECTURA) === 'mcp' && P.clasificar('fs_edit', LECTURA) === 'grupo:archivos'
    && P.clasificar('os_open', LECTURA) === 'grupo:escritorio' && P.clasificar('remember', LECTURA) === 'grupo:notas');
  ok('la pantalla es «nunca» aunque sea de lectura', P.clasificar('screen_capture', LECTURA) === 'nunca' && LECTURA.has('screen_capture'));
  ok('una tool que nadie clasificó da null', P.clasificar('tool_nueva', LECTURA) === null && P.clasificar('', LECTURA) === null && P.clasificar(null, LECTURA) === null);
  ok('sin pasarle la lectura, usa la del motor', P.clasificar('web_search') === 'lectura' && P.clasificar('job_output') === 'lectura');
  ok('actua y grupoDe', P.actua('shell_exec') && !P.actua('fs_read') && !P.actua('hang_up') && !P.actua('mcp_x') && P.grupoDe('browser_click') === 'escritorio' && P.grupoDe('fs_read') === null);
  ok('todas() son las 20 de los cuatro grupos, y es una copia', P.todas().length === 20 && (P.todas().push('x'), P.todas().length === 20));
}

// ---------- 2. los interruptores: por defecto, negar ----------
{
  const apagado = 'notas:false,archivos:false,comandos:false,escritorio:false';
  const ver = (a) => Object.entries(P.normalizar(a)).map(([k, v]) => `${k}:${v}`).join();
  ok('false, null, undefined: todo apagado', ver(false) === apagado && ver(null) === apagado && ver(undefined) === apagado);
  ok('un true suelto (la forma vieja) no prende nada', ver(true) === apagado);
  ok('ni un texto, ni una lista, ni un 1', ver('true') === apagado && ver(['notas']) === apagado && ver({ notas: 1, archivos: 'true', comandos: 'yes' }) === apagado);
  ok('solo un true explícito prende su grupo', ver({ comandos: true }) === 'notas:false,archivos:false,comandos:true,escritorio:false');
  ok('lo que no es un grupo se ignora', !('otro' in P.normalizar({ otro: true })) && P.permitidas({ otro: true }).length === 0);
  ok('permitidas, de los grupos prendidos', P.permitidas({ notas: true, escritorio: true }).join() === [...P.GRUPOS.notas, ...P.GRUPOS.escritorio].join() && P.permitidas(true).length === 0 && P.permitidas().length === 0);
}

// ---------- 3. qué se ofrece en un turno de llamada (activeToolNames) ----------
{
  const nombres = [...new Set(defs.TOOL_DEFS.map((t) => t.name))];
  const todas = [...nombres, 'mcp_fake_luz', 'tool_nueva'];
  motor.registrar(Object.fromEntries(todas.map((n) => [n, () => 'x'])));
  // Lo de antes de la etapa 3, escrito como estaba en motor.cjs (29/11/2026):
  const deAntes = todas.filter((n) => n !== 'schedule' && n !== 'delegate' && n !== 'generate_image' && n !== 'canvas')
    .filter((n) => (LECTURA.has(n) && n !== 'screen_capture') || n === 'hang_up' || n.startsWith('mcp_'));
  const conActuar = (actuar) => motor.activeToolNames({ tools: todas, telefono: { actuar } });
  const apagado = conActuar({ notas: false, archivos: false, comandos: false, escritorio: false });
  ok('con todo apagado, exactamente lo de antes', ordenado(apagado) === ordenado(deAntes), `${ordenado(apagado)} / ${ordenado(deAntes)}`);
  ok('…que es lectura sin la pantalla, colgar y MCP', ordenado(apagado) === ordenado(['browser_read', 'chat_read', 'chat_search', 'code_search', 'fetch', 'fs_read', 'hang_up', 'job_output', 'mcp_fake_luz', 'notepad', 'recall', 'skill', 'web_search']), ordenado(apagado));
  ok('false, {}, undefined y un true suelto dan lo mismo', [false, {}, undefined, true, null].every((a) => ordenado(conActuar(a)) === ordenado(deAntes)));
  for (const g of P.NOMBRES_GRUPOS) {
    const r = conActuar({ [g]: true });
    const otras = P.NOMBRES_GRUPOS.filter((x) => x !== g).flatMap((x) => P.GRUPOS[x]);
    ok(`con «${g}» prendido aparecen las suyas`, P.GRUPOS[g].every((n) => r.includes(n)), r.join());
    ok(`…y no las de los otros grupos (${g})`, !otras.some((n) => r.includes(n)), otras.filter((n) => r.includes(n)).join());
    ok(`…y lo de siempre sigue (${g})`, ordenado(r) === ordenado([...deAntes, ...P.GRUPOS[g]]));
  }
  const prendido = conActuar({ notas: true, archivos: true, comandos: true, escritorio: true });
  ok('con todo prendido, las de «nunca» siguen afuera', !P.NUNCA.some((n) => prendido.includes(n)), P.NUNCA.filter((n) => prendido.includes(n)).join());
  ok('…y lo que nadie clasificó no se ofrece', !prendido.includes('tool_nueva') && !apagado.includes('tool_nueva'));
  ok('…y son lo de siempre más las veinte', ordenado(prendido) === ordenado([...deAntes, ...P.todas()]));
  ok('solo las que el agente tiene prendidas', ordenado(motor.activeToolNames({ tools: ['fs_read', 'fs_write'], telefono: { actuar: { archivos: true, comandos: true } } })) === 'fs_read,fs_write');
  ok('fuera de una llamada, colgar no está y el resto sí', !motor.activeToolNames({ tools: todas }).includes('hang_up') && motor.activeToolNames({ tools: todas }).includes('shell_exec'));
}

// ---------- 4. ¿pide tarjeta? (sobre carpetas de verdad) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blackcode-politica-'));
try {
  const carpeta = path.join(tmp, 'blackcode-space');
  const afuera = path.join(tmp, 'afuera');
  fs.mkdirSync(carpeta);
  fs.mkdirSync(afuera);
  fs.writeFileSync(path.join(carpeta, 'existe.txt'), 'ya estaba\n');
  fs.mkdirSync(path.join(carpeta, 'sub'));
  const S = path.sep;
  const escribe = (p, extra = {}, c = carpeta) => P.pideTarjeta('fs_write', { path: p, content: 'x', ...extra }, { carpeta: c });

  ok('un archivo nuevo adentro: sin tarjeta', escribe(path.join(carpeta, 'nuevo.txt')) === false);
  ok('…también en subcarpetas que todavía no existen', escribe(path.join(carpeta, 'a', 'b', 'nuevo.md')) === false);
  ok('…y con un append, que sobre un archivo nuevo es crearlo', escribe(path.join(carpeta, 'nuevo2.txt'), { append: true }) === false);
  ok('…y con la carpeta escrita con barra al final', escribe(path.join(carpeta, 'nuevo3.txt'), {}, carpeta + S) === false);
  ok('…y con un .. que no sale', escribe(`${carpeta}${S}sub${S}..${S}nuevo4.txt`) === false);
  ok('…y aunque la carpeta todavía no exista (chat.cjs la crea)', escribe(path.join(tmp, 'por-crear', 'n.txt'), {}, path.join(tmp, 'por-crear')) === false);
  if (enWindows) ok('…sin distinguir mayúsculas (Windows)', escribe(`${carpeta.toUpperCase()}${S}nuevo5.txt`) === false && escribe(path.join(carpeta, 'n6.txt'), {}, carpeta.toUpperCase()) === false);
  ok('pisar uno que existe: tarjeta', escribe(path.join(carpeta, 'existe.txt')) === true);
  ok('un append sobre uno que existe: tarjeta', escribe(path.join(carpeta, 'existe.txt'), { append: true }) === true);
  ok('una carpeta que existe: tarjeta', escribe(path.join(carpeta, 'sub')) === true);
  ok('la carpeta misma: tarjeta', escribe(carpeta) === true);
  ok('afuera: tarjeta', escribe(path.join(afuera, 'nuevo.txt')) === true && escribe(path.join(tmp, 'nuevo.txt')) === true);
  ok('con un .. que sale: tarjeta', escribe(`${carpeta}${S}..${S}afuera${S}nuevo.txt`) === true && escribe(`${carpeta}${S}sub${S}..${S}..${S}x.txt`) === true);
  ok('una hermana que empieza igual no es adentro', escribe(path.join(`${carpeta}-2`, 'n.txt')) === true);
  ok('una ruta relativa no se adivina: tarjeta', escribe('nuevo.txt') === true && escribe(`.${S}nuevo.txt`) === true);
  ok('sin carpeta, o una relativa: tarjeta', escribe(path.join(carpeta, 'n.txt'), {}, '') === true && P.pideTarjeta('fs_write', { path: path.join(carpeta, 'n.txt'), content: 'x' }, { carpeta: undefined }) === true && P.pideTarjeta('fs_write', { path: path.join(carpeta, 'n.txt'), content: 'x' }, { carpeta: 7 }) === true &&escribe(path.join(carpeta, 'n.txt'), {}, 'blackcode-space') === true);
  ok('sin ruta, o sin argumentos: tarjeta', escribe('') === true && P.pideTarjeta('fs_write', null, { carpeta }) === true && P.pideTarjeta('fs_write', { path: 7 }, { carpeta }) === true && P.pideTarjeta('fs_write', { path: path.join(carpeta, 'n.txt') }) === true);
  ok('una de red: tarjeta', escribe('\\\\servidor\\compartida\\n.txt') === true && escribe(path.join(carpeta, 'n.txt'), {}, '\\\\servidor\\compartida') === true);
  if (enWindows) {
    ok('un stream alternativo de uno que existe: tarjeta', escribe(path.join(carpeta, 'existe.txt:oculto')) === true && escribe(`${carpeta}:oculto`) === true);
    ok('un dispositivo, o un nombre que Windows recorta: tarjeta', escribe(path.join(carpeta, 'NUL')) === true && escribe(path.join(carpeta, 'con.txt')) === true && escribe(path.join(carpeta, 'existe.txt.')) === true && escribe(path.join(carpeta, 'x ')) === true);
    ok('una ruta relativa a la unidad (\\x, C:x): tarjeta', escribe('\\n.txt') === true && escribe(`${carpeta.slice(0, 2)}n.txt`) === true);
  }

  // Una junction (o un symlink) adentro de la carpeta que lleva afuera. En
  // Windows una junction no pide privilegios; si igual no se puede, se avisa.
  const enlazar = (destino, enlace) => {
    try { fs.symlinkSync(destino, enlace, enWindows ? 'junction' : 'dir'); return true; } catch (err) {
      console.warn(`  (aviso: no se pudo crear el enlace ${enlace}: ${err.code || err.message}; se saltea ese caso)`);
      return false;
    }
  };
  if (enlazar(afuera, path.join(carpeta, 'puente'))) {
    ok('una junction adentro que lleva afuera: tarjeta', escribe(path.join(carpeta, 'puente', 'nuevo.txt')) === true && escribe(path.join(carpeta, 'puente', 'a', 'b.txt')) === true);
    ok('…y la propia junction también', escribe(path.join(carpeta, 'puente')) === true);
  }
  if (enlazar(path.join(afuera, 'no-existe'), path.join(carpeta, 'roto'))) {
    ok('un enlace roto en el camino: tarjeta', escribe(path.join(carpeta, 'roto', 'nuevo.txt')) === true);
  }
  if (enlazar(path.join(carpeta, 'sub'), path.join(carpeta, 'atajo'))) {
    ok('una junction adentro que lleva adentro: sin tarjeta', escribe(path.join(carpeta, 'atajo', 'nuevo.txt')) === false);
  }
  if (enlazar(carpeta, path.join(afuera, 'acceso'))) {
    ok('la carpeta elegida por una junction a ella: los dos lados se resuelven', escribe(path.join(carpeta, 'nuevo7.txt'), {}, path.join(afuera, 'acceso')) === false
      && escribe(path.join(afuera, 'acceso', 'nuevo8.txt')) === false);
  }

  const nuevo = path.join(carpeta, 'nuevo9.txt');
  ok('fs_edit y fs_delete: siempre tarjeta, aunque sea adentro', P.pideTarjeta('fs_edit', { path: path.join(carpeta, 'existe.txt') }, { carpeta }) === true && P.pideTarjeta('fs_delete', { path: nuevo }, { carpeta }) === true);
  ok('comandos: siempre tarjeta', P.GRUPOS.comandos.every((n) => P.pideTarjeta(n, { command: 'dir', path: nuevo }, { carpeta }) === true));
  ok('escritorio: siempre tarjeta', P.GRUPOS.escritorio.every((n) => P.pideTarjeta(n, { target: nuevo, url: 'https://example.com' }, { carpeta }) === true));
  ok('notas: nunca tarjeta', P.GRUPOS.notas.every((n) => P.pideTarjeta(n, { text: 'x' }, { carpeta }) === false && P.pideTarjeta(n, {}) === false));
  ok('una que no es de ningún grupo: tarjeta (por defecto, negar)', P.pideTarjeta('fs_read', { paths: [nuevo] }, { carpeta }) === true && P.pideTarjeta('tool_nueva', {}, { carpeta }) === true && P.pideTarjeta(undefined) === true);
  ok('pideTarjeta no crea nada en el disco', !fs.existsSync(nuevo) && !fs.existsSync(path.join(carpeta, 'a')));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------- 5. los rechazos de una llamada en runTool ----------
{
  let corrio = 0;
  motor.registrar({ prueba_actua: () => { corrio++; return 'hecho'; } });
  const correr = async (veredicto, extra = {}) => {
    const notas = [];
    const run = {
      reqId: `r-${veredicto}`, steps: [], tools: ['prueba_actua'], ac: new AbortController(),
      notify: (canal, datos) => notas.push([canal, datos]),
      needsConfirm: () => true, confirm: async () => veredicto, ...extra,
    };
    const out = await motor.runTool(run, run.tools[0], {});
    return { out, step: run.steps[0], notas };
  };
  const antes = corrio;
  const t = await correr('timeout');
  ok("'timeout': queda declined", t.step?.status === 'declined', t.step?.status);
  ok("…y el modelo lee que la tarjeta venció, que no reintente y que se lo diga", /permission card on the PC screen expired/.test(t.out) && /Do not retry/.test(t.out) && /tell the user/.test(t.out) && !/the user declined/.test(t.out), t.out);
  const r = await correr('remote');
  ok("'remote': queda declined", r.step?.status === 'declined', r.step?.status);
  ok('…y el modelo lee que se aprueba en la PC, que la llamada es del celu y que no reintente', /approval on the PC screen/.test(r.out) && /from the phone/.test(r.out) && /Do not retry/.test(r.out) && /BlackCode on the PC/.test(r.out), r.out);
  ok('en ninguno de los dos corrió el runner', corrio === antes);
  ok('…pero los dos dejan su chip y su resultado', [t, r].every((x) => x.notas.some(([c]) => c === 'tool:activity') && x.notas.some(([c, d]) => c === 'tool:result' && d.status === 'declined')));
  const no = await correr(false);
  ok('un no del usuario sigue como antes', no.step?.status === 'declined' && no.out === 'the user declined to run this tool');
  const frenado = await correr('abort');
  ok('un Stop sigue como antes', frenado.step?.status === 'aborted');
  ok('…y sin correr', corrio === antes);
  const si = await correr(true);
  ok('aprobada, corre', si.step?.status === 'ok' && si.out === 'hecho' && corrio === antes + 1);
  // en un turno de llamada de verdad, con el grupo prendido
  const enLlamada = await correr('timeout', { tools: ['fs_write'], telefono: { actuar: { archivos: true } } });
  ok('en un turno de llamada con «archivos», un fs_write vencido no corre', enLlamada.step?.name === 'fs_write' && enLlamada.step.status === 'declined' && /expired/.test(enLlamada.out));
  const sinGrupo = await correr(true, { tools: ['fs_write'], telefono: { actuar: {} } });
  ok('…y con el grupo apagado ni se ofrece, aunque alguien lo apruebe', sinGrupo.step?.status === 'error' && /not available in this run/.test(sinGrupo.out));
}

if (failures.length) {
  console.error(`test-blackcode-llamada-politica: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-llamada-politica: ok (${hechas} comprobaciones: toda tool clasificada, los interruptores, qué se ofrece en una llamada, cuándo un archivo corre sin tarjeta y los rechazos de una llamada)`);
process.exit(0);
