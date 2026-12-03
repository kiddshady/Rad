'use strict';
// Tailscale Funnel para la llamada de voz: la única puerta por la que
// ElevenLabs llega al endpoint de BlackCode (main/telefono.cjs), que escucha
// solo en 127.0.0.1.
//
// Lo eligió Fran el 29/11/2026 (zac-telefono.md, decisión 3): Funnel, solo con
// la ruta /eleven y hacia 127.0.0.1:3840, con un interruptor en Settings
// apagado de fábrica. El texto no lo descifra nadie en el medio y no hace falta
// un dominio propio.
//
// Funnel se maneja con el programa `tailscale` que ya está en la PC:
//   prender:  tailscale funnel --bg --yes --set-path /eleven http://127.0.0.1:3840/eleven
//   apagar:   tailscale funnel --yes --set-path /eleven off
//   estado:   tailscale funnel status --json  (y tailscale status --json, por el nombre)
// Solo toca la ruta /eleven: lo demás que Fran tenga compartido queda como está.
// La primera vez, el tailnet tiene que tener HTTPS y Funnel permitidos (desde la
// consola de Tailscale): eso no lo puede hacer BlackCode, y la tarjeta lo dice.
//
// `crear` no usa Electron; el que corre `tailscale` se puede cambiar (el test y
// el humo usan uno de mentira).

const { spawn } = require('node:child_process');

const RUTA = '/eleven';
// Si Funnel no está habilitado en el tailnet, `tailscale funnel` no falla: muestra
// un link para habilitarlo y se queda esperando (Fran lo vio el 29/11/2026 como
// «Command failed»). Apenas aparece el link, se corta y se le muestra.
const LINK_FUNNEL = /https:\/\/login\.tailscale\.com\/f\/funnel\S*/;

/** Corre `tailscale` con esos argumentos. → { ok, salida, error } */
const correrTailscale = (comando = 'tailscale') => (args, { plazoMs = 20000 } = {}) => new Promise((resolve) => {
  let salida = '';
  let error = '';
  let listo = false;
  const fin = (r) => { if (listo) return; listo = true; clearTimeout(reloj); resolve(r); };
  let p;
  try { p = spawn(comando, args, { windowsHide: true }); } catch (err) { fin({ ok: false, salida: '', error: err?.code === 'ENOENT' ? 'ENOENT' : String(err?.message ?? err) }); return; }
  const reloj = setTimeout(() => { try { p.kill(); } catch { /* ya */ } fin({ ok: false, salida, error: error || salida || 'Tailscale did not answer in time.' }); }, plazoMs);
  const mirar = () => { if (LINK_FUNNEL.test(salida + error)) { try { p.kill(); } catch { /* ya */ } fin({ ok: false, salida, error: salida + error }); } };
  p.stdout.on('data', (d) => { salida += d; mirar(); });
  p.stderr.on('data', (d) => { error += d; mirar(); });
  p.on('error', (err) => fin({ ok: false, salida, error: err?.code === 'ENOENT' ? 'ENOENT' : String(err?.message ?? err) }));
  p.on('close', (codigo) => fin({ ok: codigo === 0, salida, error: codigo === 0 ? '' : (error || salida || `exit ${codigo}`) }));
});

/** Corre `tailscale` suelto, sin esperarlo: sigue aunque BlackCode ya haya
 *  cerrado (para apagar Funnel al salir). → true si arrancó */
const soltarTailscale = (comando = 'tailscale') => (args) => {
  try {
    const p = spawn(comando, args, { windowsHide: true, detached: true, stdio: 'ignore' });
    p.on('error', () => {});
    p.unref();
    return true;
  } catch { return false; }
};

/** La frase para el usuario de un error de `tailscale funnel`. */
function frase(error) {
  const t = String(error ?? '');
  const link = LINK_FUNNEL.exec(t)?.[0];
  if (link) return `Funnel is not enabled in your tailnet yet. Open ${link} to enable it, then turn this on again.`;
  if (/ENOENT/.test(t)) return 'Tailscale is not installed on this PC.';
  if (/funnel/i.test(t) && /(not (enabled|available|allowed)|attribute|policy|nodeAttrs)/i.test(t)) return 'Funnel is not allowed in your tailnet yet. Allow it (and HTTPS) in the Tailscale admin console, then try again.';
  if (/https/i.test(t) && /(not enabled|disabled|certificate)/i.test(t)) return 'HTTPS is off in your tailnet. Turn it on in the Tailscale admin console (DNS › HTTPS certificates), then try again.';
  if (/(not running|failed to connect|connection refused|is it running)/i.test(t)) return 'Tailscale is not running on this PC.';
  const primera = t.split('\n').map((l) => l.trim()).find(Boolean);
  return primera ? `Tailscale said: ${primera.slice(0, 200)}` : 'Tailscale could not do it.';
}

/**
 * @param {object} o
 * @param {Function} o.correr   (args) → Promise<{ ok, salida, error }>
 * @param {string}   o.destino  a dónde va la ruta: http://127.0.0.1:3840/eleven
 */
function crear({ correr = correrTailscale(), soltar = soltarTailscale(), ruta = RUTA, destino }) {
  async function estado() {
    const s = await correr(['status', '--json']);
    if (!s.ok) return { disponible: false, activo: false, host: '', url: '', error: frase(s.error) };
    let st = null;
    try { st = JSON.parse(s.salida); } catch { /* idem */ }
    const host = String(st?.Self?.DNSName ?? '').replace(/\.$/, '');
    if (!host) return { disponible: false, activo: false, host: '', url: '', error: 'Tailscale is not connected.' };
    const f = await correr(['funnel', 'status', '--json']);
    let cfg = {};
    try { cfg = JSON.parse(f.salida || '{}') ?? {}; } catch { /* idem */ }
    // (la config de serve: Web["host:443"].Handlers["/eleven"] y AllowFunnel["host:443"])
    const sitio = Object.keys(cfg.Web ?? {}).find((k) => k.split(':')[0].replace(/\.$/, '') === host) ?? `${host}:443`;
    const handler = cfg.Web?.[sitio]?.Handlers?.[ruta] ?? null;
    const activo = Boolean(handler && cfg.AllowFunnel?.[sitio]);
    const puerto = sitio.split(':')[1] ?? '443';
    const base = `https://${host}${puerto === '443' ? '' : `:${puerto}`}`;
    return { disponible: true, activo, host, url: `${base}${ruta}/v1`, destino: String(handler?.Proxy ?? ''), error: '' };
  }
  async function prender() {
    const r = await correr(['funnel', '--bg', '--yes', '--set-path', ruta, destino], { plazoMs: 30000 });
    const e = await estado();
    if (!e.activo) return { ...e, error: e.error || frase(r.error || r.salida) };
    return e;
  }
  async function apagar() {
    const r = await correr(['funnel', '--yes', '--set-path', ruta, 'off'], { plazoMs: 30000 });
    const e = await estado();
    if (e.activo) return { ...e, error: frase(r.error || r.salida) };
    return e;
  }
  /** Apaga la ruta sin esperar (al salir: `--bg` la deja publicada con la app
   *  cerrada, y si otro programa tomaba el puerto quedaba en internet;
   *  auditoría del 02/12/2026). */
  const apagarYa = () => soltar(['funnel', '--yes', '--set-path', ruta, 'off']);
  return { estado, prender, apagar, apagarYa };
}

/** Un `tailscale` de mentira, con la forma de la config de verdad (para el test y el humo). */
function deMentira({ host = 'umbrocore-x.tailnet-smoke.ts.net', permitido = true, instalado = true } = {}) {
  const cfg = {};
  const corridas = [];
  const correr = async (args) => {
    corridas.push(args);
    if (!instalado) return { ok: false, salida: '', error: 'ENOENT' };
    if (args[0] === 'status') return { ok: true, salida: JSON.stringify({ Self: { DNSName: `${host}.` } }), error: '' };
    if (args[0] === 'funnel' && args[1] === 'status') return { ok: true, salida: JSON.stringify(cfg), error: '' };
    if (args[0] === 'funnel') {
      const i = args.indexOf('--set-path');
      const ruta = args[i + 1];
      const destino = args.at(-1);
      const sitio = `${host}:443`;
      if (destino === 'off') {
        delete cfg.Web?.[sitio]?.Handlers?.[ruta];
        if (cfg.Web?.[sitio] && !Object.keys(cfg.Web[sitio].Handlers).length) { delete cfg.Web[sitio]; delete cfg.AllowFunnel?.[sitio]; }
        return { ok: true, salida: '', error: '' };
      }
      // (así contesta el de verdad cuando el tailnet no lo tiene habilitado: un link, y espera)
      if (!permitido) return { ok: false, salida: '\nFunnel is not enabled on your tailnet.\nTo enable, visit:\n\n         https://login.tailscale.com/f/funnel?node=nSmoke123CNTRL\n\n', error: '' };
      cfg.TCP = { 443: { HTTPS: true } };
      cfg.Web = { ...(cfg.Web ?? {}), [sitio]: { Handlers: { ...(cfg.Web?.[sitio]?.Handlers ?? {}), [ruta]: { Proxy: destino } } } };
      cfg.AllowFunnel = { ...(cfg.AllowFunnel ?? {}), [sitio]: true };
      return { ok: true, salida: `Available on the internet:\nhttps://${host}${ruta}\n`, error: '' };
    }
    return { ok: false, salida: '', error: 'unknown command' };
  };
  return { correr, soltar: (args) => { correr(args); return true; }, corridas, cfg, permitir: (si) => { permitido = si; } };
}

module.exports = { crear, deMentira, frase, correrTailscale, soltarTailscale, RUTA };
