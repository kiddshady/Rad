// El cableado de los arreglos de datos de la 1.38.0 (auditoría funcional,
// lote C, 02/12/2026) del lado del renderer, que sin la ventana no se puede
// correr: acá se comprueba que cada pieza esté enganchada donde va. Lo que
// hacen de verdad lo recorre el humo (tools/smoke-blackcode.js).
// Uso: node tools/test-blackcode-datos.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'BlackCode');
const leer = (rel) => fs.readFileSync(path.join(APP, rel), 'utf8');

const failures = [];
let hechas = 0;
const ok = (nombre, cond) => { hechas++; if (!cond) failures.push(nombre); };

// ---------- lo que espera en el renderer baja antes de salir ----------
{
  const notas = leer('renderer/notas.js');
  const datos = leer('renderer/datos.js');
  const ajustes = leer('renderer/ajustes.js');
  const memoria = leer('renderer/memoria.js');
  ok('la nota abierta se asienta al salir', /import \{[^}]*onFlush[^}]*\} from '\/@core\/store\.js'/.test(notas) && notas.includes('onFlush(() => asentar());'));
  ok('una respuesta a medio guardar baja al salir', datos.includes('onFlush(() => { for (const r of respuestas.values()) if (r.porGuardar) bajar(r, true); });'));
  ok('el nombre a medio escribir se guarda al salir', ajustes.includes('onFlush(() => { if (pendiente) guardar(); });') && /input', \(\) => \{ pendiente = true;/.test(ajustes) && /const guardar = \(\) => \{ clearTimeout\(espera\); pendiente = false;/.test(ajustes));
  ok('el núcleo de la memoria a medio escribir se guarda al salir', memoria.includes('onFlush(() => (sucio() ? guardarCore() : null));'));
}

// ---------- reiniciar para actualizar pregunta si un agente contesta ----------
{
  const act = leer('renderer/actualizacion.js');
  const bc = leer('renderer/blackcode.js');
  ok('confirmarReinicio mira el chat y las tareas', /export async function confirmarReinicio\(\)/.test(act) && act.includes("window.rad.invoke('tareas:leer')") && act.includes('datos.algunoRespondiendo()'));
  ok('Settings pregunta antes de instalar', /export async function instalar\(\) \{\s*if \(estado\.fase !== 'lista' \|\| !\(await confirmarReinicio\(\)\)\) return;/.test(act));
  ok('el aviso del núcleo también', bc.includes("wireUpdates({ name: 'BlackCode', beforeInstall: confirmarReinicio });"));
}

// ---------- un documento que se perdió o volvió del backup se dice ----------
{
  const bc = leer('renderer/blackcode.js');
  const chat = leer('main/chat.cjs');
  ok('el main le pasa al renderer lo que pasó al leer', chat.includes("rad.handle('datos:problemas', () => rad.store.issues.map((p) => ({ ...p })));"));
  ok('al arrancar se avisa: perdido, del backup y tomado', bc.includes("window.rad.invoke('datos:problemas')") && /p\.kind === 'lost'[\s\S]{0,300}kind: 'danger', duration: 0/.test(bc) && bc.includes("p.kind === 'backup'") && bc.includes("p.kind === 'busy'"));
  ok('  y se avisa después de abrir, no antes', bc.indexOf('avisarDocumentosRotos();') > bc.indexOf('wireUpdates('));
}

// ---------- un agente borrado mientras algo lo usa ----------
{
  const agentes = leer('renderer/agentes.js');
  const tg = leer('renderer/telegram.js');
  const voz = leer('renderer/voz.js');
  ok('el formulario de un agente borrado no lo revive', /if \(agente && !datos\.agente\(agente\.id\)\) \{\s*setFieldError\(campoNombre, 'This agent was deleted while the form was open/.test(agentes));
  ok('  y el chequeo va antes de armar los valores', agentes.indexOf('This agent was deleted while') < agentes.indexOf('const valores = {'));
  ok('las tools guardan solo lo que se cambió en el formulario', agentes.includes('const alAbrir = new Set(toolsElegidas());') && agentes.includes('tools: agente ? toolsAGuardar(datos.agente(agente.id)) : toolsElegidas()') && agentes.includes('return [...new Set([...datos.toolsDe(ahora).filter((t) => !sacadas.has(t)), ...puestas])];'));
  ok('Telegram con su agente borrado pasa a manual y avisa una vez', tg.includes("modo: m.actua && !sinDueño ? 'auto' : 'manual'") && /if \(sinDueño && !avisadoHuerfano\) \{\s*avisadoHuerfano = true;/.test(tg));
  ok('la voz igual', voz.includes("modo: f.actua && !sinDueño ? 'auto' : 'manual'"));
}

// ---------- el celu ----------
{
  const movil = leer('renderer/movil.js');
  ok('una nota cambiada en la PC no se pisa desde el celu (409)', movil.includes("base.trim() !== String(ahora.content ?? '').trim()) throw new Fallo(409, 'This note changed on the PC since you opened it.')"));
  ok('un agente guardado desde el celu sin tools conserva las suyas', movil.includes('const deAntes = antes ? datos.toolsDe(antes) : datos.todasLasTools();') && movil.includes(': deAntes.filter((t) => validas.has(t));'));
}

// ---------- adoptar los datos de antes ----------
{
  const main = leer('main.cjs');
  // (si la carpeta de Nix está y copiarla falló a mitad, NO se adopta la de
  // Daimon, más vieja: el arranque siguiente vuelve a probar con Nix)
  ok('Daimon se adopta solo si no hay carpeta de Nix', main.includes("existsSync(path.join(app.getPath('appData'), 'Nix', 'data'))") && main.includes("if (hayNix) rad.adoptData('Nix'") && main.includes("else rad.adoptData('Daimon');") && !main.includes("|| rad.adoptData('Daimon')"));
}

if (failures.length) {
  console.error(`test-blackcode-datos: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-datos: ok (${hechas} comprobaciones: lo que baja al salir, la pregunta antes de reiniciar, el aviso de un documento perdido, el agente borrado, el celu y adoptar los datos de antes)`);
process.exit(0);
