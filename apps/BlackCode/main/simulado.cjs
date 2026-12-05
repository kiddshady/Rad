'use strict';

// Un proveedor de mentira, para el humo y las capturas: contesta en streaming
// sin tocar la red ni gastar un token. Se elige con BLACKCODE_PROVEEDOR=simulado.
//
// La respuesta trae de todo lo que el chat tiene que saber pintar (títulos,
// negrita, lista, código, tabla) y repite lo que le llegó (proveedor, modelo,
// cuántas instrucciones, cuántos mensajes, el último del usuario): así el humo
// comprueba que el pedido viajó entero, no solo que algo contestó.

const hora = require('./hora.cjs');

const TROZO = 9;      // caracteres por entrega
const PAUSA_MS = 22;  // entre entrega y entrega
const PENSAR_MS = 180;

// Los modelos de Venice de mentira: con el simulado no se le pide la lista a
// nadie. Los ids son de los que Venice tenía en noviembre de 2026.
const VENICE = {
  lista: [
    // Uno de nombre largo: es el que se salía del select y tapaba el chevron.
    { id: 'deepseek-v4-1-flash-1017-uncensored', nombre: 'DeepSeek V4.1 Flash 1017 Uncensored', nota: 'private, no retention · 1M context' },
    { id: 'zai-org-glm-5-2', nombre: 'GLM 5.2', nota: 'private, no retention · 1M context' },
    { id: 'grok-4-7', nombre: 'Grok 4.7', nota: 'private, no retention · 500k context' },
    { id: 'kimi-k3', nombre: 'Kimi K3', nota: 'private, no retention · 1M context' },
    // uno que no acepta tools, como varios de los de verdad
    { id: 'venice-uncensored-1-2', nombre: 'Venice Uncensored 1.2', nota: 'private, no retention · 128k context', tools: false },
  ],
  inicial: 'grok-4-7',
};

// Los de OpenRouter de mentira: más de 30, para que el selector tenga que
// esconder el resto detrás de «Show all». Los primeros son de los que
// OpenRouter tenía en diciembre de 2026; el resto, de relleno. Las notas
// salen de openrouter.notaDe, como las de verdad.
const OPENROUTER = (() => {
  const { notaDe } = require('./openrouter.cjs');
  const DIA = 86400;
  const HOY = 1796200000;
  const base = [
    { id: 'z-ai/glm-5.4', nombre: 'GLM 5.4', fab: 'Z.ai', tools: true, vision: true, entrada: 1.4, salida: 4.4, contexto: 1048576 },
    { id: 'z-ai/glm-5.3', nombre: 'GLM 5.3', fab: 'Z.ai', tools: true, vision: false, entrada: 0.6, salida: 2.2, contexto: 204800 },
    { id: 'deepseek/deepseek-v4.1', nombre: 'DeepSeek V4.1', fab: 'DeepSeek', tools: true, vision: false, entrada: 0.27, salida: 1.1, contexto: 1048576 },
    { id: 'qwen/qwen4-max', nombre: 'Qwen4 Max', fab: 'Qwen', tools: true, vision: true, entrada: 1.2, salida: 6, contexto: 262144 },
    { id: 'google/gemini-3.5-pro', nombre: 'Gemini 3.5 Pro', fab: 'Google', tools: true, vision: true, entrada: 2.5, salida: 15, contexto: 2097152 },
    // uno gratis, uno que no acepta tools y uno de precio variable (un enrutador)
    { id: 'recursive/flint-v1.1:free', nombre: 'Flint 1.1 (free)', fab: 'Recursive', tools: true, vision: false, entrada: 0, salida: 0, contexto: 262144, gratis: true },
    { id: 'sao10k/l4-lunaris', nombre: 'Llama 4 Lunaris', fab: 'Sao10K', tools: false, vision: false, entrada: 0.05, salida: 0.08, contexto: 131072 },
    { id: 'openrouter/auto', nombre: 'Auto Router', fab: 'OpenRouter', tools: true, vision: true, entrada: null, salida: null, contexto: 2000000 },
  ];
  const relleno = Array.from({ length: 34 }, (_, i) => ({
    id: `relleno/modelo-${String(i + 1).padStart(2, '0')}`, nombre: `Filler ${i + 1}`, fab: i % 2 ? 'Mistral' : 'Cohere',
    tools: i % 5 !== 0, vision: i % 3 === 0, entrada: Math.round((0.1 + i * 0.37) * 100) / 100, salida: Math.round((0.3 + i * 1.1) * 100) / 100, contexto: 131072,
  }));
  const lista = [...base, ...relleno].map((m, i) => {
    const modelo = { gratis: false, ...m, creado: HOY - i * DIA };
    return { ...modelo, nota: notaDe(modelo) };
  });
  return { lista, inicial: 'z-ai/glm-5.4' };
})();

// Los de Ollama Cloud de mentira: unos pocos, con ids como los que la nube de
// Ollama tenía en diciembre de 2026. Las notas salen de ollama.notaDe.
const OLLAMA = (() => {
  const { notaDe } = require('./ollama.cjs');
  const DIA = 86400000;
  const HOY = 1796200000000;
  const base = [
    { id: 'glm-5.4', tools: true, vision: true, piensa: true, razona: ['low', 'high', 'max'], contexto: 1048576 },
    { id: 'kimi-k3.1-pro', tools: true, vision: true, piensa: true, razona: [false, 'low', 'medium', 'high', 'max'], contexto: 262144 },
    { id: 'deepseek-v4.1-flash', tools: true, vision: false, piensa: true, razona: [false, 'low', 'high', 'max'], contexto: 1048576 },
    { id: 'minimax-m3', tools: true, vision: false, piensa: true, razona: [false, true], contexto: 512000 },
    { id: 'gpt-oss:120b', tools: true, vision: false, piensa: true, razona: ['low', 'medium', 'high'], contexto: 131072 },
    // uno que no acepta tools
    { id: 'gemma4:31b', tools: false, vision: true, piensa: true, razona: [false, true], contexto: 262144 },
  ];
  const lista = base.map((m, i) => {
    const modelo = { ...m, nombre: m.id, creado: HOY - i * DIA };
    return { ...modelo, nota: notaDe(modelo) };
  });
  return { lista, inicial: 'glm-5.4' };
})();

// Con qué captura screen_capture en el humo: una pantalla de mentira (un
// degradé de 1920×1080), para no fotografiar el escritorio de nadie. Tiene la
// forma del desktopCapturer y el screen de Electron.
function pantallaDeMentira() {
  const ANCHO = 1920;
  const ALTO = 1080;
  const imagen = () => {
    const { nativeImage } = require('electron');
    const px = Buffer.alloc(ANCHO * ALTO * 4);
    for (let y = 0; y < ALTO; y++) {
      for (let x = 0; x < ANCHO; x++) {
        const i = (y * ANCHO + x) * 4;
        px[i] = Math.round((x / ANCHO) * 255);     // B
        px[i + 1] = Math.round((y / ALTO) * 255);  // G
        px[i + 2] = 40;                            // R
        px[i + 3] = 255;
      }
    }
    return nativeImage.createFromBitmap(px, { width: ANCHO, height: ALTO });
  };
  const monitor = { id: 1, size: { width: ANCHO, height: ALTO }, scaleFactor: 1 };
  return {
    pantallas: { getPrimaryDisplay: () => monitor, getAllDisplays: () => [monitor] },
    capturador: {
      getSources: async ({ types = [] } = {}) => (types.includes('screen')
        ? [{ id: 'screen:1:0', display_id: '1', name: 'Screen 1', thumbnail: imagen() }]
        : []),
    },
  };
}

// Una respuesta con fórmulas, para ver cómo se dibujan (un mensaje que
// empieza con «MATH»).
const FORMULAS = String.raw`**Aluminothermic reaction (thermite)**

As a block:

$$
\mathrm{Fe_2O_3 + 2\,Al \longrightarrow 2\,Fe + Al_2O_3} \qquad \Delta H^\circ \approx -851.5\ \mathrm{kJ/mol}
$$

Inline: $\mathrm{Fe_2O_3 + 2Al \rightarrow 2Fe + Al_2O_3}$, and with mhchem: $\ce{Fe2O3 + 2Al -> 2Fe + Al2O3}$.

The half-reactions:

- Oxidation: $\ce{Al -> Al^3+ + 3e-}$
- Reduction: $\ce{Fe^3+ + 3e- -> Fe}$

And something that is not chemistry:

\[ x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a} \qquad \int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2} \]

It costs $5 and then $10: that is money, not math.`;

// La hora que la app le pone adelante a cada mensaje del usuario y su nota en
// las instrucciones (hora.cjs): se sacan antes de leer el pedido, así todo lo
// de abajo lo ve como se tipeó (el renglón TOOLS:, la cuenta de instrucciones),
// y lo que había se cuenta aparte, en `horas`.
function sinHoras(pedido) {
  const { texto, nota } = hora.sinNota(pedido.instrucciones);
  const delUsuario = pedido.mensajes.filter((m) => m.rol === 'user');
  return {
    ...pedido,
    instrucciones: nota ? texto : pedido.instrucciones,
    mensajes: pedido.mensajes.map((m) => (m.rol === 'user' ? { ...m, texto: hora.sinSello(m.texto) } : m)),
    horas: { ultima: hora.selloDe(pedido.mensajes.at(-1)?.texto), con: delUsuario.filter((m) => hora.selloDe(m.texto)).length, de: delUsuario.length, nota },
  };
}
const renglonDeHoras = (h) => `time on the last message: ${h.ultima} (${h.con} of ${h.de} from the user carry one, note ${h.nota ? 'yes' : 'no'})`;

function respuesta({ proveedor, modelo, instrucciones, mensajes, horas }, system = '') {
  // la memoria que le llegó, si le llegó (el humo lo lee)
  const conCore = /^## Core memory$/m.test(system);
  const recuerdos = (system.match(/^- \(m\d+\)/gm) ?? []).length;
  // …y las skills del índice, si lo trae
  const indice = /^## Skills\n[^\n]*\n((?:- [^\n]*\n?)+)/m.exec(system)?.[1] ?? '';
  const skills = indice.split('\n').filter((l) => /^- [a-z][a-z0-9_-]*: /.test(l)).length;
  // …y el glosario del usuario: en el system con tools, con las instrucciones sin ellas
  const todo = `${system}\n${instrucciones}`;
  const glosario = /^## How the user talks$([\s\S]*?)(?=^## (?!#)|$(?![\s\S]))/m.exec(todo);
  const delGlosario = glosario ? (glosario[1].match(/^- \*\*/gm) ?? []).length : 0;
  const ultimo = mensajes.at(-1)?.texto ?? '';
  if (ultimo.startsWith('MATH')) return FORMULAS;
  // …y cuántos pasos del registro de tools traen lo que devolvieron (solo en una llamada de voz)
  const devueltos = mensajes.reduce((n, m) => n + (m.rol === 'user' && typeof m.texto === 'string' && m.texto.includes('<tools_ran>') ? (m.texto.match(/ · returned: /g) ?? []).length : 0), 0);
  return [
    `## Simulated answer`,
    ``,
    `I got your message: “${ultimo}”. This did **not** come from a model: it is BlackCode’s test provider, which writes little by little so the text can be seen arriving.`,
    ``,
    `- model: \`${modelo}\``,
    `- instructions: ${instrucciones ? instrucciones.length : 0} characters`,
    `- messages in the request: ${mensajes.length}`,
    `- provider: ${proveedor}`,
    // (solo si el último mensaje la trae: un chat viejo o un pedido sin hora no suma el renglón)
    ...(horas?.ultima ? [`- ${renglonDeHoras(horas)}`] : []),
    // (solo si hay algo: una memoria vacía no suma un renglón, que el humo los cuenta)
    ...(conCore || recuerdos ? [`- memory: core ${conCore ? 'yes' : 'no'}, ${recuerdos} ${recuerdos === 1 ? 'entry' : 'entries'}`] : []),
    ...(skills ? [`- skills in the list: ${skills}`] : []),
    ...(devueltos ? [`- tool results in the record: ${devueltos}`] : []),
    ...(glosario ? [`- user glossary: ${delGlosario} ${delGlosario === 1 ? 'entry' : 'entries'}`] : []),
    // (solo si el último mensaje las trae: el humo cuenta estos renglones)
    ...(mensajes.at(-1)?.imagenes?.length ? [`- images in the last message: ${mensajes.at(-1).imagenes.length}`] : []),
    ``,
    `A code block, to see the mono font:`,
    ``,
    '```js',
    `const greet = (name) => \`hello, \${name}\`;`,
    `console.log(greet('BlackCode'));`,
    '```',
    ``,
    `| piece | status |`,
    `| --- | --- |`,
    `| streaming | *works* |`,
    `| tools | none |`,
    ``,
    `And a long ending, so there is plenty of text left when someone wants to stop halfway: the agent keeps writing one sentence after another, in no hurry, until the script runs out or until it is told to stop.`,
  ].join('\n');
}

const dormir = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

// Con tools, el proveedor de mentira hace lo que el mensaje le diga en un
// renglón «TOOLS: [{ "name": …, "args": { … } }, …]»: pide esas llamadas (una
// ronda por cada grupo separado por «;;») a través de la sesión de verdad, o
// sea por el mismo despachador, la misma tarjeta y los mismos chips que un
// modelo real. Después cuenta lo que pasó. Sin ese renglón, conversa.
// «TOOLS-QUIET:» es lo mismo sin el «Round N: …» de antes de cada ronda: un
// modelo que llama a la tool sin decir nada primero (lo que la nota de una
// llamada le pide desde la 1.44.0). Sirve para ver qué hace la app cuando la
// tool arranca con el turno todavía callado.
function guion(pedido) {
  const ultimo = pedido.mensajes.at(-1)?.texto ?? '';
  const m = ultimo.match(/^TOOLS(-QUIET)?:\s*(.+)$/m);
  if (!m) return null;
  try { return Object.assign(m[2].split(';;').map((r) => JSON.parse(r)), { callado: Boolean(m[1]) }); } catch { return null; }
}

async function conTools(pedido, { signal, onTexto, onPensando, sesion }) {
  const rondas = guion(pedido);
  const escribir = async (texto) => {
    for (let i = 0; i < texto.length && !signal.aborted; i += TROZO) { onTexto(texto.slice(i, i + TROZO)); await dormir(PAUSA_MS, signal); }
  };
  onPensando();
  await dormir(PENSAR_MS, signal);
  const lineas = [];
  let ultimoJob = '';
  for (const [n, llamadas] of rondas.entries()) {
    if (signal.aborted || sesion.esFinal()) break;
    if (!rondas.callado) await escribir(`Round ${n + 1}: running ${llamadas.length} call${llamadas.length === 1 ? '' : 's'}.`);
    for (const c of llamadas) {
      // «$JOB» en un argumento es el id del último job que arrancó: un modelo
      // de verdad lo leería del resultado de job_start
      const args = JSON.parse(JSON.stringify(c.args ?? {}).replaceAll('$JOB', ultimoJob));
      const r = await sesion.correr(c.name, args, c.raw ? { crudo: c.raw } : {});
      if (c.name === 'job_start') ultimoJob = r.out.match(/\bj\d+-[a-z0-9]+\b/)?.[0] ?? ultimoJob;
      lineas.push(`- \`${c.name}\`: ${r.error ? 'failed' : 'ok'} — ${r.out.replace(/\s+/g, ' ').slice(0, 90)}`);
    }
    sesion.cerrarRonda(llamadas.map((c) => c.name));
  }
  if (signal.aborted) return { motivo: 'frenado' };
  // lo que la app le habría puesto al modelo al final del pedido siguiente
  const cola = sesion.cola({ final: sesion.esFinal() }) ?? '';
  await escribir(['## Tool run', '', ...lineas, '', `record seen: ${/ACTUALLY executed/.test(cola) ? 'yes' : 'no'} · protocol: ${/HOW TOOLS ACTUALLY WORK/.test(sesion.sistema(pedido.instrucciones)) ? 'yes' : 'no'}`, ...(pedido.horas?.ultima ? ['', renglonDeHoras(pedido.horas)] : [])].join('\n'));
  return signal.aborted ? { motivo: 'frenado' } : { motivo: 'fin', modelo: pedido.modelo };
}

async function responder(crudo, { signal, onTexto, onPensando, sesion = null }) {
  const pedido = sinHoras(crudo);
  // con tools y un renglón TOOLS: se piden esas llamadas; sin el renglón, el
  // agente contesta lo de siempre (todos nacen con tools)
  if (sesion?.activa && guion(pedido)) return conTools(pedido, { signal, onTexto, onPensando, sesion });
  onPensando();
  await dormir(PENSAR_MS, signal);
  // el system que le llegaría a un modelo de verdad (lo arman igual anthropic.cjs y venice.cjs)
  const texto = respuesta(pedido, sesion?.activa ? sesion.sistema(pedido.instrucciones) : pedido.instrucciones);
  let salida = 0;
  for (let i = 0; i < texto.length && !signal.aborted; i += TROZO) {
    const trozo = texto.slice(i, i + TROZO);
    onTexto(trozo);
    salida += trozo.length;
    await dormir(PAUSA_MS, signal);
  }
  if (signal.aborted) return { motivo: 'frenado' };
  return { motivo: 'fin', modelo: pedido.modelo, uso: { entrada: 0, salida } };
}

// La comprobación de una llave, de mentira: tarda un rato (para que se vea
// «comprobando») y contesta según lo que diga el texto de la llave, así el
// humo recorre cada resultado sin tocar la red. Cualquier otra, la acepta.
const COMPROBAR_MS = 420;
async function comprobarLlave(key) {
  await new Promise((r) => setTimeout(r, COMPROBAR_MS));
  if (key.includes('sin-workspace')) {
    return { fase: 'rechazada', motivo: 'sin-workspace', detalle: 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use. Add the header, or use an API key that is scoped to a workspace.' };
  }
  if (key.includes('vencida')) return { fase: 'rechazada', motivo: 'invalida', detalle: 'invalid x-api-key' };
  if (key.includes('sin-conexion')) return { fase: 'sin-comprobar', motivo: 'conexion' };
  return { fase: 'aceptada' };
}

module.exports = { responder, comprobarLlave, VENICE, OPENROUTER, OLLAMA, pantallaDeMentira };
