// Rad · el aviso de actualización, listo para usar.
//
//   import { wireUpdates } from '/@core/updates.js';
//   wireUpdates();
//
// Solo aparece si hay algo que hacer (nunca un "estás al día"):
//   1. hay una versión nueva  -> toast con "Descargar" (no baja nada solo);
//   2. descargando            -> toast que se queda hasta que termina;
//   3. lista                  -> toast con "Reiniciar": instala en silencio y
//                                vuelve a abrir. Si no lo tocás, entra sola al
//                                cerrar la app.
//   *. sin firma válida       -> toast de peligro: esa versión no se instala
//                                (packages/core/main/firma.cjs).
// Los toasts de este aviso no se van solos: es algo que hay que decidir.

import { toast } from './toast.js';
import { t } from './strings.js';

// `beforeInstall`: la app puede frenar el reinicio (devuelve false o una
// promesa de false), por ejemplo si hay algo a medio hacer que se cortaría.
export function wireUpdates({ name = window.rad?.app?.name ?? t.theApp, beforeInstall = null } = {}) {
  const api = window.rad?.updates;
  if (!api) return;
  let current = null;
  let shownFor = null;
  // La pediste vos: si falla, se dice, aunque no haya llegado ni un progreso.
  let pedida = false;
  const bajar = () => {
    pedida = true;
    // (el error también llega por el evento: acá solo no queda suelto)
    Promise.resolve(api.download()).catch(() => {});
  };

  const replace = (opts) => {
    current?.close();
    current = toast({ duration: 0, ...opts });
  };

  const handle = (u) => {
    if (!u) return;
    if (u.state === 'available' && shownFor !== `a:${u.version}`) {
      shownFor = `a:${u.version}`;
      replace({
        text: t.updateAvailable(name, u.version),
        action: { label: t.download, onClick: bajar },
      });
      return;
    }
    if (u.state === 'downloading' && (pedida || shownFor?.startsWith('a:')) && shownFor !== 'd') {
      shownFor = 'd';
      replace({ text: t.downloading });
      return;
    }
    if (u.state === 'ready' && shownFor !== `r:${u.version}`) {
      shownFor = `r:${u.version}`;
      pedida = false;
      replace({
        text: t.updateReady(u.version),
        kind: 'success',
        action: {
          label: t.restart,
          onClick: async () => {
            if (beforeInstall && (await beforeInstall()) === false) { shownFor = null; handle(u); return; }
            api.install();
          },
        },
      });
      return;
    }
    // Una versión sin firma válida se dice siempre, una vez por versión: es
    // lo único que avisa que alguien publicó algo que no armó Fran.
    if (u.state === 'error' && u.reason === 'signature') {
      if (shownFor === `s:${u.version}`) return;
      shownFor = `s:${u.version}`;
      replace({ text: t.updateUnsigned(u.version), kind: 'danger' });
      return;
    }
    if (u.state === 'error' && (pedida || shownFor === 'd')) {
      shownFor = 'e';
      pedida = false;
      replace({ text: t.updateFailed, kind: 'danger', action: { label: t.retry, onClick: bajar } });
    }
  };

  api.on(handle);
  api.state().then(handle);
}
