// Rad · documentos guardados, desde el renderer.
//
//   import { openDoc } from '/@core/store.js';
//   const ajustes = await openDoc('ajustes', { densidad: 'normal' });
//   ajustes.get().densidad;
//   ajustes.patch({ densidad: 'compacta' });   // guarda solo
//   ajustes.update((a) => { a.vistas++; return a; });
//   ajustes.on((valor) => { … });
//
// Cada cambio viaja al main enseguida (el main lo tiene en memoria al
// instante) y el main lo baja al disco agrupando los que llegan seguidos.
// Al cerrar la app, lo pendiente se guarda antes de salir.
//
// Si el documento guardado y los valores por defecto son objetos, se mezclan:
// una clave nueva en los defaults aparece aunque el archivo sea viejo.

//
//   import { removeDoc } from '/@core/store.js';
//   await removeDoc('chat-a1b2');               // borra el archivo y su .bak
//
// Un documento borrado no avisa a quien lo tenía abierto: el que borra es el
// que sabe que ya nadie lo usa.

/** Borra un documento guardado. La promesa se cumple cuando ya no está. */
export function removeDoc(name) {
  return window.rad?.store?.remove(name) ?? Promise.resolve();
}

// Lo que espera en el renderer (un guardado demorado, un campo a medio
// escribir) baja al disco antes de que la app se cierre:
//
//   import { onFlush } from '/@core/store.js';
//   const soltar = onFlush(() => guardarYa());   // puede devolver una promesa
//
// El main lo pide al salir, al reiniciar para actualizar y cuando Windows
// cierra la sesión, y espera la respuesta con un tope (main/vaciar.cjs). Lo
// que se escribe con openDoc ya viaja al main enseguida: esto es solo para lo
// que la app demora a propósito.
const vaciadores = new Set();
export function onFlush(fn) {
  vaciadores.add(fn);
  // (uno que tira, aunque sea sin promesa, no frena a los otros)
  window.rad?.store?.onFlush?.(() => Promise.allSettled([...vaciadores].map((f) => Promise.resolve().then(f))));
  return () => vaciadores.delete(fn);
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? v : structuredClone(v));

export async function openDoc(name, defaults = {}) {
  const store = window.rad?.store;
  const stored = store ? await store.read(name) : undefined;
  // Un documento que guardó `null`, o que no tiene la forma de sus defaults
  // (un objeto que llegó como lista o como texto), arranca con los defaults:
  // si no, la app lee una propiedad de null y no monta (auditoría del
  // 02/12/2026). El archivo no se toca hasta el próximo guardado, y su .bak
  // queda como estaba.
  const fuera = stored === undefined || stored === null || (isPlain(defaults) && !isPlain(stored));
  if (fuera && stored !== undefined) console.warn(`[rad:store] "${name}" no tiene la forma esperada: arranca con los valores de fábrica`);
  let value = fuera
    ? clone(defaults)
    : isPlain(defaults) ? { ...clone(defaults), ...stored } : stored;
  const subs = new Set();

  const set = (next) => {
    value = next;
    store?.write(name, value);
    for (const fn of subs) fn(value);
    return value;
  };

  return {
    name,
    get: () => value,
    set,
    patch: (part) => set({ ...value, ...part }),
    update: (fn) => set(fn(clone(value))),
    on: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
}
