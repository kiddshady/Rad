// Krums · Ajustes, en un modal: la API key de Venice, las direcciones de las
// billeteras (Base y Bitcoin) y dónde viven los datos.
//
// La llave se pega acá y viaja una sola vez al main, que la cifra; nunca
// vuelve en claro. Las direcciones son las PÚBLICAS: el main rechaza lo que
// tenga forma de clave privada o de frase semilla.

import { openModal } from '/@core/modal.js';
import { setFieldError, wireControls } from '/@core/controls.js';
import { setBusy } from '/@core/busy.js';
import { swapText } from '/@core/motion.js';
import { toast } from '/@core/toast.js';
import * as estado from './estado.js';
import { h } from './formato.js';
import { icono } from './iconos.js';

const limpio = (e) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
let abierto = null;

function grupo(titulo, ...hijos) {
  return h('section', 'kr-aj-grupo', {}, h('h3', 'kr-aj-h', {}, titulo), ...hijos);
}

// El tipo de llave de Venice, por cómo empieza: ante un 401 es lo primero que importa.
const TIPOS = { admin: 'llave Admin', inferencia: 'llave de inferencia' };

// Un campo con su estado al lado y dos botones (guardar y sacar).
function tarjeta({ etiqueta, tipo, placeholder, pista, estadoTexto, guardar, sacar, fallo, k }) {
  const input = h('input', 'rad-input', { type: tipo, placeholder, autocomplete: 'off', spellcheck: 'false', 'data-k': k });
  const campo = h('label', 'rad-field', {}, h('span', 'rad-field-label', {}, etiqueta), input, h('span', 'rad-field-hint', {}, pista));
  const est = h('span', 'kr-aj-estado rad-swap');
  const bGuardar = h('button', 'rad-button', { type: 'button', 'data-accion': 'guardar' }, 'Guardar');
  const bSacar = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet', 'data-accion': 'sacar' }, 'Sacar');
  const poner = () => { const t = estadoTexto(); swapText(est, t.texto); bSacar.disabled = !t.hay; };
  bGuardar.addEventListener('click', async () => {
    if (!input.value.trim()) { setFieldError(campo, 'Pegá el valor primero.'); return; }
    setFieldError(campo, null);
    setBusy(bGuardar, true);
    try {
      await guardar(input.value);
      input.value = '';
      // Guardarla no quiere decir que sirva: si la primera lectura falló, se dice acá.
      const f = fallo?.();
      if (f) setFieldError(campo, `Guardada, pero no se pudo leer: ${f}`);
      else toast({ text: 'Guardado', kind: 'success' });
    } catch (e) {
      setFieldError(campo, limpio(e));
    }
    setBusy(bGuardar, false);
    poner();
  });
  bSacar.addEventListener('click', async () => {
    setFieldError(campo, null);
    try { await sacar(); } catch (e) { toast({ text: `No se pudo sacar: ${limpio(e)}`, kind: 'danger', duration: 0 }); }
    poner();
  });
  poner();
  return { el: h('div', 'kr-aj-tarjeta', {}, campo, h('div', 'kr-aj-fila', {}, bGuardar, bSacar, est)), poner };
}

// «Buscar actualizaciones» y lo que contestó. Las celdas de relevo nacen
// vacías y se llenan con swapText (un texto suelto adentro no se relevaría).
// Mientras busca, el botón no cambia de rótulo (antes decía «Buscando…» y se
// achicaba): se apaga y la luz del reborde dice que trabaja, como en
// BlackCode. Lo de «buscando» va en el estado de al lado (Fran, 3/12/2026).
function actualizar() {
  const version = estado.info()?.version ?? '';
  const rotulo = h('span', 'rad-swap');
  swapText(rotulo, 'Buscar actualizaciones');
  const busca = h('button', 'rad-button', { type: 'button', 'data-accion': 'actualizar' }, icono('recargar'), rotulo);
  const msg = h('span', 'kr-aj-estado rad-swap');
  swapText(msg, `Krums ${version}`);
  busca.addEventListener('click', async () => {
    if (busca.disabled) return;
    busca.disabled = true;
    setBusy(busca, true);
    swapText(msg, 'Buscando actualizaciones…');
    let texto;
    try {
      const r = await window.rad.updates.check();
      if (!r.supported) texto = r.reason === 'dev' ? 'La de desarrollo no se actualiza: solo la instalada.' : 'Esta copia no se puede actualizar sola.';
      else if (r.error) texto = `No se pudo saber: ${r.error}`;
      else if (r.available) texto = `Hay una versión nueva: ${r.version}`;
      else texto = `Al día · ${version}`;
    } catch (e) {
      texto = `No se pudo saber: ${limpio(e)}`;
    }
    setBusy(busca, false);
    busca.disabled = false;
    swapText(msg, texto);
  });
  return h('div', 'kr-aj-fila', {}, busca, msg);
}

export function abrirAjustes() {
  if (abierto) return abierto;
  const info = estado.info();

  const llave = tarjeta({
    k: 'venice',
    etiqueta: 'API key de Venice',
    tipo: 'password',
    placeholder: 'Pegala acá',
    pista: 'Se guarda cifrada en esta PC y nunca se muestra. Con ella la app lee tu saldo, el DIEM en staking y el consumo de cada día. Se crea en venice.ai/settings/api.',
    estadoTexto: () => {
      const v = estado.venice();
      return { hay: v.estado !== 'falta', texto: v.estado === 'lista' ? `Guardada (${v.pista}${v.tipo ? `, ${TIPOS[v.tipo]}` : ''})` : v.estado === 'ilegible' ? 'Hay una que no se puede leer: volvé a pegarla' : 'Sin llave' };
    },
    guardar: (x) => estado.guardarVenice(x),
    sacar: () => estado.borrarVenice(),
    fallo: () => estado.errores().venice,
  });

  const billetera = tarjeta({
    k: 'billetera',
    etiqueta: 'Dirección pública de la billetera de Base',
    tipo: 'text',
    placeholder: '0x…',
    pista: 'La pública: empieza con 0x y tiene 42 caracteres. Nunca la clave privada ni la frase semilla. Se guarda en la app, no en la carpeta de notas.',
    estadoTexto: () => {
      const b = estado.billetera();
      return { hay: b.configurada, texto: b.configurada ? `Guardada (${b.pista})` : 'Sin dirección' };
    },
    guardar: (x) => estado.guardarBilletera(x),
    sacar: () => estado.borrarBilletera(),
    fallo: () => estado.errores().billetera ?? estado.errores().movimientos,
  });

  const btc = tarjeta({
    k: 'bitcoin',
    etiqueta: 'Direcciones públicas de la billetera de Bitcoin',
    tipo: 'text',
    placeholder: 'bc1…',
    pista: 'Las públicas: empiezan con bc1, 1 o 3. Si tu billetera usa una nueva por cada cobro, pegalas todas separadas por comas. Nunca la clave privada ni la frase semilla.',
    estadoTexto: () => {
      const b = estado.bitcoin();
      return { hay: b.configurada, texto: b.configurada ? `Guardada${b.cantidad > 1 ? 's' : ''} (${b.pista})` : 'Sin dirección' };
    },
    guardar: (x) => estado.guardarBitcoin(x),
    sacar: () => estado.borrarBitcoin(),
    fallo: () => estado.errores().bitcoin ?? estado.errores().movimientosBtc,
  });

  // Binance: las llaves van en las variables de usuario (no se pegan acá).
  const estadoBinance = h('span', 'kr-aj-estado rad-swap', { 'data-k': 'binance' });
  const ponerBinance = () => {
    const b = estado.binance();
    const err = estado.errores().binance;
    const p = b.permisos;
    swapText(estadoBinance, b.estado === 'lista'
      ? (p?.peligrosos?.length ? `Key ${b.pista}: puede operar o retirar. Conviene una solo de lectura` : `Key ${b.pista}, solo de lectura${err ? ` · ${err}` : ''}`)
      : err ? err : 'Sin llaves');
  };
  ponerBinance();

  const abrirCarpeta = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet' }, icono('carpeta'), h('span', '', {}, 'Abrir'));
  abrirCarpeta.addEventListener('click', () => window.rad.invoke('datos:abrir-carpeta').catch((e) => toast({ text: limpio(e), kind: 'danger' })));

  const cuerpo = h('div', 'kr-ajustes', {},
    grupo('Venice', llave.el),
    grupo('Billetera de Base', billetera.el),
    grupo('Billetera de Bitcoin', btc.el),
    grupo('Binance',
      h('div', 'kr-aj-fila', {}, estadoBinance),
      h('p', 'rad-field-hint', {}, 'Las llaves se leen de las variables de usuario BINANCE_API_KEY y BINANCE_API_SECRET (con env, en tu perfil), en cada lectura: si las rotás, la próxima ya usa las nuevas. La key, solo con «Habilitar lectura».')),
    grupo('Datos',
      h('div', 'kr-aj-fila', {}, h('code', 'kr-ruta', { 'data-rad-tip': info?.raiz }, info?.raiz ?? ''), abrirCarpeta),
      h('p', 'rad-field-hint', {}, `Los CSV que leen también la tarea de los domingos y Claude. El registro cuenta desde el ${info?.desde?.split('-').reverse().join('/') ?? ''}.`)),
    grupo('Versión', actualizar()));
  wireControls(cuerpo);

  const m = openModal({ title: 'Ajustes', body: cuerpo, className: 'kr-modal-ajustes', actions: [{ label: 'Listo', variant: 'primary' }] });
  abierto = m;
  const off = estado.on('cambio', () => { llave.poner(); billetera.poner(); btc.poner(); ponerBinance(); });
  m.closed.then(() => { abierto = null; off(); });
  return m;
}

export const cerrarAjustes = () => abierto?.close();
