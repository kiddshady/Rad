// Exportar un chat a Markdown (apps/BlackCode/renderer/exportar.js), con node
// pelado: el módulo no importa nada, así que se carga tal cual.
//
// Lo que se prueba es el formato que Fran aprobó (1.9.0): el título, el agente
// y la fecha arriba, una raya, y cada turno con su nombre en negrita y lo que
// se dijo tal cual; sin horas ni tools; un turno del agente partido en tramos,
// junto; las imágenes y los archivos como marcas; una respuesta cortada, con
// su nota; y el nombre del archivo, sin lo que Windows no acepta.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// (como texto: importado por su ruta, node avisa que el paquete no dice «type: module»)
const fuente = fs.readFileSync(path.join(ROOT, 'apps', 'BlackCode', 'renderer', 'exportar.js'), 'utf8');
const { chatAMarkdown, nombreDeArchivo } = await import(`data:text/javascript,${encodeURIComponent(fuente)}`);

const failures = [];
let hechas = 0;
const t = (name, got, want) => { hechas++; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}\n      esperaba ${JSON.stringify(want)}\n      dio      ${JSON.stringify(got)}`); };
const ok = (name, cond, extra = '') => { hechas++; if (!cond) failures.push(`${name}${extra ? `  → ${String(extra).slice(0, 600)}` : ''}`); };

const chat = { titulo: 'Diseño de íconos para canvas', creado: new Date(2026, 10, 25, 9, 0).getTime() };
const md = chatAMarkdown({
  chat,
  agente: 'Zac',
  yo: 'Fran',
  mensajes: [
    { id: '1', rol: 'user', texto: 'armame una hoja de íconos', t: 1 },
    { id: '2', rol: 'assistant', texto: 'Dale, la armo.', estado: 'ok' },
    { id: '3', rol: 'tool', tool: 'fs_write', texto: 'C:\\iconos\\hoja.html', estado: 'ok', salida: 'wrote 12 KB' },
    { id: '4', rol: 'assistant', texto: '## Listo\n\n- una\n- dos', estado: 'ok', tools: [{ status: 'ok' }] },
    { id: '5', rol: 'user', texto: 'mirá esto', imagenes: ['data:image/png;base64,AA', 'data:image/png;base64,BB'], archivos: [{ name: 'notas.txt', content: 'secreto' }] },
    { id: '6', rol: 'assistant', texto: '', estado: 'ok' },
    { id: '7', rol: 'tool', tool: 'screen_capture', texto: 'screen', estado: 'ok', imagenes: [{ name: 'screen_capture.jpg', dataUrl: 'data:image/jpeg;base64,CC' }] },
    { id: '8', rol: 'assistant', texto: 'Ahí está la captura', estado: 'frenado' },
    { id: '9', rol: 'user', texto: 'y ahora?' },
    { id: '10', rol: 'assistant', texto: '', estado: 'error', nota: 'The Anthropic key was rejected.' },
  ],
});

const esperado = [
  '# Diseño de íconos para canvas',
  'Zac · 25/11/2026',
  '---',
  '**Fran**\n\narmame una hoja de íconos',
  '**Zac**\n\nDale, la armo.\n\n## Listo\n\n- una\n- dos',
  '**Fran**\n\nmirá esto\n\n[2 images] [file: notas.txt]',
  '**Zac**\n\n[image]\n\nAhí está la captura\n\n_(Stopped.)_',
  '**Fran**\n\ny ahora?',
  '**Zac**\n\n_(The Anthropic key was rejected.)_',
].join('\n\n') + '\n';
t('el chat entero, en el formato aprobado', md, esperado);
ok('sin tools ni lo que devolvieron', !md.includes('fs_write') && !md.includes('wrote 12 KB') && !md.includes('screen_capture'));
ok('sin el contenido de un archivo adjunto', !md.includes('secreto'));
ok('un turno partido en tramos va en un solo bloque', (md.match(/\*\*Zac\*\*/g) ?? []).length === 3);

t('sin nombre del usuario ni del agente: You y Agent', chatAMarkdown({ chat: { titulo: 'X' }, mensajes: [{ rol: 'user', texto: 'hola' }, { rol: 'assistant', texto: 'chau', estado: 'ok' }] }),
  '# X\n\nAgent\n\n---\n\n**You**\n\nhola\n\n**Agent**\n\nchau\n');
t('un turno del agente que solo corrió tools (sin decir nada) no deja un bloque vacío', chatAMarkdown({ chat: { titulo: 'X' }, agente: 'Zac', mensajes: [{ rol: 'user', texto: 'listá' }, { rol: 'assistant', texto: '', estado: 'ok' }, { rol: 'tool', tool: 'fs_read', texto: 'a', estado: 'ok' }] }),
  '# X\n\nZac\n\n---\n\n**You**\n\nlistá\n');
t('un mensaje del usuario solo con una imagen', chatAMarkdown({ chat: { titulo: 'X' }, mensajes: [{ rol: 'user', texto: '', imagenes: ['data:'] }] }), '# X\n\nAgent\n\n---\n\n**You**\n\n[image]\n');
t('sin título', chatAMarkdown({ chat: {}, mensajes: [] }), '# Chat\n\nAgent\n\n---\n');

t('el nombre del archivo es el título', nombreDeArchivo('Diseño de íconos para canvas'), 'Diseño de íconos para canvas.md');
t('sin lo que Windows no acepta', nombreDeArchivo('a/b: c*d?'), 'a b c d.md');
t('sin punto ni espacio al final', nombreDeArchivo('Notas. '), 'Notas.md');
t('vacío', nombreDeArchivo('  '), 'Chat.md');
ok('largo, cortado', nombreDeArchivo('x'.repeat(200)).length === 83);
t('con otra extensión', nombreDeArchivo('Chat: prueba', 'html'), 'Chat prueba.html');

// ---------- El export para analizar (1.45.0): .md completo y .html ----------
// Un chat de prueba con todo lo que puede pasar: horas, dos modelos, tools con
// sus argumentos (y una de un subagente colgada de su delegate), una salida
// cortada, un error, un adjunto con contenido, un turno de voz, un texto del
// modelo con comillas invertidas y un título markdown, y uno que falló.
const { chatAMarkdownCompleto, chatAHtml, analizar, cercado, duracion } = await import(`data:text/javascript,${encodeURIComponent(fuente)}`);
const T0 = new Date(2026, 11, 4, 15, 0, 0).getTime();
const contexto = {
  app: { version: '9.9.9' },
  exportado: T0 + 3600000,
  yo: 'Fran',
  chat: { id: 'c1', titulo: 'Prueba <de> tools', creado: T0, tocado: T0 + 60000, carpeta: 'S:\\tools\\x' },
  agente: {
    nombre: 'Zac', proveedor: 'anthropic', proveedorNombre: 'Anthropic', modelo: 'claude-opus-5-5', modeloNombre: 'Opus 5.5', modeloConTools: true,
    instrucciones: 'Sé breve.\n```\nojo con las cercas\n```', toolsPorGrupo: [{ grupo: 'Files', tools: ['fs_read', 'fs_write'] }, { grupo: 'Commands', tools: ['shell'] }], memoria: true, glosario: false,
  },
  ajustes: { modoTools: 'manual', buscador: 'duckduckgo', subagentes: {}, titulos: true },
};
const msgs = [
  { id: 'u1', rol: 'user', texto: 'listá la carpeta', t: T0, archivos: [{ name: 'notas.txt', size: 2048, content: 'contenido del adjunto' }] },
  { id: 'a1', rol: 'assistant', texto: 'Voy.', estado: 'ok', modelo: 'claude-opus-5-5' },
  { id: 'r1:1', rol: 'tool', tool: 'shell', texto: 'dir', estado: 'ok', ms: 320, salida: 'a.txt\nb.txt', args: '{"command":"dir","password":"<hidden>"}' },
  { id: 'r1:2', rol: 'tool', tool: 'delegate', texto: 'buscar', estado: 'ok', ms: 5000, salida: 'informe', args: '{"brief":"x"}' },
  { id: 'r1:2:1', rol: 'tool', tool: 'fs_read', texto: 'a.txt', estado: 'error', ms: 12, salida: 'error: no existe', sub: 'r1:2', subN: 1, args: '{"path":"a.txt"}' },
  { id: 'r1:3', rol: 'tool', tool: 'fs_read', texto: 'viejo', estado: 'ok', ms: 5, salida: 'x'.repeat(600), cortada: true },
  { id: 'a2', rol: 'assistant', texto: '# Listo\n\nUsé `dir` y ```raro```.', estado: 'ok', modelo: 'claude-opus-5-5', t: T0 + 12400, tools: [{ name: 'shell', status: 'ok' }] },
  { id: 'u2', rol: 'user', texto: 'y ahora?', t: T0 + 30000, voz: true },
  { id: 'a3', rol: 'assistant', texto: '', estado: 'error', nota: 'The key was rejected.', modelo: 'venice-x', t: T0 + 31000 },
];
const an = analizar(msgs);
t('turnos', an.resumen.turnos, 2);
t('tools contadas (con la del subagente)', [an.resumen.tools, an.resumen.toolsSub], [4, 1]);
t('la del subagente cuelga de su delegate', an.turnos[0].partes.filter((p) => p.tipo === 'tool').map((p) => [p.m.tool, p.subs.length]), [['shell', 0], ['delegate', 1], ['fs_read', 0]]);
t('estados de las tools', an.resumen.porEstado, { ok: 3, error: 1 });
t('tiempo de respuesta del turno', an.turnos[0].ms, 12400);
t('modelos usados', an.resumen.modelos, ['claude-opus-5-5', 'venice-x']);
t('turnos que no terminaron bien', an.resumen.turnosConProblema, 1);
t('duraciones', [duracion(320), duracion(12400), duracion(65000), duracion(3720000)], ['320 ms', '12.4 s', '1 min 05 s', '1 h 02 min']);
ok('una cerca más larga que lo de adentro', cercado('a ```` b').startsWith('`````\n'));

const mdc = chatAMarkdownCompleto(contexto, msgs);
for (const [que, cosa] of [
  ['el título', '# Prueba <de> tools'],
  ['la versión y la hora del export', 'BlackCode 9.9.9 on 04/12/2026 16:00:00'],
  ['el modelo actual del agente', '`claude-opus-5-5`'],
  ['las tools prendidas por grupo', '- Files: fs_read, fs_write'],
  ['las instrucciones, cercadas con más comillas que las suyas', '````text\nSé breve.'],
  ['el modo de aprobación', 'manual (risky tools ask first)'],
  ['la tabla de tools', '| `fs_read` | 2 | 1 | 1 | 0 |'],
  ['el turno con su hora', '### Turn 1 · 04/12/2026 15:00:00'],
  ['el canal de un turno de voz', '**Fran** (spoken (microphone), sent 15:00:30)'],
  ['los argumentos lindos', '"command": "dir"'],
  ['la salida', 'a.txt\nb.txt'],
  ['la del subagente, numerada debajo de su delegate', '##### Tool call 2.1 · `fs_read` · error · 12 ms · subagent 1'],
  ['una fila sin argumentos lo dice', 'Arguments: not recorded'],
  ['una salida cortada lo dice', 'Output (cut: only the beginning was kept)'],
  ['el texto del modelo tal cual, cercado', '````markdown\n# Listo\n\nUsé `dir` y ```raro```.\n````'],
  ['el tiempo de respuesta', 'answered in 12.4 s'],
  ['el contenido del adjunto', 'contenido del adjunto'],
  ['el error del turno', '> **Note:** The key was rejected.'],
]) ok(`md completo: ${que}`, mdc.includes(cosa), mdc.slice(0, 300));
// (fuera de los bloques cercados: lo de adentro es texto)
const fueraDeCercas = (md) => {
  const out = [];
  let cerca = null;
  for (const l of md.split('\n')) {
    const m = l.match(/^(`{3,})/);
    if (cerca) { if (m && m[1].length >= cerca.length && l.trim() === m[1]) cerca = null; continue; }
    if (m) { cerca = m[1]; continue; }
    out.push(l);
  }
  return out.join('\n');
};
ok('md completo: el título del modelo no se vuelve un título del informe', !/^#+ Listo/m.test(fueraDeCercas(mdc)) && /^# Listo/m.test(mdc));
ok('md completo: toda cerca se cierra', fueraDeCercas(mdc).includes('## Conversation') && fueraDeCercas(mdc).includes('Note:** The key was rejected'));

const html = chatAHtml(contexto, msgs, { iconos: { chevron: '<svg class="chev-test"></svg>', tool: (n) => `<svg data-t="${n}"></svg>` } });
ok('html: es un documento', html.startsWith('<!DOCTYPE html>') && html.trimEnd().endsWith('</html>'));
ok('html: el título escapado', html.includes('<h1>Prueba &lt;de&gt; tools</h1>') && !html.includes('<de>'));
ok('html: solo oscuro', html.includes('color-scheme:dark') && html.includes('<meta name="color-scheme" content="dark">'));
ok('html: cada tool en su desplegable, con sus argumentos', (html.match(/<details class="tool"/g) ?? []).length === 4 && html.includes('&quot;command&quot;: &quot;dir&quot;'));
ok('html: los íconos llegan de afuera', html.includes('data-t="shell"') && html.includes('chev-test'));
ok('html: sin el pintor de la app, el texto va escapado', html.includes('Usé `dir`') && !html.includes('<h3'));
ok('html: el error del turno', html.includes('The key was rejected.'));
ok('html: las instrucciones', html.includes('Sé breve.'));
ok('html: una imagen que no es data:image no entra', !chatAHtml(contexto, [{ rol: 'user', texto: 'x', imagenes: ['javascript:alert(1)'] }]).includes('javascript:'));
ok('html: el md que arma la app entra tal cual', chatAHtml(contexto, msgs, { md: () => '<p class="pintado">x</p>' }).includes('<p class="pintado">x</p>'));
ok('html: sin glifos de flechas ni tildes', !/[\u2190-\u21ff\u2713\u2714\u2715\u2716\u2717\u2718\u25b6\u25bc\u25b8\u25be]/.test(html));
const conFuente = chatAHtml(contexto, msgs, { fuentes: { ui: 'data:font/woff2;base64,AAAA', mono: 'https://afuera/x.woff2' } });
ok('html: una fuente embebida entra; una de afuera, no', conFuente.includes("font-family:'Inter';src:url(data:font/woff2;base64,AAAA)") && !conFuente.includes('https://afuera'));

if (failures.length) {
  console.log(`test-blackcode-exportar: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.log('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-exportar: ok (${hechas} comprobaciones: el formato aprobado, sin tools ni horas, los tramos juntos, las marcas de imágenes y archivos, las notas de una respuesta cortada o fallida, los nombres de fábrica y el nombre del archivo; y el export para analizar: turnos, tools con sus argumentos y las de un subagente bajo su delegate, tiempos, modelos, cercas que aguantan, y el .html escapado, oscuro y sin glifos)`);
