'use strict';

// El glosario del usuario: un archivo markdown con sus expresiones,
// abreviaturas y apodos, para que los agentes lo entiendan mejor. BlackCode no
// lo escribe ni lo edita: lo mantiene otra app (Idiolect, en la PC de Fran,
// que lo regenera cada vez que se anota algo) o el usuario a mano. Acá se
// elige el archivo en Settings y se lee al empezar cada turno.
//
// Por qué en el system y no como skill o tool (lo decidió Fran el 28/11/2026):
// un modelo no busca lo que no sabe que no entiende. «chi», «toy» o «meno» los
// adivina sin consultar nada, y casi siempre mal. Una skill cargada además se
// pierde al turno siguiente (entre turnos el modelo no vuelve a ver lo que
// devolvió una tool). Va entero: el archivo cambia solo cuando el usuario
// anota algo, así que no rompe el caché del proveedor más que eso.
//
// Se relee cuando cambia (tamaño o fecha), no en cada turno: así anotar algo
// llega solo al turno siguiente, sin pasos a mano.
//
// No importa nada de Electron: la config la lee y la escribe quien lo crea.

const fs = require('node:fs');
const path = require('node:path');

// Lo más largo que se acepta. El de Fran tiene ~16.000 caracteres con 81
// entradas; esto deja crecer varias veces eso y frena un archivo equivocado
// (un libro entero) antes de que viaje en cada turno.
const TOPE = 80000;
const EXTENSIONES = new Set(['.md', '.markdown', '.txt']);
const TITULO = '## How the user talks';
const INTRO = 'The user keeps this glossary of their own expressions, abbreviations and nicknames. It is here so you understand them: do not imitate their way of talking unless they ask, except for the expressions the glossary itself says you can use with them.';

/** Cuántas entradas tiene un glosario: los renglones de lista. */
const contar = (texto) => (String(texto).match(/^\s*[-*] /gm) ?? []).length;
// (tokens a ojo: ~3,3 caracteres por token en castellano con markdown)
const tokens = (texto) => Math.round(String(texto).length / 3.3);
// (un comentario HTML no le sirve al modelo: «generado por…, no editar»)
const sinComentarios = (texto) => String(texto).replace(/<!--[\s\S]*?-->\s*/g, '').replace(/\r\n/g, '\n').trim();

/**
 * `leer()` devuelve la config guardada ({ archivo } o null) y
 * `escribir(config)` la guarda. `fsx` es para las pruebas.
 */
function crear({ leer, escribir, fsx = fs }) {
  let cache = null; // { archivo, firma, texto }

  const archivo = () => {
    const a = leer()?.archivo;
    return typeof a === 'string' ? a : '';
  };

  /** Lee el archivo si cambió. Devuelve { texto } o { error }. */
  function cargar(ruta) {
    let st;
    try { st = fsx.statSync(ruta); } catch { return { error: 'The file is not there anymore.' }; }
    if (!st.isFile()) return { error: 'That is not a file.' };
    if (st.size > TOPE * 4) return { error: `The file is too big (${Math.round(st.size / 1024)} KB).` };
    const firma = `${st.size}:${st.mtimeMs}`;
    if (cache && cache.archivo === ruta && cache.firma === firma) return { texto: cache.texto };
    let crudo;
    try { crudo = fsx.readFileSync(ruta, 'utf8'); } catch { return { error: 'The file could not be read.' }; }
    const texto = sinComentarios(crudo.replace(/^﻿/, ''));
    if (texto.length > TOPE) return { error: `The file is too long (${texto.length} characters; at most ${TOPE}).` };
    cache = { archivo: ruta, firma, texto };
    return { texto };
  }

  /** Lo que ve la tarjeta de Settings. */
  function estado() {
    const ruta = archivo();
    if (!ruta) return { archivo: '' };
    const r = cargar(ruta);
    if (r.error) return { archivo: ruta, error: r.error };
    return { archivo: ruta, entradas: contar(r.texto), caracteres: r.texto.length, tokens: tokens(r.texto) };
  }

  /** Elige el archivo. No lo guarda si no se puede leer. */
  async function poner(ruta) {
    if (typeof ruta !== 'string' || !ruta) return { ok: false, error: 'No file.' };
    const absoluta = path.resolve(ruta);
    if (!EXTENSIONES.has(path.extname(absoluta).toLowerCase())) return { ok: false, error: 'The glossary has to be a Markdown or text file.' };
    const r = cargar(absoluta);
    if (r.error) return { ok: false, error: r.error };
    if (!r.texto) return { ok: false, error: 'The file is empty.' };
    await escribir({ archivo: absoluta });
    return { ok: true, ...estado() };
  }

  async function quitar() {
    cache = null;
    await escribir({ archivo: '' });
    return { ok: true, archivo: '' };
  }

  /**
   * El bloque del system, o '' si no hay archivo o no se puede leer (un turno
   * no falla por el glosario: va sin él).
   */
  function bloque() {
    const ruta = archivo();
    if (!ruta) return '';
    const r = cargar(ruta);
    if (r.error || !r.texto) return '';
    return [TITULO, INTRO, '', r.texto].join('\n');
  }

  return { archivo, estado, poner, quitar, bloque };
}

module.exports = { crear, contar, TITULO, TOPE };
