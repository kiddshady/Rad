// Guion del humo de Krums. Corre adentro de la página (con await) y mide lo que
// se ve. Devuelve { failures, data }. Lo lanza tools/smoke-krums.mjs sobre una
// carpeta de datos descartable, precios simulados y un Venice de mentira, con
// PASADA, EMPAQUETADA, LLAVE, DIRECCION y DIR_BTC adelante.

const failures = [];
const data = {};
const fail = (msg) => failures.push(msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 50); });
const op = (el) => parseFloat(getComputedStyle(el).opacity);
const dur = (name) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--rad-dur-${name}`).trim();
  return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000;
};
const until = async (cond, ms = 9000) => {
  for (const t0 = performance.now(); performance.now() - t0 < ms;) {
    if (await cond()) return true;
    await frame();
  }
  return false;
};
const settle = () => sleep(dur('base') + dur('fast') + 220);
const alive = (list) => [...list].filter((el) => !el.closest('[data-rad-leaving]') && !el.closest('.rad-swap-out') && !el.hasAttribute('data-yendo'));
const shown = (cell) => cell?.querySelector(':scope > :not(.rad-swap-out)')?.textContent ?? '';
const vista = (id) => document.querySelector(`.rad-view[data-view="${id}"]`);
const pestaña = (id) => document.querySelector(`.rad-tab[data-view="${id}"]`);
const ir = async (id) => { pestaña(id).click(); await settle(); };
const filas = (raiz) => alive(raiz.querySelectorAll('.kr-filas > .kr-fila:not(.kr-fila-vacia)'));
const escribir = (el, texto) => { el.focus(); el.value = texto; el.dispatchEvent(new Event('input', { bubbles: true })); };
const modal = () => alive(document.querySelectorAll('.rad-overlays .rad-modal')).at(-1);
const { estado } = window.__krums;
// Una tabla del Registro por el título de su sección (no por posición: se suman secciones).
const tablaDe = (titulo) => [...vista('registro').querySelectorAll('.kr-seccion')].find((s) => s.querySelector('.kr-h2')?.textContent.startsWith(titulo))?.querySelector('.kr-tabla');
const barra = () => document.querySelector('.rad-statusbar')?.textContent ?? '';

// Ninguna celda de relevo con texto suelto: swapText no lo ve y queda para siempre.
const revisarSueltas = (donde) => {
  const sueltas = [...document.querySelectorAll('.rad-swap')].filter((c) => [...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  if (sueltas.length) fail(`${donde}: celdas de relevo con texto suelto: ${sueltas.map((c) => `${c.className} «${c.textContent.trim().slice(0, 30)}»`).join('; ')}`);
};
// Texto que se sale de su celda (el ítem de un .rad-swap mide entero si no parte renglón).
const revisarDesbordes = (raiz, donde) => {
  const malos = [...raiz.querySelectorAll('.kr-celda.rad-swap > :not(.rad-swap-out), .kr-tile-v > :not(.rad-swap-out)')]
    .filter((n) => n.getBoundingClientRect().right > n.parentElement.getBoundingClientRect().right + 1);
  if (malos.length) fail(`${donde}: ${malos.length} textos se salen de su celda: ${malos.slice(0, 3).map((n) => `«${n.textContent.slice(0, 30)}»`).join(', ')}`);
};

if (PASADA === 1) {
  /* 1. La piel classic, las pestañas de la 0.5.0 y el Resumen con los números del 2/12. */
  const orden = [...document.querySelectorAll('.rad-tab')].map((t) => t.dataset.view);
  data.pestañas = orden;
  if (orden.join() !== 'resumen,diem,bitcoin,relaciones,registro,informes,ajustes') fail(`las pestañas son ${orden.join(', ')}`);
  const acento = getComputedStyle(document.documentElement).getPropertyValue('--rad-accent').trim().toLowerCase();
  data.acento = acento;
  if (acento !== '#7c9fe0') fail(`el acento no es el de classic: ${acento}`);
  if (!document.querySelector('.rad-tab[data-view="resumen"][aria-current="page"]')) fail('la pestaña Resumen no está activa al abrir');
  if (!(await until(() => estado.serie().length > 0 && !estado.cargando('precios'), 8000))) fail('los precios simulados no llegaron');
  await settle();
  const tileEn = (v, k) => shown(vista(v)?.querySelector(`.kr-tile[data-k="${k}"] .kr-tile-v`));
  const tile = (k) => tileEn('resumen', k);
  if (tile('cripto') !== '$ 75.000') fail(`la tarjeta de cripto dice «${tile('cripto')}», no $ 75.000`);
  if (!/^\$ [\d.]+$/.test(tile('vale'))) fail(`la tarjeta de «Vale hoy» dice «${tile('vale')}»`);
  // Qué tenés y dónde: el DIEM en staking, el ETH de Base y lo de Binance (BTC, pesos sin usar, USDT de Fondos)
  if (!(await until(() => estado.binance()?.saldos && !estado.cargando('binance'), 10000))) fail(`no se leyó cuánto hay en Binance: ${JSON.stringify(estado.errores())}`);
  await settle();
  const donde = vista('resumen').querySelector('.kr-tabla-donde');
  const filasDonde = filas(donde).map((f) => f.textContent);
  data.donde = filasDonde;
  if (!filasDonde.some((t) => t.includes('Bitcoin') && t.includes('En Binance'))) fail(`«Qué tenés y dónde» no muestra el BTC de Binance: ${filasDonde.join(' | ')}`);
  if (!filasDonde.some((t) => t.includes('En Binance, sin usar') && t.includes('$ 5.000'))) fail('«Qué tenés y dónde» no muestra los pesos sin usar');
  if (!filasDonde.some((t) => t.includes('USDT'))) fail('«Qué tenés y dónde» no muestra el USDT de Fondos');
  if (!filasDonde.at(-1)?.startsWith('Total')) fail('«Qué tenés y dónde» no cierra con el total');
  const c = estado.cartera();
  if (Math.abs(c.totalArs - c.filas.reduce((a, f) => a + (f.ars ?? 0), 0)) > 0.5) fail('el total de la cartera no es la suma de las filas');
  if (filas(vista('resumen').querySelector('.kr-tabla-reparto')).length < 4) fail('«Cómo se reparte» tiene menos de 4 monedas');
  revisarDesbordes(vista('resumen'), 'Resumen');

  /* 1a. DIEM: lo que era el Resumen hasta la 0.4 (las tarjetas y el camino de la compra). */
  await ir('diem');
  if (tileEn('diem', 'creditos') !== '$ 9.000') fail(`la tarjeta de créditos dice «${tileEn('diem', 'creditos')}»`);
  if (tileEn('diem', 'staking') !== '0,0225') fail(`la tarjeta de staking dice «${tileEn('diem', 'staking')}», no 0,0225`);
  const pos = filas(vista('diem').querySelector('.kr-tabla'));
  if (pos.length !== 4) fail(`la tabla del camino de la compra tiene ${pos.length} filas, no 4`);
  const r = estado.resumen();
  data.resumen = { puestoUsd: +r.puestoUsd.toFixed(2), llegadaUsd: +r.llegadaUsd.toFixed(2), dolarEfectivo: Math.round(r.dolarEfectivo) };
  if (Math.abs(r.puestoUsd - 75000 / 1750) > 0.01) fail(`lo puesto en USD da ${r.puestoUsd}, no 42,86`);
  revisarDesbordes(vista('diem'), 'DIEM');

  /* 1c. Bitcoin, todavía sin la dirección: la compra de Binance y lo que quedó ahí. */
  await ir('bitcoin');
  const bt0 = estado.bitcoinResumen();
  if (bt0.compras !== 1 || bt0.pagadoArs !== 45000) fail(`Bitcoin no ve la compra de Binance: ${JSON.stringify({ compras: bt0.compras, pagado: bt0.pagadoArs })}`);
  if (Math.abs((bt0.enBinance ?? 0) - 0.0001) > 1e-12) fail(`Bitcoin no ve lo que quedó en Binance: ${bt0.enBinance}`);
  if (tileEn('bitcoin', 'btc-pagado') !== '$ 45.000') fail(`«Lo que pagaste» dice «${tileEn('bitcoin', 'btc-pagado')}»`);
  if (!vista('bitcoin').querySelector('.kr-vacio-btc')?.hasAttribute('data-vacio')) fail('con una compra a la vista, la nota de «todavía no hay bitcoin» sigue abierta');
  const comprasBtc = filas(vista('bitcoin').querySelectorAll('.kr-tabla')[0]);
  if (comprasBtc.length !== 2) fail(`la tabla de compras y retiros de BTC tiene ${comprasBtc.length} filas, no 2`);
  revisarDesbordes(vista('bitcoin'), 'Bitcoin sin dirección');

  /* 1b. El ícono de la app antes del nombre, cargado, del tamaño del token y centrado con el nombre. */
  const ico = document.querySelector('.rad-titlebar-head > .rad-titlebar-icon');
  const nombre = document.querySelector('.rad-titlebar-title');
  if (!ico) fail('la titlebar no tiene el ícono de la app');
  else {
    await until(() => ico.complete, 3000);
    const ri = ico.getBoundingClientRect();
    const rn = nombre.getBoundingClientRect();
    const lado = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rad-icon-size'));
    data.icono = { src: ico.currentSrc.split('/').pop(), w: ri.width, h: ri.height, natural: ico.naturalWidth, dpr: devicePixelRatio, centros: [+(ri.top + ri.height / 2).toFixed(1), +(rn.top + rn.height / 2).toFixed(1)] };
    if (!ico.naturalWidth) fail('el ícono de la titlebar no cargó');
    if (ico.compareDocumentPosition(nombre) !== Node.DOCUMENT_POSITION_FOLLOWING) fail('el ícono no va antes del nombre');
    if (Math.abs(ri.width - lado) > 0.5 || Math.abs(ri.height - lado) > 0.5) fail(`el ícono mide ${ri.width}×${ri.height}, no ${lado}`);
    if (ri.right > rn.left) fail('el ícono se encima con el nombre');
    if (Math.abs((ri.top + ri.height / 2) - (rn.top + rn.height / 2)) > 1.5) fail(`el ícono no está centrado con el nombre: ${JSON.stringify(data.icono.centros)}`);
    // Cada densidad toma la imagen dibujada para ella (nada estirado ni achicado de otra).
    if (ico.naturalWidth !== Math.round(lado * devicePixelRatio)) fail(`a ${devicePixelRatio}x el ícono usa una imagen de ${ico.naturalWidth} px, no de ${Math.round(lado * devicePixelRatio)}`);
    // Sin baldosa: las esquinas de la imagen son transparentes (la baldosa es solo del escritorio y la bandeja).
    if (ico.naturalWidth) {
      const c = new OffscreenCanvas(ico.naturalWidth, ico.naturalHeight);
      const g = c.getContext('2d');
      g.drawImage(ico, 0, 0);
      const n = ico.naturalWidth;
      const esquinas = [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]].map(([x, y]) => g.getImageData(x, y, 1, 1).data[3]);
      data.icono.esquinas = esquinas;
      if (esquinas.some((a) => a > 0)) fail(`el ícono de la titlebar trae baldosa: alfa en las esquinas ${esquinas.join(', ')}`);
    }
  }

  /* 2. Relaciones: seis gráficos (los cuatro de antes y dos de BTC) con su línea, el cambio de período funde y el globo sale al pasar. */
  await ir('relaciones');
  const graficos = vista('relaciones').querySelectorAll('.kr-grafico');
  if (graficos.length !== 6) fail(`Relaciones tiene ${graficos.length} gráficos, no 6`);
  const sinLinea = [...graficos].filter((g) => !g.querySelector('.kr-g-linea')?.getAttribute('d'));
  if (sinLinea.length) fail(`${sinLinea.length} gráficos sin línea`);
  if (![...graficos].every((g) => g.querySelector('.kr-g-compra'))) fail('algún gráfico no marca la compra');
  const grilla = vista('relaciones').querySelector('.kr-graficos');
  const b30 = vista('relaciones').querySelector('.kr-segmentado [data-dias="30"]');
  const antesD = graficos[0].querySelector('.kr-g-linea').getAttribute('d');
  b30.click();
  let minimo = 1;
  for (const t0 = performance.now(); performance.now() - t0 < dur('fast') * 2 + dur('base') + 200;) { minimo = Math.min(minimo, op(grilla)); await frame(); }
  await settle();
  if (minimo > 0.2) fail(`el cambio de período no fundió los gráficos (opacidad mínima ${minimo.toFixed(2)})`);
  if (op(grilla) < 0.99) fail('los gráficos no volvieron después del cambio de período');
  if (b30.getAttribute('aria-pressed') !== 'true') fail('el botón de 30 días no quedó marcado');
  if (graficos[0].querySelector('.kr-g-linea').getAttribute('d') === antesD) fail('el gráfico no cambió con el período');
  const lienzo = graficos[0].querySelector('.kr-grafico-lienzo');
  const caja = lienzo.getBoundingClientRect();
  lienzo.dispatchEvent(new PointerEvent('pointermove', { clientX: caja.left + caja.width * 0.6, clientY: caja.top + caja.height / 2, bubbles: true }));
  await sleep(dur('fast') + 120);
  const globo = graficos[0].querySelector('.kr-globo');
  if (!graficos[0].hasAttribute('data-hover') || op(globo) < 0.95) fail(`el globo no sale al pasar (opacidad ${op(globo)})`);
  else data.globo = globo.textContent;
  lienzo.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
  await sleep(dur('fast') + 120);
  if (op(globo) > 0.05) fail('el globo no se va al salir');
  const tablasRel = vista('relaciones').querySelectorAll('.kr-tabla');
  if (filas(tablasRel[0]).length < 3) fail('la tabla de relaciones está casi vacía');
  if (!tablasRel[1] || filas(tablasRel[1]).length < 3) fail('la tabla de Bitcoin en Relaciones está casi vacía');
  else if (!filas(tablasRel[1])[0].textContent.includes('USD 90.000')) fail(`la tabla de Bitcoin no dice el precio de hoy: «${filas(tablasRel[1])[0].textContent}»`);

  /* 3. Registro: agregar un consumo (con el error si falta el monto) y borrarlo con clic derecho. */
  await ir('registro');
  const tablaConsumo = () => tablaDe('Consumo');
  const antes = filas(tablaConsumo()).length;
  vista('registro').querySelector('[data-tabla="consumo"]').click();
  await until(() => modal()?.querySelector('.kr-form'), 2000);
  await sleep(dur('slow') + 100);
  const form = modal().querySelector('.kr-form');
  const guardar = () => [...modal().querySelectorAll('.rad-modal-actions .rad-button')].find((b) => b.textContent.includes('Guardar'));
  guardar().click();
  await sleep(dur('base') + 100);
  if (!form.querySelector('[data-k="consumo_usd"]').closest('.rad-field').hasAttribute('data-invalid')) fail('sin monto, el formulario no marcó el error');
  if (!modal()?.querySelector('.kr-form')) fail('el modal se cerró con un formulario inválido');
  escribir(form.querySelector('[data-k="fecha"]'), '2026-12-04');
  escribir(form.querySelector('[data-k="consumo_usd"]'), '0,5');
  guardar().click();
  if (!(await until(() => estado.tablas().consumo.some((c) => c.fecha === '2026-12-04' && c.consumo_usd === '0.5'), 4000))) fail('el consumo nuevo no llegó (o la coma decimal no se volvió punto)');
  await until(() => !document.querySelector('.rad-overlays .kr-form'), 2500);
  await settle();
  if (filas(tablaConsumo()).length !== antes + 1) fail(`la tabla de consumo tiene ${filas(tablaConsumo()).length} filas, se esperaban ${antes + 1}`);
  const nueva = filas(tablaConsumo()).find((f) => f.textContent.includes('04/12/2026'));
  if (!nueva) fail('la fila del 4/12 no está en la tabla');
  else {
    const c = nueva.getBoundingClientRect();
    nueva.dispatchEvent(new MouseEvent('contextmenu', { clientX: c.left + 20, clientY: c.top + 8, bubbles: true, cancelable: true }));
    await until(() => document.querySelector('.rad-menu-item'), 2000);
    const item = [...document.querySelectorAll('.rad-menu-item')].find((m) => m.textContent.includes('Borrar'));
    if (!item) fail('el clic derecho no ofrece Borrar');
    else {
      item.click();
      await until(() => modal() && !modal().querySelector('.kr-form'), 2000);
      await sleep(dur('slow') + 100);
      const si = [...modal().querySelectorAll('.rad-modal-actions .rad-button')].find((b) => b.textContent.includes('Borrar'));
      si?.click();
      if (!(await until(() => !estado.tablas().consumo.some((x) => x.fecha === '2026-12-04'), 4000))) fail('el consumo no se borró');
      await settle();
      if (filas(tablaConsumo()).some((f) => f.textContent.includes('04/12/2026'))) fail('la fila borrada sigue en la tabla');
    }
  }
  revisarDesbordes(vista('registro'), 'Registro');

  /* 4. Informes: el más nuevo arriba y elegido; cambiar es un relevo EN ORDEN. */
  await ir('informes');
  await until(() => vista('informes').querySelectorAll('.kr-inf-item').length === 2, 3000);
  const items = vista('informes').querySelectorAll('.kr-inf-item');
  if (items.length !== 2) fail(`hay ${items.length} informes en la lista, no 2`);
  else {
    if (items[0].getAttribute('aria-current') !== 'true' || !items[0].textContent.includes('06/12/2026')) fail('el elegido al abrir no es el más nuevo');
    // (## en el informe es un h3 en la app: el h2 es del #)
    if (!(await until(() => vista('informes').querySelector('.kr-inf-cuerpo h3')?.textContent.includes('6/12'), 3000))) fail('no se ve el informe del 6/12');
    const cuerpo = vista('informes').querySelector('.kr-inf-cuerpo');
    if (!cuerpo.querySelector('table') || !cuerpo.querySelector('strong')) fail('el markdown del informe no armó la tabla o la negrita');
    items[1].click();
    let encimados = 0;
    for (const t0 = performance.now(); performance.now() - t0 < dur('fast') + dur('base') + 300;) {
      const visibles = [...cuerpo.children].filter((n) => op(n) > 0.04);
      if (visibles.length > 1) encimados++;
      await frame();
    }
    if (encimados) fail(`dos informes a la vista a la vez en ${encimados} cuadros`);
    await settle();
    if (!alive(cuerpo.querySelectorAll('h3')).some((x) => x.textContent.includes('29/11'))) fail('no se ve el informe del 29/11');
  }

  /* 4b. Un cambio en los CSV no toca el informe que se está leyendo. */
  {
    const leido = alive(vista('informes').querySelector('.kr-inf-cuerpo').children)[0];
    await estado.agregar('consumo', { fecha: '2026-12-03', consumo_usd: '0.1', credito_diem_usd: '0', nota: 'humo' });
    await sleep(900); // el vigía espera 300 ms
    if (!leido?.isConnected || leido.hasAttribute('data-rad-leaving')) fail('un cambio en los CSV rehízo el informe que se estaba leyendo');
    const i = estado.tablas().consumo.findIndex((x) => x.nota === 'humo');
    await estado.borrar('consumo', { ...estado.tablas().consumo[i], _i: i });
    if (estado.tablas().consumo.some((x) => x.nota === 'humo')) fail('no se borró la fila de prueba');
    const { aPesos } = await import(new URL('/registro.js', location.href).href);
    const casos = { '50.000': '50000', '1.234.567': '1234567', '12.345,67': '12345.67', '0,5': '0.5', '1500.5': '1500.5', '$ 900': '900' };
    for (const [t, v] of Object.entries(casos)) if (aPesos(t) !== v) fail(`«${t}» en pesos se leyó ${aPesos(t)}, no ${v}`);
  }

  /* 5. Ajustes: la clave privada se rechaza; la dirección y la llave se guardan y se leen. */
  const vistaAntes = document.querySelector('.rad-tab[aria-current="page"]')?.dataset.view;
  pestaña('ajustes').click();
  await until(() => document.querySelector('.rad-overlays .kr-ajustes'), 2000);
  await sleep(dur('slow') + 200);
  const aj = document.querySelector('.rad-overlays .kr-ajustes');
  if (!aj) fail('Ajustes no abrió');
  else {
    if (document.querySelector('.rad-tab[aria-current="page"]')?.dataset.view !== vistaAntes) fail('abrir Ajustes cambió la vista de atrás');
    const tarjeta = (k) => aj.querySelector(`[data-k="${k}"]`).closest('.kr-aj-tarjeta');
    const guardarEn = (k) => tarjeta(k).querySelector('[data-accion="guardar"]');
    const errorDe = (k) => tarjeta(k).querySelector('.rad-field').textContent;

    // Una cadena con FORMA de clave privada (no es la de nadie): no se guarda.
    escribir(aj.querySelector('[data-k="billetera"]'), `0x${'ab'.repeat(32)}`);
    guardarEn('billetera').click();
    await until(() => errorDe('billetera').includes('CLAVE PRIVADA'), 3000);
    if (!errorDe('billetera').includes('CLAVE PRIVADA')) fail('una clave privada no se rechazó con el aviso');
    if (estado.billetera().configurada) fail('se guardó algo con forma de clave privada');

    escribir(aj.querySelector('[data-k="billetera"]'), DIRECCION);
    guardarEn('billetera').click();
    if (!(await until(() => estado.saldosBilletera()?.eth > 0, 6000))) fail(`la billetera no se leyó: ${JSON.stringify(estado.errores())}`);
    await settle();
    const estadoBil = shown(tarjeta('billetera').querySelector('.kr-aj-estado'));
    if (estadoBil !== 'Guardada (0x1111…1111)') fail(`el estado de la billetera dice «${estadoBil}»`);
    if (aj.querySelector('[data-k="billetera"]').value) fail('el campo de la dirección no se vació al guardar');

    // Una llave de inferencia: la facturación le contesta 401, pero sirve.
    // El saldo sale de rate_limits y el aviso dice que falta una llave Admin,
    // no que la llave está mal.
    escribir(aj.querySelector('[data-k="venice"]'), LLAVE_INF);
    guardarEn('venice').click();
    if (!(await until(() => /llave Admin/.test(estado.errores().venice ?? '') && !estado.cargando('venice'), 8000))) fail(`la llave de inferencia no se explicó: ${JSON.stringify(estado.errores())}`);
    if (estado.saldoVenice()?.usd !== 3.5) fail(`con la llave de inferencia el saldo no salió de rate_limits: ${JSON.stringify(estado.saldoVenice())}`);
    await settle();
    const estadoInf = shown(tarjeta('venice').querySelector('.kr-aj-estado'));
    if (estadoInf !== `Guardada (…${LLAVE_INF.slice(-4)}, llave de inferencia)`) fail(`el estado de la llave de inferencia dice «${estadoInf}»`);

    escribir(aj.querySelector('[data-k="venice"]'), LLAVE);
    guardarEn('venice').click();
    if (!(await until(() => estado.saldoVenice()?.usd === 4.25 && !estado.cargando('venice'), 8000))) fail(`Venice no se leyó: ${JSON.stringify(estado.errores())}`);
    await settle();
    if (JSON.stringify(estado.venice()).includes(LLAVE)) fail('la llave volvió en claro al renderer');
    if (aj.querySelector('[data-k="venice"]').value) fail('el campo de la llave no se vació al guardar');
    const estadoVen = shown(tarjeta('venice').querySelector('.kr-aj-estado'));
    if (estadoVen !== `Guardada (…${LLAVE.slice(-4)})`) fail(`el estado de la llave dice «${estadoVen}»`);
    if (!barra().includes('Venice: conectada') || !barra().includes('Base: al día')) fail(`la barra dice «${barra()}»`);

    // Bitcoin: una clave privada (WIF de ejemplo, de nadie) y una dirección de Base se rechazan; la pública se guarda y se lee.
    escribir(aj.querySelector('[data-k="bitcoin"]'), '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ');
    guardarEn('bitcoin').click();
    await until(() => errorDe('bitcoin').includes('CLAVE PRIVADA'), 3000);
    if (!errorDe('bitcoin').includes('CLAVE PRIVADA')) fail('una clave privada de Bitcoin no se rechazó con el aviso');
    escribir(aj.querySelector('[data-k="bitcoin"]'), DIRECCION);
    guardarEn('bitcoin').click();
    await until(() => errorDe('bitcoin').includes('Base'), 3000);
    if (!errorDe('bitcoin').includes('Base')) fail('una dirección de Base en el campo de Bitcoin no se explicó');
    if (estado.bitcoin().configurada) fail('se guardó algo que no es una dirección de Bitcoin');
    escribir(aj.querySelector('[data-k="bitcoin"]'), DIR_BTC);
    guardarEn('bitcoin').click();
    if (!(await until(() => estado.saldosBitcoin()?.btc === 0.0002 && estado.tablas().bitcoin?.length === 1 && !estado.cargando('movimientosBtc'), 8000))) fail(`la billetera de Bitcoin no se leyó: ${JSON.stringify({ saldos: estado.saldosBitcoin(), filas: estado.tablas().bitcoin?.length, errores: estado.errores() })}`);
    // Al guardarla, el retiro de BTC de Binance pasa a decir «tu billetera».
    if (!(await until(() => estado.tablas().binance?.some((x) => x.ref === 'W-HUMO-3' && x.destino.startsWith('tu billetera')) && !estado.cargando('binance'), 8000))) fail('el retiro de BTC no pasó a «tu billetera» al guardar la dirección');
    await settle();
    const estadoBtc = shown(tarjeta('bitcoin').querySelector('.kr-aj-estado'));
    if (estadoBtc !== 'Guardada (bc1qhu…umhu)') fail(`el estado de la billetera de Bitcoin dice «${estadoBtc}»`);
    if (JSON.stringify(estado.bitcoin()).includes(DIR_BTC)) fail('la dirección de Bitcoin entera volvió al renderer');
    if (!barra().includes('Bitcoin: al día')) fail(`la barra no dice que Bitcoin está al día: «${barra()}»`);

    // «Buscar actualizaciones»: la de desarrollo lo dice y el rótulo vuelve UNA vez.
    const busca = aj.querySelector('[data-accion="actualizar"]');
    const msgAct = busca?.parentElement.querySelector('.kr-aj-estado');
    if (!busca) fail('Ajustes no tiene «Buscar actualizaciones»');
    else {
      // Mientras busca, el botón se apaga con la luz del reborde y NO cambia de
      // rótulo ni de ancho (con «Buscando…» se achicaba; Fran, 3/12/2026).
      const ancho0 = busca.getBoundingClientRect().width;
      busca.click();
      if (!busca.disabled || busca.getAttribute('aria-busy') !== 'true') fail(`al buscar, el botón no se apagó con la luz (disabled ${busca.disabled}, aria-busy ${busca.getAttribute('aria-busy')})`);
      let otroAncho = 0;
      let otroRotulo = '';
      const mirar = () => {
        const w = busca.getBoundingClientRect().width;
        if (Math.abs(w - ancho0) > 0.5) otroAncho = w;
        const t = busca.querySelector('.rad-swap').textContent;
        if (t !== 'Buscar actualizaciones') otroRotulo = t;
      };
      // (la de desarrollo lo dice; la empaquetada de prueba es un «dir» sin
      // app-update.yml, así que contesta que no pudo saber, o lo que diga GitHub)
      const contesto = () => (EMPAQUETADA ? /Al día|No se pudo saber|Hay una versión/ : /desarrollo/).test(shown(msgAct));
      if (!(await until(() => { mirar(); return contesto() && busca.getAttribute('aria-busy') !== 'true'; }, 15000))) fail(`la búsqueda de actualizaciones quedó «${shown(msgAct)}»`);
      if (otroAncho) fail(`el botón de actualizar cambió de ancho al buscar: ${ancho0} → ${otroAncho}`);
      if (otroRotulo) fail(`el botón de actualizar cambió de rótulo al buscar: «${otroRotulo}»`);
      if (busca.disabled) fail('el botón de actualizar quedó apagado después de buscar');
      await settle();
      if (shown(busca.querySelector('.rad-swap')) !== 'Buscar actualizaciones') fail(`el rótulo del botón quedó «${shown(busca.querySelector('.rad-swap'))}»`);
    }
    modal()?.querySelector('.rad-modal-actions .rad-button')?.click();
    await until(() => !document.querySelector('.rad-overlays .kr-ajustes'), 2500);
  }

  /* 6. Lo leído llega a DIEM (el saldo, el staking según Venice y el consumo) y a Bitcoin. */
  await ir('diem');
  if (tileEn('diem', 'saldo') !== 'USD 4,25') fail(`la tarjeta de saldo dice «${tileEn('diem', 'saldo')}»`);
  const detalleStaking = shown(vista('diem').querySelector('.kr-tile[data-k="staking"] .kr-tile-d'));
  if (!detalleStaking.includes('Venice')) fail(`el staking no dice que viene de Venice: «${detalleStaking}»`);
  const consumoRes = filas(vista('diem').querySelectorAll('.kr-tabla')[1]);
  if (!consumoRes.some((f) => f.textContent.includes('API de Venice'))) fail('el consumo de la vista DIEM no muestra lo que trajo Venice');
  revisarDesbordes(vista('diem'), 'DIEM con Venice');
  await ir('bitcoin');
  const bt1 = estado.bitcoinResumen();
  data.bitcoin = { total: bt1.total, enBilletera: bt1.enBilletera, enBinance: bt1.enBinance, hoyArs: bt1.hoyArs };
  if (Math.abs(bt1.total - 0.0003) > 1e-12) fail(`el total de BTC da ${bt1.total}, no 0,0003 (0,0002 en la billetera + 0,0001 en Binance)`);
  if (tileEn('bitcoin', 'btc-total') !== '0,00030000 BTC') fail(`«Bitcoin que tenés» dice «${tileEn('bitcoin', 'btc-total')}»`);
  if (tileEn('bitcoin', 'btc-precio') !== 'USD 90.000') fail(`«Precio de 1 BTC» dice «${tileEn('bitcoin', 'btc-precio')}»`);
  const movsBtc = filas(vista('bitcoin').querySelectorAll('.kr-tabla')[1]);
  if (movsBtc.length !== 1 || !movsBtc[0].textContent.includes('+0,00020000 BTC')) fail(`la tabla de la billetera de Bitcoin no muestra lo recibido: ${movsBtc.map((f) => f.textContent).join(' | ')}`);
  revisarDesbordes(vista('bitcoin'), 'Bitcoin con la billetera');
  // Los movimientos de la red llegan solos al Registro, con la hora.
  if (!(await until(() => estado.tablas().movimientos.length === 7 && !estado.cargando('movimientos'), 10000))) fail(`los movimientos de la red no llegaron: ${estado.tablas().movimientos.length} filas, ${JSON.stringify(estado.errores())}`);
  if (estado.errores().movimientos) fail(`los movimientos dieron error: ${estado.errores().movimientos}`);
  await ir('registro');
  const tablaMovs = tablaDe('Movimientos en la billetera (Base)');
  const swap = filas(tablaMovs).find((f) => f.textContent.includes('(1inch)'));
  if (!swap) fail('el swap de la red no se ve en el Registro');
  else if (!swap.textContent.includes('09:40')) fail(`el swap no muestra su hora: «${swap.textContent}»`);
  // Binance: la tabla con la compra y los retiros, y el aviso en la barra.
  if (!(await until(() => (estado.tablas().binance ?? []).length === 5 && !estado.cargando('binance'), 10000))) fail(`lo de Binance no llegó: ${(estado.tablas().binance ?? []).length} filas, ${JSON.stringify(estado.errores())}`);
  const tablaBn = tablaDe('Binance');
  if (!tablaBn) fail('no hay sección de Binance en el Registro');
  else {
    const compra = filas(tablaBn).find((f) => f.textContent.includes('Compra') && f.textContent.includes('ETH'));
    if (!compra?.textContent.includes('0,008900 ETH')) fail(`la compra de Binance no se ve bien: «${compra?.textContent}»`);
    if (!filas(tablaBn).some((f) => f.textContent.includes('tu billetera'))) fail('el retiro a la billetera no dice «tu billetera»');
    if (tablaBn.closest('.kr-seccion').querySelector('.rad-button[data-tabla]')) fail('la sección de Binance tiene botón Agregar (la escribe solo la app)');
  }
  if (!barra().includes('Binance: al día')) fail(`la barra no dice que Binance está al día: «${barra()}»`);
  const tablaBtc = tablaDe('Movimientos en la billetera de Bitcoin');
  if (!tablaBtc) fail('no hay sección de Bitcoin en el Registro');
  else if (filas(tablaBtc).length !== 1) fail(`la sección de Bitcoin del Registro tiene ${filas(tablaBtc).length} filas, no 1`);
  else {
    // El clic derecho la abre en mempool.space (y deja borrar)
    const f = filas(tablaBtc)[0];
    const c = f.getBoundingClientRect();
    f.dispatchEvent(new MouseEvent('contextmenu', { clientX: c.left + 20, clientY: c.top + 8, bubbles: true, cancelable: true }));
    await until(() => document.querySelector('.rad-menu-item'), 2000);
    const items = [...document.querySelectorAll('.rad-menu-item')].map((m) => m.textContent);
    if (!items.some((t) => t.includes('mempool.space')) || !items.some((t) => t.includes('Borrar'))) fail(`el menú de un movimiento de Bitcoin ofrece: ${items.join(', ')}`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
  }
  revisarDesbordes(vista('registro'), 'Registro con movimientos');
  await ir('resumen');
  data.barra = barra();

  /* 7. La bandeja: cerrar con la X de la titlebar esconde la ventana, la app sigue viva y vuelve. */
  const b0 = await window.rad.invoke('bandeja:estado');
  if (!b0.hay || !b0.visible || !b0.icono) fail(`la app no tiene bandeja, o su ícono no se puede leer: ${JSON.stringify(b0)}`);
  const cerrar = [...document.querySelectorAll('.rad-winbtn')].find((b) => b.getAttribute('aria-label') === 'Cerrar');
  if (!cerrar) fail(`no encuentro el botón de cerrar (${[...document.querySelectorAll('.rad-winbtn')].map((b) => b.getAttribute('aria-label')).join(', ')})`);
  else {
    cerrar.click();
    let b1 = null;
    for (let i = 0; i < 40; i++) { b1 = await window.rad.invoke('bandeja:estado'); if (!b1.visible) break; await sleep(50); }
    if (b1.visible) fail('cerrar la ventana no la escondió en la bandeja');
    // (escondida, la app sigue contestando: no se cerró)
    const t = await window.rad.invoke('datos:todo').catch(() => null);
    if (!t?.registro?.length) fail('con la ventana en la bandeja la app no contesta');
    await window.rad.invoke('bandeja:mostrar');
    let b2 = null;
    for (let i = 0; i < 40; i++) { b2 = await window.rad.invoke('bandeja:estado'); if (b2.visible) break; await sleep(50); }
    if (!b2.visible) fail('la ventana no volvió de la bandeja');
    await sleep(400);
  }
  // El detalle de cada tarjeta va DEBAJO del valor.
  for (const t of vista('resumen').querySelectorAll('.kr-tile')) {
    const v = t.querySelector('.kr-tile-v').getBoundingClientRect();
    const d = t.querySelector('.kr-tile-d').getBoundingClientRect();
    if (d.top < v.bottom - 1) fail(`tarjeta ${t.dataset.k}: el detalle no quedó debajo del valor (${JSON.stringify({ v: [v.top, v.bottom, v.left, v.right], d: [d.top, d.bottom, d.left, d.right] })}, ${t.innerHTML.slice(0, 400)})`);
  }
  revisarSueltas('pasada 1');
  revisarDesbordes(vista('resumen'), 'Resumen con Venice');
  if (VISTA_FINAL) await ir(VISTA_FINAL);
}

if (PASADA === 2) {
  /* Lo de la primera sigue, y lo que escribe otro entra solo. */
  if (estado.venice().estado !== 'lista') fail(`la llave no sobrevivió al reabrir: ${estado.venice().estado}`);
  if (!estado.billetera().configurada) fail('la dirección no sobrevivió al reabrir');
  if (!estado.bitcoin().configurada) fail('la dirección de Bitcoin no sobrevivió al reabrir');
  if (!(await until(() => estado.tablas().registro.some((x) => x.concepto === 'De afuera'), 15000))) fail('el aporte que escribió otro no apareció solo');
  else {
    await until(() => !estado.cargando('venice') && !estado.cargando('precios'), 8000);
    await settle();
    const tile = shown(vista('resumen').querySelector('.kr-tile[data-k="cripto"] .kr-tile-v'));
    if (tile !== '$ 76.234') fail(`la tarjeta de cripto no sumó el de afuera: «${tile}»`);
  }
  revisarSueltas('pasada 2');
}

return { failures, data };
