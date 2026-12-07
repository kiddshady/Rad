// Exportar un chat. Tres salidas, del mismo chat (1.45.0, Fran):
//
//   · HTML: un informe que se abre en el navegador, oscuro y prolijo, con TODO
//     lo que hace falta para analizar el chat después: el contexto (agente,
//     modelo, instrucciones, tools prendidas, ajustes que cambian lo que
//     hace), un resumen (turnos, tools, errores, tiempos) y la conversación
//     entera con cada llamada a una tool (sus argumentos y lo que devolvió).
//   · Markdown para analizar: lo mismo en texto, pensado para pasárselo a
//     Claude y que saque conclusiones correctas de una prueba: el texto de
//     cada mensaje va TAL CUAL se guardó (en un bloque cercado, para que un
//     título del modelo no se confunda con la estructura), con la hora, el
//     modelo de cada turno y cómo terminó.
//   · Markdown, solo la conversación: el de la 1.9.0, que Fran aprobó así para
//     tener un chat limpio (sin horas ni tools):
//
//       # Título del chat
//
//       Zac · 25/11/2026
//
//       ---
//
//       **Fran**
//
//       (lo que escribió, tal cual)
//
//       **Zac**
//
//       (lo que respondió, con su markdown original)
//
//     Un turno del agente que se partió en tramos (texto, tools, más texto) va
//     junto; una imagen va como una marca y un archivo con su nombre; una
//     respuesta que se cortó o falló lleva una nota corta en cursiva.
//
// Los datos que no están en los mensajes (el agente, los ajustes, la versión)
// los junta chat.js y llegan en `contexto`. Lo que dice la configuración del
// agente es la de AHORA, no la de cuando corrió el chat: los dos informes lo
// avisan. El modelo de cada turno, en cambio, se guardó con el turno.
//
// Sin imports: se prueba con node pelado (tools/test-blackcode-exportar.mjs).
// El HTML del markdown de los mensajes lo arma la app (`md`, con el mismo
// pintor del chat); sin eso, va como texto en párrafos. Los íconos también
// llegan de afuera (`iconos`): son los de la app, y acá no se dibuja ninguno.

const NOTAS = {
  frenado: 'Stopped.',
  cortado: 'Left unfinished: BlackCode was closed while the answer was arriving.',
  largo: 'Cut off here: it reached the maximum length of an answer.',
  rechazo: 'The model declined to answer this.',
};

// Cómo terminó un turno o una tool, en palabras.
const ESTADOS_TURNO = { ok: 'completed', frenado: 'stopped by the user', cortado: 'unfinished (the app was closed)', largo: 'cut off (maximum length)', rechazo: 'declined by the model', error: 'error', escribiendo: 'still answering at export time' };
const ESTADOS_TOOL = { ok: 'ok', error: 'error', declined: 'declined by the user', aborted: 'aborted', blocked: 'blocked (loop guard)', run: 'still running' };
const CANALES = { voz: 'spoken (microphone)', telegram: 'Telegram', telegramAudio: 'Telegram voice note', telefono: 'phone call', agentes: 'sent by another agent', texto: 'typed' };

const p2 = (n) => String(n).padStart(2, '0');
const fecha = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const hora = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};
const fechaHora = (ms) => (ms ? `${fecha(ms)} ${hora(ms)}` : '');
/** El huso de esa fecha, como «UTC-3». */
export const huso = (ms = Date.now()) => {
  const min = -new Date(ms).getTimezoneOffset();
  const s = min >= 0 ? '+' : '-';
  const a = Math.abs(min);
  return `UTC${s}${Math.floor(a / 60)}${a % 60 ? `:${p2(a % 60)}` : ''}`;
};
/** Una duración legible: 320 ms, 12.4 s, 3 min 05 s, 1 h 02 min. */
export function duracion(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
  const s = Math.round(ms / 1000);
  if (s < 3600) return `${Math.floor(s / 60)} min ${p2(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${p2(Math.floor((s % 3600) / 60))} min`;
}
const kb = (n) => (Number.isFinite(n) ? (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`) : '');

const marcasDe = (imagenes, archivos) => [
  ...(imagenes > 0 ? [imagenes === 1 ? '[image]' : `[${imagenes} images]`] : []),
  ...archivos.map((f) => `[file: ${f?.name ?? 'file'}]`),
];

const canalDe = (m) => (m?.canal === 'agentes' ? 'agentes' : m?.canal === 'telefono' ? 'telefono' : m?.canal === 'telegram' ? (m.audio ? 'telegramAudio' : 'telegram') : m?.voz ? 'voz' : 'texto');

// ---------- El análisis: los mensajes, en turnos ----------

/**
 * Los mensajes guardados, ordenados en turnos: cada uno es lo que mandó el
 * usuario y todo lo que hizo el agente hasta el siguiente (sus tramos de
 * texto y sus tools, en el orden en que pasaron). Las tools de un subagente
 * cuelgan de la fila de `delegate` que las lanzó. Y un resumen.
 */
export function analizar(mensajes = []) {
  const turnos = [];
  let turno = null;
  const nuevo = (usuario) => {
    turno = { n: turnos.length + 1, usuario, partes: [], asistentes: [], tools: [] };
    turnos.push(turno);
  };
  const porId = new Map();
  for (const m of Array.isArray(mensajes) ? mensajes : []) {
    if (!m || typeof m !== 'object') continue;
    if (m.rol === 'user') { nuevo(m); continue; }
    if (m.rol !== 'assistant' && m.rol !== 'tool') continue;
    if (!turno) nuevo(null);
    if (m.rol === 'assistant') {
      turno.asistentes.push(m);
      if (String(m.texto ?? '').trim()) turno.partes.push({ tipo: 'texto', m });
      continue;
    }
    const fila = { tipo: 'tool', m, subs: [] };
    turno.tools.push(fila);
    if (m.sub && porId.has(m.sub)) porId.get(m.sub).subs.push(fila);
    else turno.partes.push(fila);
    if (m.id) porId.set(m.id, fila);
  }

  for (const t of turnos) {
    const ultimo = t.asistentes.at(-1) ?? null;
    t.estado = ultimo?.estado ?? (t.asistentes.length ? 'ok' : null);
    t.nota = t.asistentes.map((a) => a.nota).filter(Boolean).join(' ') || '';
    t.modelos = [...new Set(t.asistentes.map((a) => a.modelo).filter(Boolean))];
    t.inicio = typeof t.usuario?.t === 'number' ? t.usuario.t : null;
    t.fin = [...t.asistentes].reverse().find((a) => typeof a.t === 'number')?.t ?? null;
    t.ms = t.inicio && t.fin && t.fin >= t.inicio ? t.fin - t.inicio : null;
    t.agotado = t.asistentes.some((a) => a.agotado);
    t.noOido = t.asistentes.some((a) => a.noOido);
    t.toolsMs = t.tools.reduce((s, f) => s + (Number.isFinite(f.m.ms) ? f.m.ms : 0), 0);
  }

  const porTool = new Map();
  const porEstado = {};
  for (const t of turnos) for (const { m } of t.tools) {
    const nombre = String(m.tool ?? 'tool');
    const e = String(m.estado ?? 'run');
    porEstado[e] = (porEstado[e] ?? 0) + 1;
    const x = porTool.get(nombre) ?? { nombre, llamadas: 0, ok: 0, error: 0, otras: 0, ms: 0 };
    x.llamadas++;
    if (e === 'ok') x.ok++; else if (e === 'error') x.error++; else x.otras++;
    if (Number.isFinite(m.ms)) x.ms += m.ms;
    porTool.set(nombre, x);
  }
  const conMs = turnos.filter((t) => t.ms != null);
  const tiempos = turnos.flatMap((t) => [t.inicio, t.fin]).filter((x) => typeof x === 'number');
  const resumen = {
    turnos: turnos.length,
    mensajesUsuario: turnos.filter((t) => t.usuario).length,
    tools: turnos.reduce((s, t) => s + t.tools.length, 0),
    toolsSub: turnos.reduce((s, t) => s + t.tools.filter((f) => f.m.sub).length, 0),
    porEstado,
    porTool: [...porTool.values()].sort((a, b) => b.llamadas - a.llamadas || a.nombre.localeCompare(b.nombre)),
    toolsMs: turnos.reduce((s, t) => s + t.toolsMs, 0),
    turnosConProblema: turnos.filter((t) => t.estado && t.estado !== 'ok').length,
    estados: turnos.reduce((o, t) => (t.estado ? { ...o, [t.estado]: (o[t.estado] ?? 0) + 1 } : o), {}),
    modelos: [...new Set(turnos.flatMap((t) => t.modelos))],
    desde: tiempos.length ? Math.min(...tiempos) : null,
    hasta: tiempos.length ? Math.max(...tiempos) : null,
    respuestaMedia: conMs.length ? conMs.reduce((s, t) => s + t.ms, 0) / conMs.length : null,
    respuestaMax: conMs.length ? Math.max(...conMs.map((t) => t.ms)) : null,
    imagenes: turnos.reduce((s, t) => s + (t.usuario?.imagenes?.length ?? 0), 0),
    archivos: turnos.reduce((s, t) => s + (t.usuario?.archivos?.length ?? 0), 0),
  };
  return { turnos, resumen };
}

/** Los argumentos de una fila, lindos si son JSON. */
function argsLindos(m) {
  const crudo = typeof m?.args === 'string' ? m.args : '';
  if (!crudo) return '';
  if (m.argsCortados) return crudo;
  try { return JSON.stringify(JSON.parse(crudo), null, 2); } catch { return crudo; }
}

// ---------- Markdown, solo la conversación (1.9.0) ----------

/**
 * El chat en Markdown, limpio. `chat` es la entrada de la lista ({ titulo,
 * creado }), `agente` y `yo` los nombres que se muestran, y `mensajes` los del
 * documento del chat, tal como se guardan.
 */
export function chatAMarkdown({ chat = {}, agente = 'Agent', yo = 'You', mensajes = [] } = {}) {
  const bloques = [];
  let turno = null; // el del agente que se está juntando: { partes: [] }
  const cerrar = () => {
    if (turno && turno.partes.length) bloques.push(`**${turno.de ?? agente}**\n\n${turno.partes.join('\n\n')}`);
    turno = null;
  };
  for (const m of mensajes) {
    if (m?.rol === 'user') {
      cerrar();
      const texto = String(m.texto ?? '').trim();
      const marcas = marcasDe(Array.isArray(m.imagenes) ? m.imagenes.length : 0, Array.isArray(m.archivos) ? m.archivos : []);
      const cuerpo = [texto, marcas.join(' ')].filter(Boolean).join('\n\n');
      bloques.push(`**${m.de ?? yo}**\n\n${cuerpo || '_(empty message)_'}`);
      continue;
    }
    if (m?.rol !== 'assistant' && m?.rol !== 'tool') continue;
    turno ??= { partes: [] };
    // (en una charla entre agentes, `de` es quién lo escribió)
    if (m.de) turno.de = m.de;
    if (m.rol === 'tool') {
      // la tool no entra; lo que dejó a la vista (una captura, una imagen), sí, como marca
      const n = Array.isArray(m.imagenes) ? m.imagenes.length : 0;
      if (n) turno.partes.push(marcasDe(n, []).join(' '));
      continue;
    }
    const texto = String(m.texto ?? '').trim();
    if (texto) turno.partes.push(texto);
    const estado = m.estado ?? 'ok';
    if (estado === 'error') turno.partes.push(`_(${String(m.nota || 'Something went wrong and there was no answer.').trim()})_`);
    else if (NOTAS[estado]) turno.partes.push(`_(${NOTAS[estado]})_`);
  }
  cerrar();
  const titulo = String(chat.titulo ?? '').trim() || 'Chat';
  const cabeza = [`# ${titulo}`, [agente, fecha(chat.creado)].filter(Boolean).join(' · '), '---'];
  return `${[...cabeza, ...bloques].join('\n\n')}\n`;
}

// ---------- Markdown para analizar ----------

/** Un bloque cercado que aguanta cualquier texto: la cerca es más larga que
 *  la tira de comillas más larga de adentro. */
export function cercado(texto, lang = '') {
  const t = String(texto ?? '');
  const mas = Math.max(2, ...[...t.matchAll(/`+/g)].map((m) => m[0].length));
  const cerca = '`'.repeat(mas + 1);
  return `${cerca}${lang}\n${t}\n${cerca}`;
}
const cod = (t) => {
  const s = String(t ?? '').replace(/\s+/g, ' ');
  const mas = Math.max(0, ...[...s.matchAll(/`+/g)].map((m) => m[0].length));
  const c = '`'.repeat(mas + 1);
  return mas ? `${c} ${s} ${c}` : `${c}${s}${c}`;
};
const lineaMd = (pares) => pares.filter(([, v]) => v !== '' && v != null).map(([k, v]) => `- **${k}:** ${v}`).join('\n');

/** Las tools prendidas del agente, por grupo: «Files: fs_read, fs_write». */
const toolsEnTexto = (grupos) => grupos.map((g) => `${g.grupo}: ${g.tools.join(', ')}`);

function contextoMd(cx, analisis) {
  const { chat = {}, agente = {}, ajustes = {}, app = {} } = cx;
  const r = analisis.resumen;
  const partes = [];
  partes.push('## Context');
  partes.push(lineaMd([
    ['Chat', `${cod(chat.titulo || 'Chat')} (id ${cod(chat.id || '?')})`],
    ['Created', chat.creado ? `${fechaHora(chat.creado)} (${huso(chat.creado)})` : ''],
    ['Last activity', chat.tocado ? `${fechaHora(chat.tocado)} (${huso(chat.tocado)})` : ''],
    ['Working folder', chat.carpeta ? cod(chat.carpeta) : ''],
    ['Channel', chat.canal ? CANALES[chat.canal] ?? chat.canal : ''],
    ['User name', cx.yo ? cod(cx.yo) : ''],
  ]));
  partes.push('### Agent (configuration at export time; it may have changed since the chat ran)');
  partes.push(lineaMd([
    ['Name', agente.nombre ? cod(agente.nombre) : ''],
    ['Provider', agente.proveedorNombre ? `${agente.proveedorNombre} (${cod(agente.proveedor)})` : ''],
    ['Model now', agente.modelo ? `${agente.modeloNombre && agente.modeloNombre !== agente.modelo ? `${agente.modeloNombre} ` : ''}(${cod(agente.modelo)})` : ''],
    ['Models used in this chat', r.modelos.length ? r.modelos.map(cod).join(', ') : 'not recorded'],
    ['Model accepts tools', agente.modeloConTools === false ? 'no (no tools travel)' : agente.modeloConTools === true ? 'yes' : ''],
    ['Memory (remember/recall)', agente.memoria == null ? '' : agente.memoria ? 'on' : 'off'],
    ['Glossary', agente.glosario == null ? '' : agente.glosario ? 'on' : 'off'],
  ]));
  const grupos = Array.isArray(agente.toolsPorGrupo) ? agente.toolsPorGrupo : [];
  partes.push(`**Tools turned on (${grupos.reduce((s, g) => s + g.tools.length, 0)}):**`);
  partes.push(grupos.length ? toolsEnTexto(grupos).map((l) => `- ${l}`).join('\n') : '- none');
  partes.push('**Agent instructions (system prompt written by the user; BlackCode adds its own notes on top):**');
  partes.push(String(agente.instrucciones ?? '').trim() ? cercado(agente.instrucciones, 'text') : '_(none)_');
  partes.push('### App settings that change how turns run (at export time)');
  partes.push(lineaMd([
    ['Tool approval', ajustes.modoTools === 'auto' ? 'automatic (tools run without asking)' : ajustes.modoTools === 'manual' ? 'manual (risky tools ask first)' : ''],
    ['Web search', ajustes.buscador ? cod(ajustes.buscador) : ''],
    ['Subagents', ajustes.subagentes ? (ajustes.subagentes.modelo ? `${ajustes.subagentes.proveedor} ${cod(ajustes.subagentes.modelo)}` : 'same model as the agent') : ''],
    ['Titles written by a model', ajustes.titulos == null ? '' : ajustes.titulos ? 'on' : 'off'],
    ['BlackCode', app.version ? cod(app.version) : ''],
  ]));
  return partes;
}

function resumenMd(r) {
  const partes = ['## Summary'];
  const estados = Object.entries(r.porEstado).map(([e, n]) => `${n} ${ESTADOS_TOOL[e] ?? e}`).join(', ');
  const turnosMal = Object.entries(r.estados).filter(([e]) => e !== 'ok').map(([e, n]) => `${n} ${ESTADOS_TURNO[e] ?? e}`).join(', ');
  partes.push(lineaMd([
    ['Turns', String(r.turnos)],
    ['Turns that did not complete', r.turnosConProblema ? `${r.turnosConProblema} (${turnosMal})` : '0'],
    ['Tool calls', r.tools ? `${r.tools}${r.toolsSub ? ` (${r.toolsSub} by subagents)` : ''}: ${estados}` : '0'],
    ['Time inside tools', r.toolsMs ? duracion(r.toolsMs) : ''],
    ['Response time', r.respuestaMedia != null ? `average ${duracion(r.respuestaMedia)}, longest ${duracion(r.respuestaMax)} (from the user message to the end of the answer)` : ''],
    ['Span', r.desde ? `${fechaHora(r.desde)} to ${fechaHora(r.hasta)} (${duracion(r.hasta - r.desde)})` : ''],
    ['Attachments sent', r.imagenes || r.archivos ? `${r.imagenes} image(s), ${r.archivos} file(s)` : ''],
  ]));
  if (r.porTool.length) {
    partes.push([
      '| Tool | Calls | ok | error | other | Total time |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...r.porTool.map((x) => `| ${cod(x.nombre)} | ${x.llamadas} | ${x.ok} | ${x.error} | ${x.otras} | ${duracion(x.ms)} |`),
    ].join('\n'));
  }
  return partes;
}

function toolMd(fila, num, nivel = 0) {
  const { m } = fila;
  const sub = m.sub ? ` · subagent${m.subN ? ` ${m.subN}` : ''}` : '';
  const cabeza = `${'#'.repeat(Math.min(6, 4 + nivel))} Tool call ${num} · ${cod(m.tool ?? 'tool')} · ${ESTADOS_TOOL[m.estado] ?? m.estado ?? '?'}${Number.isFinite(m.ms) ? ` · ${duracion(m.ms)}` : ''}${sub}`;
  const partes = [cabeza];
  partes.push(lineaMd([
    ['Call id', m.id ? cod(m.id) : ''],
    ['Label', String(m.texto ?? '').trim() ? cod(m.texto) : ''],
  ]));
  const args = argsLindos(m);
  if (args) partes.push(`Arguments${m.argsCortados ? ' (cut: only the first 4000 characters were kept)' : ''}:`, cercado(args, m.argsCortados ? 'text' : 'json'));
  else partes.push('_Arguments: not recorded (calls before BlackCode 1.45.0 only kept the label)._');
  if (typeof m.salida === 'string' && m.salida) partes.push(`Output${m.cortada ? ' (cut: only the beginning was kept)' : ''}:`, cercado(m.salida, 'text'));
  else if (m.estado !== 'run') partes.push('_Output: none recorded._');
  const imgs = Array.isArray(m.imagenes) ? m.imagenes : [];
  if (imgs.length) partes.push(`Left ${imgs.length} image(s): ${imgs.map((i) => (i.archivo ? cod(i.archivo) : cod(i.name ?? 'image'))).join(', ')}`);
  if (m.detalle && typeof m.detalle === 'object') partes.push('Details:', cercado(JSON.stringify(m.detalle, null, 2), 'json'));
  fila.subs.forEach((s, i) => partes.push(toolMd(s, `${num}.${i + 1}`, nivel + 1)));
  return partes.join('\n\n');
}

function turnoMd(t, cx) {
  const yo = t.usuario?.de || cx.yo || 'You';
  const agente = t.asistentes.find((m) => m.de)?.de || cx.agente?.nombre || 'Agent';
  const partes = [];
  const cuando = t.inicio ? ` · ${fechaHora(t.inicio)}` : '';
  partes.push(`### Turn ${t.n}${cuando}`);
  const u = t.usuario;
  if (u) {
    partes.push(`**${yo}** (${CANALES[canalDe(u)]}${u.t ? `, sent ${hora(u.t)}` : ''}):`);
    partes.push(String(u.texto ?? '').trim() ? cercado(u.texto, 'text') : '_(no text)_');
    const imgs = Array.isArray(u.imagenes) ? u.imagenes.length : 0;
    if (imgs) partes.push(`Attached ${imgs} image(s).`);
    for (const f of Array.isArray(u.archivos) ? u.archivos : []) {
      const contenido = typeof f?.content === 'string' ? f.content : '';
      partes.push(`Attached file ${cod(f?.name ?? 'file')}${f?.size ? ` (${kb(f.size)})` : ''}${contenido ? `, first ${Math.min(contenido.length, 2000)} characters:` : '.'}`);
      if (contenido) partes.push(cercado(contenido.slice(0, 2000), 'text'));
    }
  } else {
    partes.push('_(no user message before this: the agent started on its own, e.g. a scheduled task)_');
  }
  const meta = [
    t.modelos.length ? `model ${t.modelos.map(cod).join(' then ')}` : '',
    t.estado ? ESTADOS_TURNO[t.estado] ?? t.estado : '',
    t.ms != null ? `answered in ${duracion(t.ms)}` : '',
    t.fin ? `ended ${hora(t.fin)}` : '',
    t.tools.length ? `${t.tools.length} tool call(s)` : '',
  ].filter(Boolean).join(' · ');
  partes.push(`**${agente}** (${meta || 'no answer'}):`);
  let numTool = 0;
  let tramo = 0;
  for (const p of t.partes) {
    if (p.tipo === 'texto') {
      tramo++;
      partes.push(`Text${t.partes.filter((x) => x.tipo === 'texto').length > 1 ? ` (part ${tramo})` : ''}:`, cercado(p.m.texto, 'markdown'));
    } else {
      numTool++;
      partes.push(toolMd(p, numTool));
    }
  }
  if (!t.partes.length && t.asistentes.length) partes.push('_(the agent wrote nothing)_');
  if (t.nota) partes.push(`> **Note:** ${t.nota.replace(/\n+/g, ' ')}`);
  else if (NOTAS[t.estado]) partes.push(`> **Note:** ${NOTAS[t.estado]}`);
  if (t.agotado) partes.push('> **Note:** the turn hit the limit of tool rounds and stopped calling tools.');
  if (t.noOido) partes.push('> **Note:** this was a phone-call turn the user talked over; what the agent wrote was never heard and does not go back to the model.');
  return partes.join('\n\n');
}

/**
 * El chat en Markdown, con todo lo que hace falta para analizarlo. `contexto`:
 * { app: { version }, exportado, yo, chat: { id, titulo, creado, tocado,
 * carpeta, canal }, agente: { nombre, proveedor, proveedorNombre, modelo,
 * modeloNombre, modeloConTools, instrucciones, toolsPorGrupo: [{ grupo,
 * tools }], memoria, glosario }, ajustes: { modoTools, buscador, subagentes,
 * titulos } } y `mensajes`, los del documento del chat.
 */
export function chatAMarkdownCompleto(contexto = {}, mensajes = []) {
  const cx = contexto ?? {};
  const analisis = analizar(mensajes);
  const titulo = String(cx.chat?.titulo ?? '').trim() || 'Chat';
  const exportado = cx.exportado ?? Date.now();
  const partes = [
    `# ${titulo}`,
    `> Chat exported from BlackCode${cx.app?.version ? ` ${cx.app.version}` : ''} on ${fechaHora(exportado)} (${huso(exportado)}), for analysis. Times are local (${huso(exportado)}). Message texts are verbatim, inside fenced blocks. Tool outputs keep only what BlackCode stores (the beginning of each one), and arguments are recorded since 1.45.0 with passwords and tokens hidden. The agent's thinking is not stored, so it is not here.`,
    ...contextoMd(cx, analisis),
    ...resumenMd(analisis.resumen),
    '## Conversation',
    ...(analisis.turnos.length ? analisis.turnos.map((t) => turnoMd(t, cx)) : ['_(empty chat)_']),
  ];
  return `${partes.join('\n\n')}\n`;
}

// ---------- HTML ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Sin el pintor de la app: el texto en párrafos, escapado. */
const mdPlano = (texto) => String(texto ?? '').trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const imagenSegura = (u) => (typeof u === 'string' && /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(u) ? u : '');
const ic = (svg, extra = '') => (svg ? `<span class="ic${extra ? ` ${extra}` : ''}" aria-hidden="true">${svg}</span>` : '');
const tono = (estado) => ({ ok: 'ok', error: 'mal', rechazo: 'mal', declined: 'aviso', aborted: 'aviso', blocked: 'aviso', frenado: 'aviso', largo: 'aviso', cortado: 'aviso', run: 'neutro', escribiendo: 'neutro' })[estado] ?? 'neutro';

const CSS = `
:root{color-scheme:dark;--bg:#0b0b0d;--s1:#131317;--s2:#1a1a1f;--s3:#232329;--line:#2a2a31;--line2:#34343c;--t1:#ececf1;--t2:#a9a9b4;--t3:#74747f;--acc:#c9c9d4;--ok:#4ade80;--mal:#f87171;--aviso:#fbbf24;--neutro:#8b8b96;--r:12px;--rs:8px;--ui:'Inter','Segoe UI Variable','Segoe UI',system-ui,sans-serif;--mono:'Roboto Mono','Cascadia Mono',Consolas,monospace;--ease:cubic-bezier(.2,.7,.2,1)}
*{box-sizing:border-box}
html{background:var(--bg);scrollbar-color:var(--line2) transparent;scroll-behavior:smooth}
body{margin:0;font:400 14px/1.6 var(--ui);color:var(--t1);background:radial-gradient(1200px 600px at 15% -10%,rgba(255,255,255,.05),transparent 60%),radial-gradient(900px 500px at 100% 0,rgba(255,255,255,.03),transparent 60%),var(--bg);background-attachment:fixed;-webkit-font-smoothing:antialiased;font-feature-settings:'cv11','ss01'}
::selection{background:rgba(255,255,255,.22);color:#fff}
::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-thumb{background:var(--line2);border-radius:10px;border:3px solid transparent;background-clip:padding-box}::-webkit-scrollbar-thumb:hover{background-color:#4a4a54}::-webkit-scrollbar-track{background:transparent}
a{color:var(--t1);text-decoration-color:var(--t3);text-underline-offset:3px;transition:text-decoration-color .15s var(--ease)}a:hover{text-decoration-color:var(--t1)}
:focus{outline:none}:focus-visible{outline:none;box-shadow:0 0 0 2px var(--bg),0 0 0 4px rgba(255,255,255,.45)}
.ic{display:inline-grid;place-items:center;width:16px;height:16px;flex:none}.ic svg{width:100%;height:100%;fill:none;stroke:currentColor}
.wrap{max-width:980px;margin:0 auto;padding:48px 28px 80px}
header.top{margin-bottom:28px}
.eyebrow{font:600 11px/1 var(--ui);letter-spacing:.14em;text-transform:uppercase;color:var(--t3);display:flex;gap:8px;align-items:center}
h1{font:650 30px/1.2 var(--ui);letter-spacing:-.02em;margin:12px 0 14px;overflow-wrap:anywhere}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--line);border-radius:999px;background:var(--s1);color:var(--t2);font-size:12.5px}
.chip b{color:var(--t1);font-weight:550}
.chip .ic{width:14px;height:14px;color:var(--t3)}
section.card{background:linear-gradient(180deg,rgba(255,255,255,.025),transparent 40%),var(--s1);border:1px solid var(--line);border-radius:var(--r);padding:22px 24px;margin:18px 0;box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 12px 36px rgba(0,0,0,.35)}
h2{font:600 13px/1 var(--ui);letter-spacing:.1em;text-transform:uppercase;color:var(--t2);margin:0 0 18px;display:flex;align-items:center;gap:10px}
h2::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--line),transparent)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}
.stat{background:var(--s2);border:1px solid var(--line);border-radius:var(--rs);padding:14px 16px}
.stat .v{font:600 22px/1.1 var(--ui);letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.stat .k{font-size:12px;color:var(--t3);margin-top:6px}
.stat .v.mal{color:var(--mal)}.stat .v.aviso{color:var(--aviso)}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th{text-align:left;font-weight:550;color:var(--t3);font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;padding:8px 10px;border-bottom:1px solid var(--line)}
td{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.04)}
tr:last-child td{border-bottom:0}
td.n,th.n{text-align:right}
.bar{position:relative;height:6px;border-radius:6px;background:var(--s3);overflow:hidden;min-width:80px}
.bar i{position:absolute;inset:0 auto 0 0;border-radius:6px;background:linear-gradient(90deg,rgba(255,255,255,.55),rgba(255,255,255,.25))}
.bar i.e{background:var(--mal);opacity:.8}
table+.kv,.stats+.kv{margin-top:18px!important}
@media (min-width:1040px){.stats{grid-template-columns:repeat(6,1fr)}}
.kv{display:grid;grid-template-columns:200px 1fr;gap:8px 18px;margin:0;font-size:13.5px}
.kv dt{color:var(--t3)}.kv dd{margin:0;color:var(--t1);overflow-wrap:anywhere}
.mono,code,pre{font-family:var(--mono);font-size:12.5px}
code{background:var(--s3);border:1px solid var(--line);border-radius:5px;padding:1px 5px}
pre code{background:none;border:0;border-radius:0;padding:0;font-size:inherit}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tag{font:500 12px/1 var(--mono);padding:5px 8px;border-radius:6px;background:var(--s2);border:1px solid var(--line);color:var(--t2)}
.grupo{margin:10px 0 4px;color:var(--t3);font-size:12px}
.note{font-size:12.5px;color:var(--t3);margin:14px 0 0}
details{border:1px solid var(--line);border-radius:var(--rs);background:var(--s2);margin-top:12px;interpolate-size:allow-keywords}
details::details-content{height:0;overflow:clip;transition:height .24s var(--ease),content-visibility .24s allow-discrete}
details[open]::details-content{height:auto}
summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:var(--rs);transition:background .15s var(--ease)}
summary::-webkit-details-marker{display:none}
summary:hover{background:rgba(255,255,255,.03)}
summary .chev{color:var(--t3);transition:transform .2s var(--ease)}
details[open]>summary .chev{transform:rotate(180deg)}
.dbody{padding:4px 14px 14px}
pre{margin:8px 0 0;padding:12px 14px;background:#0e0e11;border:1px solid var(--line);border-radius:var(--rs);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;color:#d6d6de;line-height:1.55;max-height:520px}
.toolbar{position:sticky;top:0;z-index:5;display:flex;gap:8px;justify-content:flex-end;padding:10px 0;margin:-6px 0 6px;pointer-events:none}
.toolbar button{pointer-events:auto;background:rgba(26,26,31,.82);backdrop-filter:blur(10px)}
button{font:500 12.5px/1 var(--ui);color:var(--t2);background:var(--s2);border:1px solid var(--line);border-radius:999px;padding:7px 12px;cursor:pointer;transition:color .15s var(--ease),background .15s var(--ease),border-color .15s var(--ease)}
button:hover{color:var(--t1);background:var(--s3);border-color:var(--line2)}
.turn{position:relative;padding-left:28px;margin:26px 0}
.turn::before{content:'';position:absolute;left:8px;top:30px;bottom:-26px;width:1px;background:linear-gradient(180deg,var(--line2),transparent)}
.turn:last-child::before{bottom:0}
.thead{display:flex;align-items:center;gap:10px;margin-bottom:12px;color:var(--t3);font-size:12px}
.thead .num{position:absolute;left:0;width:17px;height:17px;border-radius:50%;background:var(--s3);border:1px solid var(--line2);display:grid;place-items:center;font:600 9.5px/1 var(--ui);color:var(--t2)}
.thead .lbl{font-weight:600;color:var(--t2);letter-spacing:.04em;text-transform:uppercase;font-size:11.5px}
.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:11.5px;border:1px solid var(--line);background:var(--s1);color:var(--t2)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--neutro);box-shadow:0 0 0 3px rgba(139,139,150,.12);flex:none}
.dot.ok{background:var(--ok);box-shadow:0 0 0 3px rgba(74,222,128,.12)}.dot.mal{background:var(--mal);box-shadow:0 0 0 3px rgba(248,113,113,.14)}.dot.aviso{background:var(--aviso);box-shadow:0 0 0 3px rgba(251,191,36,.12)}
.msg{border-radius:var(--r);padding:14px 18px;margin-bottom:10px;border:1px solid var(--line)}
.msg.user{background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.03));border-color:var(--line2);margin-left:48px}
.msg.agent{background:var(--s1)}
.who{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--t3);margin-bottom:8px;flex-wrap:wrap}
.who b{color:var(--t1);font-weight:600;font-size:13px}
.who .sep{width:3px;height:3px;border-radius:50%;background:var(--t3);opacity:.6}
.avatar{width:20px;height:20px;border-radius:6px;display:grid;place-items:center;background:var(--s3);color:var(--t2);font:600 10.5px/1 var(--ui)}
.avatar .ic{width:14px;height:14px}
.body{overflow-wrap:anywhere}
.body p{margin:.45em 0}.body>:first-child{margin-top:0}.body>:last-child{margin-bottom:0}
.body h3,.body h4,.body h5,.body h6{margin:1em 0 .4em;line-height:1.3;font-weight:620}
.body h3[data-nivel='1']{font-size:19px}.body h4[data-nivel='2'],.body h3{font-size:16.5px}.body h5,.body h6{font-size:14.5px}
.body ul,.body ol{padding-left:22px;margin:.45em 0}.body li{margin:.2em 0}
.body blockquote{margin:.6em 0;padding:2px 14px;border-left:2px solid var(--line2);color:var(--t2)}
.body hr{border:0;height:1px;background:var(--line);margin:1em 0}
.body table{margin:.6em 0;border:1px solid var(--line);border-radius:var(--rs);overflow:hidden}
.body th,.body td{border-bottom:1px solid var(--line)}
.body figure{margin:.7em 0}
.body .dm-codigo-cabeza{display:flex;justify-content:space-between;font:500 11px/1 var(--mono);color:var(--t3);padding:0 2px 6px}
.body .dm-codigo pre{margin:0}
.body .dm-formula[data-display='bloque'],.body .dm-formula-bloque{display:block;text-align:center;margin:.6em 0;overflow-x:auto}
.body math{font-size:1.08em}
.body img{max-width:100%}
.imgs{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.imgs img{max-height:220px;max-width:100%;border-radius:var(--rs);border:1px solid var(--line);display:block}
.file{display:inline-flex;gap:6px;align-items:center;font:500 12px/1 var(--mono);color:var(--t2);background:var(--s2);border:1px solid var(--line);border-radius:6px;padding:6px 8px;margin:8px 6px 0 0}
.tool{margin:8px 0;background:var(--s2)}
.tool summary{font-size:13px}
.tool .tname{font:500 12.5px/1 var(--mono);color:var(--t1)}
.tool .tlabel{color:var(--t3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}
.tms{font:400 11.5px/1 var(--mono);color:var(--t3);margin-left:auto;padding-left:8px}
.tool .ticon{color:var(--t2)}
.tool .sub{margin-left:18px}
.lbl2{font:600 10.5px/1 var(--ui);letter-spacing:.08em;text-transform:uppercase;color:var(--t3);margin:14px 0 0;display:flex;gap:8px;align-items:center}
.lbl2 .pill{text-transform:none;letter-spacing:0;font-weight:500;font-size:11.5px}
.lbl2 em{font-style:normal;text-transform:none;letter-spacing:0;color:var(--aviso);font-weight:500}
.notice{margin-top:10px;padding:10px 14px;border-radius:var(--rs);border:1px solid rgba(251,191,36,.25);background:rgba(251,191,36,.06);color:#f5d68a;font-size:13px}
.notice.mal{border-color:rgba(248,113,113,.3);background:rgba(248,113,113,.07);color:#f6b0b0}
.foot{margin-top:40px;color:var(--t3);font-size:12px;text-align:center}
@media (max-width:640px){.wrap{padding:28px 14px 60px}.kv{grid-template-columns:1fr}.msg.user{margin-left:0}}
@media print{.toolbar{display:none}body{background:var(--bg)}details::details-content{height:auto;content-visibility:visible}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;

// Expandir y plegar todas las tools, y abrir una si se llega con su ancla.
const JS = `
document.querySelectorAll('[data-todas]').forEach((b)=>b.addEventListener('click',()=>{const abrir=b.dataset.todas==='abrir';document.querySelectorAll('details.tool,details.ctx').forEach((d)=>{d.open=abrir;});}));
const abrirHash=()=>{const d=location.hash&&document.getElementById(location.hash.slice(1));if(d&&d.tagName==='DETAILS'){let x=d;while(x){if(x.tagName==='DETAILS')x.open=true;x=x.parentElement;}}};
addEventListener('hashchange',abrirHash);abrirHash();
`;

function toolHtml(fila, num, I) {
  const { m } = fila;
  const t = tono(m.estado);
  const args = argsLindos(m);
  const imgs = Array.isArray(m.imagenes) ? m.imagenes : [];
  const iconoTool = typeof I.tool === 'function' ? I.tool(m.tool) : I.tool;
  const cuerpo = [
    `<div class="lbl2">Status <span class="pill"><span class="dot ${t}"></span>${esc(ESTADOS_TOOL[m.estado] ?? m.estado ?? '?')}</span>${m.sub ? `<span class="pill">subagent${m.subN ? ` ${m.subN}` : ''}</span>` : ''}${m.id ? `<span class="pill mono">${esc(m.id)}</span>` : ''}</div>`,
    String(m.texto ?? '').trim() ? `<div class="lbl2">Label</div><pre>${esc(m.texto)}</pre>` : '',
    args ? `<div class="lbl2">Arguments${m.argsCortados ? ' <em>cut at 4000 characters</em>' : ''}</div><pre>${esc(args)}</pre>` : '<div class="lbl2">Arguments <em>not recorded (before 1.45.0)</em></div>',
    typeof m.salida === 'string' && m.salida ? `<div class="lbl2">Output${m.cortada ? ' <em>only the beginning was kept</em>' : ''}</div><pre>${esc(m.salida)}</pre>` : '',
    imgs.length ? `<div class="lbl2">Images</div><div class="imgs">${imgs.map((i) => (imagenSegura(i.dataUrl) ? `<img src="${i.dataUrl}" alt="${esc(i.name ?? 'image')}">` : `<span class="file">${esc(i.archivo ?? i.name ?? 'image')}</span>`)).join('')}</div>` : '',
    m.detalle && typeof m.detalle === 'object' ? `<div class="lbl2">Details</div><pre>${esc(JSON.stringify(m.detalle, null, 2))}</pre>` : '',
    fila.subs.length ? `<div class="lbl2">Subagent calls</div><div class="sub">${fila.subs.map((s, i) => toolHtml(s, `${num}.${i + 1}`, I)).join('')}</div>` : '',
  ].join('');
  return `<details class="tool" id="tool-${esc(String(num).replace(/\./g, '-'))}-${esc(String(m.id ?? '').replace(/[^a-z0-9]/gi, ''))}"><summary><span class="dot ${t}"></span>${ic(iconoTool, 'ticon')}<span class="tname">${esc(m.tool ?? 'tool')}</span><span class="tlabel">${esc(String(m.texto ?? '').replace(/\s+/g, ' '))}</span><span class="tms">${Number.isFinite(m.ms) ? esc(duracion(m.ms)) : ''}</span>${ic(I.chevron, 'chev')}</summary><div class="dbody">${cuerpo}</div></details>`;
}

function turnoHtml(t, cx, md, I) {
  const yo = t.usuario?.de || cx.yo || 'You';
  const agente = t.asistentes.find((m) => m.de)?.de || cx.agente?.nombre || 'Agent';
  const u = t.usuario;
  const partes = [];
  partes.push(`<div class="thead"><span class="num">${t.n}</span><span class="lbl">Turn ${t.n}</span>${t.inicio ? `<span>${esc(fechaHora(t.inicio))}</span>` : ''}${t.ms != null ? `<span class="pill">${ic(I.reloj)}${esc(duracion(t.ms))}</span>` : ''}${t.estado ? `<span class="pill"><span class="dot ${tono(t.estado)}"></span>${esc(ESTADOS_TURNO[t.estado] ?? t.estado)}</span>` : ''}</div>`);
  if (u) {
    const imgs = (Array.isArray(u.imagenes) ? u.imagenes : []).map(imagenSegura).filter(Boolean);
    const archivos = Array.isArray(u.archivos) ? u.archivos : [];
    partes.push(`<div class="msg user"><div class="who"><span class="avatar">${esc((yo.trim()[0] || 'Y').toUpperCase())}</span><b>${esc(yo)}</b>${u.t ? `<span class="sep"></span><span>${esc(hora(u.t))}</span>` : ''}${canalDe(u) !== 'texto' ? `<span class="sep"></span><span>${esc(CANALES[canalDe(u)])}</span>` : ''}</div><div class="body">${String(u.texto ?? '').trim() ? mdPlano(u.texto) : '<p class="note">(no text)</p>'}</div>${imgs.length ? `<div class="imgs">${imgs.map((src) => `<img src="${src}" alt="attached image">`).join('')}</div>` : ''}${archivos.map((f) => {
      const c = typeof f?.content === 'string' ? f.content : '';
      return c ? `<details class="ctx"><summary>${ic(I.archivo)}<span class="mono">${esc(f?.name ?? 'file')}</span><span class="tms">${esc(kb(f?.size))}</span>${ic(I.chevron, 'chev')}</summary><div class="dbody"><pre>${esc(c.slice(0, 4000))}${c.length > 4000 ? '\n\n[cut: first 4000 characters]' : ''}</pre></div></details>` : `<span class="file">${ic(I.archivo)}${esc(f?.name ?? 'file')} ${esc(kb(f?.size))}</span>`;
    }).join('')}</div>`);
  }
  if (t.asistentes.length || t.tools.length) {
    let num = 0;
    const dentro = t.partes.map((p) => (p.tipo === 'texto' ? `<div class="body">${md(p.m.texto)}</div>` : toolHtml(p, ++num, I))).join('');
    const avisos = [
      t.nota ? `<div class="notice mal">${esc(t.nota)}</div>` : NOTAS[t.estado] ? `<div class="notice">${esc(NOTAS[t.estado])}</div>` : '',
      t.agotado ? '<div class="notice">The turn hit the limit of tool rounds and stopped calling tools.</div>' : '',
      t.noOido ? '<div class="notice">Phone-call turn the user talked over: this was never heard and does not go back to the model.</div>' : '',
    ].join('');
    partes.push(`<div class="msg agent"><div class="who"><span class="avatar">${ic(I.agente) || esc(agente[0] ?? 'A')}</span><b>${esc(agente)}</b>${t.modelos.length ? `<span class="sep"></span><span class="mono">${esc(t.modelos.join(' then '))}</span>` : ''}${t.fin ? `<span class="sep"></span><span>${esc(hora(t.fin))}</span>` : ''}${t.tools.length ? `<span class="sep"></span><span>${t.tools.length} tool call${t.tools.length === 1 ? '' : 's'}</span>` : ''}</div>${dentro || '<p class="note">(the agent wrote nothing)</p>'}${avisos}</div>`);
  }
  return `<article class="turn" id="turn-${t.n}">${partes.join('')}</article>`;
}

/**
 * El chat como un informe HTML de un solo archivo. `contexto` como en
 * chatAMarkdownCompleto; `opciones`: { md(texto) → html (el markdown de un
 * mensaje del agente, ya seguro), iconos: { agente, reloj, chevron, archivo,
 * carpeta, tool: (nombre) → svg }, fuentes: { ui, mono } (data: URLs de woff2) }.
 */
export function chatAHtml(contexto = {}, mensajes = [], { md = mdPlano, iconos = {}, fuentes = {} } = {}) {
  const cx = contexto ?? {};
  const I = iconos ?? {};
  const { turnos, resumen: r } = analizar(mensajes);
  const titulo = String(cx.chat?.titulo ?? '').trim() || 'Chat';
  const exportado = cx.exportado ?? Date.now();
  const ag = cx.agente ?? {};
  const aj = cx.ajustes ?? {};
  const ch = cx.chat ?? {};
  const fuente = (fam, url, peso) => (typeof url === 'string' && /^data:font\/woff2;base64,/.test(url) ? `@font-face{font-family:'${fam}';src:url(${url}) format('woff2');font-weight:${peso};font-style:normal;font-display:swap}` : '');
  const max = Math.max(1, ...r.porTool.map((x) => x.llamadas));
  const kv = (pares) => `<dl class="kv">${pares.filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const grupos = Array.isArray(ag.toolsPorGrupo) ? ag.toolsPorGrupo : [];
  const nTools = grupos.reduce((s, g) => s + g.tools.length, 0);
  const estadosTool = Object.entries(r.porEstado).map(([e, n]) => `${n} ${ESTADOS_TOOL[e] ?? e}`).join(', ');

  const cabeza = `<header class="top"><div class="eyebrow">${ic(I.exportar)}BlackCode${cx.app?.version ? ` ${esc(cx.app.version)}` : ''} · chat export</div><h1>${esc(titulo)}</h1><div class="chips">${[
    ag.nombre ? `<span class="chip">${ic(I.agente)}<b>${esc(ag.nombre)}</b></span>` : '',
    r.modelos.length ? `<span class="chip"><span class="mono">${esc(r.modelos.join(', '))}</span></span>` : ag.modelo ? `<span class="chip"><span class="mono">${esc(ag.modelo)}</span></span>` : '',
    ch.creado ? `<span class="chip">${ic(I.reloj)}${esc(fechaHora(ch.creado))}</span>` : '',
    `<span class="chip"><b>${r.turnos}</b> turn${r.turnos === 1 ? '' : 's'}</span>`,
    `<span class="chip">${ic(typeof I.tool === 'function' ? I.tool('') : I.tool)}<b>${r.tools}</b> tool call${r.tools === 1 ? '' : 's'}</span>`,
  ].join('')}</div></header>`;

  const resumen = `<section class="card"><h2>Summary</h2><div class="stats">${[
    [String(r.turnos), 'turns', ''],
    [String(r.tools), `tool calls${r.toolsSub ? ` (${r.toolsSub} by subagents)` : ''}`, ''],
    [String(r.porEstado.error ?? 0), 'tool errors', r.porEstado.error ? 'mal' : ''],
    [String(r.turnosConProblema), 'turns not completed', r.turnosConProblema ? 'aviso' : ''],
    [r.respuestaMedia != null ? duracion(r.respuestaMedia) : '–', 'average response', ''],
    [r.desde ? duracion(r.hasta - r.desde) : '–', 'span of the chat', ''],
  ].map(([v, k, c]) => `<div class="stat"><div class="v${c ? ` ${c}` : ''}">${esc(v)}</div><div class="k">${esc(k)}</div></div>`).join('')}</div>${
    r.porTool.length ? `<table><thead><tr><th>Tool</th><th class="n">Calls</th><th class="n">ok</th><th class="n">error</th><th class="n">other</th><th class="n">Time</th><th></th></tr></thead><tbody>${r.porTool.map((x) => `<tr><td><span class="mono">${esc(x.nombre)}</span></td><td class="n">${x.llamadas}</td><td class="n">${x.ok}</td><td class="n">${x.error}</td><td class="n">${x.otras}</td><td class="n">${esc(duracion(x.ms))}</td><td><div class="bar"><i style="width:${(100 * x.llamadas / max).toFixed(1)}%"></i>${x.error ? `<i class="e" style="width:${(100 * x.error / max).toFixed(1)}%"></i>` : ''}</div></td></tr>`).join('')}</tbody></table>` : '<p class="note">No tools ran in this chat.</p>'
  }${kv([
    ['Tool calls by status', estadosTool ? esc(estadosTool) : ''],
    ['Time inside tools', r.toolsMs ? esc(duracion(r.toolsMs)) : ''],
    ['Longest response', r.respuestaMax != null ? esc(duracion(r.respuestaMax)) : ''],
    ['From', r.desde ? esc(`${fechaHora(r.desde)} to ${fechaHora(r.hasta)}`) : ''],
    ['Attachments sent', r.imagenes || r.archivos ? esc(`${r.imagenes} image(s), ${r.archivos} file(s)`) : ''],
  ])}</section>`;

  const seccionContexto = `<section class="card"><h2>Context</h2>${kv([
    ['Chat id', ch.id ? `<span class="mono">${esc(ch.id)}</span>` : ''],
    ['Created', ch.creado ? esc(`${fechaHora(ch.creado)} (${huso(ch.creado)})`) : ''],
    ['Last activity', ch.tocado ? esc(`${fechaHora(ch.tocado)} (${huso(ch.tocado)})`) : ''],
    ['Working folder', ch.carpeta ? `<span class="mono">${esc(ch.carpeta)}</span>` : ''],
    ['Channel', ch.canal ? esc(CANALES[ch.canal] ?? ch.canal) : ''],
    ['Agent', ag.nombre ? esc(ag.nombre) : ''],
    ['Provider', ag.proveedorNombre ? esc(ag.proveedorNombre) : ''],
    ['Model now', ag.modelo ? `${ag.modeloNombre && ag.modeloNombre !== ag.modelo ? `${esc(ag.modeloNombre)} ` : ''}<code>${esc(ag.modelo)}</code>` : ''],
    ['Models used here', r.modelos.length ? r.modelos.map((x) => `<code>${esc(x)}</code>`).join(' ') : 'not recorded'],
    ['Model accepts tools', ag.modeloConTools == null ? '' : ag.modeloConTools ? 'yes' : 'no'],
    ['Memory', ag.memoria == null ? '' : ag.memoria ? 'on' : 'off'],
    ['Glossary', ag.glosario == null ? '' : ag.glosario ? 'on' : 'off'],
    ['Tool approval', aj.modoTools === 'auto' ? 'automatic' : aj.modoTools === 'manual' ? 'manual (risky tools ask first)' : ''],
    ['Web search', aj.buscador ? esc(aj.buscador) : ''],
    ['Subagents', aj.subagentes ? (aj.subagentes.modelo ? `${esc(aj.subagentes.proveedor)} <span class="mono">${esc(aj.subagentes.modelo)}</span>` : 'same model as the agent') : ''],
    ['Titles by a model', aj.titulos == null ? '' : aj.titulos ? 'on' : 'off'],
    ['User name', cx.yo ? esc(cx.yo) : ''],
  ])}<details class="ctx"><summary>${ic(I.tool && typeof I.tool === 'function' ? I.tool('') : I.tool)}<span>Tools turned on</span><span class="tms">${nTools}</span>${ic(I.chevron, 'chev')}</summary><div class="dbody">${grupos.length ? grupos.map((g) => `<div class="grupo">${esc(g.grupo)}</div><div class="tags">${g.tools.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>`).join('') : '<p class="note">None.</p>'}</div></details><details class="ctx"><summary><span>Agent instructions</span><span class="tms">${String(ag.instrucciones ?? '').length} characters</span>${ic(I.chevron, 'chev')}</summary><div class="dbody">${String(ag.instrucciones ?? '').trim() ? `<pre>${esc(ag.instrucciones)}</pre>` : '<p class="note">None.</p>'}</div></details><p class="note">The agent and the settings are as they were when this was exported: they may have changed since the chat ran. The model of each turn was recorded with the turn. The agent's thinking is not stored; tool outputs keep only their beginning; arguments are recorded since BlackCode 1.45.0, with passwords and tokens hidden.</p></section>`;

  const conversacion = `<section class="card"><h2>Conversation</h2><div class="toolbar"><button type="button" data-todas="abrir">Expand all</button><button type="button" data-todas="cerrar">Collapse all</button></div>${turnos.length ? turnos.map((t) => turnoHtml(t, cx, md, I)).join('') : '<p class="note">Empty chat.</p>'}</section>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="generator" content="BlackCode${cx.app?.version ? ` ${esc(cx.app.version)}` : ''}">
<title>${esc(titulo)} · BlackCode</title>
<style>${fuente('Inter', fuentes.ui, '100 900')}${fuente('Roboto Mono', fuentes.mono, '100 700')}${CSS}</style>
</head>
<body>
<main class="wrap">
${cabeza}
${resumen}
${seccionContexto}
${conversacion}
<p class="foot">Exported ${esc(fechaHora(exportado))} (${esc(huso(exportado))}) from BlackCode${cx.app?.version ? ` ${esc(cx.app.version)}` : ''}</p>
</main>
<script>${JS}</script>
</body>
</html>
`;
}

/** Un nombre de archivo para el chat: su título, sin lo que Windows no acepta. */
export function nombreDeArchivo(titulo, ext = 'md') {
  const limpio = String(titulo ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80);
  return `${limpio || 'Chat'}.${ext}`;
}
