#!/usr/bin/env node
'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   IDIOLECT — anotar desde la línea de comandos
   Es la puerta de Claude: cuando Fran dice en el chat «anotá que X significa
   Y», esto crea (o actualiza) la entrada y regenera glosario.md, sin abrir la
   app. Si la app está abierta, se entera sola: vigila la carpeta de datos.

   Escribe por el mismo store que la app (escritura atómica, ids validados),
   así que una entrada anotada acá es idéntica a una cargada a mano.
   ═══════════════════════════════════════════════════════════════════════════ */

const store = require('../main/store.cjs');
const { COLECCION, plegar, normalizar, exportar } = require('../main/glosario.cjs');

const AYUDA = `
Uso: node S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs [opciones]

  --expresion "…"    La expresión tal como la dice Fran (obligatoria para anotar).
  --significa "…"    Qué quiere decir.
  --ejemplo "…"      Una frase real donde la usó.
  --notas "…"        Cuándo la usa, con qué tono, contra qué no confundirla.
  --etiquetas a,b    Separadas por coma.
  --confirmada       La dijo o la validó Fran. Sin esto queda como borrador de Claude.
  --forzar           Pisar una entrada que Fran ya confirmó (solo con su visto bueno).

  Si la expresión ya existe (sin mirar tildes ni mayúsculas), se actualizan solo
  los campos que pases. Si ya existe y está confirmada, sin --confirmada ni
  --forzar no se toca: se muestra lo que hay.

  --listar           Muestra todas las entradas.
  --borrar "…"       Elimina la entrada con esa expresión.
  --exportar         Solo regenera glosario.md.
  --ayuda            Esto.

Datos en: ${store.ROOT}
`;

const CON_VALOR = new Set(['expresion', 'significa', 'ejemplo', 'notas', 'etiquetas', 'borrar']);
const SUELTAS = new Set(['confirmada', 'forzar', 'listar', 'exportar', 'ayuda']);

// Una opción mal escrita o sin su valor se dice: antes se ignoraba, y la
// entrada quedaba anotada sin ese campo como si nada.
function leerArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(argv[i]);
    if (!m) throw new Error(`No entiendo «${argv[i]}». Un texto con espacios va entre comillas (--ayuda muestra las opciones).`);
    const [, clave, pegado] = m;
    if (SUELTAS.has(clave)) { out[clave] = true; continue; }
    if (!CON_VALOR.has(clave)) throw new Error(`No existe la opción --${clave} (--ayuda muestra las que hay).`);
    const valor = pegado ?? argv[++i];
    if (valor === undefined || (pegado === undefined && /^--[a-z]+(=|$)/.test(valor))) throw new Error(`--${clave} necesita un valor (si empieza con guiones: --${clave}="…").`);
    out[clave] = valor;
  }
  return out;
}

async function main() {
  const args = leerArgs(process.argv.slice(2));
  const col = store.collection(COLECCION);

  if (args.ayuda || !Object.keys(args).length) {
    console.log(AYUDA);
    return;
  }

  if (args.listar) {
    const todas = (await col.list()).map(normalizar)
      .sort((a, b) => a.expresion.localeCompare(b.expresion, 'es', { sensitivity: 'base' }));
    for (const e of todas) {
      console.log(`${e.confirmada ? ' ' : '?'} ${e.id}  ${e.expresion} — ${e.significa}`);
    }
    console.log(`\n${todas.length} entradas, ${todas.filter((e) => !e.confirmada).length} sin confirmar.`);
    return;
  }

  if (args.borrar) {
    const clave = plegar(args.borrar);
    const hit = (await col.list()).find((e) => plegar(e.expresion) === clave);
    if (!hit) throw new Error(`No hay ninguna entrada «${args.borrar}».`);
    await col.remove(hit.id);
    const { archivo } = await exportar();
    console.log(`Borrada ${hit.id} «${hit.expresion}». Regenerado ${archivo}`);
    return;
  }

  if (args.expresion) {
    const clave = plegar(args.expresion);
    const previa = (await col.list()).find((e) => plegar(e.expresion) === clave);
    if (!previa && typeof args.significa !== 'string') {
      throw new Error('Una entrada nueva necesita --significa.');
    }
    /* Lo que Fran confirmó no se pisa con una propuesta. Pasó el 25/09/2026:
       Fran cargó «como el orto» en la app, Claude la anotó desde el chat un
       minuto después creyendo que era nueva, y el texto de Fran se perdió.
       Sin --confirmada (o sea, una propuesta de Claude) sobre una entrada
       confirmada, se frena y se muestra lo que hay. */
    if (previa?.confirmada && !args.confirmada && !args.forzar) {
      throw new Error(`«${previa.expresion}» ya existe y está confirmada: ${previa.significa}\n`
        + 'No se tocó. Para cambiarla igual (con el visto bueno de Fran): --confirmada o --forzar.');
    }

    const cambios = {};
    for (const campo of ['significa', 'ejemplo', 'notas', 'etiquetas']) {
      if (typeof args[campo] === 'string') cambios[campo] = args[campo];
    }
    if (args.confirmada) cambios.confirmada = true;

    const entrada = normalizar({
      ...(previa || {
        id: await col.nextId('e'),
        origen: args.confirmada ? 'fran' : 'claude',
        createdAt: Date.now(),
      }),
      expresion: args.expresion,
      ...cambios,
      updatedAt: Date.now(),
    });
    await col.save(entrada);
    const { archivo } = await exportar();
    console.log(`${previa ? 'Actualizada' : 'Anotada'} ${entrada.id} «${entrada.expresion}»`
      + `${entrada.confirmada ? '' : ' (sin confirmar)'}. Regenerado ${archivo}`);
    return;
  }

  if (args.exportar) {
    const { archivo, total } = await exportar();
    console.log(`Regenerado ${archivo} (${total} entradas).`);
    return;
  }

  console.log(AYUDA);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
