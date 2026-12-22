// Los ajustes: un modal flotante con pestañas (las llaves, las tools, las
// imágenes, los servidores MCP, la voz, y de qué está hecha la app).

import { openModal, confirm } from '/@core/modal.js';
import { reconcile } from '/@core/list.js';
import { createSelect, setFieldError, wireControls } from '/@core/controls.js';
import { wireScroll } from '/@core/scroll.js';
import { swapText, ms, token, cancelAll, opacityNow, SAFETY_MS } from '/@core/motion.js';
import { toast } from '/@core/toast.js';
import { onFlush } from '/@core/store.js';
import { setBusy } from '/@core/busy.js';
import { appearancePanel } from '/@core/appearance.js';
import * as llave from './llave.js';
import * as actualizacion from './actualizacion.js';
import * as datosApp from './datos.js';
import { h, icono } from './piezas.js';
import * as parlante from './habla.js';
import { listarMicros, estadoMicro, alCambiarMicro } from './micro.js';
import { selectDeModelos } from './selector-modelos.js';

const PROVEEDORES = [
  {
    id: 'anthropic',
    nombre: 'Anthropic',
    texto: 'For agents that use Anthropic models. Create the key in the Console, under API keys, and pick the workspace it will work in.',
    ejemplo: 'sk-ant-…',
    sitio: 'https://console.anthropic.com/settings/keys',
    rotulo: 'Open the Anthropic Console',
  },
  {
    id: 'venice',
    nombre: 'Venice',
    texto: 'For agents that use Venice models. When you save the key, BlackCode loads the current list of models.',
    ejemplo: 'Your Venice API key',
    sitio: 'https://venice.ai/settings/api',
    rotulo: 'Open the Venice API settings',
  },
  // Una llave para cientos de modelos de otros fabricantes (3/12/2026). Su
  // tarjeta dice además el saldo, cuántos modelos hay y cuáles están fijados.
  {
    id: 'openrouter',
    nombre: 'OpenRouter',
    texto: 'For agents that use OpenRouter: one key for hundreds of models from other makers (Z.ai, DeepSeek, Qwen, Google, OpenAI…). For Claude, the Anthropic key is still the better road: it keeps the cache and the thinking.',
    ejemplo: 'sk-or-v1-…',
    sitio: 'https://openrouter.ai/settings/keys',
    rotulo: 'Open the OpenRouter keys',
    extra: () => datosOpenRouter(),
  },
  // Los modelos abiertos grandes en los servidores de Ollama (5/12/2026). No es
  // el Ollama local: nada corre en la PC.
  {
    id: 'ollama',
    nombre: 'Ollama Cloud',
    texto: 'For agents that use Ollama Cloud: big open models (GLM, Kimi, DeepSeek, MiniMax, gpt-oss…) running on Ollama’s servers, within the usage limits of your Ollama plan. Nothing runs on this PC.',
    ejemplo: 'Your Ollama API key',
    sitio: 'https://ollama.com/settings/keys',
    rotulo: 'Open the Ollama keys',
  },
  // No es para agentes: es la voz de las respuestas habladas (Settings › Voice).
  {
    id: 'elevenlabs',
    nombre: 'ElevenLabs',
    texto: 'For the Voice tab: the agent can speak with a voice from your ElevenLabs account instead of Qwen3-TTS, and what you say can be transcribed with Scribe instead of Whisper. Each one spends credits from that account.',
    ejemplo: 'Your ElevenLabs API key',
    sitio: 'https://elevenlabs.io/app/settings/api-keys',
    rotulo: 'Open the ElevenLabs API keys',
    alQuitar: 'Spoken answers and transcription with ElevenLabs won’t work until you paste another one.',
    rechazos: { 'sin-voces': 'it cannot read the voices of your account. Give it the Voices permission (read), or create one without restrictions.' },
  },
  // Tampoco es para agentes: la otra voz de la nube (Settings › Voice).
  {
    id: 'fishaudio',
    nombre: 'Fish Audio',
    texto: 'For the Voice tab: the agent can speak with a voice you cloned in your Fish Audio account. The API bills apart from the credits of their website; S2.1 Pro Free costs nothing, the other models spend your API balance.',
    ejemplo: 'Your Fish Audio API key',
    sitio: 'https://fish.audio/app/api-keys',
    rotulo: 'Open the Fish Audio API keys',
    alQuitar: 'Spoken answers with Fish Audio won’t work until you paste another one.',
  },
];

// Con qué busca web_search. DuckDuckGo no pide llave; los otros dos son APIs
// de búsqueda y la suya se guarda acá, cifrada como las de los modelos.
const BUSCADORES = [
  { id: 'duckduckgo', nombre: 'DuckDuckGo' },
  {
    id: 'tavily',
    nombre: 'Tavily',
    conLlave: true,
    texto: 'A search API made for AI agents: it returns the relevant text of each page, not just a title and a summary.',
    ejemplo: 'tvly-…',
    sitio: 'https://tavily.com',
    rotulo: 'Get a Tavily key',
    alQuitar: 'Web searches will fail while Tavily is selected, until you paste another one.',
  },
  {
    id: 'brave',
    nombre: 'Brave',
    conLlave: true,
    texto: 'Brave’s search API, with its own index: titles, summaries and links.',
    ejemplo: 'Your Brave Search API key',
    sitio: 'https://brave.com/search/api/',
    rotulo: 'Get a Brave Search API key',
    alQuitar: 'Web searches will fail while Brave is selected, until you paste another one.',
  },
];

// Por qué la API rechazó una llave, en una frase.
const RECHAZOS = {
  invalida: 'it is invalid, disabled or expired. Create a new one and paste it.',
  'sin-workspace': 'it is not scoped to a workspace. Create a new one and pick the workspace it will work in.',
  'sin-permiso': 'it does not have permission to use the API.',
};

// Qué decir de una llave, y de qué color va el punto. `e` es lo guardado y
// `c` lo que contestó la API cuando se le preguntó por ella. Que esté
// guardada no dice que sirva: el verde es solo para la que la API aceptó
// (o para la de un proveedor que no tiene cómo comprobarse).
function describir(p, e, c) {
  if (e.estado === 'ilegible') return { tono: 'danger', texto: 'A key is saved but it can no longer be read. Paste it again.' };
  if (e.estado !== 'lista') return { tono: 'idle', texto: 'No key saved.' };
  if (!e.seComprueba) return { tono: 'success', texto: `Saved and encrypted on this PC: ${e.pista}` };
  if (c.fase === 'comprobando') return { tono: 'idle', texto: `Saved (${e.pista}). Asking ${p.nombre} whether it accepts it…` };
  if (c.fase === 'aceptada') return { tono: 'success', texto: `${p.nombre} accepts it. Saved and encrypted on this PC: ${e.pista}` };
  if (c.fase === 'rechazada') {
    return { tono: 'danger', texto: `${p.nombre} rejects it (${e.pista}): ${p.rechazos?.[c.motivo] ?? RECHAZOS[c.motivo] ?? 'it did not say why.'}`, detalle: c.detalle };
  }
  if (c.fase === 'sin-comprobar') {
    const porque = c.motivo === 'conexion' ? `there is no connection to ${p.nombre}` : `${p.nombre} did not answer properly`;
    return { tono: 'warning', texto: `Saved (${e.pista}), but it could not be checked: ${porque}. That does not mean it is wrong.`, detalle: c.detalle };
  }
  return { tono: 'idle', texto: `Saved and encrypted on this PC: ${e.pista}` };
}

// Los ojitos de las tarjetas de llaves (las de Providers y las de los
// buscadores, en Tools): al cambiar de pestaña o cerrar Settings, cada uno
// vuelve a tapar lo que mostraba. Con `salvoLaQueSeVe`, no los de la pestaña
// que está a la vista.
const tapadores = new Set();
const taparLlaves = ({ salvoLaQueSeVe = false } = {}) => { for (const tapar of tapadores) tapar(salvoLaQueSeVe); };

// Lo que la tarjeta de OpenRouter dice además de la llave: el saldo de la
// cuenta (se pide al main cada vez que la llave queda aceptada o se abre
// Settings; no se guarda), cuántos modelos hay y de cuántos fabricantes, y
// cuáles están fijados con la estrella del selector.
function datosOpenRouter() {
  const fila = (rotulo, dato) => [h('dt', 'dm-or-rotulo', {}, rotulo), h('dd', 'dm-or-dato', {}, dato)];
  const saldo = h('span', 'rad-swap');
  const cuantosM = h('span', 'rad-swap');
  const fijos = h('span', 'rad-swap');
  const caja = h('dl', 'dm-or-datos', { 'data-datos': 'openrouter' }, ...fila('Credit left', saldo), ...fila('Models', cuantosM), ...fila('Pinned', fijos));
  // (abierta y cerrada con la misma grilla 0fr → 1fr que el detalle del estado)
  const envoltura = h('div', 'dm-estado-detalle dm-or', {}, h('div', 'dm-estado-detalle-in', {}, caja));
  let turno = 0;
  const pedirSaldo = async () => {
    const t = ++turno;
    swapText(saldo, '…');
    let r = null;
    try { r = await window.rad.invoke('openrouter:saldo'); } catch { r = null; }
    if (t !== turno) return;
    swapText(saldo, typeof r?.saldo === 'number' ? `$${r.saldo.toFixed(2)}` : 'Could not read it');
  };
  const ponerModelos = () => {
    const lista = datosApp.modelosDe('openrouter');
    const fabs = new Set(lista.map((m) => m.fab).filter(Boolean)).size;
    swapText(cuantosM, lista.length ? `${lista.length}, from ${fabs} makers` : 'Loading the list…');
    const nombres = datosApp.fijados('openrouter').map((id) => lista.find((m) => m.id === id)?.nombre ?? id);
    swapText(fijos, nombres.length ? nombres.join(' · ') : 'None yet: pin models with the star in the model list');
  };
  let lista = false;
  const poner = () => {
    const ok = llave.de('openrouter').estado === 'lista' && llave.comprobacion('openrouter').fase !== 'rechazada';
    envoltura.toggleAttribute('data-abierto', ok);
    if (ok && !lista) pedirSaldo();
    lista = ok;
    ponerModelos();
  };
  llave.on(poner);
  datosApp.on('modelos', ponerModelos);
  datosApp.on('fijados', ponerModelos);
  // (al volver a Settings, el saldo puede haber cambiado: un turno gasta)
  envoltura.addEventListener('dm-ajustes-abiertos', () => { if (lista) pedirSaldo(); });
  poner();
  return envoltura;
}

// Con `sub`, en vez de una tarjeta entera es un bloque para ir adentro de
// otra (las llaves de los buscadores, en la tarjeta de la búsqueda).
function tarjetaLlave(p, { sub = false } = {}) {
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  // Lo que dijo la API, tal cual, debajo de la frase: se despliega si hay.
  const detalle = h('span', 'dm-estado-detalle-texto rad-swap');
  const cajaDetalle = h('div', 'dm-estado-detalle', {}, h('div', 'dm-estado-detalle-in', {}, detalle));

  const campo = h('input', 'rad-input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: p.ejemplo, 'data-campo': 'llave' });
  // El ojito, adentro del campo a la derecha (como el de NeonCode): muestra lo
  // que se está pegando o, con el campo vacío, la llave guardada (la trae el
  // proceso principal), para copiarla. Vuelve a taparse al cambiar de pestaña
  // o cerrar Settings.
  const ojo = h('button', 'rad-iconbutton dm-llave-ojo', { type: 'button', 'data-accion': 'ver-llave', 'aria-label': 'Show key', 'aria-pressed': 'false', 'data-rad-tip': 'Show' },
    icono('ojo', 'dm-ojo-ver'), icono('ojoTachado', 'dm-ojo-tapar'));
  const caja = h('label', 'rad-field', {},
    h('span', 'rad-field-label', {}, 'Paste a key'),
    h('span', 'dm-llave-campo', {}, campo, ojo),
    h('span', 'rad-field-hint', {}, 'It never leaves this PC and is stored encrypted with Windows protection. It only shows when you press the eye.'));
  const guardar = h('button', 'rad-button', { type: 'submit', 'data-variant': 'primary', 'data-accion': 'guardar-llave' }, 'Save');
  const quitar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'quitar-llave' }, 'Remove key');
  const probar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'comprobar-llave' }, 'Check again');
  const sitio = h('button', 'dm-link', { type: 'button' }, p.rotulo);
  sitio.addEventListener('click', () => window.rad.openExternal(p.sitio));
  const acciones = h('div', 'dm-llave-acciones', {}, quitar, guardar);
  const form = h('form', 'dm-llave', {}, caja, acciones);
  wireControls(form);
  const tarjeta = h(sub ? 'div' : 'section', sub ? 'dm-subtarjeta' : 'dm-tarjeta', { 'data-proveedor': p.id },
    h(sub ? 'h3' : 'h2', sub ? 'dm-subtarjeta-nombre' : 'dm-tarjeta-nombre', {}, `${p.nombre} key`),
    h('p', 'dm-tarjeta-instr', {}, p.texto),
    estado, cajaDetalle, p.extra?.() ?? null, form, sitio);

  const poner = () => {
    const e = llave.de(p.id);
    const c = llave.comprobacion(p.id);
    const d = describir(p, e, c);
    estado.dataset.tono = d.tono;
    estado.dataset.llave = e.estado;
    estado.dataset.comprobacion = c.fase;
    estado.dataset.motivo = c.motivo ?? '';
    swapText(texto, d.texto);
    if (d.detalle) swapText(detalle, `${p.nombre} said: “${d.detalle}”`);
    cajaDetalle.toggleAttribute('data-abierto', Boolean(d.detalle));
    quitar.disabled = e.estado === 'falta';
    // Comprobar de nuevo: solo donde hay con qué, y mientras no esté en eso.
    if (e.seComprueba && !probar.isConnected) acciones.prepend(probar);
    probar.disabled = e.estado !== 'lista' || c.fase === 'comprobando';
    // La tarjeta trabaja mientras le pregunta a la API.
    setBusy(tarjeta, c.fase === 'comprobando');
    // Si se mostraba la llave guardada y esa ya no es la guardada (se quitó o
    // se pegó otra), se tapa.
    if (revelada !== null && (e.estado !== 'lista' || e.pista !== pistaRevelada)) tapar({ animar: false });
    ponerOjo();
  };

  // ---------- El ojito ----------
  let visible = false;
  let revelada = null; // la llave guardada, si es lo que se puso en el campo para verla
  let pistaRevelada = null;
  let turnoOjo = 0;
  function ponerOjo() {
    ojo.setAttribute('aria-pressed', String(visible));
    ojo.setAttribute('aria-label', visible ? 'Hide key' : 'Show key');
    ojo.dataset.radTip = visible ? 'Hide' : 'Show';
    ojo.disabled = !visible && !campo.value && llave.de(p.id).estado !== 'lista';
  }
  // Entre los puntitos y las letras, el texto se funde por color (no por
  // opacity, que pierde ClearType), cambia y vuelve: nunca de golpe.
  const relevo = (cambio) => new Promise((listo) => {
    campo.setAttribute('data-relevo', '');
    setTimeout(() => { cambio(); campo.removeAttribute('data-relevo'); listo(); }, ms('dur-base'));
  });
  async function ver() {
    const turno = ++turnoOjo;
    let guardada = null;
    if (!campo.value && llave.de(p.id).estado === 'lista') {
      guardada = await llave.ver(p.id);
      if (turno !== turnoOjo) return;
      if (!guardada) { toast({ text: `Could not read the ${p.nombre} key`, kind: 'danger' }); return; }
    }
    visible = true;
    ponerOjo();
    await relevo(() => {
      if (turno !== turnoOjo) return; // lo taparon mientras se fundía
      if (guardada !== null) { campo.value = guardada; revelada = guardada; pistaRevelada = llave.de(p.id).pista; }
      campo.type = 'text';
    });
  }
  async function tapar({ animar = true } = {}) {
    if (!visible && revelada === null) return;
    visible = false;
    turnoOjo++;
    const cambio = () => {
      campo.type = 'password';
      if (revelada !== null && campo.value === revelada) campo.value = '';
      revelada = null;
      pistaRevelada = null;
      ponerOjo();
    };
    if (animar) await relevo(cambio);
    else cambio();
  }
  ojo.addEventListener('click', () => (visible ? tapar() : ver()));
  tapadores.add((salvoLaQueSeVe) => {
    if (salvoLaQueSeVe && tarjeta.closest('.dm-ajustes-panel')?.hasAttribute('data-activa')) return;
    tapar({ animar: false });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // la llave guardada que se mostró, sin cambios: no hay nada que guardar
    if (revelada !== null && campo.value === revelada) { tapar(); return; }
    if (!campo.value.trim()) { setFieldError(caja, 'Paste the key here.'); campo.focus(); return; }
    const r = await llave.guardar(p.id, campo.value);
    if (!r.ok) { setFieldError(caja, r.error); campo.focus(); return; }
    setFieldError(caja, null);
    campo.value = '';
    tapar({ animar: false });
    toast({ text: `${p.nombre} key saved`, kind: 'success' });
  });
  campo.addEventListener('input', () => { if (caja.hasAttribute('data-invalid')) setFieldError(caja, null); ponerOjo(); });
  probar.addEventListener('click', () => llave.comprobar(p.id, { forzar: true }));
  quitar.addEventListener('click', async () => {
    const si = await confirm({
      title: `Remove the ${p.nombre} key?`,
      text: p.alQuitar ?? 'Agents that use it won’t be able to answer until you paste another one.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!si) return;
    await llave.borrar(p.id);
    toast({ text: `${p.nombre} key removed` });
  });

  poner();
  llave.on(poner);
  return tarjeta;
}

// Qué decir de las actualizaciones, y qué hace el botón en cada momento.
const SIN_SOPORTE = {
  dev: 'Updates only work in the installed app.',
  portable: 'The portable version can’t update itself.',
};
function describirActualizacion(e) {
  const buscar = 'Check for updates';
  if (e.fase === 'buscando') return { texto: 'Checking for updates…', boton: buscar };
  if (e.fase === 'al-dia') return { texto: `You’re on the latest version (${window.rad.app?.version ?? ''}).`, boton: buscar };
  if (e.fase === 'disponible') return { texto: `Version ${e.version} is available.`, boton: 'Download', primario: true };
  if (e.fase === 'bajando') return { texto: 'Downloading the update…', boton: 'Downloading…' };
  if (e.fase === 'lista') return { texto: `Version ${e.version} is ready to install.`, boton: 'Restart and install', primario: true };
  if (e.fase === 'error' && e.paso === 'firma') return { texto: `${e.mensaje}.`, boton: buscar };
  if (e.fase === 'error') {
    const que = e.paso === 'bajar' ? 'The download failed' : 'Could not check for updates';
    return { texto: e.mensaje ? `${que}: ${e.mensaje}` : `${que}.`, boton: buscar };
  }
  if (e.fase === 'sin-soporte') return { texto: SIN_SOPORTE[e.motivo] ?? 'Updates are turned off in this build.', boton: buscar };
  return { texto: 'Check whether a newer version is out.', boton: buscar };
}

// «About»: de qué está hecha la app, y el botón para buscar una versión
// nueva ahora (el núcleo ya busca solo; esto es para no esperarlo). Es un
// solo botón que va cambiando de oficio: buscar, bajar, reiniciar.
function tarjetaAcerca() {
  const datos = h('dl', 'dm-datos');
  const fila = (k, v) => datos.append(h('dt', '', {}, k), h('dd', 'rad-mono', {}, v));
  fila('BlackCode', window.rad.app?.version ?? '');
  // (quién la hizo, como firma Fran lo que publica; pedido suyo, 30/11/2026)
  fila('Author', 'Kidd Shady · Umbrovex Systems');
  fila('Rad core', window.rad.core?.version ?? '');
  fila('Skin', window.rad.skin?.name ?? '');
  // (una lista como se dice: «Anthropic, Venice, ElevenLabs and Fish Audio», no
  // «A and B and C and D», que era lo que salía al sumar proveedores; Fran, 30/11/2026.
  // en-GB: sin la coma antes del «and» que pone en-US)
  fila('Providers', llave.simulado() ? 'Simulated (uses no API)' : new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' }).format(PROVEEDORES.map((p) => p.nombre)));

  const rotulo = h('span', 'rad-swap');
  const boton = h('button', 'rad-button', { type: 'button', 'data-accion': 'actualizar' }, rotulo);
  const texto = h('span', 'dm-act-texto rad-swap');
  // El porcentaje cambia varias veces por segundo: se escribe en su lugar,
  // sin relevo (un relevo por cada número sería un parpadeo).
  const pct = h('span', 'dm-act-pct rad-mono', { 'aria-hidden': 'true' });
  const estado = h('p', 'dm-act-estado', { role: 'status' }, texto, pct);
  const act = h('div', 'dm-act', {}, boton, estado);
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'acerca' }, h('h2', 'dm-tarjeta-nombre', {}, 'About'), datos, act);

  const poner = () => {
    const e = actualizacion.actual();
    const d = describirActualizacion(e);
    act.dataset.fase = e.fase;
    swapText(texto, d.texto);
    swapText(rotulo, d.boton);
    if (e.fase === 'bajando') pct.textContent = `${e.porciento}%`;
    const ocupado = e.fase === 'buscando' || e.fase === 'bajando';
    boton.disabled = ocupado;
    if (d.primario) boton.setAttribute('data-variant', 'primary');
    else boton.removeAttribute('data-variant');
    // La tarjeta trabaja mientras busca o baja.
    setBusy(tarjeta, ocupado);
  };
  boton.addEventListener('click', () => {
    const { fase } = actualizacion.actual();
    if (fase === 'disponible') actualizacion.descargar();
    else if (fase === 'lista') actualizacion.instalar();
    else actualizacion.buscar();
  });
  poner();
  actualizacion.on(poner);
  return tarjeta;
}

// Las tools: si cada llamada pide permiso. Qué tools tiene cada agente se
// elige en el agente; acá va lo que vale para todos.
// La búsqueda en la web: con qué busca la tool web_search, y la llave de cada
// buscador que la pide. Se pueden cargar las dos y cambiar de uno a otro.
function tarjetaBusqueda() {
  const select = createSelect({
    options: BUSCADORES.map((b) => ({ value: b.id, label: b.conLlave ? b.nombre : `${b.nombre} (no key needed)` })),
    value: datosApp.buscador(),
    onChange: (v) => datosApp.ponerBuscador(v),
  });
  select.el.setAttribute('aria-labelledby', 'dm-buscador-rotulo');
  select.el.dataset.campo = 'buscador';
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'busqueda' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Web search'),
    h('p', 'dm-tarjeta-instr', {}, 'What agents search the web with (the web_search tool). DuckDuckGo needs no key. Tavily and Brave are search APIs: save a key for the ones you have and pick which one to use.'),
    h('div', 'rad-field dm-buscador', {}, h('span', 'rad-field-label', { id: 'dm-buscador-rotulo' }, 'Search with'), select.el),
    estado,
    ...BUSCADORES.filter((b) => b.conLlave).map((b) => tarjetaLlave(b, { sub: true })));
  wireControls(tarjeta);
  const poner = () => {
    const id = datosApp.buscador();
    if (select.value !== id) select.value = id;
    const b = BUSCADORES.find((x) => x.id === id);
    tarjeta.dataset.buscador = id;
    if (!b.conLlave) {
      estado.dataset.tono = 'success';
      swapText(texto, 'Agents search with DuckDuckGo. It reads its results page, so it may ask for a human check if they search a lot.');
    } else if (llave.de(id).estado === 'lista') {
      estado.dataset.tono = 'success';
      swapText(texto, `Agents search with ${b.nombre}.`);
    } else {
      estado.dataset.tono = 'warning';
      swapText(texto, `There is no ${b.nombre} key saved: web searches will fail until you add one below, or pick another.`);
    }
  };
  poner();
  datosApp.on('ajustes', poner);
  llave.on(poner);
  return tarjeta;
}

// Los subagentes: con qué modelo corre lo que un agente le pasa a la tool
// delegate. De fábrica, el mismo del agente; se puede elegir uno más barato o
// más rápido para todos. Cada proveedor tiene su select de modelos, los dos en
// la misma celda (como en el formulario de un agente), y «el mismo» tiene uno
// apagado que lo dice.
const MISMO = 'mismo';
function tarjetaSubagentes() {
  const celda = h('div', 'dm-modelos');
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const guardar = (proveedor) => {
    const s = selects.get(proveedor);
    datosApp.ponerSubagentes(proveedor === MISMO ? { proveedor: null, modelo: '' } : { proveedor, modelo: s?.select.value ?? '' });
  };
  const proveedor = createSelect({
    options: [{ value: MISMO, label: 'Same as the agent' }, ...datosApp.proveedores().map((p) => ({ value: p.id, label: p.nombre }))],
    value: datosApp.subagentes().proveedor ?? MISMO,
    onChange: (v) => guardar(v),
  });
  proveedor.el.setAttribute('aria-labelledby', 'dm-sub-proveedor');
  proveedor.el.dataset.campo = 'sub-proveedor';

  // Los selects de modelos se arman de nuevo cuando llega la lista de Venice.
  const selects = new Map();
  const armar = () => {
    for (const { select } of selects.values()) select.close();
    selects.clear();
    const mismo = createSelect({ options: [], placeholder: 'The agent’s own model' });
    mismo.el.disabled = true;
    mismo.el.dataset.proveedor = MISMO;
    selects.set(MISMO, { select: mismo, modelos: [] });
    const guardado = datosApp.subagentes();
    for (const p of datosApp.proveedores()) {
      const suyo = guardado.proveedor === p.id && guardado.modelo ? guardado.modelo : null;
      // un modelo que salió de la lista del proveedor se deja a la vista, con su id
      const modelos = suyo && !p.modelos.some((m) => m.id === suyo) ? [{ id: suyo, nombre: suyo }, ...p.modelos] : p.modelos;
      // (OpenRouter, con cientos, lleva el selector con buscador)
      const select = selectDeModelos(createSelect, {
        proveedor: p.id,
        modelos,
        value: suyo ?? p.inicial,
        placeholder: 'No models yet',
        onChange: () => guardar(p.id),
      });
      select.el.dataset.proveedor = p.id;
      select.el.disabled = !modelos.length;
      selects.set(p.id, { select, modelos });
    }
    for (const { select } of selects.values()) {
      select.el.setAttribute('aria-labelledby', 'dm-sub-modelo');
      select.el.dataset.campo = 'sub-modelo';
    }
    celda.replaceChildren(...[...selects.values()].map((s) => s.select.el));
  };

  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'subagentes' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Subagents'),
    h('p', 'dm-tarjeta-instr', {}, 'An agent with the delegate tool can hand part of its work to subagents: copies of itself that start with an empty context, work on their own and send back only a report. Up to four run at once. They can only read unless the agent asks for full access, and they cannot start subagents of their own.'),
    h('div', 'dm-subagentes', {},
      h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-sub-proveedor' }, 'Run them on'), proveedor.el),
      h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-sub-modelo' }, 'Model'), celda)),
    estado);
  wireControls(tarjeta);

  const poner = () => {
    const { proveedor: prov, modelo } = datosApp.subagentes();
    const actual = prov ?? MISMO;
    if (proveedor.value !== actual) proveedor.value = actual;
    for (const [id, { select }] of selects) {
      const activo = id === actual;
      select.el.toggleAttribute('data-activo', activo);
      select.el.inert = !activo;
      if (!activo) select.close();
    }
    tarjeta.dataset.subagentes = actual;
    if (!prov) {
      estado.dataset.tono = 'success';
      swapText(texto, 'Subagents run on the same model as the agent that starts them.');
      return;
    }
    const s = selects.get(prov);
    const elegido = modelo || s?.select.value || '';
    if (s && elegido && s.select.value !== elegido) s.select.value = elegido;
    const m = s?.modelos.find((x) => x.id === elegido);
    const nombre = datosApp.nombreProveedor(prov);
    if (llave.de(prov).estado !== 'lista') {
      estado.dataset.tono = 'warning';
      swapText(texto, `There is no ${nombre} key saved: delegate will fail until you add one in Settings › Providers, or pick another.`);
    } else if (!elegido) {
      estado.dataset.tono = 'warning';
      swapText(texto, `${nombre} has no models to choose from yet.`);
    } else if (m?.tools === false) {
      estado.dataset.tono = 'warning';
      swapText(texto, `${m.nombre} cannot use tools, so a subagent could not do any work with it. Pick another model.`);
    } else {
      estado.dataset.tono = 'success';
      swapText(texto, `Subagents run on ${m?.nombre ?? elegido}.`);
    }
  };
  armar();
  poner();
  datosApp.on('ajustes', poner);
  datosApp.on('modelos', () => { armar(); poner(); });
  llave.on(poner);
  return tarjeta;
}

// Las tools que se dejaron de confirmar (1.40.0): una fila por chat, con
// cuáles y un botón para que vuelvan a preguntar. Sin ninguna, una fila que
// lo dice (como la lista de MCP: la lista nunca queda vacía, no salta).
const CONFIADAS_VACIO = 'confiadas:vacio';
function listaConfiadas() {
  const lista = h('div', 'dm-mcp-lista dm-confiadas', { role: 'list', 'aria-label': 'Allowed without asking' });
  const fila = (c) => {
    if (c.chat === CONFIADAS_VACIO) { const vacia = h('p', 'dm-confiada-vacia rad-swap', { role: 'listitem' }); poner(vacia, c); return vacia; }
    const olvidar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'confiadas-olvidar' }, 'Ask again');
    const nodo = h('div', 'dm-confiada', { role: 'listitem' },
      h('div', 'dm-skill-textos', {}, h('span', 'dm-skill-nombre rad-swap'), h('span', 'dm-mcp-donde rad-mono rad-swap')),
      olvidar);
    olvidar.addEventListener('click', () => { datosApp.olvidarConfiadas(nodo.dataset.chat).catch(() => {}); });
    poner(nodo, c);
    return nodo;
  };
  function poner(nodo, c) {
    if (c.chat === CONFIADAS_VACIO) { swapText(nodo, 'None: every call asks.'); return; }
    nodo.dataset.chat = c.chat;
    swapText(nodo.querySelector('.dm-skill-nombre'), c.titulo || 'A chat that was deleted');
    swapText(nodo.querySelector('.dm-mcp-donde'), c.tools.join(', '));
  }
  const pintar = () => {
    const todas = datosApp.toolsConfiadas();
    reconcile(lista, todas.length ? todas : [{ chat: CONFIADAS_VACIO }], { key: (c) => c.chat, create: fila, update: poner, height: true });
    lista.dataset.cuantas = String(todas.length);
  };
  pintar();
  datosApp.on('confiados', pintar);
  datosApp.on('chats', pintar);
  return lista;
}

function tarjetaTools() {
  const input = h('input', '', { type: 'checkbox', role: 'switch', id: 'dm-tools-preguntar', 'data-campo': 'preguntar' });
  const confiadas = listaConfiadas();
  const nota = h('p', 'dm-tarjeta-instr rad-swap');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'tools' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Tools'),
    h('p', 'dm-tarjeta-instr', {}, 'An agent with tools can read and write files, run commands and use the web on this PC. Which tools each agent has is set on the agent.'),
    h('label', 'rad-switch', {}, input, h('span', 'rad-switch-track'), 'Ask before each tool call'),
    nota,
    h('p', 'rad-field-label', {}, 'Allowed without asking'),
    h('p', 'dm-tarjeta-instr', {}, 'Tools you ticked “Don’t ask again” for on a permission card. It counts for that tool in that chat only, until BlackCode closes.'),
    confiadas);
  wireControls(tarjeta);
  const poner = () => {
    const manual = datosApp.modoTools() === 'manual';
    input.checked = manual;
    swapText(nota, manual
      ? 'Every call shows you what it is about to do and waits for your answer.'
      : 'Calls run without asking. There is no folder limit and no command filter: an agent can change anything your Windows user can.');
    nota.toggleAttribute('data-vacio', false);
    tarjeta.dataset.modo = manual ? 'manual' : 'auto';
  };
  input.addEventListener('change', async () => {
    if (!input.checked) {
      const si = await confirm({ title: 'Stop asking before each tool?', text: 'Agents will run commands and change files on this PC without a permission card. A command can delete or change files with no way back.', confirmLabel: 'Stop asking' });
      if (!si) { poner(); return; }
    }
    datosApp.ponerModoTools(input.checked ? 'manual' : 'auto');
  });
  poner();
  datosApp.on('ajustes', poner);
  return tarjeta;
}

// El nombre del usuario (1.9.0): lo que dice el chat arriba de sus mensajes y
// lo que lleva un chat exportado. Solo de la interfaz: no se le manda a ningún
// agente (Fran: «no para decírselo a los agentes»). Se guarda solo, al dejar
// de escribir.
function tarjetaNombre() {
  const campo = h('input', 'rad-input', { type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '40', placeholder: 'You', 'data-campo': 'nombre' });
  const caja = h('label', 'rad-field', {},
    h('span', 'rad-field-label', {}, 'Name'),
    campo,
    h('span', 'rad-field-hint', {}, 'Empty, it says “You”.'));
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'nombre' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Your name'),
    h('p', 'dm-tarjeta-instr', {}, 'Shown above your messages in the chat, and in a chat you export. It is only for this window: it is never sent to the agents.'),
    caja);
  wireControls(tarjeta);
  let espera = 0;
  let pendiente = false;
  const guardar = () => { clearTimeout(espera); pendiente = false; datosApp.ponerNombreUsuario(campo.value); };
  campo.addEventListener('input', () => { pendiente = true; clearTimeout(espera); espera = setTimeout(guardar, 400); });
  campo.addEventListener('change', guardar);
  // (al cerrar la app con el nombre a medio escribir, se guarda igual)
  onFlush(() => { if (pendiente) guardar(); });
  // (lo que cambió desde otro lado; no se pisa lo que se está escribiendo)
  const poner = () => { if (document.activeElement !== campo) campo.value = datosApp.nombreGuardado(); };
  poner();
  datosApp.on('perfil', poner);
  return tarjeta;
}

// El nombre de los chats: lo escribe un modelo, o es el comienzo del primer
// mensaje. Es un pedido chico más por chat nuevo, así que se puede apagar.
function tarjetaTitulos() {
  const input = h('input', '', { type: 'checkbox', role: 'switch', id: 'dm-titulos', 'data-campo': 'titulos' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'titulos' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Chat names'),
    h('p', 'dm-tarjeta-instr', {}, 'A new chat gets its name from its first message. A model can write that name: it reads the first message and the names of the files attached to it, and answers with a short title.'),
    h('label', 'rad-switch', {}, input, h('span', 'rad-switch-track'), 'Let a model name new chats'),
    nota);
  wireControls(tarjeta);
  const poner = () => {
    const si = datosApp.titulosConModelo();
    input.checked = si;
    swapText(nota, si
      ? 'One small extra request for each new chat: Claude Haiku for Anthropic agents, the agent’s own model for the others. A chat you rename yourself keeps your name.'
      : 'A new chat is named with the beginning of its first message.');
  };
  input.addEventListener('change', () => datosApp.ponerTitulosConModelo(input.checked));
  poner();
  datosApp.on('ajustes', poner);
  return tarjeta;
}

// Generar imágenes (la tool generate_image): con qué modelo de Venice, y su
// filtro de contenido adulto. Usa la llave de Venice de más arriba. La tool
// nace apagada en los agentes porque gasta plata: acá se dice.
function tarjetaImagenes() {
  const PREDET = '__venice__';
  const hueco = h('div', 'rad-field dm-img-modelo', {}, h('span', 'rad-field-label', { id: 'dm-img-rotulo' }, 'Model'));
  // Editar una imagen que ya existe lo hacen otros modelos, con otro precio.
  const pistaE = h('span', 'rad-field-hint', {}, 'Used when an agent changes an image that already exists. These are other models, with their own price.');
  const huecoE = h('div', 'rad-field dm-img-modelo', {}, h('span', 'rad-field-label', { id: 'dm-img-rotulo-e' }, 'Model for editing'), pistaE);
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const filtro = h('input', '', { type: 'checkbox', role: 'switch', id: 'dm-img-filtro', 'data-campo': 'img-filtro' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'imagenes' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Image generation'),
    h('p', 'dm-tarjeta-instr', {}, 'An agent with the Images tool makes and edits images with Venice, using the Venice key from Settings › Providers, and shows them in the chat. Every image is paid from your Venice balance, so the tool is off on every agent until you turn it on for that agent.'),
    hueco, huecoE, estado,
    h('label', 'rad-switch', {}, filtro, h('span', 'rad-switch-track'), 'Blur adult content'),
    nota);
  wireControls(tarjeta);
  let select = null;
  let selectE = null;
  let lista = [];
  let listaE = [];
  let turno = 0;
  const precio = (m) => (typeof m.precio === 'number' ? ` · $${m.precio.toFixed(2)} per image` : '');
  const armar = () => {
    select?.close();
    select?.el.remove();
    const guardado = datosApp.ajustesImagenes().modelo;
    // un modelo que salió de la lista de Venice se deja a la vista, con su id
    const modelos = guardado && !lista.some((m) => m.id === guardado) ? [{ id: guardado, nombre: guardado }, ...lista] : lista;
    select = createSelect({
      options: [{ value: PREDET, label: 'Venice’s default' }, ...modelos.map((m) => ({ value: m.id, label: `${m.nombre}${precio(m)}` }))],
      value: guardado || PREDET,
      onChange: (v) => datosApp.ponerImagenes({ modelo: v === PREDET ? '' : v }),
    });
    select.el.setAttribute('aria-labelledby', 'dm-img-rotulo');
    select.el.dataset.campo = 'img-modelo';
    select.el.disabled = !lista.length;
    hueco.append(select.el);
    selectE?.close();
    selectE?.el.remove();
    const guardadoE = datosApp.ajustesImagenes().modeloEdicion;
    const modelosE = guardadoE && !listaE.some((m) => m.id === guardadoE) ? [{ id: guardadoE, nombre: guardadoE }, ...listaE] : listaE;
    selectE = createSelect({
      options: [{ value: PREDET, label: 'Venice’s default' }, ...modelosE.map((m) => ({ value: m.id, label: `${m.nombre}${typeof m.precio === 'number' ? ` · $${m.precio.toFixed(2)} per edit` : ''}` }))],
      value: guardadoE || PREDET,
      onChange: (v) => datosApp.ponerImagenes({ modeloEdicion: v === PREDET ? '' : v }),
    });
    selectE.el.setAttribute('aria-labelledby', 'dm-img-rotulo-e');
    selectE.el.dataset.campo = 'img-modelo-edicion';
    selectE.el.disabled = !listaE.length;
    huecoE.insertBefore(selectE.el, pistaE);
  };
  const cargar = async () => {
    const mio = ++turno;
    const r = await window.rad.invoke('imagenes:modelos', true).catch(() => null);
    if (mio !== turno) return;
    lista = r?.ok ? r.modelos : [];
    listaE = r?.ok && Array.isArray(r.edicion) ? r.edicion : [];
    armar();
    tarjeta.dataset.modelos = String(lista.length);
    tarjeta.dataset.edicion = String(listaE.length);
    if (r?.ok && lista.length) { estado.dataset.tono = 'success'; swapText(texto, `Venice offers ${lista.length} image model${lista.length === 1 ? '' : 's'} with your key.`); }
    else if (llave.de('venice').estado !== 'lista') { estado.dataset.tono = 'warning'; swapText(texto, 'There is no Venice key saved: add one in Settings › Providers to generate images.'); }
    else { estado.dataset.tono = 'danger'; swapText(texto, `Could not load the image models: ${r?.error ?? 'Venice lists none for this key'}.`); }
  };
  const poner = () => {
    const a = datosApp.ajustesImagenes();
    filtro.checked = a.filtro;
    swapText(nota, a.filtro
      ? 'Venice blurs an image when it classes it as adult content.'
      : 'Images come back as generated, without Venice’s adult content blur. Venice’s own terms still apply.');
    if (select && select.value !== (a.modelo || PREDET)) select.value = a.modelo || PREDET;
    if (selectE && selectE.value !== (a.modeloEdicion || PREDET)) selectE.value = a.modeloEdicion || PREDET;
  };
  // (el agente no puede tocar este filtro: no es un parámetro de la tool)
  filtro.addEventListener('change', () => datosApp.ponerImagenes({ filtro: filtro.checked }));
  armar();
  poner();
  cargar();
  datosApp.on('ajustes', poner);
  // (solo si cambió la llave de Venice: cada aviso de cualquier otra volvía a
  // pedirle a Venice las dos listas de modelos)
  const deVenice = () => JSON.stringify([llave.de('venice').estado, llave.de('venice').pista ?? '']);
  let conLlave = deVenice();
  llave.on(() => { const x = deVenice(); if (x === conLlave) return; conLlave = x; cargar(); });
  return tarjeta;
}

// La carpeta de inicio: donde arranca un chat nuevo. Después cada chat
// recuerda la suya (se ve y se cambia debajo del campo para escribir).
function tarjetaCarpeta() {
  const ruta = h('span', 'dm-carpeta-inicio rad-mono rad-swap');
  const cambiar = h('button', 'rad-button', { type: 'button', 'data-accion': 'carpeta-inicio' }, 'Change…');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'carpeta' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Working folder'),
    h('p', 'dm-tarjeta-instr', {}, 'Where a new chat starts. After that each chat keeps its own folder: when an agent moves with cd, only that chat moves. The terminal opens where the chat on screen is.'),
    h('div', 'dm-carpeta-inicio-fila', {}, ruta, cambiar));
  const poner = () => swapText(ruta, datosApp.carpetaInicio());
  cambiar.addEventListener('click', async () => {
    const elegida = await window.rad.invoke('chat:elegir-carpeta', datosApp.carpetaInicio()).catch(() => null);
    if (!elegida) return;
    const r = await datosApp.ponerCarpetaInicio(elegida);
    if (!r?.ok) toast({ text: r?.error ?? 'Could not change the folder.', kind: 'danger' });
  });
  poner();
  datosApp.on('ajustes', poner);
  return tarjeta;
}

// El glosario del usuario (main/glosario.cjs): un archivo suyo, con sus
// expresiones, abreviaturas y apodos, que va en el contexto de los agentes
// que lo tienen prendido. BlackCode no lo escribe: lo lee de nuevo cuando
// cambia. La tarjeta no dice nada del contenido: solo la ruta y cuánto pesa.
let refrescarGlosario = () => {};
function tarjetaGlosario() {
  const ruta = h('span', 'dm-carpeta-inicio rad-mono rad-swap');
  const nota = h('p', 'dm-tarjeta-instr rad-swap', { 'data-glosario-nota': '' });
  const elegir = h('button', 'rad-button', { type: 'button', 'data-accion': 'glosario-elegir' }, 'Choose…');
  const quitar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'glosario-quitar' }, 'Remove');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'glosario' },
    h('h2', 'dm-tarjeta-nombre', {}, 'User glossary'),
    h('p', 'dm-tarjeta-instr', {}, 'A Markdown file with the user’s own expressions, abbreviations and nicknames, so agents understand them better. Agents that know how the user talks (a switch in each agent’s form) get it in their context on every turn, also by voice and Telegram. When the file changes, the next turn reads it again.'),
    h('div', 'dm-carpeta-inicio-fila', {}, ruta, elegir, quitar),
    nota);
  const poner = (e) => {
    const hay = Boolean(e?.archivo);
    swapText(ruta, hay ? e.archivo : 'No file chosen');
    quitar.disabled = !hay;
    swapText(nota, !hay ? 'Without a file, no agent gets a glossary.' : e.error ? e.error : `${e.entradas} ${e.entradas === 1 ? 'entry' : 'entries'}, about ${e.tokens.toLocaleString('en')} tokens on every turn.`);
    tarjeta.dataset.estado = !hay ? 'vacio' : e.error ? 'error' : 'ok';
  };
  refrescarGlosario = () => window.rad.invoke('glosario:estado').then(poner).catch(() => {});
  elegir.addEventListener('click', async () => {
    const r = await window.rad.invoke('glosario:elegir').catch(() => null);
    if (r?.cancelado) return;
    if (!r?.ok) { toast({ text: r?.error ?? 'Could not use that file.', kind: 'danger' }); return; }
    poner(r);
  });
  quitar.addEventListener('click', async () => {
    await window.rad.invoke('glosario:quitar').catch(() => {});
    refrescarGlosario();
  });
  refrescarGlosario();
  return tarjeta;
}

// La bandeja del sistema: cerrar la ventana no cierra BlackCode, la esconde, y
// las tareas programadas siguen corriendo. Se puede apagar.
function tarjetaFondo() {
  const input = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'bandeja' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'fondo' },
    h('h2', 'dm-tarjeta-nombre', {}, 'In the background'),
    h('label', 'rad-switch', {}, input, h('span', 'rad-switch-track'), 'Keep running in the tray when the window is closed'),
    nota);
  wireControls(tarjeta);
  // (el atajo global se menciona solo si quedó registrado: otro programa puede tenerlo)
  let atajo = false;
  const poner = () => {
    const si = datosApp.enBandeja();
    input.checked = si;
    const conAtajo = atajo ? ' Ctrl+Alt+B shows or hides it from anywhere.' : '';
    swapText(nota, si
      ? `Closing the window hides BlackCode in the system tray, and scheduled tasks keep running. Click its icon there to bring it back; quit from that icon’s menu.${conAtajo}`
      : `Closing the window quits BlackCode. Scheduled tasks only run while it is open, and the ones that were due run when you open it again.${conAtajo}`);
    tarjeta.dataset.bandeja = si ? 'si' : 'no';
  };
  input.addEventListener('change', () => datosApp.ponerEnBandeja(input.checked));
  window.rad.invoke('atajo:estado').then((e) => { atajo = e?.registrado === true; poner(); }).catch(() => {});
  poner();
  datosApp.on('ajustes', poner);
  return tarjeta;
}

// El celular: el puente que usa BlackCode Mobile (main/movil.cjs). La clave la
// guarda cifrada el proceso principal y esta tarjeta nunca la ve: «Copy key» la
// pone en el portapapeles desde allá. Apagado de fábrica.
function tarjetaMovil() {
  const activa = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'movil' });
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status', 'data-estado': 'movil' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const donde = h('p', 'dm-tarjeta-instr rad-swap', { 'data-estado': 'movil-donde' });
  const copiar = h('button', 'rad-button', { type: 'button', 'data-variant': 'primary', 'data-accion': 'movil-copiar' }, 'Copy key');
  const nueva = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'movil-nueva' }, 'New key');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'movil' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Phone'),
    h('p', 'dm-tarjeta-instr', {}, 'BlackCode Mobile talks to this PC over Tailscale: the same agents and chats, and the turns run here. Anyone who reaches this PC with the key can use your agents, so keep it behind Tailscale, never behind a port-forward.'),
    h('label', 'rad-switch', {}, activa, h('span', 'rad-switch-track'), 'Let the phone connect'),
    estado, donde,
    h('div', 'dm-voz-whisper', {}, copiar, nueva));
  wireControls(tarjeta);

  let v = null;
  const poner = (nuevo) => {
    if (nuevo && typeof nuevo === 'object') v = nuevo;
    if (!v) return;
    activa.checked = v.activo;
    let tono = 'idle';
    let dice = 'Off: the phone cannot connect.';
    if (v.activo && v.error) { tono = 'danger'; dice = v.error; }
    else if (v.activo && v.escuchando) { tono = 'success'; dice = v.clientes ? `Listening on port ${v.puerto}. ${v.clientes === 1 ? 'A phone is' : `${v.clientes} phones are`} connected.` : `Listening on port ${v.puerto}. No phone connected.`; }
    else if (v.activo) { dice = 'Starting…'; }
    estado.dataset.tono = tono;
    swapText(texto, dice);
    const direccion = v.tailscale?.length ? `${v.equipo} or ${v.tailscale[0]}` : v.equipo;
    swapText(donde, v.activo ? `On the phone, connect to ${direccion} (port ${v.puerto}) and paste the key.` : '');
    copiar.disabled = !v.conLlave;
    nueva.disabled = !v.conLlave;
    tarjeta.dataset.movil = v.activo ? (v.escuchando ? 'escuchando' : 'prendido') : 'apagado';
  };
  activa.addEventListener('change', async () => {
    try { poner(await window.rad.invoke('movil:poner', { activo: activa.checked })); }
    catch (err) { toast({ text: String(err?.message ?? err), kind: 'danger' }); poner(); }
  });
  copiar.addEventListener('click', async () => {
    const ok = await window.rad.invoke('movil:copiar').catch(() => false);
    toast({ text: ok ? 'Key copied. Paste it in BlackCode Mobile.' : 'There is no key to copy.', kind: ok ? 'success' : 'warning' });
  });
  nueva.addEventListener('click', async () => {
    const si = await confirm({ title: 'Make a new key?', text: 'Phones using the current key are disconnected and need the new one.', confirmLabel: 'New key' });
    if (!si) return;
    poner(await window.rad.invoke('movil:generar'));
    toast({ text: 'New key ready. Copy it to the phone.', kind: 'success' });
  });
  window.rad.on('movil:estado', poner);
  window.rad.invoke('movil:estado').then(poner).catch(() => {});
  return tarjeta;
}

// La llamada de voz con ElevenLabs Agents (main/telefono.cjs, main/llamada.cjs,
// zac-telefono.md). ElevenLabs pone el oído y la voz, y le pide cada respuesta
// al endpoint de BlackCode, que escucha solo en esta PC; Funnel es la puerta
// por la que llega. La llave del endpoint la guarda cifrada el proceso
// principal y esta tarjeta nunca la ve: «Copy key» la pone en el portapapeles,
// para pegarla en ElevenLabs como secreto. Apagado de fábrica.
function tarjetaLlamada() {
  const activa = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'llamada' });
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status', 'data-estado': 'llamada' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const funnel = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'llamada-funnel' });
  const textoF = h('span', 'dm-estado-texto rad-swap');
  const estadoF = h('p', 'dm-estado', { role: 'status', 'data-estado': 'llamada-funnel' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoF);
  // El modelo de las llamadas (Fran, 29/11/2026: con Opus se oían mucho los
  // rellenos, piensa antes de contestar). Sigue siendo el mismo agente; solo
  // cambia el motor mientras dura la llamada. Cualquier proveedor: el valor
  // del select es «proveedor|modelo» (hasta la 1.32.4 eran solo los de
  // Anthropic, y con el agente en Venice la llamada seguía yendo a Anthropic).
  const huecoModelo = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-llamada-rotulo-modelo' }, 'Model during calls'));
  const pistaModelo = h('span', 'rad-field-hint', {}, 'The same agent, with the same instructions, memory and tools: only the model changes while the call lasts. A faster one starts answering sooner. From OpenRouter, the models you pin with the star show up here.');
  huecoModelo.append(pistaModelo);
  let selModelo = null;
  // De un proveedor con cientos (OpenRouter) entran los fijados con la
  // estrella y el que ya estaba elegido: todos juntos harían un select de 374.
  const modelosParaLlamadas = (prov) => {
    const todos = datosApp.modelosDe(prov);
    if (!datosApp.conBuscador(prov)) return todos;
    const fij = datosApp.fijados(prov);
    const elegido = v?.proveedorLlamada === prov ? v.modeloLlamada : null;
    return todos.filter((m) => fij.includes(m.id) || m.id === elegido);
  };
  const valorDe = (x) => (x?.modeloLlamada ? `${x.proveedorLlamada || 'anthropic'}|${x.modeloLlamada}` : '');
  const opcionesModelo = () => [{ value: '', label: 'The agent’s own model' },
    ...datosApp.proveedores().flatMap((p) => modelosParaLlamadas(p.id).map((m) => ({ value: `${p.id}|${m.id}`, label: p.id === 'anthropic' ? m.nombre : `${p.nombre} · ${m.nombre}` })))];
  const armarModelo = () => {
    const opciones = opcionesModelo();
    const valor = selModelo ? selModelo.value : valorDe(v);
    selModelo?.el.remove();
    selModelo = createSelect({ options: opciones, value: opciones.some((o) => o.value === valor) ? valor : '', onChange: (val) => {
      const i = val.indexOf('|');
      pedir('telefono:guardar', i < 0 ? { modeloLlamada: '' } : { proveedorLlamada: val.slice(0, i), modeloLlamada: val.slice(i + 1) });
    } });
    selModelo.el.setAttribute('aria-labelledby', 'dm-llamada-rotulo-modelo');
    selModelo.el.dataset.campo = 'llamada-modelo';
    huecoModelo.insertBefore(selModelo.el, pistaModelo);
  };
  // (el atajo se promete solo si quedó registrado: con Calls apagado no está, y otro programa puede tenerlo)
  const ATAJO_OK = 'Start or end a call with the button in the chat header, or with Ctrl+Alt+C from anywhere. It calls the agent you have open.';
  // (vacía y llenada con swapText, como las demás celdas: con el texto suelto
  // adentro, swapText no encontraba un hijo, agregaba otro y la frase salía dos veces)
  const textoAtajo = h('span', 'rad-swap');
  swapText(textoAtajo, ATAJO_OK);
  const copiar = h('button', 'rad-button', { type: 'button', 'data-variant': 'primary', 'data-accion': 'llamada-copiar' }, 'Copy key');
  const copiarUrl = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'llamada-copiar-url' }, 'Copy address');
  const nueva = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'llamada-nueva' }, 'New key');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'llamada' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Calls'),
    h('p', 'dm-tarjeta-instr', {}, 'Talk out loud with an agent through its own ElevenLabs agent (set it in the agent’s form): ElevenLabs hears you and speaks, and the answers come from here, with the agent’s memory and chats. In a call its tools only read unless you allow more below; MCP servers work as usual. Calls and Voice never run together: during a call the Atom Echo and the microphone are paused.'),
    h('label', 'rad-switch', {}, activa, h('span', 'rad-switch-track'), 'Answer ElevenLabs on this PC'),
    estado,
    huecoModelo,
    h('label', 'rad-switch', {}, funnel, h('span', 'rad-switch-track'), 'Share it through Tailscale Funnel'),
    estadoF,
    h('p', 'dm-tarjeta-instr', {}, 'In ElevenLabs, set each agent’s LLM to Custom LLM, paste the address as its URL and the key as a secret, and turn on the custom LLM extra body. Calls use your ElevenLabs key from Providers.'),
    h('div', 'dm-voz-whisper', {}, copiar, copiarUrl, nueva),
    h('p', 'dm-tarjeta-instr', { 'data-estado': 'llamada-atajo' }, textoAtajo));
  wireControls(tarjeta);

  let v = null;
  const poner = (nuevo) => {
    if (nuevo && typeof nuevo === 'object' && 'activo' in nuevo) v = nuevo;
    if (!v) return;
    activa.checked = v.activo;
    let tono = 'idle';
    let dice = 'Off: ElevenLabs cannot reach this PC.';
    if (v.activo && v.error) { tono = 'danger'; dice = v.error; }
    else if (v.activo && v.escuchando) { tono = 'success'; dice = v.llamada?.fase === 'on' ? 'On a call now.' : `Listening on this PC only (port ${v.puerto}).`; }
    else if (v.activo) dice = 'Starting…';
    estado.dataset.tono = tono;
    swapText(texto, dice);
    funnel.checked = v.funnel?.quiere === true;
    swapText(textoAtajo, v.atajo === 'ocupado'
      ? 'Start or end a call with the button in the chat header. Ctrl+Alt+C is taken by another program, so it does not work here. It calls the agent you have open.'
      : v.atajo === 'ok' || !v.activo ? ATAJO_OK : 'Start or end a call with the button in the chat header. It calls the agent you have open.');
    let tonoF = 'idle';
    let diceF = 'Off: nothing on this PC is reachable from the internet.';
    if (v.funnel?.error) { tonoF = 'danger'; diceF = v.funnel.error; }
    else if (v.funnel?.activo) { tonoF = v.activo ? 'success' : 'warning'; diceF = v.activo ? `Public at ${v.funnel.url}` : `Public at ${v.funnel.url}, but this PC is not answering.`; }
    else if (v.funnel?.quiere) diceF = v.activo ? 'Starting…' : 'It will be shared while calls are on.';
    estadoF.dataset.tono = tonoF;
    swapText(textoF, diceF);
    copiar.disabled = !v.hayLlave;
    nueva.disabled = !v.hayLlave;
    copiarUrl.disabled = !v.funnel?.activo;
    if (!selModelo) armarModelo();
    else if (selModelo.value !== valorDe(v) && opcionesModelo().some((o) => o.value === valorDe(v))) selModelo.value = valorDe(v);
    tarjeta.dataset.llamada = v.activo ? (v.escuchando ? 'escuchando' : 'prendido') : 'apagado';
  };
  const pedir = async (canal, arg) => {
    const r = await window.rad.invoke(canal, arg).catch((err) => ({ ok: false, error: String(err?.message ?? err) }));
    poner(r);
    return r;
  };
  activa.addEventListener('change', async () => {
    const r = await pedir('telefono:guardar', { activo: activa.checked });
    if (!r?.ok && r?.error) toast({ text: r.error, kind: 'danger' });
  });
  funnel.addEventListener('change', async () => {
    // (Tailscale tarda unos segundos: mientras, lo dice)
    estadoF.dataset.tono = 'idle';
    swapText(textoF, funnel.checked ? 'Asking Tailscale to share it…' : 'Asking Tailscale to stop sharing it…');
    funnel.disabled = true;
    try { await pedir('telefono:funnel', funnel.checked); } finally { funnel.disabled = false; }
  });
  copiar.addEventListener('click', async () => {
    const ok = await window.rad.invoke('telefono:copiar').catch(() => false);
    toast({ text: ok ? 'Key copied. Paste it in ElevenLabs as the custom LLM secret.' : 'There is no key to copy.', kind: ok ? 'success' : 'warning' });
  });
  copiarUrl.addEventListener('click', async () => {
    const ok = await window.rad.invoke('telefono:copiar-url').catch(() => false);
    toast({ text: ok ? 'Address copied. Paste it as the custom LLM URL.' : 'Funnel is off: there is no address yet.', kind: ok ? 'success' : 'warning' });
  });
  nueva.addEventListener('click', async () => {
    const si = await confirm({ title: 'Make a new key?', text: 'ElevenLabs stops reaching this PC until you paste the new key there.', confirmLabel: 'New key' });
    if (!si) return;
    await pedir('telefono:llave-nueva');
    toast({ text: 'New key ready. Copy it to ElevenLabs.', kind: 'success' });
  });
  window.rad.on('telefono:estado', poner);
  window.rad.on('llamada:evento', () => { window.rad.invoke('telefono:estado').then(poner).catch(() => {}); });
  // (la lista de modelos llega del proceso principal: si cambia, el selector se rearma)
  datosApp.on('modelos', () => { if (v) armarModelo(); });
  datosApp.on('fijados', () => { if (v) armarModelo(); });
  window.rad.invoke('telefono:estado').then(poner).catch(() => {});
  return tarjeta;
}

// Lo que el agente puede hacer durante una llamada («Let phone act», etapa 3).
// Cuatro grupos, en «Off» de fábrica: la voz es un canal riesgoso (el oído se
// equivoca, un video también habla), así que se abre de a uno. Desde la
// 1.44.0 cada grupo tiene tres niveles en vez de un interruptor: Off (no se
// ofrece), Ask (pregunta con la tarjeta, como antes) y Allow (corre sin
// tarjeta). Fran aprobó 15 tarjetas de 15 en una llamada y se le hizo
// tedioso (04/12/2026). Las notas tienen dos: nunca preguntaron. Mandar a la
// papelera y subir un archivo preguntan en cualquier nivel.
// Los guarda el proceso principal en _telefono y el turno los lee de ahí,
// nunca de lo que mande la interfaz; qué tools son de cada grupo y cuáles
// piden la tarjeta lo decide main/tools/llamada-politica.cjs. Debajo de cada
// grupo, una línea dice qué hace el nivel elegido, para que nadie suba uno
// creyendo que la voz aprueba.
// La carpeta de las llamadas es donde va lo que se crea sin preguntar; de
// fábrica, <Documentos>/blackcode-space (la ruta que se ve es la efectiva).
const NIVELES_LLAMADA = { off: 'Off', ask: 'Ask', allow: 'Allow' };
const GRUPOS_LLAMADA = [
  { id: 'notas', rotulo: 'Notes and memory', pistas: {
    off: 'Off: it cannot write notes or remember things during a call.',
    allow: 'Allow: writes notes and remembers things without asking.',
  } },
  { id: 'archivos', rotulo: 'Files', pistas: {
    off: 'Off: it cannot create or change files during a call.',
    ask: 'Ask: new files in the call folder are created without asking; everything else shows a card.',
    allow: 'Allow: creates and changes files without asking. Moving one to the Recycle Bin still asks.',
  } },
  { id: 'comandos', rotulo: 'Commands and code', pistas: {
    off: 'Off: it cannot run commands or code during a call.',
    ask: 'Ask: each command or piece of code shows a card first.',
    allow: 'Allow: runs commands and code without asking.',
  } },
  { id: 'escritorio', rotulo: 'Browser and desktop', pistas: {
    off: 'Off: it cannot open programs, click or type during a call.',
    ask: 'Ask: opening a program and each click or key in the browser show a card first.',
    allow: 'Allow: opens programs and uses the browser without asking. Uploading a file still asks.',
  } },
];
// Lo que llega de main ya viene normalizado; esto es por si no: un nivel que
// el grupo no tiene es 'off' (por defecto, negar), y el booleano de la 1.43.0
// se lee como lo lee la política (true = Ask; en las notas, Allow).
const nivelLlamada = (g, valor) => {
  const v = valor === true ? (g.pistas.ask ? 'ask' : 'allow') : valor === 'ask' && !g.pistas.ask ? 'allow' : valor;
  return typeof v === 'string' && v in g.pistas ? v : 'off';
};
function tarjetaLlamadaActua() {
  // Por grupo, un control de niveles propio (el núcleo no trae uno): los
  // botones del nivel, con aria-pressed, y una marca que se desliza debajo
  // del elegido. Con Tab se entra a cada botón; las flechas pasan al de al lado.
  const controles = new Map(); // grupo → { caja, botones: Map(nivel → botón), pista, g }
  const filas = GRUPOS_LLAMADA.map((g) => {
    const niveles = Object.keys(g.pistas);
    const rotulo = h('span', 'dm-actua-rotulo', { id: `dm-actua-${g.id}` }, g.rotulo);
    const botones = new Map(niveles.map((n) => [n, h('button', 'dm-actua-nivel', { type: 'button', 'data-nivel': n, 'aria-pressed': String(n === 'off') }, NIVELES_LLAMADA[n])]));
    const caja = h('div', 'dm-actua-niveles', { role: 'group', 'aria-labelledby': rotulo.id, 'data-campo': `llamada-actua-${g.id}`, 'data-nivel': 'off' },
      h('span', 'dm-actua-marca', { 'aria-hidden': 'true' }), ...botones.values());
    // (por el CSSOM y no con un atributo style: la CSP de la app no deja estilos en línea)
    caja.style.setProperty('--n', String(niveles.length));
    caja.style.setProperty('--i', '0');
    // (vacía: swapText pone el texto en su span, y releva ese span cuando cambia)
    const pista = h('p', 'dm-actua-pista rad-swap');
    swapText(pista, g.pistas.off);
    controles.set(g.id, { caja, botones, pista, g });
    return h('div', 'dm-actua-fila', { 'data-grupo': g.id }, rotulo, caja, pista);
  });
  const ruta = h('span', 'dm-carpeta-inicio rad-mono rad-swap', { 'data-campo': 'llamada-carpeta' });
  const cambiar = h('button', 'rad-button', { type: 'button', 'data-accion': 'llamada-carpeta' }, 'Change…');
  const deFabrica = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'llamada-carpeta-fabrica' }, 'Use default');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'llamada-actua' },
    h('h2', 'dm-tarjeta-nombre', {}, 'During a call, the agent can'),
    h('div', 'dm-actua', {}, ...filas),
    h('p', 'dm-tarjeta-instr', { 'data-estado': 'llamada-actua-nota' }, 'Ask shows a card on this screen before each action. Allow runs it without asking. Moving a file to the Recycle Bin and uploading a file always ask.'),
    // (lo de siempre, que sigue valiendo: la voz no aprueba, el plazo y el celu)
    h('p', 'dm-tarjeta-instr', { 'data-estado': 'llamada-actua-voz' }, 'Nothing said out loud approves anything. A card waits 20 seconds; without an answer, it does not run. In a call from your phone no card can show, so only what is on Allow runs.'),
    h('h3', 'dm-subtarjeta-nombre', {}, 'Call folder'),
    h('p', 'dm-tarjeta-instr', {}, 'Where the agent puts the files it creates during a call.'),
    h('div', 'dm-carpeta-inicio-fila', {}, ruta, cambiar, deFabrica));
  wireControls(tarjeta);

  let v = null;
  // (un grupo que se está guardando no lo pisa un aviso que salió antes del cambio)
  const guardando = new Set();
  // Pone un control en ese nivel: el botón, la marca (que se desliza con su
  // transición) y la línea de debajo (que se releva con swapText).
  const mostrarNivel = (id, nivel) => {
    const k = controles.get(id);
    if (k.caja.dataset.nivel === nivel) return;
    k.caja.dataset.nivel = nivel;
    k.caja.style.setProperty('--i', String([...k.botones.keys()].indexOf(nivel)));
    for (const [n, b] of k.botones) b.setAttribute('aria-pressed', String(n === nivel));
    if (quieto) k.pista.replaceChildren(h('span', '', {}, k.g.pistas[nivel]));
    else swapText(k.pista, k.g.pistas[nivel]);
  };
  // (la primera vez que llega lo guardado, todo va directo a su lugar: si la
  // marca se deslizara desde Off y la línea se relevara, parecería que alguien
  // lo acaba de cambiar)
  let quieto = true;
  const poner = (nuevo) => {
    if (nuevo && typeof nuevo === 'object' && 'activo' in nuevo) v = nuevo;
    if (!v) return;
    const actuar = v.actuar && typeof v.actuar === 'object' ? v.actuar : {};
    if (quieto) tarjeta.setAttribute('data-quieto', '');
    for (const g of GRUPOS_LLAMADA) if (!guardando.has(g.id)) mostrarNivel(g.id, nivelLlamada(g, actuar[g.id]));
    if (quieto) { quieto = false; requestAnimationFrame(() => requestAnimationFrame(() => tarjeta.removeAttribute('data-quieto'))); }
    // («archivos:ask comandos:allow»: lo que no está en Off, en el orden de la tarjeta)
    tarjeta.dataset.actua = GRUPOS_LLAMADA.map((g) => [g.id, nivelLlamada(g, actuar[g.id])]).filter(([, n]) => n !== 'off').map(([id, n]) => `${id}:${n}`).join(' ');
    swapText(ruta, typeof v.carpeta === 'string' ? v.carpeta : '');
  };
  // El error vuelve como en el resto de la pestaña: un aviso, y lo que se ve
  // vuelve a lo guardado (la marca regresa sola, con su transición).
  const guardar = async (cambio) => {
    const r = await window.rad.invoke('telefono:guardar', cambio).catch((err) => ({ ok: false, error: String(err?.message ?? err) }));
    poner(r);
    if (!r?.ok) toast({ text: r?.error || 'It could not be saved.', kind: 'danger' });
    return r;
  };
  for (const [id, k] of controles) {
    for (const [nivel, b] of k.botones) {
      b.addEventListener('click', async () => {
        if (k.caja.dataset.nivel === nivel) return;
        // (se ve al instante; si main no lo guarda, poner() lo devuelve a lo guardado)
        mostrarNivel(id, nivel);
        guardando.add(id);
        try { await guardar({ actuar: { [id]: nivel } }); } finally { guardando.delete(id); poner(); }
      });
    }
    // las flechas pasan el foco al nivel de al lado (no lo eligen: eso es Enter o Espacio)
    k.caja.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const lista = [...k.botones.values()];
      const i = lista.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      lista[(i + (e.key === 'ArrowRight' ? 1 : -1) + lista.length) % lista.length].focus();
    });
  }
  cambiar.addEventListener('click', async () => {
    const elegida = await window.rad.invoke('chat:elegir-carpeta', v?.carpeta || '').catch(() => null);
    if (elegida) await guardar({ carpeta: elegida });
  });
  deFabrica.addEventListener('click', () => guardar({ carpeta: '' }));
  window.rad.on('telefono:estado', poner);
  window.rad.invoke('telefono:estado').then(poner).catch(() => {});
  return tarjeta;
}

// La voz: darle una orden a un agente hablándole a un Atom Echo. La config y
// la llave del Echo las guarda el proceso principal (voz.cjs): la llave entra
// una vez, se cifra y no vuelve; acá solo se sabe si está puesta.
const IDIOMAS_VOZ = [{ value: 'es', label: 'Spanish' }, { value: 'en', label: 'English' }, { value: 'auto', label: 'Detect it' }];
function describirEco(v) {
  const e = v.eco ?? {};
  if (!v.activa) return { tono: 'idle', texto: 'Off: BlackCode is not connected to any device.' };
  if (e.conexion === 'connected') {
    const d = e.dispositivo;
    const quien = d?.nombre ? `${d.nombre}${d.version ? ` (ESPHome ${d.version})` : ''}` : v.host;
    if (e.fase === 'listening') return { tono: 'success', texto: `Connected to ${quien}. Listening…` };
    if (e.fase === 'transcribing') return { tono: 'success', texto: `Connected to ${quien}. Transcribing…` };
    return { tono: 'success', texto: `Connected to ${quien}. Waiting for the wake word.` };
  }
  if (e.conexion === 'error') return { tono: 'danger', texto: e.error || 'The connection failed.' };
  if (e.error) return { tono: 'warning', texto: `${e.error} Trying again…` };
  return { tono: 'idle', texto: `Connecting to ${v.host || 'the device'}…` };
}
// El micrófono de la PC: el micrófono abierto, el detector de la palabra y la conversación.
function describirMicro(v, mic) {
  if (!v.activa) return { tono: 'idle', texto: 'Off: the microphone is closed.' };
  if (v.capturar !== false && mic.estado === 'error') return { tono: 'danger', texto: mic.error || 'The microphone could not be opened.' };
  const p = v.palabraClave ?? {};
  if (p.estado === 'error') return { tono: 'danger', texto: p.error || 'The wake word listener stopped.' };
  if (v.capturar !== false && mic.estado !== 'on') return { tono: 'idle', texto: 'Opening the microphone…' };
  if (p.estado !== 'ready') return { tono: 'idle', texto: 'Loading the wake word model…' };
  const c = v.conversacion ?? {};
  const quien = mic.nombre ? `Listening on ${mic.nombre}.` : 'The microphone is open.';
  if (c.fase === 'listening') return { tono: 'success', texto: `${quien} In a conversation: listening…` };
  if (c.fase === 'transcribing') return { tono: 'success', texto: `${quien} In a conversation: transcribing…` };
  if (c.conversacion) return { tono: 'success', texto: `${quien} In a conversation: waiting for the answer.` };
  return { tono: 'success', texto: `${quien} Waiting for “${p.palabra || 'the wake word'}”.` };
}
const CIERRES = { phrase: 'you said “gracias, Zac”', silence: '30 seconds went by without talking', shortcut: 'the shortcut ended it', error: 'the phrase could not be transcribed', off: 'listening was turned off' };
function describirUltimaMicro(v) {
  const c = v.conversacion ?? {};
  const u = c.ultima;
  if (!c.conversacion && c.cierre && CIERRES[c.cierre]) return `The last conversation ended: ${CIERRES[c.cierre]}.`;
  if (!u) return '';
  if (u.texto && !u.cierre) return `Last heard: “${u.texto}”`;
  if (u.error) return `Last time it could not be transcribed: ${u.error}`;
  return '';
}
function describirUltima(v) {
  const u = v.eco?.ultima;
  if (!u) return '';
  if (u.texto) return `Last heard: “${u.texto}”`;
  if (u.error) return `Last time it could not be transcribed: ${u.error}`;
  return 'Last time the wake word was heard, but no speech followed.';
}
function tarjetaVoz() {
  const activa = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'voz-activa' });
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-eco' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);
  const ultima = h('p', 'dm-voz-ultima rad-swap', { 'data-estado': 'voz-ultima' });

  const host = h('input', 'rad-input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'atom-echo.local', 'data-campo': 'voz-host' });
  const cajaHost = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Address'), host,
    h('span', 'rad-field-hint', {}, 'The device’s name on your network (its ESPHome name plus .local) or its IP.'));

  const textoLlave = h('span', 'dm-estado-texto rad-swap');
  const estadoLlave = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-llave' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoLlave);
  const campo = h('input', 'rad-input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'The key from api: encryption: key:', 'data-campo': 'voz-llave' });
  const cajaLlave = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Paste the device’s API key'), campo,
    h('span', 'rad-field-hint', {}, 'It is in the device’s ESPHome YAML (or its secrets.yaml). It is never shown and never leaves this PC: it is stored encrypted with Windows protection.'));
  const guardar = h('button', 'rad-button', { type: 'submit', 'data-variant': 'primary', 'data-accion': 'voz-guardar-llave' }, 'Save');
  const quitar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'voz-quitar-llave' }, 'Remove key');
  const form = h('form', 'dm-llave', {}, cajaLlave, h('div', 'dm-llave-acciones', {}, quitar, guardar));

  // --- Con qué se escucha: el Atom Echo o un micrófono de la PC, nunca los dos.
  // Lo de cada uno va en su caja, y la del que no se usa se pliega (como los motores de la voz).
  const huecoFuente = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-fuente' }, 'Listen with'));
  const cajaEco = h('div', 'dm-voz-motor', { 'data-motor': 'eco' }, h('div', 'dm-voz-motor-in', {}, estado, ultima, cajaHost, estadoLlave, form));
  const textoMic = h('span', 'dm-estado-texto rad-swap');
  const estadoMic = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-micro' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoMic);
  const ultimaMic = h('p', 'dm-voz-ultima rad-swap', { 'data-estado': 'voz-micro-ultima' });
  const huecoMic = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-micro' }, 'Microphone'));
  const pistaMic = h('span', 'rad-field-hint', {}, 'It stays open while listening is on, with echo cancellation. While the agent speaks it takes no phrases, only the wake word, which makes it stop.');
  huecoMic.append(pistaMic);
  const modeloPalabra = h('span', 'dm-carpeta-inicio rad-mono rad-swap', { 'data-estado': 'voz-palabra' });
  const elegirPalabra = h('button', 'rad-button', { type: 'button', 'data-accion': 'voz-palabra' }, 'Choose…');
  const cajaPalabra = h('div', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Wake word model'), h('div', 'dm-carpeta-inicio-fila', {}, modeloPalabra, elegirPalabra),
    h('span', 'rad-field-hint', {}, 'The .json of a microWakeWord model, with its .tflite next to it: the same one the Atom Echo runs. It runs in Whisper’s Python, which needs the pymicro-wakeword package.'));
  const notaMic = h('p', 'dm-tarjeta-instr rad-swap', { 'data-estado': 'voz-micro-nota' });
  const cajaMicro = h('div', 'dm-voz-motor', { 'data-motor': 'micro' }, h('div', 'dm-voz-motor-in', {}, estadoMic, ultimaMic, huecoMic, cajaPalabra, notaMic));

  const huecoAgente = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-agente' }, 'Agent'));
  const pistaAgente = h('span', 'rad-field-hint', {}, 'Who receives what you say. It goes to a voice chat of that agent; after half an hour without talking, the next thing you say starts a new one.');
  huecoAgente.append(pistaAgente);
  const huecoIdioma = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-idioma' }, 'Language you speak'));

  const textoW = h('span', 'dm-estado-texto rad-swap');
  const estadoW = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-whisper' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoW);
  const probar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'voz-probar' }, 'Check again');
  const python = h('input', 'rad-input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'python', 'data-campo': 'voz-python' });
  const cajaPython = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Python'), python,
    h('span', 'rad-field-hint', {}, 'Whisper runs in your own Python, with the openai-whisper package, and so does the wake word for a microphone on this PC. Leave it empty to use the one in your PATH, or put the full path to another python.exe.'));
  // Con qué se pasa a texto: Whisper en esta PC, o ElevenLabs Scribe con la
  // llave de Providers. La caja del que no se usa se pliega.
  const huecoOido = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-oido' }, 'Transcribe with'));
  const pistaOido = h('span', 'rad-field-hint', {}, 'Whisper runs on this PC and costs nothing. Scribe sends each phrase to ElevenLabs and spends credits of your account.');
  huecoOido.append(pistaOido);
  const cajaWhisper = h('div', 'dm-voz-motor', { 'data-motor': 'whisper' }, h('div', 'dm-voz-motor-in', {}, h('div', 'dm-voz-whisper', {}, estadoW, probar)));
  const textoS = h('span', 'dm-estado-texto rad-swap');
  const estadoS = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-scribe' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoS);
  const huecoModeloS = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-scribe' }, 'Scribe model'));
  const pistaModeloS = h('span', 'rad-field-hint', {}, 'The names of your agents go along with each phrase, so Scribe writes them right.');
  huecoModeloS.append(pistaModeloS);
  const cajaScribe = h('div', 'dm-voz-motor', { 'data-motor': 'scribe' }, h('div', 'dm-voz-motor-in', {}, estadoS, huecoModeloS));

  const actua = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'voz-actua' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap', { 'data-estado': 'voz-actua-nota' });

  // --- La respuesta hablada: el agente contesta por los parlantes, con una voz clonada.
  const hablaActiva = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'voz-habla' });
  const textoH = h('span', 'dm-estado-texto rad-swap');
  const estadoH = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-habla' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoH);
  const pythonH = h('input', 'rad-input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'C:\\path\\to\\env\\Scripts\\python.exe', 'data-campo': 'voz-habla-python' });
  const cajaPythonH = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Python for the voice'), pythonH,
    h('span', 'rad-field-hint', {}, 'The python.exe of an environment that has the faster-qwen3-tts package and a PyTorch build for your graphics card. It is a different one from Whisper’s: the two need different versions of the same libraries.'));
  const muestra = h('span', 'dm-carpeta-inicio rad-mono rad-swap', { 'data-estado': 'voz-habla-muestra' });
  const elegirMuestra = h('button', 'rad-button', { type: 'button', 'data-accion': 'voz-habla-muestra' }, 'Choose…');
  const cajaMuestra = h('div', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Voice sample'), h('div', 'dm-carpeta-inicio-fila', {}, muestra, elegirMuestra),
    h('span', 'rad-field-hint', {}, 'A recording of the voice to imitate: ten to twenty seconds of clean speech, in any language. Only the sound of the voice is used.'));
  const huecoModeloH = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-modelo' }, 'Voice model'));
  const pistaModeloH = h('span', 'rad-field-hint', {}, 'Qwen3-TTS. It is downloaded the first time it speaks; the large one sounds better and takes about 5 GB of the graphics card.');
  huecoModeloH.append(pistaModeloH);
  const probarH = h('button', 'rad-button', { type: 'button', 'data-accion': 'voz-habla-probar' }, 'Say something');
  const callarH = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'voz-habla-callar' }, 'Stop');
  // Con qué voz: Qwen3-TTS en esta PC, o ElevenLabs con una voz de la cuenta.
  // Lo de cada motor va en su caja, y la del que no se usa se pliega.
  const huecoMotor = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-motor' }, 'Voice engine'));
  const cajaQwen = h('div', 'dm-voz-motor', { 'data-motor': 'qwen' }, h('div', 'dm-voz-motor-in', {}, cajaPythonH, cajaMuestra, huecoModeloH));
  const texto11 = h('span', 'dm-estado-texto rad-swap');
  const estado11 = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-elevenlabs' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto11);
  const recargar11 = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'voz-elevenlabs-recargar' }, 'Reload voices');
  const huecoVoz11 = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-voz11' }, 'Voice'));
  const pistaVoz11 = h('span', 'rad-field-hint', {}, 'The voices in your ElevenLabs account: the ones you added from the library and the ones you cloned there.');
  huecoVoz11.append(pistaVoz11);
  const huecoModelo11 = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-modelo11' }, 'Model'));
  const pistaModelo11 = h('span', 'rad-field-hint', {}, 'Flash v2.5 is the fastest and spends half the credits per character; Multilingual v2 and v3 sound richer and take longer to start.');
  huecoModelo11.append(pistaModelo11);
  const caja11 = h('div', 'dm-voz-motor', { 'data-motor': 'elevenlabs' }, h('div', 'dm-voz-motor-in', {},
    h('div', 'dm-voz-whisper', {}, estado11, recargar11),
    h('div', 'dm-voz-par', {}, huecoVoz11, huecoModelo11)));
  // Fish Audio: la misma caja, con las voces de «Mis voces» de esa cuenta.
  const textoFish = h('span', 'dm-estado-texto rad-swap');
  const estadoFish = h('p', 'dm-estado', { role: 'status', 'data-estado': 'voz-fishaudio' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoFish);
  const recargarFish = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'voz-fishaudio-recargar' }, 'Reload voices');
  const huecoVozFish = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-vozfish' }, 'Voice'));
  const pistaVozFish = h('span', 'rad-field-hint', {}, 'The voices you cloned in your Fish Audio account (My voices).');
  huecoVozFish.append(pistaVozFish);
  const huecoModeloFish = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-voz-rotulo-modelofish' }, 'Model'));
  const pistaModeloFish = h('span', 'rad-field-hint', {}, 'S2.1 Pro Free costs nothing. S2.1 Pro and Drama 3 spend your API balance; Drama 3 is the most expressive.');
  huecoModeloFish.append(pistaModeloFish);
  const cajaFish = h('div', 'dm-voz-motor', { 'data-motor': 'fishaudio' }, h('div', 'dm-voz-motor-in', {},
    h('div', 'dm-voz-whisper', {}, estadoFish, recargarFish),
    h('div', 'dm-voz-par', {}, huecoVozFish, huecoModeloFish)));

  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'voz' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Voice'),
    h('p', 'dm-tarjeta-instr', {}, 'Say the wake word, and what you say next goes to an agent as a chat message. With an M5Stack Atom Echo running ESPHome, each order is one phrase: BlackCode connects to the device itself, without Home Assistant. With a microphone on this PC, it is a conversation. The audio is turned into text with Whisper on this PC, or with ElevenLabs Scribe in the cloud, and BlackCode never saves it.'),
    h('label', 'rad-switch', {}, activa, h('span', 'rad-switch-track'), 'Listen for the wake word'),
    huecoFuente, cajaEco, cajaMicro,
    h('div', 'dm-voz-par', {}, huecoAgente, huecoIdioma),
    h('h3', 'dm-subtarjeta-nombre', {}, 'Speech to text'),
    huecoOido, cajaWhisper, cajaScribe,
    cajaPython,
    h('label', 'rad-switch', {}, actua, h('span', 'rad-switch-track'), 'Let voice act'),
    nota,
    h('h3', 'dm-subtarjeta-nombre', {}, 'Spoken answers'),
    h('p', 'dm-tarjeta-instr', {}, 'The agent answers what you said out loud, through this PC’s speakers: with a cloned voice on this PC (Qwen3-TTS), or with a voice from your ElevenLabs or Fish Audio account. It is told to answer in a sentence or two. Say the wake word again to make it stop.'),
    h('label', 'rad-switch', {}, hablaActiva, h('span', 'rad-switch-track'), 'Answer out loud'),
    h('div', 'dm-voz-whisper', {}, estadoH, callarH, probarH),
    huecoMotor, cajaQwen, caja11, cajaFish);
  wireControls(tarjeta);

  let selAgente = null;
  let selIdioma = null;
  let prueba = null;      // lo que contestó Python la última vez que se le preguntó
  let probando = false;
  const armarAgente = () => {
    selAgente?.close();
    selAgente?.el.remove();
    const v = datosApp.voz();
    selAgente = createSelect({
      options: datosApp.listaAgentes().map((a) => ({ value: a.id, label: a.nombre })),
      value: datosApp.agenteDeVoz()?.id ?? '',
      onChange: (id) => datosApp.guardarVoz({ agente: id }),
    });
    selAgente.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-agente');
    selAgente.el.dataset.campo = 'voz-agente';
    huecoAgente.insertBefore(selAgente.el, pistaAgente);
    tarjeta.dataset.agente = datosApp.agenteDeVoz(v.agente)?.id ?? '';
  };
  const armarIdioma = () => {
    selIdioma = createSelect({ options: IDIOMAS_VOZ, value: datosApp.voz().idioma, onChange: (id) => datosApp.guardarVoz({ idioma: id }) });
    selIdioma.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-idioma');
    selIdioma.el.dataset.campo = 'voz-idioma';
    // (pegado a su rótulo: wireControls ya le sumó al campo el lugar del error, y detrás de él quedaría más abajo que el de al lado)
    huecoIdioma.querySelector('.rad-field-label').after(selIdioma.el);
  };
  const describirWhisper = (v) => {
    const w = v.whisper ?? {};
    if (probando) return { tono: 'idle', texto: 'Asking Python whether it has Whisper…' };
    if (w.estado === 'error') return { tono: 'danger', texto: w.error || 'Whisper stopped.' };
    if (w.estado === 'loading' || w.estado === 'starting') return { tono: 'idle', texto: 'Loading the model…' };
    if (w.estado === 'ready') return { tono: 'success', texto: `The model is loaded${w.gpu ? ` on ${w.gpu}` : w.dispositivo === 'cpu' ? ' on the CPU' : ''}. It stays loaded while ${v.fuente === 'micro' ? 'listening is on' : 'the Echo is connected'}.` };
    if (!prueba) return { tono: 'idle', texto: 'Not checked yet.' };
    if (!prueba.ok) return { tono: 'danger', texto: prueba.error || 'Whisper could not be loaded.' };
    return { tono: 'success', texto: `Whisper is installed${prueba.gpu ? ` and will use ${prueba.gpu}` : ', and will run on the CPU'}. ${prueba.modelo ? `The model loads when ${v.fuente === 'micro' ? 'listening turns on' : 'the Echo connects'}.` : 'The model is not downloaded yet: the first phrase will download it (1.5 GB).'}` };
  };
  const describirScribe = (v) => {
    const s = v.scribe ?? {};
    const e = llave.de('elevenlabs');
    if (e.estado === 'ilegible') return { tono: 'danger', texto: 'The ElevenLabs key can no longer be read. Paste it again in Providers.' };
    if (e.estado !== 'lista') return { tono: 'warning', texto: 'No ElevenLabs key yet: paste one in the Providers tab.' };
    if (s.trabajando) return { tono: 'idle', texto: 'Transcribing…' };
    if (s.estado === 'error') return { tono: 'danger', texto: s.error || 'ElevenLabs could not transcribe.' };
    return { tono: 'success', texto: 'Ready. Every phrase goes to ElevenLabs and spends credits.' };
  };
  const poner = () => {
    const v = datosApp.voz();
    activa.checked = v.activa;
    actua.checked = v.actua;
    if (document.activeElement !== host) host.value = v.host;
    if (document.activeElement !== python) python.value = v.python;
    // (durante una llamada la voz está en pausa: llamada y voz nunca a la vez)
    const PAUSA = { tono: 'warning', texto: 'Paused during a call. It comes back when the call ends.' };
    const d = v.enLlamada && v.activa ? PAUSA : describirEco(v);
    estado.dataset.tono = d.tono;
    swapText(texto, d.texto);
    swapText(ultima, describirUltima(v));
    ultima.toggleAttribute('data-vacia', !describirUltima(v));
    estadoLlave.dataset.tono = v.hayLlave ? 'success' : 'idle';
    swapText(textoLlave, !v.cifrado ? 'Windows encryption is not available, so a key cannot be saved.' : v.hayLlave ? 'A key is saved and encrypted on this PC.' : 'No key saved. A device with API encryption will not answer without it.');
    quitar.disabled = !v.hayLlave;
    const w = describirWhisper(v);
    estadoW.dataset.tono = w.tono;
    swapText(textoW, w.texto);
    probar.disabled = probando;
    // con qué se transcribe: la caja del otro se pliega y no se toca
    const conScribe = v.stt === 'scribe';
    if (selOido && selOido.value !== (v.stt ?? 'whisper')) selOido.value = v.stt ?? 'whisper';
    if (selModeloS && v.sttModelo && selModeloS.value !== v.sttModelo) selModeloS.value = v.sttModelo;
    cajaWhisper.toggleAttribute('data-abierto', !conScribe);
    cajaScribe.toggleAttribute('data-abierto', conScribe);
    cajaWhisper.inert = conScribe;
    cajaScribe.inert = !conScribe;
    const ds = describirScribe(v);
    estadoS.dataset.tono = ds.tono;
    swapText(textoS, ds.texto);
    tarjeta.dataset.oido = conScribe ? 'scribe' : 'whisper';
    swapText(nota, v.actua
      ? 'What you say runs like a chat in automatic mode: tools run without asking. Scheduling a task, and the MCP servers set to ask, still ask. Anything the microphone picks up can start it, a video included.'
      : 'What you say runs like a chat in manual mode: a tool that needs permission shows its card in the window and waits for you.');
    if (selAgente && selAgente.value !== (datosApp.agenteDeVoz()?.id ?? '')) selAgente.value = datosApp.agenteDeVoz()?.id ?? '';
    if (selIdioma && selIdioma.value !== v.idioma) selIdioma.value = v.idioma;
    // con qué se escucha: la caja del otro se pliega y no se toca
    const conMic = v.fuente === 'micro';
    if (selFuente && selFuente.value !== (v.fuente ?? 'eco')) selFuente.value = v.fuente ?? 'eco';
    cajaEco.toggleAttribute('data-abierto', !conMic);
    cajaMicro.toggleAttribute('data-abierto', conMic);
    cajaEco.inert = conMic;
    cajaMicro.inert = !conMic;
    const mic = estadoMicro();
    const dm = v.enLlamada && v.activa ? PAUSA : describirMicro(v, mic);
    estadoMic.dataset.tono = dm.tono;
    swapText(textoMic, dm.texto);
    const um = describirUltimaMicro(v);
    swapText(ultimaMic, um);
    ultimaMic.toggleAttribute('data-vacia', !um);
    swapText(modeloPalabra, v.palabra || 'None chosen');
    const at = v.atajo ?? {};
    swapText(notaMic, `Say the wake word${at.fallo ? '' : ` or press ${(at.acelerador ?? 'Control+Alt+V').replace('Control', 'Ctrl')}`} to start a conversation: after each answer it listens again, without the wake word. Say “gracias, Zac”, stay quiet for 30 seconds${at.fallo ? '' : ', or press the shortcut again'} to end it.${at.fallo ? ` The shortcut ${(at.acelerador ?? '').replace('Control', 'Ctrl')} is taken by another program, so only the wake word starts it.` : ''}`);
    if (selMic && selMic.value !== (v.micro?.id ?? '')) armarMicros();
    tarjeta.dataset.fuente = conMic ? 'micro' : 'eco';
    tarjeta.dataset.micro = mic.estado;
    tarjeta.dataset.conversacion = v.conversacion?.conversacion ? (v.conversacion.fase ?? 'idle') : 'no';
    tarjeta.dataset.activa = v.activa ? 'si' : 'no';
    tarjeta.dataset.conexion = v.eco?.conexion ?? 'off';
    tarjeta.dataset.fase = v.eco?.fase ?? 'idle';
    tarjeta.dataset.llave = v.hayLlave ? 'si' : 'no';
    tarjeta.dataset.actua = v.actua ? 'si' : 'no';
    // la tarjeta trabaja mientras conecta
    setBusy(tarjeta, v.activa && !conMic && v.eco?.conexion === 'connecting');
  };
  // --- el select de con qué se transcribe, y el modelo de Scribe
  let selOido = null;
  let selModeloS = null;
  const OIDOS_VOZ = [{ value: 'whisper', label: 'Whisper (this PC)' }, { value: 'scribe', label: 'ElevenLabs Scribe' }];
  const armarOido = () => {
    selOido = createSelect({ options: OIDOS_VOZ, value: datosApp.voz().stt ?? 'whisper', onChange: (id) => datosApp.guardarVoz({ stt: id }) });
    selOido.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-oido');
    selOido.el.dataset.campo = 'voz-oido';
    huecoOido.insertBefore(selOido.el, pistaOido);
    const v = datosApp.voz();
    const modelos = v.modelosScribe?.length ? v.modelosScribe : [{ id: 'scribe_v3', nombre: 'Scribe v3' }];
    selModeloS = createSelect({ options: modelos.map((m) => ({ value: m.id, label: m.nombre })), value: v.sttModelo ?? modelos[0].id, onChange: (id) => datosApp.guardarVoz({ sttModelo: id }) });
    selModeloS.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-scribe');
    selModeloS.el.dataset.campo = 'voz-scribe-modelo';
    huecoModeloS.insertBefore(selModeloS.el, pistaModeloS);
  };
  // --- los selects de con qué se escucha y de qué micrófono
  let selFuente = null;
  let selMic = null;
  let firmaMics = '';
  const FUENTES_VOZ = [{ value: 'eco', label: 'Atom Echo' }, { value: 'micro', label: 'A microphone on this PC' }];
  const armarFuente = () => {
    selFuente = createSelect({ options: FUENTES_VOZ, value: datosApp.voz().fuente ?? 'eco', onChange: async (id) => { await datosApp.guardarVoz({ fuente: id }); if (id === 'micro') traerMicros(); } });
    selFuente.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-fuente');
    selFuente.el.dataset.campo = 'voz-fuente';
    huecoFuente.append(selFuente.el);
  };
  // (la lista sale de Windows: se rearma solo cuando cambia, o cuando cambia el elegido)
  let mics = [];
  const armarMicros = () => {
    const v = datosApp.voz();
    const elegido = v.micro ?? { id: '', nombre: '' };
    const opciones = [{ value: '', label: 'Windows default' }, ...mics.map((m) => ({ value: m.id, label: m.nombre }))];
    // el elegido que no está enchufado se sigue viendo, con su nombre
    if (elegido.id && !mics.some((m) => m.id === elegido.id)) opciones.push({ value: elegido.id, label: `${elegido.nombre || 'Microphone'} (not connected)` });
    const firma = JSON.stringify([opciones, elegido.id]);
    if (firma === firmaMics && selMic) return;
    firmaMics = firma;
    selMic?.close();
    selMic?.el.remove();
    selMic = createSelect({ options: opciones, value: elegido.id, onChange: (id) => datosApp.guardarVoz({ micro: { id, nombre: mics.find((m) => m.id === id)?.nombre ?? '' } }) });
    selMic.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-micro');
    selMic.el.dataset.campo = 'voz-micro';
    huecoMic.insertBefore(selMic.el, pistaMic);
  };
  const traerMicros = async () => {
    // (el permiso se pide abriendo uno un instante, solo de verdad: en el humo no se toca el micrófono)
    mics = await listarMicros({ pedirPermiso: datosApp.voz().capturar !== false }).catch(() => []);
    armarMicros();
  };
  elegirPalabra.addEventListener('click', async () => {
    const elegida = await window.rad.invoke('voz:elegir-palabra').catch(() => null);
    if (!elegida) return;
    const r = await datosApp.guardarVoz({ palabra: elegida });
    if (!r?.ok) toast({ text: r?.error ?? 'It could not be saved.', kind: 'danger' });
  });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (datosApp.voz().fuente === 'micro') traerMicros(); });
  alCambiarMicro(poner);
  const preguntar = async () => {
    probando = true;
    poner();
    prueba = await window.rad.invoke('voz:probar').catch(() => ({ ok: false, error: 'Python could not be asked.' }));
    probando = false;
    tarjeta.dataset.whisper = prueba?.ok ? 'si' : 'no';
    poner();
  };

  activa.addEventListener('change', async () => {
    // Al prenderla queda anotado a qué agente le habla (el que se ve elegido):
    // si no, sería «el primero de la lista», y cambiaría al reordenarlos.
    const sinElegir = activa.checked && !datosApp.agente(datosApp.voz().agente);
    const r = await datosApp.guardarVoz({ activa: activa.checked, ...(sinElegir ? { agente: datosApp.agenteDeVoz()?.id ?? '' } : {}) });
    if (!r?.ok) toast({ text: r?.error ?? 'It could not be saved.', kind: 'danger' });
  });
  actua.addEventListener('change', async () => {
    const quiere = actua.checked;
    if (quiere) {
      const si = await confirm({ title: 'Let voice act without asking?', text: 'What is said near the microphone will run tools on this PC without a permission card, terminal commands included. A command can delete or change files with no way back.', confirmLabel: 'Let voice act' });
      if (!si) { poner(); return; }
    }
    datosApp.guardarVoz({ actua: quiere });
  });
  const guardarHost = async () => {
    if (host.value.trim() === datosApp.voz().host) { setFieldError(cajaHost, null); return; }
    const r = await datosApp.guardarVoz({ host: host.value });
    setFieldError(cajaHost, r?.ok ? null : (r?.error ?? 'It could not be saved.'));
  };
  host.addEventListener('change', guardarHost);
  host.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); host.blur(); } });
  python.addEventListener('change', async () => {
    if (python.value.trim() === datosApp.voz().python) return;
    await datosApp.guardarVoz({ python: python.value });
    preguntar();
  });
  python.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); python.blur(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!campo.value.trim()) { setFieldError(cajaLlave, 'Paste the key here.'); campo.focus(); return; }
    const r = await datosApp.ponerLlaveVoz(campo.value);
    if (!r?.ok) { setFieldError(cajaLlave, r?.error ?? 'It could not be saved.'); campo.focus(); return; }
    setFieldError(cajaLlave, null);
    campo.value = '';
    toast({ text: 'Device key saved', kind: 'success' });
  });
  campo.addEventListener('input', () => { if (cajaLlave.hasAttribute('data-invalid')) setFieldError(cajaLlave, null); });
  quitar.addEventListener('click', async () => {
    const si = await confirm({ title: 'Remove the device key?', text: 'BlackCode won’t be able to connect to a device that uses API encryption until you paste it again.', confirmLabel: 'Remove', danger: true });
    if (!si) return;
    await datosApp.ponerLlaveVoz(null);
    toast({ text: 'Device key removed' });
  });
  probar.addEventListener('click', preguntar);


  // --- la respuesta hablada
  let selModeloH = null;
  let pruebaH = null;
  let probandoH = false;
  const armarModeloH = () => {
    selModeloH?.close();
    selModeloH?.el.remove();
    const v = datosApp.voz();
    selModeloH = createSelect({ options: (v.modelosHabla ?? []).map((m) => ({ value: m.id, label: m.nombre })), value: v.habla.modelo, onChange: (id) => datosApp.guardarVoz({ habla: { modelo: id } }) });
    selModeloH.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-modelo');
    selModeloH.el.dataset.campo = 'voz-habla-modelo';
    huecoModeloH.insertBefore(selModeloH.el, pistaModeloH);
  };
  // --- el motor, y la voz y el modelo de ElevenLabs
  let selMotor = null;
  let selVoz11 = null;
  let selModelo11 = null;
  let firma11 = '';
  const MOTORES_VOZ = [{ value: 'qwen', label: 'Qwen3-TTS (this PC)' }, { value: 'elevenlabs', label: 'ElevenLabs' }, { value: 'fishaudio', label: 'Fish Audio' }];
  const armarMotor = () => {
    selMotor = createSelect({ options: MOTORES_VOZ, value: datosApp.voz().habla?.motor ?? 'qwen', onChange: (id) => datosApp.guardarVoz({ habla: { motor: id } }) });
    selMotor.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-motor');
    selMotor.el.dataset.campo = 'voz-habla-motor';
    huecoMotor.append(selMotor.el);
  };
  // Las listas salen de la cuenta: se rearman solo cuando cambian.
  const armar11 = () => {
    const v = datosApp.voz();
    const c = v.elevenlabs ?? {};
    const voces = c.voces ?? [];
    const modelos = c.modelos ?? [];
    const firma = JSON.stringify([voces.map((x) => [x.id, x.nombre]), modelos.map((x) => [x.id, x.nombre])]);
    if (firma === firma11 && selVoz11) return;
    firma11 = firma;
    selVoz11?.close();
    selVoz11?.el.remove();
    selModelo11?.close();
    selModelo11?.el.remove();
    selVoz11 = createSelect({ options: voces.map((x) => ({ value: x.id, label: x.nombre })), value: v.habla?.voz11 ?? '', placeholder: voces.length ? 'Choose a voice' : 'No voices', onChange: (id) => datosApp.guardarVoz({ habla: { voz11: id } }) });
    selVoz11.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-voz11');
    selVoz11.el.dataset.campo = 'voz-habla-voz11';
    selVoz11.el.disabled = !voces.length;
    huecoVoz11.insertBefore(selVoz11.el, pistaVoz11);
    // (sin la lista todavía, el modelo elegido se muestra igual: es un id conocido)
    const opciones = modelos.length ? modelos : [{ id: v.habla?.modelo11 ?? 'eleven_flash_v2_5', nombre: (v.habla?.modelo11 ?? 'eleven_flash_v2_5') === 'eleven_flash_v2_5' ? 'Eleven Flash v2.5' : v.habla?.modelo11 }];
    selModelo11 = createSelect({ options: opciones.map((x) => ({ value: x.id, label: x.nombre })), value: v.habla?.modelo11 ?? '', onChange: (id) => datosApp.guardarVoz({ habla: { modelo11: id } }) });
    selModelo11.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-modelo11');
    selModelo11.el.dataset.campo = 'voz-habla-modelo11';
    selModelo11.el.disabled = !modelos.length;
    huecoModelo11.insertBefore(selModelo11.el, pistaModelo11);
  };
  const describir11 = (v) => {
    const c = v.elevenlabs ?? {};
    const e = llave.de('elevenlabs');
    if (e.estado === 'ilegible') return { tono: 'danger', texto: 'The ElevenLabs key can no longer be read. Paste it again in Providers.' };
    if (e.estado !== 'lista') return { tono: 'warning', texto: 'No ElevenLabs key yet: paste one in the Providers tab.' };
    if (c.estado === 'cargando') return { tono: 'idle', texto: 'Asking ElevenLabs for the voices in your account…' };
    if (c.estado === 'error') return { tono: 'danger', texto: c.error || 'The voices could not be loaded.' };
    if (c.estado !== 'listo') return { tono: 'idle', texto: 'The voices load when you open this tab.' };
    if (!c.voces?.length) return { tono: 'warning', texto: 'Your ElevenLabs account has no voices yet: add one from the library on their site.' };
    const elegida = c.voces.find((x) => x.id === v.habla?.voz11);
    if (!v.habla?.voz11) return { tono: 'warning', texto: `${c.voces.length === 1 ? 'One voice' : `${c.voces.length} voices`} in your account. Choose the one to speak with.` };
    if (!elegida) return { tono: 'danger', texto: 'The chosen voice is no longer in your account. Choose another one.' };
    return { tono: 'success', texto: `It will speak as ${elegida.nombre}. Every spoken answer spends credits.` };
  };
  // --- la voz y el modelo de Fish Audio (los modelos vienen escritos del main, no de la cuenta)
  let selVozFish = null;
  let selModeloFish = null;
  let firmaFish = '';
  const armarFish = () => {
    const v = datosApp.voz();
    const c = v.fishaudio ?? {};
    const voces = c.voces ?? [];
    const modelos = c.modelos ?? [];
    const firma = JSON.stringify([voces.map((x) => [x.id, x.nombre]), modelos.map((x) => [x.id, x.nombre])]);
    if (firma === firmaFish && selVozFish) return;
    firmaFish = firma;
    selVozFish?.close();
    selVozFish?.el.remove();
    selModeloFish?.close();
    selModeloFish?.el.remove();
    selVozFish = createSelect({ options: voces.map((x) => ({ value: x.id, label: x.nombre })), value: v.habla?.vozFish ?? '', placeholder: voces.length ? 'Choose a voice' : 'No voices', onChange: (id) => datosApp.guardarVoz({ habla: { vozFish: id } }) });
    selVozFish.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-vozfish');
    selVozFish.el.dataset.campo = 'voz-habla-vozfish';
    selVozFish.el.disabled = !voces.length;
    huecoVozFish.insertBefore(selVozFish.el, pistaVozFish);
    selModeloFish = createSelect({ options: modelos.map((x) => ({ value: x.id, label: x.nombre })), value: v.habla?.modeloFish ?? '', onChange: (id) => datosApp.guardarVoz({ habla: { modeloFish: id } }) });
    selModeloFish.el.setAttribute('aria-labelledby', 'dm-voz-rotulo-modelofish');
    selModeloFish.el.dataset.campo = 'voz-habla-modelofish';
    selModeloFish.el.disabled = !modelos.length;
    huecoModeloFish.insertBefore(selModeloFish.el, pistaModeloFish);
  };
  const describirFish = (v) => {
    const c = v.fishaudio ?? {};
    const e = llave.de('fishaudio');
    if (e.estado === 'ilegible') return { tono: 'danger', texto: 'The Fish Audio key can no longer be read. Paste it again in Providers.' };
    if (e.estado !== 'lista') return { tono: 'warning', texto: 'No Fish Audio key yet: paste one in the Providers tab.' };
    if (c.estado === 'cargando') return { tono: 'idle', texto: 'Asking Fish Audio for the voices in your account…' };
    if (c.estado === 'error') return { tono: 'danger', texto: c.error || 'The voices could not be loaded.' };
    if (c.estado !== 'listo') return { tono: 'idle', texto: 'The voices load when you open this tab.' };
    if (!c.voces?.length) return { tono: 'warning', texto: 'Your Fish Audio account has no voices yet: clone one on their site.' };
    const elegida = c.voces.find((x) => x.id === v.habla?.vozFish);
    if (!v.habla?.vozFish) return { tono: 'warning', texto: `${c.voces.length === 1 ? 'One voice' : `${c.voces.length} voices`} in your account. Choose the one to speak with.` };
    if (!elegida) return { tono: 'danger', texto: 'The chosen voice is no longer in your account. Choose another one.' };
    const gratis = (v.habla?.modeloFish ?? 's2.1-pro-free') === 's2.1-pro-free';
    return { tono: 'success', texto: `It will speak as ${elegida.nombre}. ${gratis ? 'This model costs nothing.' : 'Every spoken answer spends your API balance.'}` };
  };
  // Lo que se dice arriba con una voz de la nube (ElevenLabs o Fish Audio).
  const NUBES = { elevenlabs: { nombre: 'ElevenLabs', voz: 'voz11' }, fishaudio: { nombre: 'Fish Audio', voz: 'vozFish' } };
  const describirHabla = (v) => {
    const hb = v.habla ?? {};
    const nube = NUBES[hb.motor];
    if (nube) {
      if (hb.estado === 'error') return { tono: 'danger', texto: hb.error || `${nube.nombre} could not speak.` };
      if (hb.hablando || parlante.hablando()) return { tono: 'success', texto: 'Speaking…' };
      if (llave.de(hb.motor).estado !== 'lista') return { tono: hb.activa ? 'warning' : 'idle', texto: `No ${nube.nombre} key yet.` };
      if (!hb[nube.voz]) return { tono: hb.activa ? 'warning' : 'idle', texto: `No ${nube.nombre} voice chosen yet.` };
      return { tono: 'success', texto: `Ready to speak with ${nube.nombre}.` };
    }
    if (probandoH) return { tono: 'idle', texto: 'Asking that Python whether it has the voice…' };
    if (hb.estado === 'error') return { tono: 'danger', texto: hb.error || 'The voice stopped.' };
    if (hb.hablando || parlante.hablando()) return { tono: 'success', texto: 'Speaking…' };
    if (hb.estado === 'loading' || hb.estado === 'starting') return { tono: 'idle', texto: 'Loading the voice model…' };
    if (hb.estado === 'ready') return { tono: 'success', texto: 'The voice model is loaded. It unloads after ten minutes without use.' };
    if (!hb.python) return { tono: hb.activa ? 'warning' : 'idle', texto: 'No Python set for the voice yet.' };
    if (!hb.muestra) return { tono: hb.activa ? 'warning' : 'idle', texto: 'No voice sample chosen yet.' };
    if (!pruebaH) return { tono: 'idle', texto: 'Not checked yet.' };
    if (!pruebaH.ok) return { tono: 'danger', texto: pruebaH.error || 'The voice could not be loaded.' };
    return { tono: 'success', texto: `The voice is installed${pruebaH.gpu ? ` and will use ${pruebaH.gpu}` : ''}. The model loads when it is about to speak.` };
  };
  const ponerHabla = () => {
    const v = datosApp.voz();
    const hb = v.habla ?? {};
    hablaActiva.checked = hb.activa === true;
    if (document.activeElement !== pythonH) pythonH.value = hb.python ?? '';
    swapText(muestra, hb.muestra || 'None chosen');
    const d = describirHabla(v);
    estadoH.dataset.tono = d.tono;
    swapText(textoH, d.texto);
    if (selModeloH && hb.modelo && selModeloH.value !== hb.modelo) selModeloH.value = hb.modelo;
    const motor = NUBES[hb.motor] ? hb.motor : 'qwen';
    const con11 = motor === 'elevenlabs';
    const conFish = motor === 'fishaudio';
    armar11();
    armarFish();
    if (selMotor && selMotor.value !== motor) selMotor.value = motor;
    if (selVoz11 && hb.voz11 && selVoz11.value !== hb.voz11) selVoz11.value = hb.voz11;
    if (selModelo11 && hb.modelo11 && selModelo11.value !== hb.modelo11) selModelo11.value = hb.modelo11;
    if (selVozFish && hb.vozFish && selVozFish.value !== hb.vozFish) selVozFish.value = hb.vozFish;
    if (selModeloFish && hb.modeloFish && selModeloFish.value !== hb.modeloFish) selModeloFish.value = hb.modeloFish;
    // la caja de los motores que no se usan se pliega, y no se puede tocar
    for (const [caja, suyo] of [[cajaQwen, 'qwen'], [caja11, 'elevenlabs'], [cajaFish, 'fishaudio']]) {
      caja.toggleAttribute('data-abierto', motor === suyo);
      caja.inert = motor !== suyo;
    }
    const d11 = describir11(v);
    estado11.dataset.tono = d11.tono;
    swapText(texto11, d11.texto);
    recargar11.disabled = llave.de('elevenlabs').estado !== 'lista' || v.elevenlabs?.estado === 'cargando';
    // (el anillo va en el botón, que es redondeado: en el renglón, que no lo es,
    // la luz dibujaba un rectángulo; Fran lo vio el 29/11/2026: «se ve raro».
    // La caja que se pliega le deja aire al resplandor: --dm-aro en blackcode.css)
    setBusy(recargar11, con11 && v.elevenlabs?.estado === 'cargando');
    const dFish = describirFish(v);
    estadoFish.dataset.tono = dFish.tono;
    swapText(textoFish, dFish.texto);
    recargarFish.disabled = llave.de('fishaudio').estado !== 'lista' || v.fishaudio?.estado === 'cargando';
    setBusy(recargarFish, conFish && v.fishaudio?.estado === 'cargando');
    tarjeta.dataset.motor = motor;
    tarjeta.dataset.voces11 = String(v.elevenlabs?.voces?.length ?? 0);
    tarjeta.dataset.vocesFish = String(v.fishaudio?.voces?.length ?? 0);
    probarH.disabled = NUBES[motor] ? llave.de(motor).estado !== 'lista' || !hb[NUBES[motor].voz] : !hb.python || !hb.muestra;
    // (el motor termina de generar antes de que termine de sonar: se puede callar mientras suene)
    const suena = hb.hablando === true || parlante.hablando();
    callarH.disabled = !suena;
    tarjeta.dataset.habla = hb.activa ? 'si' : 'no';
    tarjeta.dataset.hablando = suena ? 'si' : 'no';
    tarjeta.dataset.muestra = hb.muestra ? 'si' : 'no';
  };
  const preguntarH = async () => {
    if (!datosApp.voz().habla?.python) { pruebaH = null; ponerHabla(); return; }
    probandoH = true;
    ponerHabla();
    pruebaH = await window.rad.invoke('voz:probar-habla').catch(() => ({ ok: false, error: 'Python could not be asked.' }));
    probandoH = false;
    ponerHabla();
  };
  hablaActiva.addEventListener('change', () => datosApp.guardarVoz({ habla: { activa: hablaActiva.checked } }));
  pythonH.addEventListener('change', async () => {
    if (pythonH.value.trim() === (datosApp.voz().habla?.python ?? '')) return;
    await datosApp.guardarVoz({ habla: { python: pythonH.value } });
    preguntarH();
  });
  pythonH.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pythonH.blur(); } });
  elegirMuestra.addEventListener('click', async () => {
    const elegida = await window.rad.invoke('voz:elegir-muestra').catch(() => null);
    if (elegida) await datosApp.guardarVoz({ habla: { muestra: elegida } });
  });
  probarH.addEventListener('click', async () => {
    const r = await window.rad.invoke('voz:decir', { prueba: true }).catch(() => ({ ok: false, error: 'It could not be asked to speak.' }));
    if (!r?.ok) toast({ text: r?.error ?? 'It could not speak.', kind: 'danger' });
  });
  callarH.addEventListener('click', () => window.rad.invoke('voz:callar'));
  const pedir11 = (forzar = false) => { if (llave.de('elevenlabs').estado === 'lista') window.rad.invoke('voz:elevenlabs', { forzar }).catch(() => {}); };
  recargar11.addEventListener('click', () => pedir11(true));
  const pedirFish = (forzar = false) => { if (llave.de('fishaudio').estado === 'lista') window.rad.invoke('voz:fishaudio', { forzar }).catch(() => {}); };
  recargarFish.addEventListener('click', () => pedirFish(true));
  armarModeloH();
  armarMotor();
  ponerHabla();
  datosApp.on('voz', ponerHabla);
  parlante.alCambiar(ponerHabla);
  llave.on(ponerHabla);

  armarAgente();
  armarIdioma();
  armarFuente();
  armarOido();
  armarMicros();
  poner();
  datosApp.on('voz', poner);
  llave.on(poner);
  datosApp.on('agentes', () => { armarAgente(); poner(); });
  // (a Python se le pregunta la primera vez que se abre Settings, no al abrir la app)
  tarjeta.preguntar = () => {
    // (los micrófonos se piden cada vez que se abre: se enchufan y se desenchufan)
    traerMicros();
    if (!prueba && !probando) preguntar();
    if (!pruebaH && !probandoH) preguntarH();
    // (las voces de ElevenLabs también se piden acá, no al abrir la app)
    if (!['listo', 'cargando'].includes(datosApp.voz().elevenlabs?.estado)) pedir11();
    if (!['listo', 'cargando'].includes(datosApp.voz().fishaudio?.estado)) pedirFish();
  };
  return tarjeta;
}

// Los servidores MCP: tools de terceros para los agentes. Un servidor es un
// comando que corre en esta PC (stdio) o una dirección (HTTP). Sus variables
// de entorno y sus encabezados suelen ser llaves: el proceso principal los
// guarda cifrados y acá solo llegan sus NOMBRES. Al cambiar un servidor, un
// valor escrito como GUARDADO quiere decir «el que ya estaba».
const GUARDADO = '<saved>';
const MCP_VACIO = '_vacio';
const renglones = (t) => String(t ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
/** «NOMBRE=valor» por renglón → { out } o { error }. */
function pares(texto, separador) {
  const out = {};
  for (const l of renglones(texto)) {
    const i = l.search(separador);
    if (i <= 0) return { error: `“${l.slice(0, 40)}” is not a name and a value.` };
    const v = l.slice(i + 1).trim();
    out[l.slice(0, i).trim()] = v === GUARDADO ? null : v;
  }
  return { out };
}
function tarjetaMcp() {
  const pedir = (canal, ...args) => window.rad.invoke(canal, ...args);
  const lista = h('div', 'dm-mcp-lista', { role: 'list' });
  const bNuevo = h('button', 'rad-button', { type: 'button', 'data-accion': 'mcp-nuevo' }, 'Add server');
  const bPegar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'mcp-pegar' }, 'Paste JSON');
  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'mcp' },
    h('h2', 'dm-tarjeta-nombre', {}, 'MCP servers'),
    h('p', 'dm-tarjeta-instr', {}, 'An MCP server gives your agents more tools. It is someone else’s code, running on this PC or at a remote address: add only the ones you trust. Its tools are off on every agent until you turn its group on for that agent.'),
    lista,
    h('div', 'dm-mcp-acciones', {}, bNuevo, bPegar));

  // ---------- El formulario ----------
  function abrirServidor(s = null) {
    const campo = (rotulo, control, pista) => h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, rotulo), control, pista ? h('span', 'rad-field-hint', {}, pista) : null);
    const area = (attrs) => h('textarea', 'rad-input rad-mono dm-mcp-area', { spellcheck: 'false', autocomplete: 'off', ...attrs });
    const nombre = h('input', 'rad-input', { type: 'text', maxlength: '60', autocomplete: 'off', spellcheck: 'false', 'data-autofocus': !s, 'data-campo': 'mcp-nombre', placeholder: 'filesystem' });
    const comando = h('input', 'rad-input rad-mono', { type: 'text', maxlength: '400', autocomplete: 'off', spellcheck: 'false', 'data-campo': 'mcp-comando', placeholder: 'npx' });
    const args = area({ rows: '3', 'data-campo': 'mcp-args', placeholder: '-y\n@modelcontextprotocol/server-filesystem\nC:\\Users\\me\\Documents' });
    const env = area({ rows: '2', 'data-campo': 'mcp-env', placeholder: 'API_KEY=value' });
    const url = h('input', 'rad-input rad-mono', { type: 'text', maxlength: '2000', autocomplete: 'off', spellcheck: 'false', 'data-campo': 'mcp-url', placeholder: 'https://example.com/mcp' });
    const headers = area({ rows: '2', 'data-campo': 'mcp-headers', placeholder: 'Authorization: Bearer value' });
    const preguntar = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'mcp-preguntar' });
    nombre.value = s?.nombre ?? '';
    comando.value = s?.comando ?? '';
    args.value = (s?.args ?? []).join('\n');
    env.value = (s?.env ?? []).map((k) => `${k}=${GUARDADO}`).join('\n');
    url.value = s?.url ?? '';
    headers.value = (s?.headers ?? []).map((k) => `${k}: ${GUARDADO}`).join('\n');
    preguntar.checked = s ? s.preguntar : true;

    const secreto = 'Stored encrypted and never shown again.' + (s ? ` ${GUARDADO} keeps the value already stored.` : '');
    const campos = {
      nombre: campo('Name', nombre),
      comando: campo('Command', comando, 'The program that starts the server: npx, uvx, node, python or a path.'),
      args: campo('Arguments', args, 'One per line.'),
      env: campo('Environment variables', env, `One per line, NAME=value. ${secreto}`),
      url: campo('Address', url, `An https address. http only for a server on this PC. A key in the address (?api_key=…) is stored encrypted and shown as ***${s ? '; leaving it as *** keeps it' : ''}.`),
      headers: campo('Headers', headers, `One per line, Name: value. ${secreto}`),
    };
    const hueco = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-mcp-tipo-rotulo' }, 'Where it runs'));
    const parteLocal = h('div', 'dm-mcp-parte', {}, h('div', 'dm-mcp-parte-in', {}, campos.comando, campos.args, campos.env));
    const parteRemota = h('div', 'dm-mcp-parte', {}, h('div', 'dm-mcp-parte-in', {}, campos.url, campos.headers));
    const ponerTipo = (t) => {
      parteLocal.toggleAttribute('data-abierto', t === 'local');
      parteRemota.toggleAttribute('data-abierto', t === 'remoto');
      parteLocal.inert = t !== 'local';
      parteRemota.inert = t !== 'remoto';
    };
    const tipo = createSelect({
      options: [{ value: 'local', label: 'On this PC (a command)' }, { value: 'remoto', label: 'At a remote address' }],
      value: s?.tipo ?? 'local',
      onChange: ponerTipo,
    });
    tipo.el.setAttribute('aria-labelledby', 'dm-mcp-tipo-rotulo');
    tipo.el.dataset.campo = 'mcp-tipo';
    hueco.append(tipo.el);
    ponerTipo(s?.tipo ?? 'local');
    const form = h('div', 'dm-mcp-form', {}, campos.nombre, hueco, parteLocal, parteRemota,
      h('label', 'rad-switch', {}, preguntar, h('span', 'rad-switch-track'), h('span', 'dm-tools-grupo', {}, 'Ask before each call', h('small', '', {}, 'Its tools wait for your answer, also when tools run without asking.'))));
    wireControls(form);
    const guardar = async () => {
      for (const c of Object.values(campos)) setFieldError(c, null);
      const local = tipo.value === 'local';
      const secretos = local ? pares(env.value, /=/) : pares(headers.value, /[:=]/);
      if (secretos.error) { setFieldError(local ? campos.env : campos.headers, secretos.error); return false; }
      const r = await pedir('mcp:guardar', {
        id: s?.id, nombre: nombre.value, tipo: tipo.value, preguntar: preguntar.checked, activo: s ? s.activo : true,
        ...(local ? { comando: comando.value, args: renglones(args.value), env: secretos.out } : { url: url.value, headers: secretos.out }),
      }).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
      if (r?.ok) return true;
      const c = campos[r?.campo] ?? campos.nombre;
      setFieldError(c, r?.error ?? 'Could not save the server.');
      c.querySelector('.rad-input')?.focus();
      return false;
    };
    const modal = openModal({
      title: s ? 'Change MCP server' : 'Add MCP server',
      body: form,
      actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Save', variant: 'primary', close: false, onClick: () => { guardar().then((bien) => { if (bien) modal.close('ok'); }); } }],
    });
    return modal;
  }

  // ---------- Pegar el JSON de las instrucciones de un servidor ----------
  function abrirPegar() {
    const texto = h('textarea', 'rad-input rad-mono dm-mcp-json', { rows: '12', spellcheck: 'false', autocomplete: 'off', 'data-autofocus': true, 'data-campo': 'mcp-json',
      placeholder: '{\n  "mcpServers": {\n    "filesystem": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:\\\\Users\\\\me\\\\Documents"]\n    }\n  }\n}' });
    const campoJson = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Configuration'), texto,
      h('span', 'rad-field-hint', {}, 'The "mcpServers" block from a server’s instructions. What comes in "env" and "headers" is stored encrypted. Each server is added set to ask before each call.'));
    const form = h('div', 'dm-mcp-form', {}, campoJson);
    wireControls(form);
    const agregar = async () => {
      setFieldError(campoJson, null);
      const r = await pedir('mcp:pegar', texto.value).catch((e) => ({ agregados: [], errores: [String(e?.message ?? e)] }));
      if (r.agregados?.length) toast({ text: `Added ${r.agregados.join(', ')}.`, kind: 'success' });
      if (!r.errores?.length) return true;
      setFieldError(campoJson, r.errores.join(' '));
      return false;
    };
    const modal = openModal({
      title: 'Paste MCP servers',
      body: form,
      actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Add', variant: 'primary', close: false, onClick: () => { agregar().then((bien) => { if (bien) modal.close('ok'); }); } }],
    });
    return modal;
  }

  async function quitar(s) {
    const si = await confirm({ title: 'Remove this server?', text: `“${s.nombre}” will be removed from BlackCode, with its stored variables, and from the agents that use it.`, confirmLabel: 'Remove', danger: true });
    if (si) await pedir('mcp:quitar', s.id);
  }

  // ---------- La lista ----------
  const TONOS = { connected: 'success', connecting: 'warning', error: 'danger' };
  const estadoDe = (s) => {
    if (!s.activo) return 'Turned off';
    if (s.estado === 'connected') return `Connected · ${s.tools.length} tool${s.tools.length === 1 ? '' : 's'}${s.cortadas ? ` (${s.cortadas} more are not offered)` : ''}`;
    if (s.estado === 'connecting') return 'Connecting';
    if (s.estado === 'error') return `Could not connect: ${s.error ?? 'unknown error'}`;
    return 'Not connected';
  };
  const dondeDe = (s) => (s.tipo === 'remoto' ? s.url : [s.comando, ...s.args].join(' '));
  const secretosDe = (s) => {
    const nombres = s.tipo === 'remoto' ? s.headers : s.env;
    return nombres.length ? `${s.tipo === 'remoto' ? 'headers' : 'variables'} stored encrypted: ${nombres.join(', ')}` : '';
  };
  const fila = (s) => {
    if (s.id === MCP_VACIO) { const p = h('p', 'dm-memoria-vacia rad-swap'); swapText(p, s.texto); return p; }
    const yo = () => datosApp.mcp().servidores.find((x) => x.id === nodo.dataset.radKey) ?? datosApp.mcp().servidores.find((x) => x.id === s.id);
    const activo = h('input', '', { type: 'checkbox', role: 'switch', 'data-accion': 'mcp-activo' });
    const preguntar = h('input', '', { type: 'checkbox', role: 'switch', 'data-accion': 'mcp-preguntar' });
    const reconectar = h('button', 'rad-iconbutton', { type: 'button', 'data-accion': 'mcp-reconectar', 'aria-label': 'Reconnect', 'data-rad-tip': 'Reconnect' }, icono('recargar'));
    const editar = h('button', 'rad-iconbutton', { type: 'button', 'data-accion': 'mcp-editar', 'aria-label': 'Change', 'data-rad-tip': 'Change' }, icono('lapiz'));
    const borrar = h('button', 'rad-iconbutton', { type: 'button', 'data-accion': 'mcp-quitar', 'aria-label': 'Remove', 'data-rad-tip': 'Remove' }, icono('tacho'));
    const nodo = h('div', 'dm-mcp-fila', { role: 'listitem' },
      h('div', 'dm-mcp-cabeza', {},
        h('div', 'dm-skill-textos', {}, h('span', 'dm-skill-nombre'), h('span', 'dm-mcp-donde rad-mono')),
        reconectar, editar, borrar),
      h('p', 'dm-estado', { role: 'status' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), h('span', 'dm-estado-texto rad-swap')),
      h('div', 'dm-mcp-pliegue', {}, h('div', 'dm-mcp-pliegue-in', {}, h('span', 'dm-mcp-tools rad-mono'))),
      h('div', 'dm-mcp-pliegue', {}, h('div', 'dm-mcp-pliegue-in', {}, h('span', 'dm-memoria-de dm-mcp-secretos'))),
      h('div', 'dm-mcp-interruptores', {},
        h('label', 'rad-switch', {}, activo, h('span', 'rad-switch-track'), 'On'),
        h('label', 'rad-switch', {}, preguntar, h('span', 'rad-switch-track'), 'Ask before each call')));
    activo.addEventListener('change', () => { const x = yo(); if (x) pedir('mcp:ajustar', { id: x.id, activo: activo.checked }); });
    preguntar.addEventListener('change', () => { const x = yo(); if (x) pedir('mcp:ajustar', { id: x.id, preguntar: preguntar.checked }); });
    reconectar.addEventListener('click', () => { const x = yo(); if (x) pedir('mcp:reconectar', x.id); });
    editar.addEventListener('click', () => { const x = yo(); if (x) abrirServidor(x); });
    borrar.addEventListener('click', () => { const x = yo(); if (x) quitar(x); });
    wireControls(nodo);
    ponerFila(nodo, s);
    return nodo;
  };
  const texto = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  // Un renglón que va y viene se despliega; al irse se pliega con lo que decía.
  const pliegue = (el, t) => {
    if (t) texto(el, t);
    const caja = el.closest('.dm-mcp-pliegue');
    caja.toggleAttribute('data-abierto', Boolean(t));
    caja.inert = !t;
  };
  function ponerFila(nodo, s) {
    if (s.id === MCP_VACIO) { swapText(nodo, s.texto); return; }
    nodo.dataset.servidor = s.nombre;
    nodo.dataset.estado = s.activo ? s.estado : 'off';
    texto(nodo.querySelector('.dm-skill-nombre'), s.nombre);
    texto(nodo.querySelector('.dm-mcp-donde'), dondeDe(s));
    const estado = nodo.querySelector('.dm-estado');
    const tono = s.activo ? (TONOS[s.estado] ?? '') : '';
    if (tono) estado.dataset.tono = tono; else delete estado.dataset.tono;
    swapText(estado.querySelector('.dm-estado-texto'), estadoDe(s));
    pliegue(nodo.querySelector('.dm-mcp-tools'), s.activo && s.estado === 'connected' ? s.tools.join(', ') : '');
    pliegue(nodo.querySelector('.dm-mcp-secretos'), secretosDe(s));
    const a = nodo.querySelector('[data-accion="mcp-activo"]');
    if (a.checked !== s.activo) a.checked = s.activo;
    const p = nodo.querySelector('[data-accion="mcp-preguntar"]');
    if (p.checked !== s.preguntar) p.checked = s.preguntar;
    // (se esfuma y guarda su lugar: sacarlo corría los otros dos botones)
    const r = nodo.querySelector('[data-accion="mcp-reconectar"]');
    const sirve = s.activo && s.estado !== 'connecting';
    r.toggleAttribute('data-oculto', !sirve);
    r.inert = !sirve;
    setBusy(nodo, s.activo && s.estado === 'connecting');
  }
  function pintar() {
    const m = datosApp.mcp();
    const orden = [...m.servidores].sort((a, b) => a.nombre.localeCompare(b.nombre));
    reconcile(lista, orden.length ? orden : [{ id: MCP_VACIO, texto: m.disponible ? 'No servers yet.' : 'This build has no MCP support.' }], { key: (s) => s.id, create: fila, update: ponerFila, height: true });
    tarjeta.dataset.servidores = String(orden.length);
    bNuevo.disabled = !m.disponible;
    bPegar.disabled = !m.disponible;
  }
  bNuevo.addEventListener('click', () => abrirServidor());
  bPegar.addEventListener('click', () => abrirPegar());
  pintar();
  datosApp.on('mcp', pintar);
  return tarjeta;
}

// ---------- El modal ----------
// Settings es un modal que flota sobre la vista en la que uno esté, con las
// pestañas a la izquierda (la forma del de Umbra): era una página larga, y
// llegar a la voz o al About era scrollear todo. Se arma una vez y se reusa:
// las tarjetas escuchan los datos de la app, y armarlas de nuevo en cada
// apertura dejaría sus oyentes colgados.
//
// Las siete pestañas están siempre en el modal, apiladas en una misma celda;
// la que no se ve queda oculta e inerte. Al cambiar van en orden: la vieja se
// va del todo y recién ahí entra la nueva. No es un fundido con la vieja
// tapando porque el modal es de vidrio: su fondo no tapa nada, y dos pestañas
// a medio ver en el mismo lugar se leen una encima de la otra.
// Telegram: hablarle a un agente desde Telegram, con un bot propio
// (main/telegram.cjs). El token lo guarda cifrado el proceso principal y no
// vuelve a la interfaz; la cuenta que puede usarlo se vincula desde acá, con
// quien le escribió al bot. Apagado de fábrica.
function describirTelegram(v) {
  const bot = v.bot?.usuario ? `@${v.bot.usuario}` : 'the bot';
  if (!v.activo) return { tono: 'idle', texto: 'Off: the bot does not answer.' };
  if (!v.hayToken) return { tono: 'warning', texto: 'Paste the bot’s token below to connect it.' };
  if (v.conexion === 'connected') return { tono: 'success', texto: v.dueno ? `Connected as ${bot}.` : `Connected as ${bot}. Link your account below.` };
  if (v.conexion === 'error') return { tono: 'danger', texto: v.error || 'The connection failed.' };
  if (v.error) return { tono: 'warning', texto: `${v.error} Trying again…` };
  return { tono: 'idle', texto: `Connecting to ${bot}…` };
}
const quienEs = (x) => `${x.nombre || 'Someone'}${x.usuario ? ` (@${x.usuario})` : ''}`;
function tarjetaTelegram() {
  const activa = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'telegram-activa' });
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status', 'data-estado': 'telegram' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), texto);

  const textoToken = h('span', 'dm-estado-texto rad-swap');
  const estadoToken = h('p', 'dm-estado', { role: 'status', 'data-estado': 'telegram-token' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoToken);
  const campo = h('input', 'rad-input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: '123456789:AA…', 'data-campo': 'telegram-token' });
  const cajaToken = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Paste the bot’s token'), campo,
    h('span', 'rad-field-hint', {}, 'In Telegram, talk to @BotFather, send /newbot and follow the steps: it gives you the token. It is checked with Telegram, stored encrypted on this PC and never shown again.'));
  const guardar = h('button', 'rad-button', { type: 'submit', 'data-variant': 'primary', 'data-accion': 'telegram-guardar-token' }, 'Save');
  const quitar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'telegram-quitar-token' }, 'Remove token');
  const form = h('form', 'dm-llave', {}, cajaToken, h('div', 'dm-llave-acciones', {}, quitar, guardar));

  const textoDueno = h('span', 'dm-estado-texto rad-swap');
  const estadoDueno = h('p', 'dm-estado', { role: 'status', 'data-estado': 'telegram-dueno' }, h('i', 'dm-estado-punto', { 'aria-hidden': 'true' }), textoDueno);
  const soyYo = h('button', 'rad-button', { type: 'button', 'data-variant': 'primary', 'data-accion': 'telegram-vincular' }, 'This is me');
  const desvincular = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'telegram-desvincular' }, 'Unlink');

  const huecoAgente = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-telegram-rotulo-agente' }, 'Agent'));
  const pistaAgente = h('span', 'rad-field-hint', {}, 'Who answers. Everything goes to one Telegram chat of that agent, in Channels, until you send /new in Telegram.');
  huecoAgente.append(pistaAgente);
  const actua = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'telegram-actua' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap');
  const conVoz = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'telegram-voz' });

  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'telegram' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Telegram'),
    h('p', 'dm-tarjeta-instr', {}, 'Talk to an agent from Telegram, through a bot of your own. BlackCode reads the bot’s messages from this PC, with no server and no open port, so the bot answers while BlackCode is running (in the tray is enough). Only the account you link can use it: anyone else gets no answer.'),
    h('label', 'rad-switch', {}, activa, h('span', 'rad-switch-track'), 'Connect the bot'),
    estado,
    estadoToken, form,
    h('h3', 'dm-subtarjeta-nombre', {}, 'Your account'),
    h('div', 'dm-voz-whisper', {}, estadoDueno, desvincular, soyYo),
    huecoAgente,
    h('label', 'rad-switch', {}, actua, h('span', 'rad-switch-track'), 'Let Telegram act'),
    nota,
    h('label', 'rad-switch', {}, conVoz, h('span', 'rad-switch-track'), 'Answer voice messages with voice'),
    h('p', 'dm-tarjeta-instr', {}, 'A voice message is turned into text the way chosen in Voice (Whisper or Scribe), and the answer comes back as a voice message with the voice chosen in Voice. Both need ffmpeg in the PATH.'));
  wireControls(tarjeta);

  let v = null;
  let selAgente = null;
  const agenteDe = () => datosApp.agente(v?.agente) ?? datosApp.listaAgentes()[0];
  const guardarT = async (cambio) => {
    const r = await window.rad.invoke('telegram:guardar', cambio).catch(() => ({ ok: false, error: 'It could not be saved.' }));
    if (!r?.ok) toast({ text: r?.error ?? 'It could not be saved.', kind: 'danger' });
  };
  const armarAgente = () => {
    selAgente?.close();
    selAgente?.el.remove();
    selAgente = createSelect({
      options: datosApp.listaAgentes().map((a) => ({ value: a.id, label: a.nombre })),
      value: agenteDe()?.id ?? '',
      onChange: (id) => guardarT({ agente: id }),
    });
    selAgente.el.setAttribute('aria-labelledby', 'dm-telegram-rotulo-agente');
    selAgente.el.dataset.campo = 'telegram-agente';
    huecoAgente.insertBefore(selAgente.el, pistaAgente);
  };
  const poner = (nuevo) => {
    if (nuevo && typeof nuevo === 'object') v = nuevo;
    if (!v) return;
    activa.checked = v.activo;
    actua.checked = v.actua;
    conVoz.checked = v.conVoz;
    const d = describirTelegram(v);
    estado.dataset.tono = d.tono;
    swapText(texto, d.texto);
    estadoToken.dataset.tono = v.hayToken ? 'success' : 'idle';
    swapText(textoToken, !v.cifrado ? 'Windows encryption is not available, so a token cannot be saved.' : v.hayToken ? `A token${v.bot?.usuario ? ` for @${v.bot.usuario}` : ''} is saved and encrypted on this PC.` : 'No token saved.');
    quitar.disabled = !v.hayToken;
    // la cuenta: vinculada, alguien que escribió y espera, o nadie todavía
    const bot = v.bot?.usuario ? `@${v.bot.usuario}` : 'the bot';
    estadoDueno.dataset.tono = v.dueno ? 'success' : v.candidato ? 'warning' : 'idle';
    swapText(textoDueno, v.dueno ? `Linked to ${quienEs(v.dueno)}. Only this account can use the bot.`
      : v.candidato ? `${quienEs(v.candidato)} wrote to ${bot}. If that is you, link it.`
      : v.hayToken ? `Not linked. Send any message to ${bot} from your Telegram, and it shows up here.` : 'Not linked.');
    // (los dos botones quedan siempre en su lugar: se apagan, no aparecen de golpe)
    soyYo.disabled = !v.candidato || Boolean(v.dueno);
    desvincular.disabled = !v.dueno;
    swapText(nota, v.actua
      ? 'What you write runs like a chat in automatic mode: tools run without asking. Scheduling a task, and the MCP servers set to ask, still ask, with buttons in Telegram.'
      : 'What you write runs like a chat in manual mode: a tool that needs permission sends you a message with Allow and Deny buttons, and waits. You can also answer it on the PC.');
    if (selAgente && selAgente.value !== (agenteDe()?.id ?? '')) selAgente.value = agenteDe()?.id ?? '';
    tarjeta.dataset.activa = v.activo ? 'si' : 'no';
    tarjeta.dataset.conexion = v.conexion ?? 'off';
    tarjeta.dataset.token = v.hayToken ? 'si' : 'no';
    tarjeta.dataset.dueno = v.dueno ? 'si' : v.candidato ? 'candidato' : 'no';
    setBusy(tarjeta, v.activo && v.hayToken && v.conexion === 'connecting' && !v.error);
  };
  activa.addEventListener('change', () => {
    // (al prenderlo queda anotado a qué agente le habla: el que se ve elegido)
    const sinElegir = activa.checked && !datosApp.agente(v?.agente);
    guardarT({ activo: activa.checked, ...(sinElegir ? { agente: agenteDe()?.id ?? '' } : {}) });
  });
  actua.addEventListener('change', async () => {
    const quiere = actua.checked;
    if (quiere) {
      const si = await confirm({ title: 'Let Telegram act without asking?', text: 'What you write to the bot will run tools on this PC without a permission card, terminal commands included. A command can delete or change files with no way back.', confirmLabel: 'Let Telegram act' });
      if (!si) { actua.checked = false; return; }
    }
    guardarT({ actua: quiere });
  });
  conVoz.addEventListener('change', () => guardarT({ conVoz: conVoz.checked }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!campo.value.trim()) { setFieldError(cajaToken, 'Paste the token here.'); campo.focus(); return; }
    guardar.disabled = true;
    const r = await window.rad.invoke('telegram:token', campo.value).catch(() => ({ ok: false, error: 'It could not be saved.' }));
    guardar.disabled = false;
    if (!r?.ok) { setFieldError(cajaToken, r?.error ?? 'It could not be saved.'); campo.focus(); return; }
    setFieldError(cajaToken, null);
    campo.value = '';
    toast({ text: r.bot?.usuario ? `Token saved: @${r.bot.usuario}` : 'Token saved', kind: 'success' });
  });
  campo.addEventListener('input', () => { if (cajaToken.hasAttribute('data-invalid')) setFieldError(cajaToken, null); });
  quitar.addEventListener('click', async () => {
    const si = await confirm({ title: 'Remove the bot’s token?', text: 'The bot stops answering, and your account is unlinked. To use it again, paste the token and link your account again.', confirmLabel: 'Remove', danger: true });
    if (!si) return;
    await window.rad.invoke('telegram:token', null);
    toast({ text: 'Token removed' });
  });
  soyYo.addEventListener('click', async () => {
    const r = await window.rad.invoke('telegram:vincular', { id: v?.candidato?.id }).catch(() => ({ ok: false }));
    toast(r?.ok ? { text: 'Linked. Write to the bot from Telegram.', kind: 'success' } : { text: r?.error ?? 'It could not be linked.', kind: 'warning' });
  });
  desvincular.addEventListener('click', async () => {
    const si = await confirm({ title: 'Unlink your account?', text: 'The bot stops answering you. Send it a message again to link it.', confirmLabel: 'Unlink' });
    if (!si) return;
    await window.rad.invoke('telegram:desvincular');
  });
  armarAgente();
  window.rad.on('telegram:evento', poner);
  window.rad.invoke('telegram:estado').then(poner).catch(() => {});
  datosApp.on('agentes', () => { armarAgente(); poner(); });
  return tarjeta;
}

// El enlace con el BlackCode de otra PC (main/enlace.cjs): que el agente de una
// le encargue algo al de la otra. Dos mitades: esta PC recibe (un agente de acá
// contesta) o esta PC pide (se pega el código de la otra). La clave la guarda
// cifrada el proceso principal y esta tarjeta nunca la ve: «Copy code» la pone
// en el portapapeles desde allá. Las dos, apagadas de fábrica.
function tarjetaEnlace() {
  const punto = () => h('i', 'dm-estado-punto', { 'aria-hidden': 'true' });
  // ---------- Recibir ----------
  const activa = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'enlace' });
  const texto = h('span', 'dm-estado-texto rad-swap');
  const estado = h('p', 'dm-estado', { role: 'status', 'data-estado': 'enlace' }, punto(), texto);
  const huecoAgente = h('div', 'rad-field', {}, h('span', 'rad-field-label', { id: 'dm-enlace-rotulo-agente' }, 'Agent'));
  const pistaAgente = h('span', 'rad-field-hint', {}, 'Who answers on this PC. The code only lets the other PC talk to this agent: not read your chats, notes or memory. The conversation stays in its Channels, under Agents.');
  huecoAgente.append(pistaAgente);
  const actua = h('input', '', { type: 'checkbox', role: 'switch', 'data-campo': 'enlace-actua' });
  const nota = h('p', 'dm-tarjeta-instr rad-swap', { 'data-estado': 'enlace-nivel' });
  const copiar = h('button', 'rad-button', { type: 'button', 'data-variant': 'primary', 'data-accion': 'enlace-copiar' }, 'Copy code');
  const nueva = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'enlace-nueva' }, 'New code');
  // ---------- Pedir ----------
  const textoR = h('span', 'dm-estado-texto rad-swap');
  const estadoR = h('p', 'dm-estado', { role: 'status', 'data-estado': 'enlace-remoto' }, punto(), textoR);
  const campo = h('input', 'rad-input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'bc1…', 'data-campo': 'enlace-codigo' });
  const caja = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, 'Paste the other PC’s code'), campo,
    h('span', 'rad-field-hint', {}, 'It is stored encrypted on this PC and never shown again. Then turn on Other agents in the tools of the agent that will do the asking.'));
  const conectar = h('button', 'rad-button', { type: 'submit', 'data-variant': 'primary', 'data-accion': 'enlace-conectar' }, 'Connect');
  const probar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'enlace-probar' }, 'Check');
  const olvidar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'enlace-olvidar' }, 'Disconnect');
  const form = h('form', 'dm-llave', {}, caja, h('div', 'dm-llave-acciones', {}, olvidar, probar, conectar));

  const tarjeta = h('section', 'dm-tarjeta', { 'data-tarjeta': 'enlace' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Other agents'),
    h('p', 'dm-tarjeta-instr', {}, 'An agent on one of your PCs can ask an agent on another one to do something there, and gets its answer back. Both PCs need BlackCode running (in the tray is enough) and Tailscale.'),
    h('h3', 'dm-subtarjeta-nombre', {}, 'Answer on this PC'),
    h('label', 'rad-switch', {}, activa, h('span', 'rad-switch-track'), 'Let an agent on another PC ask one here'),
    estado, huecoAgente,
    h('label', 'rad-switch', {}, actua, h('span', 'rad-switch-track'), 'Let it act without asking'),
    nota,
    h('div', 'dm-voz-whisper', {}, copiar, nueva),
    h('h3', 'dm-subtarjeta-nombre', {}, 'Ask another PC'),
    estadoR, form);
  wireControls(tarjeta);

  let v = null;
  let selAgente = null;
  const guardar = async (cambio) => {
    try { poner(await window.rad.invoke('enlace:poner', cambio)); }
    catch (err) { toast({ text: String(err?.message ?? err), kind: 'danger' }); poner(); }
  };
  const elegido = () => datosApp.agente(v?.agente)?.id ?? '';
  const armarAgente = () => {
    selAgente?.close();
    selAgente?.el.remove();
    selAgente = createSelect({
      options: [...(elegido() ? [] : [{ value: '', label: 'Choose an agent' }]), ...datosApp.listaAgentes().map((a) => ({ value: a.id, label: a.nombre }))],
      value: elegido(),
      onChange: (id) => { if (id) guardar({ agente: id }); },
    });
    selAgente.el.setAttribute('aria-labelledby', 'dm-enlace-rotulo-agente');
    selAgente.el.dataset.campo = 'enlace-agente';
    selAgente.el.dataset.elegido = elegido();
    huecoAgente.insertBefore(selAgente.el, pistaAgente);
  };
  const poner = (nuevo) => {
    if (nuevo && typeof nuevo === 'object') v = nuevo;
    if (!v) return;
    activa.checked = v.activo;
    actua.checked = v.nivel === 'allow';
    if (!selAgente || selAgente.el.dataset.elegido !== elegido()) armarAgente();
    const quien = datosApp.agente(v.agente)?.nombre ?? '';
    let tono = 'idle';
    let dice = 'Off: no other PC can ask an agent here.';
    if (v.activo && v.error) { tono = 'danger'; dice = v.error; }
    else if (v.activo && !quien) { tono = 'warning'; dice = 'Choose who answers.'; }
    else if (v.activo && !v.tailscale?.length) { tono = 'warning'; dice = 'Tailscale is not connected on this PC.'; }
    else if (v.activo && v.ocupado) { tono = 'success'; dice = `${quien} is working on something for ${v.ocupado.de}.`; }
    else if (v.activo && v.escuchando) { tono = 'success'; dice = `Ready: ${quien} answers on port ${v.puerto}.`; }
    else if (v.activo) dice = 'Starting…';
    estado.dataset.tono = tono;
    swapText(texto, dice);
    swapText(nota, v.nivel === 'allow'
      ? 'Its tools run without asking, terminal commands included, and a command can delete files. Sending something to the Recycle Bin, uploading a file, generating images, scheduling tasks and touching credentials still ask.'
      : 'Reading runs on its own. Anything else asks you first, with a card on the PC that asked and on this one: answer either.');
    copiar.disabled = !v.conClave || !v.activo;
    nueva.disabled = !v.conClave;
    const r = v.remoto;
    estadoR.dataset.tono = r ? 'success' : 'idle';
    swapText(textoR, r ? `Connected to ${r.agente} on ${r.equipo}.` : 'No other PC connected.');
    probar.disabled = !r;
    olvidar.disabled = !r;
    tarjeta.dataset.enlace = v.activo ? (v.escuchando ? 'escuchando' : 'prendido') : 'apagado';
    tarjeta.dataset.remoto = r ? 'si' : 'no';
  };
  activa.addEventListener('change', () => {
    // (al prenderlo sin nadie elegido, contesta el primero de la lista: se ve y se cambia ahí mismo)
    guardar({ activo: activa.checked, ...(activa.checked && !elegido() ? { agente: datosApp.listaAgentes()[0]?.id ?? '' } : {}) });
  });
  actua.addEventListener('change', async () => {
    const quiere = actua.checked;
    if (quiere) {
      const si = await confirm({ title: 'Let it act without asking?', text: 'What another PC’s agent asks for runs here without a permission card, terminal commands included. A command can delete or change files with no way back.', confirmLabel: 'Let it act' });
      if (!si) { poner(); return; }
    }
    guardar({ nivel: quiere ? 'allow' : 'ask' });
  });
  copiar.addEventListener('click', async () => {
    const r = await window.rad.invoke('enlace:copiar').catch((err) => ({ ok: false, error: String(err?.message ?? err) }));
    toast(r?.ok ? { text: 'Code copied. Paste it on the other PC: it leaves the clipboard in a minute.', kind: 'success' } : { text: r?.error ?? 'It could not be copied.', kind: 'warning' });
  });
  nueva.addEventListener('click', async () => {
    const si = await confirm({ title: 'Make a new code?', text: 'The PC using the current code is disconnected and needs the new one.', confirmLabel: 'New code' });
    if (!si) return;
    try { poner(await window.rad.invoke('enlace:generar')); toast({ text: 'New code ready. Copy it to the other PC.', kind: 'success' }); }
    catch (err) { toast({ text: String(err?.message ?? err), kind: 'danger' }); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!campo.value.trim()) { setFieldError(caja, 'Paste the code here.'); campo.focus(); return; }
    conectar.disabled = true;
    const r = await window.rad.invoke('enlace:conectar', campo.value).catch(() => ({ ok: false, error: 'It could not connect.' }));
    conectar.disabled = false;
    if (!r?.ok) { setFieldError(caja, r?.error ?? 'It could not connect.'); campo.focus(); return; }
    setFieldError(caja, null);
    campo.value = '';
    toast({ text: `Connected to ${r.remoto.agente} on ${r.remoto.equipo}`, kind: 'success' });
  });
  campo.addEventListener('input', () => { if (caja.hasAttribute('data-invalid')) setFieldError(caja, null); });
  probar.addEventListener('click', async () => {
    probar.disabled = true;
    const r = await window.rad.invoke('enlace:probar').catch(() => ({ ok: false }));
    poner();
    toast(r?.ok ? { text: `${r.remoto.agente} is there, on ${r.remoto.equipo} (BlackCode ${r.remoto.version}).`, kind: 'success' } : { text: r?.error ?? 'It did not answer.', kind: 'warning' });
  });
  olvidar.addEventListener('click', async () => {
    const si = await confirm({ title: 'Disconnect the other PC?', text: 'Your agents can’t ask it for anything until you paste its code again.', confirmLabel: 'Disconnect' });
    if (si) poner(await window.rad.invoke('enlace:olvidar'));
  });
  window.rad.on('enlace:estado', poner);
  window.rad.invoke('enlace:estado').then(poner).catch(() => {});
  datosApp.on('agentes', () => { armarAgente(); poner(); });
  armarAgente();
  return tarjeta;
}

// La piel y las fuentes (Settings › Appearance): el panel lo trae el núcleo
// (/@core/appearance.js). Aplicar reabre la app; si un agente está contestando,
// una tarea corre o hay una conversación de voz abierta, primero pregunta.
function tarjetaApariencia() {
  const tarjeta = h('section', 'dm-tarjeta dm-apariencia', { 'data-tarjeta': 'apariencia' },
    h('h2', 'dm-tarjeta-nombre', {}, 'Appearance'),
    h('p', 'dm-tarjeta-instr', {}, 'The skin dresses the whole app: surfaces, accent, shapes and motion. The fonts are for the interface and for code and data.'),
    appearancePanel({ beforeApply: confirmarReabrir }));
  return tarjeta;
}

async function confirmarReabrir() {
  const tarea = await window.rad.invoke('tareas:leer').then((e) => e?.corriendo ?? null).catch(() => null);
  const voz = document.querySelector('.dm-isla') !== null;
  if (!datosApp.algunoRespondiendo() && !tarea && !voz) return true;
  const que = datosApp.algunoRespondiendo() ? 'An agent is still answering' : tarea ? 'A scheduled task is running' : 'A voice conversation is open';
  return confirm({
    title: 'Reopen now?',
    text: `${que}. Reopening to apply the appearance stops it.`,
    confirmLabel: 'Reopen',
    danger: true,
  });
}

export const PESTANAS = [
  { id: 'general', nombre: 'General', icono: 'ajustes' },
  // (la piel y las fuentes: el panel del núcleo, core 0.31.0)
  { id: 'appearance', nombre: 'Appearance', icono: 'gota' },
  { id: 'providers', nombre: 'Providers', icono: 'llave' },
  { id: 'tools', nombre: 'Tools', icono: 'tool' },
  { id: 'images', nombre: 'Images', icono: 'varita' },
  { id: 'integrations', nombre: 'Integrations', icono: 'enchufe' },
  { id: 'voice', nombre: 'Voice', icono: 'onda' },
  // (las llamadas, separadas de la voz: Fran lo pidió el 29/11/2026 y la eligió en su maqueta)
  { id: 'calls', nombre: 'Calls', icono: 'llamada' },
  { id: 'about', nombre: 'About', icono: 'info' },
];
const esPestana = (id) => PESTANAS.some((p) => p.id === id);

let armado = null;  // lo de adentro del modal: se arma una vez
// Dónde queda lo de adentro mientras el modal está cerrado: en el documento,
// oculto. Suelto no puede quedar: las tarjetas se siguen poniendo al día con
// los datos de la app (una llave que se comprueba, un servidor que conecta), y
// lo que miden o animan necesita estar en el documento.
let guardado = null;
let abierto = null; // el modal, mientras está abierto

function armar() {
  const laVoz = tarjetaVoz();
  const tarjetas = {
    general: [tarjetaNombre(), tarjetaCarpeta(), tarjetaGlosario(), tarjetaTitulos(), tarjetaFondo()],
    appearance: [tarjetaApariencia()],
    providers: PROVEEDORES.map((p) => tarjetaLlave(p)),
    tools: [tarjetaTools(), tarjetaBusqueda(), tarjetaSubagentes()],
    images: [tarjetaImagenes()],
    integrations: [tarjetaMcp(), tarjetaMovil(), tarjetaEnlace(), tarjetaTelegram()],
    voice: [laVoz],
    calls: [tarjetaLlamada(), tarjetaLlamadaActua()],
    about: [tarjetaAcerca()],
  };

  const nav = h('nav', 'dm-ajustes-nav', { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings' },
    h('div', 'dm-ajustes-nav-titulo', {}, 'Settings'));
  const titulo = h('span', 'rad-swap');
  const bCerrar = h('button', 'rad-iconbutton dm-ajustes-cerrar', { type: 'button', 'aria-label': 'Close', 'data-accion': 'cerrar-ajustes', 'data-rad-tip': 'Close', 'data-rad-tip-key': 'Esc', 'data-rad-tip-side': 'bottom' }, icono('cerrar'));
  const celda = h('div', 'dm-ajustes-celda');
  const raiz = h('div', 'dm-ajustes', {},
    nav,
    h('div', 'dm-ajustes-cuerpo', {},
      h('header', 'dm-ajustes-cabeza', {}, h('h2', 'dm-ajustes-titulo', {}, titulo), bCerrar),
      celda));

  const partes = new Map();
  for (const p of PESTANAS) {
    const boton = h('button', 'dm-ajustes-tab', { type: 'button', role: 'tab', id: `dm-ajustes-tab-${p.id}`, 'data-tab': p.id, 'aria-selected': 'false', 'aria-controls': `dm-ajustes-panel-${p.id}`, tabindex: '-1' },
      icono(p.icono), h('span', '', {}, p.nombre));
    // (`rad-scroll`: lo que el scroll recorta se esfuma, arriba debajo del
    // título, que no lleva línea, y abajo contra el borde del modal, como en
    // el canvas. Fran lo pidió así: el borde no alcanza, cortado se ve mal.)
    const panel = h('div', 'dm-ajustes-panel rad-scroll', { role: 'tabpanel', id: `dm-ajustes-panel-${p.id}`, 'data-tab': p.id, 'aria-labelledby': `dm-ajustes-tab-${p.id}` },
      h('div', 'dm-ajustes-pila', {}, ...tarjetas[p.id]));
    panel.inert = true;
    wireScroll(panel);
    boton.addEventListener('click', () => mostrar(p.id));
    nav.append(boton);
    celda.append(panel);
    partes.set(p.id, { boton, panel });
  }
  // Flechas arriba y abajo recorren las pestañas (y las muestran).
  nav.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const i = PESTANAS.findIndex((p) => p.id === actual);
    const n = PESTANAS.length;
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    e.preventDefault();
    mostrar(PESTANAS[j].id);
    partes.get(PESTANAS[j].id).boton.focus();
  });

  let actual = '';
  function mostrar(id, { animar = true } = {}) {
    if (!esPestana(id) || id === actual) return;
    const sale = partes.get(actual)?.panel ?? null;
    // una llave que se estaba mostrando se tapa cuando ya no se ve su pestaña
    // (después de que su panel terminó de fundirse, para que no cambie a la vista)
    if (sale && animar && abierto) setTimeout(() => taparLlaves({ salvoLaQueSeVe: true }), ms('dur-fast') + SAFETY_MS);
    else taparLlaves({ salvoLaQueSeVe: true });
    actual = id;
    for (const [k, { boton, panel }] of partes) {
      const es = k === id;
      boton.setAttribute('aria-selected', String(es));
      boton.setAttribute('tabindex', es ? '0' : '-1');
      boton.toggleAttribute('data-autofocus', es);
      panel.toggleAttribute('data-activa', es);
      panel.inert = !es;
    }
    const entra = partes.get(id).panel;
    const nombre = PESTANAS.find((p) => p.id === id).nombre;
    if (sale && animar && abierto) {
      // Cada una arranca desde lo que se ve ahora: con dos cambios seguidos,
      // la que se iba puede estar volviendo, y la que entraba, yéndose.
      const volvia = entra.hasAttribute('data-saliendo');
      const desdeE = volvia ? opacityNow(entra) : 0;
      const desdeS = opacityNow(sale);
      cancelAll(entra);
      cancelAll(sale);
      entra.removeAttribute('data-saliendo');
      if (!volvia) entra.scrollTop = 0;
      sale.setAttribute('data-saliendo', '');
      const fuera = ms('dur-fast') * desdeS;
      const dentro = ms('dur-base');
      const a = sale.animate([{ opacity: desdeS }, { opacity: 0 }], { duration: fuera, easing: token('ease-in-out'), fill: 'forwards' });
      let ya = false;
      // (si mientras tanto volvió a ser la que se ve, ya la soltó el cambio siguiente)
      const fin = () => { if (ya) return; ya = true; if (sale !== partes.get(actual).panel) { sale.removeAttribute('data-saliendo'); a.cancel(); } };
      a.finished.then(fin, fin);
      setTimeout(fin, fuera + SAFETY_MS);
      const e = entra.animate([{ opacity: desdeE }, { opacity: 1 }], { duration: dentro, delay: volvia ? 0 : fuera, easing: token('ease-out'), fill: 'backwards' });
      // (una ventana tapada no avanza sus animaciones: pasado el plazo, queda entera igual)
      setTimeout(() => { if (e.playState !== 'finished' && e.playState !== 'idle') e.finish(); }, (volvia ? 0 : fuera) + dentro + SAFETY_MS);
      swapText(titulo, nombre);
    } else {
      for (const { panel } of partes.values()) { cancelAll(panel); panel.removeAttribute('data-saliendo'); }
      entra.scrollTop = 0;
      // (el primer llenado, o un cambio con el modal cerrado: sin relevo)
      titulo.replaceChildren();
      swapText(titulo, nombre);
    }
    raiz.dataset.tab = id;
    datosApp.ponerPestanaAjustes(id);
  }

  // Al abrir Settings se le pregunta a la API por cada llave guardada. Lo que
  // ya contestó (la acepta o la rechaza) no se vuelve a preguntar; lo que no
  // se pudo comprobar, sí.
  // (y Funnel: la tarjeta de Calls decía «Public at» con Funnel apagado por fuera)
  const comprobarTodas = () => { for (const p of PROVEEDORES) llave.comprobar(p.id); laVoz.preguntar(); window.rad.invoke('telefono:mirar-funnel').catch(() => {}); };
  guardado = h('div', 'dm-ajustes-guardado', { hidden: true, 'aria-hidden': 'true' }, raiz);
  guardado.inert = true;
  document.body.append(guardado);
  return { raiz, mostrar, comprobarTodas, bCerrar, actual: () => actual };
}

/** Arma Settings de antemano, oculto (la app lo llama al quedar ociosa después
 *  de arrancar). Armado recién al abrir, sus tarjetas cargaban sus valores
 *  mientras el modal entraba: un switch corría solo, los puntos pasaban de
 *  gris a verde y un renglón mostraba dos textos (auditoría del 30/11/2026).
 *  Así la primera vez se abre con todo asentado, como las demás. */
export function prepararAjustes() {
  armado ??= armar();
}

/** Cierra Settings, si está abierto (la app lo llama cuando algo lleva a una vista). */
export function cerrarAjustes() {
  abierto?.close('dismiss');
}

/** Abre Settings (o, si ya está abierto, lo deja como está). Con `pestana`,
 *  en esa; sin ella, en la que quedó la última vez. Devuelve el modal. */
export function abrirAjustes(pestana = '') {
  const a = (armado ??= armar());
  if (abierto) {
    if (esPestana(pestana)) a.mostrar(pestana);
    return abierto;
  }
  const guardada = datosApp.pestanaAjustes();
  a.mostrar(esPestana(pestana) ? pestana : esPestana(guardada) ? guardada : PESTANAS[0].id, { animar: false });
  const m = openModal({ body: a.raiz, className: 'dm-ajustes-modal', label: 'Settings' });
  abierto = m;
  a.bCerrar.onclick = () => m.close('dismiss');
  m.closed.then(() => { if (abierto === m) abierto = null; });
  // cuando terminó de irse: lo de adentro vuelve a su lugar (salvo que ya esté en otro modal, reabierto mientras este se iba)
  m.removed.then(() => { taparLlaves(); if (!a.raiz.isConnected) guardado.append(a.raiz); });
  a.comprobarTodas();
  // (el saldo de OpenRouter pudo cambiar: cada turno gasta)
  for (const d of a.raiz.querySelectorAll('.dm-or')) d.dispatchEvent(new Event('dm-ajustes-abiertos'));
  // (el archivo pudo cambiar mientras Settings estaba cerrado)
  refrescarGlosario();
  return m;
}
