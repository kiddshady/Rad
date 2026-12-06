// Lo que va a pasar con un archivo (o con la plata, o con una tarea), para la
// tarjeta de permiso: el diff de un cambio, o una frase cuando no hay diff.
//
// Vive aparte de tools.js para que BlackCode Mobile lo use tal cual (lo trae de
// acá en cada build, como piezas.js): la tarjeta del celu muestra lo mismo que
// la de la PC (auditoría del 05/12/2026, punto 3). Solo depende de piezas.js.

import { h } from './piezas.js';

const bytes = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 102.4) / 10} KB` : `${Math.round(n / 104857.6) / 10} MB`);

// Lo que va a pasar con un archivo, para la tarjeta: el diff de un cambio, o
// una frase cuando no hay diff que mostrar.
export function vistaDe(vista) {
  if (!vista) return null;
  const caja = h('div', 'dm-permiso-vista');
  if (vista.target) caja.append(h('p', 'dm-permiso-ruta rad-mono', {}, vista.target));
  const frase = (t, tono) => caja.append(h('p', 'dm-permiso-frase', tono ? { 'data-tono': tono } : {}, t));
  // las líneas de un diff (un cambio, o lo que tendrá un archivo nuevo)
  const pintarDiff = () => {
    const diff = h('div', 'dm-diff rad-mono', { role: 'group', 'aria-label': 'Changes' });
    for (const [i, tramo] of (vista.hunks ?? []).entries()) {
      if (i) diff.append(h('div', 'dm-diff-salto', { 'aria-hidden': 'true' }));
      for (const l of tramo.lines) {
        diff.append(h('div', 'dm-diff-renglon', { 'data-t': l.t === '+' ? 'mas' : l.t === '-' ? 'menos' : 'igual' },
          h('span', 'dm-diff-signo', { 'aria-hidden': 'true' }, l.t === ' ' ? '' : l.t), h('span', 'dm-diff-texto', {}, l.s)));
      }
    }
    if (diff.childElementCount) caja.append(diff);
  };
  // (un archivo nuevo muestra lo que va a tener: un .cmd en Inicio se
  // aprobaba viendo solo su ruta)
  if (vista.mode === 'new') {
    frase(`A new file, ${vista.lines} line${vista.lines === 1 ? '' : 's'}.`);
    pintarDiff();
    if (vista.truncated) frase(`${vista.truncated} more lines are not shown.`);
  } else if (vista.mode === 'unreadable') {
    frase(vista.edita
      ? 'That file exists but could not be read, so this edit will fail.'
      : `This replaces a file that already exists${typeof vista.bytes === 'number' ? ` (${bytes(vista.bytes)})` : ''} and could not be read to preview the change.`, 'warning');
  } else if (vista.mode === 'append') frase('Adds text to the end of this file.');
  else if (vista.mode === 'missing') frase('That file does not exist, so this edit will fail.', 'warning');
  else if (vista.mode === 'binary') frase('A binary file: there is nothing to preview.', 'warning');
  else if (vista.mode === 'toobig') frase('The file is too large to preview the change.', 'warning');
  else if (vista.mode === 'fail') frase(vista.error, 'warning');
  else if (vista.mode === 'nothing') frase('There is nothing at that path.', 'warning');
  // una tool de un servidor MCP: de quién es, y por qué pregunta
  else if (vista.mode === 'mcp') {
    frase(`${vista.tool}, a tool of the MCP server “${vista.servidor}”. It is not part of BlackCode: what it does is up to that server.`);
    if (vista.siempre) frase('This server is set to ask before each call.');
  }
  // editar una imagen: con qué modelo, qué imágenes se le mandan a Venice y cuánto sale
  else if (vista.mode === 'imagen' && vista.edita) {
    const n = vista.entradas?.length ?? 0;
    frase(`Edits ${n === 1 ? 'an image' : `${n} images into one`} with ${vista.modelo}${vista.aspecto ? `, ${vista.aspecto}` : ''}${vista.resolucion ? `, ${vista.resolucion}` : ''}.`);
    frase(`Sent to Venice: ${(vista.entradas ?? []).map((e) => `${e.rotulo}${e.ancho ? ` (${e.ancho}×${e.alto})` : ''}`).join(', ')}.`);
    frase(typeof vista.total === 'number' ? `About $${vista.total.toFixed(2)} of your Venice balance.` : 'It is paid from your Venice balance. Venice does not publish a price for this model.');
  }
  // agendar o borrar una tarea programada: qué es, quién la corre y cada cuánto
  else if (vista.mode === 'tarea') {
    if (vista.accion === 'delete') frase(`Deletes the scheduled task “${vista.titulo}” (${vista.cuando}, run by ${vista.agente}).`);
    else {
      frase(`Schedules “${vista.titulo}”: ${vista.cuando}, run by ${vista.agente}.`);
      frase('It runs on its own and read-only: it can search and read, not change anything, unless you turn on “Let it act” for it in the Tasks tab.');
      const pedido = h('p', 'dm-permiso-pedido', {});
      pedido.textContent = vista.prompt;
      caja.append(h('p', 'rad-field-label', {}, 'What it will be asked'), pedido);
    }
  }
  // generar una imagen sale plata: con qué modelo, cuántas y cuánto
  else if (vista.mode === 'imagen') {
    frase(`${vista.cuantas} image${vista.cuantas === 1 ? '' : 's'} with ${vista.modelo}${vista.aspecto ? `, ${vista.aspecto}` : ''}${vista.resolucion ? `, ${vista.resolucion}` : ''}.`);
    frase(typeof vista.total === 'number' ? `About $${vista.total.toFixed(2)} of your Venice balance.` : 'It is paid from your Venice balance. Venice does not publish a price for this model.');
  } else if (vista.mode === 'delfile') frase(`Moves this file to the Recycle Bin (${bytes(vista.bytes ?? 0)}). It can be restored from there.`);
  else if (vista.mode === 'deldir') {
    frase(`Moves this folder and everything in it to the Recycle Bin: ${vista.partial ? 'more than ' : ''}${vista.files} file${vista.files === 1 ? '' : 's'} in ${vista.dirs} folder${vista.dirs === 1 ? '' : 's'}. It can be restored from there.`);
  } else if (vista.mode === 'diff') {
    frase(vista.changed ? `${vista.added} line${vista.added === 1 ? '' : 's'} added, ${vista.removed} removed.` : 'No change: the file would stay the same.');
    pintarDiff();
    if (vista.truncated) frase(`${vista.truncated} more changed lines are not shown.`);
  }
  return caja;
}
