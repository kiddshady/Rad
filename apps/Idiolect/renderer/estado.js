// Idiolect · el estado: las entradas, el glosario real y el guardado.
//
// Las dos vistas (Glosario y Por revisar) son dos paneles sobre las MISMAS
// entradas: esto es lo que comparten. Avisa con dos eventos:
//   'cambio'  cambió la lista (se guardó, se borró, llegó algo de afuera);
//   'vivo'    una entrada cambió mientras se escribe (todavía sin guardar).
//
// Guardado: se escribe en la ficha y se guarda solo, medio segundo después
// de la última tecla (y en el acto al salir del campo o cambiar de entrada).
// Los guardados de una misma entrada van en cola: dos seguidos no se pisan
// (lo cazó el humo de la versión Onyx).
//
// Lo que llega de afuera (el CLI de Claude, un JSON tocado a mano) entra por
// el vigía del main. Lo que se está editando no se pisa: una entrada con
// cambios sin guardar se queda con los de la ficha.

import { limpia, etiquetasDe, esEvitar } from './formato.js';

const ESPERA_MS = 500;
const eventos = new EventTarget();
const emitir = (tipo, detail) => eventos.dispatchEvent(new CustomEvent(tipo, { detail }));
export const on = (tipo, fn) => {
  const l = (e) => fn(e.detail);
  eventos.addEventListener(tipo, l);
  return () => eventos.removeEventListener(tipo, l);
};

const limpio = (e) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

let entradas = [];
let glosario = { texto: '', escrito: null, datos: '', archivo: '', agentes: '', version: '' };
// id -> { timer, cola: Promise, sucias: boolean }
const pendientes = new Map();
// La entrada nueva que todavía no se guardó nunca (no tiene expresión).
let nueva = null;

// Las del glosario y las que hay que evitar viven en la misma lista (se guardan
// y se deshacen igual); cada vista pide las suyas.
export const todas = () => entradas.filter((e) => !esEvitar(e));
export const evitadas = () => entradas.filter(esEvitar);
export const una = (id) => entradas.find((e) => e.id === id) ?? null;
export const borradores = () => todas().filter((e) => !e.confirmada);
export const info = () => glosario;
export const esNueva = (id) => nueva === id;

export async function abrir() {
  const [lista, g] = await Promise.all([window.rad.invoke('entradas:listar'), window.rad.invoke('glosario:info')]);
  entradas = lista;
  glosario = g;
  window.rad.on('entradas:cambio', () => recargar().catch((err) => console.error('[idiolect] recargar:', err)));
  window.rad.on('entradas:ilegible', (x) => emitir('ilegible', x));
}

async function recargar() {
  const [lista, g] = await Promise.all([window.rad.invoke('entradas:listar'), window.rad.invoke('glosario:info')]);
  glosario = g;
  const locales = new Map(entradas.map((e) => [e.id, e]));
  const vistas = new Set();
  const nuevaLista = lista.map((disco) => {
    vistas.add(disco.id);
    const local = locales.get(disco.id);
    const p = pendientes.get(disco.id);
    // (también mientras viaja: lo leído del disco puede ser lo de antes)
    return local && (p?.sucias || p?.viajando) ? local : disco;
  });
  // La nueva sin guardar no está en disco, pero sigue.
  if (nueva && !vistas.has(nueva) && locales.get(nueva)) nuevaLista.unshift(locales.get(nueva));
  entradas = nuevaLista;
  emitir('cambio', { origen: 'afuera' });
}

/** Cambia campos de una entrada mientras se escribe, y agenda el guardado. */
export function editar(id, cambios) {
  const e = una(id);
  if (!e) return;
  Object.assign(e, cambios);
  if ('etiquetas' in cambios) e.etiquetas = etiquetasDe(cambios.etiquetas);
  e.updatedAt = Date.now();
  const p = pendiente(id);
  p.sucias = true;
  clearTimeout(p.timer);
  p.timer = setTimeout(() => guardar(id), ESPERA_MS);
  emitir('vivo', { id });
}

function pendiente(id) {
  if (!pendientes.has(id)) pendientes.set(id, { timer: null, cola: Promise.resolve(true), sucias: false, viajando: 0 });
  return pendientes.get(id);
}

/** Guarda ya lo que haya sin guardar de esa entrada. Da false si no se pudo. */
export function guardar(id) {
  const p = pendientes.get(id);
  if (!p) return Promise.resolve(true);
  clearTimeout(p.timer);
  p.timer = null;
  if (!p.sucias) return p.cola;
  const e = una(id);
  // Una nueva sin expresión todavía no es nada: no se escribe.
  if (!e || !limpia(e).expresion) return p.cola;
  p.sucias = false;
  if (nueva === id) nueva = null;
  p.viajando++;
  p.cola = p.cola.then(async () => {
    const r = await window.rad.invoke('entradas:guardar', { ...e });
    glosario = r.glosario;
    // Lo que se tecleó mientras viajaba gana: solo se toma lo de disco si no
    // hay cambios nuevos.
    if (!p.sucias) {
      const local = una(id);
      if (local) Object.assign(local, { createdAt: r.entrada.createdAt, updatedAt: r.entrada.updatedAt, ...(r.entrada.origen && { origen: r.entrada.origen }) });
    }
    p.viajando--;
    emitir('guardado', { id });
    emitir('cambio', { origen: 'guardado', id });
    return true;
  }).catch((err) => {
    p.viajando = Math.max(0, p.viajando - 1);
    p.sucias = true;
    emitir('error', { id, error: limpio(err) });
    return false;
  });
  return p.cola;
}

export function guardarTodo() {
  return Promise.all([...pendientes.keys()].map(guardar));
}

/** Prende o apaga «confirmada» y guarda en el acto. */
export function confirmar(id, si) {
  const e = una(id);
  if (!e) return Promise.resolve();
  e.confirmada = si;
  e.updatedAt = Date.now();
  pendiente(id).sucias = true;
  emitir('vivo', { id });
  return guardar(id);
}

/** Prende o apaga «Me gusta que la usen conmigo» y guarda en el acto (una
    nueva sin expresión espera a tenerla, como sus otros campos). */
export function gustar(id, si) {
  editar(id, { gusta: si });
  return guardar(id);
}

/** Una entrada nueva, vacía. No se guarda hasta que tenga expresión. */
export async function crear(base = {}) {
  descartarNueva();
  const id = await window.rad.invoke('entradas:nuevo-id', base.clase);
  const e = {
    id, expresion: '', notas: '', createdAt: Date.now(), updatedAt: Date.now(),
    ...(esEvitar(base) ? { mejor: '' } : { significa: '', ejemplo: '', etiquetas: [], confirmada: true, gusta: false, origen: 'fran' }),
    ...base,
  };
  entradas.unshift(e);
  nueva = id;
  if (base.expresion) {
    pendiente(id).sucias = true;
    await guardar(id);
  } else {
    emitir('cambio', { origen: 'nueva', id });
  }
  return e;
}

/** La nueva que quedó vacía no se guarda: se descarta al irse de ella. */
export function descartarNueva(salvo) {
  if (!nueva || nueva === salvo) return false;
  const e = una(nueva);
  const id = nueva;
  nueva = null;
  if (e && !limpia(e).expresion) {
    entradas = entradas.filter((x) => x.id !== id);
    pendientes.delete(id);
    emitir('cambio', { origen: 'descarte', id });
    return true;
  }
  return false;
}

/** Borra del disco y, solo si se pudo, de la lista. Devuelve una copia para
    deshacer. Si falla, tira el error y la entrada sigue donde estaba. */
export async function borrar(id) {
  const copia = { ...una(id) };
  const p = pendientes.get(id);
  if (p) { clearTimeout(p.timer); p.sucias = false; await p.cola; }
  if (nueva === id) nueva = null;
  else {
    const r = await window.rad.invoke('entradas:borrar', { id, clase: copia.clase }).catch((err) => { throw new Error(limpio(err)); });
    glosario = r.glosario;
  }
  pendientes.delete(id);
  entradas = entradas.filter((x) => x.id !== id);
  emitir('cambio', { origen: 'borrado', id });
  return copia;
}

window.addEventListener('beforeunload', () => { guardarTodo(); });
