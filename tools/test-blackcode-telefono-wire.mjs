// El cableado de las llamadas (main/telefono.cjs, `wire`) con un Electron de
// mentira: lo que pasa entre los canales de la interfaz, el celu, Funnel, el
// atajo y el portapapeles. En el modo del humo (Tailscale y ElevenLabs de
// mentira, en 127.0.0.1) y, para el atajo y el portapapeles, en el modo de
// verdad con un Tailscale de mentira (nunca toca el de la PC).
// Uso: node tools/test-blackcode-telefono-wire.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const telefono = require(path.join(APP, 'main', 'telefono.cjs'));
const funnelMod = require(path.join(APP, 'main', 'funnel.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Un rad y un Electron de mentira. */
function armar() {
  const docs = new Map();
  const handlers = new Map();
  const enviados = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-telwire-'));
  const rad = {
    store: { read: (k) => (docs.has(k) ? structuredClone(docs.get(k)) : null), write: (k, v) => { docs.set(k, structuredClone(v)); }, dir },
    handle: (c, fn) => handlers.set(c, fn),
    send: (c, d) => enviados.push([c, d]),
  };
  const oyentes = new Map();
  const ventanas = [];
  const atajos = { registrados: new Set(), ocupados: new Set(), intentos: 0 };
  let portapapeles = '';
  const electron = {
    app: {
      whenReady: () => Promise.resolve(),
      on: (ev, fn) => { if (!oyentes.has(ev)) oyentes.set(ev, []); oyentes.get(ev).push(fn); },
      // (los Documentos de mentira: la carpeta de las llamadas de fábrica cae ahí)
      getPath: (k) => (k === 'documents' ? path.join(dir, 'Documentos') : dir),
    },
    // (la ventana que trae `telefono:al-frente` cuando no le llega el contexto)
    BrowserWindow: { getAllWindows: () => ventanas },
    globalShortcut: {
      register: (a) => { atajos.intentos++; if (atajos.ocupados.has(a)) return false; atajos.registrados.add(a); return true; },
      unregister: (a) => { atajos.registrados.delete(a); },
    },
    clipboard: { writeText: (t) => { portapapeles = t; }, readText: () => portapapeles, clear: () => { portapapeles = ''; } },
  };
  const invocar = (c, ...a) => handlers.get(c)(...a);
  const emitir = (ev) => { for (const fn of oyentes.get(ev) ?? []) fn({ preventDefault() {} }); };
  return { rad, electron, invocar, emitir, docs, enviados, atajos, dir, ventanas, portapapeles: () => portapapeles, ponerPortapapeles: (t) => { portapapeles = t; } };
}
/** Una ventana de mentira que anota qué se le hizo. */
function ventana({ visible = true, minimizada = false } = {}) {
  const hecho = [];
  return {
    hecho,
    isDestroyed: () => false,
    isVisible: () => visible,
    isMinimized: () => minimizada,
    show() { hecho.push('show'); visible = true; },
    restore() { hecho.push('restore'); minimizada = false; },
    moveTop() { hecho.push('moveTop'); },
    focus() { hecho.push('focus'); },
  };
}
const cifrar = (t) => Buffer.from(String(t)).toString('base64');
const descifrar = (b) => Buffer.from(String(b), 'base64').toString('utf8');
const AGENTE_EL = 'agent_prueba0123456789';

// ---------- En el modo del humo: los celus y Funnel ----------
{
  const x = armar();
  const voz = { pausas: [], enLlamada(si) { this.pausas.push(si); } };
  const w = telefono.wire(x.rad, { cifrar, descifrar, taller: true, voz, electron: x.electron });
  await pausa(50);
  await x.invocar('telefono:simular', { que: 'prender' });
  ok('humo: las llamadas prenden', x.invocar('telefono:estado').escuchando === true);

  // dos celus: el segundo no corta al primero (auditoría del 02/12/2026)
  const r1 = await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
  ok('celu 1: arranca', r1.ok && typeof r1.conversacion === 'string', JSON.stringify(r1));
  const r2 = await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
  ok('celu 2: con una llamada viva en otro celu, no la corta', !r2.ok && /from a phone/.test(r2.error) && w.tel.actividad(r1.conversacion) !== null, JSON.stringify(r2));
  // cortar con el id de otra llamada no corta esta
  const fin2 = x.invocar('llamada:remota-fin', 'bc-otra-cualquiera');
  ok('celu 2: su «end» con otro id no corta la del celu 1', fin2.ok === false && x.invocar('llamada:remota-estado').activa === true);
  // una llamada quieta hace rato (el celu se fue sin avisar) sí se reemplaza
  const ahoraReal = Date.now;
  Date.now = () => ahoraReal() + 120e3;
  const r3 = await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
  Date.now = ahoraReal;
  ok('celu 2: una llamada quieta hace rato se reemplaza', r3.ok && r3.conversacion !== r1.conversacion && w.tel.actividad(r1.conversacion) === null, JSON.stringify(r3));
  const fin3 = x.invocar('llamada:remota-fin', r3.conversacion);
  ok('celu: su «end» con su id la corta', fin3.ok === true && x.invocar('llamada:remota-estado').activa === false);
  // los dos a la vez: el segundo llega mientras al primero se le pide la dirección
  const juntos = await Promise.all([1, 2].map(() => x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL })));
  ok('dos celus en el mismo instante: entra uno solo', juntos.filter((r) => r.ok).length === 1 && /from a phone/.test(juntos.find((r) => !r.ok)?.error ?? ''), JSON.stringify(juntos.map((r) => r.ok)));
  x.invocar('llamada:remota-fin', juntos.find((r) => r.ok).conversacion);
  // (un celu viejo, sin id, sigue cortando la que haya)
  await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
  ok('celu viejo: «end» sin id corta la que haya', x.invocar('llamada:remota-fin', '').ok === true && x.invocar('llamada:remota-estado').activa === false);

  // Funnel: publicado solo con Calls prendido; al salir, se apaga
  const v1 = await x.invocar('telefono:funnel', true);
  const ts = () => x.invocar('telefono:simular', { que: 'tailscale' });
  ok('funnel: con Calls prendido se publica', v1.funnel.activo === true, JSON.stringify(v1.funnel));
  await x.invocar('telefono:guardar', { activo: false });
  ok('funnel: al apagar Calls se saca de internet', (await x.invocar('telefono:mirar-funnel')).funnel.activo === false && (await ts()).corridas.includes('funnel --yes --set-path /eleven off'));
  ok('funnel: pero se lo sigue queriendo', x.invocar('telefono:estado').funnel.quiere === true);
  await x.invocar('telefono:guardar', { activo: true });
  ok('funnel: al volver a prender Calls se publica de nuevo', (await x.invocar('telefono:mirar-funnel')).funnel.activo === true);
  // con Calls apagado, prender Funnel queda anotado y no publica
  await x.invocar('telefono:funnel', false);
  await x.invocar('telefono:guardar', { activo: false });
  const v2 = await x.invocar('telefono:funnel', true);
  ok('funnel: con Calls apagado no se publica', v2.ok && v2.funnel.quiere === true && (await x.invocar('telefono:mirar-funnel')).funnel.activo === false, JSON.stringify(v2.funnel));
  await x.invocar('telefono:guardar', { activo: true });
  ok('funnel: …y se publica al prender Calls', (await x.invocar('telefono:mirar-funnel')).funnel.activo === true);
  const antes = (await ts()).corridas.length;
  x.emitir('before-quit');
  await pausa(20);
  const despues = (await ts()).corridas.slice(antes);
  ok('funnel: al salir de la app se saca la ruta (antes `--bg` la dejaba en internet)', despues.some((a) => a === 'funnel --yes --set-path /eleven off'), JSON.stringify(despues));
  fs.rmSync(x.dir, { recursive: true, force: true });
}

// ---------- En el modo de verdad (con un Tailscale de mentira): el atajo y la llave ----------
{
  const x = armar();
  const tsFalso = funnelMod.deMentira();
  const w = telefono.wire(x.rad, { cifrar, descifrar, electron: x.electron, funnelFalso: tsFalso });
  await pausa(50);
  ok('atajo: con Calls apagado no se registra', !x.atajos.registrados.has('Control+Alt+C') && x.invocar('telefono:estado').atajo === 'off', JSON.stringify([...x.atajos.registrados]));
  await x.invocar('telefono:guardar', { activo: true });
  ok('atajo: al prender Calls se registra', x.atajos.registrados.has('Control+Alt+C') && x.invocar('telefono:estado').atajo === 'ok');
  await x.invocar('telefono:guardar', { activo: false });
  ok('atajo: al apagar Calls se suelta', !x.atajos.registrados.has('Control+Alt+C') && x.invocar('telefono:estado').atajo === 'off');
  x.atajos.ocupados.add('Control+Alt+C');
  await x.invocar('telefono:guardar', { activo: true });
  ok('atajo: si otro programa lo tiene, lo dice', x.invocar('telefono:estado').atajo === 'ocupado');
  // «Copy key»: al portapapeles, y al rato fuera
  ok('copiar: la llave va al portapapeles', (await x.invocar('telefono:copiar')) === true && x.portapapeles().length > 20);
  ok('copiar: la llave sale sola del portapapeles al rato', fs.readFileSync(path.join(APP, 'main', 'telefono.cjs'), 'utf8').includes("await require('./portapapeles.cjs').copiarSecreto(electron.clipboard, k);"));
  ok('copiar: la vista nunca trae la llave', !JSON.stringify(x.invocar('telefono:estado')).includes(x.portapapeles()));
  await x.invocar('telefono:guardar', { activo: false });
  await w.tel.parar();
  fs.rmSync(x.dir, { recursive: true, force: true });
}
// ---------- Qué puede hacer el agente en una llamada (etapa 3): Settings › Calls ----------
// Los grupos se guardan de a uno, la carpeta se valida, la vista trae los
// grupos, la carpeta efectiva y todas las tools que actúan, y chat.cjs lee
// todo eso del main (paraElTurno), con la llamada del celu marcada.
{
  const base = require(path.join(APP, 'main', 'tools', 'base.cjs'));
  const politica = require(path.join(APP, 'main', 'tools', 'llamada-politica.cjs'));
  const x = armar();
  // (la carpeta de datos de la app, de mentira: ninguna carpeta de llamadas puede caer adentro)
  const datosApp = path.join(x.dir, 'datos-app');
  fs.mkdirSync(datosApp, { recursive: true });
  base.setReservada(datosApp);
  const w = telefono.wire(x.rad, { cifrar, descifrar, taller: true, electron: x.electron });
  await pausa(50);
  // (1.44.0: niveles 'off' | 'ask' | 'allow' por grupo; notas, 'off' | 'allow')
  const TODO_APAGADO = { notas: 'off', archivos: 'off', comandos: 'off', escritorio: 'off' };
  const deFabrica = path.join(x.dir, 'Documentos', 'blackcode-space');
  const v0 = x.invocar('telefono:estado');
  ok('vista: de fábrica, todo en off', JSON.stringify(v0.actuar) === JSON.stringify(TODO_APAGADO), JSON.stringify(v0.actuar));
  ok('vista: la carpeta efectiva de fábrica es Documentos\\blackcode-space', v0.carpeta === deFabrica, v0.carpeta);
  ok('vista: trae todas las tools que actúan, prendidas o no', JSON.stringify(v0.actuarTools) === JSON.stringify(politica.todas()) && v0.actuarTools.includes('fs_write') && v0.actuarTools.includes('shell_exec') && v0.actuarTools.length === 20, JSON.stringify(v0.actuarTools));
  ok('vista: trae las que preguntan siempre (una copia, no la lista congelada)', JSON.stringify(v0.siemprePide) === JSON.stringify(['fs_delete', 'browser_upload']) && !Object.isFrozen(v0.siemprePide), JSON.stringify(v0.siemprePide));
  // un documento viejo, con el booleano suelto de antes de la 1.43.0: no prende nada
  x.docs.set('_telefono', { ...x.docs.get('_telefono'), actuar: true });
  ok('vista: un `actuar: true` suelto no prende nada', JSON.stringify(x.invocar('telefono:estado').actuar) === JSON.stringify(TODO_APAGADO));
  // lo guardado por la 1.43.0 (booleanos por grupo): true se lee 'ask' ('allow' en notas), false 'off'
  x.docs.set('_telefono', { ...x.docs.get('_telefono'), actuar: { notas: true, archivos: true, comandos: false } });
  const migrado = { notas: 'allow', archivos: 'ask', comandos: 'off', escritorio: 'off' };
  ok('vista: los booleanos de la 1.43.0 se leen como niveles', JSON.stringify(x.invocar('telefono:estado').actuar) === JSON.stringify(migrado), JSON.stringify(x.invocar('telefono:estado').actuar));
  ok('paraElTurno: los booleanos de la 1.43.0 llegan como niveles', JSON.stringify(w.paraElTurno().actuar) === JSON.stringify(migrado), JSON.stringify(w.paraElTurno().actuar));
  // …y al guardar cualquier cosa quedan escritos como niveles
  await x.invocar('telefono:guardar', { actuar: {} });
  ok('guardar: lo de la 1.43.0 queda escrito con niveles', JSON.stringify(x.docs.get('_telefono').actuar) === JSON.stringify(migrado), JSON.stringify(x.docs.get('_telefono').actuar));
  x.docs.set('_telefono', { ...x.docs.get('_telefono'), actuar: { ...TODO_APAGADO } });
  // de a un grupo
  const g1 = await x.invocar('telefono:guardar', { actuar: { archivos: 'ask' } });
  ok('guardar: un grupo', g1.ok === true && JSON.stringify(g1.actuar) === JSON.stringify({ ...TODO_APAGADO, archivos: 'ask' }), JSON.stringify(g1.actuar));
  ok('guardar: queda en _telefono con los cuatro niveles', JSON.stringify(x.docs.get('_telefono').actuar) === JSON.stringify({ ...TODO_APAGADO, archivos: 'ask' }), JSON.stringify(x.docs.get('_telefono').actuar));
  const g2 = await x.invocar('telefono:guardar', { actuar: { comandos: 'allow' } });
  ok('guardar: parcial, los demás grupos quedan como estaban', JSON.stringify(g2.actuar) === JSON.stringify({ ...TODO_APAGADO, archivos: 'ask', comandos: 'allow' }), JSON.stringify(g2.actuar));
  const g3 = await x.invocar('telefono:guardar', { actuar: { notas: 'ask' } });
  ok('guardar: ask en notas se guarda como allow', g3.actuar.notas === 'allow' && x.docs.get('_telefono').actuar.notas === 'allow', JSON.stringify(x.docs.get('_telefono').actuar));
  const g4 = await x.invocar('telefono:guardar', { actuar: { archivos: true, comandos: false, notas: 'false', escritorio: 1, otro: 'allow' } });
  ok('guardar: un booleano, un texto que no es un nivel o un grupo que no existe se ignoran', JSON.stringify(g4.actuar) === JSON.stringify({ notas: 'allow', archivos: 'ask', comandos: 'allow', escritorio: 'off' }) && !('otro' in x.docs.get('_telefono').actuar), JSON.stringify(x.docs.get('_telefono').actuar));
  const g5 = await x.invocar('telefono:guardar', { actuar: { archivos: 'ALLOW', escritorio: ' ask', comandos: null } });
  ok('guardar: los niveles van exactos (ni mayúsculas ni espacios), y null no cambia nada', JSON.stringify(g5.actuar) === JSON.stringify({ notas: 'allow', archivos: 'ask', comandos: 'allow', escritorio: 'off' }), JSON.stringify(g5.actuar));
  const heredado = Object.create({ escritorio: 'allow' });
  const g6 = await x.invocar('telefono:guardar', { actuar: heredado });
  ok('guardar: un nivel heredado de un prototipo no cuenta', g6.actuar.escritorio === 'off', JSON.stringify(g6.actuar));
  await x.invocar('telefono:guardar', { actuar: { comandos: 'off', notas: 'off' } });
  ok('guardar: avisa a la interfaz con los niveles', x.enviados.filter(([c]) => c === 'telefono:estado').at(-1)?.[1]?.actuar?.comandos === 'off' && x.enviados.filter(([c]) => c === 'telefono:estado').at(-1)?.[1]?.actuar?.archivos === 'ask');
  // la carpeta
  const otra = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-telwire-llamadas-'));
  const elegida = path.join(otra, 'llamadas');
  const c1 = await x.invocar('telefono:guardar', { carpeta: elegida });
  ok('carpeta: una absoluta se guarda (aunque todavía no exista)', c1.ok === true && c1.carpeta === elegida && x.docs.get('_telefono').carpeta === elegida, JSON.stringify([c1.ok, c1.carpeta, c1.error]));
  const malas = [
    ['relativa', 'llamadas'],
    ['raíz de la unidad actual', '\\llamadas'],
    ['de red', '\\\\servidor\\compartida\\llamadas'],
    ['de red con barras', '//servidor/compartida'],
    ['adentro de los datos de la app', path.join(datosApp, 'llamadas')],
    ['la carpeta de datos misma', datosApp],
    ['un archivo', path.join(x.dir, 'un-archivo.txt')],
    // demasiado anchas: «crear adentro sin tarjeta» valdría para media PC
    ['la raíz de una unidad', path.parse(x.dir).root],
    ['la carpeta del usuario', os.homedir()],
    ['una que contiene la del usuario', path.dirname(os.homedir())],
    ['una que contiene los datos de la app', x.dir],
    // un archivo nuevo en el arranque corre solo en el próximo inicio de sesión
    ...(process.platform === 'win32' && process.env.APPDATA ? [
      ['la carpeta de arranque', path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')],
      ['una que contiene el menú Inicio', process.env.APPDATA],
    ] : []),
  ];
  fs.writeFileSync(path.join(x.dir, 'un-archivo.txt'), 'x');
  for (const [nombre, c] of malas) {
    if (nombre === 'raíz de la unidad actual' && process.platform !== 'win32') continue;
    const r = await x.invocar('telefono:guardar', { carpeta: c, actuar: { notas: 'allow' } });
    ok(`carpeta ${nombre}: se rechaza con un texto en inglés, y no se guarda nada del cambio`, r.ok === false && /^[A-Z][\x20-\x7E’]+$/.test(r.error ?? '') && r.carpeta === elegida && x.docs.get('_telefono').carpeta === elegida && x.docs.get('_telefono').actuar.notas === 'off', JSON.stringify([r.ok, r.error, r.carpeta]));
  }
  ok('paraElTurno: los grupos y la carpeta efectiva, leídos del main', JSON.stringify(w.paraElTurno()) === JSON.stringify({ actuar: { ...TODO_APAGADO, archivos: 'ask' }, carpeta: elegida, remota: false }), JSON.stringify(w.paraElTurno()));
  // una carpeta guardada que dejó de valer (el documento tocado a mano) vuelve a la de fábrica
  x.docs.set('_telefono', { ...x.docs.get('_telefono'), carpeta: path.join(datosApp, 'x') });
  ok('carpeta: una guardada que no vale cuenta como la de fábrica', x.invocar('telefono:estado').carpeta === deFabrica && w.paraElTurno().carpeta === deFabrica);
  const c2 = await x.invocar('telefono:guardar', { carpeta: elegida });
  const c3 = await x.invocar('telefono:guardar', { carpeta: '' });
  ok('carpeta: vacía vuelve a la de fábrica', c2.ok && c3.ok === true && c3.carpeta === deFabrica && x.docs.get('_telefono').carpeta === '', JSON.stringify([c3.ok, c3.carpeta]));
  // la llamada del celu: paraElTurno lo dice (chat.cjs rechaza la tarjeta de entrada)
  await x.invocar('telefono:simular', { que: 'prender' });
  const rem = await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
  ok('paraElTurno: con una llamada del celu, remota', rem.ok && w.paraElTurno().remota === true && w.hayRemota() === true, JSON.stringify(rem));
  x.invocar('llamada:remota-fin', rem.conversacion);
  ok('paraElTurno: sin llamada del celu, no', w.paraElTurno().remota === false);
  // el relleno del permiso: un turno que no existe no hace nada
  ok('telefono:esperando: un turno que no existe no hace nada', x.invocar('telefono:esperando', { turno: 't0-nada', permiso: true }) === false);
  // al frente, en el humo: queda anotado y la ventana no se toca (no le roba el foco a nadie)
  const v = ventana({ visible: false, minimizada: true });
  const f1 = x.invocar('telefono:al-frente', {}, { window: v });
  ok('al frente, en el humo: no toca la ventana', f1.ok === true && v.hecho.length === 0, JSON.stringify(v.hecho));
  ok('al frente, en el humo: el guion ve que se pidió', (await x.invocar('telefono:simular', { que: 'al-frente' })).pedidos === 1);
  base.setReservada(null);
  await w.tel.parar();
  fs.rmSync(otra, { recursive: true, force: true });
  fs.rmSync(x.dir, { recursive: true, force: true });
}
// ---------- 1.44.0: el modelo de cada turno y el fin de una llamada ----------
// `telefono:modelo`: la interfaz dice con qué modelo sale el turno de verdad,
// y es el que queda en llamadas-tiempos.jsonl (con el del agente quedaba
// vacío). alCerrarLlamada: chat.cjs olvida ahí lo aprobado con «Allow for this
// call», así que tiene que sonar por TODOS los caminos en que una llamada
// termina, y un oyente que tira no puede callar a los demás.
{
  const x = armar();
  const w = telefono.wire(x.rad, { cifrar, descifrar, taller: true, voz: { enLlamada() {} }, electron: x.electron });
  await pausa(50);
  const { llave } = await x.invocar('telefono:simular', { que: 'prender' });

  // el modelo del turno
  const ses = await x.invocar('telefono:simular', { que: 'abrir', conversacion: 'conv_modelo', agente: 'zac' });
  const pedido = x.invocar('telefono:simular', { que: 'pedir', llave, conversacion: ses.conversacion, clave: ses.clave, charla: ['hola'] });
  const turnoDe = () => x.enviados.filter(([c]) => c === 'telefono:turno').at(-1)?.[1];
  const t0 = Date.now();
  while (!turnoDe() && Date.now() - t0 < 3000) await pausa(10);
  const turno = turnoDe();
  ok('modelo: llegó un turno', typeof turno?.id === 'string', JSON.stringify(turno));
  ok('modelo: sin «Model during calls», el turno nace sin modelo', turno?.modelo === '' && turno?.proveedor === '', JSON.stringify(turno));
  ok('modelo: un salto de línea se ignora', x.invocar('telefono:modelo', { turno: turno?.id, modelo: 'deepseek\nv3', proveedor: 'venice' }) === false);
  ok('modelo: sin proveedor se ignora', x.invocar('telefono:modelo', { turno: turno?.id, modelo: 'deepseek-v3.2' }) === false);
  ok('modelo: sin nada no tira', x.invocar('telefono:modelo', null) === false && x.invocar('telefono:modelo') === false);
  ok('modelo: un turno que no existe no hace nada', x.invocar('telefono:modelo', { turno: 't0-nada', modelo: 'a', proveedor: 'b' }) === false);
  ok('modelo: el que sale de verdad se anota', x.invocar('telefono:modelo', { turno: turno?.id, modelo: 'deepseek-v3.2', proveedor: 'venice' }) === true);
  x.invocar('telefono:fin', { turno: turno?.id, texto: 'Hola.' });
  await pedido;
  const archivo = path.join(x.dir, 'llamadas-tiempos.jsonl');
  const t1 = Date.now();
  while (!fs.existsSync(archivo) && Date.now() - t1 < 3000) await pausa(10);
  await pausa(30);
  const linea = JSON.parse(fs.readFileSync(archivo, 'utf8').trim().split('\n').at(-1));
  ok('modelo: la línea de llamadas-tiempos.jsonl lleva el modelo con que salió', linea.modelo === 'deepseek-v3.2' && linea.proveedor === 'venice', JSON.stringify(linea));

  // alCerrarLlamada, por cada camino
  const avisoAntes = console.warn;
  console.warn = () => {};
  let cierres = 0;
  w.alCerrarLlamada(() => { throw new Error('oyente roto'); });
  const soltar = w.alCerrarLlamada(() => { cierres++; });
  ok('alCerrarLlamada: algo que no es una función no se registra (y no tira)', typeof w.alCerrarLlamada('no') === 'function');
  const contar = async (nombre, hacer) => {
    const antes = cierres;
    await hacer();
    await pausa(20);
    ok(`alCerrarLlamada: ${nombre}`, cierres > antes, `${cierres - antes} avisos`);
  };
  // (la sesión del modelo, que sigue abierta, se cierra acá)
  await contar('al cerrarse una sesión', () => x.invocar('telefono:simular', { que: 'cerrar', conversacion: 'conv_modelo' }));
  await contar('al colgar una llamada de la PC', async () => {
    const r = await x.invocar('llamada:empezar', { agente: 'zac', agenteEl: AGENTE_EL });
    ok('alCerrarLlamada: la llamada de la PC arrancó', r.ok === true, JSON.stringify(r));
    x.invocar('llamada:colgar');
  });
  await contar('al cortar la del celu', async () => {
    const r = await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
    x.invocar('llamada:remota-fin', r.conversacion);
  });
  await contar('al apagar la línea', async () => {
    await x.invocar('telefono:simular', { que: 'abrir', conversacion: 'conv_apagar' });
    await x.invocar('telefono:guardar', { activo: false });
  });
  await x.invocar('telefono:guardar', { activo: true });
  // una que se reemplaza: el celu que quedó quieto, al llegar otra
  await contar('al reemplazar una llamada del celu que quedó quieta', async () => {
    await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL });
    const ahoraReal = Date.now;
    Date.now = () => ahoraReal() + 120e3;
    try { await x.invocar('llamada:remota', { agente: 'zac', agenteEl: AGENTE_EL }); } finally { Date.now = ahoraReal; }
  });
  await contar('al salir de la app', async () => {
    await x.invocar('telefono:simular', { que: 'abrir', conversacion: 'conv_salir' });
    x.emitir('before-quit');
  });
  soltar();
  const antes = cierres;
  await x.invocar('telefono:guardar', { activo: true });
  await x.invocar('telefono:simular', { que: 'abrir', conversacion: 'conv_suelto' });
  await x.invocar('telefono:simular', { que: 'cerrar', conversacion: 'conv_suelto' });
  ok('alCerrarLlamada: lo que devuelve deja de escuchar', cierres === antes, `${cierres - antes} avisos`);
  console.warn = avisoAntes;
  await w.tel.parar();
  fs.rmSync(x.dir, { recursive: true, force: true });
}
// al frente, de verdad: escondida en la bandeja, minimizada o detrás de otra
{
  const x = armar();
  const w = telefono.wire(x.rad, { cifrar, descifrar, electron: x.electron, funnelFalso: funnelMod.deMentira() });
  await pausa(50);
  const escondida = ventana({ visible: false });
  ok('al frente: escondida en la bandeja se muestra', x.invocar('telefono:al-frente', {}, { window: escondida }).ok && escondida.hecho.join() === 'show,moveTop', escondida.hecho.join());
  const minimizada = ventana({ minimizada: true });
  ok('al frente: minimizada se restaura', x.invocar('telefono:al-frente', {}, { window: minimizada }).ok && minimizada.hecho.join() === 'restore,moveTop', minimizada.hecho.join());
  const atras = ventana();
  ok('al frente: a la vista, solo pasa adelante (nada raro)', x.invocar('telefono:al-frente', {}, { window: atras }).ok && atras.hecho.join() === 'moveTop', atras.hecho.join());
  // sin argumento, el núcleo pasa el contexto primero
  const sinArg = ventana({ visible: false });
  ok('al frente: sin argumento también', x.invocar('telefono:al-frente', { window: sinArg }).ok && sinArg.hecho.join() === 'show,moveTop', sinArg.hecho.join());
  // sin contexto: la ventana de la app
  const unica = ventana({ minimizada: true });
  x.ventanas.push(unica);
  ok('al frente: sin contexto, la ventana de la app', x.invocar('telefono:al-frente', {}).ok && unica.hecho.join() === 'restore,moveTop', unica.hecho.join());
  await w.tel.parar();
  fs.rmSync(x.dir, { recursive: true, force: true });
}

{
  const { copiarSecreto } = require(path.join(APP, 'main', 'portapapeles.cjs'));
  let pp = '';
  const cb = { writeText: (t) => { pp = t; }, readText: () => pp, clear: () => { pp = ''; } };
  copiarSecreto(cb, 'secreto', { ms: 50 });
  await pausa(120);
  ok('portapapeles: la llave se va sola', pp === '');
  copiarSecreto(cb, 'secreto', { ms: 50 });
  pp = 'lo que copió Fran después';
  await pausa(120);
  ok('portapapeles: lo copiado después queda', pp === 'lo que copió Fran después');
}

if (failures.length) {
  console.error(`test-blackcode-telefono-wire: ${failures.length} de ${hechas} fallaron:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`test-blackcode-telefono-wire: ok (${hechas} comprobaciones: dos celus, Funnel según Calls y al salir, el atajo, la llave en el portapapeles, qué puede la llamada con sus niveles y su carpeta, el modelo de cada turno, el aviso del fin de una llamada, y traer la ventana al frente)`);
process.exit(0);
