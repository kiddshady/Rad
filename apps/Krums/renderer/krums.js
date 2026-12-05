// Krums: arma el shell de Rad (piel classic, pestañas en la titlebar) con sus
// vistas y Ajustes. Desde la 0.5.0: Resumen (la cartera entera), DIEM,
// Bitcoin, Relaciones, Registro e Informes.

import { createShell } from '/@core/shell.js';
import { hold } from '/@core/ready.js';
import { wireUpdates } from '/@core/updates.js';
import * as estado from './estado.js';
import { montarResumen } from './resumen.js';
import { montarDiem } from './diem.js';
import { montarBitcoin } from './bitcoin.js';
import { montarRelaciones } from './relaciones.js';
import { montarRegistro } from './registro.js';
import { montarInformes } from './informes.js';
import { abrirAjustes, cerrarAjustes } from './ajustes.js';
import { ICONOS } from './iconos.js';
import { haceCuanto } from './formato.js';

const release = hold();
await estado.abrir();

const views = [
  { id: 'resumen', label: 'Resumen', icon: ICONOS.resumen, mount: (el) => montarResumen(el) },
  { id: 'diem', label: 'DIEM', icon: ICONOS.diem, mount: (el) => montarDiem(el) },
  { id: 'bitcoin', label: 'Bitcoin', icon: ICONOS.bitcoin, mount: (el) => montarBitcoin(el) },
  { id: 'relaciones', label: 'Relaciones', icon: ICONOS.relaciones, mount: (el) => montarRelaciones(el) },
  { id: 'registro', label: 'Registro', icon: ICONOS.registro, mount: (el) => montarRegistro(el) },
  { id: 'informes', label: 'Informes', icon: ICONOS.informes, scroll: false, mount: (el) => { el.classList.add('kr-vista-informes'); montarInformes(el); } },
  // (Ajustes no es una vista: es un modal que flota sobre la que esté)
  { id: 'ajustes', label: 'Ajustes', icon: ICONOS.ajustes, action: () => abrirAjustes() },
];

// El ícono de la app antes del nombre (lo hornea scripts/icon.mjs, uno por densidad).
const icono = { src: '/icono/16.png', srcset: [16, 20, 24, 32, 40, 48].map((px) => `/icono/${px}.png ${px / 16}x`).join(', ') };
const shell = createShell({ root: document.querySelector('.rad-root'), title: 'Krums', icon: icono, nav: 'titlebar', views });
shell.router.on('go', () => cerrarAjustes());

function barra() {
  const p = estado.precios();
  const v = estado.venice();
  const b = estado.billetera();
  const precios = estado.cargando('precios') ? 'Bajando precios…' : p ? `Precios: ${haceCuanto(p.actualizado)}${p.error ? ' (sin red)' : ''}${p.simulado ? ' (simulados)' : ''}` : 'Sin precios';
  shell.status.set('left', precios);
  const partes = [];
  partes.push(estado.cargando('venice') ? 'Venice: leyendo…' : v.estado === 'lista' ? (estado.errores().venice ? 'Venice: error' : 'Venice: conectada') : 'Venice: sin llave');
  const leyendo = estado.cargando('billetera') || estado.cargando('movimientos');
  const fallo = estado.errores().billetera || estado.errores().movimientos;
  partes.push(leyendo ? 'Base: leyendo…' : b.configurada ? (fallo ? 'Base: error' : 'Base: al día') : 'Base: sin dirección');
  const btc = estado.bitcoin();
  if (btc?.configurada) {
    const leyendoBtc = estado.cargando('bitcoin') || estado.cargando('movimientosBtc');
    const falloBtc = estado.errores().bitcoin || estado.errores().movimientosBtc;
    partes.push(leyendoBtc ? 'Bitcoin: leyendo…' : falloBtc ? 'Bitcoin: error' : 'Bitcoin: al día');
  }
  const bn = estado.binance();
  if (bn.estado !== 'falta') partes.push(estado.cargando('binance') ? 'Binance: leyendo…' : estado.errores().binance || bn.estado !== 'lista' ? 'Binance: error' : 'Binance: al día');
  shell.status.set('right', partes.join(' · '));
}
estado.on('cambio', barra);
setInterval(barra, 30_000);
barra();

// Cada hora, los precios de nuevo (la caché del main dura eso).
setInterval(() => estado.recargarPrecios(), 60 * 60 * 1000);

// Si hay una versión nueva en kiddshady/krums-releases, un aviso para bajarla
// (solo la instalada: la de desarrollo no busca).
wireUpdates({ name: 'Krums' });

release();

// Para el humo: lo que el guion necesita mirar desde la página.
window.__krums = { estado, shell };
