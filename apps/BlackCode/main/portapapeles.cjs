'use strict';
// Una clave al portapapeles de Windows, para pegarla en otro lado (ElevenLabs,
// el celu). No se queda ahí: pasado un minuto, si el portapapeles todavía la
// tiene, se vacía. Antes quedaba hasta que se copiara otra cosa (auditoría del
// 02/12/2026). El historial de Win+V, si Fran lo tiene prendido, igual la
// guarda: Electron no deja marcar lo copiado como fuera del historial.

const SECRETO_MS = 60e3;

/** Copia `texto` y lo saca del portapapeles a los `ms` si sigue ahí. */
function copiarSecreto(clipboard, texto, { ms = SECRETO_MS, reloj = setTimeout } = {}) {
  clipboard.writeText(texto);
  const t = reloj(() => {
    try { if (clipboard.readText() === texto) clipboard.clear(); } catch { /* sin portapapeles */ }
  }, ms);
  t?.unref?.();
  return true;
}

module.exports = { copiarSecreto, SECRETO_MS };
