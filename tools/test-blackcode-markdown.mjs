// El markdown de los mensajes partido en bloques (renderer/markdown.js), sin DOM.
//
// Uso: node tools/test-blackcode-markdown.mjs
//
// Los módulos del renderer se importan por /@core/…, que node no resuelve: se
// toma el texto de bloques() y sus expresiones y se evalúa con formula.js.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const R = path.join(import.meta.dirname, '..', 'apps', 'BlackCode', 'renderer');
const lee = (f) => fs.readFileSync(path.join(R, f), 'utf8').replace(/\r\n/g, '\n');
const sinModulo = (t) => t.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const md = lee('markdown.js');
const parte = md.slice(md.indexOf('const FENCE'), md.indexOf('// ---------- En línea'));
const ctx = vm.createContext({ window: {}, document: {} });
vm.runInContext(`${sinModulo(lee('formula.js'))}\n${sinModulo(parte)}\nglobalThis.bloques = bloques;`, ctx);
const bloques = (t) => JSON.parse(JSON.stringify(ctx.bloques(t)));

const failures = [];
let hechas = 0;
const es = (nombre, texto, esperado) => {
  hechas++;
  const sale = bloques(texto);
  if (JSON.stringify(sale) !== JSON.stringify(esperado)) failures.push(`${nombre}: ${JSON.stringify(sale)}`);
};
const p = (texto) => ({ tipo: 'parrafo', texto });
const f = (tex) => ({ tipo: 'formula', tex });

es('una fórmula en su renglón', 'a\n\n$$x^2$$\n\nb', [p('a'), f('x^2'), p('b')]);
es('una de varios renglones, y lo que sigue', '$$\nx\n= 1\n$$\nb', [f('x\n= 1'), p('b')]);
es('con una línea en blanco adentro', '\\[\nx\n\ny\n\\]\nb', [f('x\n\ny'), p('b')]);
es('dos seguidas', '$$a$$\n$$b$$', [f('a'), f('b')]);
es('con espacios adelante y atrás', '  $$a$$  \nb', [f('a'), p('b')]);
es('con CRLF', 'a\r\n\r\n$$x$$\r\nb', [p('a'), f('x'), p('b')]);
es('con texto detrás es un párrafo', '$$a$$ y sigue\nb', [p('$$a$$ y sigue\nb')]);
es('sin cerrar, hasta la línea en blanco', '$$a\nb\n\nc', [{ tipo: 'formula', abierta: true, tex: '$$a\nb' }, p('c')]);
es('la última, sin renglón detrás', 'a\n\n$$x$$', [p('a'), f('x')]);
es('adentro de una cita', '> $$x$$\n> b', [{ tipo: 'cita', bloques: [f('x'), p('b')] }]);

// El costo crece con el largo, no con su cuadrado: cada pedazo que llega repinta.
{
  hechas++;
  const texto = (n) => 'Un párrafo cualquiera con su texto.\n\n$$x_1 = \\frac{a}{b}$$\n\n'.repeat(n);
  const tarda = (t) => { let mejor = Infinity; for (let i = 0; i < 8; i++) { const t0 = performance.now(); ctx.bloques(t); mejor = Math.min(mejor, performance.now() - t0); } return mejor; };
  const [chico, grande] = [texto(500), texto(4000)];
  tarda(chico);
  const veces = tarda(grande) / tarda(chico);
  if (!(veces < 24)) failures.push(`8 veces más fórmulas tardan ${veces.toFixed(1)} veces más (cuadrático serían 64)`);
}

if (failures.length) {
  console.error(`test-blackcode-markdown: ${failures.length} falla(s) de ${hechas}`);
  for (const x of failures) console.error('  ' + x);
  process.exit(1);
}
console.log(`test-blackcode-markdown: ok (${hechas} comprobaciones: las fórmulas en bloque y lo que tardan)`);
