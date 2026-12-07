// Los adjuntos de un mensaje: lo que el usuario elige con el botón +, pega o
// suelta sobre el redactor.
//
// Desde la 1.53.0 un archivo viaja POR SU RUTA (lo pidió Fran el 07/12/2026):
// el mensaje dice dónde está y el agente lo abre con sus tools, la parte que
// necesite. Así entra cualquier archivo (un PDF, un video, un Excel) y un libro
// entero no viaja de nuevo en cada turno. Lo que no cambió de NeonCode:
//   - las IMÁGENES viajan como imágenes. Se achican antes de guardarlas (lado
//     mayor 1568 px, sin agrandar): alcanza para leer el texto de una captura
//     sin inflar el pedido. PNG, y JPEG solo si pesa demasiado. Una que el
//     navegador no decodifica (HEIC, PSD) va por su ruta;
//   - un archivo de TEXTO va entero, entre <file name="…"> y </file>, cuando la
//     ruta no sirve: no tiene (pegado, Telegram), está en la red (las tools no
//     entran ahí) o el agente no puede leer archivos;
//   - el proceso principal no abre ninguna ruta por un adjunto: la abre una
//     tool, si el agente la llama;
//   - quitar es por identidad y no por posición: con [A, B, C], dos clics
//     seguidos en la × de B se llevaban a C.

import { reconcile } from '/@core/list.js';
import { contextMenu } from '/@core/menu.js';
import { h, icono } from './piezas.js';
import { abrirVisor, menuDeDato } from './visor.js';

export const MAX_IMAGENES = 4;
export const MAX_ARCHIVOS = 10; // los que fs_read abre de una vez
export const MAX_TEXTO = 256 * 1024; // por archivo que va entero: no reventar el contexto
/** De dónde salió un File: su ruta, o ''. (Un objeto para que el humo la pueda cambiar.) */
export const origen = { de: (file) => window.rad.pathOf(file) };
const LADO = 1568;
const PESADA = 2_000_000; // caracteres del data URL en PNG a partir de los que pasa a JPEG
// (La lista de extensiones es la de NeonCode.)
const TEXT_EXT = /\.(md|markdown|txt|log|json|jsonl|csv|tsv|xml|ya?ml|toml|ini|env|conf|c|h|cpp|hpp|cc|cs|go|rs|java|kt|rb|php|py|js|mjs|cjs|jsx|ts|tsx|vue|svelte|sh|ps1|bat|sql|html?|css|scss|less|gitignore|dockerfile)$/i;

export const pesa = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 102.4) / 10} KB` : `${Math.round(n / 104857.6) / 10} MB`);

/** Una imagen, achicada, como data URL. */
export async function achicar(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, LADO / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  let url = canvas.toDataURL('image/png'); // PNG: texto nítido
  if (url.length > PESADA) url = canvas.toDataURL('image/jpeg', 0.85);
  return url;
}

/** Qué es un archivo: 'imagen', 'texto' o null (otra cosa: va solo por su ruta). */
export function claseDe(file) {
  const tipo = String(file?.type ?? '');
  const nombre = String(file?.name ?? '');
  if (tipo.startsWith('image/')) return 'imagen';
  if (tipo.startsWith('text/') || tipo === 'application/json' || TEXT_EXT.test(nombre)) return 'texto';
  // sin tipo reconocido y chico: se prueba como texto
  if (!tipo && file.size <= MAX_TEXTO) return 'texto';
  return null;
}

// El nombre va adentro de una etiqueta que lee el modelo: sin comillas ni
// ángulos, que la cerrarían antes de tiempo.
const limpio = (s, max) => String(s ?? '').replace(/["<>\r\n]/g, '_').slice(0, max);
const nombreLimpio = (n) => limpio(n ?? 'file', 200);

/** El texto que le llega al modelo de un mensaje del usuario: sus archivos,
 *  cada uno en su etiqueta, y después lo que escribió. `lee`: ¿el agente de
 *  este turno puede abrir una ruta? */
export function paraElModelo(m, lee = true) {
  const archivos = Array.isArray(m?.archivos) ? m.archivos : [];
  const partes = archivos.map((f) => {
    if (typeof f.content === 'string') return `<file name="${nombreLimpio(f.name)}">\n${f.content}\n</file>`;
    return lee ? `<file path="${limpio(f.path, 4000)}" size="${pesa(f.size ?? 0)}"/>`
      : `[The user attached "${nombreLimpio(f.name)}" (${pesa(f.size ?? 0)}), but you have no tool to open files in this chat.]`;
  });
  if (String(m?.texto ?? '').trim()) partes.push(m.texto);
  return partes.join('\n\n');
}

// ---------- El visor ----------
// Una imagen adjunta se mira en el visor de todas las imágenes del chat
// (visor.js: zoom, y el clic derecho con su menú). Antes tenía uno propio,
// sin zoom; Fran pidió unificarlos el 25/11/2026.
/** Le pone a la miniatura de una imagen lo de todas: el clic la abre en el
 *  visor y el clic derecho, su menú. */
function mirable(boton, src, nombre) {
  const menu = menuDeDato(src, nombre);
  // (detail 0 = Enter o Espacio: abierto con el teclado, el anillo vuelve al cerrar)
  boton.addEventListener('click', (e) => abrirVisor({ src, nombre, menu, origen: boton, conPuntero: e.detail > 0 }));
  contextMenu(boton, menu);
  return boton;
}

/** Los adjuntos de un mensaje ya enviado, para su burbuja: las imágenes y los
 *  chips de los archivos. null si no tiene. */
export function adjuntosDe(m) {
  const imagenes = Array.isArray(m?.imagenes) ? m.imagenes : [];
  const archivos = Array.isArray(m?.archivos) ? m.archivos : [];
  if (!imagenes.length && !archivos.length) return null;
  const caja = h('div', 'dm-adjuntos-msg');
  if (imagenes.length) {
    caja.append(h('div', 'dm-adjuntos-imagenes', {}, ...imagenes.map((src, i) => {
      const b = h('button', 'dm-adjunto-imagen', { type: 'button', 'aria-label': `Image ${i + 1}: view` }, h('img', '', { src, alt: '' }));
      return mirable(b, src, `image-${i + 1}.png`);
    })));
  }
  if (archivos.length) {
    caja.append(h('div', 'dm-adjuntos-archivos', {}, ...archivos.map((f) => h('span', 'dm-adjunto-archivo', f.path ? { 'data-rad-tip': f.path } : {}, icono('nota'), h('span', 'dm-adjunto-nombre', {}, f.name)))));
  }
  return caja;
}

// ---------- El borrador: lo adjuntado al mensaje que se está escribiendo ----------
let serie = 0;
/**
 * Los adjuntos del redactor. `alCambiar()` avisa cada vez que entra o sale uno.
 * Devuelve { tira, agregar(file), agregarImagen(dataUrl, nombre), hay(),
 * sinAbrir(), tomar({ lee }), guardar(), restaurar(estado), vaciar() }.
 */
export function crearAdjuntos({ alCambiar = () => {} } = {}) {
  let items = []; // { id, clase: 'imagen' | 'archivo', name, dataUrl?, size?, path?, content? }
  const lista = h('div', 'dm-adjuntos-lista', { role: 'list' });
  const tira = h('div', 'dm-adjuntos-tira', {}, h('div', 'dm-adjuntos-tira-in', {}, lista));

  const cuenta = (clase) => items.filter((x) => x.clase === clase).length;
  function pintar() {
    reconcile(lista, items, {
      key: (x) => x.id,
      create: (x) => {
        const quitar = h('button', 'dm-adjunto-x', { type: 'button', 'aria-label': `Remove ${x.name}`, 'data-rad-tip': 'Remove' }, icono('cerrar'));
        // por identidad: el que se va es ESTE, esté donde esté ahora
        quitar.addEventListener('click', (e) => { e.stopPropagation(); items = items.filter((y) => y !== x); pintar(); alCambiar(); });
        if (x.clase === 'imagen') {
          const ver = mirable(h('button', 'dm-adjunto-ver', { type: 'button', 'aria-label': `View ${x.name}` }, h('img', '', { src: x.dataUrl, alt: '' })), x.dataUrl, x.name);
          return h('div', 'dm-adjunto dm-adjunto-miniatura', { role: 'listitem', 'data-clase': 'imagen' }, ver, quitar);
        }
        return h('div', 'dm-adjunto dm-adjunto-chip', { role: 'listitem', 'data-clase': 'archivo', ...(x.path ? { 'data-rad-tip': x.path } : {}) },
          icono('nota'), h('span', 'dm-adjunto-nombre', {}, x.name), h('span', 'dm-adjunto-peso', {}, pesa(x.size)), quitar);
      },
    });
    tira.toggleAttribute('data-con-adjuntos', items.length > 0);
  }

  function agregarImagen(dataUrl, name = 'image.png') {
    if (cuenta('imagen') >= MAX_IMAGENES) throw new Error(`Up to ${MAX_IMAGENES} images per message.`);
    items = [...items, { id: `a${++serie}`, clase: 'imagen', name, dataUrl }];
    pintar();
    alCambiar();
  }

  /** Suma un archivo. Tira un Error con el motivo, en palabras para el usuario,
   *  si no se puede. */
  async function agregar(file) {
    const clase = claseDe(file);
    // (una ruta de red no sirve: las tools solo entran en los discos de la PC)
    const dada = String(origen.de(file) ?? '');
    const path = /^[\\/]{2}/.test(dada) ? '' : dada;
    const nombre = file?.name || (clase === 'imagen' ? 'image.png' : 'file.txt');
    if (clase === 'imagen') {
      if (cuenta('imagen') >= MAX_IMAGENES) throw new Error(`Up to ${MAX_IMAGENES} images per message.`);
      let dataUrl;
      try { dataUrl = await achicar(file); } catch { if (!path) throw new Error(`${nombre}: this image can’t be read.`); }
      if (dataUrl) { agregarImagen(dataUrl, nombre); return; }
    }
    if (cuenta('archivo') >= MAX_ARCHIVOS) throw new Error(`Up to ${MAX_ARCHIVOS} files per message.`);
    let content;
    if (clase === 'texto') {
      // (con ruta también se lee: es lo que viaja si el agente no puede abrir archivos)
      let crudo;
      try { crudo = await file.slice(0, MAX_TEXTO).text(); } catch { throw new Error(`${nombre}: could not be read.`); }
      // ¿es texto de verdad? Unos cuantos nulos o caracteres rotos al principio dicen que no
      if ((crudo.slice(0, 4000).match(/[\u0000�]/g) || []).length <= 8) content = file.size > MAX_TEXTO ? `${crudo}\n…[truncated]` : crudo;
      else if (!path) throw new Error(`${nombre}: looks like a binary file.`);
    }
    // (una carpeta soltada también llega como un File: no se deja leer)
    try { await file.slice(0, 1).arrayBuffer(); } catch { throw new Error(`${nombre}: could not be read.`); }
    if (!path && content === undefined) throw new Error(`${nombre}: this can’t be attached from here. Save it on this PC and attach that file.`);
    items = [...items, { id: `a${++serie}`, clase: 'archivo', name: nombre, size: file.size, ...(path ? { path } : {}), ...(content === undefined ? {} : { content }) }];
    pintar();
    alCambiar();
  }

  // Con un agente que lee archivos va la ruta; si no, el texto (si lo es).
  const estado = (lee) => ({
    imagenes: items.filter((x) => x.clase === 'imagen').map((x) => x.dataUrl),
    archivos: items.filter((x) => x.clase === 'archivo').map(({ name, size, path, content }) => (path && (lee || content === undefined) ? { name, size, path } : { name, size, content })),
  });

  pintar();
  return {
    tira,
    agregar,
    agregarImagen,
    hay: () => items.length > 0,
    cuantas: () => ({ imagenes: cuenta('imagen'), archivos: cuenta('archivo') }),
    /** ¿Hay alguno que solo se puede abrir por su ruta? (un agente sin tools no lo ve) */
    sinAbrir: () => items.some((x) => x.clase === 'archivo' && x.content === undefined),
    /** Lo adjuntado, listo para el mensaje; el borrador queda vacío. */
    tomar({ lee = true } = {}) { const e = estado(lee); items = []; pintar(); alCambiar(); return e; },
    /** El borrador tal cual, para guardarlo al cambiar de chat… */
    guardar: () => items,
    /** …y para volver a ponerlo. */
    restaurar(guardados) { items = Array.isArray(guardados) ? guardados : []; pintar(); alCambiar(); },
    vaciar() { items = []; pintar(); alCambiar(); },
  };
}
