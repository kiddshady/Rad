// Krums · Registro: lo puesto en pesos, Binance, los movimientos de las dos
// billeteras (Base y Bitcoin) y el consumo de la API. Se agrega con un formulario y se borra con clic derecho.
// Todo va a los CSV de la carpeta de datos (ver main/datos.cjs).

import { openModal, confirm } from '/@core/modal.js';
import { createSelect, setFieldError, wireControls } from '/@core/controls.js';
import { toast } from '/@core/toast.js';
import { swapText } from '/@core/motion.js';
import * as estado from './estado.js';
import { crearTabla } from './tabla.js';
import { h, nf, ars, usd, fecha } from './formato.js';
import { icono } from './iconos.js';
import { verEnMempool } from './bitcoin.js';

const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const ahoraHora = () => new Date().toTimeString().slice(0, 5);
const limpio = (e) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---- los formularios ----

// Un número como lo escribe Fran: «12.345,67», «0,5» o «0.5». Con coma, los
// puntos son de miles; sin coma, el punto es el decimal.
export const aNumero = (texto) => {
  const t = String(texto ?? '').replace(/[\s$]/g, '');
  return t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
};

// Los números van en un campo de texto (con teclado decimal): el de tipo
// number de Chromium se traga la coma y devuelve vacío.
// Los pesos: «50.000» son cincuenta mil, no cincuenta.
export const aPesos = (texto) => {
  const t = String(texto ?? '').replace(/[\s$]/g, '');
  return /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : aNumero(t);
};

function campo(k, etiqueta, { tipo = 'text', valor = '', pista = '', ancho = '' } = {}) {
  const numero = tipo === 'number';
  const input = h('input', 'rad-input', { type: numero ? 'text' : tipo, 'data-k': k, value: valor, inputmode: numero ? 'decimal' : null, autocomplete: 'off', spellcheck: 'false' });
  const el = h('label', `rad-field${ancho ? ` kr-campo-${ancho}` : ''}`, {}, h('span', 'rad-field-label', {}, etiqueta), input, pista ? h('span', 'rad-field-hint', {}, pista) : null);
  return { k, el, input, leer: () => (numero ? (k === 'monto_ars' ? aPesos : aNumero)(input.value) : input.value.trim()) };
}

function selector(k, etiqueta, opciones, valor) {
  const s = createSelect({ options: opciones, value: valor, label: etiqueta });
  const el = h('div', 'rad-field', {}, h('span', 'rad-field-label', {}, etiqueta), s.el);
  return { k, el, input: s.el, leer: () => s.value };
}

const FORMULARIOS = {
  registro: {
    titulo: 'Agregar lo que pusiste',
    campos: () => [
      selector('tipo', 'Tipo', [{ value: 'cripto', label: 'Pesos para comprar cripto' }, { value: 'creditos_venice', label: 'Créditos de Venice (aparte)' }], 'cripto'),
      campo('fecha', 'Fecha', { tipo: 'date', valor: hoyLocal(), ancho: 'medio' }),
      campo('hora', 'Hora', { tipo: 'time', valor: ahoraHora(), ancho: 'medio' }),
      campo('monto_ars', 'Monto en pesos', { tipo: 'number', pista: 'Bruto, sin comisiones.', ancho: 'medio' }),
      campo('usd_credito', 'USD de crédito', { tipo: 'number', pista: 'Solo para créditos de Venice.', ancho: 'medio' }),
      campo('concepto', 'Concepto', { valor: '' }),
      campo('medio', 'Medio', { pista: 'Por ejemplo: transferencia, tarjeta.' }),
    ],
    validar: (f) => (Number(f.monto_ars) > 0 ? null : ['monto_ars', 'Poné cuántos pesos fueron.']),
  },
  movimientos: {
    titulo: 'Agregar un movimiento de la billetera',
    campos: () => [
      selector('accion', 'Qué pasó', ['Recibido', 'Staking en Venice', 'Swap ETH a DIEM', 'Enviado'].map((v) => ({ value: v, label: v })), 'Recibido'),
      campo('fecha', 'Fecha', { tipo: 'date', valor: hoyLocal(), ancho: 'medio' }),
      campo('orden', 'Orden en el día', { tipo: 'number', valor: '1', ancho: 'medio' }),
      campo('eth', 'ETH', { tipo: 'number', valor: '0', pista: 'Negativo si salió.', ancho: 'medio' }),
      campo('diem', 'DIEM', { tipo: 'number', valor: '0', pista: 'Negativo si salió (el staking resta).', ancho: 'medio' }),
      campo('nota', 'Nota'),
    ],
    validar: (f) => {
      const mal = ['eth', 'diem'].find((k) => Number.isNaN(Number(f[k])));
      if (mal) return [mal, 'Tiene que ser un número.'];
      if (!Number(f.eth) && !Number(f.diem)) return ['eth', 'Poné cuánto ETH o cuánto DIEM se movió.'];
      const signo = { Recibido: 1, Enviado: -1 }[f.accion];
      const k = signo && ['eth', 'diem'].find((x) => Number(f[x]) * signo < 0);
      return k ? [k, signo > 0 ? 'Lo recibido va en positivo.' : 'Lo enviado va en negativo.'] : null;
    },
  },
  bitcoin: {
    titulo: 'Agregar un movimiento de la billetera de Bitcoin',
    campos: () => [
      selector('accion', 'Qué pasó', ['Recibido', 'Enviado'].map((v) => ({ value: v, label: v })), 'Recibido'),
      campo('fecha', 'Fecha', { tipo: 'date', valor: hoyLocal(), ancho: 'medio' }),
      campo('hora', 'Hora', { tipo: 'time', valor: ahoraHora(), ancho: 'medio' }),
      campo('btc', 'BTC', { tipo: 'number', pista: 'Negativo si salió (con la comisión de la red).', ancho: 'medio' }),
      campo('nota', 'Nota', { ancho: 'medio' }),
    ],
    validar: (f) => {
      const n = Number(f.btc);
      if (!n) return ['btc', 'Poné cuánto BTC se movió.'];
      if ((f.accion === 'Recibido') !== (n > 0)) return ['btc', f.accion === 'Recibido' ? 'Lo recibido va en positivo.' : 'Lo enviado va en negativo.'];
      return null;
    },
  },
  consumo: {
    titulo: 'Agregar el consumo de un día',
    campos: () => [
      campo('fecha', 'Fecha', { tipo: 'date', valor: hoyLocal(), ancho: 'medio' }),
      campo('consumo_usd', 'Consumo (USD)', { tipo: 'number', ancho: 'medio' }),
      campo('credito_diem_usd', 'Pagado con el DIEM (USD)', { tipo: 'number', valor: '0', ancho: 'medio' }),
      campo('nota', 'Nota', { valor: 'a mano', ancho: 'medio' }),
    ],
    validar: (f) => (Number(f.consumo_usd) >= 0 && f.consumo_usd !== '' ? null : ['consumo_usd', 'Poné cuánto se consumió.']),
  },
};

export function abrirFormulario(tabla) {
  const def = FORMULARIOS[tabla];
  const campos = def.campos();
  const cuerpo = h('div', 'kr-form', {}, campos.map((c) => c.el));
  wireControls(cuerpo);
  const leer = () => Object.fromEntries(campos.map((c) => [c.k, c.leer()]));
  const porClave = (k) => campos.find((c) => c.k === k);

  const m = openModal({
    title: def.titulo,
    body: cuerpo,
    className: 'kr-modal-form',
    actions: [
      { label: 'Cancelar', variant: 'quiet' },
      {
        label: 'Guardar',
        variant: 'primary',
        close: false,
        onClick: () => {
          const fila = leer();
          if (tabla === 'registro' && !fila.concepto) fila.concepto = fila.tipo === 'cripto' ? 'Pesos para comprar cripto' : 'Créditos de Venice';
          for (const c of campos) setFieldError(c.el, null);
          const error = def.validar(fila);
          if (error) { const c = porClave(error[0]); if (c) setFieldError(c.el, error[1]); return; }
          estado.agregar(tabla, fila)
            .then(() => { m.close('ok'); toast({ text: 'Guardado en la carpeta de datos', kind: 'success' }); })
            .catch((e) => toast({ text: `No se pudo guardar: ${limpio(e)}`, kind: 'danger', duration: 0 }));
        },
      },
    ],
  });
  return m;
}

// ---- la vista ----

// Lo que vino de la red se puede ver en el explorador de Base.
const menuMovimiento = (item, i) => [
  ...(/^0x[0-9a-f]{64}$/i.test(item.tx ?? '') ? [{ id: 'ver', label: 'Ver en Basescan', onSelect: () => window.rad.openExternal(`https://basescan.org/tx/${item.tx}`) }] : []),
  ...menuBorrar('movimientos', 'este movimiento')(item, i),
];

const menuBorrar = (tabla, nombre) => (item) => [{
  id: 'borrar',
  label: `Borrar ${nombre}`,
  danger: true,
  onSelect: async () => {
    const ok = await confirm({ title: `¿Borrar ${nombre}?`, text: item.tx || item.ref || item.nota === 'API de Venice'
        ? 'Se saca de la carpeta de datos. Se leyó solo, así que puede volver a aparecer en la próxima lectura.'
        : 'Se saca de la carpeta de datos. Se puede volver a cargar a mano.', confirmLabel: 'Borrar', danger: true });
    if (!ok) return;
    estado.borrar(tabla, item).catch((e) => toast({ text: `No se pudo borrar: ${limpio(e)}`, kind: 'danger', duration: 0 }));
  },
}];

// Una sección con su tabla. `tabla: null` = la escribe solo la app (sin Agregar).
function seccion(titulo, tabla, t, ayuda) {
  let agregar = null;
  if (tabla) {
    agregar = h('button', 'rad-button', { type: 'button', 'data-tabla': tabla }, icono('mas'), h('span', '', {}, 'Agregar'));
    agregar.addEventListener('click', () => abrirFormulario(tabla));
  }
  return h('section', 'kr-seccion', {},
    h('div', 'kr-seccion-cabeza', {}, h('h2', 'kr-h2', {}, titulo), ...(agregar ? [agregar] : [])),
    t.el,
    h('p', 'kr-nota', {}, ayuda));
}

export function montarRegistro(el) {
  const aportes = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Tipo', f: (x) => (x.tipo === 'cripto' ? 'Cripto' : x.tipo === 'creditos_venice' ? 'Créditos de Venice' : x.tipo) },
      { t: 'Concepto', ancho: 'minmax(0, 1.6fr)', f: (x) => x.concepto },
      { t: 'Medio', f: (x) => x.medio },
      { t: 'Pesos', num: true, f: (x) => ars(Number(x.monto_ars)) },
      { t: 'USD', num: true, ancho: 'minmax(0, .6fr)', f: (x) => (x.usd_credito ? nf(Number(x.usd_credito), 2) : '') },
    ],
    clave: (x) => `${x.fecha} ${x.hora} ${x.monto_ars} ${x._i}`,
    vacio: 'Todavía no cargaste nada.',
    menu: menuBorrar('registro', 'este aporte'),
  });
  const movs = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Qué pasó', ancho: 'minmax(0, 1.6fr)', f: (x) => x.accion },
      { t: 'ETH', num: true, f: (x) => (Number(x.eth) ? (Number(x.eth) > 0 ? '+' : '') + nf(Number(x.eth), 4) : '') },
      { t: 'DIEM', num: true, f: (x) => (Number(x.diem) ? (Number(x.diem) > 0 ? '+' : '') + nf(Number(x.diem), 4) : '') },
      { t: 'Nota', ancho: 'minmax(0, 1.4fr)', f: (x) => x.nota },
    ],
    clave: (x) => `${x.fecha} ${x.orden} ${x.accion} ${x._i}`,
    vacio: 'Sin movimientos.',
    menu: menuMovimiento,
  });
  const cant = (x) => (x.cantidad ? `${nf(Number(x.cantidad), 6)} ${x.moneda}` : '');
  const ops = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Operación', f: (x) => x.operacion },
      { t: 'Pesos', num: true, f: (x) => (x.ars ? ars(Number(x.ars)) : '') },
      { t: 'Cantidad', num: true, f: cant },
      { t: 'Precio', num: true, f: (x) => (x.precio_ars ? ars(Number(x.precio_ars)) : '') },
      { t: 'Comisión', num: true, f: (x) => (Number.parseFloat(x.comision) ? x.comision.replace(/^(\d+)\.(\d+)/, '$1,$2') : '') },
      { t: 'Destino', ancho: 'minmax(0, 1.2fr)', f: (x) => x.destino },
    ],
    clave: (x) => x.ref || `${x.fecha} ${x.hora} ${x._i}`,
    vacio: 'Sin operaciones. Con las llaves de Binance en las variables de usuario se leen solas.',
    // (un retiro por Base trae 0x…; uno de BTC, la tx de Bitcoin sin 0x)
    menu: (item) => (/^0x[0-9a-f]{64}$/i.test(item.tx ?? '') ? [{ id: 'ver', label: 'Ver en Basescan', onSelect: () => window.rad.openExternal(`https://basescan.org/tx/${item.tx}`) }] : verEnMempool(item)),
  });
  const btcs = crearTabla({
    columnas: [
      { t: 'Fecha', ancho: 'minmax(0, .8fr)', f: (x) => fecha(x.fecha) },
      { t: 'Hora', ancho: 'minmax(0, .5fr)', f: (x) => x.hora },
      { t: 'Qué pasó', ancho: 'minmax(0, 1.2fr)', f: (x) => x.accion },
      { t: 'BTC', num: true, ancho: 'minmax(0, 1.1fr)', f: (x) => (Number(x.btc) ? (Number(x.btc) > 0 ? '+' : '') + nf(Number(x.btc), 8) : '') },
      { t: 'Nota', ancho: 'minmax(0, 1.6fr)', f: (x) => x.nota },
    ],
    clave: (x) => x.tx || `${x.fecha} ${x.hora} ${x.btc} ${x._i}`,
    vacio: 'Sin movimientos.',
    menu: (item, i) => [...verEnMempool(item), ...menuBorrar('bitcoin', 'este movimiento')(item, i)],
  });
  const consumo = crearTabla({
    columnas: [
      { t: 'Fecha', f: (x) => fecha(x.fecha) },
      { t: 'Consumo', num: true, f: (x) => usd(Number(x.consumo_usd)) },
      { t: 'Pagado con el DIEM', num: true, f: (x) => usd(Number(x.credito_diem_usd)) },
      { t: 'Nota', ancho: 'minmax(0, 1.6fr)', f: (x) => x.nota },
    ],
    clave: (x) => x.fecha,
    vacio: 'Sin consumo cargado.',
    menu: menuBorrar('consumo', 'este día'),
  });

  const ruta = h('code', 'kr-ruta rad-swap');
  const abrir = h('button', 'rad-button', { type: 'button', 'data-variant': 'quiet' }, icono('carpeta'), h('span', '', {}, 'Abrir la carpeta'));
  abrir.addEventListener('click', () => window.rad.invoke('datos:abrir-carpeta').catch((e) => toast({ text: limpio(e), kind: 'danger' })));

  el.append(
    h('header', 'kr-cabeza', {},
      h('div', '', {}, h('h1', 'kr-h1', {}, 'Registro'), h('p', 'kr-sub', {}, 'Lo mismo que leen la tarea del domingo y Claude. Clic derecho sobre una fila para borrarla.')),
      abrir),
    h('p', 'kr-ruta-fila', {}, ruta),
    seccion('Lo que pusiste (bruto)', 'registro', aportes, 'Los pesos para cripto y los créditos de Venice van por separado.'),
    seccion('Binance', null, ops, 'Las compras con pesos (al precio exacto) y los retiros, leídos de la API de Binance con una key solo de lectura. Los depósitos de pesos van arriba, con lo que pusiste.'),
    seccion('Movimientos en la billetera (Base)', 'movimientos', movs, 'Lo recibido, los swaps y el staking. Con la dirección en Ajustes se leen solos de la red de Base, y lo cargado a mano no se duplica. Clic derecho para verlo en Basescan.'),
    seccion('Movimientos en la billetera de Bitcoin', 'bitcoin', btcs, 'Con la dirección en Ajustes se leen solos de la red de Bitcoin (mempool.space), y lo cargado a mano no se duplica. Clic derecho para verlo en mempool.space.'),
    seccion('Consumo de la API', 'consumo', consumo, 'Con la API key de Venice en Ajustes, cada día se lee solo y pisa lo cargado a mano.'),
  );

  const conIndice = (filas) => filas.map((f, i) => ({ ...f, _i: i }));
  function pintar() {
    const t = estado.tablas();
    swapText(ruta, estado.info()?.raiz ?? '');
    aportes.poner(conIndice(t.registro));
    movs.poner(conIndice(t.movimientos));
    btcs.poner(conIndice(t.bitcoin ?? []));
    ops.poner(conIndice(t.binance ?? []));
    consumo.poner(conIndice(t.consumo));
  }
  estado.on('cambio', pintar);
  pintar();
}
