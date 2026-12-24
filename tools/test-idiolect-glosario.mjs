/* ═══════════════════════════════════════════════════════════════════════════
   El glosario: lo que efectivamente lee Claude.

   Prueba las dos puertas de escritura que no pasan por la UI (normalizar y el
   CLI de anotar) y que glosario.md salga con la forma prometida. Corre contra
   una carpeta temporal: nunca toca los datos reales de S:\tools\Idiolect\data.

   (Vino de la versión Onyx de Idiolect; desde la 0.4.0 la app vive en
   apps/Idiolect. Suma la sección 4: el renglón que arma el renderer para el
   panel «Así le llega a Claude» tiene que ser idéntico al del archivo.)
   ═══════════════════════════════════════════════════════════════════════════ */

import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const require = createRequire(import.meta.url);
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'Idiolect');

let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FALLA ${n} ${x}`); } };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'idiolect-'));
process.env.IDIOLECT_DATA = DIR;
const g = require(path.join(APP, 'main', 'glosario.cjs'));

console.log('\n1. Normalizar');
const n = g.normalizar({ id: 'e-0001', expresion: '  daleee ', significa: 'sí', etiquetas: 'Aprobación, tono,, tono' });
ok('recorta espacios', n.expresion === 'daleee');
ok('etiquetas desde texto: plegadas, sin vacías ni repetidas', JSON.stringify(n.etiquetas) === '["aprobacion","tono"]', JSON.stringify(n.etiquetas));
ok('sin confirmar por defecto', n.confirmada === false);
ok('plegar ignora tildes y mayúsculas', g.plegar('La Cátedra') === g.plegar('la catedra'));

console.log('\n2. Renderizar');
const md = g.renderizar([
  { expresion: 'vamos viendo', significa: 'Ajustamos sobre la marcha.', confirmada: true },
  { expresion: 'Arrancá', significa: 'Empezá.', ejemplo: 'daleee arrancá', etiquetas: ['ritmo'] },
  { expresion: 'huérfana', significa: '' },
]);
const lineas = md.split('\n').filter((l) => l.startsWith('- **'));
ok('una línea por entrada completa, sin las que no tienen significado', lineas.length === 2, String(lineas.length));
ok('orden alfabético sin mirar mayúsculas', lineas[0].includes('Arrancá') && lineas[1].includes('vamos viendo'));
ok('el borrador lleva su marca', lineas[0].endsWith('_sin confirmar_'));
ok('la confirmada no', !lineas[1].includes('sin confirmar'));
ok('ejemplo y etiquetas en la línea', lineas[0].includes('Ej.: «daleee arrancá».') && lineas[0].includes('[ritmo]'));
ok('el encabezado cuenta los pendientes', md.includes('_sin confirmar_ (1)'));
ok('el de Claude Code dice cómo anotar', md.includes('anotar.cjs') && md.startsWith('<!-- Generado'));

const paraAgentes = g.renderizar([
  { expresion: 'vamos viendo', significa: 'Ajustamos sobre la marcha.', confirmada: true },
  { expresion: 'Arrancá', significa: 'Empezá.', ejemplo: 'daleee arrancá', etiquetas: ['ritmo'] },
], { para: 'agentes' });
const lineasAgentes = paraAgentes.split('\n').filter((l) => l.startsWith('- **'));
ok('el de los agentes trae las mismas líneas', JSON.stringify(lineasAgentes) === JSON.stringify(lineas), JSON.stringify(lineasAgentes));
ok('el de los agentes no habla del CLI ni de Claude', !paraAgentes.includes('anotar.cjs') && !paraAgentes.includes('Claude') && !paraAgentes.includes('<!--'));

console.log('\n3. Anotar por línea de comandos');
const cli = (...args) => execFileSync(process.execPath, [path.join(APP, 'tools', 'anotar.cjs'), ...args],
  { env: { ...process.env, IDIOLECT_DATA: DIR }, encoding: 'utf8' });
cli('--expresion', 'holis', '--significa', 'Saludo relajado.', '--etiquetas', 'saludo');
let archivo = fs.readFileSync(path.join(DIR, 'glosario.md'), 'utf8');
ok('anota y regenera glosario.md', archivo.includes('- **holis** — Saludo relajado. [saludo] _sin confirmar_'));
const deAgentes = fs.readFileSync(path.join(DIR, 'glosario-agentes.md'), 'utf8');
ok('y regenera también glosario-agentes.md', deAgentes.includes('- **holis** — Saludo relajado. [saludo] _sin confirmar_') && !deAgentes.includes('anotar.cjs'));
cli('--expresion', 'Holis', '--ejemplo', 'holis CC', '--confirmada');
const todas = fs.readdirSync(path.join(DIR, 'entradas'));
archivo = fs.readFileSync(path.join(DIR, 'glosario.md'), 'utf8');
ok('la misma expresión con otra mayúscula actualiza, no duplica', todas.length === 1, String(todas.length));
ok('actualizar conserva lo que no se pasó', archivo.includes('Saludo relajado.') && archivo.includes('Ej.: «holis CC».'));
ok('--confirmada saca la marca', !archivo.includes('_sin confirmar_'));
let frenada = false;
try { cli('--expresion', 'holis', '--significa', 'Otra cosa.'); } catch { frenada = true; }
archivo = fs.readFileSync(path.join(DIR, 'glosario.md'), 'utf8');
ok('una propuesta no pisa una entrada confirmada', frenada && archivo.includes('Saludo relajado.') && !archivo.includes('Otra cosa.'));
let fallo = false;
try { cli('--expresion', 'nueva sin significado'); } catch { fallo = true; }
ok('una entrada nueva sin --significa se rechaza', fallo);
cli('--borrar', 'holis');
archivo = fs.readFileSync(path.join(DIR, 'glosario.md'), 'utf8');
ok('--borrar la saca del glosario', !archivo.includes('holis') && fs.readdirSync(path.join(DIR, 'entradas')).length === 0);

console.log('\n4. El renglón del renderer es el del archivo');
const formato = await import(pathToFileURL(path.join(APP, 'renderer', 'formato.js')).href);
const casos = [
  { expresion: 'vamos viendo', significa: 'Ajustamos sobre la marcha', confirmada: true },
  { expresion: '  Arrancá ', significa: 'Empezá.', ejemplo: 'daleee arrancá', etiquetas: ['Ritmo', 'ritmo', ''] },
  { expresion: 'chi', significa: 'Sí (en tierno)', notas: 'como «chi, dale»', etiquetas: 'cotidiano, Tono', confirmada: true },
  { expresion: 'lpm', significa: 'La puta madre…', ejemplo: 'rindo mañana, lpm!', notas: 'admite ironía', confirmada: false },
  { expresion: '¿qué onda?', significa: 'Hola, ¿cómo estás?', ejemplo: 'qué onda CC', confirmada: true },
  { expresion: 'huérfana', significa: '   ' },
];
const delArchivo = g.renderizar(casos).split('\n').filter((l) => l.startsWith('- **'));
const delRenderer = casos.filter(formato.llega).sort(formato.orden).map(formato.renglon);
ok('las mismas líneas, en el mismo orden', JSON.stringify(delRenderer) === JSON.stringify(delArchivo), `\n    ${JSON.stringify(delRenderer)}\n    ${JSON.stringify(delArchivo)}`);
const sinEtiquetas = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
ok('el pintado dice lo mismo que el texto', casos.filter(formato.llega).every((e) => sinEtiquetas(formato.renglonHTML(e)) === formato.renglon(e)));
const cab = formato.cabecera(g.renderizar(casos));
ok('la cabecera termina antes del primer renglón', cab.length > 3 && !cab.some((l) => l.startsWith('- **')) && cab[0].startsWith('<!--'));
ok('el CLI que nombra el glosario es el de Rad', g.renderizar(casos).includes('S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs'));

console.log('\n5. Lo que no se tiene que perder');
const store = require(path.join(APP, 'main', 'store.cjs'));
const col = store.collection('entradas');
const ENT = path.join(DIR, 'entradas');
const idApp = await col.nextId('e');
cli('--expresion', 'mientras', '--significa', 'La anotó el CLI con una a medio escribir en la app.');
const delCli = fs.readdirSync(ENT).filter((f) => f.endsWith('.json'));
ok('el CLI no toma el id que la app ya pidió', delCli.length === 1 && delCli[0] !== `${idApp}.json`, `${idApp} / ${delCli}`);
await col.save({ id: idApp, expresion: 'la de la app', significa: 'x' });
ok('guardarla suelta la reserva', !fs.existsSync(path.join(ENT, `${idApp}.reserva`)) && (await col.list()).length === 2);
const ids = await Promise.all([col.nextId('e'), col.nextId('e'), col.nextId('e')]);
ok('tres ids a la vez, tres distintos', new Set(ids).size === 3, ids.join());
await col.remove('e-9999');
ok('borrar lo que ya no está no es un error', true);
fs.mkdirSync(path.join(ENT, 'e-8888.json'));
let dijo = false;
try { await col.remove('e-8888'); } catch { dijo = true; }
ok('un borrado que falla se dice', dijo);
fs.rmdirSync(path.join(ENT, 'e-8888.json'));
fs.writeFileSync(path.join(ENT, 'e-0500.json'), '\uFEFF{"id":"e-0500","expresion":"con marca","significa":"BOM"}');
ok('un JSON con marca de orden (BOM) se lee', (await col.get('e-0500'))?.expresion === 'con marca');
let aviso = null;
store.avisarIlegible((a, b) => { aviso = [a, b]; });
fs.writeFileSync(path.join(ENT, 'e-0501.json'), '{"id":"e-0501",');
await col.list();
ok('uno roto se aparta y se avisa', aviso?.[0] === 'e-0501.json' && fs.existsSync(path.join(ENT, aviso[1])));
fs.writeFileSync(path.join(ENT, 'e-0502.json'), '');
setTimeout(() => fs.writeFileSync(path.join(ENT, 'e-0502.json'), '{"id":"e-0502","expresion":"a medias","significa":"x"}'), 60);
ok('uno que se está escribiendo no se aparta', (await col.get('e-0502'))?.expresion === 'a medias');
await Promise.all([g.exportar(), g.exportar(), g.exportar()]);
ok('exportar tres veces a la vez no deja .tmp', !fs.readdirSync(DIR).some((f) => f.endsWith('.tmp')));
const falla = (...a) => { try { cli(...a); return ''; } catch (e) { return String(e.stderr); } };
ok('una opción mal escrita se dice', falla('--expresion', 'x', '--significa', 'y', '--ejemplos', 'z').includes('--ejemplos'));
ok('una opción sin su valor se dice', falla('--expresion', 'x', '--significa').includes('necesita un valor'));
cli('--expresion=--raro', '--significa=empieza con guiones');
ok('un valor que empieza con guiones entra con =', fs.readFileSync(path.join(DIR, 'glosario.md'), 'utf8').includes('**--raro** — empieza con guiones.'));

console.log('\n6. Expresiones a evitar');
const TITULO = '# Expresiones a evitar';
ok('sin ninguna, el archivo no habla de ellas', !g.renderizar(casos).includes(TITULO) && !g.renderizar(casos).includes('Al final están'));
const aEvitar = [
  { clase: 'evitar', expresion: 'sin vueltas', mejor: 'decirlo directo', notas: 'suena a vendedor' },
  { clase: 'evitar', expresion: ' Al grano ' },
  { clase: 'evitar', expresion: 'empezar con «Excelente pregunta»', mejor: 'contestar.' },
  { clase: 'evitar', expresion: '  ', mejor: 'nada' },
];
for (const para of ['claude-code', 'agentes']) {
  const t = g.renderizar(casos, { para, evitar: aEvitar });
  const sec = t.slice(t.indexOf(TITULO)).split('\n').filter((l) => l.startsWith('- '));
  ok(`${para}: la sección, en orden y sin la vacía`, JSON.stringify(sec) === JSON.stringify([
    '- «Al grano»',
    '- empezar con «Excelente pregunta»: mejor contestar.',
    '- «sin vueltas»: mejor decirlo directo. (suena a vendedor)',
  ]), JSON.stringify(sec));
  ok(`${para}: va después del glosario y el principio lo avisa`, t.lastIndexOf('- **') < t.indexOf(TITULO) && t.indexOf('Al final están') < t.indexOf('- **') && t.includes('Al final están'));
  ok(`${para}: el glosario queda igual`, JSON.stringify(t.split('\n').filter((l) => l.startsWith('- **'))) === JSON.stringify(delArchivo));
  const armado = [...formato.CABEZA_EVITAR, ...aEvitar.filter(formato.llega).sort(formato.orden).map(formato.renglon), ''].join('\n');
  ok(`${para}: la del renderer es la del archivo`, t.endsWith(armado), `\n${armado}`);
}
ok('el pintado de una a evitar dice lo mismo que el texto', aEvitar.filter(formato.llega).every((e) => sinEtiquetas(formato.renglonHTML(e)) === formato.renglon(e)));
ok('con el glosario vacío, la cabecera no se come la sección', !formato.cabecera(g.renderizar([], { evitar: aEvitar })).includes(TITULO));

const leerDos = () => ['glosario.md', 'glosario-agentes.md'].map((f) => fs.readFileSync(path.join(DIR, f), 'utf8'));
const entradasAntes = fs.readdirSync(ENT).length;
cli('--evitar', 'sin vueltas', '--mejor', 'decirlo directo');
ok('--evitar llega a los dos archivos', leerDos().every((t) => t.includes('- «sin vueltas»: mejor decirlo directo.')));
ok('y no se mezcla con las entradas', fs.readdirSync(ENT).length === entradasAntes && fs.readdirSync(path.join(DIR, 'evitar')).join() === 'v-0001.json');
ok('una que ya está no se pisa sin --forzar', falla('--evitar', 'Sin Vueltas', '--mejor', 'otra').includes('ya está') && leerDos()[0].includes('decirlo directo'));
cli('--evitar', 'sin vueltas', '--notas', 'cansa', '--forzar');
ok('con --forzar cambia solo lo que se pasa', leerDos()[0].includes('- «sin vueltas»: mejor decirlo directo. (cansa)'));
ok('--evitar con campos del glosario se rechaza', falla('--evitar', 'x', '--significa', 'y').includes('--significa'));
ok('--mejor suelto se rechaza', falla('--mejor', 'y').includes('--evitar'));
ok('--listar la muestra', cli('--listar').includes('v-0001  sin vueltas'));
ok('--borrar no la toca', falla('--borrar', 'sin vueltas').includes('No hay ninguna'));
cli('--permitir', 'sin vueltas');
ok('--permitir la saca, y con ella la sección', leerDos().every((t) => !t.includes(TITULO) && !t.includes('sin vueltas')));

fs.rmSync(DIR, { recursive: true, force: true });
console.log(`\n═══ ${pass} ok · ${fail} fallas ═══`);
process.exit(fail ? 1 : 0);
