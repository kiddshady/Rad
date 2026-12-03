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
  const atajos = { registrados: new Set(), ocupados: new Set(), intentos: 0 };
  let portapapeles = '';
  const electron = {
    app: {
      whenReady: () => Promise.resolve(),
      on: (ev, fn) => { if (!oyentes.has(ev)) oyentes.set(ev, []); oyentes.get(ev).push(fn); },
    },
    globalShortcut: {
      register: (a) => { atajos.intentos++; if (atajos.ocupados.has(a)) return false; atajos.registrados.add(a); return true; },
      unregister: (a) => { atajos.registrados.delete(a); },
    },
    clipboard: { writeText: (t) => { portapapeles = t; }, readText: () => portapapeles, clear: () => { portapapeles = ''; } },
  };
  const invocar = (c, ...a) => handlers.get(c)(...a);
  const emitir = (ev) => { for (const fn of oyentes.get(ev) ?? []) fn({ preventDefault() {} }); };
  return { rad, electron, invocar, emitir, docs, enviados, atajos, dir, portapapeles: () => portapapeles, ponerPortapapeles: (t) => { portapapeles = t; } };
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
console.log(`test-blackcode-telefono-wire: ok (${hechas} comprobaciones: dos celus, Funnel según Calls y al salir, el atajo y la llave en el portapapeles)`);
process.exit(0);
