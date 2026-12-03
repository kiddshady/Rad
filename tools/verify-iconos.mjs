// Un ícono por idea en todo Rad (Fran, 3/12/2026): lo que dibuja
// packages/core/renderer/iconos.js no se vuelve a dibujar en otro lado.
//
// Busca en el renderer del núcleo y de cada app (JS y HTML) un trazo (`d="…"`)
// igual al de un ícono del núcleo, o casi igual: mismos comandos, números que
// difieren en menos de 0,6 (así se habían ido separando las copias: una caja
// del tacho medio punto más angosta, un «más» que arrancaba en 3,5 y no en 3).
// Una app que necesita ese ícono lo importa de /@core/iconos.js.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NUCLEO = path.join(RAIZ, 'packages', 'core', 'renderer', 'iconos.js');
// (como texto y por data: URL: el paquete del núcleo no dice «type: module» y
// Node avisaría al reinterpretarlo)
const { ICONOS } = await import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(NUCLEO, 'utf8'))}`);

// Los trazos de cada ícono del núcleo, partidos en comandos y números.
const partir = (d) => {
  const cmds = d.replace(/[\d.\-\s,]+/g, ' ').trim();
  const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  return { cmds, nums };
};
const comunes = [];
for (const [nombre, svg] of Object.entries(ICONOS)) {
  for (const m of svg.matchAll(/\sd="([^"]+)"/g)) comunes.push({ nombre, d: m[1], ...partir(m[1]) });
}
const casi = (a, b) => a.cmds === b.cmds && a.nums.length === b.nums.length && a.nums.length > 1
  && a.nums.every((n, i) => Math.abs(n - b.nums[i]) < 0.6);

const carpetas = [path.join(RAIZ, 'packages', 'core', 'renderer')];
for (const app of fs.readdirSync(path.join(RAIZ, 'apps'))) {
  const r = path.join(RAIZ, 'apps', app, 'renderer');
  if (fs.existsSync(r)) carpetas.push(r);
}

const problemas = [];
const recorrer = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'vendor') recorrer(f); continue; }
    if (!/\.(m?js|html)$/.test(e.name) || f === NUCLEO) continue;
    const texto = fs.readFileSync(f, 'utf8');
    for (const m of texto.matchAll(/\sd="([^"]+)"/g)) {
      const p = partir(m[1]);
      const igual = comunes.find((c) => casi(p, c));
      if (!igual) continue;
      const linea = texto.slice(0, m.index).split('\n').length;
      problemas.push(`${path.relative(RAIZ, f)}:${linea}: dibuja de nuevo «${igual.nombre}» del núcleo (importalo de /@core/iconos.js)`);
    }
  }
};
carpetas.forEach(recorrer);

if (problemas.length) {
  console.error(`íconos: ${problemas.length} copia(s) de un ícono del núcleo\n  ${problemas.join('\n  ')}`);
  process.exit(1);
}
console.log(`íconos: ningún renderer copia los ${Object.keys(ICONOS).length} del núcleo`);
