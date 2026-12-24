// Idiolect: arma el shell de Rad con sus tres vistas de hojas y Ajustes.

import { createShell } from '/@core/shell.js';
import { hold } from '/@core/ready.js';
import { wireUpdates } from '/@core/updates.js';
import { swapText } from '/@core/motion.js';
import { toast } from '/@core/toast.js';
import * as estado from './estado.js';
import { montarPanel } from './panel.js';
import { abrirAjustes, cerrarAjustes } from './ajustes.js';
import { ICONOS } from './iconos.js';
import { haceCuanto, plural } from './formato.js';

const release = hold();
await estado.abrir();

const paneles = new Map();
let shell = null;

// Desde Por revisar, «Expresión nueva» lleva al Glosario y la crea ahí.
function alCambiar({ ir, nueva }) {
  if (ir) shell.router.go(ir);
  if (nueva) paneles.get('glosario')?.nueva();
}

const views = [
  { id: 'glosario', label: 'Glosario', icon: ICONOS.libro, scroll: false, sheets: true, mount: (el) => paneles.set('glosario', montarPanel(el, { modo: 'todas', alCambiar })) },
  { id: 'evitar', label: 'Evitar', icon: ICONOS.evitar, scroll: false, sheets: true, mount: (el) => paneles.set('evitar', montarPanel(el, { modo: 'evitar', alCambiar })) },
  { id: 'revisar', label: 'Por revisar', icon: ICONOS.revisar, scroll: false, sheets: true, mount: (el) => paneles.set('revisar', montarPanel(el, { modo: 'revisar', alCambiar })) },
  // (Ajustes no es una vista: es un modal que flota sobre la que esté)
  { id: 'ajustes', label: 'Ajustes', icon: ICONOS.ajustes, action: () => abrirAjustes() },
];

// El ícono de la app antes del nombre, sin baldosa, dibujado para cada densidad (npm run icon -w idiolect).
const icono = { src: '/icono/16.png', srcset: [16, 20, 24, 32, 40, 48].map((px) => `/icono/${px}.png ${px / 16}x`).join(', ') };
shell = createShell({ root: document.querySelector('.rad-root'), title: 'Idiolect', icon: icono, nav: 'titlebar', views });
shell.router.on('go', () => cerrarAjustes());
shell.router.on('change', ({ from }) => {
  // Lo que quedó sin guardar en la vista que se deja se guarda ya.
  if (from) estado.guardarTodo();
});

// El contador de Por revisar, en su pestaña.
const pestaña = document.querySelector('.rad-tab[data-view="revisar"]');
const badge = document.createElement('span');
badge.className = 'id-badge rad-swap';
badge.setAttribute('aria-hidden', 'true');
pestaña?.append(badge);

function contadores() {
  const n = estado.todas().filter((e) => !estado.esNueva(e.id)).length;
  const p = estado.borradores().filter((e) => !estado.esNueva(e.id)).length;
  const v = estado.evitadas().filter((e) => !estado.esNueva(e.id)).length;
  shell.status.set('left', `${plural(n, 'expresión', 'expresiones')}${v ? ` · ${v} a evitar` : ''}${p ? ` · ${p} sin confirmar` : ''}`);
  const g = estado.info();
  shell.status.set('right', g.escrito ? `glosario.md · ${haceCuanto(g.escrito)}` : 'glosario.md todavía no existe');
  if (p) swapText(badge, String(p));
  badge.toggleAttribute('data-cero', !p);
  pestaña?.setAttribute('data-rad-tip', p ? `Por revisar · ${plural(p, 'borrador', 'borradores')}` : 'Por revisar');
}
estado.on('cambio', contadores);
// Un solo aviso por entrada, que se va cuando por fin se guarda.
const fallidas = new Map();
estado.on('error', ({ id, error }) => {
  fallidas.get(id)?.close();
  const e = estado.una(id);
  fallidas.set(id, toast({
    text: `No se pudo guardar${e?.expresion ? ` «${e.expresion.trim()}»` : ''}: ${error}`,
    kind: 'danger', duration: 0, action: { label: 'Reintentar', onClick: () => estado.guardar(id) },
  }));
});
estado.on('guardado', ({ id }) => { fallidas.get(id)?.close(); fallidas.delete(id); });
estado.on('ilegible', ({ archivo, apartado }) => toast({
  text: `${archivo} tiene un error y no se pudo leer. Quedó al lado como ${apartado}: hasta que lo arregles, esa expresión no le llega a Claude.`,
  kind: 'warning', duration: 0,
}));
setInterval(contadores, 30_000);
contadores();

// Atajos: Ctrl+N una nueva (en Evitar, otra para evitar; si no, en el Glosario), Ctrl+F buscar en la vista.
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  if (document.querySelector('.rad-modal')) return;
  const k = e.key.toLowerCase();
  if (k === 'n') {
    e.preventDefault();
    const donde = shell.router.current === 'evitar' ? 'evitar' : 'glosario';
    if (shell.router.current !== donde) shell.router.go(donde);
    paneles.get(donde)?.nueva();
  } else if (k === 'f') {
    e.preventDefault();
    paneles.get(shell.router.current)?.buscar();
  }
});

wireUpdates({ name: 'Idiolect' });
release();

// Para el humo: lo que el guion necesita mirar desde la página.
window.__idiolect = { estado, paneles, shell };
