// Guion del humo de Idiolect. Corre adentro de la página (con await) y mide lo
// que se ve. Devuelve { failures, data }. Lo lanza tools/smoke-idiolect.mjs
// sobre una carpeta de datos descartable (IDIOLECT_DATA), con PASADA adelante.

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
const alive = (list) => [...list].filter((el) => !el.closest('[data-rad-leaving]') && !el.hasAttribute('data-yendo'));
const shown = (cell) => cell?.querySelector(':scope > :not(.rad-swap-out)')?.textContent ?? '';
const vista = (id) => document.querySelector(`.rad-view[data-view="${id}"]`);
const filaDe = (v, expr) => alive(vista(v).querySelectorAll('.id-fila')).find((f) => f.querySelector('.id-fila-t')?.textContent === expr);
const ficha = (v) => alive(vista(v).querySelectorAll('.id-ficha'))[0];
const campo = (v, k) => ficha(v)?.querySelector(`[data-k="${k}"]`);
const escribir = (el, texto) => { el.focus(); el.value = texto; el.dispatchEvent(new Event('input', { bubbles: true })); };
const { estado } = window.__idiolect;
const leerMd = async () => (await window.rad.invoke('glosario:info')).texto;

if (PASADA === 1) {
  /* 1. Las tres hojas, con la piel violeta. */
  const hojas = vista('glosario').querySelectorAll('.rad-sheet');
  if (hojas.length !== 3) fail(`el Glosario tendría que tener 3 hojas: tiene ${hojas.length}`);
  const anchos = [...hojas].map((h) => Math.round(h.getBoundingClientRect().width));
  data.anchos = anchos;
  if (anchos.some((w) => w < 260)) fail(`alguna hoja quedó angosta: ${anchos.join(', ')}`);
  /* 1a. El ícono de la app antes del nombre, cargado, del tamaño del token y centrado con el nombre. */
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

  const acento = getComputedStyle(document.documentElement).getPropertyValue('--rad-accent').trim().toLowerCase();
  data.acento = acento;
  if (acento !== '#c099ff') fail(`el acento no es el de la piel violeta: ${acento}`);
  if (!document.querySelector('.rad-tab[data-view="glosario"][aria-current="page"]')) fail('la pestaña Glosario no está activa al abrir');

  /* 2. El panel «Así le llega a Claude» dice lo mismo que el archivo. */
  const md = await leerMd();
  const delArchivo = md.split('\n').filter((l) => l.startsWith('- **'));
  const delPanel = alive(vista('glosario').querySelectorAll('.id-md-renglones > .id-md-l')).map((n) => n.textContent);
  if (JSON.stringify(delPanel) !== JSON.stringify(delArchivo)) fail(`el panel no muestra el archivo:\n  panel ${JSON.stringify(delPanel)}\n  archivo ${JSON.stringify(delArchivo)}`);
  data.renglones = delArchivo.length;

  /* 3. Elegir una: la ficha se releva EN ORDEN y la línea del .md se marca. */
  // (una que NO sea la elegida al abrir: si no, no hay relevo que medir)
  const fila = filaDe('glosario', 'joya');
  const antesTitulo = ficha('glosario')?.querySelector('.id-ficha-titulo')?.textContent;
  if (antesTitulo === 'joya') fail('la elegida al abrir ya es «joya»: el relevo no se mediría');
  if (!fila) fail('no está la fila de «joya»');
  else {
    let encimadas = 0;
    fila.click();
    for (const t0 = performance.now(); performance.now() - t0 < dur('fast') + dur('base') + 200;) {
      const visibles = [...vista('glosario').querySelectorAll('.id-ficha')].filter((f) => op(f) > 0.04);
      if (visibles.length > 1) encimadas++;
      await frame();
    }
    if (encimadas) fail(`dos fichas a la vista a la vez en ${encimadas} cuadros: el relevo tiene que ser en orden`);
    await settle();
    if (ficha('glosario')?.querySelector('.id-ficha-titulo')?.textContent !== 'joya') fail('la ficha no muestra «joya»');
    const marcada = vista('glosario').querySelector('.id-md-l[data-elegida]');
    if (!marcada?.textContent.startsWith('- **joya**')) fail(`la línea marcada del .md no es la de «joya»: ${marcada?.textContent}`);
  }

  /* 4. Escribir: la línea cambia en vivo, y medio segundo después llega al archivo. */
  escribir(campo('glosario', 'notas'), 'Nota del humo');
  await frame();
  const enVivo = vista('glosario').querySelector('.id-md-l[data-elegida]')?.textContent ?? '';
  if (!enVivo.includes('(Nota del humo)')) fail(`la línea del .md no cambió en vivo: ${enVivo}`);
  if (!(await until(async () => (await leerMd()).includes('(Nota del humo)'), 4000))) fail('la nota no llegó a glosario.md');

  /* 5. Una nueva con Ctrl+N: no se guarda hasta tener expresión. */
  const antes = estado.todas().length;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true, bubbles: true }));
  await until(() => estado.todas().length === antes + 1, 3000);
  await settle();
  const exp = campo('glosario', 'expresion');
  if (!exp) fail('la nueva no abrió su ficha');
  else {
    if (document.activeElement !== exp) fail('la nueva no dejó el cursor en la expresión');
    const aviso = shown(vista('glosario').querySelector('.id-md-aviso'));
    if (!aviso.includes('falta la expresión')) fail(`el panel no avisa que la nueva todavía no llega: «${aviso}»`);
    escribir(exp, 'humito');
    escribir(campo('glosario', 'significa'), 'Una expresión del humo');
    campo('glosario', 'significa').dispatchEvent(new Event('change'));
    if (!(await until(async () => (await leerMd()).includes('- **humito** — Una expresión del humo.'), 4000))) fail('la nueva no llegó a glosario.md');
    await settle();
    if (!filaDe('glosario', 'humito')) fail('la nueva no quedó en la lista');
  }

  /* 6. Por revisar: el contador, y confirmar saca al borrador de la lista. */
  const badge = document.querySelector('.rad-tab[data-view="revisar"] .id-badge');
  const pendientes = estado.borradores().length;
  if (shown(badge) !== String(pendientes)) fail(`el contador de Por revisar dice «${shown(badge)}», hay ${pendientes}`);
  document.querySelector('.rad-tab[data-view="revisar"]').click();
  await settle();
  const filasRev = alive(vista('revisar').querySelectorAll('.id-fila'));
  if (filasRev.length !== pendientes) fail(`Por revisar muestra ${filasRev.length} filas, hay ${pendientes} borradores`);
  const primero = ficha('revisar')?.querySelector('.id-ficha-titulo')?.textContent;
  const confirmar = ficha('revisar')?.querySelector('.id-borrador .rad-button[data-variant="primary"]');
  if (!confirmar) fail('la ficha del borrador no tiene «Confirmar»');
  else {
    confirmar.click();
    await until(() => estado.borradores().length === pendientes - 1, 4000);
    await settle();
    if (filaDe('revisar', primero)) fail(`«${primero}» sigue en Por revisar después de confirmarlo`);
    if (!(await until(() => shown(badge) === String(pendientes - 1) || (pendientes - 1 === 0 && badge.hasAttribute('data-cero')), 3000))) fail(`el contador no bajó: «${shown(badge)}»`);
    const md2 = await leerMd();
    if (md2.split('\n').some((l) => l.startsWith(`- **${primero}**`) && l.includes('_sin confirmar_'))) fail(`«${primero}» sigue sin confirmar en glosario.md`);
    data.confirmada = primero;
  }

  /* 6b. Descartar un borrador ofrece deshacer, y vuelve igual. */
  const otro = ficha('revisar')?.querySelector('.id-ficha-titulo')?.textContent;
  const descartar = [...(ficha('revisar')?.querySelectorAll('.id-borrador .rad-button') ?? [])].find((b) => b.textContent === 'Descartar');
  if (!descartar) fail('no quedó un borrador para descartar');
  else {
    const era = { ...estado.todas().find((e) => e.expresion === otro) };
    descartar.click();
    if (!(await until(async () => !(await leerMd()).includes(`- **${otro}**`), 4000))) fail(`«${otro}» descartado sigue en glosario.md`);
    const deshacer = () => [...document.querySelectorAll('.rad-toast:not([data-rad-leaving]) .rad-toast-action')].find((b) => b.textContent === 'Deshacer');
    await until(deshacer, 2000);
    if (!deshacer()) fail('descartar no ofrece deshacer');
    else {
      deshacer().click();
      if (!(await until(async () => (await leerMd()).includes(`- **${otro}**`), 4000))) fail(`deshacer no devolvió «${otro}»`);
      await settle();
      const es = estado.todas().find((e) => e.expresion === otro);
      if (!es || es.significa !== era.significa || es.confirmada !== era.confirmada || es.origen !== era.origen || es.createdAt !== era.createdAt) fail(`«${otro}» no volvió igual: ${JSON.stringify(es)}`);
      if (ficha('revisar')?.querySelector('.id-ficha-titulo')?.textContent !== otro) fail('la ficha no muestra la que volvió');
    }
  }

  /* 7. Ajustes es un modal: abre sobre la vista, y la vista no cambia. */
  document.querySelector('.rad-tab[data-view="ajustes"]').click();
  await until(() => document.querySelector('.rad-overlays .id-ajustes'), 2000);
  await sleep(dur('slow') + 200);
  const ajustes = document.querySelector('.rad-overlays .id-ajustes');
  if (!ajustes) fail('Ajustes no abrió');
  else if (!ajustes.textContent.includes('glosario.md') || !ajustes.textContent.includes('anotar.cjs')) fail('Ajustes no nombra los archivos ni el CLI');
  if (!document.querySelector('.rad-tab[data-view="revisar"][aria-current="page"]')) fail('abrir Ajustes cambió la vista de atrás');
  // «Buscar actualizaciones» va a «Buscando…» y vuelve: el rótulo tiene que
  // decirlo UNA vez (Fran lo vio duplicado en la 0.4.0: texto suelto en la celda).
  const busca = ajustes ? [...ajustes.querySelectorAll('.rad-button')].find((b) => b.textContent.includes('Buscar actualizaciones')) : null;
  if (!busca) fail('Ajustes no tiene «Buscar actualizaciones»');
  else {
    const msg = ajustes.querySelector('.id-aj-msg');
    const antesMsg = shown(msg);
    busca.click();
    await until(() => shown(msg) !== antesMsg && busca.getAttribute('aria-busy') !== 'true', 6000);
    await settle();
    const rotulo = busca.querySelector('.rad-swap');
    const visible = [...rotulo.childNodes].filter((n) => n.nodeType === 3 ? n.textContent.trim() : !n.classList.contains('rad-swap-out')).map((n) => n.textContent);
    if (visible.join(' | ') !== 'Buscar actualizaciones') fail(`el rótulo del botón quedó «${visible.join(' | ')}»`);
    if (!shown(msg).includes('desarrollo') && !shown(msg).includes('Al día') && !shown(msg).includes('No se pudo')) fail(`el mensaje de la búsqueda quedó «${shown(msg)}»`);
  }
  // Ninguna celda de relevo de la app con texto suelto: swapText no lo ve y queda para siempre.
  const sueltas = [...document.querySelectorAll('.rad-swap')].filter((c) => [...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  if (sueltas.length) fail(`celdas de relevo con texto suelto: ${sueltas.map((c) => `${c.className} «${c.textContent.trim().slice(0, 30)}»`).join('; ')}`);
  document.querySelector('.rad-modal .rad-modal-actions .rad-button')?.click();
  await until(() => !document.querySelector('.rad-overlays .id-ajustes'), 2500);
}

if (PASADA === 2) {
  /* Lo de la primera pasada sobrevivió, y lo que llega de afuera entra solo. */
  if (!estado.todas().some((e) => e.expresion === 'humito')) fail('la nueva de la primera pasada no está');
  if (!estado.todas().some((e) => e.notas === 'Nota del humo')) fail('la nota de la primera pasada no está');
  if (!(await until(() => estado.todas().some((e) => e.expresion === 'de afuera'), 15000))) fail('la entrada que escribió el CLI no apareció sola');
  else {
    await settle();
    if (!filaDe('glosario', 'de afuera')) fail('la entrada de afuera no está en la lista');
    const enMd = alive(vista('glosario').querySelectorAll('.id-md-renglones > .id-md-l')).some((n) => n.textContent.startsWith('- **de afuera**'));
    if (!enMd) fail('la entrada de afuera no está en el panel del .md');
  }
}

return { failures, data };
