# Auditoría de movimiento de BlackCode (6/12/2026)

Pedido de Fran: «se nota demasiado las diferencias de tiempos entre esas transiciones y las demás en general en la app. podés hacer una auditoría sobre el renderizado y la transiciones de toda la app en todos los casos?».

Se leyó el código por siete zonas: chat, lateral y navegación, Settings, páginas, paneles, voz y llamadas, y núcleo con piel. Salieron 94 hallazgos (14 altos, 40 medios y 40 bajos). Los altos se comprobaron contra el código y el de Memory se midió cuadro a cuadro. Los marcados **sospecha** dependen de cómo se comporta en vivo y todavía no se midieron. Algunos números de línea del núcleo vinieron corridos: lo que vale es el archivo y el patrón.

Tiempos de la piel (glass, la que hereda mono): fast 140, base 230 y slow 360 ms.

## La regla que falta: un gesto, una pieza

Cada gesto de la app tarda una de tres cosas:

- **Cambiar de vista** (el fundido del router): 230 ms.
- **Relevar contenido** (`swapText`, `relay`): 140 de salida + 230 de entrada = **370 ms**. `reconcile` tarda unos 330.
- **Abrir o cerrar algo** (pliegue, panel u overlay): 230 ms.

Las diferencias que notás salen de las vistas que encadenan piezas en fila con `await` o con delays sumados en el CSS. Cada pieza está bien, pero la suma pasa de 500 ms:

| Gesto | Antes | Con la regla | Estado |
|---|---|---|---|
| Memory: cambiar de agente | ~830 + IPC | ~360 | **arreglado** |
| Settings › Voice: Listen with / Transcribe with / Voice engine | 740, y rebota | ~370 | pendiente |
| Settings › MCP: «Where it runs» | 740, y rebota | ~370 | pendiente |
| Tasks: «When» en el formulario | 740, y rebota | ~370 | pendiente |
| El ojito de las llaves | 590 | ~370 | pendiente, decisión tuya (ver abajo) |
| Skills: aprobar (los botones de la fila) | 510 | ~300–400 | pendiente |
| Cambiar de chat | 370 + carga del disco, y el título se adelanta | 370 desde el clic | pendiente |
| De Inicio a un chat | ~390 + carga, con dos fundidos multiplicados | 230 | pendiente |
| Agents › «Open chats» | 230 + relevos que siguen debajo | 230 | pendiente |

El arreglo de fondo es del núcleo: una pieza `glide` en `motion.js` que deslice el alto **en el mismo tramo** que el relevo, no después. Hoy no existe, y por eso cada vista se arma la suya (Memory tenía la suya a mano). Ver «Núcleo».

## Altos (se ven seguido)

1. **Las fórmulas parpadean mientras llega una respuesta.** En cada cuadro del streaming, el bloque vivo se rearma y cada fórmula vuelve a dibujarse con `rad-fade-in` desde 0. En química pasa en casi toda respuesta. Archivos: `markdown.js` (`retocar`, `enLinea`, `armar`), `blackcode.css` (`.dm-formula .katex { animation }`) y `formula.js`. Arreglo:
   - sacar la animación;
   - reusar los nodos de fórmula por su `tex`;
   - relevar solo el paso de pendiente a dibujada.
2. **Un turno que arranca con una tool pierde el nombre del agente.** El nombre que estaba arriba de «Thinking» desaparece de golpe cuando entra la primera fila de tool. Es `marcarTurnos` en `chat.js`: la fila de tool cierra el turno sin abrirlo. Parece un bug funcional además de visual.
3. **Borrar varios chats va de a uno.** Pasa con la selección y con «Delete all» de Channels. Las filas se van una por una, el resto viaja en cada paso, y la conversación salta de un chat a otro que también se está borrando. Hoy es `for (const id of ids) await datos.borrarChat(id)` en `chat.js`. Arreglo: un `borrarChats(ids)` con un solo cambio y un solo aviso.
4. **Agents › «Open chats» se siente como dos transiciones.** La vista del chat, oculta pero montada, arranca sus relevos antes del fundido, y la conversación cambia después de que el fundido terminó. Arreglo: lo que cambia con la vista oculta se asienta sin animar.
5. **Las notas debajo de los switches de Settings saltan.** Pasa con «Ask before each tool call», «Let a model name new chats», «Keep running in the tray», «Let voice act» y otros. `.dm-tarjeta-instr { display: -webkit-box }` está en la capa `app` y le gana a la grilla de `.rad-swap`, así que el texto nuevo se apila debajo del viejo y después salta. **Verificado** (capas en `blackcode.css:12` y `core.css:10`).
6. **Settings › Voice y el formulario MCP: 740 ms y rebote.** Las cajas hermanas se pliegan una y después se despliega la otra, así que todo lo de abajo sube y vuelve a bajar. **Verificado** (`.dm-voz-motor`, delays `fast + base` y `fast + base × 2`).
7. **Las filas de servidores MCP cambian de alto de golpe.** Pasa con el renglón de tools y el de secretos, y con Reconnect al conectar o fallar: `hidden` + `display: none`.
8. **Tasks › «When»:** el mismo rebote de 740 ms que Voice (`parteLapso` y `parteHora`).
9. **Tasks:** al crear o borrar una tarea, la tarjeta Results salta el alto de una fila de golpe (el contenedor cambia de alto en el primer cuadro).
10. **Canvas:** cerrar A y abrir B muestra un instante el título de A. Además el cuerpo hace un doble fundido, así que abrir el canvas se siente más lento que la terminal o el navegador.
11. **La isla de voz no sigue la voz en la primera frase.** El bucle de dibujo muere en el primer cuadro porque la isla todavía no tiene `data-visible`. Está en `senales.js` (`dibujar` y `mostrarIsla`) y **se ve en el código**.
12. **El aviso de actualización encima dos toasts.** `updates.js` cierra el toast y crea otro en el mismo cuadro, y por ~200 ms se ven dos vidrios con dos frases. Arreglo: un `toast.update()` que releve el texto en el mismo nodo. Es del núcleo.
13. **Memory:** cambiar de agente tardaba ~830 ms. **Arreglado** (ver arriba).

## Núcleo (afecta a todas las apps de Rad; va en el mismo commit con la adaptación de Idiolect, Krums y la vitrina)

- **`glide`**: deslizar el alto con el relevo, con la lección del rebote (`overflow: clip`, `align-content: start`, `grid-auto-rows: max-content`). Lo piden Memory, Tasks, Skills, Agents, Settings (notas de varios renglones, estados, «Last heard») y el formulario de agente.
- **`swapText`**:
  - un span vacío hace esperar 140 ms al texto que llega aunque no haya nada saliendo;
  - dos relevos seguidos enciman el primero con el tercero;
  - la celda cambia de alto de golpe cuando la frase nueva tiene otra cantidad de renglones.
- **`createSelect.setOptions()`**: hoy Settings rearma los selects con `remove()` (voces, micrófonos, agentes, modelos) y el rótulo cambia de golpe. Con el menú abierto, puede quedar colgado.
- **Pliegues que recortan lo que todavía se ve:**
  - el rótulo de la pestaña que deja de estar activa;
  - el renglón de error de un campo;
  - en BlackCode también: grupos Pinned/Recent/Channels, pie Thinking/Writing, hora y cuenta, aviso de la llave, tira de adjuntos y aviso de Memory y Skills.

  El molde correcto ya existe en `.dm-pliegue` y `.dm-tool-salida`: al cerrar, primero se va lo de adentro; al abrir, crece en ease-out.
- **Anillo de carga:** sale en slow (360) cuando todas las salidas son más cortas que su entrada, y su plazo de red (350) vence antes. Si vuelve a cargar mientras se apaga, quedan dos anillos encimados (**sospecha**).
- **Hover de pestaña:** 230 ms, contra 140 en el resto de los hovers.
- **Toasts de vidrio que viajan con FLIP** (canto sucio sobre fondo claro) y **un modal que reemplaza a otro** (el velo se aclara y se oscurece). Las dos son **sospecha**.

## Medios y bajos, por zona

**Chat**
- Al mandar o al entrar un mensaje pegado al fondo, el scroll salta en seco (`alFondo`).
- El campo de escribir se cae de hasta 220 px a un renglón en un cuadro al mandar.
- Las imágenes de tools llegan sin tamaño reservado: el hueco de 96 px salta a 420 px y la captura mide 0 hasta decodificar.
- «Jump to latest» usa el scroll suave nativo con un tope de 700 ms a mano.
- Durante el streaming, los bloques nuevos (código, tabla) aparecen enteros en un cuadro.
- Los adjuntos y las pestañas del navegador tienen una entrada doble (CSS + reconcile).
- La frase «No chats match "…"» y «Matches · N» se relevan enteras con cada tecla.
- Al renombrar el agente, los nombres de los turnos cambian de golpe.
- Valores a mano: `+40`, `+80`, la cúbica del zoom del visor y la captura en slow.

**Lateral**
- Fijar un chat no viaja: por ~140 ms está en dos lugares (Pinned y Recent).
- El selector de modelos salta al buscar con la lista scrolleada (`scrollTop = 0` después de pintar).
- El formulario de agente salta al cambiar de proveedor (la nota pasa de 0 a 2 renglones).
- La tarjeta de un agente cambia de alto de golpe al guardar.
- El tacho de la selección pasa de 0,4 a 1 de opacidad sin transición.
- «2 selected» → «3 selected» releva la frase entera.
- El segmentado Newest/Cheapest prende y apaga el fondo en vez de deslizar la marca, como hace el de Settings.

**Settings**
- El saldo de OpenRouter parpadea cada vez que se abre Settings (valor → «…» → el mismo valor).
- «Last heard» aparece y desaparece con `display: none`.
- El detalle de una llave rechazada se pliega y vuelve a desplegarse con «Check again».
- «Check again» aparece sin entrada.
- El campo de la llave se vacía de golpe al guardar o quitar.
- `MINIMO_MS = 600` está a mano en `actualizacion.js`.
- El porcentaje de descarga salta en vez de correr.
- El rótulo de un switch apagado pasa a gris sin transición.
- Reabrir Settings mientras se cierra deja vacío el panel que se va (**sospecha**).

**Páginas**
- La cuenta de About you parpadea con cada tecla (releva la frase entera).
- El pie de las tarjetas de Memory, Skills y Tasks salta al agregar o borrar.
- Notes: plegar una carpeta encima dos textos ~100 ms (**sospecha**); el resumen de una nota aparece o desaparece con `display: none`; Edit ↔ Done corre los botones de al lado.
- Las filas editadas cambian el texto en seco.

**Paneles**
- Navegador: al ir a una pestaña en blanco, la página desaparece sin foto (fogonazo si era clara).
- Canvas: cuando el agente escribe el canvas abierto, el documento entero se releva y el scroll vuelve arriba. La última tarjeta de la barra hace caer la barra de golpe.
- Terminal: «PowerShell 7» aparece de golpe y el título sube 8 px; la shell aparece de golpe la primera vez.
- Del navegador estirado a la terminal se ven dos velos encimados.
- Edit/Save del canvas corre 4 px lo que se va.
- El nombre de la pestaña activa cambia de color sin transición.
- Recargar y Parar se cruzan encimados.
- Los paneles salen en 230 cuando el resto de las salidas son más cortas que su entrada.

**Voz y llamadas**
- El reloj de la pastilla corre mientras conecta y vuelve a 00:00 al conectar.
- Las barritas saltan a mitad de su ciclo al empezar a hablar y caen en seco al callarse.
- Un hueco entre pedazos de audio hace parpadear «Speaking…» en la barra de estado.
- Las barras de la isla cambian de golpe entre fases.
- La pastilla puede entrar encima de la isla todavía entera (**sospecha**).
- El texto de la isla sale en ease-in, distinto de la barra de estado.
- Carreras de dos cuadros pueden dejar la pastilla o la isla pegadas a la vista.

## Decisiones que son tuyas

1. **El presupuesto de tiempo.** Propongo la tabla de arriba: relevar contenido en ~370 ms, abrir y cambiar de vista en 230, y ningún gesto con piezas en fila.
2. **El ojito de las llaves.** Hoy sale en 230 ease-in y vuelve en 360, y la vuelta en slow vino de que con fast las dos mitades te resultó brusco. La propuesta es fast parejo para salir y base frenando para volver: no es fast + fast. Es el mismo tiempo que ahora tiene Memory, que ya podés probar en dev.
3. **Las salidas de los paneles** (canvas, navegador, terminal): ¿más cortas que la entrada, como el resto (230 → 140)?
4. **El orden de trabajo.** Primero el núcleo (`glide`, `swapText`, `setOptions` y `toast.update`), porque la mitad de los arreglos se apoyan en eso. Después los altos de BlackCode, y los medios y bajos por zona.
