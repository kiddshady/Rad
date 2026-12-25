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
const { COLECCION, EVITAR, plegar, normalizar, normalizarEvitar, exportar } = require('../main/glosario.cjs');

const AYUDA = `
Uso: node S:\\tools\\Rad\\apps\\Idiolect\\tools\\anotar.cjs [opciones]

  --expresion "…"    La expresión tal como la dice Fran (obligatoria para anotar).
  --significa "…"    Qué quiere decir.
  --ejemplo "…"      Una frase real donde la usó.
  --notas "…"        Cuándo la usa, con qué tono, contra qué no confundirla.
  --etiquetas a,b    Separadas por coma.
  --confirmada       La dijo o la validó Fran. Sin esto queda como borrador de Claude.
  --gusta si|no      Si a Fran le gusta que la usen al hablarle. Lo decide él: va con
                     --confirmada (o --forzar).
  --forzar           Pisar una entrada que Fran ya confirmó (solo con su visto bueno).

  Si la expresión ya existe (sin mirar tildes ni mayúsculas), se actualizan solo
  los campos que pases. Si ya existe y está confirmada, sin --confirmada ni
  --forzar no se toca: se muestra lo que hay.

  Expresiones a evitar (las que Fran no quiere leer de los agentes):

  --evitar "…"       La frase o la costumbre. Con --notas "…" va el porqué.
  --mejor "…"        Qué poner en su lugar (opcional).
  --permitir "…"     La saca de las que hay que evitar.

  Una que ya está no se cambia sin --forzar: se muestra lo que hay.

  --listar           Muestra todas las entradas y las expresiones a evitar.
  --borrar "…"       Elimina la entrada con esa expresión.
  --exportar         Solo regenera glosario.md.
  --ayuda            Esto.

Datos en: ${store.ROOT}
`;

const CON_VALOR = new Set(['expresion', 'significa', 'ejemplo', 'notas', 'etiquetas', 'gusta', 'borrar', 'evitar', 'mejor', 'permitir']);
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
  const colEvitar = store.collection(EVITAR);

  if (args.ayuda || !Object.keys(args).length) {
    console.log(AYUDA);
    return;
  }

  // Son dos listas: mezclarlas en un comando dejaba afuera la mitad sin decirlo.
  if (args.evitar !== undefined) {
    const sobra = ['expresion', 'significa', 'ejemplo', 'etiquetas', 'gusta', 'confirmada', 'borrar', 'permitir'].find((k) => args[k] !== undefined);
    if (sobra) throw new Error(`--${sobra} no va con --evitar (sí --mejor, --notas y --forzar).`);
    if (!args.evitar.trim()) throw new Error('--evitar necesita la expresión.');
  } else if (args.mejor !== undefined) throw new Error('--mejor va con --evitar.');

  if (args.gusta !== undefined) {
    args.gusta = plegar(args.gusta);
    if (!['si', 'no'].includes(args.gusta)) throw new Error('--gusta es «si» o «no».');
    if (!args.expresion) throw new Error('--gusta va con --expresion.');
    // Qué le gusta escuchar no se propone: en un borrador saldría igual en el encabezado.
    if (!args.confirmada && !args.forzar) throw new Error('--gusta lo decide Fran: va con --confirmada.');
  }

  if (args.listar) {
    const todas = (await col.list()).map(normalizar)
      .sort((a, b) => a.expresion.localeCompare(b.expresion, 'es', { sensitivity: 'base' }));
    for (const e of todas) {
      console.log(`${e.confirmada ? ' ' : '?'} ${e.id}  ${e.expresion} — ${e.significa}${e.gusta ? '  (le gusta que la usen)' : ''}`);
    }
    console.log(`\n${todas.length} entradas, ${todas.filter((e) => !e.confirmada).length} sin confirmar.`);
    const evitar = (await colEvitar.list()).map(normalizarEvitar)
      .sort((a, b) => a.expresion.localeCompare(b.expresion, 'es', { sensitivity: 'base' }));
    if (evitar.length) console.log('\nA evitar:');
    for (const e of evitar) console.log(`  ${e.id}  ${e.expresion}${e.mejor ? ` — mejor: ${e.mejor}` : ''}`);
    return;
  }

  if (args.evitar) {
    const clave = plegar(args.evitar);
    const previa = (await colEvitar.list()).find((e) => plegar(e.expresion) === clave);
    if (previa && !args.forzar) {
      throw new Error(`«${previa.expresion}» ya está entre las que hay que evitar`
        + `${previa.mejor ? ` (mejor: ${previa.mejor})` : ''}.\nNo se tocó. Para cambiarla: --forzar.`);
    }
    const cambios = {};
    for (const campo of ['mejor', 'notas']) if (typeof args[campo] === 'string') cambios[campo] = args[campo];
    const entrada = normalizarEvitar({
      ...(previa || { id: await colEvitar.nextId('v'), createdAt: Date.now() }),
      expresion: args.evitar,
      ...cambios,
      updatedAt: Date.now(),
    });
    await colEvitar.save(entrada);
    const { archivo } = await exportar();
    console.log(`${previa ? 'Actualizada' : 'Anotada'} ${entrada.id} «${entrada.expresion}» entre las que hay que evitar. Regenerado ${archivo}`);
    return;
  }

  if (args.permitir) {
    const clave = plegar(args.permitir);
    const hit = (await colEvitar.list()).find((e) => plegar(e.expresion) === clave);
    if (!hit) throw new Error(`«${args.permitir}» no está entre las que hay que evitar.`);
    await colEvitar.remove(hit.id);
    const { archivo } = await exportar();
    console.log(`«${hit.expresion}» ya no está entre las que hay que evitar. Regenerado ${archivo}`);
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
    if (args.gusta) cambios.gusta = args.gusta === 'si';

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
    const { archivo, total, evitar } = await exportar();
    console.log(`Regenerado ${archivo} (${total} entradas, ${evitar} a evitar).`);
    return;
  }

  console.log(AYUDA);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
