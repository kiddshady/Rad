// La vista de chat: a la izquierda el agente y sus chats, a la derecha la
// conversación y el campo para escribir.

import { menuButton, contextMenu } from '/@core/menu.js';
import { reconcile } from '/@core/list.js';
import { openModal, confirm } from '/@core/modal.js';
import { setBusy } from '/@core/busy.js';
import { wireScroll } from '/@core/scroll.js';
import { wireControls, setFieldError } from '/@core/controls.js';
import { swapText, ms, token, opacityNow, whenDone, SAFETY_MS, relay } from '/@core/motion.js';
import * as datos from './datos.js';
import * as llave from './llave.js';
import { pintar } from './markdown.js';
import { abrirAgente } from './agentes.js';
import { filaTool, ponerTool, cuentaTools, abrirPermiso } from './tools.js';
import { h, icono, ICONOS } from './piezas.js';
import { montarCanvas } from './canvas.js';
import { montarNavegador } from './navegador.js';
import { montarTerminal } from './terminal.js';
import { openMenu } from '/@core/menu.js';
import { toast } from '/@core/toast.js';
import { crearAdjuntos, adjuntosDe } from './adjuntos.js';
import { ponerHora } from './hora.js';
import { abrirAjustes } from './ajustes.js';
import { chatAMarkdown, chatAMarkdownCompleto, chatAHtml, nombreDeArchivo } from './exportar.js';
import { iconoTool } from './iconos-tools.js';
import { lista as katexListo } from './formula.js';
import { botonLlamada } from './llamada.js';

// Los items que no son un chat ni un mensaje: el lugar vacío de cada lista.
const VACIO = '_vacio';
// Cuánto se puede estar lejos del fondo y seguir «pegado» a lo que llega.
const PEGADO_PX = 48;
// Hasta cuándo un scroll se le atribuye al último gesto (la rueda sigue un rato).
const GESTO_MS = 400;
// Cuánto hay que haber subido para que aparezca el botón de ir al final, y
// cuánto se le da al scroll suave para llegar (después llega de una).
const LEJOS_PX = 140;
const BAJADA_MS = 700;

const NOTAS = {
  frenado: 'Stopped.',
  cortado: 'Left unfinished: BlackCode was closed while the answer was arriving.',
  largo: 'Cut off here: it reached the maximum length of an answer.',
  rechazo: 'The model declined to answer this.',
};

// ---------- Exportar (1.45.0) ----------

/** Lo que no está en los mensajes y hace falta para entender el chat: el
 *  agente (con sus instrucciones y sus tools, como están ahora), los ajustes
 *  que cambian cómo corre un turno, y la versión. */
function contextoDeExport(c, a) {
  const tools = datos.toolsDe(a);
  const toolsPorGrupo = datos.gruposTools()
    .map((g) => ({ grupo: g.nombre, tools: g.tools.filter((t) => tools.includes(t)) }))
    .filter((g) => g.tools.length);
  const mcp = tools.filter(datos.esMarcaMcp);
  if (mcp.length) toolsPorGrupo.push({ grupo: 'MCP servers', tools: mcp.map((t) => t.slice(datos.MARCA_MCP.length)) });
  const sub = datos.subagentes();
  return {
    app: { version: window.rad.app?.version ?? '' },
    exportado: Date.now(),
    yo: datos.nombreUsuario(),
    chat: { id: c.id, titulo: c.titulo, creado: c.creado, tocado: c.tocado, carpeta: datos.carpetaDe(c.id), canal: c.canal ?? (c.voz ? 'voz' : '') },
    agente: a ? {
      nombre: a.nombre, proveedor: a.proveedor, proveedorNombre: datos.nombreProveedor(a.proveedor),
      modelo: a.modelo, modeloNombre: datos.nombreModelo(a.proveedor, a.modelo), modeloConTools: datos.modeloConTools(a.proveedor, a.modelo),
      instrucciones: a.instrucciones ?? '', toolsPorGrupo, memoria: datos.conMemoria(a), glosario: datos.conGlosario(a),
    } : {},
    ajustes: { modoTools: datos.modoTools(), buscador: datos.buscador(), subagentes: sub?.modelo ? { proveedor: datos.nombreProveedor(sub.proveedor), modelo: sub.modelo } : {}, titulos: datos.titulosConModelo() },
  };
}

/** Una fuente de la app como data: URL, para que el informe se vea igual sin conexión. */
async function fuenteEmbebida(ruta) {
  try {
    const bytes = new Uint8Array(await (await fetch(ruta)).arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:font/woff2;base64,${btoa(bin)}`;
  } catch { return ''; }
}

/** El markdown de un mensaje como HTML, con el mismo pintor del chat (que no
 *  interpreta HTML del modelo: arma nodos). Sin los botones de copiar, y las
 *  fórmulas en su MathML, que el navegador dibuja sin KaTeX. */
function mdAHtml(texto) {
  const caja = document.createElement('div');
  pintar(caja, String(texto ?? ''));
  caja.querySelectorAll('button').forEach((b) => b.remove());
  caja.querySelectorAll('.dm-formula').forEach((f) => {
    const math = f.querySelector('.katex-mathml math');
    if (math) f.replaceChildren(math);
  });
  caja.querySelectorAll('a[href]').forEach((x) => { x.target = '_blank'; x.rel = 'noopener noreferrer'; });
  return caja.innerHTML;
}

async function piezasDelInforme() {
  await katexListo().catch(() => {});
  const [ui, mono] = await Promise.all([
    fuenteEmbebida('/@fonts/inter/inter-opsz-wght-normal.woff2'),
    fuenteEmbebida('/@fonts/roboto-mono/roboto-mono-latin-wght-normal.woff2'),
  ]);
  return {
    md: mdAHtml,
    fuentes: { ui, mono },
    iconos: { agente: ICONOS.agentes, reloj: ICONOS.reloj, chevron: ICONOS.chevron, archivo: ICONOS.nota, exportar: ICONOS.exportar, tool: (nombre) => iconoTool(nombre).innerHTML },
  };
}

// Los avisos del redactor: se leen antes de mandar.
const NOTA_CIEGO = 'This model can’t see images: they will stay in the chat, but it won’t get them.';
const NOTA_CERRADO = 'This agent can’t open files: it will only know the name of what you attached.';

export function montarChat(el, { router }) {
  el.classList.add('dm-chat');

  // ---------- El lado: agente y chats ----------
  // El selector dice solo el nombre del agente, como un select: con qué
  // modelo habla ya lo dicen la cabecera de la conversación y la barra de
  // estado. (Con el modelo debajo, un nombre largo de Venice se salía del
  // botón por encima del chevron.)
  const agNombre = h('span', 'dm-agente-nombre rad-swap');
  const selector = h('button', 'dm-agente', { type: 'button', 'data-accion': 'agente' }, agNombre, icono('chevron', 'dm-agente-chevron'));
  menuButton(selector, () => [
    ...datos.listaAgentes().map((a) => ({ id: a.id, label: a.nombre, checked: a.id === datos.agenteActual().id, onSelect: () => datos.elegirAgente(a.id) })),
    { separator: true },
    { id: 'nuevo', label: 'New agent', icon: icono('mas').innerHTML, onSelect: async () => { const a = await abrirAgente(); if (a) datos.elegirAgente(a.id); } },
    { id: 'todos', label: 'Manage agents', icon: icono('agentes').innerHTML, onSelect: () => router.go('agentes') },
  ], { matchAnchorWidth: true });

  const nuevo = h('button', 'rad-button dm-nuevo', { type: 'button', 'data-accion': 'nuevo-chat' }, icono('mas'), 'New chat');

  // ---------- Buscar y seleccionar ----------
  // Como en Umbra, sin las carpetas (Fran no las usa): un campo que filtra los
  // chats del agente por su nombre, y un modo de selección para borrar varios
  // de una. En ese modo «New chat» deja su lugar a la barra de la selección
  // (Select all, cuántos, borrar y salir), y cada fila muestra su casilla. Los
  // chats de canal no se seleccionan: su grupo ya tiene su «borrar todos».
  const campoBuscar = h('input', 'rad-input dm-buscar-campo', { type: 'text', placeholder: 'Search chats', 'aria-label': 'Search chats', spellcheck: 'false', autocomplete: 'off', 'data-campo': 'buscar-chats' });
  const limpiarBuscar = h('button', 'rad-iconbutton dm-buscar-limpiar', { type: 'button', 'aria-label': 'Clear search', 'data-rad-tip': 'Clear', 'data-accion': 'buscar-limpiar', tabindex: '-1' }, icono('cerrar'));
  const cajaBuscar = h('div', 'dm-buscar', {}, icono('lupa', 'dm-buscar-lupa'), campoBuscar, limpiarBuscar);
  const botonSeleccionar = h('button', 'rad-iconbutton dm-seleccionar', { type: 'button', 'aria-label': 'Select chats', 'aria-pressed': 'false', 'data-rad-tip': 'Select chats', 'data-accion': 'seleccionar' }, icono('seleccionar'));
  const todos = h('input', '', { type: 'checkbox', 'data-campo': 'seleccionar-todos' });
  const cuentaSel = h('span', 'dm-sel-cuenta rad-swap');
  const borrarSel = h('button', 'rad-iconbutton dm-sel-borrar', { type: 'button', 'aria-label': 'Delete selected', 'data-rad-tip': 'Delete selected', 'data-accion': 'borrar-seleccion', disabled: true }, icono('tacho'));
  const salirSel = h('button', 'rad-iconbutton dm-sel-salir', { type: 'button', 'aria-label': 'Done', 'data-rad-tip': 'Done', 'data-rad-tip-key': 'Esc', 'data-accion': 'salir-seleccion' }, icono('cerrar'));
  const barraSel = h('div', 'dm-sel', {}, h('label', 'rad-check dm-sel-todos', {}, todos, h('span', 'rad-check-box'), 'Select all'), cuentaSel, borrarSel, salirSel);
  barraSel.inert = true;
  wireControls(barraSel);
  const cabezaLista = h('div', 'dm-lado-cabeza', {}, nuevo, barraSel);
  let busqueda = '';                // lo que se busca, ya sin tildes ni mayúsculas
  let seleccionando = false;
  const elegidos = new Set();       // ids de los chats marcados
  const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const coincide = (c) => !busqueda || sinTildes(c.titulo).includes(busqueda);

  // (esfumada de los dos lados: el borde de la hoja no hace de línea, Fran lo pidió en la 1.13.0)
  const lista = h('div', 'dm-chats rad-scroll');
  wireScroll(lista);
  // Adentro: los chats de siempre y, al fondo de todo, el grupo de los canales
  // (lo que entró solo: lo dicho al micrófono, Telegram, las llamadas). El grupo se pliega, y no ocupa
  // lugar mientras no hay ninguno.
  // Arriba de todo, los chats fijados, en su grupo «Pinned»; los demás quedan
  // debajo, con el rótulo «Recent». Los dos se pliegan. Sin ninguno fijado no
  // hay ni grupo ni rótulos: la lista es la de siempre.
  const hacerGrupo = (nombre, accion, suIcono = null) => {
    const cabeza = h('button', 'dm-canales-cabeza', { type: 'button', 'aria-expanded': 'true', 'data-accion': accion }, icono('chevron', 'dm-canales-chev'), ...(suIcono ? [icono(suIcono)] : []), h('span', 'dm-canales-nombre', {}, nombre));
    const suLista = h('div', 'dm-chats-lista', { role: 'list' });
    const caja = h('div', 'dm-canales-caja', { 'data-abierto': '' }, h('div', 'dm-canales-in dm-grupo-llano', {}, suLista));
    const rotulo = h('div', 'dm-grupo-rotulo', {}, h('div', 'dm-grupo-rotulo-in', {}, h('div', 'dm-canales-fila', {}, cabeza)));
    cabeza.addEventListener('click', () => datos.ponerGrupoAbierto(accion, !datos.grupoAbierto(accion)));
    return { cabeza, lista: suLista, caja, rotulo };
  };
  const fij = hacerGrupo('Pinned', 'fijados');
  const rec = hacerGrupo('Recent', 'recientes');
  const fijados = h('section', 'dm-canales dm-grupo-arriba', { 'data-grupo': 'fijados', 'data-vacio': '', 'aria-label': 'Pinned' }, h('div', 'dm-canales-todo', {}, fij.rotulo, fij.caja));
  fijados.inert = true;
  rec.rotulo.setAttribute('data-vacio', '');
  rec.rotulo.inert = true;
  const recientes = h('section', 'dm-grupo', { 'data-grupo': 'recientes', 'aria-label': 'Chats' }, rec.rotulo, rec.caja);
  const comunes = rec.lista;
  // Adentro de Channels, un subgrupo por tipo (Fran lo eligió en su maqueta
  // llamada-ui.html, 29/11/2026: «jerarquiza al mismo nivel channels con
  // recent»): lo dicho al micrófono (el Atom Echo o uno de la PC, como la
  // webcam), lo de Telegram, las llamadas y lo que se dicen dos agentes de PCs
  // distintas. Cada uno se pliega, y no ocupa lugar mientras está vacío.
  const SUBCANALES = [
    // (Voice con la onda de Settings › Voice: pedido de Fran; el de Channels sigue con las ondas)
    { id: 'voz', nombre: 'Voice', icono: 'onda', es: (c) => c.voz === true },
    { id: 'telegram', nombre: 'Telegram', icono: 'avion', es: (c) => c.canal === 'telegram' },
    { id: 'llamadas', nombre: 'Calls', icono: 'llamada', es: (c) => c.canal === 'telefono' },
    // (el robotito de la pestaña Agents: pedido de Fran, 07/12/2026)
    { id: 'agentes', nombre: 'Agents', icono: 'agentes', es: (c) => c.canal === 'agentes' },
  ].map((t) => {
    const g = hacerGrupo(t.nombre, `canal-${t.id}`, t.icono);
    const seccion = h('section', 'dm-canales dm-subcanal', { 'data-grupo': `canal-${t.id}`, 'data-vacio': '', 'aria-label': t.nombre }, h('div', 'dm-canales-todo', {}, g.rotulo, g.caja));
    seccion.inert = true;
    return { ...t, ...g, seccion };
  });
  const canalesCabeza = h('button', 'dm-canales-cabeza', { type: 'button', 'aria-expanded': 'true', 'data-accion': 'canales', 'data-rad-tip': 'What came in by mic, Telegram, calls and other agents, and the answers' },
    icono('chevron', 'dm-canales-chev'), icono('canal'), h('span', 'dm-canales-nombre', {}, 'Channels'));
  const canalesBorrar = h('button', 'rad-iconbutton dm-canales-borrar', { type: 'button', 'aria-label': 'Delete all channel chats', 'data-rad-tip': 'Delete all', 'data-accion': 'canales-borrar' }, icono('tacho'));
  const canalesCaja = h('div', 'dm-canales-caja', { 'data-abierto': '' }, h('div', 'dm-canales-in', {}, ...SUBCANALES.map((t) => t.seccion)));
  const canales = h('section', 'dm-canales', { 'data-grupo': 'canales', 'data-vacio': '', 'aria-label': 'Channels' }, h('div', 'dm-canales-todo', {}, h('div', 'dm-canales-fila', {}, canalesCabeza, canalesBorrar), canalesCaja));
  canales.inert = true;
  lista.append(fijados, recientes, canales);
  // (el lado y la escena son dos hojas sueltas, con aire entre ellas: core 0.21.0)
  const lado = h('aside', 'dm-lado rad-sheet', { 'data-rad-chrome': '' }, selector, cabezaLista, h('div', 'dm-buscar-fila', {}, cajaBuscar, botonSeleccionar), lista);

  // ---------- La conversación ----------
  // (solo el nombre del chat: el agente y el modelo los dice la barra de estado)
  const titulo = h('h2', 'dm-conv-titulo rad-swap');
  // Las tools del agente, a la vista y a un clic: nacen apagadas, y con el
  // interruptor solo en el formulario del agente no había forma de enterarse,
  // desde el chat, de que el modelo no las tenía.
  const toolsTexto = h('span', 'dm-conv-tools-texto rad-swap');
  const botonTools = h('button', 'rad-button dm-conv-tools', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'tools', 'data-rad-tip': 'What this agent can do on this PC', 'data-rad-tip-side': 'bottom' }, icono('tool'), h('span', 'dm-conv-tools-caja', {}, toolsTexto));
  menuButton(botonTools, () => {
    const a = datos.agenteActual();
    const tiene = new Set(datos.toolsDe(a));
    const grupos = datos.gruposTools();
    return [
      ...(datos.modeloConTools(a.proveedor, a.modelo) ? [] : [{ id: 'sin-soporte', label: 'This model does not accept tools', disabled: true }, { separator: true }]),
      ...grupos.map((g) => {
        const prendido = g.tools.some((t) => tiene.has(t));
        return {
          id: g.id,
          label: g.nombre,
          checked: prendido,
          onSelect: () => datos.ponerTools(a.id, prendido ? [...tiene].filter((t) => !g.tools.includes(t)) : [...tiene, ...g.tools]),
        };
      }),
      { separator: true },
      // «Todas» son las de siempre: un grupo opcional (Images, que gasta plata
      // en cada llamada) no se prende de rebote. Si ya estaba prendido, sigue.
      { id: 'todas', label: 'Turn all on', onSelect: () => datos.ponerTools(a.id, [...grupos.flatMap((g) => (g.opcional ? g.tools.filter((t) => tiene.has(t)) : g.tools)), ...[...tiene].filter(datos.esMarcaMcp)]) },
      { id: 'ninguna', label: 'Turn all off', onSelect: () => datos.ponerTools(a.id, []) },
    ];
  }, { align: 'end' });
  // Exportar el chat (1.9.0, y 1.45.0 con el informe): un menú con tres
  // salidas (ver exportar.js). El HTML y el Markdown para analizar llevan todo
  // (contexto, tools con sus argumentos, tiempos); «Conversation only» es el
  // .md limpio de siempre. El archivo lo escribe el proceso principal.
  const botonExportar = h('button', 'rad-iconbutton dm-conv-exportar', { type: 'button', 'data-accion': 'exportar', 'aria-label': 'Export chat', 'data-rad-tip': 'Export chat', 'data-rad-tip-side': 'bottom' }, icono('exportar'));
  menuButton(botonExportar, () => [
    { id: 'html', label: 'Report (.html)', onSelect: () => exportarChat('html') },
    { id: 'md', label: 'Markdown for analysis (.md)', onSelect: () => exportarChat('md') },
    { id: 'limpio', label: 'Conversation only (.md)', onSelect: () => exportarChat('limpio') },
  ], { align: 'end' });
  async function exportarChat(formato) {
    const c = datos.chatActual();
    if (!c) return;
    const mensajes = (await datos.hilo(c.id)).get().mensajes ?? [];
    if (!mensajes.some((m) => m.rol === 'user' || m.rol === 'assistant')) { toast({ text: 'There is nothing to export yet.' }); return; }
    // el agente DEL CHAT (no el que está elegido arriba)
    const a = datos.agente(c.agente) ?? datos.agenteActual();
    let texto;
    try {
      if (formato === 'limpio') texto = chatAMarkdown({ chat: c, agente: a?.nombre || 'Agent', yo: datos.nombreUsuario(), mensajes });
      else if (formato === 'md') texto = chatAMarkdownCompleto(contextoDeExport(c, a), mensajes);
      else texto = chatAHtml(contextoDeExport(c, a), mensajes, await piezasDelInforme());
    } catch (err) {
      toast({ text: `Could not export the chat: ${String(err?.message || err)}`, kind: 'danger' });
      return;
    }
    const ext = formato === 'html' ? 'html' : 'md';
    // (el .md para analizar no se llama igual que el limpio: uno pisaba al otro)
    const nombre = formato === 'md' ? nombreDeArchivo(c.titulo).replace(/\.md$/, ' (analysis).md') : nombreDeArchivo(c.titulo, ext);
    const r = await window.rad.invoke('chat:exportar', { nombre, texto, formato: ext }).catch((err) => ({ ok: false, error: String(err?.message || err) }));
    if (r?.ok) toast({ text: 'Chat exported' });
    else if (!r?.cancelado) toast({ text: `Could not export the chat: ${r?.error ?? 'unknown error'}`, kind: 'danger' });
  }
  const celda = h('div', 'dm-hilo-celda');
  // Ir al final de la conversación: un botón redondo que flota sobre el borde
  // de abajo, y aparece solo cuando uno subió a leer (es el de NeonCode). Va en
  // un marco al lado de la celda y no adentro: la celda releva conversaciones
  // y trata a cada hijo suyo como una.
  const bFinal = h('button', 'dm-al-final', { type: 'button', 'data-accion': 'al-final', 'aria-label': 'Jump to latest', 'data-rad-tip': 'Jump to latest', 'data-rad-tip-side': 'top', tabindex: '-1', 'aria-hidden': 'true' }, icono('chevron'));

  const irAjustes = h('button', 'rad-button', { type: 'button', 'data-accion': 'ir-ajustes' }, 'Go to Settings');
  irAjustes.addEventListener('click', () => abrirAjustes('providers'));
  const aviso = h('div', 'dm-aviso', { role: 'status' },
    h('div', 'dm-aviso-in', {}, h('div', 'dm-aviso-caja', {},
      icono('llave'), h('span', 'dm-aviso-texto rad-swap'), irAjustes)));

  const area = h('textarea', 'rad-input dm-area', { rows: '1', spellcheck: 'false', 'aria-label': 'Message', placeholder: 'Write a message' });
  const boton = h('button', 'rad-iconbutton dm-enviar', { type: 'submit', 'data-modo': 'enviar', 'data-rad-tip-side': 'top' },
    h('span', 'dm-enviar-iconos', {}, icono('enviar', 'dm-ic-enviar'), icono('frenar', 'dm-ic-frenar')));
  // Los adjuntos del mensaje que se está escribiendo: arriba del texto, con
  // el botón + a la izquierda. También entran pegando o soltando archivos.
  const adjuntos = crearAdjuntos({ alCambiar: () => ponerRedactor() });
  const mas = h('button', 'rad-iconbutton dm-mas', { type: 'button', 'data-accion': 'adjuntar', 'aria-label': 'Attach files or photos', 'data-rad-tip': 'Attach files or photos', 'data-rad-tip-key': 'Ctrl+U', 'data-rad-tip-side': 'top' }, icono('mas'));
  const selectorArchivos = h('input', 'dm-selector', { type: 'file', multiple: true, tabindex: '-1', 'aria-hidden': 'true' });
  // El aviso de que el modelo no ve imágenes: en un renglón que se
  // despliega, igual que el de un archivo que el agente no puede abrir (antes entraba con display y un relevo desde
  // vacío: el campo saltaba 21 px y el texto llegaba a los ~200 ms).
  const sinOjos = h('p', 'dm-redactor-nota rad-swap', { role: 'status' }, h('span', null, {}, NOTA_CIEGO));
  const redactor = h('form', 'dm-redactor', {}, adjuntos.tira, h('div', 'dm-redactor-pliegue', {}, h('div', 'dm-redactor-pliegue-in', {}, sinOjos)), h('div', 'dm-redactor-fila', {}, mas, area, boton), selectorArchivos);
  // La escena: la conversación y, a su derecha, el panel que esté abierto (el
  // canvas, el navegador o la terminal). El panel empuja a la conversación; no
  // la tapa (salvo la terminal, y el navegador cuando se lo estira).
  const escena = h('div', 'dm-escena rad-sheet');
  // El hueco de la escena es uno solo: abrir un panel cierra el otro.
  // Un panel que releva a otro del mismo tamaño es UNA sola hoja (auditoría
  // del 30/11/2026: del navegador a la terminal se cruzaban dos vidrios ~100
  // ms, con dos sombras, los cantos corridos 8 px y las cabeceras escritas una
  // sobre otra). Con `data-releva` en la escena, la hoja pasa de uno al otro en
  // el mismo cuadro, sin transición, y solo se releva lo de adentro: lo viejo
  // se va y lo nuevo entra cuando terminó (motion-timing §2, superficies de
  // vidrio). Si no miden lo mismo (la terminal con el navegador a medio estirar) van en
  // orden, con `data-turna`: uno se va del todo y después entra el otro.
  // Se espera al navegador: si su página se ve, primero saca la foto.
  let finReleva = null;
  const turnos = {
    async pedir(quien) {
      const yo = { canvas: lienzo, browser: nav, terminal: consola }[quien];
      const otro = [lienzo, nav, consola].find((p) => p !== yo && p.abierto());
      const mismoTamano = otro && Math.abs(otro.panel.offsetWidth - yo.panel.offsetWidth) <= 1;
      // La marca va DESPUÉS de esperar la foto (puesta antes, el navegador
      // todavía abierto tomaba la entrada del que llega y su barra se apagaba)
      // y en el mismo paso en que empieza a irse: la pone él (`alSoltar`). Un
      // instante más tarde ya salía con sus propios tiempos, y se cruzaban.
      let marcado = false;
      const marcar = () => {
        if (!otro || marcado) return;
        marcado = true;
        const soltar = () => { escena.removeAttribute('data-releva'); escena.removeAttribute('data-turna'); };
        soltar();
        escena.setAttribute(mismoTamano ? 'data-releva' : 'data-turna', '');
        clearTimeout(finReleva);
        finReleva = setTimeout(soltar, ms('dur-fast') + ms('dur-base') + 80);
      };
      if (quien !== 'browser') await nav.cerrar({ alSoltar: marcar });
      marcar();
      if (quien !== 'canvas') lienzo.cerrar({ rescatar: true, releva: true });
      if (quien !== 'terminal') consola.cerrar();
    },
    // El lugar de la conversación: el hueco del canvas o del navegador, y el
    // recorte donde el navegador estirado la pisa. Cambia de un paso (animar
    // el ancho la remaquetaría en cada cuadro), pero cuando no se ve: se esfuma,
    // toma su lugar nuevo y vuelve. Antes el paso se veía: al cerrar, el panel
    // se iba y quedaba la conversación angosta y cortada al lado de un vacío,
    // hasta que saltaba a su ancho (Fran, 07/12/2026); al abrir, al revés.
    // La llama cada panel al abrirse y al cerrarse, salvo cuando lo cierra otro
    // que llega: ahí la llama el que llega, y si miden lo mismo no pasa nada.
    // `ya`: sin esfumarla (la manija, la ventana que cambia de tamaño).
    acomodar({ ya = false } = {}) {
      const toca = () => ({ hueco: lienzo.abierto() || nav.abierto(), corte: nav.corte() });
      const poner = ({ hueco, corte }) => {
        lugar = { hueco, corte };
        escena.toggleAttribute('data-hueco', hueco);
        escena.style.setProperty('--dm-conv-corte', `${corte}px`);
      };
      const va = toca();
      const igual = va.hueco === lugar.hueco && va.corte === lugar.corte;
      const saliendo = escena.getAttribute('data-acomoda') === 'sale';
      // (ya se está esfumando: al terminar toma lo que toque en ese momento)
      if (saliendo && !igual) return;
      const entrar = () => {
        escena.setAttribute('data-acomoda', 'entra');
        acomodo = setTimeout(() => escena.removeAttribute('data-acomoda'), ms('dur-base') + 60);
      };
      // (se arrepintió a mitad de camino: vuelve desde donde iba)
      if (igual) { if (saliendo) { clearTimeout(acomodo); entrar(); } return; }
      if (ya || getComputedStyle(conv).opacity === '0') { poner(va); return; }
      clearTimeout(acomodo);
      escena.setAttribute('data-acomoda', 'sale');
      acomodo = setTimeout(() => { poner(toca()); entrar(); }, parseFloat(getComputedStyle(escena).getPropertyValue('--dm-tapa-sale')));
    },
  };
  let lugar = { hueco: false, corte: 0 };
  let acomodo = null;
  const lienzo = montarCanvas({ escena, turnos });
  const nav = montarNavegador({ escena, turnos, router });
  // (la terminal abre en la carpeta del chat que se está viendo)
  const consola = montarTerminal({ escena, turnos, router, carpeta: () => { const c = datos.chatActual(); return c ? datos.carpetaDe(c.id) : datos.carpetaInicio(); } });
  // La pantalla de inicio: lo que se ve cuando no hay ningún chat elegido, que
  // es como arranca siempre la app. El símbolo de BlackCode sin baldosa y dos
  // frases (las de Umbra). Ocupa el lugar de la conversación, el aviso y el
  // campo para escribir, que ahí no están: se escribe en un chat.
  const inicio = h('div', 'dm-inicio', {},
    h('img', 'dm-inicio-marca', { src: 'marca.png', alt: 'BlackCode', width: '92', height: '92', draggable: 'false' }),
    h('h2', 'dm-inicio-titulo', {}, 'Select or start a conversation'),
    h('p', 'dm-inicio-sub', {}, 'Create a new chat or select one from the sidebar to talk with an agent.'));
  const marco = h('div', 'dm-hilo-marco', {}, celda, bFinal);
  const cajaRedactor = h('div', 'dm-redactor-caja', {}, redactor);
  // Una charla entre agentes se mira: el campo para escribir no está. Mientras
  // el agente de esta PC trabaja en un encargo, en su lugar se despliega este
  // renglón: sin él, desde acá no habría con qué frenarlo.
  const frenarEncargo = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'frenar-encargo' }, 'Stop');
  frenarEncargo.addEventListener('click', () => { const c = datos.chatActual(); if (c) datos.frenar(c.id); });
  const encargo = h('div', 'dm-aviso dm-encargo', { role: 'status' },
    h('div', 'dm-aviso-in', {}, h('div', 'dm-aviso-caja', {},
      icono('agentes'), h('span', 'dm-aviso-texto rad-swap'), frenarEncargo)));
  encargo.inert = true;
  const conv = h('section', 'dm-conv', {},
    h('header', 'dm-conv-cabeza', { 'data-rad-chrome': '' }, titulo, botonLlamada(), nav.boton, consola.boton, lienzo.botonBiblioteca, botonExportar, botonTools),
    lienzo.barra, marco, aviso, encargo, cajaRedactor, inicio);
  const enInicio = () => !datos.chatActual();
  const mirando = () => datos.soloMirar(datos.chatActual());
  const ponerInicio = () => {
    const si = enInicio();
    conv.toggleAttribute('data-inicio', si);
    const mira = mirando();
    conv.toggleAttribute('data-mirar', mira);
    // lo que no se ve tampoco se toca ni recibe el foco
    marco.inert = si;
    cajaRedactor.inert = si || mira;
    inicio.setAttribute('aria-hidden', String(!si));
  };
  escena.append(conv, lienzo.panel, nav.panel, consola.panel);

  el.append(lado, escena);

  // ---------- La carpeta de trabajo ----------
  // Cada chat tiene la suya: donde corren los comandos de su agente y contra
  // qué se resuelven sus rutas relativas. Un chat nuevo arranca en la carpeta
  // de inicio (Settings) y después recuerda la propia: si el agente se mueve
  // con `cd`, se mueve ese chat y ningún otro. Va a la vista, debajo del campo
  // para escribir, porque sin eso no hay forma de saber dónde está parado un
  // agente (antes era una sola para toda la app y no se mostraba).
  const carpetaTexto = h('span', 'dm-carpeta-texto rad-mono rad-swap');
  const botonCarpeta = h('button', 'dm-carpeta', { type: 'button', 'data-accion': 'carpeta', 'data-rad-tip-side': 'top' }, icono('carpeta'), carpetaTexto);
  const filaCarpeta = h('div', 'dm-carpeta-fila', {}, botonCarpeta);
  redactor.parentElement.append(filaCarpeta);
  // Una ruta que no entra se acorta por el MEDIO: lo que importa es dónde
  // termina (los puntos suspensivos de CSS se comerían justo eso). Queda la
  // unidad y, desde el final, todas las carpetas que entren.
  const acortar = (ruta, max) => {
    if (ruta.length <= max) return ruta;
    const partes = ruta.split(/[\\/]/).filter(Boolean);
    let cola = partes.at(-1);
    for (let i = partes.length - 2; i > 0; i--) {
      const mas = `${partes[i]}\\${cola}`;
      if (partes[0].length + 3 + mas.length > max) break;
      cola = mas;
    }
    return `${partes[0]}\\…\\${cola}`;
  };
  // Cuántas letras entran en el renglón (es monoespaciada: se mide una).
  const lienzoLetra = document.createElement('canvas').getContext('2d');
  const entran = () => {
    const estilo = getComputedStyle(carpetaTexto);
    lienzoLetra.font = `${estilo.fontSize} ${estilo.fontFamily}`;
    const letra = lienzoLetra.measureText('0').width || 7;
    // (el ícono, su separación y el relleno del botón: unos 48 px)
    return Math.max(18, Math.floor((filaCarpeta.clientWidth - 48) / letra) - 1);
  };
  const carpetaActual = () => { const c = datos.chatActual(); return c ? datos.carpetaDe(c.id) : datos.carpetaInicio(); };
  const escribirCarpeta = () => swapText(carpetaTexto, acortar(carpetaActual(), entran()));
  // Al cambiar el ancho (la ventana, un panel que se abre) entra más o menos
  // de la ruta: eso es geometría, no un valor nuevo, así que el texto se
  // ajusta en su lugar, sin relevo. Con relevo titilaba en cada paso de un
  // arrastre del borde (8 relevos encimados; auditoría del 30/11/2026).
  const ajustarCarpeta = () => {
    const vivo = carpetaTexto.querySelector(':scope > :not(.rad-swap-out)');
    if (!vivo) { escribirCarpeta(); return; }
    const t = acortar(carpetaActual(), entran());
    if (vivo.textContent !== t) vivo.textContent = t;
  };
  new ResizeObserver(ajustarCarpeta).observe(filaCarpeta);
  let turnoCarpeta = 0;
  const ponerCarpeta = async () => {
    const ruta = carpetaActual();
    escribirCarpeta();
    botonCarpeta.setAttribute('aria-label', `Working folder of this chat: ${ruta}`);
    botonCarpeta.dataset.ruta = ruta;
    // ¿sigue existiendo? Si no, se dice: el próximo mensaje va a usar la de inicio.
    const mio = ++turnoCarpeta;
    const existe = await window.rad.invoke('chat:carpeta-existe', ruta).catch(() => true);
    if (mio !== turnoCarpeta) return;
    botonCarpeta.toggleAttribute('data-falta', !existe);
    botonCarpeta.setAttribute('data-rad-tip', existe ? 'Working folder of this chat' : 'This folder is gone: the next message will use the home folder');
  };
  // Con menuButton y no con un click que abre: el botón es un toggle. Tocarlo
  // con el menú abierto lo cierra; a mano, el mousedown sobre el botón ya lo
  // cerraba (es un clic «afuera» del menú) y el click que venía atrás lo volvía
  // a abrir: cerraba y abría de un salto (Fran lo vio, 25/11/2026).
  menuButton(botonCarpeta, () => {
    const ruta = carpetaActual();
    const c = datos.chatActual();
    const ocupado = Boolean(c && datos.respondiendo(c.id));
    const elChat = () => datos.chatActual() ?? datos.crearChat(datos.agenteActual().id);
    return [
      { id: 'elegir', label: ocupado ? 'Choose another folder (after this answer)' : 'Choose another folder…', icon: icono('carpeta').innerHTML, disabled: ocupado, onSelect: async () => {
        const elegida = await window.rad.invoke('chat:elegir-carpeta', ruta).catch(() => null);
        if (elegida) datos.ponerCarpeta(elChat().id, elegida);
      } },
      { id: 'abrir', label: 'Open in File Explorer', icon: icono('externo').innerHTML, onSelect: async () => {
        const r = await window.rad.invoke('chat:abrir-carpeta', ruta).catch(() => null);
        if (!r?.ok) toast({ text: 'That folder is gone.', kind: 'danger' });
      } },
      { id: 'copiar', label: 'Copy path', icon: icono('copiar').innerHTML, onSelect: () => navigator.clipboard.writeText(ruta).then(() => toast({ text: 'Copied' }), () => toast({ text: 'Could not copy', kind: 'danger' })) },
      { separator: true },
      { id: 'inicio', label: 'Back to the home folder', icon: icono('volver').innerHTML, disabled: ocupado || ruta === datos.carpetaInicio(), onSelect: () => datos.ponerCarpeta(elChat().id, datos.carpetaInicio()) },
    ];
  }, { side: 'top' });
  datos.on('chats', ponerCarpeta);
  datos.on('seleccion', ponerCarpeta);
  datos.on('ajustes', ponerCarpeta);
  ponerCarpeta();

  // ---------- La lista de chats ----------
  const acciones = (id) => {
    const c = datos.chat(id);
    return c && [
      // (un chat de canal no se fija: ya tiene su grupo)
      ...(datos.deCanal(c) ? [] : [{ id: 'fijar', label: c.fijado === true ? 'Unpin' : 'Pin', icon: icono('pin').innerHTML, onSelect: () => datos.fijarChat(c.id, c.fijado !== true) }]),
      { id: 'renombrar', label: 'Rename', icon: icono('lapiz').innerHTML, onSelect: () => renombrar(c) },
      { separator: true },
      { id: 'eliminar', label: 'Delete', danger: true, icon: icono('tacho').innerHTML, onSelect: () => eliminar(c) },
    ];
  };

  function renombrar(c) {
    const campo = h('input', 'rad-input', { type: 'text', maxlength: '80', autocomplete: 'off', spellcheck: 'false', 'data-autofocus': true, 'aria-label': 'Chat name' });
    campo.value = c.titulo;
    const caja = h('label', 'rad-field', {}, campo);
    wireControls(caja);
    const guardar = () => {
      if (!campo.value.trim()) { setFieldError(caja, 'Give it a name.'); campo.focus(); return false; }
      datos.renombrarChat(c.id, campo.value);
      return true;
    };
    const modal = openModal({
      title: 'Rename chat',
      body: caja,
      actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Save', variant: 'primary', onClick: guardar }],
    });
    campo.select();
    campo.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      modal.el.querySelector('.rad-button[data-variant="primary"]').click();
    });
  }

  async function eliminar(c) {
    const si = await confirm({
      title: 'Delete this chat?',
      text: `“${c.titulo}” and all its messages will be deleted. This can’t be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (si) datos.borrarChat(c.id);
  }

  // (el lugar vacío dice por qué: no hay chats, o no hay ninguno que se llame así)
  const textoVacio = () => (busqueda ? `No chats match “${campoBuscar.value.trim()}”.` : 'No chats with this agent yet.');
  const fila = (c) => {
    if (c.id === VACIO) {
      const p = h('p', 'dm-chats-vacio rad-swap');
      swapText(p, textoVacio());
      return p;
    }
    // (un chat de canal lleva debajo cuándo fue: se arman solos, y así se los distingue)
    const abrir = h('button', 'dm-fila-abrir', { type: 'button' }, h('span', 'dm-fila-textos', {}, h('span', 'dm-fila-titulo rad-swap'), ...(datos.deCanal(c) ? [h('span', 'dm-fila-fecha rad-swap')] : [])), h('span', 'dm-fila-punto', { 'aria-hidden': 'true' }, h('i')));
    const mas = h('button', 'rad-iconbutton dm-fila-mas', { type: 'button', 'aria-label': 'Chat actions', 'data-rad-tip': 'Actions' }, icono('puntos'));
    // La casilla de la selección: solo se ve en ese modo, y la marca el clic
    // en la fila (no es un label: así un clic no la cambia dos veces).
    const marca = h('span', 'rad-check dm-fila-marca', { 'aria-hidden': 'true' }, h('input', '', { type: 'checkbox', tabindex: '-1' }), h('span', 'rad-check-box'));
    const nodo = h('div', 'dm-fila', { role: 'listitem' }, marca, abrir, mas);
    wireControls(marca);
    abrir.addEventListener('click', () => {
      const id = nodo.dataset.radKey;
      if (seleccionando && !nodo.hasAttribute('data-voz')) alternar(id);
      else datos.verChat(id);
    });
    menuButton(mas, () => acciones(nodo.dataset.radKey), { align: 'end' });
    ponerFila(nodo, c);
    return nodo;
  };
  const ponerFila = (nodo, c) => {
    if (c.id === VACIO) { swapText(nodo, textoVacio()); return; }
    swapText(nodo.querySelector('.dm-fila-titulo'), c.titulo);
    const actual = datos.chatActual()?.id === c.id;
    if (actual) nodo.setAttribute('aria-current', 'true');
    else nodo.removeAttribute('aria-current');
    nodo.toggleAttribute('data-respondiendo', datos.respondiendo(c.id) || datos.esperaAlOtro(c.id));
    nodo.toggleAttribute('data-voz', datos.deCanal(c));
    const fecha = nodo.querySelector('.dm-fila-fecha');
    // (uno de Telegram o de una llamada dice que lo es: comparten el grupo con los de voz)
    if (fecha) swapText(fecha, c.canal === 'telegram' ? `Telegram · ${cuando(c.tocado)}` : c.canal === 'telefono' ? `Call · ${cuando(c.tocado)}` : c.canal === 'agentes' ? `${c.con} · ${cuando(c.tocado)}` : cuando(c.tocado));
    // (seleccionando, el botón de acciones se esconde: tampoco se llega con Tab)
    nodo.querySelector('.dm-fila-mas').inert = seleccionando && !datos.deCanal(c);
    const marcado = seleccionando && elegidos.has(c.id);
    nodo.querySelector('.dm-fila-marca > input').checked = marcado;
    nodo.toggleAttribute('data-elegido', marcado);
    // (en la selección, la fila es un botón que se prende y se apaga)
    const abrir = nodo.querySelector('.dm-fila-abrir');
    if (seleccionando && !datos.deCanal(c)) abrir.setAttribute('aria-pressed', String(marcado));
    else abrir.removeAttribute('aria-pressed');
  };
  // (día y hora del último mensaje, como los escribe el sistema: «25/11 · 15:50»)
  const cuando = (ms) => { const d = new Date(ms); return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' })} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}`; };
  const dibujarLista = () => {
    const suyos = datos.chatsDe(datos.agenteActual().id).filter(coincide);
    const deCanal = suyos.filter((c) => datos.deCanal(c));
    const losDemas = suyos.filter((c) => !datos.deCanal(c));
    const losFijados = losDemas.filter((c) => c.fijado === true);
    const losRecientes = losDemas.filter((c) => c.fijado !== true);
    reconcile(fij.lista, losFijados, { key: (c) => c.id, create: fila, update: ponerFila });
    // (el lugar vacío solo si no hay NINGÚN chat: con fijados o canales, esta lista queda sin nada)
    reconcile(comunes, losRecientes.length ? losRecientes : (losFijados.length || deCanal.length ? [] : [{ id: VACIO }]), { key: (c) => c.id, create: fila, update: ponerFila });
    fijados.toggleAttribute('data-vacio', !losFijados.length);
    fijados.inert = !losFijados.length;
    // (mientras se busca, los grupos plegados se abren: lo que coincide se ve siempre)
    const fijadosAbiertos = Boolean(busqueda) || datos.grupoAbierto('fijados');
    fij.cabeza.setAttribute('aria-expanded', String(fijadosAbiertos));
    fij.caja.toggleAttribute('data-abierto', fijadosAbiertos);
    fij.caja.inert = !fijadosAbiertos;
    // «Recent» solo lleva rótulo si hay fijados de los que distinguirse. Sin
    // rótulo no hay con qué desplegarla, así que va abierta aunque se la
    // hubiera dejado plegada: si no, los chats quedarían escondidos sin forma
    // de volver a verlos.
    rec.rotulo.toggleAttribute('data-vacio', !losFijados.length);
    rec.rotulo.inert = !losFijados.length;
    const recientesAbiertos = !losFijados.length || Boolean(busqueda) || datos.grupoAbierto('recientes');
    rec.cabeza.setAttribute('aria-expanded', String(recientesAbiertos));
    rec.caja.toggleAttribute('data-abierto', recientesAbiertos);
    rec.caja.inert = !recientesAbiertos;
    for (const t of SUBCANALES) {
      const suyos2 = deCanal.filter(t.es);
      reconcile(t.lista, suyos2, { key: (c) => c.id, create: fila, update: ponerFila });
      t.seccion.toggleAttribute('data-vacio', !suyos2.length);
      t.seccion.inert = !suyos2.length;
      const abiertoSub = Boolean(busqueda) || datos.grupoAbierto(`canal-${t.id}`);
      t.cabeza.setAttribute('aria-expanded', String(abiertoSub));
      t.caja.toggleAttribute('data-abierto', abiertoSub);
      t.caja.inert = !abiertoSub;
    }
    canales.toggleAttribute('data-vacio', !deCanal.length);
    canales.inert = !deCanal.length;
    const abierto = Boolean(busqueda) || datos.canalesAbiertos();
    canalesCabeza.setAttribute('aria-expanded', String(abierto));
    canalesCaja.toggleAttribute('data-abierto', abierto);
    canalesCaja.inert = !abierto;
    ponerSeleccion();
  };

  // ---------- La selección ----------
  /** Los chats que se pueden marcar: los del agente que se ven con la búsqueda, menos los de canal. */
  const marcables = () => datos.chatsDe(datos.agenteActual().id).filter((c) => !datos.deCanal(c) && coincide(c));
  const marcados = () => marcables().filter((c) => elegidos.has(c.id));
  function ponerSeleccion() {
    lado.toggleAttribute('data-seleccion', seleccionando);
    botonSeleccionar.setAttribute('aria-pressed', String(seleccionando));
    nuevo.inert = seleccionando;
    barraSel.inert = !seleccionando;
    // (lo que se borró, o ya no es de este agente, sale de la selección)
    const vivos = new Set(datos.chatsDe(datos.agenteActual().id).map((c) => c.id));
    for (const id of elegidos) if (!vivos.has(id)) elegidos.delete(id);
    const total = marcables().length;
    const n = marcados().length;
    todos.checked = total > 0 && n === total;
    todos.disabled = total === 0;
    swapText(cuentaSel, n ? `${n} selected` : '');
    borrarSel.disabled = n === 0;
    botonSeleccionar.disabled = !seleccionando && !datos.chatsDe(datos.agenteActual().id).some((c) => !datos.deCanal(c));
  }
  const repintarFilas = () => {
    for (const nodo of lista.querySelectorAll('.dm-fila')) {
      const c = datos.chat(nodo.dataset.radKey);
      if (c) ponerFila(nodo, c);
    }
    ponerSeleccion();
  };
  function alternar(id) {
    if (elegidos.has(id)) elegidos.delete(id);
    else elegidos.add(id);
    repintarFilas();
  }
  function entrarASeleccionar() {
    if (seleccionando) return;
    elegidos.clear();
    seleccionando = true;
    repintarFilas();
  }
  function salirDeSeleccionar() {
    if (!seleccionando) return;
    seleccionando = false;
    elegidos.clear();
    repintarFilas();
  }
  botonSeleccionar.addEventListener('click', () => (seleccionando ? salirDeSeleccionar() : entrarASeleccionar()));
  salirSel.addEventListener('click', salirDeSeleccionar);
  // «Select all» marca los que se ven (con la búsqueda puesta, solo los que coinciden); otra vez, ninguno.
  todos.addEventListener('change', () => {
    const lista2 = marcables();
    const todosYa = lista2.length > 0 && lista2.every((c) => elegidos.has(c.id));
    for (const c of lista2) { if (todosYa) elegidos.delete(c.id); else elegidos.add(c.id); }
    repintarFilas();
  });
  borrarSel.addEventListener('click', async () => {
    const a = datos.agenteActual();
    const ids = marcados().map((c) => c.id);
    if (!ids.length) return;
    const sonTodos = !busqueda && ids.length === datos.chatsDe(a.id).filter((c) => !datos.deCanal(c)).length;
    const si = await confirm({
      title: ids.length === 1 ? 'Delete 1 chat?' : `Delete ${ids.length} chats?`,
      text: sonTodos
        ? `All of ${a.nombre}’s chats and their messages will be deleted. Channel chats stay. This can’t be undone.`
        : `${ids.length === 1 ? 'It and all its' : 'They and all their'} messages will be deleted. This can’t be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!si) return;
    salirDeSeleccionar();
    for (const id of ids) await datos.borrarChat(id);
  });

  // ---------- La búsqueda ----------
  const buscarYa = () => {
    busqueda = sinTildes(campoBuscar.value.trim());
    cajaBuscar.toggleAttribute('data-con-texto', campoBuscar.value.length > 0);
    dibujarLista();
  };
  campoBuscar.addEventListener('input', buscarYa);
  limpiarBuscar.addEventListener('click', () => { campoBuscar.value = ''; buscarYa(); campoBuscar.focus(); });
  // Esc: primero borra lo buscado; con el campo vacío (o fuera de él), sale de la selección.
  lado.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (e.target === campoBuscar && campoBuscar.value) { e.preventDefault(); campoBuscar.value = ''; buscarYa(); return; }
    if (seleccionando) { e.preventDefault(); salirDeSeleccionar(); }
  });
  // cambiar de agente cierra la selección (los marcados eran del otro)
  let agenteDeLaLista = datos.agenteActual()?.id;
  datos.on('seleccion', () => {
    const ahora = datos.agenteActual()?.id;
    if (ahora !== agenteDeLaLista) { agenteDeLaLista = ahora; salirDeSeleccionar(); }
  });
  canalesCabeza.addEventListener('click', () => datos.ponerCanalesAbiertos(!datos.canalesAbiertos()));
  // El tacho del grupo borra todos los chats de canal de este agente (pregunta antes).
  canalesBorrar.addEventListener('click', async () => {
    const a = datos.agenteActual();
    const suyos = datos.chatsDe(a.id).filter((c) => datos.deCanal(c));
    if (!suyos.length) return;
    const si = await confirm({
      title: suyos.length === 1 ? 'Delete the channel chat?' : `Delete the ${suyos.length} channel chats?`,
      text: `What you told ${a.nombre} by mic, on Telegram and on calls, its answers, and what it talked about with other agents. This can’t be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!si) return;
    for (const c of suyos) await datos.borrarChat(c.id);
  });
  contextMenu(lista, (e) => {
    const nodo = e.target.closest('.dm-fila');
    return nodo ? acciones(nodo.dataset.radKey) : null;
  });

  // ---------- Los mensajes ----------
  let hilo = null;   // { clave, chatId, doc, scroller, col, pegado }
  let turno = 0;

  const notaDe = (m, chatId) => {
    if (m.estado === 'escribiendo') return !m.texto || datos.pensando(chatId) ? 'Thinking' : 'Writing';
    if (m.estado === 'error') return m.nota || 'Something went wrong and there was no answer.';
    return NOTAS[m.estado] ?? '';
  };

  const mensaje = (m) => {
    if (m.rol === 'tool') return filaTool(m);
    if (m.id === VACIO) {
      const a = datos.agenteActual();
      return h('div', 'dm-vacio', {}, h('strong', '', {}, a.nombre), h('span', '', {}, 'Write something to get started.'));
    }
    const cuerpo = h('div', m.rol === 'user' ? 'dm-msg-cuerpo' : 'dm-msg-cuerpo dm-md');
    const nodo = h('article', 'dm-msg', { 'data-rol': m.rol }, cuerpo);
    // quién lo dijo, arriba (el CSS lo sube y solo lo muestra en el primero
    // de cada turno: ver marcarTurnos). Va al final para que el cuerpo siga
    // siendo el primer hijo.
    nodo.append(h('div', 'dm-msg-quien'));
    // lo que adjuntó: va arriba del texto (el orden lo pone el CSS)
    const suyos = m.rol === 'user' ? adjuntosDe(m) : null;
    if (suyos) nodo.append(suyos);
    // Debajo de la burbuja: la marca de que se dijo y no se tipeó (es lo que
    // Whisper entendió, y conviene verlo) y la hora en que se mandó.
    if (m.rol === 'user') {
      const meta = h('div', 'dm-msg-meta');
      if (m.voz) meta.append(h('span', 'dm-msg-voz', {}, icono('canal'), 'Said into the mic'));
      // (de Telegram: escrito, o un audio que pasó por Whisper)
      else if (m.canal === 'telegram') meta.append(h('span', 'dm-msg-voz', {}, icono('avion'), m.audio ? 'Voice message on Telegram' : 'Sent from Telegram'));
      // (de una llamada de voz: es lo que entendió ElevenLabs)
      else if (m.canal === 'telefono') meta.append(h('span', 'dm-msg-voz', {}, icono('llamada'), 'Said on a call'));
      // (lo escribió un agente, no el usuario: en la PC que recibe dice de dónde
      // vino; en el espejo, a quién se lo mandó)
      else if (m.canal === 'agentes') meta.append(h('span', 'dm-msg-voz', {}, icono('agentes'), m.equipo ? `Sent from ${m.equipo}` : `Sent to ${datos.chatActual()?.con ?? 'the other agent'}`));
      meta.append(h('span', 'dm-msg-hora'));
      nodo.append(meta);
    }
    if (m.rol === 'assistant') {
      nodo.append(h('div', 'dm-msg-pie', {}, h('div', 'dm-msg-pie-in', {},
        h('span', 'dm-pulso', { 'aria-hidden': 'true' }, h('i')), h('span', 'dm-msg-nota rad-swap'))));
      // Debajo de la respuesta, en un renglón: la hora en que terminó y el
      // contador de tools del turno (siempre que el turno las tuvo, también
      // cuando no corrió ninguna: es un dato, no una acusación). Cada uno se
      // despliega por su lado.
      nodo.append(h('div', 'dm-msg-abajo', {},
        h('div', 'dm-msg-cuando', {}, h('div', 'dm-msg-cuando-in', {}, h('span', 'dm-msg-hora'))),
        h('div', 'dm-msg-cuenta', {}, h('div', 'dm-msg-cuenta-in', {}, h('span', 'dm-msg-cuenta-texto rad-swap')))));
    }
    ponerMensaje(nodo, m);
    return nodo;
  };
  const ponerMensaje = (nodo, m) => {
    if (m.rol === 'tool') { ponerTool(nodo, m); return; }
    if (m.id === VACIO) return;
    const cuerpo = nodo.firstElementChild;
    if (m.rol === 'user') {
      if (cuerpo.textContent !== m.texto) cuerpo.textContent = m.texto;
      // (un mensaje de antes de que se guardara la hora, y que tampoco se dijo: sin renglón)
      const hay = ponerHora(nodo.querySelector('.dm-msg-hora'), m.t);
      nodo.querySelector('.dm-msg-meta').toggleAttribute('data-vacia', !hay && !m.voz && m.canal !== 'telegram' && m.canal !== 'telefono' && m.canal !== 'agentes');
      return;
    }
    pintar(cuerpo, m.texto);
    const estado = m.estado ?? 'ok';
    nodo.dataset.estado = estado;
    const nota = notaDe(m, hilo?.chatId);
    nodo.querySelector('.dm-msg-pie').toggleAttribute('data-abierto', estado !== 'ok');
    if (nota) swapText(nodo.querySelector('.dm-msg-nota'), nota);
    const cuenta = cuentaTools(m);
    if (cuenta) swapText(nodo.querySelector('.dm-msg-cuenta-texto'), cuenta);
    nodo.querySelector('.dm-msg-cuenta').toggleAttribute('data-abierto', Boolean(cuenta) && estado !== 'escribiendo');
    // la hora, cuando la respuesta terminó (mientras llega no hay ninguna que decir)
    const hayHora = ponerHora(nodo.querySelector('.dm-msg-hora'), estado === 'escribiendo' ? 0 : m.t);
    nodo.querySelector('.dm-msg-cuando').toggleAttribute('data-abierto', hayHora);
    // un tramo de texto que quedó vacío (el agente llamó tools sin escribir
    // nada antes) no ocupa lugar
    nodo.toggleAttribute('data-vacio', !m.texto && estado !== 'escribiendo' && estado !== 'error');
  };

  // Lleva una conversación al final y anota cómo quedó: con eso se distingue
  // al usuario que sube a leer de un chat que cambió de medida solo.
  const medir = (s) => `${s.scrollHeight}/${s.clientHeight}`;
  const seguir = (este) => { este.scroller.scrollTop = este.scroller.scrollHeight; este.medida = medir(este.scroller); };
  const alFondo = () => { if (hilo) seguir(hilo); };
  // El botón de ir al final se muestra cuando abajo quedó bastante sin ver.
  // El umbral es más ancho que el de «pegado»: no titila por unos píxeles.
  const lejosDelFinal = (s) => s.scrollHeight - s.clientHeight - s.scrollTop;
  const ponerAlFinal = () => {
    const ver = Boolean(hilo) && lejosDelFinal(hilo.scroller) > LEJOS_PX;
    if (ver === bFinal.hasAttribute('data-visible')) return;
    bFinal.toggleAttribute('data-visible', ver);
    // escondido no se toca ni se enfoca
    if (ver) { bFinal.removeAttribute('aria-hidden'); bFinal.removeAttribute('tabindex'); } else { bFinal.setAttribute('aria-hidden', 'true'); bFinal.setAttribute('tabindex', '-1'); if (document.activeElement === bFinal) area.focus(); }
  };
  bFinal.addEventListener('click', () => {
    if (!hilo) return;
    const este = hilo;
    const s = este.scroller;
    // Vuelve a quedar pegado desde YA: lo que llegue mientras baja lo sigue.
    este.pegado = true;
    este.bajando = performance.now();
    s.scrollTo({ top: s.scrollHeight, behavior: 'smooth' });
    // Con la ventana tapada no hay cuadros y el scroll suave no avanza: pasado
    // el plazo, llega igual.
    setTimeout(() => {
      if (este.bajando) { este.bajando = 0; if (este.pegado) seguir(este); }
      ponerAlFinal();
    }, BAJADA_MS);
  });
  // El nombre arriba de cada turno (1.9.0, Fran: le sirve al seleccionar y
  // copiar el chat). Un turno empieza en cada mensaje del usuario y en el
  // primer tramo de la respuesta del agente; los tramos que siguen y las filas
  // de las tools son del mismo turno y no lo repiten. El del agente es su
  // nombre de ahora (renombrarlo cambia sus chats); el del usuario, el de
  // Settings, o «You».
  // Un tramo vacío del agente (ver ponerMensaje) abre el turno solo si debajo
  // vienen sus tools: ahí queda su nombre, arriba de las filas. Sin tools
  // debajo (una respuesta frenada antes de escribir nada) no queda nada que
  // nombrar, y el nombre colgaba solo (Fran, 27/11/2026): el turno lo abre el
  // tramo siguiente, si lo hay.
  const tramoVacio = (m) => m.rol === 'assistant' && !m.texto && m.estado !== 'escribiendo' && m.estado !== 'error';
  const marcarTurnos = (mensajes) => {
    const abre = new Set();
    let falta = true; // el turno todavía no tiene quién lleve el nombre
    mensajes.forEach((m, i) => {
      if (m.rol === 'user') { abre.add(m.id); falta = true; return; }
      if (!falta) return;
      if (m.rol === 'assistant' && tramoVacio(m) && mensajes[i + 1]?.rol !== 'tool') return;
      if (m.rol === 'assistant') abre.add(m.id);
      falta = false;
    });
    const agente = datos.agenteActual()?.nombre || 'Agent';
    const yo = datos.nombreUsuario();
    // (en una charla entre agentes, el mensaje dice quién lo escribió)
    const firmas = new Map(mensajes.filter((m) => m.de).map((m) => [m.id, m.de]));
    for (const nodo of hilo.col.children) {
      const q = nodo.querySelector(':scope > .dm-msg-quien');
      if (!q) continue;
      nodo.toggleAttribute('data-turno', abre.has(nodo.dataset.radKey));
      const nombre = firmas.get(nodo.dataset.radKey) ?? (nodo.dataset.rol === 'user' ? yo : agente);
      if (q.textContent !== nombre) q.textContent = nombre;
      // un tramo que se veía y quedó vacío sin abrir el turno se va del flujo:
      // que no sea de golpe (el que ya llega vacío, al abrir el chat, no anda)
      const oculto = nodo.hasAttribute('data-vacio') && !nodo.hasAttribute('data-turno');
      if (oculto && nodo._visible) plegar(nodo, hilo.col);
      nodo._visible = !oculto;
    }
  };
  // Esfuma y pliega un mensaje que sale del flujo (el CSS lo deja en
  // `display: none`): mientras dura, `data-plegando` lo sostiene. El margen
  // negativo se come el hueco de la columna, así al salir no salta nada.
  // Con medidas en píxeles: `interpolate-size` dejaba el alto en `auto`
  // hasta el final y saltaba (Chromium 152).
  function plegar(nodo, col) {
    if (nodo.hasAttribute('data-plegando')) return;
    const desde = opacityNow(nodo);
    nodo.setAttribute('data-plegando', '');
    const alto = nodo.getBoundingClientRect().height;
    const hueco = parseFloat(getComputedStyle(col).rowGap) || 0;
    const dura = ms('dur-base');
    const a = nodo.animate([
      { opacity: desde, height: `${alto}px`, marginTop: '0px' },
      { opacity: 0, offset: 0.45 },
      { opacity: 0, height: '0px', marginTop: `${-hueco}px` },
    ], { duration: dura, easing: token('ease-in-out') });
    whenDone(a, dura + SAFETY_MS, () => { a.cancel(); nodo.removeAttribute('data-plegando'); });
  }
  const dibujarMensajes = () => {
    if (!hilo) return;
    const lista2 = hilo.doc?.get().mensajes ?? [];
    reconcile(hilo.col, lista2.length ? lista2 : [{ id: VACIO }], { key: (m) => m.id, create: mensaje, update: ponerMensaje });
    marcarTurnos(lista2);
    if (hilo.pegado && !hilo.bajando) alFondo();
    ponerAlFinal();
  };

  // Abre la conversación del chat elegido. Si ya está abierta, la pone al día.
  async function mostrarHilo() {
    const a = datos.agenteActual();
    const c = datos.chatActual();
    const clave = `${a.id}:${c?.id ?? ''}`;
    if (hilo?.clave === clave) { dibujarMensajes(); return; }
    const mio = ++turno;
    const doc = c ? await datos.hilo(c.id) : null;
    if (mio !== turno) return; // mientras cargaba, se eligió otro
    const col = h('div', 'dm-col');
    const scroller = h('div', 'dm-hilo rad-scroll', {}, col);
    wireScroll(scroller);
    hilo = { clave, chatId: c?.id ?? null, doc, scroller, col, pegado: true, medida: '', gesto: -Infinity };
    const este = hilo;
    scroller.addEventListener('scroll', () => {
      const cerca = lejosDelFinal(scroller) <= PEGADO_PX;
      // Mientras baja por el botón sigue pegado aunque todavía esté lejos; al
      // llegar (o si el usuario sube con la rueda a mitad de camino) termina.
      if (este.bajando) { if (cerca) este.bajando = 0; } else if (cerca) este.pegado = true;
      // Lejos del final suelta solo si alguien scrolleó: hubo un gesto, o se
      // movió con todo midiendo lo mismo. Cuando un agente abre el navegador o
      // el canvas la conversación se angosta, y Chromium, al remaquetarla, a
      // veces deja el scroll en 0: el chat dejaba de seguir la respuesta.
      else if (este.medida === medir(scroller) || performance.now() - este.gesto < GESTO_MS) este.pegado = false;
      else if (este.pegado) seguir(este);
      este.medida = medir(scroller);
      if (este === hilo) ponerAlFinal();
    }, { passive: true });
    // (la rueda o una tecla a mitad de la bajada: manda el usuario)
    const soltar = () => { if (este.bajando) { este.bajando = 0; este.pegado = lejosDelFinal(scroller) <= PEGADO_PX; } };
    scroller.addEventListener('wheel', soltar, { passive: true });
    scroller.addEventListener('keydown', soltar);
    // Cuándo fue el último gesto del usuario sobre la conversación (con el
    // botón apretado, arrastrando la barra o seleccionando, es «ahora»).
    const gesto = (e) => { este.gesto = e.buttons ? Infinity : performance.now(); };
    for (const que of ['wheel', 'keydown', 'pointerdown', 'pointerup', 'touchmove']) scroller.addEventListener(que, gesto, { passive: true });
    // (al soltar la barra de scroll no llega un pointerup)
    scroller.addEventListener('pointermove', (e) => { if (este.gesto === Infinity && !e.buttons) gesto(e); }, { passive: true });
    // Pegado al final también cuando el contenido cambia de alto sin que nadie
    // scrollee. Los mensajes fuera de la vista tienen un alto estimado (no se
    // maquetan): al abrir un chat largo, «el final» se corre a medida que los
    // de abajo toman su alto de verdad, y sin esto quedaba parado más arriba.
    // Y cuando cambia el lugar que tiene: al salir de una charla entre agentes
    // vuelve el campo para escribir, y la conversación se acorta.
    const alto = new ResizeObserver(() => { if (este.pegado && !este.bajando) seguir(este); if (este === hilo) ponerAlFinal(); });
    alto.observe(col);
    alto.observe(scroller);
    dibujarMensajes();
    // (relevo en orden: la conversación vieja se va del todo y después entra
    // la nueva; el primer llenado aparece sin relevo)
    relay(celda, scroller, { alone: false });
    alFondo();
    ponerAlFinal();
  }

  // El texto que llega: un pintado por cuadro, por más pedazos que lleguen.
  let pendiente = null;
  const alTexto = ({ chat, mensaje: m }) => {
    if (!hilo || hilo.chatId !== chat) return;
    if (pendiente) { pendiente.m = m; return; }
    pendiente = { m };
    requestAnimationFrame(() => {
      const { m: ultimo } = pendiente;
      pendiente = null;
      const nodo = hilo?.col.querySelector(`[data-rad-key="${ultimo.id}"]`);
      if (!nodo) return;
      ponerMensaje(nodo, ultimo);
      if (hilo.pegado) alFondo();
    });
  };

  // ---------- El campo para escribir ----------
  const ALTO_MAX = 220;
  const ajustarAlto = () => {
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, ALTO_MAX)}px`;
  };
  const ponerRedactor = () => {
    const c = datos.chatActual();
    const ocupado = Boolean(c && datos.respondiendo(c.id));
    // (en una charla entre agentes el Stop va en su renglón: el campo no está)
    const trabaja = ocupado && mirando();
    if (trabaja) swapText(encargo.querySelector('.dm-aviso-texto'), `${datos.agenteActual().nombre} is working on what ${c.con} asked.`);
    encargo.toggleAttribute('data-abierto', trabaja);
    encargo.inert = !trabaja;
    boton.dataset.modo = ocupado ? 'frenar' : 'enviar';
    const rotulo = ocupado ? 'Stop' : 'Send';
    boton.setAttribute('aria-label', rotulo);
    boton.setAttribute('data-rad-tip', rotulo);
    boton.disabled = !ocupado && !area.value.trim() && !adjuntos.hay();
    setBusy(redactor, ocupado);
    // Con imágenes adjuntas y un modelo que no ve, se dice antes de mandar.
    const a = datos.agenteActual();
    const ciego = adjuntos.cuantas().imagenes > 0 && !datos.modeloVe(a.proveedor, a.modelo);
    // …y con un archivo que solo se abre por su ruta, si el agente no puede.
    const cerrado = adjuntos.sinAbrir() && !datos.leeArchivos(a);
    const nota = cerrado ? NOTA_CERRADO : NOTA_CIEGO;
    if ((ciego || cerrado) && redactor.dataset.nota !== nota) { redactor.dataset.nota = nota; swapText(sinOjos, nota); }
    redactor.toggleAttribute('data-con-nota', ciego || cerrado);
  };

  // ---------- Adjuntar ----------
  const sumar = async (archivos) => {
    if (mirando()) return;
    for (const f of archivos) {
      try { await adjuntos.agregar(f); } catch (err) { toast({ text: err.message, kind: 'danger' }); }
    }
    area.focus();
  };
  selectorArchivos.addEventListener('change', () => { const lista = [...selectorArchivos.files]; selectorArchivos.value = ''; sumar(lista); });
  // El +: abre el selector de archivos. Con el navegador abierto ofrece además
  // adjuntar una captura de la página que se está viendo.
  mas.addEventListener('click', () => {
    if (!nav.abierto()) { selectorArchivos.click(); return; }
    openMenu({
      anchor: mas,
      side: 'top',
      items: [
        { id: 'archivos', label: 'Add files or photos', icon: icono('mas').innerHTML, onSelect: () => selectorArchivos.click() },
        { id: 'pagina', label: 'Capture the browser page', icon: icono('globo').innerHTML, onSelect: async () => {
          const png = await window.rad.invoke('browser:capture').catch(() => null);
          if (!png) { toast({ text: 'There is no page to capture.', kind: 'danger' }); return; }
          try { adjuntos.agregarImagen(png, 'page.png'); } catch (err) { toast({ text: err.message, kind: 'danger' }); }
        } },
      ],
    });
  });
  // Pegar: una imagen del portapapeles (una captura) o archivos copiados.
  area.addEventListener('paste', (e) => {
    const lista = [...(e.clipboardData?.files ?? [])];
    if (!lista.length) return; // texto: el pegado de siempre
    e.preventDefault();
    sumar(lista);
  });
  // Soltar archivos sobre la conversación. El resaltado va en el redactor.
  const traeArchivos = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  conv.addEventListener('dragover', (e) => { if (!traeArchivos(e) || enInicio() || mirando()) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; redactor.setAttribute('data-soltar', ''); });
  conv.addEventListener('dragleave', (e) => { if (!conv.contains(e.relatedTarget)) redactor.removeAttribute('data-soltar'); });
  conv.addEventListener('drop', (e) => {
    // (en la pantalla de inicio no hay campo donde dejar un archivo)
    if (enInicio()) return;
    if (!traeArchivos(e)) return;
    e.preventDefault();
    redactor.removeAttribute('data-soltar');
    sumar([...e.dataTransfer.files]);
  });
  // Un archivo soltado fuera de la conversación no hace nada (sin esto, el
  // navegador de adentro intentaría abrirlo).
  for (const ev of ['dragover', 'drop']) document.addEventListener(ev, (e) => { if (traeArchivos(e)) e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'u' && router.current === 'chat') { e.preventDefault(); if (!mirando()) selectorArchivos.click(); }
  });

  // ---------- El borrador de cada chat ----------
  // Lo escrito y lo adjuntado sin mandar es de SU chat: hasta la 1.61.1 el
  // campo era uno solo, y al cambiar de chat el mensaje para un agente quedaba
  // listo para salirle a otro (auditoría del 22/12/2026). El de un chat nuevo
  // se guarda por agente: ese chat se descarta al salir sin mandar nada.
  const borradores = new Map(); // clave -> { texto, adjuntos }
  const claveBorrador = (c, agenteId) => (!c || datos.esBorrador(c) ? `nuevo:${agenteId}` : c.id);
  let enRedactor = { chat: datos.chatActual()?.id ?? null, agente: datos.agenteActual()?.id ?? '' };
  function turnarBorrador() {
    const c = datos.chatActual();
    const ahora = { chat: c?.id ?? null, agente: datos.agenteActual()?.id ?? '' };
    if (ahora.chat === enRedactor.chat && ahora.agente === enRedactor.agente) return;
    const antes = enRedactor.chat ? datos.chat(enRedactor.chat) : null;
    // (si el de antes se borró, lo suyo se va con él)
    if (antes || !enRedactor.chat) {
      const clave = claveBorrador(antes, enRedactor.agente);
      if (area.value.trim() || adjuntos.hay()) borradores.set(clave, { texto: area.value, adjuntos: adjuntos.guardar() });
      else borradores.delete(clave);
    }
    enRedactor = ahora;
    const clave = claveBorrador(c, ahora.agente);
    const suyo = borradores.get(clave);
    borradores.delete(clave);
    area.value = suyo?.texto ?? '';
    if (suyo?.adjuntos.length || adjuntos.hay()) adjuntos.restaurar(suyo?.adjuntos ?? []);
    ajustarAlto();
  }

  async function mandar() {
    const texto = area.value;
    if (mirando()) return;
    if (!texto.trim() && !adjuntos.hay()) return;
    let c = datos.chatActual();
    // mientras contesta no se manda: lo adjuntado queda en el redactor
    if (c && datos.respondiendo(c.id)) return;
    if (!c) c = datos.crearChat(datos.agenteActual().id);
    // (lo adjuntado, tal cual, por si el envío no sale)
    const guardados = adjuntos.guardar();
    area.value = '';
    ajustarAlto();
    if (hilo) hilo.pegado = true;
    const salio = await datos.enviar(c.id, texto, adjuntos.tomar({ lee: datos.leeArchivos(datos.agente(c.agente)) })).catch(() => false);
    // Si no salió, lo escrito y lo adjuntado vuelven al redactor: hasta la
    // 1.36.0 el campo se vaciaba antes y se perdía (auditoría, 02/12/2026).
    // Solo si el usuario sigue en ese chat y no empezó otra cosa.
    if (!salio && datos.chatActual()?.id === c.id) {
      if (!area.value.trim()) { area.value = texto; ajustarAlto(); }
      if (!adjuntos.hay()) adjuntos.restaurar(guardados);
      ponerRedactor();
    } else if (!salio && datos.chat(c.id)) {
      // (ya se pasó a otro chat: lo espera en el suyo)
      const clave = claveBorrador(datos.chat(c.id), c.agente);
      if (!borradores.has(clave)) borradores.set(clave, { texto, adjuntos: guardados });
    }
  }

  redactor.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = datos.chatActual();
    if (c && datos.respondiendo(c.id)) datos.frenar(c.id);
    else mandar();
  });
  area.addEventListener('keydown', (e) => {
    // Enter manda; con Shift baja de renglón.
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    mandar();
  });
  area.addEventListener('input', () => { ajustarAlto(); ponerRedactor(); });

  nuevo.addEventListener('click', () => {
    // Abre un borrador: no entra a la lista hasta que se manda el primer
    // mensaje, y si se sale sin mandar nada se descarta (datos.js). Si lo
    // abierto ya es un borrador, ese ya es el chat nuevo.
    const c = datos.chatActual();
    if (!datos.esBorrador(c)) datos.crearChat(datos.agenteActual().id);
    consola.cerrar(); // (lo tapa; va antes del foco: tapado no lo toma)
    // (el navegador saca su foto antes de irse: lleno, recién ahí destapa el campo)
    if (nav.abierto()) nav.cerrar().then(() => area.focus());
    area.focus();
  });

  // ---------- Poner todo al día ----------
  const ponerCabeza = () => {
    const a = datos.agenteActual();
    const c = datos.chatActual();
    swapText(agNombre, a.nombre);
    selector.setAttribute('aria-label', `Agent: ${a.nombre}`);
    // (en la pantalla de inicio no hay chat que nombrar)
    swapText(titulo, c?.titulo ?? '');
    // (sin nombre que mostrar, tampoco ocupa su lugar: lo que sigue queda contra el margen)
    // La celda deja de ocupar lugar recién cuando la frase terminó de irse:
    // antes se escondía en el mismo cuadro y el título desaparecía de golpe.
    clearTimeout(ponerCabeza.vaciar);
    if (c) titulo.removeAttribute('data-vacio');
    else ponerCabeza.vaciar = setTimeout(() => { if (!datos.chatActual()) titulo.setAttribute('data-vacio', ''); }, ms('dur-fast') + 40);
    const n = datos.toolsQueViajan(a);
    swapText(toolsTexto, n ? `${n} tool${n === 1 ? '' : 's'}` : datos.modeloConTools(a.proveedor, a.modelo) ? 'Tools: off' : 'Tools: not supported');
    botonTools.toggleAttribute('data-prendidas', n > 0);
  };
  // El aviso es por el agente que está abierto: le falta la llave de SU proveedor.
  const ponerAviso = () => {
    const a = datos.agenteActual();
    const falta = llave.falta(a.proveedor);
    if (falta) swapText(aviso.querySelector('.dm-aviso-texto'), `The ${datos.nombreProveedor(a.proveedor)} key is missing: this agent can’t answer without it.`);
    // (en la pantalla de inicio no va: es de la conversación)
    aviso.toggleAttribute('data-abierto', falta && !enInicio());
  };

  datos.on('agentes', () => { ponerCabeza(); ponerAviso(); dibujarMensajes(); });
  // (el nombre del usuario cambió en Settings: los turnos lo repiten)
  datos.on('perfil', () => dibujarMensajes());
  datos.on('modelos', ponerCabeza);
  datos.on('tools', ponerCabeza);
  datos.on('seleccion', () => lienzo.alCambiarDeChat());
  // (la terminal ocupa la hoja entera: sin esto, tocar un chat no hacía nada a
  // la vista. El navegador también puede, y se cierra en cualquier ancho; la
  // página sigue cargada)
  datos.on('ver-chat', () => { consola.cerrar(); nav.cerrar(); });
  datos.on('chats', () => lienzo.alCambiarDeChat());
  lienzo.alCambiarDeChat();
  datos.on('chats', () => { ponerCabeza(); dibujarLista(); ponerInicio(); ponerAviso(); });
  datos.on('seleccion', () => { turnarBorrador(); ponerInicio(); ponerCabeza(); ponerAviso(); dibujarLista(); mostrarHilo(); ponerRedactor(); });
  ponerInicio();
  datos.on('mensajes', ({ chat }) => { if (hilo?.chatId === chat) dibujarMensajes(); });
  datos.on('texto', alTexto);
  datos.on('respuesta', ({ chat }) => {
    dibujarLista();
    ponerRedactor();
    if (hilo?.chatId === chat) dibujarMensajes();
  });
  llave.on(ponerAviso);

  // La tarjeta de permiso: una tool del chat que se está viendo pide correr.
  // La de un turno de llamada no es de acá: la abre telefono.js encima de
  // cualquier vista, aunque ese chat no se esté viendo, y la cierra cuando se
  // resuelve. Si esta vista también la abriera, habría dos tarjetas para el
  // mismo callId, y cambiar de chat cerraría la que la llamada está esperando.
  let tarjeta = null;
  const ponerTarjeta = () => {
    const c = datos.chatActual();
    const pide = c && !datos.turnoDeLlamada(c.id) ? datos.confirmacion(c.id) : null;
    if (tarjeta && tarjeta.callId !== pide?.callId) { tarjeta.cerrar(); tarjeta = null; }
    if (pide && !tarjeta) tarjeta = abrirPermiso(c.id, pide);
  };
  datos.on('confirmar', ponerTarjeta);
  datos.on('seleccion', ponerTarjeta);

  ponerCabeza();
  dibujarLista();
  mostrarHilo();
  ponerRedactor();
  ponerAviso();
}
