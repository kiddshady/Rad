// Capturas de BlackCode, escena por escena, para mirarlo sin abrirlo.
//
//   node tools/shots-blackcode.mjs              todas las escenas
//   node tools/shots-blackcode.mjs chat ajustes solo esas
//   node tools/shots-blackcode.mjs --skin graphite chat
//                                               con otra piel (de las que ofrece
//                                               Settings › Appearance); la foto
//                                               sale como blackcode-graphite-<escena>.png
//
// Cada escena abre BlackCode en modo humo (sin foco, con datos descartables y
// el proveedor simulado: no toca la red ni gasta un token), lo llena con
// datos de mentira, corre su guion adentro de la página y saca la foto.
// Quedan en .smoke/shots/blackcode-<escena>.png. No reemplaza al humo: acá no
// se mide nada, solo se mira.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electron = require('electron');
const OUT = path.join(ROOT, '.smoke', 'shots');

// Lo que comparten los guiones. Los módulos de la app se importan con la
// misma dirección que usa ella: es la misma instancia, así que lo que se
// crea acá aparece en la interfaz como si se hubiera hecho a mano.
const PRELUDE = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// (Settings es un modal con pestañas: «ir» es abrirlo, y view('ajustes') es lo de adentro.
// La pestaña sale de la tarjeta que se pida ver: irA('acerca') la pone a la vista.)
const go = async (id) => { document.querySelector('.rad-tab[data-view="' + id + '"]').click(); await sleep(id === 'ajustes' ? 900 : 600); };
const view = (id) => (id === 'ajustes' ? document.querySelector('.dm-ajustes') : document.querySelector('.rad-view[data-view="' + id + '"]'));
const pestana = async (id) => { view('ajustes').querySelector('.dm-ajustes-tab[data-tab="' + id + '"]').click(); await sleep(600); };
const datos = await import('/datos.js');
const llave = await import('/llave.js');
const blackcode = datos.agenteActual();
datos.editarAgente(blackcode.id, { nombre: 'BlackCode', proveedor: 'anthropic', modelo: blackcode.modelo, instrucciones: 'You are my coworker: direct, no beating around the bush, and you tell me when I am getting something wrong.' });
const galeno = datos.crearAgente({ nombre: 'Galen', proveedor: 'anthropic', modelo: 'claude-haiku-5-5', instrucciones: 'You are a pharmacist on call. Answer short and clear, and say when it is time to see a doctor.' });
const tutor = datos.crearAgente({ nombre: 'Medicinal Chemistry tutor', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: 'You quiz me on Medicinal Chemistry: one question at a time, above my level, and you correct me on my own answer.' });
const oraculo = datos.crearAgente({ nombre: 'Oracle', proveedor: 'venice', modelo: 'deepseek-v4-1-flash-1017-uncensored', instrucciones: 'You answer with no filter and no lectures. If you do not know something, you say so.' });
const charla = async (agente, titulo, texto) => {
  const c = datos.crearChat(agente.id);
  await datos.enviar(c.id, texto);
  datos.renombrarChat(c.id, titulo);
  return c;
};
const quietos = async () => { for (let i = 0; i < 200 && datos.algunoRespondiendo(); i++) await sleep(60); await sleep(500); };
`;

const SCENES = {
  chat: `
    await charla(galeno, 'Ibuprofen and paracetamol', 'Can they be alternated?');
    await charla(blackcode, 'Study plan for the Biochemistry final', 'Put together a study plan for me.');
    await charla(blackcode, 'Names for the app', 'Give me some name ideas.');
    const c = await charla(blackcode, 'How an answer arrives', 'Can you show me what an answer looks like as it arrives?');
    await quietos();
    datos.elegirChat(c.id);
    await sleep(700);
    document.querySelector('.dm-hilo:not([data-rad-leaving])').scrollTop = 0;
    await sleep(500);`,
  respondiendo: `
    const c = await charla(blackcode, 'How an answer arrives', 'Can you show me what an answer looks like as it arrives?');
    await sleep(1500);`,
  agentes: `
    await charla(galeno, 'Ibuprofen and paracetamol', 'Can they be alternated?');
    await charla(blackcode, 'Study plan for the Biochemistry final', 'Put together a study plan for me.');
    await charla(blackcode, 'Names for the app', 'Give me some name ideas.');
    await quietos();
    await go('agentes');`,
  agente: `
    await go('agentes');
    [...view('agentes').querySelectorAll('[data-accion="editar"]')].at(-1).click();
    await sleep(900);`,
  venice: `
    const c = await charla(oraculo, 'Straight to the point', 'Which model are you?');
    await quietos();
    datos.elegirChat(c.id);
    await sleep(700);
    document.querySelector('.dm-hilo:not([data-rad-leaving])').scrollTop = 0;
    await sleep(500);`,
  // OpenRouter (3/12/2026): el selector con buscador abierto, sin buscar y
  // buscando, y su tarjeta en Settings › Providers.
  openrouter: `
    datos.crearAgente({ nombre: 'Zac', proveedor: 'openrouter', modelo: 'z-ai/glm-5.4', instrucciones: 'You are Zac.' });
    datos.fijar('openrouter', 'z-ai/glm-5.4');
    datos.fijar('openrouter', 'z-ai/glm-5.3');
    await go('agentes');
    [...view('agentes').querySelectorAll('[data-accion="editar"]')].at(-1).click();
    await sleep(900);
    document.querySelector('.dm-form [data-campo="modelo"][data-activo]').click();
    await sleep(700);`,
  'openrouter-buscar': `
    datos.crearAgente({ nombre: 'Zac', proveedor: 'openrouter', modelo: 'z-ai/glm-5.4', instrucciones: 'You are Zac.' });
    datos.fijar('openrouter', 'z-ai/glm-5.4');
    await go('agentes');
    [...view('agentes').querySelectorAll('[data-accion="editar"]')].at(-1).click();
    await sleep(900);
    document.querySelector('.dm-form [data-campo="modelo"][data-activo]').click();
    await sleep(500);
    const b = document.querySelector('.dm-selmod-buscar');
    b.value = 'filler 1';
    b.dispatchEvent(new Event('input'));
    await sleep(800);`,
  'openrouter-llave': `
    await llave.guardar('openrouter', 'sk-or-v1-captura-de-blackcode-no-es-una-llave-2222');
    datos.fijar('openrouter', 'z-ai/glm-5.4');
    datos.fijar('openrouter', 'z-ai/glm-5.3');
    await go('ajustes');
    await pestana('providers');
    await sleep(600);
    view('ajustes').querySelector('[data-proveedor="openrouter"]').scrollIntoView({ block: 'center' });
    await sleep(1400);`,
  ajustes: `
    await llave.guardar('anthropic', 'sk-ant-api03-captura-de-blackcode-no-es-una-llave-0000');
    await llave.guardar('venice', 'venice-captura-de-blackcode-no-es-una-llave-1111');
    await go('ajustes');
    await sleep(1400);`,
  'llave-rechazada': `
    await llave.guardar('anthropic', 'sk-ant-api03-captura-sin-workspace-no-es-una-llave-0000');
    await go('ajustes');
    await sleep(1400);`,
  'llave-comprobando': `
    await go('ajustes');
    llave.guardar('anthropic', 'sk-ant-api03-captura-de-blackcode-no-es-una-llave-0000');
    await sleep(330);`,
  about: `
    await go('ajustes');
    const act = await import('/actualizacion.js');
    act.recibir({ state: 'available', version: '0.4.0' });
    await pestana('about');
    await sleep(900);`,
  tools: `
    datos.ponerModoTools('auto');
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: 'You keep my notes in order.', tools: ['fs_read', 'fs_write', 'fs_edit', 'fs_delete', 'code_search', 'shell_exec', 'cmd_exec'] });
    const c = datos.crearChat(t.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_write', args: { path: 'notes.md', content: '# Notes\\n\\n- one\\n- two\\n' } }]) + ' ;; ' + JSON.stringify([{ name: 'fs_read', args: { paths: ['notes.md'] } }, { name: 'shell_exec', args: { command: 'Get-Date -Format yyyy' } }, { name: 'fs_read', args: { paths: ['missing.txt'] } }]));
    await quietos();
    datos.renombrarChat(c.id, 'Notes in order');
    await sleep(600);
    [...document.querySelectorAll('.dm-tool')].find((n) => n.dataset.tool === 'fs_read').querySelector('.dm-tool-cabeza').click();
    await sleep(700);`,
  permiso: `
    datos.ponerModoTools('auto');
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: '', tools: ['fs_read', 'fs_write', 'fs_edit'] });
    const c = datos.crearChat(t.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_write', args: { path: 'notes.md', content: '# Notes\\n\\n- one\\n- two\\n- three\\n' } }]));
    await quietos();
    datos.ponerModoTools('manual');
    datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_edit', args: { path: 'notes.md', edits: [{ old: '- two', new: '- two, and a half' }] } }]));
    await sleep(1600);`,
  // Settings > Tools con las que ya no preguntan (1.40.0): dos chats, cada
  // uno con lo que se tildó en sus tarjetas.
  confiadas: `
    datos.ponerModoTools('manual');
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: '', tools: ['fs_read', 'fs_write', 'shell_exec'] });
    const aprobar = async (n) => {
      for (let i = 0; i < n; i++) {
        let m = null;
        for (let k = 0; k < 100 && !m; k++) { m = [...document.querySelectorAll('.rad-modal[data-permiso]')].find((x) => x.dataset.state === 'open'); if (!m) await sleep(50); }
        m?.querySelector('.rad-check input')?.click();
        m?.querySelector('.rad-button[data-variant="primary"]')?.click();
        await sleep(500);
      }
    };
    const a = datos.crearChat(t.id);
    datos.enviar(a.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_write', args: { path: 'notes.md', content: 'one\\n' } }, { name: 'fs_read', args: { paths: ['notes.md'] } }, { name: 'shell_exec', args: { command: 'Get-Date' } }]));
    await aprobar(3);
    await quietos();
    datos.renombrarChat(a.id, 'Notes in order');
    const b = datos.crearChat(t.id);
    datos.enviar(b.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_read', args: { paths: ['notes.md'] } }]));
    await aprobar(1);
    await quietos();
    datos.renombrarChat(b.id, 'Read the notes');
    await go('ajustes');
    await pestana('tools');
    view('ajustes').querySelector('[data-tarjeta="tools"]').scrollIntoView({ block: 'center' });
    await sleep(1200);`,
  'agente-tools': `
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: 'You keep my notes in order.', tools: ['fs_read', 'fs_write', 'fs_edit', 'fs_delete', 'code_search'] });
    await go('agentes');
    [...view('agentes').querySelectorAll('[data-accion="editar"]')].at(-1).click();
    await sleep(900);`,
  // Las tools de la segunda etapa. La pantalla que se captura es la de mentira
  // del proveedor simulado (un degradé), no el escritorio.
  captura: `
    datos.ponerModoTools('auto');
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: '', tools: ['run_code', 'db_query', 'screen_capture'] });
    const c = datos.crearChat(t.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'run_code', args: { language: 'node', code: 'console.log(6 * 7)' } }, { name: 'db_query', args: { sql: 'SELECT 42 AS answer' } }, { name: 'screen_capture', args: {} }]));
    await quietos();
    datos.renombrarChat(c.id, 'A look at the screen');
    await sleep(1200);
    const hilo = document.querySelector('.dm-hilo:not([data-rad-leaving])');
    hilo.scrollTop = hilo.scrollHeight;
    await sleep(600);`,
  // El botón de tools de la conversación, con su menú abierto.
  'menu-tools': `
    const c = await charla(blackcode, 'Names for the app', 'Give me some name ideas.');
    await quietos();
    datos.elegirChat(c.id);
    datos.ponerTools(blackcode.id, ['fs_read', 'fs_write', 'fs_edit', 'fs_delete', 'code_search', 'run_code']);
    await sleep(700);
    document.querySelector('[data-accion="tools"]').click();
    await sleep(900);`,
  // Fórmulas en LaTeX, en bloque, en línea y de química.
  formulas: `
    const c = await charla(blackcode, 'Thermite', 'MATH please');
    await quietos();
    datos.elegirChat(c.id);
    await sleep(1500);`,
  // El canvas: un documento abierto al lado de la conversación, y uno de código.
  canvas: `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'canvas', args: { action: 'create', title: 'sum.js', kind: 'code', language: 'js', content: "// Michaelis–Menten\\nexport function rate(vmax, km, s) {\\n  return (vmax * s) / (km + s);\\n}\\n\\nfor (const s of [0.5, 1, 2, 5, 10]) {\\n  console.log(s, rate(100, 2, s).toFixed(1));\\n}" } }, { name: 'canvas', args: { action: 'create', title: 'Study plan', kind: 'document', content: "# Study plan: Biochemistry final\\n\\nThree weeks, two units per day.\\n\\n## Week 1\\n\\n- Glycolysis and its regulation\\n- Krebs cycle: $\\\\ce{Acetyl-CoA + 3NAD+ -> 2CO2 + 3NADH}$\\n- Oxidative phosphorylation\\n\\n## Week 2\\n\\n| Day | Topic | Hours |\\n|---|---|---|\\n| Mon | Lipids | 3 |\\n| Tue | Amino acids | 4 |\\n\\n> Review the enzymes list every night." } }]));
    await quietos();
    datos.renombrarChat(c.id, 'Plan for the final');
    await sleep(1500);`,
  'canvas-codigo': `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'canvas', args: { action: 'create', title: 'Study plan', kind: 'document', content: '# Plan' } }, { name: 'canvas', args: { action: 'create', title: 'rate.js', kind: 'code', language: 'js', content: "// Michaelis–Menten\\nexport function rate(vmax, km, s) {\\n  return (vmax * s) / (km + s);\\n}\\n\\nfor (const s of [0.5, 1, 2, 5, 10]) {\\n  console.log(s, rate(100, 2, s).toFixed(1));\\n}" } }]));
    await quietos();
    datos.renombrarChat(c.id, 'Enzyme kinetics');
    await sleep(1500);`,
  'canvas-biblioteca': `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'canvas', args: { action: 'create', title: 'Study plan', kind: 'document', content: '# Plan' } }, { name: 'canvas', args: { action: 'create', title: 'rate.js', kind: 'code', language: 'js', content: 'x' } }, { name: 'canvas', args: { action: 'create', title: 'Old notes', kind: 'document', content: 'old' } }]));
    await quietos();
    datos.renombrarChat(c.id, 'Enzyme kinetics');
    await sleep(900);
    document.querySelector('[data-accion="canvas-biblioteca"]').click();
    await sleep(1200);`,
  // El navegador. La página es una capa nativa que la captura de la ventana
  // no trae: se le pide su foto y se la pone en el hueco (es lo que se ve).
  navegador: `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'browser_navigate', args: { url: 'https://example.com' } }, { name: 'browser_read', args: {} }]));
    await quietos();
    datos.renombrarChat(c.id, 'A page to read');
    await sleep(1800);
    const foto = await window.rad.invoke('browser:freeze');
    const hueco = document.querySelector('.dm-nav-hueco');
    if (foto) { hueco.querySelector('.dm-nav-foto').src = foto; hueco.setAttribute('data-foto', ''); }
    await sleep(500);`,
  // Los marcadores, con el menú de uno (clic derecho).
  'navegador-marcadores': `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'browser_navigate', args: { url: 'https://example.com' } }]));
    await quietos();
    for (const [url, title] of [['https://example.org/docs', 'Docs'], ['https://example.net/news', 'News'], ['https://example.com/mail', 'Mail']]) await window.rad.invoke('browser:fav-toggle', { url, title });
    document.querySelector('[data-accion="nav-estrella"]').click();
    await sleep(1500);
    document.querySelector('[data-accion="nav-favoritos"]').click();
    await sleep(600);
    const fila = document.querySelectorAll('.rad-menu-item')[1];
    const r = fila.getBoundingClientRect();
    fila.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 40, clientY: r.top + 14 }));
    await sleep(700);`,
  // La memoria: el texto fijo y la lista, con una entrada con detalle.
  memoria: `
    const agente = (await import('/datos.js')).agenteActual().id;
    await window.rad.invoke('memoria:core', { agente, texto: 'I study pharmacy and build my own desktop apps.\\nAnswer short and direct, and tell me when I am getting something wrong.', base: '' });
    for (const [hecho, detalle] of [['Uses PowerShell 7 with a profile of their own', ''], ['Is building a chat app with several agents', 'It runs on a framework of their own. The agents have tools, a canvas, a browser and a terminal.'], ['Has the Biochemistry final in December: an oral exam', ''], ['Prefers dark interfaces, with every change animated', '']]) await window.rad.invoke('memoria:agregar', { agente, hecho, detalle });
    await go('memoria');
    await sleep(900);`,
  // Las skills: dos del usuario, una apagada, y una propuesta de un agente esperando.
  skills: `
    datos.ponerModoTools('auto');
    const guardar = (nombre, descripcion, cuerpo) => window.rad.invoke('skills:guardar', { nombre, descripcion, cuerpo });
    await guardar('release-app', 'Use it when I ask to publish a new version of one of my apps', '# Release\\n\\n1. Run the tests.\\n2. Bump the version.\\n3. Write the changelog.');
    await guardar('study-summary', 'Use it when I ask for a summary to study from', 'Short sections, one idea each.');
    await guardar('old-format', 'Use it for reports in the old format', 'Not used any more.');
    await window.rad.invoke('skills:activar', { nombre: 'old-format', activa: false });
    const c = datos.crearChat(blackcode.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'create_skill', args: { name: 'weekly-report', description: 'Use it when I ask for the weekly report', body: '# Weekly report\\n\\n1. Read the notes of the week.\\n2. Three bullets per project.' } }]));
    await quietos();
    await go('skills');
    await sleep(900);`,
  // La carpeta de trabajo del chat, debajo del campo, con su menú abierto.
  carpeta: `
    await charla(blackcode, 'Names for the app', 'Give me some name ideas.');
    await quietos();
    datos.ponerCarpeta(datos.chatActual().id, 'S:\\\\tools\\\\Rad\\\\apps\\\\BlackCode');
    await sleep(700);
    document.querySelector('[data-accion="carpeta"]').click();
    await sleep(900);`,
  // …y la carpeta de inicio, en Settings.
  'carpeta-inicio': `
    await go('ajustes');
    await pestana('general');
    await sleep(700);`,
  // La terminal: la shell del panel (en las capturas, cmd y no la del usuario).
  terminal: `
    await charla(blackcode, 'Names for the app', 'Give me some name ideas.');
    await quietos();
    document.querySelector('[data-accion="terminal"]').click();
    for (let i = 0; i < 160 && !document.querySelector('.dm-term-cuerpo .xterm-rows'); i++) await sleep(50);
    await sleep(1500);
    document.querySelector('.dm-term-cuerpo .xterm-helper-textarea').dispatchEvent(new FocusEvent('focus'));
    for (const linea of ['cls', 'prompt $E[38;2;140;140;140mblackcode$E[0m$G ', 'echo The shell of the panel', 'dir /b']) { await window.rad.invoke('term:input', linea + '\\r'); await sleep(500); }
    await sleep(900);
    // (sin el foco de la ventana xterm dibuja el cursor en contorno: acá se lo muestra como se ve al usarla)
    const cursor = document.querySelector('.dm-term-cuerpo .xterm-cursor');
    if (cursor) { cursor.classList.remove('xterm-cursor-outline'); cursor.classList.add('xterm-cursor-block'); }
    await sleep(300);`,
  // Un dibujo de bloques con fondo de 24 bits (la mascota de Claude Code) y un
  // marco: ni rayas ni costuras. BLOQUES_LETRA=<px> lo saca con el zoom puesto.
  'terminal-bloques': `
    document.querySelector('[data-accion="terminal"]').click();
    for (let i = 0; i < 160 && !document.querySelector('.dm-term-cuerpo .xterm-rows'); i++) await sleep(50);
    await sleep(1500);
    for (let d = ${Number(process.env.BLOQUES_LETRA) || 14} - 14; d; d -= Math.sign(d)) document.querySelector('.dm-term-cuerpo .xterm-helper-textarea').dispatchEvent(new KeyboardEvent('keydown', { key: d > 0 ? '+' : '-', ctrlKey: true, bubbles: true, cancelable: true }));
    const N = '$E[38;2;215;119;87m', F = '$E[48;2;0;0;0m', S = '$E[49m';
    const dibujo = ['$S' + N + '▐▛' + F + '███' + S + '▜▌$E[0m  Claude Code', N + '▝▜' + F + '█████' + S + '▛▘$E[0m', N + '  ▘▘ ▝▝$E[0m', '┌──────┬─────┐', '│ box  │ ok  │', '└──────┴─────┘', '$G '].join('$_');
    for (const linea of ['chcp 65001', 'prompt ' + dibujo, 'cls']) { await window.rad.invoke('term:input', linea + '\\r'); await sleep(700); }
    await sleep(700);`,
  // El navegador estirado con la manija: crece por encima de la conversación.
  'navegador-estirado': `
    datos.ponerModoTools('auto');
    const c = await charla(blackcode, 'A page to read', 'Can you show me what an answer looks like as it arrives?');
    await quietos();
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'browser_navigate', args: { url: 'https://example.com' } }]));
    await quietos();
    await sleep(1500);
    const manija = document.querySelector('.dm-nav-manija');
    const x0 = manija.getBoundingClientRect().left + 4;
    const puntero = (tipo, x) => manija.dispatchEvent(new PointerEvent(tipo, { pointerId: 7, button: 0, buttons: 1, clientX: x, clientY: 300, bubbles: true, cancelable: true }));
    puntero('pointerdown', x0);
    for (let i = 1; i <= 10; i++) { puntero('pointermove', x0 - i * 26); await sleep(30); }
    puntero('pointerup', x0 - 260);
    await sleep(900);
    const foto = await window.rad.invoke('browser:freeze');
    const hueco = document.querySelector('.dm-nav-hueco');
    if (foto) { hueco.querySelector('.dm-nav-foto').src = foto; hueco.setAttribute('data-foto', ''); }
    await sleep(500);`,
  // El navegador estirado del todo: la hoja entera, como la terminal.
  'navegador-lleno': `
    datos.ponerModoTools('auto');
    const c = await charla(blackcode, 'A page to read', 'Can you show me what an answer looks like as it arrives?');
    await quietos();
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'browser_navigate', args: { url: 'https://example.com' } }]));
    await quietos();
    await sleep(1500);
    const manija = document.querySelector('.dm-nav-manija');
    manija.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await sleep(900);
    const foto = await window.rad.invoke('browser:freeze');
    const hueco = document.querySelector('.dm-nav-hueco');
    if (foto) { hueco.querySelector('.dm-nav-foto').src = foto; hueco.setAttribute('data-foto', ''); }
    await sleep(500);`,
  // El canvas con el texto subido (se esfuma debajo del título) y la tira de tarjetas corrida.
  'canvas-esfumado': `
    datos.ponerModoTools('auto');
    const c = datos.crearChat(blackcode.id);
    const largo = Array.from({ length: 40 }, (_, i) => 'Paragraph ' + (i + 1) + ' of the notes: something long enough to fill a couple of lines in the panel.').join('\\n\\n');
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify(['Chemistry jokes', 'Curious facts about the universe', 'Cat jokes', 'Reading list for the summer', 'Notes on the lost sock'].map((title) => ({ name: 'canvas', args: { action: 'create', title, kind: 'document', content: '# ' + title + '\\n\\n' + largo } }))));
    await quietos();
    datos.renombrarChat(c.id, 'Five canvases');
    await sleep(1500);
    document.querySelector('.dm-canvas-cuerpo').scrollTop = 260;
    const tira = document.querySelector('.dm-canvas-tarjetas');
    tira.scrollLeft = (tira.scrollWidth - tira.clientWidth) / 2;
    await sleep(900);`,
  // Las notas: carpetas, una fijada y una abierta, dibujada.
  notas: `
    const crear = (content, folderId = null) => window.rad.invoke('notas:crear', { content, folderId });
    const fac = await window.rad.invoke('notas:carpeta-crear', 'University');
    const casa = await window.rad.invoke('notas:carpeta-crear', 'Home');
    const plan = await crear('# Biochemistry final\\n\\nUnits to review before the oral exam.\\n\\n- Glycolysis and its regulation\\n- Krebs cycle: $\\\\ce{Acetyl-CoA + 3NAD+ -> 2CO2 + 3NADH}$\\n- Oxidative phosphorylation\\n\\n## Books\\n\\n| Book | Chapters |\\n|---|---|\\n| Lehninger | 14 to 19 |\\n| Stryer | 16 to 18 |\\n\\n> Ask about the lab report on Monday.', fac.id);
    await crear('Medicinal chemistry: questions for the tutor\\n\\nSAR of benzodiazepines.', fac.id);
    await crear('# Shopping\\n\\n- yerba\\n- bread', casa.id);
    await crear('Ideas for the app\\n\\nA notepad the agent can read.');
    await window.rad.invoke('notas:fijar', { id: plan.id, pinned: true });
    await go('notas');
    await sleep(700);
    [...view('notas').querySelectorAll('.dm-notas-nota')].find((n) => n.textContent.includes('Biochemistry')).click();
    await sleep(1500);`,
  // Los adjuntos: un mensaje enviado con una imagen y un archivo, y otros en el redactor.
  adjuntos: `
    const lienzo = document.createElement('canvas');
    lienzo.width = 1600;
    lienzo.height = 900;
    const ctx = lienzo.getContext('2d');
    const g1 = ctx.createLinearGradient(0, 0, 1600, 900);
    g1.addColorStop(0, '#101418');
    g1.addColorStop(1, '#2a3340');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, 1600, 900);
    ctx.fillStyle = '#d8dde4';
    for (let i = 0; i < 9; i++) ctx.fillRect(120, 140 + i * 70, 500 + ((i * 137) % 600), 22);
    const foto = async (n) => new File([await new Promise((r) => lienzo.toBlob(r, 'image/png'))], n, { type: 'image/png' });
    const conv = document.querySelector('.dm-conv');
    const soltar = async (archivos) => { const dt = new DataTransfer(); for (const f of archivos) dt.items.add(f); conv.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await sleep(900); };
    const c = datos.crearChat(blackcode.id);
    datos.elegirChat(c.id);
    await sleep(400);
    await soltar([await foto('screenshot.png'), new File(['# Lab report\\n\\nResults of the titration.\\n'], 'lab-report.md', { type: 'text/markdown' })]);
    const area = document.querySelector('.dm-area');
    area.value = 'Can you check the report against this screenshot?';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await sleep(400);
    await quietos();
    datos.renombrarChat(c.id, 'Report and screenshot');
    await soltar([await foto('second.png'), new File(['a,b\\n1,2\\n'], 'data.csv', { type: 'text/csv' })]);
    area.value = 'And these two?';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    const hilo = document.querySelector('.dm-hilo:not([data-rad-leaving])');
    hilo.scrollTop = 0;
    await sleep(700);`,
  // La tarjeta de la búsqueda en la web: Tavily elegido con su llave, Brave sin la suya.
  // Subagentes: dos a la vez, con sus filas colgadas de la de delegate y el informe abierto.
  subagentes: `
    datos.ponerModoTools('auto');
    const t = datos.crearAgente({ nombre: 'Toolsmith', proveedor: 'anthropic', modelo: 'claude-sonnet-5-5', instrucciones: 'You keep my notes in order.', tools: ['fs_read', 'fs_write', 'code_search', 'delegate'] });
    const c = datos.crearChat(t.id);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'fs_write', args: { path: 'notes.md', content: '# Notes\\n\\n- one\\n- two\\n' } }]));
    await quietos();
    const hijo = (llamadas) => 'TOOLS: ' + JSON.stringify(llamadas);
    await datos.enviar(c.id, 'TOOLS: ' + JSON.stringify([{ name: 'delegate', args: { tasks: [hijo([{ name: 'fs_read', args: { paths: ['notes.md'] } }, { name: 'code_search', args: { mode: 'content', pattern: 'two' } }]), hijo([{ name: 'code_search', args: { mode: 'files', glob: '*.md' } }, { name: 'fs_read', args: { paths: ['missing.md'] } }])] } }]));
    await quietos();
    datos.renombrarChat(c.id, 'Two subagents on the notes');
    await sleep(600);
    [...document.querySelectorAll('.dm-tool')].filter((n) => n.dataset.tool === 'delegate').at(-1).querySelector('.dm-tool-cabeza').click();
    await sleep(900);
    const hilo = document.querySelector('.dm-hilo:not([data-rad-leaving])');
    hilo.scrollTop = hilo.scrollHeight;
    await sleep(600);`,
  // La llamada de voz: la tarjeta de Settings con todo prendido, y el botón de la cabecera en plena llamada.
  'llamada-ajustes': `
    await window.rad.invoke('telefono:simular', { que: 'prender' });
    await window.rad.invoke('telefono:funnel', true);
    await go('ajustes');
    await pestana('calls');
    await sleep(1200);`,
  'llamada-boton': `
    await window.rad.invoke('telefono:simular', { que: 'prender' });
    datos.ponerAgenteEl(oraculo.id, 'agent_0000demo0000shots0000000000');
    const c = await charla(oraculo, 'Talking out loud', 'Hello');
    await quietos();
    datos.elegirChat(c.id);
    await sleep(600);
    document.querySelector('.dm-conv-cabeza [data-accion="llamada"]').click();
    await sleep(1200);
    await window.rad.invoke('llamada:simular', { que: 'decir', texto: 'Hola, me escuchas?' });
    await sleep(900);`,
  // un agente sin agente de ElevenLabs: el botón apagado, con su tooltip
  'llamada-sin-celular': `
    const c = await charla(oraculo, 'No phone here', 'Hello');
    await quietos();
    datos.elegirChat(c.id);
    await sleep(600);
    const b = document.querySelector('.dm-conv-cabeza [data-accion="llamada"]');
    b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    await sleep(900);`,
  // La tarjeta de Settings: con qué modelo corren.
  'subagentes-ajustes': `
    datos.ponerSubagentes({ proveedor: 'anthropic', modelo: 'claude-haiku-5-5' });
    await go('ajustes');
    await pestana('tools');
    view('ajustes').querySelector('[data-tarjeta="subagentes"]').scrollIntoView({ block: 'center' });
    await sleep(1200);`,
  busqueda: `
    await llave.guardar('tavily', 'tvly-captura-de-blackcode-no-es-una-llave-3333');
    datos.ponerBuscador('tavily');
    await go('ajustes');
    await pestana('tools');
    view('ajustes').querySelector('[data-tarjeta="busqueda"]').scrollIntoView({ block: 'start' });
    await sleep(1200);`,
  'sin-llave': `
    await go('ajustes');
    await sleep(400);`,
  apariencia: `
    await go('ajustes');
    await pestana('appearance');
    await view('ajustes').querySelector('.rad-appearance')?.ready;
    await sleep(900);`,
};

const args = process.argv.slice(2);
const skinAt = args.indexOf('--skin');
const skin = skinAt >= 0 ? args.splice(skinAt, 2)[1] : null;
const picked = args;
const scenes = picked.length ? picked : Object.keys(SCENES);
const unknown = scenes.filter((s) => !(s in SCENES));
if (unknown.length) {
  console.error(`escena desconocida: ${unknown.join(', ')} (hay: ${Object.keys(SCENES).join(', ')})`);
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rad-blackcode-shots-'));

function shoot(scene) {
  const data = path.join(tmp, scene);
  const script = path.join(tmp, `${scene}.js`);
  const report = path.join(tmp, `${scene}.json`);
  const shot = path.join(OUT, skin ? `blackcode-${skin}-${scene}.png` : `blackcode-${scene}.png`);
  fs.writeFileSync(script, `${PRELUDE}\n${SCENES[scene]}\nreturn { failures: [], data: {} };`);
  const env = { ...process.env, RAD_SMOKE: report, RAD_SMOKE_SHOT: shot, RAD_SMOKE_SCRIPT: script, RAD_DATA: data, BLACKCODE_PROVEEDOR: 'simulado' };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.RAD_SKIN;
  if (skin) env.RAD_SKIN = skin;
  return new Promise((resolve) => {
    // (con las scrollbars flotantes en las páginas, como la app instalada: ver apps/BlackCode/main.cjs)
    const child = spawn(electron, ['--enable-features=OverlayScrollbar', path.join(ROOT, 'apps', 'BlackCode')], { env, stdio: 'inherit' });
    const killer = setTimeout(() => child.kill(), 40000);
    child.on('exit', () => {
      clearTimeout(killer);
      let failures = ['no dejó informe'];
      try { failures = JSON.parse(fs.readFileSync(report, 'utf8')).failures ?? []; } catch { /* queda el aviso */ }
      resolve({ scene, shot, failures });
    });
  });
}

// De a tres: cada una tiene su carpeta de datos, así que no chocan por la
// instancia única.
const queue = [...scenes];
const results = [];
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
  while (queue.length) results.push(await shoot(queue.shift()));
}));

for (const r of results.sort((a, b) => scenes.indexOf(a.scene) - scenes.indexOf(b.scene))) {
  console.log(`${r.failures.length ? 'aviso' : 'ok   '}  ${path.relative(ROOT, r.shot)}`);
  for (const f of r.failures) console.log(`       ${f}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
