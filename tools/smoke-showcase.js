// Guion del humo de la vitrina. Corre adentro de la página (con await) y mide
// el shell y el router cuadro por cuadro. Devuelve { failures, data }.

const failures = [];
const data = {};
const fail = (msg) => failures.push(msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Un cuadro, con tope: si la ventana deja de pintar, el guion no se cuelga.
const frame = () => new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 50); });
const view = (id) => document.querySelector(`.rad-view[data-view="${id}"]`);
const item = (id) => document.querySelector(`.rad-rail-item[data-view="${id}"], .rad-tab[data-view="${id}"]`);
const op = (el) => parseFloat(getComputedStyle(el).opacity);
const z = (el) => parseInt(getComputedStyle(el).zIndex, 10) || 0;
const visible = () => [...document.querySelectorAll('.rad-view')].filter((v) => v.dataset.state !== 'hidden').map((v) => v.dataset.view);
const r2 = (n) => Math.round(n * 100) / 100;
// Las duraciones son de la piel: lo que tenga que esperar a que algo termine
// espera lo que diga ella, no un número pensado para classic.
const dur = (name) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--rad-dur-${name}`).trim();
  return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000;
};

const root = document.querySelector('.rad-root');
const NOTA = 'Escrita en la pasada 1 del humo.';

// Segunda pasada (tools/smoke.mjs abre la vitrina otra vez sobre los mismos
// datos): lo de la primera tiene que seguir ahí.
const marker = await window.rad.store.read('smoke');
if (marker?.pass === 1) {
  const visitas = await window.rad.store.read('visitas');
  if (visitas?.veces !== 2) fail(`las visitas dicen ${visitas?.veces}, se esperaba 2`);
  const nota = await window.rad.store.read('nota');
  if (nota?.texto !== NOTA) fail(`la nota guardada dice "${nota?.texto}"`);
  item('datos').click();
  await sleep(400);
  const area = view('datos').querySelector('#sc-nota');
  if (area.value !== NOTA) fail(`el campo de la nota muestra "${area.value}"`);
  if (!/2 veces/.test(view('datos').querySelector('[data-demo="visitas"]').textContent)) fail('la vista no muestra las 2 visitas');
  // Lo último de la pasada 1 se escribió justo antes de cerrar, dentro del
  // debounce: solo llega si el cierre normal bajó lo pendiente.
  const last = await window.rad.store.read('ultimo');
  if (last?.ok !== true) fail('lo que se guardó justo antes de cerrar se perdió (before-quit no bajó lo pendiente)');
  // Esta pasada corre con fonts: { ui: 'google-sans', mono: 'roboto-mono' }
  // de la app, y con la mono que eligió el usuario en la pasada 1
  // (jetbrains-mono, en _apariencia). La de la app le gana a la de fábrica
  // (Google Sans en vez de Inter) y la del usuario le gana a la de la app
  // (JetBrains Mono en vez de Roboto Mono). Las dos van una sola vez adelante
  // de la pila de la piel y cargadas al entrar.
  const raiz2 = getComputedStyle(document.documentElement);
  const mono2 = raiz2.getPropertyValue('--rad-font-mono').trim();
  if (!mono2.startsWith("'JetBrains Mono', ")) fail(`con la mono elegida por el usuario, --rad-font-mono es: ${mono2}`);
  const code2 = document.querySelector('.rad-titlebar-sub');
  if (!getComputedStyle(code2).fontFamily.startsWith('"JetBrains Mono"')) fail(`la titlebar no usa la mono elegida: ${getComputedStyle(code2).fontFamily}`);
  for (const rol of ['ui', 'display']) {
    const pila = raiz2.getPropertyValue(`--rad-font-${rol}`).trim();
    if (!pila.startsWith("'Google Sans'")) fail(`con la interfaz elegida por la app, --rad-font-${rol} es: ${pila}`);
    if (pila.split(',').filter((f) => f.trim() === "'Google Sans'").length > 1) fail(`--rad-font-${rol} repite 'Google Sans': ${pila}`);
  }
  for (const familia of ['Google Sans', 'JetBrains Mono']) {
    if (![...document.fonts].some((f) => f.family.replace(/["']/g, '') === familia && f.status === 'loaded')) fail(`${familia} no estaba cargada al entrar`);
  }
  data.monoElegida = mono2;

  // Esta pasada corre con las vistas como pestañas en la titlebar
  // (nav: 'titlebar'): no hay rail, el escenario gana ese ancho, la pestaña
  // activa muestra su rótulo y las demás solo el ícono, con el rótulo en el
  // tooltip. Al cambiar, el rótulo se despliega de a poco.
  {
    const shellEl = document.querySelector('.rad-shell');
    const tabsEl = document.querySelector('.rad-titlebar > .rad-tabs');
    const tabs = [...document.querySelectorAll('.rad-tab')];
    const labelW = (tab) => tab.querySelector('.rad-tab-label').getBoundingClientRect().width;
    const labelOp = (tab) => op(tab.querySelector('.rad-tab-label > span'));
    const current = () => tabs.filter((t) => t.getAttribute('aria-current') === 'page');
    if (shellEl.dataset.nav !== 'titlebar' || !tabsEl) fail(`la vitrina no armó las pestañas en la titlebar (nav "${shellEl.dataset.nav}")`);
    if (document.querySelector('.rad-rail')) fail('con las pestañas en la titlebar quedó además el rail');
    if (tabs.length !== document.querySelectorAll('.rad-view, .rad-tab').length - document.querySelectorAll('.rad-view').length || tabs.length < 5) fail(`hay ${tabs.length} pestañas`);
    const stageBox = document.querySelector('.rad-stage').getBoundingClientRect();
    if (stageBox.left > 24) fail(`sin rail, el escenario sigue empezando en ${r2(stageBox.left)}`);
    if (!document.querySelector('.rad-titlebar-title') || tabsEl.getBoundingClientRect().left <= document.querySelector('.rad-titlebar-head').getBoundingClientRect().right) fail('las pestañas no van después del nombre de la app');
    if (getComputedStyle(tabsEl).webkitAppRegion !== 'no-drag' || getComputedStyle(document.querySelector('.rad-titlebar')).webkitAppRegion !== 'drag') fail('las pestañas tienen que quedar fuera de la zona de arrastre de la titlebar, y el resto adentro');
    const winBox = document.querySelector('.rad-winbtns').getBoundingClientRect();
    if (Math.abs(window.innerWidth - winBox.right) > 0.5 || tabs.at(-1).getBoundingClientRect().right > winBox.left) fail('los botones de la ventana no quedaron contra el borde, o las pestañas los pisan');

    const now = current();
    if (now.length !== 1) fail(`hay ${now.length} pestañas marcadas como activas`);
    else {
      const active = now[0];
      if (labelW(active) < 12 || labelOp(active) !== 1) fail(`la pestaña activa no muestra su rótulo (ancho ${r2(labelW(active))}, opacidad ${labelOp(active)})`);
      if (active.hasAttribute('data-rad-tip')) fail('la pestaña activa, que ya muestra su rótulo, lo repite en un tooltip');
      const rest = tabs.filter((t) => t !== active);
      const open = rest.find((t) => labelW(t) > 0.5 || labelOp(t) !== 0);
      if (open) fail(`una pestaña inactiva deja ver su rótulo: «${open.textContent}» mide ${r2(labelW(open))} px`);
      const untipped = rest.find((t) => t.getAttribute('data-rad-tip') !== t.textContent);
      if (untipped) fail(`la pestaña «${untipped.textContent}» no dice su nombre en el tooltip`);
      const widths = new Set(rest.map((t) => r2(t.getBoundingClientRect().width)));
      if (widths.size !== 1) fail(`las pestañas plegadas no miden lo mismo: ${[...widths].join(', ')}`);

      // Cambiar de pestaña: el rótulo nuevo se despliega de a poco y el
      // viejo se pliega; al terminar, la vista y la statusbar acompañan.
      const target = rest[1];
      const final = [];
      target.click();
      for (const t0 = performance.now(); performance.now() - t0 < dur('base') + 120;) { await frame(); final.push(labelW(target)); }
      await sleep(dur('base') + dur('fast') + 160);
      const full = labelW(target);
      if (!final.some((w) => w > 1 && w < full - 1)) fail(`el rótulo de la pestaña apareció de golpe: ${final.slice(0, 8).map(r2).join(' → ')} → ${r2(full)}`);
      if (target.getAttribute('aria-current') !== 'page' || labelOp(target) !== 1 || labelW(active) > 0.5) fail('después de cambiar, la pestaña nueva no quedó desplegada o la vieja no se plegó');
      if (visible().join() !== target.dataset.view) fail(`la pestaña «${target.dataset.view}» no trajo su vista: se ve ${visible().join()}`);
      const left = document.querySelector('.rad-status-left > :not(.rad-swap-out)')?.textContent;
      if (left !== target.textContent) fail(`la statusbar dice "${left}" con la pestaña «${target.textContent}»`);
      // Las flechas recorren las pestañas.
      target.focus();
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      if (document.activeElement !== tabs[(tabs.indexOf(target) + 1) % tabs.length]) fail('la flecha derecha no pasó el foco a la pestaña siguiente');
      data.pestanas = `${tabs.length} en la titlebar; plegada ${[...widths][0]} px, «${target.textContent}» desplegada ${r2(target.getBoundingClientRect().width)} px (${final.filter((_, i) => i % 3 === 0).map((w) => Math.round(w)).join(' → ')})`;
    }
  }
  // Esta pasada arranca sin RAD_SKIN: la piel es la que se eligió en la 1.
  data.piel = window.rad.skin.id;
  window.rad.store.write('smoke', { pass: 2 });
  // Para la captura de esta pasada: las dos fuentes mono, lado a lado.
  item('texto').click();
  await sleep(350);
  view('texto').querySelector('.sc-monos').scrollIntoView({ block: 'center' });
  await sleep(400);
  data.persistencia = `visitas ${visitas?.veces}, nota "${nota?.texto}", último guardado ${last?.ok ? 'llegó' : 'perdido'}`;
  return { failures, data };
}

// Sin elección de la app, van las de fábrica de Rad (core 0.22.0): Inter en la
// interfaz y los títulos, Roboto Mono en los datos, con cualquier piel, una
// sola vez adelante de la pila (classic ya las trae primeras) y cargadas al
// entrar: font-display block, el texto no cambia de forma a la vista.
{
  const raiz = getComputedStyle(document.documentElement);
  const pilas = { ui: "'Inter'", display: "'Inter'", mono: "'Roboto Mono'" };
  for (const [rol, primera] of Object.entries(pilas)) {
    const pila = raiz.getPropertyValue(`--rad-font-${rol}`).trim();
    if (!pila.startsWith(`${primera}, `)) fail(`sin elección, --rad-font-${rol} es: ${pila}`);
    const veces = pila.split(',').filter((f) => f.trim() === primera).length;
    if (veces > 1) fail(`--rad-font-${rol} repite ${primera} (${veces} veces): ${pila}`);
  }
  const sub = document.querySelector('.rad-titlebar-sub');
  if (!sub) fail('no está el subtítulo de la titlebar (en mono)');
  else if (!getComputedStyle(sub).fontFamily.startsWith('"Roboto Mono"')) fail(`sin elección, la titlebar no usa Roboto Mono: ${getComputedStyle(sub).fontFamily}`);
  if (!getComputedStyle(document.body).fontFamily.startsWith('Inter')) fail(`sin elección, el cuerpo no usa Inter: ${getComputedStyle(document.body).fontFamily}`);
  for (const familia of ['Inter', 'Roboto Mono']) {
    if (![...document.fonts].some((f) => f.family.replace(/["']/g, '') === familia && f.status === 'loaded')) fail(`${familia} no estaba cargada al entrar`);
  }
}

// 0. Arranque: la raíz entró y se apagó su animación; una sola vista visible.
if (!root.classList.contains('is-settled')) fail('la raíz no quedó asentada (falta is-settled)');
if (getComputedStyle(root).animationName !== 'none') fail(`la raíz sigue con animación: ${getComputedStyle(root).animationName}`);
if (visible().join() !== 'planos') fail(`al arrancar se ven: ${visible().join()}`);
// Una vista tiene que tapar: el fundido deja a la que se va encima de la
// nueva, y si su fondo es translúcido (una piel de vidrio que pintó el
// escenario con un velo suelto) se ven los dos contenidos encimados.
const viewBg = getComputedStyle(view('planos')).backgroundColor;
const viewAlpha = viewBg.startsWith('rgba') ? parseFloat(viewBg.split(',')[3]) : viewBg === 'transparent' ? 0 : 1;
if (viewAlpha < 1) fail(`la vista no tapa (fondo ${viewBg}): el fundido entre vistas dejaría ver dos contenidos a la vez`);

// 0b. Los botones de ventana: el botón entero llega al canto (la esquina de
// arriba a la derecha sigue siendo cerrar) y lo que se pinta es una pastilla
// más chica adentro, separada de los bordes.
{
  const close = document.querySelector('.rad-winbtn-close');
  // Sin rad.start({ lang }), los textos que pone el núcleo salen en castellano.
  if (close.getAttribute('aria-label') !== 'Cerrar' || document.documentElement.lang !== 'es' || window.rad.lang !== 'es') {
    fail(`sin elegir idioma el núcleo no quedó en castellano: cerrar dice "${close.getAttribute('aria-label')}", lang "${document.documentElement.lang}", rad.lang "${window.rad.lang}"`);
  }
  const box = close.getBoundingClientRect();
  const plate = getComputedStyle(close, '::before');
  const plateH = parseFloat(plate.height);
  const air = parseFloat(plate.right);
  const top = parseFloat(plate.top);
  if (Math.abs(window.innerWidth - box.right) > 0.5 || box.top > 0.5) fail(`el botón de cerrar no llega a la esquina: termina en ${r2(box.right)} de ${window.innerWidth}, arriba ${r2(box.top)}`);
  if (document.elementFromPoint(window.innerWidth - 1, 1)?.closest('.rad-winbtn') !== close) fail('la esquina de arriba a la derecha no es el botón de cerrar');
  if (!(plateH > 12 && plateH < box.height - 4)) fail(`la pastilla del botón de ventana mide ${plateH} de alto y el botón ${box.height}: tiene que ser más chica`);
  if (!(air >= 3 && top >= 3)) fail(`la pastilla del botón de ventana no tiene aire: ${air} al costado, ${top} arriba`);
  if (Math.abs(top * 2 + plateH - box.height) > 1) fail(`la pastilla del botón de ventana no está centrada: ${top} arriba, alto ${plateH}, botón ${box.height}`);
  if (parseFloat(plate.borderTopLeftRadius) > 0 && getComputedStyle(close).backgroundColor !== 'rgba(0, 0, 0, 0)') fail('el botón de ventana entero tiene fondo: lo que se pinta es la pastilla');
  data.botonesDeVentana = `botón ${Math.round(box.width)}x${Math.round(box.height)}, pastilla ${Math.round(parseFloat(plate.width))}x${Math.round(plateH)} con ${air} px de aire`;
}

// 1. Fundido planos -> texto, muestreado cuadro por cuadro.
item('texto').click();
const fade = [];
for (const t0 = performance.now(); performance.now() - t0 < 420;) {
  await frame();
  const n = view('texto');
  const o = view('planos');
  fade.push({ nueva: op(n), vieja: op(o), estado: o.dataset.state, encima: z(o) > z(n) });
}
if (fade.some((s) => s.nueva !== 1)) fail('la vista nueva no estuvo entera desde el primer cuadro');
if (fade.some((s) => s.estado === 'leaving' && !s.encima)) fail('la vista que se va no quedó encima de la nueva');
// Solo mientras se va: ya oculta, su opacidad vuelve a 1 sin verse.
const leaving = fade.filter((s) => s.estado === 'leaving');
for (let i = 1; i < leaving.length; i++) {
  if (leaving[i].vieja > leaving[i - 1].vieja + 0.001) { fail('la opacidad de la vieja subió durante el fundido'); break; }
}
if (leaving.length < 3) fail(`el fundido duró ${leaving.length} cuadros: casi no se vio`);
if (fade.some((s) => s.estado === 'hidden' && s.vieja === 1 && fade.indexOf(s) > 0 && fade[fade.indexOf(s) - 1].estado === 'leaving' && fade[fade.indexOf(s) - 1].vieja > 0.15)) {
  fail('la vieja se ocultó de golpe sin haber llegado casi a 0');
}
if (fade.at(-1).estado !== 'hidden') fail(`la vieja terminó en estado ${fade.at(-1).estado}, no hidden`);
data.fundido = fade.filter((s) => s.estado === 'leaving').map((s) => r2(s.vieja)).join(' → ');

// 2. Ida y vuelta rápida: texto -> acento y, a los 60 ms, de vuelta a texto.
item('acento').click();
await sleep(60);
const before = op(view('texto'));
item('texto').click();
const back = [];
for (const t0 = performance.now(); performance.now() - t0 < 360;) {
  await frame();
  back.push(op(view('texto')));
}
for (let i = 1; i < back.length; i++) {
  if (back[i] < back[i - 1] - 0.001) { fail('la vista que vuelve bajó en vez de subir'); break; }
}
if (back[0] < before - 0.05) fail(`la vista que vuelve saltó de ${r2(before)} a ${r2(back[0])}`);
await sleep(80);
if (visible().join() !== 'texto') fail(`después de volver se ven: ${visible().join()}`);
data.vuelta = `desde ${r2(before)}: ${back.filter((_, i) => i % 3 === 0).map(r2).join(' → ')}`;

// 3. Dos cambios seguidos: la segunda que se va queda DEBAJO de la primera.
item('forma').click();
await sleep(40);
item('movimiento').click();
await frame();
const zt = z(view('texto'));
const zf = z(view('forma'));
const zm = z(view('movimiento'));
if (!(zt > zf && zf > zm)) fail(`el apilado de los que se van está mal: texto ${zt}, forma ${zf}, movimiento ${zm}`);
await sleep(400);
if (visible().join() !== 'movimiento') fail(`después de la cadena se ven: ${visible().join()}`);

// 4. La statusbar y el indicador del rail se pusieron al día.
await sleep(300);
const live = document.querySelector('.rad-status-left > :not(.rad-swap-out)');
if (live?.textContent !== 'Movimiento') fail(`la statusbar dice "${live?.textContent}", no "Movimiento"`);
if (document.querySelectorAll('.rad-status-left > *').length !== 1) fail('quedaron restos de relevos viejos en la statusbar');
const ind = document.querySelector('.rad-rail-indicator');
const ty = new DOMMatrix(getComputedStyle(ind).transform).m42;
if (Math.abs(ty - item('movimiento').offsetTop) > 0.5) fail(`el indicador quedó en ${ty}, el item está en ${item('movimiento').offsetTop}`);

// 4b. El relevo del mensaje de la statusbar (lado derecho), cuadro por
// cuadro: lo viejo termina de irse antes de que asome lo nuevo (nunca las dos
// frases encimadas), y lo nuevo no salta de costado cuando lo viejo sale del
// DOM (el lado derecho está alineado a la derecha).
const right = document.querySelector('.rad-status-right');
const statusBtn = view('movimiento').querySelector('[data-demo="status"]');
const relay = async () => {
  statusBtn.click();
  const frames = [];
  for (const t0 = performance.now(); performance.now() - t0 < 520;) {
    await frame();
    const kids = [...right.children];
    const out = kids.find((k) => k.classList.contains('rad-swap-out'));
    const live = kids.find((k) => !k.classList.contains('rad-swap-out'));
    // El borde del TEXTO (un Range), no de la caja: la caja del ítem se
    // estira al ancho de la celda y no muestra dónde quedó pintada la frase.
    let edge = 0;
    if (live) { const r = document.createRange(); r.selectNodeContents(live); edge = r.getBoundingClientRect().right; }
    frames.push({ out: out ? op(out) : 0, live: live ? op(live) : 0, edge });
  }
  return frames;
};
for (let round = 1; round <= 2; round++) {
  const frames = await relay();
  const both = Math.max(...frames.map((f) => Math.min(f.out, f.live)));
  if (both > 0.08) fail(`relevo ${round} de la statusbar: lo viejo y lo nuevo se ven a la vez (los dos por encima de ${r2(both)})`);
  const shown = frames.filter((f) => f.live > 0.02);
  const jump = Math.max(0, ...shown.slice(1).map((f, i) => Math.abs(f.edge - shown[i].edge)));
  if (jump > 0.5) fail(`relevo ${round} de la statusbar: el texto nuevo saltó ${r2(jump)} px de costado`);
  if (round === 1) data.statusbar = frames.filter((_, i) => i % 2 === 0).map((f) => `${r2(f.out)}/${r2(f.live)}@${Math.round(f.edge)}`).join(' ');
  await sleep(200);
}

// 4c. El anillo de carga: entra fundiéndose, la luz avanza a la velocidad de
// su vuelta, todos los trazos comparten la cabeza, dos anillos van en fase,
// uno que vuelve a prenderse releva al que se iba sin salto, y al apagarse
// no queda nada.
{
  const { setBusy, isBusy } = await import('/@core/busy.js');
  const mov = view('movimiento');
  const card = mov.querySelector('[data-demo="busy-card"]');
  const bar = mov.querySelector('[data-demo="ask"]');
  const rings = (el) => [...el.querySelectorAll(':scope > .rad-busy')];
  const alive = (el) => rings(el).find((r) => !r.hasAttribute('data-rad-leaving') && r.dataset.state !== 'closing');
  const lineRects = (ring) => [...ring.querySelectorAll('.rad-busy-line rect')];
  const mod1 = (n) => ((n % 1) + 1) % 1;
  // Dónde va la cabeza de un trazo, en vueltas (0..1): su largo menos su corrimiento.
  const posOf = (rect) => {
    const cs = getComputedStyle(rect);
    return mod1(parseFloat(cs.getPropertyValue('--rad-a-len')) - parseFloat(cs.strokeDashoffset.replace('calc(', '')));
  };
  const pos = (ring) => posOf(lineRects(ring).at(-1));
  const near = (a, b, tol) => Math.min(mod1(a - b), mod1(b - a)) <= tol;

  setBusy(card, true);
  await frame();
  const ring = alive(card);
  if (!ring) fail('el anillo de carga no apareció');
  else {
    if (card.getAttribute('aria-busy') !== 'true' || !isBusy(card)) fail('lo que carga no quedó marcado (aria-busy / isBusy)');
    if (op(ring) > 0.9) fail(`el anillo apareció de golpe (opacidad ${r2(op(ring))} en el primer cuadro)`);
    const lap = parseFloat(getComputedStyle(lineRects(ring)[0]).animationDuration) * 1000;
    const heads = lineRects(ring).map(posOf);
    if (heads.some((h) => !near(h, heads[0], 0.004))) fail(`los trazos del anillo no comparten la cabeza: ${heads.map(r2).join(', ')}`);
    const t0 = performance.now();
    const p0 = pos(ring);
    await sleep(240);
    const moved = mod1(pos(ring) - p0);
    const expected = (performance.now() - t0) / lap;
    if (!(moved > 0.01)) fail(`la luz del anillo no avanza (se movió ${r2(moved)} de vuelta en 240 ms)`);
    else if (Math.abs(moved - expected) > 0.02) fail(`la luz avanzó ${r2(moved)} de vuelta, por su vuelta de ${Math.round(lap)} ms tocaba ${r2(expected)}`);

    // Otro elemento que empieza a cargar más tarde gira con el primero.
    setBusy(bar, true);
    await frame();
    const second = alive(bar);
    if (!second) fail('el segundo anillo no apareció');
    else {
      if (!near(pos(second), pos(ring), 0.012)) fail(`dos anillos no van en fase: ${r2(pos(ring))} y ${r2(pos(second))}`);
      // Una píldora no puede salir elipse: el redondeo tiene tope en medio alto.
      const rx = parseFloat(getComputedStyle(lineRects(second)[0]).rx);
      if (!(rx > 4 && rx <= bar.offsetHeight / 2 + 0.5)) fail(`el contorno de la barra redondeada tiene rx ${rx}, y la barra mide ${bar.offsetHeight} de alto`);
    }

    await sleep(dur('slow') + 80);
    if (!ring.classList.contains('is-settled') || op(ring) !== 1) fail('el anillo no terminó de entrar');

    // Se apaga y, antes de que termine de irse, vuelve a prenderse.
    setBusy(card, false);
    await frame();
    if (!ring.isConnected) fail('el anillo se fue de golpe (salió del DOM sin fundirse)');
    if (card.hasAttribute('aria-busy')) fail('quedó aria-busy después de apagar');
    setBusy(card, true);
    await frame();
    const again = alive(card);
    if (!again || again === ring) fail('volver a prender no trajo un anillo nuevo');
    else if (ring.isConnected && !near(pos(again), pos(ring), 0.012)) fail(`el anillo que releva no va en fase con el que se va: ${r2(pos(ring))} y ${r2(pos(again))}`);
    await sleep(dur('slow') + 200);
    if (rings(card).length !== 1) fail(`después del relevo quedaron ${rings(card).length} anillos`);
    data.anillo = `vuelta ${Math.round(lap)} ms, avanzó ${r2(moved)} (tocaba ${r2(expected)}), cabeza en ${r2(heads[0])}`;
  }
  setBusy(card, false);
  setBusy(bar, false);
  await sleep(dur('slow') + 200);
  if (mov.querySelector('.rad-busy')) fail('quedó un anillo de carga en el DOM después de apagar');
  if (card.classList.contains('rad-busy-host') || bar.classList.contains('rad-busy-host')) fail('quedó la clase rad-busy-host después de apagar');
}

// 4d. Una lista que se pone al día por clave: el primer llenado no entra
// animado; la fila que se va se esfuma en su lugar, fuera del flujo, y recién
// después sale del DOM; la que sigue es el mismo nodo y viaja a su lugar en
// vez de saltar; la nueva entra fundiéndose; y reordenar mueve los nodos, no
// los rehace.
{
  const mov = view('movimiento');
  const list = mov.querySelector('[data-demo="list"]');
  // Con aire abajo: si la vista está scrolleada hasta el fondo, sacar una
  // fila le corre el scroll y la que sigue no cambia de lugar en pantalla.
  // (desde core 0.23.0 lo que scrollea es el cuerpo de la vista)
  const movB = mov.querySelector(':scope > .rad-view-body');
  movB.scrollTop = Math.max(0, movB.scrollHeight - movB.clientHeight - 140);
  await sleep(120);
  const rowsOf =() => [...list.children].filter((r) => !r.hasAttribute('data-rad-leaving'));
  const keys = () => rowsOf().map((r) => r.dataset.radKey).join();
  // Respecto de la lista: sacar una fila puede correr el scroll de la vista.
  const y = (el) => el.getBoundingClientRect().top - list.getBoundingClientRect().top;
  const press = (name) => mov.querySelector(`[data-demo="${name}"]`).click();
  const settle = () => sleep(dur('base') + dur('fast') + 160);

  if (keys() !== '1,2,3,4') fail(`la lista arrancó con las filas ${keys()}`);
  if (rowsOf().some((r) => op(r) !== 1 || r.getAnimations().length)) fail('el primer llenado de la lista entró animado');
  if (getComputedStyle(list).position !== 'relative') fail('la lista no es el marco de las filas que se van');

  const [a, b] = rowsOf();
  const aY = y(a);
  const bY = y(b);
  press('list-drop');
  if (!a.isConnected) fail('la fila quitada salió del DOM de golpe');
  if (getComputedStyle(a).position !== 'absolute') fail('la fila que se va no salió del flujo');
  if (Math.abs(y(a) - aY) > 1) fail(`la fila que se va saltó de ${r2(aY)} a ${r2(y(a))}`);
  if (rowsOf()[0] !== b) fail('la fila que sigue no es el mismo nodo: la lista se rehízo');
  const trip = [];
  const fadeOut = [];
  for (const t0 = performance.now(); performance.now() - t0 < dur('base') + 140;) {
    await frame();
    trip.push(y(b));
    if (a.isConnected) fadeOut.push(op(a));
  }
  if (Math.abs(trip[0] - bY) > (bY - aY) / 2) fail(`la fila que sigue saltó a su lugar nuevo: estaba en ${r2(bY)} y al primer cuadro en ${r2(trip[0])}`);
  for (let i = 1; i < trip.length; i++) if (trip[i] > trip[i - 1] + 0.5) { fail('la fila que viaja retrocedió'); break; }
  if (Math.abs(trip.at(-1) - aY) > 0.5) fail(`la fila que sigue terminó en ${r2(trip.at(-1))}, su lugar es ${r2(aY)}`);
  for (let i = 1; i < fadeOut.length; i++) if (fadeOut[i] > fadeOut[i - 1] + 0.001) { fail('la fila que se va subió de opacidad'); break; }
  if (fadeOut.length < 2) fail('la fila que se va casi no se vio irse');
  await sleep(160);
  if (a.isConnected) fail('la fila quitada quedó en el DOM');
  data.listaViaje = trip.filter((_, i) => i % 3 === 0).map((n) => Math.round(n)).join(' → ');

  press('list-add');
  const added = rowsOf()[0];
  if (added === b) fail('agregar no puso la fila nueva primera');
  await frame();
  if (op(added) > 0.9) fail(`la fila nueva apareció de golpe (opacidad ${r2(op(added))} en el primer cuadro)`);
  if (rowsOf()[1] !== b) fail('agregar rehízo las filas que ya estaban');
  await settle();
  if (op(added) !== 1) fail(`la fila nueva quedó en opacidad ${r2(op(added))}`);

  const antes = rowsOf();
  press('list-shuffle');
  const despues = rowsOf();
  if (despues.length !== antes.length || despues.some((n, i) => n !== antes[antes.length - 1 - i])) fail('dar vuelta la lista rehízo las filas en vez de moverlas');
  await frame();
  if (y(antes[0]) > y(antes.at(-1))) fail('al dar vuelta, la fila de arriba saltó abajo en vez de viajar');
  await settle();
  if (y(antes[0]) < y(antes.at(-1))) fail('al dar vuelta, las filas no terminaron en su lugar');
  data.lista = `${keys()} (4 filas, mismos nodos)`;

  // 4e. El menú contextual: sale con la esquina en el punto del click, con
  // los items de ESA fila; fuera de una fila no abre nada (ni deja pasar el
  // de Chromium); desde el teclado sale de la esquina de la fila con el
  // primero activo, y Escape devuelve el foco.
  const menusNow = () => [...document.querySelectorAll('.rad-overlays .rad-menu')].filter((m) => m.dataset.state === 'open' && !m.hasAttribute('data-rad-leaving'));
  const context = (el, init) => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(ev);
    return ev;
  };
  list.scrollIntoView({ block: 'center' });
  await sleep(120);
  const target = rowsOf()[1];
  const box = target.getBoundingClientRect();
  const pt = { x: Math.round(box.left + 40), y: Math.round(box.top + 10) };
  const ev1 = context(target, { button: 2, clientX: pt.x, clientY: pt.y });
  await frame();
  const ctx = menusNow()[0];
  if (!ev1.defaultPrevented) fail('el click derecho dejó pasar el menú de Chromium');
  if (!ctx) fail('el menú contextual no abrió');
  else {
    if (parseFloat(ctx.style.left) !== pt.x || parseFloat(ctx.style.top) !== pt.y) fail(`el menú contextual salió en (${ctx.style.left}, ${ctx.style.top}), el click fue en (${pt.x}, ${pt.y})`);
    const labels = [...ctx.querySelectorAll('.rad-menu-label')].map((l) => l.textContent).join(' / ');
    if (labels !== 'Subir al principio / Quitar') fail(`el menú contextual trae: ${labels}`);
    if (ctx.querySelector('.rad-menu-item.is-active')) fail('con el mouse, el menú contextual abrió con un item ya activo');
    ctx.querySelector('.rad-menu-item').click();
    await settle();
    if (rowsOf()[0] !== target) fail('elegir «Subir al principio» no subió esa fila (o la rehízo)');
    if (ctx.isConnected) fail('el menú contextual quedó en el DOM');
    data.contextual = `en (${pt.x}, ${pt.y}): ${labels}`;
  }
  const ev2 = context(list, { button: 2, clientX: 5, clientY: 5 });
  await frame();
  if (!ev2.defaultPrevented || menusNow().length) fail('el click derecho fuera de una fila abrió un menú o dejó pasar el de Chromium');
  const kbRow = rowsOf()[2];
  kbRow.focus();
  context(kbRow, { button: 0 });
  await frame();
  const km = menusNow()[0];
  if (!km) fail('el menú contextual no abrió desde el teclado');
  else {
    // Junto a la fila, como de un ancla: abajo, o arriba si abajo no entra.
    const kb = kbRow.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rad-space-1'));
    const wantTop = km.dataset.side === 'top' ? kb.top - gap - km.offsetHeight : kb.bottom + gap;
    if (Math.abs(parseFloat(km.style.left) - kb.left) > 1 || Math.abs(parseFloat(km.style.top) - wantTop) > 1) fail(`desde el teclado el menú salió en (${km.style.left}, ${km.style.top}) hacia ${km.dataset.side}; junto a la fila era (${r2(kb.left)}, ${r2(wantTop)})`);
    if (!km.querySelector('.rad-menu-item.is-active')) fail('desde el teclado el menú contextual abrió sin item activo');
    await sleep(dur('base') + 80);
    km.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await sleep(dur('base') + 160);
    if (km.isConnected) fail('el menú contextual abierto con el teclado quedó en el DOM');
    if (document.activeElement !== kbRow) fail('al cerrar el menú contextual el foco no volvió a la fila');
  }
  // Un item con su propio menú (core 0.29.0): el click derecho sobre él lo
  // abre en ese punto, en lugar del primero, y Escape vuelve al botón de los
  // dos; con la tecla de menú, el del item activo. Uno sin `menu` no abre nada.
  {
    const { openMenu } = await import('/@core/menu.js');
    const boton = document.createElement('button');
    boton.className = 'rad-button';
    list.before(boton);
    const eligio = [];
    const abrir = () => openMenu({ anchor: boton, items: [
      { label: 'Uno', onSelect: () => eligio.push('uno'), menu: () => [{ label: 'Renombrar', onSelect: () => eligio.push('renombrar') }] },
      { label: 'Dos', onSelect: () => eligio.push('dos') },
    ] }).el;
    const rotulos = () => menusNow().map((m) => [...m.querySelectorAll('.rad-menu-label')].map((l) => l.textContent).join('/')).join(' + ');
    const tecla = (m, key) => m.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const m1 = abrir();
    await sleep(dur('base') + 80);
    const [uno, dos] = m1.querySelectorAll('.rad-menu-item');
    const evDos = context(dos, { button: 2, clientX: 60, clientY: 60 });
    await frame();
    if (!evDos.defaultPrevented || rotulos() !== 'Uno/Dos') fail('click derecho en un item sin menú propio: ' + rotulos());
    const c = uno.getBoundingClientRect();
    const p = { x: Math.round(c.left + 20), y: Math.round(c.top + 8) };
    context(uno, { button: 2, clientX: p.x, clientY: p.y });
    await frame();
    const m2 = menusNow()[0];
    if (rotulos() !== 'Renombrar' || parseFloat(m2.style.left) !== p.x || parseFloat(m2.style.top) !== p.y) fail('el menú de un item: ' + rotulos() + ' en (' + m2?.style.left + ', ' + m2?.style.top + '), el click fue en (' + p.x + ', ' + p.y + ')');
    await sleep(dur('base') + 160);
    if (m1.isConnected) fail('el primer menú quedó en el DOM detrás del de su item');
    tecla(m2, 'Escape');
    if (document.activeElement !== boton) fail('al cerrar el menú de un item el foco no volvió al botón');
    await sleep(dur('base') + 160);
    const m3 = abrir();
    await sleep(dur('base') + 80);
    tecla(m3, 'ArrowDown');
    context(m3, { button: 0 });
    await frame();
    const m4 = menusNow()[0];
    if (rotulos() !== 'Renombrar' || !m4.querySelector('.rad-menu-item.is-active')) fail('con la tecla de menú, el del item activo no abrió: ' + rotulos());
    else tecla(m4, 'Enter');
    if (eligio.join() !== 'renombrar') fail('el menú de un item eligió: ' + eligio.join());
    await sleep(dur('base') + 160);
    boton.remove();
  }
}

// 5. Cada vista conserva su scroll. Desde core 0.23.0 lo que scrollea y se
// esfuma es el cuerpo de la vista: la vista es la superficie, opaca y sin
// máscara (si la llevaba, en un fundido se veía la vista de abajo por la
// franja esfumada).
const cuerpoTexto = () => view('texto').querySelector(':scope > .rad-view-body');
item('texto').click();
await sleep(300);
if (!cuerpoTexto()?.classList.contains('rad-scroll') || view('texto').classList.contains('rad-scroll') || getComputedStyle(view('texto')).maskImage !== 'none') fail(`la vista de texto no tiene su cuerpo con scroll (${cuerpoTexto()?.className}), o la vista misma lleva el esfumado (máscara ${getComputedStyle(view('texto')).maskImage})`);
cuerpoTexto().scrollTop = 160;
const kept = cuerpoTexto().scrollTop;
item('planos').click();
await sleep(300);
item('texto').click();
await sleep(300);
if (kept > 0 && cuerpoTexto().scrollTop !== kept) fail(`el scroll de texto volvió en ${cuerpoTexto().scrollTop}, se había dejado en ${kept}`);
data.scroll = `dejado en ${kept}, vuelto en ${cuerpoTexto().scrollTop}`;

// Roboto Mono viaja con Rad: tiene que estar cargada de verdad, no caer a
// la fuente de reserva.
await document.fonts.ready;
const roboto = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Roboto Mono');
if (!roboto.some((f) => f.status === 'loaded')) fail(`Roboto Mono no cargó: ${roboto.map((f) => f.status).join(', ') || 'no está declarada'}`);
const sample = view('texto').querySelector('.sc-mono-roboto');
const w = (family) => { const c = document.createElement('canvas').getContext('2d'); c.font = `13px ${family}`; return c.measureText('0O1lI{}=>').width; };
if (Math.abs(w("'Roboto Mono'") - w('monospace')) < 0.5) fail('Roboto Mono mide igual que la mono de reserva: no se está usando');
data.robotoMono = `${roboto.filter((f) => f.status === 'loaded').length} caras cargadas, muestra en ${getComputedStyle(sample).fontFamily}`;
// Google Sans Code (pedido de Fran, 17/12/2026) también viaja con Rad y se ve en la muestra.
const gsc = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Google Sans Code');
if (!gsc.some((f) => f.status === 'loaded')) fail(`Google Sans Code no cargó: ${gsc.map((f) => f.status).join(', ') || 'no está declarada'}`);
if (Math.abs(w("'Google Sans Code'") - w('monospace')) < 0.5) fail('Google Sans Code mide igual que la mono de reserva: no se está usando');

// ---------- Capas ----------
item('capas').click();
await sleep(350);
const capas = view('capas');
const overlays = () => document.querySelector('.rad-overlays');
const openMenus = () => [...document.querySelectorAll('.rad-overlays .rad-menu')].filter((m) => m.dataset.state === 'open' && !m.hasAttribute('data-rad-leaving'));
const activeLabel = (m) => m.querySelector('.rad-menu-item.is-active .rad-menu-label')?.textContent;
const keyOn = (el, key, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));

// 6. Menú con el teclado: abre con el primero activo, salta el deshabilitado,
// da la vuelta, y Escape lo cierra devolviendo el foco.
const menuBtn = capas.querySelector('[data-demo="menu"]');
menuBtn.focus();
menuBtn.click(); // detail 0, como Enter
await frame();
let menu = openMenus()[0];
if (!menu) fail('el menú no abrió');
else {
  if (menuBtn.getAttribute('aria-expanded') !== 'true') fail('el botón no dice aria-expanded=true');
  if (document.activeElement !== menu) fail('el foco no quedó en el menú');
  const path = [activeLabel(menu)];
  for (let i = 0; i < 3; i++) { keyOn(menu, 'ArrowDown'); path.push(activeLabel(menu)); }
  if (path.join(' > ') !== 'Duplicar > Renombrar > Eliminar > Duplicar') fail(`el recorrido del menú fue: ${path.join(' > ')}`);
  data.menu = path.join(' > ');
  await sleep(250);
  keyOn(menu, 'Escape');
  const out = [];
  for (const t0 = performance.now(); performance.now() - t0 < 140;) { await frame(); out.push(op(menu)); }
  for (let i = 1; i < out.length; i++) if (out[i] > out[i - 1] + 0.001) { fail('la salida del menú subió de opacidad'); break; }
  await sleep(250);
  if (menu.isConnected) fail('el menú quedó en el DOM después de salir');
  if (document.activeElement !== menuBtn) fail('el foco no volvió al botón del menú');
  if (menuBtn.getAttribute('aria-expanded') !== 'false') fail('el botón quedó con aria-expanded=true');
}

// 7. La trampa del ancla: el pointerdown sobre el botón cierra, y el click
// que sigue no lo vuelve a abrir.
menuBtn.click();
await sleep(250);
menuBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
menuBtn.click();
await sleep(300);
if (openMenus().length) fail('el click sobre el ancla volvió a abrir el menú');

// 7b. Con un menú abierto, lo de atrás no scrollea: la rueda fuera del menú
// se frena, y adentro pasa solo si el menú tiene para dónde ir. (Un evento de
// rueda fabricado no scrollea nada: lo que se mira es si el núcleo lo frenó.)
{
  const rueda = (el, deltaY) => { const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
  if (rueda(capas, 100)) fail('sin ningún menú abierto, la rueda está frenada');
  menuBtn.click();
  await sleep(250);
  const m = openMenus()[0];
  if (!m) fail('el menú no abrió (prueba de la rueda)');
  else {
    if (!rueda(capas, 100) || !rueda(document.body, -100)) fail('con un menú abierto, la rueda fuera del menú mueve lo de atrás');
    const item = m.querySelector('.rad-menu-item');
    // un menú corto no tiene qué scrollear: la rueda adentro no sigue de largo a la página
    if (m.scrollHeight <= m.clientHeight && !rueda(item, 100)) fail('la rueda sobre un menú que no scrollea pasa de largo a la página');
    // uno que sí scrollea: adentro anda, hasta su tope
    m.style.maxHeight = '40px';
    await frame();
    if (m.scrollHeight <= m.clientHeight) fail('no se pudo armar un menú que scrollee para probar la rueda');
    else {
      m.scrollTop = 0;
      if (rueda(item, 100)) fail('la rueda adentro de un menú que scrollea está frenada');
      if (!rueda(item, -100)) fail('en el tope de arriba de un menú, la rueda hacia arriba pasa de largo a la página');
      m.scrollTop = m.scrollHeight;
      if (!rueda(item, 100)) fail('en el tope de abajo de un menú, la rueda hacia abajo pasa de largo a la página');
      if (rueda(item, -100)) fail('en el tope de abajo de un menú, la rueda hacia arriba está frenada');
    }
    keyOn(m, 'Escape');
    await sleep(300);
    if (rueda(capas, 100)) fail('con el menú ya cerrado, la rueda sigue frenada');
  }
}

// 8. Cerrar a mitad de la entrada: da vuelta la entrada desde donde iba.
menuBtn.click();
await frame();
menu = openMenus()[0];
await frame();
const mid = op(menu);
keyOn(menu, 'Escape');
const rev = [];
for (const t0 = performance.now(); performance.now() - t0 < 160;) { await frame(); if (menu.isConnected) rev.push(op(menu)); }
if (rev.some((o) => o > mid + 0.02)) fail(`al cerrar a mitad de la entrada la opacidad saltó de ${r2(mid)} a ${r2(Math.max(...rev))}`);
await sleep(250);
if (menu.isConnected) fail('el menú cerrado a mitad de la entrada quedó en el DOM');
data.menuReverso = `desde ${r2(mid)}: ${rev.map(r2).join(' → ')}`;

// 9. Modal: inerte atrás, foco adentro, el Tab da la vuelta, Escape cierra y
// el foco vuelve.
const modalBtn = capas.querySelector('[data-demo="modal"]');
modalBtn.focus();
modalBtn.click();
await frame();
const modal = document.querySelector('.rad-overlays .rad-modal');
if (!modal) fail('el modal no abrió');
else {
  if (!root.inert) fail('la app de atrás no quedó inert con el modal abierto');
  const btns = [...modal.querySelectorAll('.rad-button')];
  if (document.activeElement !== btns.at(-1)) fail('el foco no fue a la acción primaria del modal');
  keyOn(document.activeElement, 'Tab');
  if (document.activeElement !== btns[0]) fail('el Tab no dio la vuelta dentro del modal');
  keyOn(document.activeElement, 'Tab', { shiftKey: true });
  if (document.activeElement !== btns.at(-1)) fail('el Shift+Tab no dio la vuelta dentro del modal');
  await sleep(dur('slow') + 90);
  keyOn(document.activeElement, 'Escape');
  // Ya entró del todo: sale con su salida propia (se achica), no con el
  // atajo de "venía entrando".
  await frame();
  if (modal.dataset.state !== 'closing') fail(`el modal no salió con su salida propia (estado ${modal.dataset.state}${modal.hasAttribute('data-rad-leaving') ? ', atajo de entrada' : ''})`);
  await sleep(400);
  if (document.querySelector('.rad-modal-layer')) fail('el modal quedó en el DOM después de cerrar');
  if (root.inert) fail('la app quedó inert después de cerrar el modal');
  if (document.activeElement !== modalBtn) fail('el foco no volvió al botón que abrió el modal');

  // El foco vuelve SIN el anillo si el modal se abrió con el puntero, aunque
  // lo cierre una tecla (Fran vio el anillo en la fila de un chat después de
  // renombrarlo con Enter); abierto con el teclado, vuelve como siempre. El
  // anillo de verdad necesita teclas de verdad: acá se mira con qué opciones
  // se le devuelve el foco.
  const visto = [];
  const focusOriginal = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (opts) { if (this === modalBtn) visto.push(opts?.focusVisible); return focusOriginal.call(this, opts); };
  try {
    for (const como of ['puntero', 'teclado']) {
      if (como === 'puntero') modalBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      else modalBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      modalBtn.click();
      await frame();
      keyOn(document.activeElement, 'Escape');
      await sleep(400);
    }
  } finally {
    HTMLElement.prototype.focus = focusOriginal;
  }
  if (visto[0] !== false) fail(`un modal abierto con el puntero devolvió el foco pudiendo prender el anillo (focusVisible: ${visto[0]})`);
  if (visto[1] === false) fail('un modal abierto con el teclado devolvió el foco sin el anillo');
  data.modalFoco = `abierto con el puntero, el foco vuelve sin anillo; con el teclado, con (${JSON.stringify(visto)})`;
}

// 10. Toasts: se apilan, uno del medio se va y los demás se acomodan; nunca
// más de cuatro.
const alive = () => [...document.querySelectorAll('.rad-toast')].filter((t) => !t.hasAttribute('data-rad-leaving') && t.dataset.state !== 'closing');
alive().forEach((t) => t._radClose?.());
await sleep(450);
for (const kind of ['info', 'success', 'warning']) {
  capas.querySelector(`[data-demo="toast"][data-kind="${kind}"]`).click();
  await sleep(60);
}
await sleep(450);
const three = alive();
if (three.length !== 3) fail(`había ${three.length} toasts, se esperaban 3`);
else {
  const top0 = three[0].getBoundingClientRect().top;
  const goneBefore = three[1].getBoundingClientRect().top;
  three[1].querySelector('.rad-toast-close').click();
  // Mismo cuadro y el siguiente: el que se va no puede moverse en vertical
  // (sale de costado). Si salta, la pila se achicó y se lo llevó.
  const goneNow = three[1].getBoundingClientRect().top;
  await frame();
  const goneNext = three[1].getBoundingClientRect().top;
  if (Math.abs(goneNow - goneBefore) > 1 || Math.abs(goneNext - goneBefore) > 1) {
    fail(`el toast que se va saltó en vertical: ${Math.round(goneBefore)} → ${Math.round(goneNow)} → ${Math.round(goneNext)}`);
  }
  if (getComputedStyle(three[1]).position !== 'absolute') fail('el toast que se va no salió del flujo');
  await sleep(450);
  if (three[1].isConnected) fail('el toast cerrado quedó en el DOM');
  const top1 = three[0].getBoundingClientRect().top;
  if (!(top1 > top0)) fail('el toast de arriba no bajó a ocupar el lugar');
  data.toasts = `el de arriba bajó ${Math.round(top1 - top0)} px`;
}
// El último que queda: al irse, la pila queda vacía y no se lo puede llevar.
alive().forEach((t) => t._radClose?.());
await sleep(450);
capas.querySelector('[data-demo="toast"][data-kind="info"]').click();
await sleep(450);
const solo = alive()[0];
const soloBefore = solo.getBoundingClientRect().top;
solo._radClose();
await frame();
const soloNext = solo.getBoundingClientRect().top;
if (Math.abs(soloNext - soloBefore) > 1) fail(`el último toast saltó en vertical al irse: ${Math.round(soloBefore)} → ${Math.round(soloNext)}`);
await sleep(450);

capas.querySelector('[data-demo="burst"]').click();
await sleep(1400);
if (alive().length > 4) fail(`quedaron ${alive().length} toasts, el tope es 4`);
// Un nombre de archivo largo, sin espacios, parte renglón adentro del toast
// (se salía por encima de la cruz y de la ventana: Fran, 7/12/2026).
{
  const { toast } = await import('/@core/toast.js');
  toast({ text: 'Spanish_(Spain)_Conversacional_Casual_Friendly_version_final.pdf: no se puede adjuntar.', kind: 'danger' });
  await sleep(dur('slow') + 60);
  const ultimo = alive().at(-1);
  const r = document.createRange();
  r.selectNodeContents(ultimo.querySelector('.rad-toast-text'));
  const pasa = Math.round(r.getBoundingClientRect().right - ultimo.querySelector('.rad-toast-close').getBoundingClientRect().left);
  if (pasa > 0) fail(`el texto de un toast con un nombre largo pasa ${pasa} px por encima de la cruz`);
  ultimo.querySelector('.rad-toast-close').click();
  await sleep(dur('base') + dur('slow'));
}
alive().forEach((t) => t._radClose?.());
await sleep(450);
if (document.querySelector('.rad-toast')) fail('quedaron toasts en el DOM');

// 10b. Un toast con un modal abierto: va por encima de su velo, se ve y se
// puede tocar. (La pila de toasts se crea una vez; un modal abierto después
// quedaba encima por orden de llegada.)
{
  modalBtn.click();
  await sleep(dur('slow') + 160);
  capas.querySelector('[data-demo="toast"][data-kind="info"]').click();
  await sleep(dur('slow') + 200);
  const t = alive()[0];
  const r = t?.getBoundingClientRect();
  const arriba = t ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  if (!t) fail('con un modal abierto no salió el toast');
  else if (arriba?.closest('.rad-toast') !== t) fail(`con un modal abierto, el toast queda debajo de «${arriba?.className}»: no se ve ni se puede tocar`);
  t?.querySelector('.rad-toast-close')?.click();
  await sleep(450);
  if (t?.isConnected) fail('el toast sobre un modal no se pudo cerrar');
  if (!document.querySelector('.rad-modal')) fail('cerrar el toast cerró el modal de atrás');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await sleep(dur('slow') + 200);
  // (la vitrina avisa con un toast cómo se cerró el modal: se limpia)
  alive().forEach((x) => x._radClose?.());
  await sleep(450);
  if (document.querySelector('.rad-toast') || document.querySelector('.rad-modal-layer')) fail('después de probar el toast sobre un modal quedó algo abierto');
  data.toastSobreModal = 'encima del velo, y se cierra';
}

// 11. Tooltip: espera la primera vez, sale enseguida la siguiente.
const tips = capas.querySelectorAll('.rad-iconbutton');
const tipEl = () => [...document.querySelectorAll('.rad-tooltip')].find((t) => t.dataset.state === 'open' && !t.hasAttribute('data-rad-leaving'));
tips[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
await sleep(200);
if (tipEl()) fail('el tooltip apareció sin esperar');
await sleep(450);
const tip = tipEl();
if (!tip) fail('el tooltip no apareció');
else if (tip.textContent !== 'GuardarCtrl+S') fail(`el tooltip dice "${tip.textContent}"`);
tips[0].dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: tips[1] }));
tips[1].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
await frame();
if (tipEl()?.textContent !== 'BuscarCtrl+F') fail('el segundo tooltip no salió enseguida');
tips[1].dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body }));
await sleep(300);
if (document.querySelector('.rad-tooltip')) fail('el tooltip quedó en el DOM');
// Una ruta larga, sin espacios, no se sale del globo (Fran en BlackCode 1.53.0,
// con la de un adjunto): parte después de una barra, y un nombre eterno, donde sea.
{
  const antes = tips[0].getAttribute('data-rad-tip');
  for (const ruta of ['C:\\Users\\alguien\\Desktop\\carpeta\\VIDEOS\\un saludo para probar.mp4', `C:\\${'x'.repeat(90)}.mp4`]) {
    tips[0].setAttribute('data-rad-tip', ruta);
    tips[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    await sleep(900);
    const t = tipEl();
    const caja = t?.getBoundingClientRect();
    const r = document.createRange();
    if (t) r.selectNodeContents(t);
    const sale = t ? Math.max(...[...r.getClientRects()].map((x) => x.right)) - caja.right : NaN;
    if (!t || t.textContent !== `${ruta}Ctrl+S`) fail(`el tooltip de una ruta dice "${t?.textContent}"`);
    else if (sale > 0 || t.scrollWidth > t.clientWidth) fail(`una ruta larga se sale ${sale} px del tooltip`);
    tips[0].dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body }));
    await sleep(300);
  }
  tips[0].setAttribute('data-rad-tip', antes);
}

// 11b. Recorrer rápido (Fran con Tab, nov 2026): cada tooltip se cierra
// cuando todavía está entrando. Ninguno puede quedar pegado.
const tipsNow = () => [...document.querySelectorAll('.rad-tooltip')];
tips[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
await sleep(650); // el primero, con su espera
for (const gap of [0, 16, 40, 80, 120, 200]) {
  for (const t of [tips[1], tips[2], tips[0]]) {
    t.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); // sale enseguida (tibio)
    if (gap) await sleep(gap); else await frame();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); // la tecla lo cierra
  }
}
await sleep(900);
const stuck = tipsNow();
if (stuck.length) fail(`quedaron ${stuck.length} tooltips pegados: ${stuck.map((t) => `"${t.textContent}" (${t.dataset.state}${t.classList.contains('is-settled') ? ', asentado' : ''}${t.hasAttribute('data-rad-leaving') ? ', saliendo' : ''}, opacidad ${r2(op(t))})`).join('; ')}`);
stuck.forEach((t) => t.remove());
if ([...overlays().children].some((c) => c.matches('.rad-menu, .rad-modal-layer, .rad-tooltip'))) fail('quedaron capas abiertas al terminar');

// ---------- Datos ----------
// 12. El puente contesta, la nota se guarda y los nombres del núcleo están
// cerrados para el renderer.
item('datos').click();
await sleep(400);
const datos = view('datos');
const facts = datos.querySelectorAll('[data-demo="info"] dd');
if (facts.length !== 5) fail(`el puente no contestó: ${facts.length} datos`);
else data.puente = [...facts].slice(0, 4).map((d) => d.textContent).join(' · ');
const area = datos.querySelector('#sc-nota');
area.value = NOTA;
area.dispatchEvent(new Event('input', { bubbles: true }));
let reserved = false;
try { await window.rad.store.read('_window'); } catch { reserved = true; }
if (!reserved) fail('el renderer pudo leer un documento reservado del núcleo');
let badChannel = false;
try { await window.rad.invoke('../rad:window', 'close'); } catch { badChannel = true; }
if (!badChannel) fail('el puente aceptó un canal inválido');
window.rad.store.write('smoke', { pass: 1 });

// ---------- Apariencia ----------
// 12b. El panel del núcleo (appearance.js) lista las pieles que ofrece la
// app, marca como elegida y «en uso» la que dice el puente, y «Aplicar» se
// prende solo con un cambio. Guarda lo elegido en _apariencia: en el humo no
// reabre, y la pasada 2 arranca sin RAD_SKIN y tiene que salir con esta piel
// y con la mono que se eligió acá.
item('pieles').click();
const panel = view('pieles').querySelector('.rad-appearance');
if (!panel) fail('no está el panel de apariencia');
await panel?.ready;
await sleep(dur('base') + 120);
const cards = [...view('pieles').querySelectorAll('.rad-appearance-skin')];
const checkedCards = cards.filter((c) => c.getAttribute('aria-checked') === 'true');
const activeCards = cards.filter((c) => c.hasAttribute('data-active'));
const applyBtn = view('pieles').querySelector('.rad-appearance-apply');
if (cards.length < 2) fail(`el panel muestra ${cards.length} pieles, se esperaban al menos 2`);
if (getComputedStyle(panel).opacity !== '1') fail(`el panel quedó con opacidad ${getComputedStyle(panel).opacity} al llenarse`);
if (checkedCards.length !== 1 || checkedCards[0].dataset.skin !== window.rad.skin.id) fail(`la piel elegida del panel es "${checkedCards.map((c) => c.dataset.skin).join()}", el puente dice "${window.rad.skin.id}"`);
if (activeCards.length !== 1 || activeCards[0] !== checkedCards[0]) fail('la piel «en uso» no es una sola o no es la elegida');
if (!applyBtn?.disabled) fail('«Aplicar» está prendido sin ningún cambio');
// Y se VE apagado: un primario deshabilitado se veía prendido en todas las
// pieles (la variante le ganaba a :disabled por orden), sin fondo de acento.
const fondoApagado = applyBtn ? getComputedStyle(applyBtn).backgroundColor : '';
if (!/^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(fondoApagado)) fail(`«Aplicar» apagado conserva el fondo del primario: ${fondoApagado}`);
const otra = cards.find((c) => c.dataset.skin !== window.rad.skin.id);
otra?.click();
if (otra?.getAttribute('aria-checked') !== 'true' || applyBtn?.disabled) fail('elegir otra piel no la marca o no prende «Aplicar»');
checkedCards[0]?.focus();
checkedCards[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
if (document.activeElement !== cards[0] || cards[0].getAttribute('aria-checked') !== 'true') fail('Inicio no eligió la primera piel del grupo');
checkedCards[0]?.click();
if (!applyBtn?.disabled) fail('volver a la piel en uso no apaga «Aplicar»');
if (!view('pieles').querySelector('[data-role="mono"] .rad-select') || !view('pieles').querySelector('[data-role="ui"] .rad-select')) fail('el panel no ofrece las fuentes');
const estado = await window.rad.appearance.get();
if (estado?.fonts?.mono.options.some((o) => o.id === 'cascadia-mono')) fail('Cascadia Mono sigue entre las fuentes');
if (!estado?.fonts?.mono.options.some((o) => o.id === 'jetbrains-mono')) fail('JetBrains Mono no está entre las fuentes');
if (!estado?.fonts?.mono.options.some((o) => o.id === 'google-sans-code')) fail('Google Sans Code no está entre las fuentes');
if (document.querySelector('.rad-titlebar-sub > :not(.rad-swap-out)')?.textContent !== window.rad.skin.name.toLowerCase()) fail('la titlebar no dice el nombre de la piel');
const elegida = await window.rad.appearance.set({ skin: window.rad.skin.id, fonts: { mono: 'jetbrains-mono' } });
if (elegida?.reopen !== false) fail('en el humo, aplicar la apariencia no tiene que reabrir la vitrina');
for (const [que, mala] of [['una piel', { skin: 'no-existe' }], ['Cascadia', { fonts: { mono: 'cascadia-mono' } }], ['una mono en la interfaz', { fonts: { ui: 'roboto-mono' } }]]) {
  let rechazada = false;
  try { await window.rad.appearance.set(mala); } catch { rechazada = true; }
  if (!rechazada) fail(`el panel aceptó ${que} que no corresponde`);
}
data.pieles = `${cards.map((c) => c.dataset.skin).join(', ')}; en uso: ${window.rad.skin.id}; monos: ${estado?.fonts?.mono.options.map((o) => o.id).join(', ')}`;
item('capas').click();
await sleep(400);

// ---------- Controles ----------
item('controles').click();
await sleep(400);
const ctl = view('controles');
const after = (el) => getComputedStyle(el, '::after');
const labelOf = (sel) => ctl.querySelector(sel).closest('label');

// 12c. El respiro de la scrollbar: la pista de un scroll redondeado se separa
// de las puntas lo que diga su --rad-a-scroll-inset, y eso no se hereda a lo
// de adentro (la vista de glass lo tiene, sus tarjetas no).
const notas = ctl.querySelector('textarea.rad-input');
// (desde core 0.23.0 lo que scrollea es el cuerpo de la vista: ahí va el respiro)
const ctlB = ctl.querySelector(':scope > .rad-view-body');
const inset = (el) => getComputedStyle(el).getPropertyValue('--rad-a-scroll-inset').trim();
const track = (el) => getComputedStyle(el, '::-webkit-scrollbar-track');
// El respiro es para las esquinas redondeadas: una piel a filo no lo necesita.
const notasRadius = parseFloat(getComputedStyle(notas).borderTopRightRadius) || 0;
if (notasRadius > 0 && parseFloat(inset(notas)) <= 0) fail(`el textarea es redondeado (${notasRadius}px) y no declara respiro para su scrollbar`);
for (const el of [notas, ctlB]) {
  const t = track(el);
  if (t.marginTop !== inset(el) || t.marginBottom !== inset(el)) fail(`la pista de ${el === ctlB ? 'la vista' : 'el textarea'} tiene margen ${t.marginTop}/${t.marginBottom}, su respiro dice ${inset(el)}`);
}
if (inset(notas.closest('.rad-field')) !== '0px' || inset(ctlB.firstElementChild) !== '0px') fail('el respiro de la scrollbar se heredó a un elemento que no lo declara');
data.scrollbar = `respiro: vista ${inset(ctlB)}, textarea ${inset(notas)}`;

// 13. Check: el click en la etiqueta lo marca y el tilde se dibuja entero.
const vencidos = ctl.querySelector('[data-demo="vencidos"]');
labelOf('[data-demo="vencidos"]').click();
await sleep(320);
if (!vencidos.checked) fail('el check no se marcó con el click en su etiqueta');
const tick = vencidos.nextElementSibling.querySelector('svg');
if (!tick) fail('el check no tiene su tilde dibujado');
else if (parseFloat(getComputedStyle(tick).strokeDashoffset) > 0.01) fail(`el tilde quedó a medio dibujar: ${getComputedStyle(tick).strokeDashoffset}`);
const nativeBox = getComputedStyle(vencidos);
if (nativeBox.opacity !== '0' || parseFloat(nativeBox.width) > 1) fail('el checkbox nativo se ve');

// 14. Switch: el pulgar viaja.
const sonido = ctl.querySelector('[data-demo="sonido"]');
const thumbX = () => new DOMMatrix(after(sonido.nextElementSibling).transform === 'none' ? undefined : after(sonido.nextElementSibling).transform).m41;
const x0 = thumbX();
labelOf('[data-demo="sonido"]').click();
await frame();
const xMid = thumbX();
await sleep(320);
const x1 = thumbX();
if (!sonido.checked) fail('el switch no se prendió');
if (!(x1 > x0 + 4)) fail(`el pulgar del switch no viajó: ${x0} → ${x1}`);
data.switch = `pulgar ${Math.round(x0)} → ${Math.round(xMid)} → ${Math.round(x1)} px`;

// 15. Radio: uno solo por grupo, y el punto crece.
labelOf('[data-demo="orden-nombre"]').click();
await sleep(320);
if (!ctl.querySelector('[data-demo="orden-nombre"]').checked || ctl.querySelector('[data-demo="orden-fecha"]').checked) fail('el grupo de radios no quedó con uno solo');
const dot = new DOMMatrix(after(ctl.querySelector('[data-demo="orden-nombre"]').nextElementSibling).transform);
if (Math.abs(dot.a - 1) > 0.01) fail(`el punto del radio no creció entero: escala ${dot.a}`);

// 16. Deshabilitado: no cambia.
const disabledCheck = [...ctl.querySelectorAll('.rad-check input')].find((i) => i.disabled);
disabledCheck.closest('label').click();
if (disabledCheck.checked) fail('un check deshabilitado se marcó');

// 17. Select con el teclado: abre con el elegido activo, calza con el
// botón, saltea el deshabilitado, Enter elige y el foco vuelve.
// (la vista monta en su cuerpo desde core 0.23.0: los ganchos de prueba viven ahí)
const ctlCuerpo = ctl.querySelector(':scope > .rad-view-body');
const sel = ctlCuerpo._radSelect;
sel.el.focus();
keyOn(sel.el, 'ArrowDown');
await frame();
let selMenu = openMenus()[0];
if (!selMenu) fail('el select no abrió con la flecha');
else {
  if (activeLabel(selMenu) !== 'Mañana') fail(`el select abrió con "${activeLabel(selMenu)}" activo, no el elegido`);
  if (selMenu.offsetWidth < sel.el.offsetWidth) fail(`el menú del select (${selMenu.offsetWidth}) es más angosto que el botón (${sel.el.offsetWidth})`);
  const path = [activeLabel(selMenu)];
  for (let i = 0; i < 3; i++) { keyOn(selMenu, 'ArrowDown'); path.push(activeLabel(selMenu)); }
  if (path.join(' > ') !== 'Mañana > Tarde > Noche > Mañana') fail(`el recorrido del select fue: ${path.join(' > ')}`);
  keyOn(selMenu, 'ArrowDown');
  keyOn(selMenu, 'Enter');
  await sleep(dur('fast') + dur('base') + 150);
  if (sel.value !== 'tarde') fail(`el select quedó en ${sel.value}, no en tarde`);
  const shown = sel.el.querySelector('.rad-select-value > :not(.rad-swap-out)')?.textContent;
  if (shown !== 'Tarde') fail(`el botón del select muestra "${shown}"`);
  if (sel.el.querySelectorAll('.rad-select-value > *').length !== 1) fail('quedaron restos del relevo en el botón del select');
  if (document.activeElement !== sel.el) fail('el foco no volvió al select');
  if (sel.el.getAttribute('aria-expanded') !== 'false') fail('el select quedó con aria-expanded=true');
  data.select = path.join(' > ') + ' → Tarde';
}
// La trampa del ancla también en el select.
sel.el.click();
await sleep(250);
sel.el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
sel.el.click();
await sleep(300);
if (openMenus().length) fail('el click sobre el select volvió a abrir su menú');

// 17b. Una etiqueta que no entra en el botón del select: se corta con puntos
// suspensivos, el chevron queda en su lugar y a la vista, y la etiqueta
// entera sale en el tooltip. (En Daimon, un modelo de nombre largo tapaba el
// chevron: el texto medía entero y se salía de su celda.)
{
  const narrow = ctlCuerpo._radSelectNarrow;
  const LONG = 'Comprimidos recubiertos de liberación prolongada';
  const btn = narrow.el;
  btn.scrollIntoView({ block: 'center' });
  await sleep(150);
  const liveLabel = () => btn.querySelector('.rad-select-value > :not(.rad-swap-out)');
  const hover = (on) => btn.dispatchEvent(new PointerEvent(on ? 'pointerover' : 'pointerout', { bubbles: true }));
  const tips = () => [...document.querySelectorAll('.rad-overlays .rad-tooltip')].filter((t) => !t.hasAttribute('data-rad-leaving') && t.dataset.state !== 'closing');
  const live = liveLabel();
  const b = btn.getBoundingClientRect();
  const lr = live.getBoundingClientRect();
  const chev = btn.querySelector('.rad-select-chevron').getBoundingClientRect();
  const textW = live.scrollWidth;
  if (!(live.scrollWidth > live.clientWidth)) fail(`la etiqueta larga del select angosto no se corta: mide ${live.scrollWidth} en una caja de ${live.clientWidth}`);
  if (getComputedStyle(live).textOverflow !== 'ellipsis') fail('la etiqueta cortada del select no lleva puntos suspensivos');
  if (lr.right > chev.left + 0.5) fail(`la etiqueta del select llega hasta ${r2(lr.right)} y tapa el chevron, que empieza en ${r2(chev.left)}`);
  if (chev.width < 8 || chev.right > b.right + 0.5 || chev.left < b.left) fail(`el chevron del select angosto quedó fuera del botón o aplastado: ${r2(chev.left)}–${r2(chev.right)} en un botón ${r2(b.left)}–${r2(b.right)}`);
  hover(true);
  if (btn.getAttribute('data-rad-tip') !== LONG) fail(`el select cortado no ofrece su etiqueta entera en el tooltip: "${btn.getAttribute('data-rad-tip')}"`);
  await sleep(750);
  const tip = tips()[0];
  if (!tip || !tip.textContent.includes(LONG)) fail(`el tooltip del select cortado dice "${tip?.textContent ?? 'nada'}"`);
  hover(false);
  await sleep(dur('base') + 200);
  // Con una etiqueta que entra no hay nada que aclarar: sin tooltip.
  narrow.set('corta');
  await sleep(dur('fast') + dur('base') + 150);
  hover(true);
  if (btn.hasAttribute('data-rad-tip')) fail('el select con una etiqueta que entra ofrece igual un tooltip');
  hover(false);
  narrow.set('larga');
  await sleep(dur('fast') + dur('base') + 150);
  data.selectCortado = `etiqueta ${r2(lr.left)}–${r2(lr.right)} de ${textW} px de texto, chevron ${r2(chev.left)}–${r2(chev.right)}, botón hasta ${r2(b.right)}`;
}

// 18. Error de campo: se despliega, y se pliega al corregir.
const nombreIn = ctl.querySelector('[data-demo="nombre"]');
const nombreField = nombreIn.closest('.rad-field');
const errSlot = () => nombreField.querySelector('.rad-field-error');
const h0 = errSlot().getBoundingClientRect().height;
ctl.querySelector('[data-demo="form"]').requestSubmit();
await frame();
const hMid = errSlot().getBoundingClientRect().height;
await sleep(350);
const h1 = errSlot().getBoundingClientRect().height;
if (!nombreField.hasAttribute('data-invalid') || nombreIn.getAttribute('aria-invalid') !== 'true') fail('el campo vacío no quedó marcado con error');
if (!(h0 < 1 && h1 > 10)) fail(`el renglón del error no se desplegó: ${h0} → ${h1}`);
if (hMid >= h1) fail('el renglón del error apareció entero de golpe');
const errText = errSlot().querySelector('.rad-field-error-text > :not(.rad-swap-out)')?.textContent;
if (errText !== 'Falta el nombre.') fail(`el error dice "${errText}"`);
nombreIn.value = 'Fran';
nombreIn.dispatchEvent(new Event('input', { bubbles: true }));
await sleep(350);
if (nombreField.hasAttribute('data-invalid') || errSlot().getBoundingClientRect().height > 1) fail('el error no se plegó al corregir el campo');
data.error = `renglón ${Math.round(h0)} → ${Math.round(hMid)} → ${Math.round(h1)} px, y de vuelta a 0`;

// 19. Apagado se ve apagado, y ninguna sombra cambia de golpe. Dos listas de
// sombras interpolan solo si en cada lugar las dos son inset o las dos no; si
// no, el cambio es de un cuadro para el otro y ninguna transición lo salva.
{
  const caja = ctl.querySelector('[data-demo="apagados"]');
  const quieto = (el) => { el.style.setProperty('transition', 'none'); return getComputedStyle(el); };
  const forma = (sombra) => (sombra === 'none' ? [] : sombra.split(/,(?![^(]*\))/).map((s) => /\binset\b/.test(s)));
  const calzan = (a, b) => forma(a).every((x, i) => i >= forma(b).length || x === forma(b)[i]);
  // el mismo control de un modo y del otro, sin transición de por medio
  const comparar = (que, el, input, prop) => {
    const antes = { sombra: quieto(el).boxShadow, color: getComputedStyle(el).color, op: getComputedStyle(el).opacity };
    input[prop] = !input[prop];
    const despues = { sombra: getComputedStyle(el).boxShadow, color: getComputedStyle(el).color, op: getComputedStyle(el).opacity };
    input[prop] = !input[prop];
    if (!calzan(antes.sombra, despues.sombra)) fail(`la sombra de ${que} no interpola al cambiar «${prop}»: ${antes.sombra} / ${despues.sombra}`);
    if (prop === 'disabled' && antes.color === despues.color && antes.op === despues.op) fail(`${que} apagado se ve igual que prendido`);
  };
  for (const b of caja.querySelectorAll('.rad-button, .rad-iconbutton, .rad-select')) comparar(b.textContent.trim() || 'el botón de ícono', b, b, 'disabled');
  for (const input of caja.querySelectorAll('input')) {
    comparar(`«${input.parentElement.textContent}»`, input.nextElementSibling, input, 'disabled');
    comparar(`«${input.parentElement.textContent}»`, input.nextElementSibling, input, 'checked');
  }
  const radio = ctl.querySelector('[data-demo="orden-nombre"]');
  comparar('el radio', radio.nextElementSibling, radio, 'checked');
  const callado = ctl.querySelector('.rad-button[data-variant="quiet"]');
  if (quieto(callado).boxShadow !== 'none') fail(`el botón callado tiene contorno: ${getComputedStyle(callado).boxShadow}`);
  data.apagados = `${caja.querySelectorAll('button, input').length} controles`;
}

// Para la captura: el formulario con un error y el select abierto.
await sleep(300);
nombreIn.value = '';
ctl.querySelector('[data-demo="form"]').requestSubmit();
await sleep(400);
sel.el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
await sleep(500);

// Lo último: un guardado que todavía está en el debounce cuando la app cierra.
window.rad.store.write('ultimo', { ok: true });

return { failures, data };
