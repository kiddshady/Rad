# Changelog

## BlackCode 1.63.0 (2026-12-25): los modelos de Anthropic llegan solos

- **La lista de Anthropic se le pide a la API**, como las de Venice, OpenRouter y
  Ollama (idea de la 1.62.3, con el OK de Fran). Un modelo nuevo aparece solo, con
  el respaldo y el largo máximo que la API declara para él. No gasta créditos.
- Entran los vigentes que aceptan `effort`, que va en todos los pedidos: primero el
  más nuevo de cada línea y después los anteriores. Un agente nuevo arranca con el
  Opus más nuevo. Sin llave o sin conexión queda la lista de reserva.
- **Las cuatro listas se repasan cada hora** y se piden si pasaron seis. Solo se
  pedían al arrancar, y la app vive en la bandeja: podían quedar viejas por días.
- Si la lista vino igual no se avisa a la interfaz: rearmaba los selects de
  Settings, y con el repaso uno abierto se habría cerrado solo.
- A un modelo que no está en ninguna lista ya no se le pide respaldo a ciegas.

## BlackCode 1.62.3 (2026-12-25): los modelos 5.6 de Anthropic

- **Claude Opus 5.6 y Claude Sonnet 5.6** en la lista de modelos. Faltaban porque
  la de Anthropic está escrita a mano (`main/anthropic.cjs`) y había quedado en los
  5.5; Fran lo notó al volver a usar a Zac con su crédito de la API.
- Los 5.5 quedan al final de la lista: un agente que ya los usa no cambia solo.
- Un agente nuevo de Anthropic arranca con Opus 5.6.

## Idiolect 0.9.0 y BlackCode 1.62.2 (2026-12-24): las que le gusta que usen con él

- **«Me gusta que la usen conmigo»** en la ficha, apagado de fábrica. El glosario
  decía cómo entender a Fran y qué no decirle, pero no qué le gusta escuchar de
  vuelta. Las marcadas salen juntas en un renglón del encabezado, no con una marca
  en cada línea: son pocas, y casi todas las demás dirían que no.
- **La regla de tono pasó al encabezado del glosario.** Estaba en el CLAUDE.md
  global, así que a BlackCode no le llegaba, y se pisaba con el «no para imitarlo».
- El encabezado del panel «Así le llega a Claude» cambia renglón por renglón: el
  que llega entra fundiéndose. Antes se rehacía entero.
- El CLI suma `--gusta si|no`. Va con `--confirmada`: lo decide Fran, no se propone.
- BlackCode presenta el glosario diciendo que no se imita al usuario, salvo con
  las expresiones que el propio glosario diga que se pueden usar.

## Idiolect 0.8.0 (2026-12-24): expresiones a evitar

- **Pestaña Evitar**, pedida por Fran: las expresiones que no quiere leer de los
  agentes, con qué poner en su lugar y por qué molestan. Se cargan, se editan y se
  deshacen como las del glosario, pero son otra lista (`data/evitar`).
- **Viajan en los mismos archivos**, en una sección al final de `glosario.md` y de
  `glosario-agentes.md`: así les llegan a Claude Code y a BlackCode sin tocar nada
  más. Sin ninguna cargada, la sección no existe.
- El CLI suma `--evitar "…" --mejor "…"` y `--permitir "…"`.
- La vista tiene un botón que copia la sección, para pegarla donde el archivo no
  llega solo.

## La firma llega a las apps que no son de Rad (2026-12-22): solo herramientas

`release.mjs` publica también Scrawl, Umbral y Calco, firmadas con la misma clave.
Cada una lleva una copia de la verificación (`tools/firma-suelta`), y el release se
niega si la copia no es la de acá. Ver `packages/core/docs/firma-actualizaciones.md`.

## Pieles: apagado se ve apagado (2026-12-22): núcleo 0.33.1, classic 0.7.3, glass 0.3.2, mono 0.1.6, violeta 0.1.3, graphite 0.1.3, vitrina 0.18.3

Repaso entero del CSS del núcleo y de las cinco pieles.

- **Un control apagado se ve apagado** en todas las pieles: el botón de ícono, el
  select y el botón callado quedaban iguales que prendidos (en BlackCode, atrás y
  adelante del navegador sin a dónde ir), y encima respondían al mouse. Un check
  o un switch marcado y apagado se atenúa.
- **Mono y violeta: un campo con error sigue rojo al enfocarlo.** El foco de la
  variante le ganaba por la capa al del error, y el rojo se iba justo al ir a
  corregirlo. `verify-skins` ahora lo exige en toda piel que herede.
- **Glass, mono y violeta: check, radio, switch y destructivo ya no cambian la
  sombra de golpe.** Las dos listas no tenían la misma forma (inset contra de
  afuera) y así no hay transición que valga.
- **Graphite: el primario, el destructivo y el callado van sin contorno**, como en
  la plantilla original.
- Un select adentro de un campo con error también se marca en rojo.
- La vitrina muestra los controles apagados, y el humo compara cada uno contra
  su versión prendida y la forma de sus sombras.

## Idiolect 0.7.0 y Krums 0.7.0 (2026-12-22): nada se pisa, nada se calla

De la auditoría del 22/12/2026. Las dos traen además el núcleo 0.33.0.

**Idiolect**

- **Una entrada nueva ya no puede pisar a otra**: la app pedía el id al empezar a
  escribirla y la guardaba después; si en el medio Claude anotaba una desde el
  chat, salían con el mismo id. Ahora el id queda reservado.
- **Descartar y borrar se pueden deshacer** desde el aviso.
- Un borrado que falla se dice y la entrada sigue en la lista (desaparecía y
  volvía después). Un guardado que falla ofrece «Reintentar», y «confirmada» se
  anuncia recién cuando se guardó.
- Un JSON editado a mano con un error se aparta con aviso; con BOM se lee, y uno
  a medio guardar ya no se toma por roto.
- El panel avisa si una expresión está dos veces.
- `anotar.cjs` rechaza una opción mal escrita o sin valor (la ignoraba) y acepta
  `--clave="…"`.

**Krums**

- **«50.000» en pesos son cincuenta mil**: el formulario lo leía como 50.
- **Borrar saca la fila elegida** aunque con la pregunta abierta entre otra más
  arriba.
- **Se pone al día sola cada hora**, también los saldos y los movimientos: con la
  app en la bandeja quedaban como al abrirla, y los precios podían tener dos horas.
- **Los movimientos de Base no se saltean**: se leía hasta el último bloque, y un
  nodo atrasado contestaba «nada nuevo». Los últimos 15 quedan para la próxima.
- Cambiar la dirección con una lectura en curso lee la nueva.
- Un consumo de Venice muy largo se lee entero (cortaba a las 50 páginas y
  guardaba lo que hubiera).
- Un «Envío» cargado a mano se reconoce en la red y no se duplica.
- El informe que se está leyendo no vuelve arriba cuando cambia un CSV.
- Ajustes dice si lo guardado no se pudo leer, el Resumen dice si al total le
  falta Binance, y un CSV abierto en otro programa se explica.

## BlackCode 1.62.1 (2026-12-22): los servidores MCP se cierran de verdad

Lo que había quedado anotado sin arreglar en la 1.62.0.

- **Un servidor MCP abierto con `npx` (o `uvx`) seguía corriendo después de
  cerrarlo, y también con la app cerrada**: se mataba al `cmd.exe` que lo lanza
  y no a él. Ahora tiene 0,8 s para irse solo y, si no, se baja con todo lo que
  lanzó; la app espera eso antes de salir (con tope de 4 s).
- **La voz local no sonaba si se la probaba recién cambiada**: la frase iba al
  proceso que se estaba yendo. Ahora levanta otro.
- **Mensajes con muchas fórmulas**: cada una rearmaba el resto del texto, y con
  1000 un repintado tardaba 80 ms. El costo ya no crece con el cuadrado.
- En Settings, las tools y las claves de un servidor se despliegan y se pliegan
  en vez de aparecer de golpe, y «Reconnect» se esfuma sin correr a los otros.
- Pruebas nuevas: notas, «About you» y canvas que no se pueden guardar o que
  borran con un borrador encima, dos celus llamando a la vez, y los bloques del
  markdown.

## BlackCode 1.62.0 (2026-12-22): permisos que se leen, contraseñas que no se guardan y nada que se pierda

De la auditoría del 22/12/2026.

- **La tarjeta de permiso ya no abre con el foco en «Allow»**: el Enter o la
  barra de lo que se venía escribiendo aprobaba la tool sin leerla. Y apagar
  «Ask before each tool call», o dejar que la voz o Telegram actúen solos, pide
  confirmación.
- **Las contraseñas no quedan en el chat**: lo que `browser_type` escribe en una
  página y las del cuerpo de un `http_request` se guardan tapadas. Los chats de
  antes no se tocan.
- **Una credencial no cruza a otro sitio en un redirect**, aunque la haya escrito
  el modelo. Y una tarea sin nadie mirando que leyó archivos ya no puede sacar
  datos abriendo una dirección con `os_open`.
- **Cada chat tiene su borrador**: lo escrito sin mandar pasaba al chat siguiente.
- **Telegram no pierde mensajes**: se guardan hasta que el agente los recibe (se
  perdían los que llegaban con la app abriendo o cerrándose), una imagen que no
  sale no se lleva la respuesta, y si la respuesta no pudo salir se avisa.
- **Bases de datos**: un script que falla a mitad de una transacción la deshace y
  lo dice; antes quedaba abierta y lo siguiente se perdía con un «OK».
- **Notas, memoria y canvas**: si algo no se pudo guardar se pregunta antes de
  dejarlo, y un canvas borrado con cambios los devuelve al restaurarlo.
- **Tareas**: un chat que espera un permiso no las frena, un comando largo no se
  toma por un proveedor mudo, y renombrar una de una sola vez no la repite.
- **MCP**: el error incluye lo que el servidor dijo por stderr, y los secretos
  que Windows no puede descifrar no se borran al guardar.
- De paso: si el micrófono falla al iniciar una llamada se suelta y se avisa, dos
  celus a la vez no abren dos llamadas, Supr cierra la pestaña del navegador con
  el foco, y los textos de Settings dicen dónde está cada llave.

## Núcleo 0.33.0, classic 0.7.2 y vitrina 0.18.2 (2026-12-22): los fallos se dicen y la ventana vuelve

De la auditoría del 22/12/2026.

- **Si se cae la interfaz, vuelve sola** (`main/recuperar.cjs`): la ventana quedaba
  en blanco hasta cerrar la app. Con tope de tres por minuto.
- **Una descarga de actualización que falla se dice siempre**, también si se cae
  antes del primer progreso, y ofrece «Reintentar».
- **Con una versión bajando o lista no se vuelve a buscar**: la búsqueda de cada
  seis horas devolvía el aviso a «Descargar» y «Reiniciar» dejaba de andar.
- **Un guardado que no entra ni reintentando avisa** con un toast, una vez. Y al
  cerrar, `flushAll` espera a todos aunque uno falle: antes los demás podían
  quedar a medio escribir.
- **classic: `--rad-text-3` sube a `#8b919d`** (daba 3,57:1 sobre la superficie más
  clara). El contrato pide 4,5:1 a text-3 en todas las pieles; las otras ya cumplían.

## BlackCode 1.61.1, @rad/fonts 0.6.0 y vitrina 0.18.1 (2026-12-17): el modal del agente según la piel y Google Sans Code

- **La sombra del modal del agente va solo con piel opaca** (graphite,
  classic). La 1.60.2 se la ponía con todas, y con mono el modal de vidrio
  quedaba casi del negro de los campos y no se separaban (Fran lo vio). Usa
  la misma marca `data-dm-opaca` que los paneles de la escena. El humo la
  mide con la marca y sin ella.
- **Google Sans Code entra en `@rad/fonts`** (`google-sans-code`, rol mono),
  con los archivos de Graphite (@fontsource-variable 5.3.3, OFL). Sale sola en
  el panel de Apariencia, así que BlackCode la ofrece en Settings › Appearance
  para el código. Solo latín: el griego lo toma la que siga en la pila
  (pedido de Fran).
- La vitrina la muestra junto a JetBrains Mono y Roboto Mono, y su humo
  comprueba que carga y que está entre las opciones.

## BlackCode 1.61.0 (2026-12-16): el redactor en un bloque y el cursor del acento

- **Con una piel opaca** (graphite, classic), **el redactor va adentro de un
  bloque un poco más grande**, como en Antigravity: un aro de 6 px entre la
  hoja y el campo, de un gris a mitad de camino entre los dos, con un filete
  afuera y otro en el campo. Es sombra, no otra caja: sigue al radio y no toca
  el maquetado; el margen le hace lugar. Al soltar un archivo sigue el halo del
  acento, ahora por fuera del aro (pedido de Fran).
- **Settings con piel opaca: el lado de las tarjetas baja medio escalón**, a
  mitad de camino entre el gris del modal y el de la columna de pestañas
  (`surface-0` al 22,5 %, la mitad de la sombra de la columna). En graphite
  pasa de `#1c1e24` a `#18191e` (pedido de Fran).
- **El cursor de la terminal es del acento de la piel**, con su aureola, y la
  letra de encima en `on-accent`; sin foco, el mismo bloque apagado al 30 %
  (antes, el blanco de la app; pedido de Fran). En mono casi no cambia.
- El humo mide las tres cosas (las de piel opaca prendiendo la marca a mano,
  porque corre con mono).

## BlackCode 1.60.3 y núcleo 0.32.0 (2026-12-16): listas que se achican sin saltar

- **`reconcile()` tiene la opción `height`** (la del reconcile de Opal): la
  caja va de su alto al nuevo en vez de saltar. Sin eso, la fila que se va sale
  del flujo y la lista pierde su alto en un cuadro, así que lo de abajo sube de
  golpe. Al achicarse espera a que la fila casi no se vea; si la lista es una
  grilla, mientras viaja lleva `align-content: start` (si no, las filas se
  estiraban al alto viejo y bajaban 39 px antes de subir). Apagada de fábrica.
- **Borrar una tarea ya no hace saltar a Results** (Fran lo vio): subía 77 px
  en un cuadro; ahora viaja en ~250 ms. Lo mismo al crear, al deshacer y al
  borrar la última. También en las listas de Skills, Memory, los servidores
  MCP y las tools de confianza. El humo mide la tarjeta de abajo al borrar.

## BlackCode 1.60.2 (2026-12-16): el modal del agente más oscuro

- **El fondo del modal de un agente** (Edit agent / New agent) lleva la misma
  sombra que la columna de pestañas de Settings (`surface-0` al 45 %, encima
  del color del modal): el gris contrastaba mucho con el negro de los campos
  (pedido de Fran). El humo lo mira.

## BlackCode 1.60.1 y graphite 0.1.2 (2026-12-16): paneles que se separan

- **Con una piel de superficies opacas** (graphite, classic) el navegador, el
  canvas y la terminal suben un escalón (`surface-2`) y llevan el filete de las
  hojas: eran del mismo gris que la conversación y no se separaban (Fran lo vio
  en graphite). BlackCode mide si `surface-1` es opaca (`data-dm-opaca` en la
  raíz); con vidrio queda como estaba.
- **La columna de pestañas de Settings va más oscura** que el resto del modal
  (pedido de Fran), en todas las pieles.
- **Graphite ya no nombra a Antigravity** en su descripción: se parece a su
  «Default Dark» pero no es ese tema, y el acento es un azul a secas.

## BlackCode 1.60.0 y núcleo 0.31.1 (2026-12-16): Settings › Appearance

- **Una pestaña nueva en Settings, Appearance** (pedido de Fran), con el panel
  del núcleo 0.31.0: la piel (mono, que sigue siendo la de fábrica, graphite,
  classic, glass o violeta) y la fuente de la interfaz y la del código. Al
  aplicar, BlackCode se cierra y vuelve a abrir; si un agente está
  contestando, corre una tarea o hay una conversación de voz abierta, primero
  pregunta. El ícono de la pestaña es la gota de la vitrina.
- **Las pieles traen su descripción en inglés** (`descriptionEn` en el
  manifiesto) y el panel la usa en una app con `lang: 'en'`: BlackCode no
  muestra castellano.
- **`npm run shots:blackcode -- --skin <id> …`** saca las fotos con otra piel
  (`blackcode-<piel>-<escena>.png`), y hay una escena `apariencia`.
- El humo de BlackCode mira la pestaña: las cinco pieles, mono elegida y en
  uso, Inter y Roboto Mono, y «Apply» apagado (y que se vea apagado) hasta que
  algo cambie.

## Núcleo 0.31.0, fonts 0.5.0 y Rad 0.18.0 (2026-12-16): la apariencia la elige el usuario

- **`rad.start({ appearance: { skins, fonts } })` y `/@core/appearance.js`.**
  Pedido de Fran: «una parte de apariencia en settings para elegir un theme en
  base a las pieles», en el núcleo para que la tenga cualquier app. La app
  ofrece pieles y deja elegir la fuente de la interfaz y la del código;
  `appearancePanel({ beforeApply })` es el panel listo para su Settings
  (tarjetas de pieles con su `preview`, dos selects y «Aplicar»). Aplicar
  guarda en `_apariencia` y la app se reabre: la piel fija el color con que
  nace la ventana. Gana el usuario sobre la app y la app sobre lo de fábrica;
  `RAD_SKIN` pasa al núcleo y le gana a todo. Lo guardado que ya no sirve (una
  piel que la app no ofrece, una fuente que salió del catálogo) se ignora con
  un aviso. El acento libre no está, a propósito: Fran no lo quiere. Estilo
  del panel solo con tokens (`core.css`), así se ve con cualquier piel. Lo
  nuevo: `main/apariencia.cjs`, `renderer/appearance.js`, `rad.appearance` en
  el puente, textos en `strings.js`.
- **JetBrains Mono entra a `@rad/fonts`, Cascadia Mono sale** (pedido de
  Fran). Variable (100–800, normal e itálica), latin, latin-ext y griego, de
  @fontsource-variable/jetbrains-mono 5.3.1. Cascadia era una opción del
  sistema (no viajaba con Rad) y ninguna app la elegía; queda solo de reserva
  al fondo de las pilas de classic y glass.
- **La vitrina** usa el panel del núcleo en su vista Apariencia (antes
  «Pieles», con su propio selector y los canales `pieles:*`, que se fueron).
  La piel que tenía guardada en «vitrina» se pasa una vez a `_apariencia`.
  La muestra de monos de la vista Texto compara Roboto Mono con JetBrains
  Mono.
- **El humo** prueba el panel (una sola elegida y en uso, «Aplicar» solo con
  un cambio, flechas e Inicio en el grupo, fuentes del catálogo sin Cascadia,
  rechazo de una piel o una fuente que no corresponde) y la precedencia en la
  pasada 2: la app pide Google Sans y Roboto Mono, el usuario eligió
  JetBrains Mono en la pasada 1, y tiene que ganar la del usuario.
- **Un botón primario o destructivo deshabilitado se veía prendido** en las
  cinco pieles: `:disabled` y `[data-variant]` empataban en especificidad y
  ganaba la variante, que va después. Ahora lo apagado gana (sin fondo, letra
  tenue, el canto de un botón común; la sombra con la misma forma, así
  interpola). Lo vio el «Aplicar» del panel; el humo mide que el apagado no
  tenga fondo. classic 0.7.1, glass 0.3.1, mono 0.1.5, violeta 0.1.2,
  graphite 0.1.1.

## skin-graphite 0.1.0, fonts 0.4.0 y Rad 0.17.0 (2026-12-16): la piel graphite

- **Piel nueva, `@rad/skin-graphite`**, la plantilla Graphite (S:\tools\Graphite)
  hecha piel. Hereda de classic, de donde nació Graphite, y solo cambia lo
  suyo: superficies de obsidiana (#070708 → #1c1e24), el azul de Antigravity
  (#2f71e3) con letra blanca, el escenario flotante (aire a la derecha y
  abajo, redondo de las cuatro esquinas, canto de un píxel AFUERA: adentro lo
  taparían las vistas y habría que fundirlo en cada cambio de forma), la
  navegación monocroma (rail y pestañas con un tinte blanco, el acento queda
  para la acción), selects en pastilla, el rojo hondo de relleno para el botón
  destructivo y el cierre, y las duraciones, curvas y tamaños de Graphite.
  Pedido de Fran: la opción «solo la piel»; las piezas que Graphite tiene y Rad
  no (barra de menús de texto, panel lateral, Settings grande, segmentado,
  deslizador, selector de acento) quedan para cuando una app las pida.
- **`@rad/fonts` suma Google Sans** (OFL, roles `ui` y `display`). Solo trae
  latín: el griego lo toma la que siga en la pila. La pila de graphite empieza
  con Google Sans y no repite Inter (el núcleo la pone adelante por su cuenta,
  y el humo falla si queda dos veces). Para verla, la app la pide con
  `rad.start({ fonts: { ui: 'google-sans', display: 'google-sans' } })`.
- **La vitrina** muestra la piel nueva, y `RAD_SHOWCASE_UI=google-sans` cambia la
  fuente de la interfaz (así se sacan las fotos de graphite con su letra).

## BlackCode 1.59.1 (2026-12-14): «…» en la fila de una tool que corre

- **La fila de una tool corriendo termina en «…», no en seco.** `ask_agent`,
  `delegate` y `generate_image` recortaban su etiqueta de «running» a 80
  caracteres con un `slice` pelado, y la fila quedaba en «en esa máquin».
  Ahora pasan por `resumir()` de `main/tools/base.cjs`: un renglón, entero si
  entra y con «…» si no, el mismo recorte que el digest de `motor.cjs` que se
  ve cuando la tool termina. Prueba en `test-blackcode-tools-delegar.mjs`.
- **Aprobar una skill desde el celu lleva la huella de lo leído.** El puente
  del celu no le pasaba la huella a `skillAprobar`, así que la protección de
  SEC-3 (1.58.0) no existía en BlackCode Mobile: un agente podía cambiar la
  propuesta mientras se leía en el celu (auditoría de Gemini, UI-4). Un celu
  viejo, sin huella, sigue como antes.

## Herramientas (2026-12-10): la clave de los releases en papel

- **`tools/release-key-papel.mjs`** pasa el `.radkey` (cifrado) a una hoja para
  imprimir: un QR y 8 renglones de 30 caracteres A–Z y 2–7, cada uno con dos
  letras de control. `comprobar` dice si lo tipeado (o lo que leyó el celu del
  QR) da la misma clave y si abre con la contraseña; `restaurar` lo vuelve a
  `.radkey`. Si un renglón está mal tipeado, dice cuál. La hoja explica el
  formato, para poder recuperarla aunque no esté el repo. Lo corre Fran.
- Test nuevo, `tools/test-release-papel.mjs`: lee el QR con jsQR, como un celu.
  Dependencias de desarrollo nuevas: `qrcode` (MIT) y `jsqr` (Apache-2.0).

## Idiolect 0.6.0, Krums 0.6.0 y Rad 0.16.0 (2026-12-10): las versiones puente

Las tres apps (y BlackCode 1.59.0) pasan al núcleo 0.30.1, que verifica la
firma de cada actualización. Son el puente del plan de transición
(`packages/core/docs/firma-actualizaciones.md`): a las instaladas les llegan
todavía sin verificar, porque las instala el updater viejo; desde ahí, todas
se verifican. No cambia nada más de cada app; Idiolect, Krums y la vitrina
también se llevan lo que sumó el núcleo desde su versión anterior (entre
otras cosas, el reintento de un guardado que falla).

## Rad core 0.30.1 (2026-12-10): la clave de los releases

Fran creó la clave de los releases con `tools/release-key.mjs` (cifrada, con su
contraseña) y el núcleo trae la pública (huella `97a2b765a93ace8b`). Desde esta
versión una app verifica sus actualizaciones contra esa clave, y `release.mjs`
puede publicar. La privada no está en el repo.

## Rad core 0.30.0 y BlackCode 1.59.0 (2026-12-10): actualizaciones firmadas

IPC-1 de la auditoría de BlackCode. Hasta acá una app instalaba lo que hubiera en
su repo de releases: quien pudiera publicar ahí (un token de `gh`, la cuenta de
GitHub) le hacía instalar un `.exe` propio a todas las apps, en las dos PCs.

- **Nada se instala sin una firma válida.** Cada release lleva una firma ed25519
  del instalador (atada al `appId`, la versión y el sha512 del `.exe`) en un
  campo nuevo del `latest.yml`, `radSignature`. El núcleo la verifica al
  encontrar la versión (sin firma no ofrece bajarla), al terminar de bajarla
  (si no da, la borra) y otra vez al instalar, también cuando se instala sola
  al cerrar la app. Una versión rechazada se avisa con un toast de peligro y,
  en BlackCode, en Settings › About.
- **`tools/release.mjs` firma** con la clave de `RAD_RELEASE_KEY` (fuera del
  repo, cifrada con scrypt y AES-256-GCM: la contraseña la pide en la terminal
  y la tipea Fran, así que un agente no publica ni firma solo), y verifica la firma en el `dist` y en lo que sirve GitHub. No publica
  si la clave no es la pareja de la pública del núcleo, ni si el `appId` del
  build no es el que la app le pasa a `rad.start`.
- **`tools/release-key.mjs`** crea el par (lo corre Fran: pide la contraseña):
  la privada adonde diga él (nunca adentro del repo) y la pública en `packages/core/main/clave-actualizaciones.cjs`.
  Sin clave, ninguna app con este núcleo instala actualizaciones y
  `release.mjs` no publica (la 0.30.0 salió así; la clave llega en la 0.30.1).
- La primera versión con esto les llega a las instaladas viejas sin verificar:
  el plan de transición está en `packages/core/docs/firma-actualizaciones.md`.
- `updater.setup` recibe `appId` y `lang` (los pasa `rad.start`), e `install()`
  devuelve una promesa. Test nuevo: `tools/test-core-firma.mjs`.

## BlackCode 1.58.0 y Rad core 0.29.1 (2026-12-09): el resto de la auditoría

La auditoría que empezó Gemini se terminó (zonas 1 y 4 a 8) y se arreglaron los
hallazgos confirmados. Cada arreglo tiene su test, y cada test falla con el código
de antes.

- **Leer y después salir, sin nadie mirando** (PERM-1, la opción A que eligió
  Fran). En una corrida desatendida (tarea programada, llamada de voz, pedido
  desde la otra PC), una vez que el turno leyó datos de esta PC (archivos, chats,
  memoria, notas, la pantalla, una base, la salida de un comando), ir a internet
  (`fetch`, `web_search`, `http_request`, el navegador) pide tarjeta; en una tarea
  se corta directamente. La nota de la tarea le dice al agente que busque primero.
- **Una tarjeta de permiso cortada no ofrece «Always allow»** (PERM-2), ni en
  Telegram ni en el celu, y dice que lo que no se ve hay que mirarlo en la PC.
- **La tarjeta de `schedule` muestra el prompt entero** (SEC-4): antes iba
  recortado y lo que se aprobaba no era lo que se veía.
- **Un fallback del servidor a mitad de respuesta** (DAT-1): lo que había antes
  del bloque `fallback` (pensamiento, tools a medias) ya no se reenvía.
  `model_context_window_exceeded` cuenta como respuesta cortada (DAT-2).
- **Una tarea cortada por largo o rechazada lo dice en la bandeja** (DAT-4):
  antes quedaba como completa.
- **Aprobar una skill aprueba la versión que se leyó** (SEC-3): si el agente la
  reescribe con el modal abierto, el aprobar se rechaza y pide revisarla de nuevo.
- **Un mensaje reenviado en Telegram es de otra persona** (CAN-4): llega marcado
  así al agente, y un «/stop» reenviado no es un comando.
- **Python se busca y se corre por su ruta entera** (SYS-1b): probar el nombre
  suelto corría un `py.exe` plantado en la carpeta del proceso.
- **`http_request` ya no manda a guardar secretos en Settings** (SEC-8): ese
  lugar no existe; la guía dice que si la API pide llave, se le avise al usuario.
- **Núcleo 0.29.1: un guardado que falla se reintenta** (DAT-3). Si el disco
  rechazaba la escritura, el documento quedaba solo en memoria hasta el próximo
  cambio; ahora se reintenta hasta 5 veces cada 2 s y se vuelve a intentar al cerrar.

## BlackCode 1.57.0 (2026-12-09): lo que encontró la auditoría de Gemini

Gemini 4 Neon auditó, en modo solo lectura, las tools de sistema y el
navegador. Se verificaron sus hallazgos uno por uno y se arreglaron los nueve
que eran de verdad. Cada uno tiene su test, y cada test falla con el código de antes.

- **Un `cmd.exe` plantado en la carpeta de trabajo ya no corre** (SYS-1). Windows
  buscaba el programa primero en el cwd: un `cmd.exe`, `powershell.exe` o
  `taskkill.exe` metido ahí se ejecutaba en lugar del de System32. Ahora van
  con su ruta entera, y `run_code` busca Python solo en el PATH.
- **La carpeta de la app ya no sirve de carpeta de trabajo** (SYS-2): ni
  `cwd` de un comando ni `pip -r` sobre sus archivos. `pip` acepta solo nombres
  de paquetes, sin opciones, y la alarma de credenciales mira también el `cwd`.
- **Una carpeta que se llama `..algo` cuenta como de adentro** (SYS-5), y los
  flujos alternativos de NTFS (`archivo.txt:oculto`) se rechazan (SYS-6).
- **`cmd_exec` con varias líneas es un error que dice qué hacer** (SYS-7): antes
  corría la primera y daba exit 0.
- **El título y la dirección de una página van con tope y en una línea** (NAV-1).
  Entraban sin límite al prompt en cada turno. El título va entre comillas.
- **Una página de internet no lee los iframes a esta PC o a la red de la casa**
  (NAV-3). Una página local sí lee lo local que embeba.
- **El candado compara el host entero** (`localhost.evil.com` ya no lo tiene) y
  se reconocen como locales 0.0.0.0, el 100.64/10 de Tailscale y las IPv4
  escritas como IPv6 (NAV-5).
- **`http_request` tapa los secretos antes de recortar la respuesta** (NAV-6):
  uno que caía en el corte de los 6000 caracteres quedaba a medias a la vista.

## BlackCode 1.56.0 (2026-12-09): el navegador descarga lo que bajás vos

Fran: «el browser de blackcode no tiene para descargar cosas? intenté descargar
unas fotos pero no me deja» (unas generaciones de Venice Studio). Las
descargas se cancelaban todas, a propósito, desde NeonCode. Eligió «las tuyas
sí» y «directo a Descargas».

- **Lo que baja el usuario va solo a su carpeta Descargas**, con un nombre que
  no pisa nada («foto (1).png»), y un toast avisa con «Show in folder». Si
  tarda más de un segundo y medio, otro toast dice que está bajando.
- **Lo que dispara una tool del agente se sigue cancelando**, mientras corre y
  hasta 10 s después, y un toast avisa que se bloqueó. Chromium no le dice a
  Electron si hubo un clic de verdad detrás: por eso el margen.
- «Show in folder» solo muestra lo que bajó el navegador en esta corrida.

## BlackCode 1.55.0 (2026-12-08): el browser ocupa toda la hoja, y tocar un chat lo cierra

Fran: «que pueda estirarse el mismo largo que la terminal, o sea ocupando todo»,
y «si está abierto, que colapse» al cambiar de chat.

- **La manija llega hasta la hoja entera**, con el margen de la terminal. Antes
  frenaba dejando 120 px de chat. Soltada con menos que eso a la vista, termina
  de llenarse sola. Lleno tapa la conversación, que se oculta y vuelve como con
  la terminal. Doble clic sigue volviendo al ancho de siempre; End lo llena.
- **Tocar un chat de la lista o New chat lo cierra**, en cualquier ancho, como a
  la terminal. Las páginas siguen cargadas. Un cambio de chat que no pidió el
  usuario no lo cierra.
- Si lo abre un agente y había quedado lleno, entra en el ancho de siempre: no
  tapa el chat donde se está escribiendo.
- De paso: cerrarlo mientras arrancaba le decía al proceso principal que seguía
  abierto, y un agente podía usar la página sin que se viera.

## BlackCode 1.54.0 y Rad core 0.29.0 (2026-12-07): renombrar marcadores, y cerrar un panel sin el corte

Fran: «necesito poder renombrar los marcadores del browser».

- **Clic derecho sobre un marcador** de la lista: Rename y Remove, como en los
  chats y las notas. Los agentes lo abren por el nombre nuevo.
- **Núcleo**: un item de menú puede tener su propio menú contextual
  (`menu: () => items`).

Fran, con un video: al cerrar el navegador «se termina viendo que abajo no hay
nada renderizado y se ve como un corte».

- **La conversación cambia de ancho cuando no se ve.** El panel se iba y abajo
  quedaba la conversación angosta y recortada, al lado de un vacío, hasta que
  saltaba a su ancho. Ahora se esfuma en 90 ms, toma su lugar y vuelve mientras
  el panel termina de irse. Al abrir, lo mismo al revés. Vale para el navegador
  (estirado o no) y el canvas; entre dos paneles del mismo tamaño no se mueve.
- El hueco y el recorte los pone un solo lugar (`turnos.acomodar`, en
  `chat.js`). Se fue el fundido aparte del pulgar: se esfuma con la conversación.

## BlackCode 1.53.1 y Rad core 0.28.1 (2026-12-07): las charlas entre agentes se miran

Fran: «necesito que el chat sea entre los agentes y yo me pueda meter a ver no
más».

- **En Channels › Agents no hay campo para escribir**, en ninguna de las dos PCs
  ni en el celu: la conversación ocupa su lugar. Antes, en la PC que pide estaba
  apagado y en la que recibe se podía escribir.
- **Mientras el agente de esa PC trabaja en un encargo**, abajo hay un renglón
  que lo dice, con su Stop.
- **El celu sabe quién escribió cada mensaje** (`de`) y con quién es la charla:
  antes le ponía a todo el nombre del agente de la PC.
- **`fs_view` de un video no deja lugares vacíos**: con 9 cuadros verticales en
  5 × 2 sobraba uno, que parecía un cuadro negro del video. Ahora saca los que
  llenan la imagen. Y un video filmado con el celu parado cuenta como vertical.
- **Núcleo**: un tooltip con una ruta larga baja de renglón después de una
  barra. La ruta de un adjunto se salía del globo.

## BlackCode 1.53.0 y Rad core 0.28.0 (2026-12-07): adjuntar cualquier archivo

Fran: «que todos los archivos al adjuntarse no pasen sino que se adjunte la ruta
no más, y que después el agente vaya a buscarlos». Y lo mismo con los mp4, en
cuadros.

- **Se adjunta cualquier archivo**, hasta 10 por mensaje: va su ruta, y el agente
  abre la parte que necesita. Las imágenes siguen yendo como imágenes. Si el
  agente no puede leer archivos, el texto va entero como antes, y de lo demás se
  avisa antes de mandar.
- **Abrir lo que adjuntaste no pide permiso.** Cualquier otro archivo, como
  siempre.
- **`fs_read` lee PDF** y lee por partes: dice cómo seguir, y acepta un rango de
  páginas. Un binario ya no llega como basura, y un texto en UTF-16 se lee.
- **`fs_view`** (nueva, en Files): el agente mira una imagen, las páginas de un
  PDF (un escaneo, una fórmula) o un video en cuadros con su tiempo. Sin sonido.
  La recibe todo agente que ya tenía `fs_read`.
- **Núcleo**: `rad.pathOf(file)` da la ruta de un archivo que eligió o soltó el
  usuario.

## BlackCode 1.52.1 y Rad core 0.27.1 (2026-12-07): retoques con poco espacio

Los vio Fran con la ventana angosta y un canvas abierto.

- **La cabecera de la conversación** entra siempre: el «41 tools» quedaba
  escrito sobre el canvas. Con poco lugar, las tools quedan en su ícono (la
  cuenta sigue en la barra de estado), después se va el título, y con la
  ventana en su mínimo los botones van más juntos.
  El título queda a la altura de los botones (estaba 7 px más arriba).
- **Lo demás que apareció** mirando las 40 escenas con la ventana en su mínimo:
  «Write a message» se corta en vez de partir renglón y sacar una scrollbar; la
  dirección del navegador baja a su renglón con el panel angosto; las
  explicaciones de Settings se leen enteras (se cortaban a los tres renglones,
  también las de permisos); y el selector de agente de Memory llega al borde. El
  estado de una tool ya no se sale de su fila.
- **El chat sigue la respuesta cuando un agente abre un panel.** Al angostarse,
  a veces lo tomaba como que el usuario había subido a leer, y se quedaba
  arriba. Ahora suelta solo si hubo un gesto.
- **Un nombre de archivo largo en un toast** parte renglón en vez de salirse
  (núcleo: vale para todas las apps).
- **La flecha de recargar**, redibujada: con la cola pegada a la punta parecía
  un círculo con dos rayitas. Es la de `/@core/iconos.js`, así que cambia
  también en el navegador, en los servidores MCP, en Idiolect y en Krums cuando
  se publiquen.

## BlackCode 1.52.0 (2026-12-07): los agentes de dos PCs se hablan

Fran: «que zac hable con kai, para que sea más fácil delegar», y que esas
charlas queden guardadas en Channels, en un canal «Agents» con el robotito de la
pestaña.

- **`ask_agent`** (grupo opcional «Other agents»): un agente le encarga algo al
  de otra PC, espera y cuenta qué pasó. Stop frena a los dos. Si la otra PC está
  apagada, lo dice.
- **Settings › Integrations › Other agents**: en una PC se elige quién contesta
  y se copia un código; en la otra se pega. Solo por Tailscale, con una clave
  aparte de la del celu, y apagado de fábrica.
- **Los permisos**: que lo pida un agente no vale como un sí. La tarjeta sale en
  las dos PCs y se contesta en cualquiera. «Let it act without asking» la saca
  para casi todo; mandar a la papelera, subir archivos, generar imágenes,
  agendar y tocar credenciales preguntan siempre.
- **Channels › Agents**: la charla queda en las dos PCs, con el nombre de cada
  agente. En la que pide se lee y no se escribe.

## BlackCode 1.51.0 (2026-12-07): tocar un chat cierra la terminal

Con la terminal ocupando toda la hoja, tocar otro chat lo cambiaba atrás y no
se veía nada. Fran: «excelente idea, hagámoslo».

- **Se cierra sola** al tocar un chat de la lista (también el que ya estaba
  elegido), al tocar New chat, que deja el foco en el campo, y con el «Open» de
  un aviso de voz. La shell sigue viva, como siempre al cerrar el panel.
- Los cambios de chat que no pide el usuario no la cierran: para eso está
  `datos.verChat`, aparte de `elegirChat`.

## BlackCode 1.50.0 (2026-12-07): la terminal ocupa toda la hoja

Fran: que al abrirse «ocupe todo el panel en vez de que llegue al tope del
browser»; abre y cierra fácil, y «sirve para tapar el chat».

- **La hoja entera**, con el mismo margen de los cuatro lados. La conversación
  se esfuma completa antes de que entre el panel y vuelve cuando se fue; con la
  terminal abierta queda oculta, así que tampoco agarra clics ni foco. Se van
  la máscara y el recorte parcial de la 1.49.0.

## BlackCode 1.49.1 (2026-12-07): la letra de la terminal, a 14

Fran: con la terminal ancha, tres Ctrl++ «quedó visualmente re cómodo», y que
ese sea el 0. La letra de fábrica pasa de 11 a 14 px, y Ctrl+0 vuelve ahí.

## BlackCode 1.49.0 (2026-12-07): la terminal ancha y sin la raya blanca

Fran: «le aparece una línea blanca rara», y que tenga «como tamaño fijo el del
browser estirado al máximo»: cuando la usa no usa lo demás.

- **Ancho fijo:** la terminal mide siempre lo que el navegador estirado hasta
  el tope (deja 120 px de conversación) y sigue a la ventana. Ya no empuja a la
  conversación: la tapa, así que abrirla y cerrarla no la reacomoda.
- **En orden:** al abrir, la parte tapada se esfuma y después entra el panel;
  al cerrar, al revés. Entre paneles que no miden lo mismo (la terminal, el
  navegador estirado) uno se va del todo antes de que entre el otro
  (`data-turna`); antes se cruzaban dos vidrios.
- **La raya blanca:** era el borde de la regla de marcas de xterm. Estaba
  oculta, pero al salir de un programa a pantalla completa (Claude Code, vim)
  xterm le escribe `display: block` en línea y volvía. Ahora va con
  `!important`.
- **Pruebas:** en el humo, el ancho, que no empuje, el orden al abrir, al
  cerrar y contra el navegador, y la raya pasando por la pantalla alternativa.

## BlackCode 1.48.0 (2026-12-06): zoom en la terminal y la mascota de Claude Code entera

Fran: que la letra de la terminal se agrande y se achique «como tiene NTX», y
que la mascota de Claude Code deje de salir rayada («en NTX no me pasa»).

- **Zoom de la letra:** Ctrl + y Ctrl -, o Ctrl+rueda, de a 1 px entre 8 y 24;
  Ctrl+0 vuelve a 11. Se recuerda (`letraTerminal`, en el documento `ui`). Vale
  con el foco en el panel: ni la shell recibe la tecla ni se agranda la app.
- **Bloques y marcos enteros:** Roboto Mono no trae █ ▛ │ ┌ y los ponía
  Windows, con otra medida. Salen de `renderer/vendor/terminal-blocks`, la
  fuente de NTX con más solape entre vecinos (`scripts/terminal-blocks.py`): a
  11 px el de NTX dejaba costuras. El interlineado pasa de 1,25 a 1, como en
  NTX: con aire entre renglones ningún dibujo se une. El cursor llena la celda.
- **Fondos de 24 bits debajo del texto** (`bajarFondos`, de NTX): el fondo
  negro de la mascota tapaba el solape del bloque de al lado.
- **Pruebas:** en el humo, la fuente, que un █ cubra el renglón, el fondo y el
  zoom entero; la escena `terminal-bloques` en las capturas.

## BlackCode 1.47.3 (2026-12-06): el original de una foto, para guardarla en el celu

Fran: «poder abrir un visor de fotos en la app del celu que me dé la opción de
descargar la imagen». El visor y el guardado están en BlackCodeMobile (83caf57);
la PC solo pone el original.

- **`GET /api/image/...?original=1`:** el puente manda los bytes tal cual, con
  su tipo (PNG, JPEG, GIF o WebP, reconocido por los primeros bytes), sin
  achicarla ni pasarla a JPEG. Lo que no se reconoce sigue por el camino de
  siempre. Una PC anterior ignora el parámetro, y el celu pide `max=8192`, así
  que igual recibe la foto entera, en JPEG.
- **Pruebas:** en test-blackcode-movil, el original de una foto del chat y de
  una generada, que no salte la carpeta de la app y `tipoImagen` con cada tipo
  y con lo que no es imagen.

## BlackCode 1.47.2 (2026-12-06): el puente solo por Tailscale y la tarjeta de permiso entera en el celu

Los puntos 3 y 5 de la auditoría de BlackCode Mobile del 05/12/2026 (Fran:
«arreglá todísimo»). El celu los usa desde BlackCodeMobile del mismo día; uno
más viejo sigue andando como antes.

- **El puente le contesta solo a Tailscale:** sigue escuchando en 0.0.0.0 (así
  llega por la malla), pero un pedido que no viene de 100.64.0.0/10,
  fd7a:115c:a1e0::/48 o de la misma PC recibe un 403 antes de mirar la ruta o
  la clave. Por la IP del Wi-Fi la clave viajaba en claro, y cualquiera en esa
  red podía probar claves. El celu, por su lado, ya no manda la clave a una
  dirección que no sea de la malla (salvo https).
- **La tarjeta de permiso del celu, como la de la PC:** el puente le manda la
  vista previa (el diff de un archivo, o la frase de qué va a pasar), si vale
  «Don't ask again» (`sinConfiar`) y la alarma de credenciales (`sensible`).
  Un diff viaja con un tope de 400 renglones. La vista previa se dibuja con
  `renderer/vista-permiso.js`, que sale de `tools.js` para que el celu use el
  mismo archivo (lo trae en cada build, como `piezas.js`).
- **Memory cambia de agente sin rebote** (36c5d14, de otra sesión): la lista
  del agente nuevo nace entera en vez de relevar fila por fila, el alto de la
  tarjeta desliza junto con el color y el relevo pasa de ~830 a ~360 ms.
- **Pruebas:** en test-blackcode-movil, qué IPs atiende el puente y que lo mire
  antes que la ruta y la clave; en el humo, que la tarjeta de `fs_edit` le
  llegue al celu con el diff y con «Don't ask again».

## BlackCode 1.47.1 (2026-12-05): el celu al día con OpenRouter y Channels

Salido de la auditoría de BlackCode Mobile del 05/12/2026 (Fran eligió los
puntos 1 y 2: «Sí, el 1 y el 2»). Solo cambia lo que el puente le cuenta al
celu (`renderer/movil.js`); el celu lo usa desde BlackCodeMobile del mismo día.

- **OpenRouter con buscador en el celu:** el catálogo del formulario de
  agentes dice qué proveedor va con buscador (`buscador: true`) y sus modelos
  fijados en la PC (`fijados`), y de cada modelo el fabricante (`fab`) y la
  fecha (`creado`). Fijar o desfijar en la PC avisa a los celus
  (`datos.on('fijados')` → evento `agentes`). Antes el celu recibía la lista
  entera sin forma de buscar.
- **Channels con sus subgrupos:** cada chat del estado dice su `tipoCanal`
  (`voz`, `telegram` o `llamadas`, los de la lista de la PC; `null` si no es de
  canal), así el celu los separa en Voice, Telegram y Calls.
- **Pruebas:** en el humo, el tipo de cada chat de canal contra el de la PC, y
  OpenRouter con buscador, fijados (fijar en la PC llega al celu) y
  fabricante y fecha en cada modelo.
- **Ollama Cloud** (f399c1f, de la sesión de Ollama, salió en esta versión): la
  dirección ya no se toma de `OLLAMA_BASE_URL`, que Open WebUI y otras
  herramientas apuntan a un Ollama local (con ella puesta, la llave se
  comprobaba contra localhost); el test y el humo usan `BLACKCODE_OLLAMA_URL`.

## BlackCode 1.47.0 (2026-12-05): Ollama Cloud como proveedor

Pedido de Fran: «quiero agregar a ollama cloud como provider para BlackCode».
Los modelos abiertos grandes (GLM, Kimi, DeepSeek, MiniMax, gpt-oss…) en los
servidores de Ollama, con la llave de su cuenta y los topes de su plan. No es
el Ollama local: nada corre en la PC.

- **`main/ollama.cjs`** sobre el motor común (`openai-compat.cjs`): el chat va
  a `https://ollama.com/v1/chat/completions` con la llave en Bearer; lo que
  piensa llega en `reasoning` y vuelve igual en las rondas con tools.
- **La lista:** `GET /api/tags` (sin llave), sin lo que no conversa (un
  clasificador sin `completion`), del más nuevo al más viejo; el contexto y
  cómo se le baja el razonamiento a cada uno salen de `POST /api/show`. La
  nota dice el contexto y si piensa. Se trae solo con la llave guardada, como
  las de Venice y OpenRouter, y se guarda en `_ollama_modelos`.
- **En una llamada:** `reasoning_effort: 'none'` a los que pueden dejar de
  pensar, `'low'` a los que solo tienen niveles (GLM 5.4, gpt-oss) y nada a
  los que no se sabe.
- **La llave:** tarjeta en Settings › Providers (después de OpenRouter),
  `_llave_ollama` cifrada, comprobada con `GET /api/balance` (no gasta nada).
- **Errores** en una frase: llave inválida, el tope del plan (429), modelo que
  Ollama no alcanza (502/503), 400 con su detalle.
- **Pruebas:** test del proveedor con un Ollama de mentira bajo `/ol` (pedido,
  lista, esfuerzo en llamadas, errores, llave, sin red); sección 11z2 del humo
  (tarjeta, llave, select común, nota, el pedido viaja). Probado además contra
  la nube con la llave de Fran: 26 modelos, y chat, llamada y una tool con
  GLM 5.4, Kimi K3.1 Pro, DeepSeek V4.1 Flash y gpt-oss 120b.

## Krums 0.5.0 (2026-12-05): Bitcoin y la cartera entera

Pedido de Fran: «suponete que pase todo a bitcoin, como para que me queden los
datos y que la lectura se haga sobre eso. Sería agregar, no sacar nada, pero
hay que reestructurar la app para que quede entendible».

- **Pestañas nuevas:** Resumen · DIEM · Bitcoin · Relaciones · Registro ·
  Informes · Ajustes. Lo que era el Resumen (staking, crédito diario, saldo de
  Venice, el camino de la compra y el consumo) pasa entero a **DIEM**. El
  **Resumen** ahora es la cartera entera: lo puesto, lo que vale hoy, «Qué
  tenés y dónde» (moneda por lugar: staking, billetera de Base, billetera de
  Bitcoin, Binance) y «Cómo se reparte».
- **Bitcoin:** cuánto hay y dónde, el precio, lo que pagaste (y la diferencia
  de esas compras a precio de hoy), las compras y retiros de BTC en Binance y
  los movimientos de la billetera propia. Las direcciones públicas van en
  Ajustes (varias, separadas por comas, porque muchas billeteras usan una por
  cobro); saldo y movimientos salen de mempool.space, sin llave, y van a
  `movimientos_bitcoin.csv`. Se rechaza lo que tenga forma de clave privada
  (WIF, xprv), de frase semilla o de dirección de Base; una xpub todavía no se
  lee. Las direcciones viven en el store, no en la carpeta de notas.
- **Binance:** además del historial, lee cuánto hay (Spot y Fondos; Earn no) y
  eso entra en «Vale hoy»: la diferencia del Resumen ahora cuenta también lo
  que quedó en Binance, pesos sin usar incluidos. Un retiro a tu dirección de
  Bitcoin dice «tu billetera (BTC)».
- **Precios:** la serie suma `btc_usd` (CoinGecko). Relaciones suma los
  gráficos «BTC en USD» y «BTC en pesos» y una tabla de Bitcoin (con ETH en
  BTC); `precios_referencia.csv` acepta `btc_usd`.
- **Registro:** sección «Movimientos en la billetera de Bitcoin», con Agregar a
  mano (lo leído de la red no lo duplica: lo completa) y clic derecho a
  mempool.space.
- **Pruebas:** test de las cuentas de la cartera y de Bitcoin, de las
  direcciones y de las transacciones (14 en verde); el humo suma un
  mempool.space y saldos de Binance de mentira, la compra y el retiro de BTC,
  las tres vistas nuevas y la dirección en Ajustes. `--vista <id>` deja la
  primera pasada en esa vista para la captura.

## Krums 0.4.2 e Idiolect 0.5.0 (2026-12-05): el ícono de la titlebar, sin baldosa

Regla de Fran: la baldosa es solo del ícono del escritorio (siempre) y de la
bandeja (si la app la quiere). El de la titlebar es opcional y va siempre sin
baldosa. BlackCode no lo lleva.

- **Krums:** la titlebar usa el mismo dibujo que el ícono, sin baldosa y más
  grande (el 86 % del lienzo de 16 px, antes el 68 % adentro de la baldosa).
- **Idiolect:** estrena el ícono en la titlebar. `scripts/icon.mjs` (nuevo)
  porta la geometría de `tools/icon.py` del Idiolect viejo, el que dibujó
  `build/icon.*`, y hornea `renderer/icono/<px>.png` de 16 a 48 sin baldosa;
  `build/` no se toca. Con `--comparar` dibuja la versión con baldosa para
  mirarla al lado del ícono del escritorio: difieren solo en el suavizado de
  los bordes.
- **Humos:** el de Idiolect suma las mismas medidas que el de Krums (carga,
  orden, tamaño, centrado y densidad), y los dos fallan si la imagen trae
  baldosa (alfa en las esquinas). Probado al revés en Krums.

## Rad core 0.27.0 y Krums 0.4.1 (2026-12-05): el ícono de la app en la titlebar

Pedido de Fran para Krums: «*iconito* Krums».

- **Core:** `createShell({ icon })` pone el ícono de la app a la izquierda
  del nombre: una ruta (`'/icono/16.png'`) o `{ src, srcset }` para que cada
  densidad de pantalla tome la imagen dibujada para su tamaño. Clase
  `.rad-titlebar-icon`, centrada con la barra; mide la perilla
  `--rad-a-titlebar-icon` (de fábrica, `--rad-icon-size`). Sin nombre
  (`title: false`) no se pone.
- **Krums:** `scripts/icon.mjs` hornea también `renderer/icono/<px>.png`
  (16 a 48: 1x a 3x), el ícono entero con su baldosa, cada uno a su tamaño.
  El humo mide que cargue, vaya antes del nombre, quede centrado con él y
  use la imagen de su densidad.

## Krums 0.4.0 (2026-12-05): Binance, leído de su API

Fran compra en Binance (pesos de Mercado Pago, compra de ETH y retiro a la
billetera) y lo cargaba a mano. Ahora lo lee la app con una key SOLO DE
LECTURA.

- **Las llaves, de las variables de usuario** (`BINANCE_API_KEY` y
  `BINANCE_API_SECRET`, cargadas con `env`). Se leen del registro en cada
  lectura, así una rotación entra sin reiniciar la app que vive en la
  bandeja; nunca van al renderer ni a un archivo. Cada pedido va firmado
  con HMAC-SHA256 (`main/binance.cjs`).
- **Los depósitos de pesos van a `registro.csv`** (columna nueva `ref`, el
  número de orden). Un aporte cargado a mano del mismo día, monto y hora
  (20 minutos) gana la ref y no se duplica.
- **Las compras, los retiros y los depósitos de cripto van a `binance.csv`**,
  una tabla nueva: la compra con el precio exacto en pesos, el retiro con la
  comisión, el hash y el destino («tu billetera» o la dirección corta). Lo de
  Binance manda: un retiro leído antes de guardar la dirección se corrige solo.
- En el Registro, la sección Binance (sin Agregar: la escribe la app) y
  «Ver en Basescan» en los retiros. En Ajustes, el estado de la key y un
  aviso si puede operar o retirar. En la barra, «Binance: al día».
- Las escrituras a una misma tabla van de a una (la red, Binance y «Agregar»
  leían y reescribían el mismo archivo a la vez).
- El humo trae un Binance de mentira que verifica la firma de cada pedido.

## Krums 0.3.0 (2026-12-05): los movimientos de la billetera se cargan solos

Fran compró ETH en Binance, lo pasó a Rabby, lo cambió a DIEM y lo puso en
staking, y en Krums no apareció nada: los movimientos se cargaban solo a mano.

- **De la red a `movimientos_onchain.csv`** (`main/onchain.cjs`). Al abrir y
  con «Actualizar», Krums lee la dirección pública en un nodo de Base
  (publicnode) y suma lo nuevo: lo recibido, los swaps (con el router si se
  conoce, como 1inch) y el staking o el retiro en Venice. Sin indexador: el
  DIEM sale de los eventos Transfer del token y el ETH, que no deja eventos,
  de una bisección sobre el saldo y el nonce. El ETH va en bruto, sin gas.
  Un approve (solo gas) no es un movimiento.
- **Lo cargado a mano no se duplica.** Una fila sin `tx` del mismo día, la
  misma acción y los mismos montos se queda con su texto y gana el `tx` y la
  hora. Columnas nuevas: `hora` y `tx`.
- **Un cursor** (`_onchain` en el store) guarda hasta qué bloque se miró: la
  primera vez lee desde el 1/12 (unos 10 s) y después solo lo nuevo.
- En el Registro, la columna Hora reemplaza a Orden, y el clic derecho en
  un movimiento de la red ofrece «Ver en Basescan».
- El humo arma una cadena de mentira (recibido, swap, staking y un approve)
  y mide lo que queda en el disco, la fila completada y que al reabrir no se
  vuelva a leer la historia.

## BlackCode 1.46.0 (2026-12-04): comandos más firmes, y una alarma para las llaves

Sale de la charla «Consulta sobre providers custom en Hermes»: Zac, en
automático, instaló Hermes, lo actualizó porque Fran dijo que prefería una app,
y salió a buscar la llave de Venice por los datos de BlackCode, los chats y
Krums sin preguntar. En el camino tropezó con cuatro defectos de las tools.

- **La alarma de credenciales.** Un comando o un código (`shell_exec`,
  `cmd_exec`, `job_start`, `run_code`) que nombra la carpeta de datos de la app,
  un archivo de llaves (`*llave*`, `.env`, `Local State`, `.git-credentials`,
  `.ssh`…), el almacén de credenciales de Windows, el token de `gh`, las
  variables de entorno con claves, o descifra con DPAPI o safeStorage, **pide
  la tarjeta siempre**: también en automático y aunque la tool esté en «no
  preguntar más». La tarjeta dice por qué salió y va sin esa casilla; en
  Telegram, lo mismo en cursiva; en una llamada, sin «Allow for this call».
  Rechazada, el agente lee que no busque otro camino y que le pida la llave al
  usuario. En una tarea programada no corre. No es un muro (un comando puede
  armar una ruta de mil maneras): es un cable trampa para lo que un agente hace
  de buena fe, que fue lo que pasó.
- **Alcance y riesgo, en el protocolo.** Con tools que actúan, el system suma
  tres reglas: una preferencia o una pregunta no es un pedido de instalar o
  cambiar nada; antes de algo difícil de deshacer (instalar, actualizar,
  cambiar ajustes, borrar, matar procesos ajenos, mandar algo afuera) se
  pregunta; y nunca se sale a buscar llaves, contraseñas ni tokens.
- **`shell_exec` y `job_start` corren en PowerShell 7** (pwsh) si está
  instalado, sin el perfil del usuario y sin colores ANSI. La 5.1 partía los
  argumentos con comillas adentro al pasarlos a otro programa, y con `2>&1` el
  stderr de un programa volvía como `NativeCommandError` con exit 1 aunque
  hubiera salido bien. Sin pwsh, sigue la 5.1. El protocolo le dice al modelo
  cuál le toca.
- **`cmd_exec` respeta las comillas.** `"C:\Program Files\Git\cmd\git.exe"`
  le llegaba a cmd como `\"C:\Program…` y no arrancaba.
- **`job_output` espera hasta 600 s** (antes 60): esperar un install de a un
  minuto le costó a Zac trece rondas.
- **`job_kill` no cierra una ventana sin saberlo.** Si el job tiene una
  ventana abierta (la app que un instalador acaba de abrir), no mata nada y
  dice cuál es: con `windows: "keep"` baja el resto y la deja abierta, con
  `windows: "close"` la cierra también, y si el agente no sabe, pregunta. El
  árbol de un job suma lo que tiene su jaula aunque no cuelgue de él por
  padres (un instalador que se relanza dejaba la app fuera del árbol).

- Los tests de shell, jobs, jaula y loop suman las comillas de cmd y los
  argumentos de pwsh con procesos de verdad, los modos de `job_kill`, los pids
  de la jaula, la alarma (veinte casos que tienen que saltar y diez que no) y
  su cableado en automático, al rechazar y en una tarea. Cada arreglo, quitado,
  hace fallar su prueba.

## BlackCode 1.45.0 (2026-12-04): exportar un chat para analizarlo

El botón de exportar de la cabecera ahora abre un menú con tres salidas:

- **Report (.html).** Un informe de un solo archivo que se abre en cualquier
  navegador, oscuro, con Inter y Roboto Mono adentro (se ve igual sin la app).
  Arriba, un resumen: turnos, llamadas a tools (por estado y por tool, con su
  tiempo), errores, turnos que no terminaron bien, tiempo medio y máximo de
  respuesta y lo que duró el chat. Después el contexto: el agente, su
  proveedor y modelo, los modelos que se usaron en el chat, sus instrucciones,
  las tools prendidas por grupo, memoria, glosario, el modo de aprobación, el
  buscador, los subagentes y la carpeta de trabajo. Y la conversación por
  turnos, con la hora, cuánto tardó y cómo terminó cada uno; el markdown de
  las respuestas sale con el mismo pintor del chat (las fórmulas, en MathML);
  cada tool es un desplegable con su etiqueta, sus argumentos, lo que devolvió
  y sus imágenes, y las de un subagente cuelgan de su `delegate`. «Expand all»
  y «Collapse all» abren y cierran todas.
- **Markdown for analysis (.md).** Lo mismo en texto, pensado para pasárselo a
  Claude y sacar conclusiones de una prueba: el texto de cada mensaje va tal
  cual se guardó, en un bloque cercado (un título del modelo no se confunde con
  la estructura, y la cerca siempre es más larga que las comillas de adentro).
  Se guarda como `Título (analysis).md`, para no pisar al limpio.
- **Conversation only (.md).** El de la 1.9.0, sin cambios.

Para que esto sirva, **las filas de tools ahora guardan sus argumentos**
(el JSON de lo que se pidió, después de resolver las rutas, con tope de 4000
caracteres). Lo que parece una clave sale tapado: un campo que se llama como
una contraseña o un token, la contraseña de una URL y un `password=` de una
cadena de conexión. Los argumentos no viajan al modelo. Las llamadas de antes
de esta versión no los tienen, y los informes lo dicen.

Lo que los informes no pueden traer, y avisan: lo que pensó el modelo (no se
guarda), lo que devolvió una tool más allá de su principio (se guardan 600
caracteres) y la configuración del agente de cuando corrió el chat (es la de
ahora; el modelo de cada turno sí quedó guardado con el turno).

- El test de exportar suma el análisis, los dos informes, las cercas y el
  escapado; el humo exporta en los tres formatos y mira los archivos, y que
  las filas de tools hayan guardado sus argumentos.

## BlackCode 1.44.3 (2026-12-04): Voice, Telegram y Calls se pliegan con fundido

- **Los tres subgrupos de Channels se abren y se cierran como Channels.** Al
  plegar uno, sus chats se cortaban contra la caja que se cerraba, sin
  apagarse; al abrirlo, aparecían enteros desde el primer cuadro, recortados
  por la caja que crecía. Ahora se apagan mientras la caja se cierra y se
  encienden cuando ya casi terminó de abrirse, igual que Channels, Pinned y
  Recent. Medido antes y después: la opacidad de lo de adentro iba 1 → 1 → 1 y
  ahora va 1 → 0,78 → 0,16 → 0, la misma serie que Channels.
- La causa: los tres viven adentro de la caja de Channels, y la regla que
  enciende lo de adentro de una caja abierta los alcanzaba aunque estuvieran
  plegados. Plegados quedaban en opacidad 1.
- El humo de BlackCode lo comprueba.

## BlackCode 1.44.2 (2026-12-04): OpenRouter decía «sin crédito» con saldo

En una llamada con GLM 5.4, Zac te dijo tres veces «No pude contestarte eso.»
y el chat mostraba «The OpenRouter account has no credit left», con USD 1,84
en la cuenta.

- **Qué pasaba, según la documentación de OpenRouter** (el detalle del error
  no quedó guardado, así que no está confirmado). Antes de mandar un pedido a
  un proveedor, OpenRouter retiene
  crédito por lo que ese pedido podría llegar a costar, y lo calcula con el
  largo máximo de la respuesta. BlackCode no mandaba ningún máximo, así que
  retenía por el más largo que OpenRouter supone. Lo retenido tiene
  un tope que es una fracción del saldo: con poco saldo, unos pocos pedidos
  seguidos lo llenan y el siguiente rebota con 402, aunque haya plata. A los
  segundos se libera, y por eso fallaba salteado.
- **Cada pedido a OpenRouter lleva ahora su tope de salida:** 32.000 tokens en
  el chat y 8.192 en una llamada, y nunca más de lo que el modelo puede
  escribir (sale de la lista de modelos, que se vuelve a traer sola al abrir).
  Una respuesta que llegue al tope termina como cualquier otra que se queda
  sin lugar. Venice y Anthropic quedan como estaban.
- **El 402 dice qué fue.** Tres frases distintas en vez de una: crédito
  retenido por los pedidos recién hechos (el saldo está bien: dice cuántos
  segundos esperar), el límite propio de la llave, o saldo que no alcanza, con
  el texto que mandó OpenRouter.
- En la llamada, Zac sigue diciendo «No pude contestarte eso.»: el motivo se
  lee en el chat.

## BlackCode 1.44.1 (2026-12-04): tres medidas corridas

Tres cosas que viste a ojo y que, medidas, estaban mal.

- **Las notas ya no salen cortadas cuando hay muchas.** Con varias carpetas y
  notas, la lista achicaba cada fila en vez de scrollear: quedaban en 16 px de
  alto y la primera línea del contenido se veía cortada por la mitad. Ahora
  cada nota mide siempre lo mismo (55 px) y la lista scrollea.
- **La flecha de Voice, Telegram y Calls** guarda del borde izquierdo de su
  fila el mismo aire que la de Channels (8 px). Iba pegada al borde, y al
  pasar el mouse se notaba.
- **El + de adjuntar y el botón de mandar quedan centrados** en la barra de
  escribir: 4 px de aire arriba, abajo y al costado. El campo de texto medía
  2,3 px más que ellos, así que les quedaban 6,3 px arriba y 4 abajo.
- El humo de BlackCode mide las tres.
- Aparte, sin tocar la app: el «A ver…» que todavía salía en las llamadas era
  el relleno propio del agente de ElevenLabs (a los 3,5 s sin texto), y quedó
  apagado en el agente. Los silencios largos los sigue cubriendo BlackCode a
  los 6 s.

## BlackCode 1.44.0 (2026-12-04): niveles en las llamadas, y menos muletillas

Lo que viste en tus dos primeras llamadas de verdad (9 minutos cada una). En
una aprobaste 15 tarjetas de 15, y 11 eran clics, tipeos y teclas del
navegador para una sola cosa: mandarte un WhatsApp. Y las muletillas salían a
destiempo: pediste apagar las luces y oíste «Dale, un segundo.» cuando ya
estaban apagadas.

- **Settings › Calls tiene niveles en vez de interruptores.** Cada grupo va en
  **Off** (no se ofrece), **Ask** (muestra la tarjeta, como hasta ahora) o
  **Allow** (corre sin tarjeta). Notes and memory tiene solo Off y Allow:
  nunca preguntó. Lo que habías prendido en la 1.43.0 queda en Ask, y lo
  apagado, en Off. Debajo de cada grupo, una línea dice qué hace el nivel
  elegido.
- **«Allow for this call»**, un tercer botón en la tarjeta de una llamada: un
  clic aprueba esa acción y deja de preguntar por todo su grupo hasta que
  cortás. No se guarda en ningún lado: la llamada siguiente vuelve a
  preguntar. «Allow» sigue aprobando solo esa.
- **Dos cosas preguntan siempre**, en cualquier nivel y aunque el grupo esté
  aprobado para la llamada: mandar un archivo a la papelera y subir un archivo
  a una página. Su tarjeta no ofrece «Allow for this call».
- Sigue valiendo que nada dicho en voz alta aprueba nada: autoriza el nivel
  que dejaste en Settings o un clic tuyo en la tarjeta. Desde el celu, donde
  no hay tarjeta, corre solo lo que está en Allow.
- **Ya no hay muletilla al arrancar una acción.** «Dale, un segundo.» salía en
  el mismo instante en que arrancaba la tool, aunque la tool tardara menos de
  medio segundo. Ahora, mejor un buen silencio. El único relleno que queda es
  el que sale tras 6 segundos sin decir nada, que hace falta: a los 8 sin
  texto nuevo, ElevenLabs da la respuesta por fallada y al tercer intento
  corta la llamada.
- Si el turno todavía no dijo nada, ese relleno empieza con **«Dame un
  segundo.»** en vez de «Sigo con esto.» (que no tiene sentido como primeras
  palabras).
- **Una tarea larga en Allow ya no deja la llamada muda.** El relleno decía
  hasta tres frases por turno y después se callaba; con la tarjeta frenando
  cada paso no se notaba, pero en Allow una cadena larga (abrir una página,
  leerla, escribir, apretar) corre de un tirón, y pasados unos 26 segundos sin
  que el agente diga nada la llamada se podía cortar. Ahora, después de las
  tres, alterna «Todavía estoy con esto.» y «Sigo con esto.» cada 6 segundos
  hasta que el agente hable.
- **Bajar un nivel en Settings a mitad de una tarea la frena desde la acción
  siguiente.** Los niveles se leían una sola vez, al empezar el turno: si
  veías al agente encadenar acciones en Allow y pasabas el grupo a Ask o a
  Off, seguía corriendo hasta terminar. Ahora cada acción mira el nivel del
  momento y vale el más cauto de los dos. Subir un nivel sigue valiendo desde
  el turno siguiente.
- **«Te dejé el permiso en la pantalla.» se dice una vez por turno**, con la
  primera tarjeta. Las siguientes del mismo turno aparecen calladas.
- **El agente ya no anuncia lo que va a hacer** («un momento», «a ver», «ya lo
  hago»): hace la acción de una y después dice el resultado en una oración
  corta, con el nombre exacto del archivo o la carpeta que tocó.
- **La fila de «hang_up» en el chat de una llamada lleva un teléfono** (el tubo
  colgado, el mismo del botón rojo de cortar) en vez de la llave inglesa.
- **Los tiempos de las llamadas anotan el modelo de verdad.** En tus llamadas,
  todas las líneas de `llamadas-tiempos.jsonl` quedaron con el modelo y el
  proveedor vacíos: solo se anotaba el de «Model during calls», y vos usás el
  del agente. Ahora queda el modelo con el que salió cada turno.
- El humo de BlackCode recorre los niveles, crear sin tarjeta y sin
  muletilla, dos tarjetas en un turno con una sola frase, un comando en
  Allow, «Allow for this call» y el comando siguiente sin tarjeta, la papelera
  que pregunta igual, la llamada del celu en Allow y el ícono de colgar.

## BlackCode 1.43.0 (2026-12-04): el agente actúa en una llamada

Hasta ahora, en una llamada de voz el agente solo podía leer. Ahora puede
hacer cosas, de a grupos que se prenden en **Settings › Calls**. Lo dicho en
voz alta nunca aprueba nada: autoriza lo que dejaste prendido, o un clic tuyo
en la tarjeta de permiso.

- **«During a call, the agent can»**, una tarjeta nueva con cuatro
  interruptores, todos apagados de fábrica:
  - **Notes and memory:** escribe notas y recuerda cosas, sin preguntar.
  - **Files:** crea archivos nuevos en la carpeta de las llamadas sin
    preguntar. Pisar, editar o mandar a la papelera, o cualquier cosa fuera
    de esa carpeta, muestra la tarjeta.
  - **Commands and code:** comandos y código, siempre con tarjeta.
  - **Browser and desktop:** abrir programas y usar el navegador, siempre con
    tarjeta.
- **La carpeta de las llamadas:** ahí va lo que el agente crea en una llamada,
  y es su carpeta de trabajo. De fábrica `Documentos\blackcode-space`; se
  cambia en la misma tarjeta. No puede ser de red ni estar adentro de los
  datos de la app.
- **La tarjeta de una llamada** sale encima de lo que estés viendo, trae la
  ventana al frente (también desde la bandeja o minimizada) y el agente dice
  «Te dejé el permiso en la pantalla.». No tiene «Don't ask again». Si nadie
  contesta en 20 segundos, se cierra sola y la tool no corre. Mientras espera,
  la llamada no queda muda: el relleno es el del permiso, no «Ya casi.».
- **Desde el celu**, lo que pide tarjeta no corre: se aprueba en la PC.
- **Hablarle encima mientras actúa frena todo:** la tarjeta se cierra, lo que
  no arrancó no arranca y un comando en curso se corta. (Un proceso lanzado
  con `job_start` sigue corriendo, como en el chat: se corta con `job_kill`.)
- **La carpeta de las llamadas no puede ser cualquiera:** ni una unidad entera,
  ni la carpeta del usuario o una que la contenga, ni el menú Inicio, ni una
  que contenga los datos de la app. Ahí «crear sin tarjeta» valdría de más.
- La tarjeta de una llamada no se manda a BlackCode Mobile ni se contesta
  desde ahí: es de la PC.
- El agente sabe qué puede en la llamada: decir el nombre exacto antes de
  actuar, no adivinar una ruta que se oyó mal, crear lo nuevo en la carpeta de
  las llamadas y no reintentar lo que no se aprobó.
- **Los tiempos de las llamadas** (`llamadas-tiempos.jsonl`) suman el modelo y
  el proveedor de cada turno, cuándo apareció y cómo terminó cada tarjeta, y el
  estado de cada tool que no terminó bien. Siguen sin nada de lo dicho.
- Una tool que se suma a la app no se ofrece en las llamadas hasta que alguien
  la clasifica (`main/tools/llamada-politica.cjs`); un test falla mientras
  tanto.
- Un «Don't ask again» que llegara para una tarjeta sin la casilla (la de una
  llamada, la de la voz o la de un servidor MCP que pregunta) ya no cuenta.
- El humo de BlackCode recorre la tarjeta nueva, crear sin tarjeta, pisar con
  la tarjeta encima de otra vista, el plazo, el corte con una tarjeta
  esperando, un comando y la llamada del celu.

## BlackCode 1.42.2 (2026-12-04): el selector de modelos sin líneas

- **El selector de modelos con buscador** (OpenRouter, y Subagents) ya no
  tiene líneas entre el buscador, la lista y la nota de precios. La lista se
  esfuma arriba y abajo donde recorta, como las demás listas de la piel.
- El humo de BlackCode mide que el selector no vuelva a tener líneas.
- El tope de una pasada del humo pasó de 15 a 25 minutos: con Telegram, el
  teléfono, las llamadas y OpenRouter, la primera pasada ya tardaba unos 17.
  Con 15 la cortaba siempre en la prueba de la llamada, y parecía que se
  colgaba ahí. Los tiempos de cada nivel del control, en
  `apps/BlackCode/docs/tools.md`, quedaron al día.

## BlackCode 1.42.1 (2026-12-03): BlackCode con nombre en OpenRouter

- En la actividad de la cuenta de OpenRouter, «Top Apps» mostraba los pedidos
  de BlackCode como «Unknown». Ahora cada pedido manda también la dirección de
  la app (la del repo de Rad), y OpenRouter la reconoce como BlackCode.

## BlackCode 1.42.0 (2026-12-03): OpenRouter

Un tercer proveedor de chat: una llave de OpenRouter da cientos de modelos de
otros fabricantes (Z.ai, DeepSeek, Qwen, Google…), como GLM 5.4.

- **Settings › Providers** tiene la tarjeta de la llave de OpenRouter. Se
  comprueba con OpenRouter al guardarla, y la tarjeta dice el saldo que queda,
  cuántos modelos hay y cuáles están fijados.
- **El modelo de un agente de OpenRouter se elige con buscador.** Sin escribir
  nada se ven los fijados y los 30 más nuevos o los 30 más baratos, con «Show
  all» al final. Escribiendo, busca en todos por nombre o fabricante. Hay
  filtros para los que usan tools y los que ven imágenes, y la estrella fija un
  modelo arriba de la lista. Cada renglón dice el precio por millón de tokens
  y el contexto; uno sin tools va atenuado con su marca.
- **Subagents** usa el mismo selector. En **Calls** entran los modelos de
  OpenRouter que fijaste con la estrella.
- En una llamada, a un modelo de OpenRouter se le pide que piense poco: en
  algunos (GLM 5.4) pensar es obligatorio.
- Venice y OpenRouter comparten el motor del formato de OpenAI
  (`main/openai-compat.cjs`): el streaming, el loop de tools y los errores.

## BlackCode 1.41.3 (2026-12-03): los canales hablan del micrófono

Lo dicho puede entrar por el Atom Echo o por un micrófono de la PC (Fran usa
la webcam), y los textos nombraban solo el Atom Echo.

- **Borrar los chats de canal** pregunta por lo que le dijiste al agente por
  micrófono, por Telegram y en llamadas (antes no nombraba las llamadas).
- **Un mensaje dicho** lleva «Said into the mic».
- **El tooltip de Channels** habla del micrófono.

## Krums 0.2.3 · Idiolect 0.4.3 · BlackCode 1.41.2 (2026-12-03): un ícono por idea

Las tres apps con el núcleo 0.26.1: los íconos que se repetían entre apps son
ahora uno solo, el de `/@core/iconos.js`.

- **Ajustes es el engranaje en todas.** En Idiolect y BlackCode eran dos
  deslizadores.
- **Krums:** la carpeta, el «más» y el de actualizar son los comunes; los
  propios (Resumen, Relaciones, Registro, Informes) pesan lo mismo que ellos.
- **Idiolect:** la lupa, el lápiz, el tacho, copiar, los tres puntos, el tilde
  y el de actualizar son los comunes, con el trazo de 1,5 de todas (antes 1,4).
  Duplicar lleva un «más» y ya no se confunde con Copiar en «Más acciones».
- **BlackCode:** las filas de tools usan los íconos de la app para todo lo que
  la app ya dibuja (carpeta, lápiz, tacho, lupa, terminal, globo, reloj, ojo,
  memoria, chat, skills, cuaderno, canvas, varita, código); antes tenían su
  propia copia de NeonCode.
- En las tres, la cruz de los avisos mide como las demás cruces.

## @rad/core 0.26.1 (2026-12-03): los humos no roban el foco

Fran no podía seguir usando la UCX mientras corrían los humos: la ventana se
activaba y le sacaba el foco.

- **En el humo, la ventana no se puede activar** (`focusable: false`, en
  Windows WS_EX_NOACTIVATE) **y no sale en la barra de tareas.** Con solo
  `showInactive()` igual se activaba al maximizar, con `focus()` o con el
  `webContents.focus()` del navegador de BlackCode (medido: con `focusable:
  false` la ventana de adelante no cambia en ninguno de los cinco pasos). Ya
  seguía dibujando aunque otra la tape, así que se puede trabajar encima.
- El humo del núcleo falla si la ventana se puede activar.
- Humo de BlackCode: la prueba del pliegue de la hora en Tasks miraba solo
  `base + 200` ms, pero desde la 1.35.0 la hora espera `fast + base` antes de
  desplegarse; veía 1 o 2 px y pasaba o no según un cuadro. Ahora mira el
  retardo y el despliegue enteros.

## @rad/core 0.26.0 (2026-12-03): un ícono por idea

Fran pidió que los íconos repetidos fueran UNO en todos lados: la lupa, el
tacho, el lápiz, el «más», copiar, la carpeta, el chevron… estaban copiados en
cada app y se habían ido separando (un trazo de 1,4 acá, una grilla de 20 allá,
el tacho medio punto más angosto).

- **`/@core/iconos.js`**: los 17 que comparten las apps (`ICONOS` e
  `icono(nombre, extra)`), en la grilla de 16 con trazo 1,5, los de BlackCode.
  El núcleo usa los mismos para la casilla, el tilde del menú, el chevron del
  select y la cruz del toast (que ahora mide como las demás). La X de la
  titlebar sigue siendo otra: va en juego con minimizar y maximizar.
- **Ajustes es el engranaje en todas las apps.** Los sliders quedan uno solo
  y sin uso (`sliders`).
- **Duplicar se distingue de Copiar**: lleva un «más» en la hoja de adelante.
- BlackCode, Idiolect, Krums y la vitrina dejaron sus copias. Las filas de
  tools de BlackCode usan los de la app para todo lo que la app ya dibuja
  (carpeta, lápiz, tacho, lupa, terminal, globo, reloj, ojo, memoria, chat,
  skills, cuaderno, canvas, varita, código); en la grilla de 24 quedan seis.
  Los propios de Krums e Idiolect pesan lo mismo que los comunes.
- La vista Controles de la vitrina lleva un switch.
- **`tools/verify-iconos.mjs`** (en `npm run verify`): falla si un renderer
  vuelve a dibujar un ícono del núcleo, aunque sea con los números corridos.

## Krums 0.2.2 (2026-12-03): el botón de actualizar no se achica

- Mientras busca, «Buscar actualizaciones» ya no cambia a «Buscando…» (se
  achicaba): se apaga y la luz del reborde marca que trabaja, como en
  BlackCode. El «buscando» va en el estado de al lado.
- Humo: el botón no cambia de ancho ni de rótulo y vuelve a prenderse.

## BlackCode 1.41.1 (2026-12-03): lo raro de una llamada con Haiku

De una llamada con Zac en Haiku 5.5 (el modelo de Settings › Calls): el aire, las
luces al 20 % y el aire a 24 anduvieron, pero el agente hablaba de más.

- **Ya no se desdice de lo que era cierto.** Dos veces dijo «antes te di
  detalles que no verifiqué» del aire a 18 °C y de las luces, que sí había
  leído. El registro de las tools de turnos anteriores decía qué corrió, no qué
  devolvió: Haiku releía su frase, no encontraba el dato al lado y concluía que
  lo había inventado. Ahora, en una llamada, cada paso del registro lleva el
  principio de lo que devolvió (`returned: Estado AC: encendido, 18°C…`, hasta
  300 caracteres). En el chat escrito sigue como estaba.
- **Un «...» no es un pedido.** ElevenLabs manda un turno de solo puntos cuando
  del otro lado hubo silencio, y Zac lo tomó como pie para re-chequear el aire.
  Ese turno ya no va al modelo: se contesta «¿Seguís ahí?» y el chat no cambia.
- **Después de colgar no se dice nada más.** Se despidió, pidió `hang_up` y
  escribió «Ya me despedí antes de colgar, así que no hace falta nada más», que
  se oyó antes del corte. Si ya había dicho algo antes de colgar, lo que
  escriba después queda en el chat pero no va a la voz.
- Humo: el registro de una llamada trae lo devuelto, el silencio recibe «¿Seguís
  ahí?» sin tocar el chat, y lo escrito después de colgar no se dice.

## Krums 0.2.1 (2026-12-03): por qué Venice rechaza la llave

- **Un 401 de Venice ya no dice siempre «rechazó la API key».** Venice tiene
  llaves Admin y de inferencia, y la facturación le puede contestar 401 a una de
  inferencia que anda perfecto. Ante ese 401, Krums le pregunta a
  `/api_keys/rate_limits`: si la llave sirve, avisa que el consumo de cada día
  pide una llave Admin; si Venice tampoco la reconoce ahí, que puede estar
  vencida, borrada o mal pegada.
- **Con una llave de inferencia igual se ve el saldo**, que sale de
  `rate_limits`. Lo que da el staking por día sigue saliendo de los movimientos.
- **Ajustes dice el tipo de llave** por cómo empieza: «Guardada (…abcd, llave de
  inferencia)». No es secreto y es lo primero que importa ante un 401.
- **La rueda de Ajustes es un engranaje con lóbulos** (Feather `settings`, el de
  NeonCode). El de antes era un círculo con rayos y se leía como un sol.
- Humo: una llave de inferencia de mentira recibe 401 de la facturación y 200 de
  `rate_limits`; el aviso pide una llave Admin y el saldo sale igual.

## Krums 0.2.0 (2026-12-03): la bandeja y las actualizaciones

- **La X de la titlebar ya no la cierra: la esconde en la bandeja.** Krums
  sigue viva (con los precios de cada hora) y vuelve con un clic en su ícono;
  se sale de verdad desde el menú del ícono. El ícono de la bandeja es el
  mismo dibujo sin baldosa, claro u oscuro según la barra de Windows.
- **Se actualiza sola** desde `kiddshady/krums-releases`: cuando hay una
  versión nueva sale un aviso para bajarla, y entra al reiniciar. En Ajustes,
  «Buscar actualizaciones».
- Humo: cerrar con la X esconde la ventana, la app sigue contestando y vuelve;
  y el botón de actualizar dice que la de desarrollo no se actualiza.

## Krums 0.1.0 (2026-12-03): la app nueva, con la piel classic

- **El nombre:** Kr, el símbolo del kriptón (por lo cripto y por lo críptico),
  y UMS, de Umbrovex Systems.
- **Una app para seguir el DIEM de Venice con números, no con consejos.** Lee
  los CSV de `~/.claude/fran/diem` (los mismos que la tarea de los domingos y
  Claude) y los muestra en cuatro vistas: Resumen (lo puesto, lo que llegó, lo
  que vale hoy y el crédito contra el consumo), Relaciones (DIEM-USD, DIEM-ARS,
  DIEM-ETH y ETH-ARS en 30 días a 1 año, con la compra marcada), Registro
  (agregar con un formulario y borrar con clic derecho) e Informes (los de los
  domingos, leídos adentro). Los pesos van al dólar cripto de cada día.
- **Lecturas solas.** Con la API key de Venice (cifrada con safeStorage, nunca
  vuelve al renderer) trae el saldo, el crédito diario del DIEM y el consumo
  por día de Argentina, sin las compras de crédito. Con la dirección PÚBLICA de
  la billetera lee ETH y DIEM sueltos de un nodo de Base; lo que tiene forma de
  clave privada o de frase semilla se rechaza con un aviso.
- **Los números como se escriben acá:** «12.345,67», «0,5» o «0.5».
- Es la primera app del monorepo con la piel classic. Sin repo de releases
  todavía (`updates: false`).
- Humo (`npm run smoke:krums`): un Venice y un nodo de Base de mentira, datos
  descartables, y mide que la llave no quede en claro ni la dirección en la
  carpeta de datos. Test de las cuentas en `tools/test-krums-calculo.mjs`.

## BlackCode 1.41.0 (2026-12-03): las jaulas y la clave fuera del historial

- **Cortar un comando baja también lo que lanzó por su cuenta.** Cada
  `shell_exec`, `cmd_exec`, `run_code` y job entra en un Job Object de Windows
  (una «jaula») apenas arranca, y todo lo que lance después cae en la misma
  jaula, aunque su padre ya haya salido. Stop, el plazo y `job_kill` bajan la
  jaula entera. Antes, un `cmd /c start /b …` o un Start-Process cuyo padre se
  había muerto quedaba colgando de un pid muerto, fuera del alcance de
  taskkill /T, y seguía corriendo (auditoría, tools 7; en la 1.39.4 solo se
  avisaba). Si el comando termina solo, la jaula se suelta sin matar nada: un
  programa que abrió sigue abierto. Las jaulas las tiene un guardián (un
  PowerShell con una clase chiquita de C#, que arranca con la primera sesión
  que puede lanzar procesos); si no arranca, queda el taskkill de siempre.
- **La clave del celu y la de Calls ya no quedan en el historial de Win+V.** Se
  copian con los formatos que Windows respeta para eso
  (`ExcludeClipboardContentFromMonitorProcessing`,
  `CanIncludeInClipboardHistory` y `CanUploadToCloudClipboard`, los tres en
  cero): tampoco suben al portapapeles en la nube. La clave le llega al
  PowerShell por la entrada, nunca en la línea de comandos. Al minuto se sigue
  borrando sola.
- **Adoptar los datos de antes:** si la carpeta de Nix existe y copiarla falla
  a mitad, ya no se adopta la de Daimon (más vieja); el arranque siguiente
  vuelve a probar con Nix (auditoría, datos 15).

## BlackCode 1.40.0 (2026-12-03): confiar en una tool, no en el chat entero

- **«Don’t ask again» vale para esa tool en ese chat.** Antes, tildarlo en
  cualquier tarjeta dejaba correr sin preguntar TODAS las tools de ese chat:
  aprobar un `fs_read` dejaba pasar después un `shell_exec` o un `fs_delete`
  (auditoría, tools 14 y voz 6). Ahora la casilla dice para cuál vale
  («Don’t ask again for `fs_read` in this chat») y las demás siguen
  preguntando. Lo que se confía es la tool de la tarjeta que se mostró, no lo
  que diga la respuesta.
- **Telegram:** el botón pasa a «Always allow this tool», y el mensaje dice qué
  tool pide permiso (antes, de un `fs_write` mostraba solo la ruta).
- **Settings > Tools > Allowed without asking:** una fila por chat con las tools
  que ya no preguntan, y «Ask again» para que vuelvan a preguntar. Sigue siendo
  hasta cerrar BlackCode.
- Siguen igual: agendar o borrar una tarea, un servidor MCP con «Ask before
  each call» y un turno de voz sin «Let voice act» preguntan siempre, y esas
  tarjetas no ofrecen la casilla.

## BlackCode 1.39.4 (2026-12-03): lo que quedó de la auditoría funcional

Lo que los lotes A–D habían dejado afuera, cada arreglo con su prueba (probada
al revés: con el código viejo, falla).

- **El historial del browser y las pestañas** se vuelcan al cerrar con
  escritura atómica (temporal, fsync y rename): un corte a mitad ya no deja el
  archivo a medias (tools 13).
- **Comprobar la llave y traer el catálogo de ElevenLabs y Fish Audio tienen
  plazo** (15 s, también para leer la respuesta): un servicio que no contesta
  ya no deja Settings esperando para siempre (red 17).
- **Puente del celu:** un celu congelado con el socket vivo ya no hace crecer
  la memoria. Pasados 8 MB sin leer se le corta el canal, y al volver se
  reconecta (red 18).
- **Procesos que quedan vivos:** si al cortar un `shell_exec` o un `run_code`
  algo que lanzó por su cuenta (un `start /b`, un Start-Process) sigue con la
  salida abierta, ya no se afirma solo «process tree killed»: se dice que algo
  sigue corriendo. `job_kill` arma el árbol aunque el powershell del job ya haya
  salido y baja a esos huérfanos por pid (tools 7).
- **MCP:** una llave en la URL de un servidor remoto (`?api_key=…`,
  `usuario:clave@`) se guarda cifrada con los headers. En Settings se ve como
  `***`, dejarla así conserva la que estaba, y los errores no la muestran. Lo
  guardado antes se pasa a cifrado solo, al cargar (red 9).
- **Caché de Anthropic:** los jobs vivos con su duración, los canvas abiertos y
  la pestaña del browser ya no van en el system prompt, que cambiaba de un
  turno al otro y hacía pagar el chat entero de nuevo. Van al final del último
  mensaje, detrás de la marca de caché (motor 13).
- **Markdown:** una negrita, un tachado o un `__` sin cerrar buscaba su par
  hasta el final del texto. Con tope de largo, un párrafo de 40.000 caracteres
  lleno de marcas pasa de 170 ms a 16 ms por repintado (motor 14).
- **Un chat pesado se guarda más espaciado mientras responde:** de 1,5 s a un
  plazo que crece con el peso (unos 400 ms por MB, hasta 10 s). Al cerrar la
  app y al terminar el turno baja igual, sin esperar (datos 14).

## BlackCode 1.39.3 (2026-12-03): una sola despedida al colgar

- **Zac se despide una vez.** Con Sonnet (y antes con Haiku) se despedía,
  pedía `hang_up` y se volvía a despedir: «Hablamos después, un abrazo.
  ¡Chau Fran, un abrazo!». El resultado de `hang_up` le decía «despedite en
  una frase» aunque ya lo hubiera hecho. Ahora el resultado, la descripción de
  la tool, la guía de tools y la nota de la llamada dicen lo mismo: una sola
  despedida, antes o después de colgar, no las dos. Opus colgaba primero y
  hablaba después, así que no le pasaba.

## BlackCode 1.39.2 (2026-12-02): Funnel que se apagaba solo

- **Funnel ya no queda apagado después de reiniciar.** Al cerrarse, la app
  apaga Funnel sin esperar; si la nueva arrancaba antes (un reinicio por
  actualización), lo veía prendido, no lo tocaba, y el apagado de la vieja
  llegaba después. Quedaba apagado con la tarjeta diciendo «Public at», y
  ElevenLabs recibía «502 Upstream TLS handshake failed»: cada llamada se caía
  al primer turno («custom_llm generation failed»). Ahora se mira de verdad
  antes de cada llamada (de la PC y del celu), a los 5 y 20 s de arrancar y al
  abrir Settings, y se vuelve a publicar si se lo quería.
- **Settings › Calls** decía dos veces la frase del atajo: la celda arrancaba
  con el texto suelto y `swapText` le sumaba otro.

## BlackCode 1.39.1 (2026-12-02): lo que no se escuchó en una llamada

De la primera llamada con el agente de ElevenLabs nuevo (la cuenta de Gmail),
con Haiku 5.5: anduvo, pero Zac se «corregía» de cosas que estaban bien.

- **Lo que nadie escuchó no vuelve al modelo como dicho.** Si del otro lado de
  la llamada dejan de escuchar un turno (le hablaron encima) y el turno sigue
  porque ya corrió una tool, lo que escriba el agente queda en el chat marcado
  `noOido` y no viaja en el historial como algo que dijo; sus tools sí, en su
  propio registro. Pasó con las luces: cambiaron mientras Fran seguía
  hablando, y en el turno siguiente Zac corrigió algo del comedor que nunca se
  dijo.
- **La nota de la llamada.** No desdice lo que dijo en turnos anteriores solo
  porque el registro no repite los resultados (Haiku dudaba del aire a 24
  grados, que sí había leído). Y ya no anuncia de entrada que sus tools solo
  leen: lo dice si le piden algo que no puede, y las de los servicios
  conectados (HomeDeck) andan como siempre. Settings › Calls lo dice igual.

## BlackCode 1.39.0 (2026-12-02): la voz, las llamadas y las tareas

El lote D de la auditoría funcional del 02/12/2026: cosas que quedaban
trabadas para siempre, o que pasaban dos veces.

- **La voz (Qwen).** Con el 0.6B elegido, decir algo ya no carga también el
  1.7B: un «decir» sin modelo usaba el de fábrica en vez del cargado. Una voz
  que deja de contestar se corta a los 30 s (5 min mientras carga) en vez de
  dejar el turno esperando para siempre. ElevenLabs y Fish Audio, lo mismo a
  los 20 s sin audio.
- **La escucha (Whisper).** Un modelo que no carga lo dice, en vez de quedar en
  «loading». Un Whisper colgado se mata, y la frase siguiente lo vuelve a
  levantar. Apagar la escucha suelta lo que estaba esperando.
- **La conversación.** Un «listo» viejo (de una respuesta anterior) ya no
  reabre el micrófono en el medio de otra: cada frase lleva su número. Si el
  Atom Echo se desconecta mientras Whisper transcribe, la frase igual se
  entrega. Durante una llamada no se dice un turno de voz, y lo que esperaba
  en la cola se descarta.
- **Las notas de voz de Telegram.** Una que se pasa del plazo ya no termina
  sonando por los parlantes de la PC; una que se cortó (la palabra clave, Stop,
  una llamada) no se manda a medias.
- **Tareas programadas.** «Run now» sobre una tarea que ya tocaba ya no la
  corre otra vez al ratito: cuenta como la corrida que tocaba. Una tarea que
  estaba corriendo cuando se cerró BlackCode no se repite al abrir: la bandeja
  dice que no terminó.
- **Las llamadas.**
  - Una llamada de la PC cortada mientras conectaba, o una que ElevenLabs abre
    y nunca arranca (20 s), ya no queda en «connecting» para siempre con la voz
    en pausa.
  - Un segundo celu ya no corta la llamada del primero: si la de otro celu tuvo
    actividad en el último minuto y medio, la nueva se rechaza. Cada celu corta
    solo la suya (`/api/call/end` lleva el id).
  - Una llamada que la PC abrió cuando el celu ya había recibido el 503 se
    corta sola, en vez de bloquear las llamadas 12 minutos.
  - Una ñ partida entre dos pedazos de la red ya no llega como «��». Un
    reintento con el mismo número de turno pero otro texto corta el viejo y
    contesta el nuevo.
  - El 413 ahora llega (antes se cortaba la conexión antes de mandarlo, y
    ElevenLabs reintentaba), y alguien sin la llave ya no puede dejar un
    socket abierto goteando el cuerpo.
- **Tailscale Funnel se publica solo con Calls prendido.** Se saca al apagar
  Calls o al cerrar BlackCode (`--bg` la dejaba en internet con nadie
  escuchando en el puerto), y vuelve sola al prender Calls si se la quería.
- **Ctrl+Alt+C se registra solo con Calls prendido**, y si otro programa ya lo
  tiene, Settings lo dice en vez de prometerlo.
- **«Copy key».** La clave (de las llamadas y del celu) sale del portapapeles al
  minuto, si sigue ahí. El historial de Win+V igual puede guardarla: Electron
  no deja marcarla como fuera del historial.
- **Lo chico.** El detector de la palabra clave ya no se relanza cada 5 s para
  siempre: espera el doble cada vez y a la quinta caída seguida queda apagado
  con el error a la vista. Una respuesta de Telegram con ciertos caracteres de
  control ya no se pierde entera. Una dirección rota al puente del celu sin la
  clave da 401 (antes, 500 con el stack en el log). `ES_IP` del Atom Echo
  reconoce las IPv4 (le faltaban las barras invertidas).

BlackCode Mobile: cortar una llamada manda el id de esa llamada (una app vieja
sigue andando: sin id se corta la que haya).

## BlackCode 1.38.0 (2026-12-02): que no se pierda nada

El lote C de la auditoría funcional del 02/12/2026: datos que se perdían o se
pisaban sin que nadie se enterara.

- **Lo que estaba a medio guardar baja al disco antes de cerrar.** Una nota se
  guarda 700 ms después de la última tecla, el nombre a los 400, una respuesta
  a medias cada tanto: eso todavía no había llegado al main y se perdía con
  Quit, con «Reiniciar» para actualizar o al apagar Windows. Ahora el núcleo
  les pide a las ventanas que suelten lo suyo y las espera (con un tope de 2 s:
  una ventana colgada no traba la salida). Los tres caminos: Quit, el
  actualizador (que cerraba las ventanas antes de before-quit) y session-end.
- **Reiniciar para actualizar pregunta si un agente está contestando**, en el
  chat o en una tarea programada: cortaba la respuesta sin avisar.
- **Un archivo de datos tomado por otro programa ya no deja la app en blanco.**
  Un antivirus o OneDrive que lo tenía abierto al arrancar hacía tirar la
  lectura y la interfaz no montaba. Ahora se reintenta unos instantes y, si
  sigue tomado, se lee el .bak.
- **Si un documento se perdió o volvió del backup, se dice.** Antes un
  agentes.json roto arrancaba vacío en silencio. Ahora un aviso dice cuál, si
  volvió del backup (y que el último cambio puede faltar) o si arrancó vacío, y
  dónde quedó el archivo dañado. Un documento que guardó `null` o algo con otra
  forma arranca con los valores de fábrica en vez de romper la vista.
- **Notas.** Una nota borrada en otro lado (por un agente, desde el celu)
  mientras la editabas ya no se pierde: lo escrito se guarda como una nota
  nueva y lo dice. Pasadas las 500 notas, las más viejas ya no desaparecen de
  la lista. Guardar, fijar o mover una que ya no existe dice que no, y crear o
  mover a una carpeta que no existe la deja suelta.
- **Desde el celu no se pisa lo de la PC.** Si la nota cambió en la PC desde
  que el celu la abrió, el celu guarda lo suyo como una nota nueva (y lo
  avisa) en vez de pisarla. Un agente guardado desde el celu sin la lista de
  tools conserva las suyas, en vez de quedar con todas o ninguna.
- **Un agente borrado mientras algo lo usaba.** Su formulario abierto ya no lo
  revive al guardar; un `remember` que llega tarde ya no le recrea la memoria;
  Telegram y la voz, si su agente elegido se borró, pasan a manual y lo avisan
  una vez. Y el formulario de un agente guarda solo las tools que cambiaste
  ahí: si en el medio se las cambiaron desde el celu, eso no se pisa.
- **La memoria.** Si el reparto de la memoria vieja por agente falla, se
  reintenta en el próximo arranque y se fusiona con lo anotado mientras tanto.
  Un documento con `agentes` roto o con otra forma ya no se tira: queda
  aparte.
- **Tareas, skills y servidores MCP que no pasan la revisión al cargar** (a
  mano, o de una versión que entendía otra cosa) siguen sin correr ni verse,
  pero vuelven al disco con cada guardado: antes el primero los borraba.
- **Telegram.** Poner el token ya no pisa el `offset` que el sondeo guardó
  mientras se comprobaba (los mensajes viejos no vuelven a entrar).

En el núcleo (0.25.0): `onFlush` (renderer/store.js) y `rad.store.onFlush`, `vaciar.cjs`
con el tope, `store.issues` con lo que pasó al leer, y
`wireUpdates({ beforeInstall })`. Ninguna app tiene que cambiar: es todo
opcional.

## BlackCode 1.37.0 (2026-12-02): chats que se rompían y el motor

El lote B de la auditoría funcional del 02/12/2026: turnos que quedaban
colgados o rotos, y lo que el modelo no se enteraba.

- **Un chat con muchas imágenes ya no queda roto.** Cada turno reenviaba todas
  las del chat: pasado el tope de Anthropic (unos 32 MB o 100 imágenes) cada
  turno fallaba igual, para siempre. Ahora viajan las de los mensajes más
  recientes (hasta 8 y 16 MB); las de antes siguen en el chat, se pueden editar
  con generate_image, y el modelo lee una nota en su lugar. Una imagen de más
  de 4,5 MB se achica, y las que llegan por Telegram (sobre todo las mandadas
  como archivo, que llegaban enteras) se achican al lado largo de 1568 px como
  las del redactor.
- **Las tools de un turno frenado no se olvidan.** Si el agente borró o
  escribió algo y le diste Stop (o falló el proveedor) antes de que contestara,
  el turno siguiente lo sabe: va en su registro, dicho como un turno cortado.
- **Un turno que no arranca ya no deja todo trabado.** Si algo fallaba al
  armarlo (un MCP al listar sus tools), el chat quedaba «respondiendo» y las
  tareas programadas no volvían a correr hasta reiniciar. Ahora termina con su
  error.
- **Un vigía por turno.** Si el proveedor se queda mudo 5 minutos, el turno se
  corta y lo dice. Mientras corre una tool o espera una tarjeta no cuenta.
- **El caché de Anthropic se reusa con tools.** La nota de la app iba pegada al
  último mensaje y en el turno siguiente ese mensaje viajaba distinto: cada
  turno pagaba de nuevo la escritura del historial entero. Ahora lo del usuario
  va en su propio bloque, con una marca de caché antes de la nota.
- **Errores que se entienden, y reintentos donde sirven.** Un corte de la
  conexión o Anthropic saturado a mitad de la respuesta, si todavía no se mostró
  nada, se pide de nuevo (hasta 2 veces); antes un corte nunca se reintentaba.
  Ya no aparecen «terminated», «error (no code)» ni el JSON crudo de un 400, y
  un chat demasiado grande (413) dice que hay que abrir otro. Un reintento ya no
  manda dos veces la nota del turno.
- **Venice.** Un stream que se corta sin terminar es un error, no una respuesta
  completa; dos llamadas rescatadas en un turno ya no comparten id; y un modelo
  sin visión ya no pierde la hora de los mensajes que tenían imágenes.
- **Si el envío no sale, lo escrito vuelve al redactor**, con sus adjuntos.
- **Una tarea programada ya no corre dos veces a la vez.** Un latido que entraba
  mientras otro guardaba el resultado de una corrida volvía a correr la
  siguiente de la lista (lo agarró el humo).

## BlackCode 1.36.0 (2026-12-02): permisos y seguridad

El lote A de la auditoría funcional del 02/12/2026: lo que un agente podía hacer
sin que la tarjeta de permiso lo dijera, o sin tarjeta.

- **Rutas de red y de dispositivo, afuera.** Ninguna tool toma una ruta que
  empiece con `\\` o `//`: un `\\?\C:\…` salía de la carpeta vedada (la
  comparación no la reconocía) y un `\\.\pipe\…` o un servidor que no contesta
  colgaba la app. Se rechaza antes de la tarjeta, como la carpeta de la app.
- **La carpeta vedada es la de la app entera**, no solo `data`: también los
  canvas, las notas, la base de `db_query` y las cookies del navegador. Quedan
  para el agente sus imágenes (`tools\images`) y el taller de `run_code`.
- **SQLite sin ATTACH ni VACUUM INTO.** Abrían o creaban otro archivo por
  debajo de la guardia de rutas. Los niega el authorizer de SQLite; el VACUUM
  común sigue andando.
- **Cada agente con lo suyo.** Los procesos de fondo (`job_*`, y el
  `screen_capture` de un job), las tareas programadas (`schedule list` y
  `delete`) y los canvas que quedaron sin chat: otro agente no los ve ni los
  toca. Un canvas huérfano sin dueño sigue siendo de todos.
- **«Don’t ask again in this chat» ya no saltea** un servidor MCP puesto en
  «Ask before each call» ni la voz en modo manual; esas tarjetas no ofrecen la
  casilla (ni el botón «Always in this chat» en Telegram).
- **Una tarjeta aprueba solo lo que mostró.** Los botones de Telegram llevan
  una marca al azar por tarjeta (el «Allow» de un arranque anterior aprobaba la
  primera tarjeta nueva); el celu contesta con el id de la llamada (una
  respuesta tardía aprobaba la tarjeta siguiente); y un Stop mientras la tarjeta
  espera frena la tool aunque después llegue un sí.
- **La tarjeta de fs_write no miente.** Un archivo que existe y no se puede leer
  ya no se anuncia como «A new file»; una carpeta, tampoco. Y un archivo nuevo
  muestra lo que va a tener, renglón por renglón (un `.cmd` en Inicio se
  aprobaba viendo solo su ruta).
- **fetch y http_request bajan hasta 10 MB** del cuerpo y lo dicen: una URL que
  devuelve gigas o un stream sin fin llenaba la memoria.
- **MCP:** http sin cifrar solo para `localhost`, `127.x.x.x` y `[::1]` enteros
  (`localhost.ejemplo.com` pasaba); un header con un salto de línea se rechaza;
  y el error de conexión ya no guarda el token.
- `tools/shots-blackcode.mjs` usa un ID de agente de ElevenLabs inventado.

Cada arreglo tiene su test, y cada test se probó al revés: con el arreglo
deshecho, falla. BlackCode Mobile tiene que actualizarse para contestar
permisos desde el celu (manda el id de la llamada).

## BlackCode 1.35.1 (2026-12-01): los íconos de las tools con el trazo de la app

La decisión 1 de la auditoría estética. Los íconos de las filas de tools vienen
de NeonCode, en la grilla de 24 con trazo 2, y a 16 px quedaban en 1,33 px: más
finos y lavados que los del resto de la app (1,5). Ahora se dibujan con 2,25,
que a 16 px da 1,5, igual que los que ya habían venido de la grilla de 24 a la
app (el robotito, la varita, el canvas). Fran lo eligió comparando capturas de
la app con los dos trazos.

- `iconoTool` les pone `stroke-width` 2,25 (`TRAZO` en `iconos-tools.js`).
- El humo mide el trazo ya en px de pantalla, el de un ícono de tool contra el
  chevron de la misma fila, y falla si no coinciden.

## Idiolect 0.4.2 (2026-12-01): con el núcleo 0.24.0 y violeta 0.1.1

Sin cambios propios: publica lo de abajo para la Idiolect instalada. El brillo del
switch prendido se funde en vez de aparecer de golpe (violeta 0.1.1); el menú, el
select y el tooltip se van de su ancla al cambiar el tamaño de la ventana, y los
íconos de maximizar y restaurar se relevan con espera (núcleo 0.24.0).

## BlackCode 1.35.0 · núcleo 0.24.0 · mono 0.1.4 · violeta 0.1.1 (2026-12-01): pliegues, celdas y salidas

El lote 3 de la auditoría estética del 30/11/2026: cosas chicas que cambiaban
de golpe. Medido en vivo, cuadro a cuadro.

- **New task y Add server: las dos cajas se relevan en orden.** Primero se
  apaga lo de adentro, después se pliega la caja, después se abre la otra y al
  final aparece lo suyo, como las cajas de los motores de la voz. Antes, a los
  84 ms había dos cajas a medio abrir, una sobre otra.
- **Renglones que se pliegan en vez de pasar a `display: none`:**
  - El aviso «This model can’t see images». El campo saltaba 21 px y el texto
    llegaba a los ~200 ms.
  - «Nothing matches.» / «No notes yet.» en Notes, la biblioteca de canvases
    y el historial del browser. La lista saltaba 38 px.
  - Un pliegue genérico nuevo, `.dm-pliegue`.
- **Pliegues que ya no recortan lo que todavía se ve:** la salida de una tool
  se apaga primero y la caja se pliega después. Al abrir, crece en ease-out.
- **Celdas de dos estados, con espera:**
  - Run now ↔ Stop en Tasks, en una celda: el que llega entra cuando el otro
    va por el 8 %.
  - Enviar ↔ Frenar y el ícono de maximizar/restaurar (núcleo): antes se
    cruzaban al 50 %.
  - Los botones de leer y de editar del canvas, en orden.
  - Al aprobar una skill, Review y el par interruptor + Change se pliegan a
    lo ancho, en orden, sin mover la fila (`.dm-pliegue-x`).
- **Salidas cortas, en in-out:** «Jump to latest» (se achicaba de golpe), el
  punto de Tasks, la cabecera de la nota, la isla de la voz y la pastilla de
  la llamada. La isla y la pastilla, que van en el mismo lugar, se esperan una
  a otra: antes, al empezar una llamada con la voz abierta, estaban las dos al
  84 y al 88 %.
- **Maximizar con algo abierto** (núcleo): un menú, un select o un tooltip se
  va desde su ancla. Antes se esfumaba en el lugar viejo, 260 px corrido y
  fuera de un modal. El visor reencaja la imagen quieta, sin el viaje de
  260 px hasta el centro nuevo.
- **El título del chat** deja de ocupar lugar recién cuando su frase terminó
  de irse. **La carpeta** se ajusta sin relevo cuando cambia el ancho: antes
  titilaba en cada paso de un arrastre del borde.
- **Settings se arma de antemano**, oculto, con la app ociosa. La primera vez
  ya no carga sus valores mientras entra (un switch corría solo y los puntos
  pasaban de gris a verde).
- **Detalles:**
  - el brillo del switch de mono se prende andando (mono 0.1.4). Violeta tiene su
    propia copia de esa regla y recibe el mismo arreglo con la luz de
    `--skin-halo` (violeta 0.1.1; la avisó la sesión de Idiolect);
  - las tarjetas del canvas tienen una sola entrada;
  - la fecha de una nota cambia con un relevo.
- Pruebas nuevas en el humo (`<lote3>` y Settings armado de antemano).

## Idiolect 0.4.1 (2026-12-01): el contador centrado y un rótulo que se duplicaba

Las dos las vio Fran:

- **El número del contador de Por revisar, centrado.** El contador es una celda de
  relevo, y el núcleo alinea esas celdas al inicio: el número quedaba 1,1 px a la
  izquierda del centro del círculo. Centrado, queda a 0,24 px, que es el dibujo del «1»
  (el gancho tira a la izquierda).
- **«Buscar actualizaciones» ya no se lee dos veces** después de buscar. El rótulo
  nacía como texto suelto adentro de la celda de relevo, y `swapText` solo ve los
  elementos: al volver de «Buscando…» agregaba el rótulo y el viejo quedaba. Ahora la
  celda nace vacía y se llena con `swapText`. El humo toca el botón y además busca
  texto suelto en todas las celdas de relevo de la app (probado al revés: con el bug,
  falla por las dos).
- Probada con el núcleo 0.23.0.

## BlackCode 1.34.0 · núcleo 0.23.0 · glass 0.3.0 (2026-12-01): superficies que cambian enteras

El lote 2 de la auditoría estética del 30/11/2026. Todo medido en vivo, con
cuadros congelados y en píxeles.

- **Las sombras de las hojas en un cambio de vista** (núcleo y glass). La
  sombra de una hoja cae fuera del escenario, donde la vista que se va no tapa
  nada. Por eso, al ir a Chats o a Notes, la de las hojas nuevas aparecía
  entera en el primer cuadro y se sumaba a la del escenario: bajo las hojas,
  6,7 de brillo contra 8,2 asentado. Al irse, se cortaba de golpe (10,0, sin
  sombra). Ahora:
  - el escenario no recorta mientras dura un cambio de forma;
  - el router marca la vista que llega (`data-rad-arriving`) y la que queda
    tapada en una vuelta (`data-rad-departing`, con su duración en
    `--rad-a-departing`);
  - glass funde la sombra de sus hojas con la misma curva que el fundido de
    las vistas.
  Medido: entre 8,16 y 8,59 en todos los cuadros de los cuatro cambios.
- **Las vistas con scroll tienen cuerpo** (núcleo; cambia la API). La vista es
  la superficie, opaca y sin máscara. Lo que scrollea y se esfuma es un hijo
  nuevo, `.rad-view-body`, y `mount` recibe ese cuerpo. Antes la máscara del
  esfumado le volvía transparente también el fondo a la vista. En un fundido,
  por esa franja se veía la vista de abajo (de Memory a Notes, las últimas
  notas asomaban con Memory entera), y el canto de abajo se apagaba (44 → 31,6)
  y volvía de golpe. Las vistas de hojas (`scroll: false`) no cambian. La
  única prueba que leía el scroll de la vista (la de la vitrina) lo lee del
  cuerpo.
- **`relay(celda, nuevo, { scroller, alone })`** en `motion.js` (núcleo), y la
  celda `.rad-relay`. Es el relevo en orden de un bloque entero: lo viejo se va
  del todo y después entra lo nuevo. Viene del chat de BlackCode, que ahora la
  usa en vez de su copia. Con `scroller`, lo nuevo arranca arriba y lo viejo
  se queda donde se lo veía mientras se va.
- **La nota y el canvas relevan en orden.** Antes, al cambiar de nota, con
  Edit/Done y en el canvas (otra tarjeta, Edit, Cancel, Save), lo que había se
  borraba de un cuadro y solo entraba lo nuevo. Medido al cambiar de nota: la
  vieja va 0,99 → 0,78 → 0,29 → 0,08 y recién entonces entra la nueva.
- **El lado de Notes mide 272 px, igual que el de Chat** (lo eligió Fran). Con
  300 contra 272, al pasar de una vista a la otra se cruzaban dos hendiduras.
- **El visor de imágenes entra y sale solo por opacidad.** Con la escala de los
  modales se veía un marco con la app atrás: 17 px restaurada, 23 maximizada.
- Pruebas nuevas en el humo de BlackCode (sombras, vuelta, cuerpo, relevos,
  ancho del lado y visor) y en el de la vitrina (el cuerpo de la vista).

## Idiolect 0.4.0 y la piel violeta (2026-12-01): Idiolect pasa a Rad

Idiolect deja la plantilla Onyx (su repo `kiddshady/Idiolect` queda solo para
los releases) y vive en `apps/Idiolect`, con una piel nueva.

- **Piel `violeta`** (`packages/skin-violeta`): mono con la luz amatista. Las
  superficies, el texto y el vidrio que flota siguen sin color; lo que tiene
  color es la luz: el acento, el foco, la selección, los halos, el vidrio
  encendido y el telón, con el violeta abajo a la derecha y un índigo leve
  arriba. Hereda de glass y no de mono, porque el núcleo admite un solo nivel de
  herencia y mono ya hereda de glass: lo de mono que hace falta está repetido en
  `violeta.css`. Registrada en la vitrina.
- **Idiolect en hojas.** Pestañas en la titlebar (Glosario y Por revisar, con
  el contador de borradores en la pestaña) y Ajustes en un modal. Cada vista
  son tres hojas: la lista con búsqueda y etiquetas, la ficha y **«Así le llega
  a Claude»**, el glosario.md real con la línea elegida marcada, que cambia
  mientras se escribe y cuenta los tokens que cuesta por sesión. La ficha se
  releva en orden y se guarda sola medio segundo después de la última tecla. Al
  cerrar, la app espera lo que se está escribiendo.
- **Los datos no se mueven**: siguen en `S:\tools\Idiolect\data`, que importa el
  CLAUDE.md global y leen los agentes de BlackCode. El CLI ahora es
  `apps/Idiolect/tools/anotar.cjs`, y el glosario lo nombra así.
- Pruebas: `tools/test-idiolect-glosario.mjs` (el CLI, el render, y que el
  renglón que arma el renderer sea idéntico al del archivo) y
  `tools/smoke-idiolect.mjs` (dos pasadas: las hojas, el .md en vivo, el relevo
  de la ficha, una nueva, confirmar un borrador, Ajustes, y una entrada que anota
  el CLI con la app abierta). `npm run control:idiolect` corre las dos.

## BlackCode 1.33.0 (2026-12-01): el browser entra y sale con su página

El lote 1 de la auditoría estética del 30/11/2026, todo medido en vivo con
capturas de pantalla, porque la página es una capa nativa que `capturePage` no
ve junto con el DOM.

- **Abrir y cerrar el browser ya no corta la página de un cuadro.** Antes, al
  cerrar, la página se borraba a los 13–19 ms y el panel se iba vacío: con una
  página clara, un fogonazo de blanco a negro. Al abrir entraba un panel vacío y
  la página aparecía de golpe a los ~300 ms. Ahora el panel lleva la foto de la
  página. Al cerrar, la foto se saca antes de apagar la capa y se va con el panel
  (brillo 235 → 229 → 208 → 155 → 94 → 60 → 33). Al abrir, el panel entra con la
  última foto y se destapa cuando la capa ya está encima. La primera vez de la
  sesión no hay foto, y la página aparece como antes.
- **Cambiar de vista con el browser abierto.** De Notes a Chat, la página
  aparecía antes que Chat y flotaba sola sobre Notes ~150 ms. Ahora la foto se ve
  con Chat mientras entra, y la capa se prende cuando el fundido terminó. Al
  irse de Chat, el fundido espera la foto (~40 ms) y la foto se va con la vista.
- **Settings, History y Bookmarks encima de la página.** La página quedaba
  nítida sobre el velo y el modal 30–35 ms (140 la primera vez) y después se
  oscurecía de un salto, y el menú Bookmarks nacía escondido detrás. Ahora la
  entrada del overlay espera en su primer cuadro a que la foto esté puesta, y
  entra por encima de todo. Además hay una foto de ensayo al abrir, porque la
  primera de la sesión tardaba.
- **Del browser a la terminal o al canvas, una sola hoja.** Se cruzaban dos
  vidrios ~100 ms: dos sombras, los cantos corridos 8 px y las cabeceras
  escritas una sobre otra. Ahora la hoja pasa de un panel al otro en el mismo
  cuadro y solo se releva lo de adentro, en orden. El browser estirado no mide
  lo mismo y se cruza como antes.
- **Abrir el browser estirado:** el recorte de la conversación va de un paso.
  Antes el texto y el pulgar se leían a través del vidrio ~100 ms. Al cerrar,
  el recorte se suelta cuando el panel ya se fue.
- **Enter en la barra:** lo escrito se queda hasta que llega la dirección. Antes
  se borraba, asomaba «Search or type an address» un cuadro y la dirección
  volvía corrida 21 px. El candado se abre a lo ancho y después se enciende.
- **La foto de la página no se estira:** va clavada al tamaño del hueco. Si
  maximizás con Settings abierto se recorta, en vez de agrandarse al 118 % y
  saltar al cerrar.
- **Cerrar una pestaña:** la que se va deja de verse activa al empezar a irse.
- Pruebas nuevas en el humo para cada una, probadas al revés.

## BlackCode 1.32.11 (2026-11-30): las scrollbars de Drive, flotantes

- **Las barras que las páginas dibujan con su propio estilo ahora también son
  flotantes.** La de abajo de Drive, con carril blanco y pulgar gris, «se ve
  horrenda»: el flag de las flotantes no alcanza a las que tienen
  `::-webkit-scrollbar`. El preload de las páginas busca las que ocupan un
  carril y las pasa a la flotante de Chromium (`scrollbar-width: thin`). Las
  que la página escondió a propósito y las que ya eran flotantes no se tocan.
- **Desde el primer cuadro.** La primera versión revisaba medio segundo
  después del último cambio, y en Drive la fea se veía un segundo. Ahora lo que
  la página agrega o muestra se revisa antes de que se dibuje. Una página
  pesada que cambia de clase en cada cuadro no se nota más lenta (medido:
  225 cuadros en 3 s contra 227 sin el preload). Fran: «quedaron perfectas!
  arrancan directo».
- Test nuevo, `tools/test-blackcode-barras.mjs`, en `npm test`.

## BlackCode 1.32.10 (2026-11-30): la barra del browser, a la izquierda

- **«Search or type an address» va a la izquierda**, como en Chrome: centrada
  se veía rara. Sin página, el candado sigue sin ocupar lugar.
- **Una pestaña nueva arranca con el cursor en la barra, sin la invitación.**
  Antes la frase se veía un instante y después aparecía el cursor. La barra
  queda vacía y enfocada en el mismo cuadro del clic, sin esperar al proceso
  principal. La primera versión arrastraba la dirección de la pestaña
  anterior (el foco rellenaba la barra con la de la activa): Fran lo grabó, y
  con el arreglo: «comportamiento perfecto ya».

## BlackCode 1.32.9 (2026-11-30): la barra del browser, centrada en blanco

- **En la página en blanco, «Search or type an address» va centrado y entero.**
  El candado ocupaba su lugar aunque estuviera invisible: el texto quedaba
  corrido 21 px y se cortaba. Sin página, el candado no ocupa lugar.
- **Al enfocar la barra vacía, la invitación se funde y recién después el
  cursor aparece, ya a la izquierda**; al salir, vuelve centrada fundiéndose.
  La alineación y el cursor esperan al fundido con transiciones discretas
  (`allow-discrete`). Fran lo grabó con ShareX: en la primera versión el cursor
  se veía centrado dos cuadros. Con el arreglo: «te quedó óptimo».

## BlackCode 1.32.8 (2026-11-30): la llamada aguanta a un modelo que piensa mucho

Otra llamada de Fran con GLM-5.3 Flash, leída con el archivo de tiempos: «iba
re bien y de la nada se cortó». Zac leyó una skill (BlackCode dijo «Dale, un
segundo.», el arreglo de la 1.32.4) y GLM pensó 20 s sin escribir nada.
ElevenLabs no recibió nada nuevo en tres intentos de 8 s y cortó.

- **En una llamada, Venice no razona.** Lo que piensa un modelo es silencio en
  la llamada: el turno va con `reasoning: { enabled: false }` (lo que recomienda
  la documentación de Venice; un modelo que no puede dejar de razonar lo
  ignora). Fuera de las llamadas, GLM piensa como siempre.
- **Y lleva el mismo recordatorio que Anthropic** al final de lo que dijo el
  usuario (una a tres frases dichas, sin listas ni emojis): con Venice faltaba.
- **Un turno que pasa 6 s sin decir nada dice un relleno**: «Sigo con esto.»,
  «Ya casi.», «Un toque más.» (hasta tres por turno). Si lo último quedó a mitad
  de una oración, primero la corta con puntos suspensivos. Así nunca pasan los
  8 s que ElevenLabs espera, sea cual sea el modelo.
- Pruebas: el proveedor de Venice manda eso solo en una llamada; el teléfono
  rellena, corta la oración y no rellena un turno que contesta a tiempo.

## BlackCode 1.32.7 (2026-11-30): en una llamada, los emojis no se dicen

Una llamada de Fran con Zac en Venice (GLM-5.3 Flash), grabada con OBS y leída
con el archivo de tiempos de la 1.32.4: Zac escribió «Dale, dejame que agarre mi
mazo. 🔮», la voz leyó el emoji como «Deep», y pegado a la oración ElevenLabs
la dijo recién en el segundo intento. Después leyó la skill de tarot y estuvo
17 s sin escribir nada: ElevenLabs cortó («Generating the LLM response took
too long»).

- **Lo que va a la voz pierde los emojis** y lo que los arma (tono de piel,
  banderas, la unión de una familia). El chat los guarda igual.
- Fuera de BlackCode, en el agente de ElevenLabs: el plazo por intento
  (`cascade_timeout_seconds`) pasó de 4 a 8 s, con el OK de Fran. GLM tarda
  3,4–3,5 s en la primera palabra y, con el viaje por Funnel, los 4 s se
  pasaban en todos los turnos. Con 8 s el tope total queda en unos 24 s.

## BlackCode 1.32.6 (2026-11-30): el tubo de llamar, y About con autor

- **El tubo de llamar (la cabecera del chat, Channels › Calls) es simétrico**,
  el mismo de puntas finas que el botón de cortar desde la 1.32.4, para que
  hagan juego (pedido de Fran).
- **About dice quién la hizo**: «Author: Kidd Shady · Umbrovex Systems».
- **Y los proveedores van como una lista** («Anthropic, Venice, ElevenLabs and
  Fish Audio») en vez de «A and B and C and D», que es lo que salía al sumar
  proveedores. Fran lo miró todo en dev: «quedó cheto».

## BlackCode 1.32.5 (2026-11-30): el modelo de las llamadas, de cualquier proveedor

- **«Model during calls» (Settings › Calls) acepta modelos de cualquier
  proveedor.** Guardaba solo un id y la llamada lo mandaba siempre como de
  Anthropic: con Zac pasado a Venice (GLM-5.3 Flash, mientras se recargan los
  créditos de Anthropic) la llamada seguía yendo a Anthropic. Ahora se guarda
  con su proveedor y el selector lista los modelos de todos, como el formulario
  del agente («Venice · …»). Lo que ya estaba guardado sin proveedor sigue
  siendo de Anthropic.
- Pruebas: el humo elige un modelo de Venice para las llamadas y comprueba que
  la llamada contesta por Venice.

## BlackCode 1.32.4 (2026-11-30): llamadas que no se caen, el tubo derecho y el browser sin pestañeo

Medido con dos llamadas que Fran grabó (OBS para su micrófono y la compu por
separado, ShareX para la ventana), con Opus 5.5 y con Sonnet 5.5, cruzadas con
las métricas de cada turno en ElevenLabs. ElevenLabs espera la primera palabra
4 s (`cascade_timeout_seconds`), reintenta, y al tercer intento vacío corta la
llamada con «custom_llm generation failed». Con Sonnet pasó: llamó a HomeDeck
sin decir nada, las luces cambiaron y la llamada se cayó. Los dos modelos
tardaron lo mismo en la primera palabra (2,0 y 2,1 s en un saludo; 5,4 s en
una respuesta de charla): el modelo no es el cuello de botella.

- **La llamada no queda muda antes de una tool.** Si el agente ya habló, la
  frase se cierra con un espacio: ElevenLabs no dice una oración hasta ver qué
  sigue al punto, y «Dale, apago todas.» salía recién con el resultado, doce
  segundos después. Si no dijo nada, BlackCode dice «Dale, un segundo.» (una
  vez por turno; colgar no cuenta). Va por código: la nota de la llamada ya se
  lo pedía al modelo, y Sonnet no lo hizo.
- **Cada turno de llamada deja sus tiempos** en `llamadas-tiempos.jsonl`, al
  lado de los datos: reintentos de ElevenLabs, cuándo salió al modelo, su
  primer texto, cada tool y su fin, el primer pedazo mandado y el fin. Sin nada
  de lo dicho. Pasado 1 MB, el viejo queda como `.1`.
- **El botón de cortar lleva un tubo simétrico y centrado** (elegido por Fran
  en `S:\mockups\BlackCode\tubo-colgar.html`): el de `llamada` tenía las puntas
  distintas (cortes de 2,82 y 4,03) y el cuello más grueso de un lado, y girado
  quedaba 0,81 alto en el botón.
- **Sin pestañeo al abrir un menú sobre el browser** (la lista de bookmarks):
  la página se apagaba un cuadro antes de que su foto estuviera pintada, y
  quedaba el hueco vacío. Medido cuadro por cuadro en un video de Fran; ahora
  la foto se decodifica y se pinta antes. Lo probó en dev: «excelentísimo».
- Pruebas: `test-blackcode-telefono` mide los turnos, y la prueba de la clave
  equivocada ya no falla cuando la clave real termina en «x» (1 de cada 64).

## BlackCode 1.32.3 (2026-11-29): la manija del browser, sin tooltip

- **La manija para estirar el panel del browser ya no muestra «Drag to
  resize»** (pedido de Fran: «es innecesario porque la manija ya se ilumina…
  y además el tooltip ese se ve molesto»). Se sigue iluminando y manejando
  igual; el rótulo queda solo para el lector de pantalla.
- Pruebas: el humo falla si la manija vuelve a tener tooltip.

## BlackCode 1.32.2 (2026-11-29): las llamadas, más rápidas, más cortas y con MCP

Fran: «zac piensa mucho hasta con haiku 5.5. dice a cada rato antes de decir o
ejecutar algo "dejame fijarme... mmm..."». Las conversaciones de ElevenLabs
mostraron dos cosas: el «Dejame fijarme…» no lo decía Zac sino ElevenLabs (el
relleno del soft timeout, a los 1,5 s y hasta tres por respuesta), y BlackCode
tardaba de 3,3 a 7 s en la primera palabra.

- **Un turno de llamada va con `effort: "low"`** (el pensamiento de estos
  modelos no se apaga: low es lo mínimo que piensa, y lo que la API recomienda
  para charla), cualquiera sea el modelo.
- **Y con un recordatorio al final de lo que dijo el usuario** (una a tres
  frases dichas, sin listas ni emoji): la nota de llamada va al final de un
  system largo y Zac la perdía de vista (contestaba con listas de doce tools y
  emojis). Viaja solo a la API; el chat guarda lo que se dijo tal cual.
- **En una llamada, Zac usa las tools de los servidores MCP** (pedido de Fran:
  «no puede controlarme las luces de la casa porque no tiene las tools de
  homedeck»): las de un servidor que corre sin preguntar. Las de uno con
  «Ask before each call» siguen afuera, como en una tarea programada: en una
  llamada no hay pantalla para la tarjeta de permiso. Las tools propias de la
  app siguen siendo solo de lectura.
- En el agente de ElevenLabs (no es parte de la app): el relleno sale recién a
  los 3,5 s, uno solo por respuesta y siempre «A ver…».
- Pruebas: en el loop de tools, que un turno de llamada viaja con low y con el
  recordatorio una sola vez (también en la segunda ronda), y uno normal no; en
  el de MCP, que una llamada ve las tools de un servidor y saca las de uno que
  pregunta.

## BlackCode 1.32.1 (2026-11-29): el tubo de colgar, relleno

- **El botón de colgar lleva el tubo relleno** (pedido de Fran: «así
  exactamente como el nuevo que hiciste pero relleno el tubo»): la misma forma
  girada de la 1.32.0, llena, que sobre el rojo se lee mejor que el trazo. El
  de trazo queda en `piezas.js` como `colgarTrazo`, para usarlo en otra cosa.

## BlackCode 1.32.0 (2026-11-29): el modelo de las llamadas

- **«Model during calls» en Settings › Calls** (pedido de Fran después de la
  primera llamada de verdad: con Opus 5.5 se oían mucho los rellenos, porque
  piensa antes de contestar). «The agent’s own model» de fábrica, o cualquiera
  de Anthropic: es el mismo agente, con sus instrucciones, memoria y tools;
  solo cambia el motor mientras dura la llamada (`modeloLlamada` en
  `_telefono`, viaja con cada turno, y `datos.enviar` lo usa con `modelo`).
- **Íconos:** el subgrupo Voice de Channels lleva la onda de Settings › Voice
  (Channels sigue con las ondas), y el tubo de colgar es el mismo de llamar
  girado hacia abajo, con su trazo (el de antes parecía una mancha).
- Pruebas: en el humo, el selector en Calls y una llamada que contesta con el
  modelo elegido y vuelve al del agente con «».

## BlackCode 1.31.0 (2026-11-29): llamar desde el celu

Lo que necesita BlackCode Mobile para su botón de llamar (pedido de Fran: «no
hay forma remota de iniciar la llamada… está desaprovechando la herramienta
más potente»).

- **Dos rutas nuevas en el puente del celu:** `POST /api/call/start` (con el
  agente) y `POST /api/call/end`. La PC le da al celu la URL firmada de
  ElevenLabs (la llave no sale de la PC) y le abre la sesión del endpoint con
  su clave de un solo uso; el audio va DIRECTO del celu a ElevenLabs.
- **Mientras dura, es una llamada como la de la PC:** la voz de la PC queda en
  pausa, y la PC no deja llamar («There is a call on the phone right now»), ni
  el celu mientras llama la PC. Si el celu se va sin avisar, se cierra sola a
  los 12 minutos (el agente corta a los 10).
- `main/llamada.cjs` separa el pedido de la URL firmada (`urlFirmada`) para
  usarlo de los dos lados. El estado del celu dice qué agentes se pueden llamar
  (`llamable`).
- Pruebas: en el bloque `<llamada>` del humo, la llamada del celu de punta a
  punta por `renderer/movil.js` (sin celular avisa; con celular da la URL y la
  sesión, pausa la voz, bloquea la PC, la sesión atiende el endpoint, y al
  cortar todo vuelve).

## BlackCode 1.30.0 (2026-11-29): las llamadas, separadas de la voz

Lo que pidió Fran después de probar la llamada («hay que encontrar una forma de
separar BIEN las funciones de los mensajes de voz de lo que son las llamadas»).
Lo visual lo eligió en `Documents\BlackCode-mockups\llamada-ui.html`.

- **Llamada y voz nunca a la vez.** Al empezar una llamada, la voz entera queda
  en pausa: el Echo se desconecta, el micrófono de la PC y su palabra clave se
  cierran (`voz.enLlamada`), y vuelven solos al cortar. Voice lo dice: «Paused
  during a call».
- **En la llamada no hay palabra clave ni frase de cierre.** «Gracias, Zac» le
  llega al agente como cualquier cosa; cortar lo decide él con la tool nueva
  `hang_up` (solo existe en un turno de una llamada, no está en ningún grupo), y
  BlackCode le pide a ElevenLabs su `end_call` al terminar el turno.
- **Se llama al agente activo,** con su propio agente de ElevenLabs: un campo
  nuevo en el formulario de cada agente («ElevenLabs agent (calls)»). El que no
  tiene uno no se puede llamar: el botón se ve apagado, su tooltip lo dice y al
  tocarlo avisa («… can’t take calls right now»). El id que se guardaba en
  Settings pasa solo al agente de la voz.
- **Ctrl+Alt+C** llama y corta desde cualquier lado. **La voz pasa a Ctrl+Alt+V**
  (era Ctrl+Alt+Z).
- **La pastilla de la llamada** en el medio de la titlebar, propia (la isla es
  de la voz): barritas que se mueven cuando habla el agente, su nombre, el
  tiempo y un botón rojo para cortar.
- **Settings › Calls,** su propia pestaña, separada de Voice e Integrations.
- **Channels con subgrupos** Voice, Telegram y Calls, plegables, cada uno con su
  ícono.
- **La bandeja ya no cambia nunca:** se sacó el punto rojo (también el de la
  webcam), sus íconos y su cableado.
- **La conexión no se queda «on» si el aviso de cierre no llega:** un vigía la
  da por cerrada si queda cerrándose más de 3 s. Salió de un defecto del
  ElevenLabs de mentira (contestaba el cierre con otro cierre, y el WebSocket de
  Node no avisaba nunca); el de mentira quedó arreglado y el defecto se puede
  prender a propósito (`cierreDoble`) para probar el vigía.
- Pruebas: los tests de la llamada y del endpoint al día (42 y 45), el de la
  bandeja sin punto rojo, y el bloque `<llamada>` del humo reescrito (la pestaña,
  el agente sin celular, el activo con el suyo, la pastilla, la voz en pausa,
  Channels › Calls, hang_up, Ctrl+Alt+C y el botón rojo). El vigía se probó en
  la app con el cierre doble prendido.

## BlackCode 1.29.1 (2026-11-29)

Lo que salió de que Fran probara la 1.29.0:

- **El anillo de carga de «Reload voices»** (ElevenLabs y Fish Audio, en
  Settings › Voice) iba en el renglón del estado, que no tiene esquinas
  redondeadas: la luz dibujaba un rectángulo y la caja que se pliega le cortaba
  un lado (Fran: «se ve raro»). Ahora va en el botón, y la caja le deja aire al
  resplandor (`--dm-aro`).
- **Funnel sin habilitar en el tailnet:** `tailscale funnel` no falla, muestra
  un link para habilitarlo y se queda esperando, y la tarjeta decía solo
  «Command failed». Ahora `funnel.cjs` corre `tailscale` con `spawn`, corta
  apenas aparece el link y la tarjeta lo muestra.
- **El 403 al llamar** dice el porqué que da ElevenLabs (y, si no da ninguno,
  que la llave puede ser de otra cuenta que el agente). Con Fran pasó eso: la
  llave era de otro workspace que el del agente.
- Pruebas: 6 más en `test-blackcode-llamada.mjs` (el 403 con su motivo, la
  frase con el link, y que un `tailscale` que espera se corte al ver el link).

## BlackCode 1.29.0 (2026-11-29): la llamada de voz con ElevenLabs

Hablarle en voz alta a Zac con un agente de ElevenLabs Agents, que pone el
oído y la voz, mientras el cerebro sigue siendo el de BlackCode (pedido de
Fran, que probó los agentes de Fish y de ElevenLabs y se quedó con
ElevenLabs). El diseño, con las decisiones de Fran, está en
`Documents\BlackCode-mockups\zac-telefono.md`. Van juntas las etapas 1 y 2.

### Etapa 2: la llamada desde BlackCode

- **Por WebSocket desde el proceso principal** (`main/llamada.cjs`, elegido
  por Fran: «WebSocket propio»), en vez del SDK de ElevenLabs en la interfaz.
  No baja nada (el SDK trae LiveKit, unos 21 MB, y pide un empaquetador) y la
  CSP de la interfaz no se toca. Pide la URL firmada con la llave de
  ElevenLabs de Providers (el agente es privado), manda primero la sesión y su
  clave en `custom_llm_extra_body`, contesta los `ping`, y el audio va y
  viene en PCM a 16 kHz. Una interrupción calla lo que sonaba.
- **El botón de llamar en la cabecera del chat** (`renderer/llamada.js`),
  primero del grupo de la derecha, con el ícono del teléfono: llama al agente
  de Settings › Voice y corta; prendido mientras dura. El micrófono se abre con
  el clic, con el cancelador de eco (la voz suena en la misma página, por
  `habla.js`), y va de a 100 ms con el worklet de la webcam. Mientras dura la
  llamada, el Echo y la webcam no le mandan frases al agente y la bandeja
  lleva el punto rojo. Al cortar, un aviso.
- **La tarjeta «Voice call» en Settings › Integrations:** prender el endpoint
  (crea la llave si no hay), el id del agente de ElevenLabs (se valida que
  empiece con `agent_`), Funnel, y «Copy key» / «Copy address» / «New key».
  La llave va al portapapeles desde el proceso principal y nunca llega a la
  interfaz.
- **Funnel** (`main/funnel.cjs`): comparte SOLO la ruta `/eleven` hacia
  127.0.0.1:3840 con `tailscale funnel --bg --set-path`, y la apaga igual; lo
  demás que haya compartido queda como está. Si el tailnet no tiene Funnel o
  HTTPS permitidos, lo dice (eso se habilita en la consola de Tailscale). La
  dirección para ElevenLabs es `https://<equipo>.ts.net/eleven/v1`, y el
  endpoint atiende también esa ruta tal cual.
- Pruebas: `tools/test-blackcode-llamada.mjs` (34, de punta a punta contra un
  ElevenLabs de mentira, `main/llamada-simulado.cjs`, que hace de su API y de
  su WebSocket y le pide las respuestas al endpoint de verdad; probadas al
  revés rompiendo el cuerpo extra, el pong y la interrupción) y el bloque
  `<llamada>` del humo (la tarjeta, Funnel con un Tailscale de mentira con y
  sin permiso, una llamada entera desde el botón; probado al revés sacando el
  punto rojo de la bandeja). Escenas de capturas `llamada-ajustes` y
  `llamada-boton`.

### Etapa 1: el endpoint de custom LLM

- **`main/telefono.cjs`: el endpoint de «custom LLM».** Habla el formato de
  OpenAI Chat Completions por SSE, como pide ElevenLabs. Escucha SOLO en
  127.0.0.1:3840 (nunca en el puerto del celu) y viene apagado (`_telefono`,
  documento reservado). Atiende `/eleven/v1/chat/completions` y
  `/eleven/chat/completions` (la doc no aclara si ElevenLabs le agrega la ruta);
  lo demás da 404.
- **Cada pedido necesita dos cosas:** la llave fija (Bearer, comparada en
  tiempo constante, guardada cifrada) y una sesión que abrió BlackCode, con su
  clave de un solo uso en `elevenlabs_extra_body` (el pedido de ElevenLabs no
  trae el id de la conversación por su cuenta). Sin las dos, dice «Esta línea
  no atiende» y cuelga, sin correr nada.
- **De lo que manda ElevenLabs se toma solo lo último que se dijo.** El turno
  lo arma BlackCode con el chat guardado, en un chat por llamada en Channels
  (`canal: 'telefono'`, «Call · …» en la lista, «Said on a call» en el
  mensaje, con un ícono nuevo de teléfono: decisión mía). El agente es el de
  Settings › Voice, y el turno lleva una nota de llamada (`PHONE_NOTE`).
- **Solo lectura:** un turno de la llamada corre en automático con las tools
  de lectura y sin la pantalla, como una tarea sin «Let it act» (`run.telefono`
  en `motor.cjs`); tampoco agenda, delega, genera imágenes ni usa MCP.
- **La respuesta vuelve de a tramos** mientras el agente escribe
  (`renderer/telefono.js` manda lo nuevo de cada mensaje).
- **Un reintento no corre dos veces** (ElevenLabs hace al menos tres): la
  clave es la conversación más cuántos mensajes del usuario trae; el segundo
  pedido recibe lo mismo que el primero.
- **«Gracias, Zac» no le llega al agente:** se despide y pide `end_call`, la
  tool de colgar que ElevenLabs espera que pida el «modelo».
- **Un corte del otro lado** (le hablaron encima) se avisa después de 1,5 s
  si no vuelve el reintento, o en el acto si llega lo siguiente; la interfaz
  frena el turno si todavía no corrió ninguna tool.
- Pruebas: `tools/test-blackcode-telefono.mjs` (45, contra un ElevenLabs de
  mentira, `main/telefono-simulado.cjs`; probadas al revés rompiendo la
  deduplicación, la clave de la sesión y el respiro) y un bloque nuevo del
  humo (`<telefono>`), más su comprobación en la pasada 2.

## BlackCode 1.28.0 (2026-11-29)

Fish Audio como tercera voz de las respuestas habladas (pedido de Fran:
«agregar como provider a fish audio para los modelos de voz de zac»; ya tenía
una llave de la API).

- **Su llave en Settings › Providers** (`_llave_fishaudio`, cifrada como las
  demás). Se comprueba pidiendo la primera voz de la cuenta
  (`GET /model?self=true`), que no gasta nada.
- **En Settings › Voice, «Voice engine» suma Fish Audio**, con su caja
  plegable como la de ElevenLabs: el estado, «Reload voices», la voz y el
  modelo.
- **Solo las voces propias** («Mis voces» de la cuenta: las que clonó en su
  web), elegido por Fran. La biblioteca de la comunidad no se lista, y la app
  no clona ni sube nada. Una voz que se está entrenando o que falló no aparece.
- **Los modelos:** S2.1 Pro Free de fábrica (elegido por Fran: no cobra, así
  que anda sin saldo en la API), S2.1 Pro y Drama 3. Van escritos en el código
  porque Fish no tiene un pedido que los liste; el modelo viaja en el
  encabezado `model`. La API cobra por el texto, aparte de los créditos de la
  web, y la tarjeta lo dice.
- `main/fishaudio.cjs` tiene la forma de `elevenlabs.cjs`: `POST /v1/tts` con
  `format: 'pcm'` a 24 kHz por streaming, una frase por pedido, callar corta el
  pedido en curso. Los errores van en una frase (sin saldo nombra el modelo
  gratis; 429 es «demasiados pedidos a la vez»).
- Pruebas: `tools/test-blackcode-fishaudio.mjs` (37, contra un Fish Audio de
  mentira, con el paginado y el modelo en el encabezado probados al revés) y
  un bloque nuevo del humo después del de ElevenLabs; lo que viajó lo mira
  `smoke-blackcode.mjs`.

## BlackCode 1.27.0 (2026-11-28)

Los agentes saben cómo habla el usuario (pedido de Fran: que Zac y los demás
entiendan las expresiones que tiene anotadas en Idiolect).

- **El glosario del usuario** (`main/glosario.cjs`): en Settings › General,
  la tarjeta «User glossary» elige un archivo markdown con sus expresiones,
  abreviaturas y apodos. Dice cuántas entradas tiene y cuántos tokens suma
  por turno. BlackCode no lo escribe: lo relee cuando cambia (tamaño o
  fecha), así que algo anotado llega solo al turno siguiente.
- **Va en el system, entero**, debajo de las instrucciones del agente. Fran
  eligió esto contra una skill o una tool para buscar: un modelo no consulta
  lo que no sabe que no entiende. Cambia solo cuando el usuario anota algo,
  así que casi no rompe el caché. Llega igual por el chat, la voz, Telegram,
  el celu, las tareas programadas y los subagentes (heredan el del padre), y
  también a un modelo sin tools, con las instrucciones.
- **Un interruptor por agente**, «Knows how the user talks», prendido de
  fábrica en todos (también en los que ya existían).
- La interfaz no dice nada del contenido ni de quién es: solo la ruta y
  cuánto pesa.
- Pruebas: `tools/test-blackcode-glosario.mjs` y el bloque 11m-bis del humo.

## Núcleo 0.22.0 · classic 0.7.0 · Rad 0.15.0 (2026-11-28)

Inter y Roboto Mono pasan a ser las fuentes de Rad (pedido de Fran: «quiero
setear como fuentes predeterminadas y principales Inter y Roboto Mono, igual
que BlackCode»; eligió que valgan para todo Rad y que Classic tome también
los tamaños de BlackCode).

- **El núcleo las pone de fábrica** (`DEFAULT_FONTS` en `main/index.cjs`):
  Inter en `ui` y `display`, Roboto Mono en `mono`, con cualquier piel. Lo
  que nombre la app en `rad.start({ fonts })` le gana rol por rol; `false`
  en un rol lo deja con la fuente de la piel, y `fonts: false` deja las tres
  de la piel. Antes, sin `fonts`, iban las de la piel.
- **Sin repetir:** si la pila de la piel ya empieza con la fuente elegida,
  `boot.js` la deja como está (no queda `'Inter', 'Inter', …`).
- **Classic** lista Inter y Roboto Mono primero (Segoe UI y Cascadia Mono
  quedan de reserva), las carga en su `index.css` para andar sola con
  `fonts: false`, y toma los tamaños y el peso que Fran eligió para Inter en
  el typo lab de BlackCode: XS 11,5 · S 12,5 · L 14 y peso fuerte 550 (M 13
  y XL 20 quedan).
- `verify-skins` acepta pesos de 1 a 1000 (las fuentes variables tienen
  intermedios, como 550).
- **El humo de la vitrina:** la primera pasada comprueba las de fábrica en
  cada piel (pila, una sola vez adelante, cargadas al entrar, el cuerpo en
  Inter y la titlebar en Roboto Mono); la segunda elige `cascadia-mono` y
  comprueba que le gana a la de fábrica sin tocar la interfaz.
- BlackCode ya las pedía a mano: no cambia.

## BlackCode 1.26.2 (2026-11-28)

Íconos nuevos en Notes, elegidos por Fran en su maqueta
(`Documents\blackcode-icons\notes-icons.html`).

- **La pestaña Notes** lleva el cuaderno con espiral (N1) en vez de la
  hoja, que sigue en los archivos adjuntos del chat.
- **El grupo Unfiled** (las notas sin carpeta) lleva las hojas sueltas
  desparramadas (U3) en vez de la carpeta. En la maqueta la hoja de
  adelante tapaba a la de atrás con un relleno del color del fondo; sobre
  el vidrio ese relleno se vería, así que a la de atrás se la recorta con
  una máscara.

## BlackCode 1.26.1 (2026-11-28)

- **El pulgar de la conversación se va y vuelve más rápido** al cerrar un
  panel (navegador, canvas, terminal): 90 ms para irse y 60 para volver,
  en vez de 230 y 140. Fran probó dos variantes en dev y eligió esta.

## BlackCode 1.26.0 (2026-11-28)

Transcribir con ElevenLabs Scribe (pedido de Fran: «quiero probar a scribe
v3»). Whisper sigue siendo lo de fábrica.

- **Voice › Speech to text** tiene un select «Transcribe with»: Whisper (this
  PC) o ElevenLabs Scribe, con su caja plegable como los motores de la voz.
  Vale para todo lo que se transcribe: el Atom Echo, el micrófono de la PC y
  los audios de Telegram. Scribe usa la llave de ElevenLabs de Providers y
  gasta créditos por frase; el modelo se elige (Scribe v3 de fábrica, o v2).
- `main/scribe.cjs` manda el PCM de la frase tal cual
  (`file_format=pcm_s16le_16`), el idioma de Voice y los nombres de los
  agentes como `keyterms`, para que los escriba bien.
- Con Scribe elegido, Whisper no se queda cargado y suelta la placa; vuelve a
  cargar al elegirlo de nuevo si el Echo o el micrófono están escuchando.
- La nota que le llega al agente de un audio de Telegram ya no dice
  «transcribed by Whisper», sino que se transcribió solo.
- Un error 422 de ElevenLabs (una lista de validaciones) ahora se lee con su
  mensaje.

## BlackCode 1.25.0 (2026-11-28)

Saber cuándo te escucha la conversación por el micrófono de la PC y cuándo
se cerró (pedido de Fran: con la webcam lo oye desde la otra punta del
cuarto, pero no se daba cuenta de cuándo escuchaba ni de cuándo «gracias,
Zac» cerraba el micrófono). Las tres señales las eligió en su maqueta
(`Documents\BlackCode-mockups\voz-senales.html`).

- **Un sonido al abrir y otro al cerrar** («Gotas»: dos notas que suben y
  dos que bajan), para oírlo desde lejos o con la app en la bandeja. Suena
  al abrirse con «okay zac» o Ctrl+Alt+Z y al cerrarse con «gracias, Zac»,
  a los 30 s sin hablar o con el atajo (el mismo para los tres). Cuando el
  micrófono se reabre después de cada respuesta no suena nada, ni al apagar
  la voz desde Settings. Lo genera Web Audio en la misma página que dice la
  voz de Zac: el cancelador de eco lo saca de lo que oye el micrófono.
- **La isla**: una pastilla en el medio de la titlebar mientras dura la
  conversación, con el micrófono, cinco barritas que siguen el volumen de
  lo que oye (un analizador sobre la misma captura) y en qué anda:
  Listening, Transcribing, Thinking, Speaking. Entra y sale fundiéndose; el
  texto se releva en orden y la pastilla no cambia de ancho. En la maqueta
  iba arriba de la conversación; ahí tapaba la cabecera y un título largo,
  así que va en la titlebar, que en el medio siempre está vacía, del alto
  de la pestaña activa. La barra de abajo ya no repite «Listening…» con el
  micrófono de la PC (con el Echo sigue igual).
- **Punto rojo en el ícono de la bandeja** mientras la conversación está
  abierta (`tray-rec.ico` y `tray-dark-rec.ico`, horneados por
  `scripts/icon.mjs`; un aro transparente lo separa del dibujo, que va
  entero). `icon-kit.mjs` suma capas que borran (`erase`).
- En el humo los sonidos se cuentan y no suenan; se miden la entrada y la
  salida de la isla cuadro por cuadro, su lugar entre las pestañas y los
  botones, y el ícono de la bandeja (`bandeja:icono`, solo en el humo).
  Probado al revés: sin sonido, sin fundido o sin punto, el humo falla.

## BlackCode 1.24.1 (2026-11-28)

- **Una negrita de un solo carácter se comía hasta la siguiente.** Fran lo
  vio varias veces en Zac: «la **2** o la **3**» salía «la <b>2** o la
  **3</b>», y parecía una manía del modelo. Era el markdown: en la regex de
  `**`, `__` y `~~` el resto opcional iba con `?` (codicioso), y ante un
  solo carácter prefería estirarse hasta el próximo cierre. Ahora va con
  `??`. El celu usa el mismo `markdown.js`: le llega en su próxima
  compilación. Telegram no tenía el problema (su regex no deja pasar
  asteriscos adentro). El humo lo prueba con negrita, tachado y `__`.
- **El ícono de `fetch` es el eslabón de la cadena** en diagonal (el `link`
  de Feather), elegido por Fran en su maqueta: la flecha contra la barra de
  NeonCode se leía como Tab, no como «traer una URL».

## BlackCode 1.24.0 (2026-11-28)

Hablarle a un agente con un micrófono de la PC, en modo conversación
(pedido de Fran: «una conversación más larga y fluida con Zac»; con su
webcam Redragon). Lo probó en dev: «está tremendo… anda re bien y la cámara
escucha desde más lejos».

- **Settings › Voice: «Listen with»** el Atom Echo o un micrófono de la PC,
  **nunca los dos**: elegir uno desconecta el otro. Con el Echo todo sigue
  igual (palabra clave y una frase).
- **Con el micrófono de la PC es una conversación.** «okay zac» o
  **Ctrl+Alt+Z** (global, también con la app en la bandeja) la abren; después
  de cada respuesta, cuando terminó de sonar, el micrófono vuelve a escuchar
  solo, sin palabra clave. Se cierra diciendo **«gracias, Zac»** (la eligió
  él: «chau y listo quedan medio mal»; eso no le llega al agente), con **30 s sin hablar** o con el atajo.
  Mientras el agente habla no se toman frases, solo la palabra clave, que lo
  calla.
- **La palabra clave en la PC** es el mismo modelo de microWakeWord del Echo
  (el .json que se elige en Settings, con su .tflite al lado), corriendo en
  el Python de Whisper con `pymicro-wakeword` (`motor/palabra_motor.py`,
  `main/palabra.cjs`): unos 20 ms de CPU por cada 3 s de audio.
- **La captura** (`renderer/micro.js`, `micro-worklet.js`): el micrófono
  queda abierto con el cancelador de eco de Chromium, a 16 kHz, y va al
  proceso principal de a 100 ms. La conversación es `main/micro.cjs`.
- **Dos cosas que salieron de probarlo con la webcam de verdad** (frases con
  la voz de Windows por los parlantes): el detector avisa unos 400 ms tarde,
  ya por la mitad de lo que se pide, así que la frase arranca con el último
  segundo y medio de audio (lo que entra de la palabra lo saca el mismo filtro
  del Echo); y el ruido del cuarto se mide todo el tiempo, porque la frase se
  abre mientras se sigue hablando y el corte tomaba la voz por ruido. A
  Whisper se le pasa la frase de cierre como pista (la primera que se
  probó, «Chau Zac», salía «Chilsec»).
- `tools/test-blackcode-micro.mjs` (60 comprobaciones, cada arreglo probado
  al revés) y su parte en el humo, que **no abre el micrófono de verdad**.
  Control nivel 2 verde (tests, dos pasadas del humo y modo real).

## BlackCode 1.23.0 (2026-11-27)

«New chat» ya no llena la lista de chats vacíos (pedido de Fran, con un
video: cada vez que tocaba «New chat» desde otro chat quedaba un «New chat»
más en la columna, aunque no mandara nada).

- **«New chat» abre un borrador**: la conversación en blanco con el campo
  para escribir, pero sin fila en la lista. El chat entra a la lista, elegido,
  recién con el primer mensaje. Tocar «New chat» estando en un borrador no
  abre otro.
- **Salir de un borrador sin mandar nada lo descarta**, de la lista y del
  disco. El de otro agente queda guardado sin verse: al volver a ese agente,
  sigue ahí. Al abrir la app se van los que quedaron de la sesión anterior y
  los «New chat» vacíos de antes. Antes de borrar uno, se mira su documento:
  si tiene mensajes, no se borra (se le corrige la cuenta).
- Un chat de canal (voz, Telegram) nunca es borrador. El celu tampoco ve los
  borradores en su lista.
- El humo comprueba el borrador fuera de la lista, que entra con el primer
  mensaje, que al salir se descarta (también su documento) y que «New chat»
  no apila otro. Control nivel 2 verde (tests, dos pasadas del humo y modo real).

## BlackCode 1.22.1 (2026-11-27) · núcleo 0.21.4

Dos fantasmas al pasar entre Notes y Memory, que Fran grabó en video y
probó arreglados en dev («los dos solucionados»).

- **«New note» reaparecía un instante después de irse Notes, y al volver
  entraba tarde y de golpe.** La fila de arriba de la lista (la de «New
  note», y la de «New chat», que es la misma regla) se prendía con la
  `visibility` demorada, pensada para el relevo con la barra de la
  selección; pero la demora valía también cuando la vista entera se ocultaba
  o se mostraba. Ahora la que se ve se prende sin demora (la demora queda en
  la opacidad) y la fila sigue a su vista en el mismo cuadro. Ojo: las
  capturas por CDP no mostraban el fantasma, aunque la `visibility` medida lo
  confirmaba.
- **La línea del canto cruzaba por encima de las hojas de Memory a Notes**
  (núcleo y glass). El canto del escenario va encima de todo (`::after`,
  z 2000) y se esfumaba «a la par» del cambio, dibujado sobre las hojas de la
  otra vista: por la esquina y por el aire entre los paneles. Ahora el router
  marca el cambio de forma (`data-rad-sheets-swap`, de una vista de hojas a
  una común o al revés) hasta que la que se va termina de irse, y glass le
  pasa el canto a la vista común mientras dura: se funde con ella, y al
  terminar vuelve al escenario en el mismo cuadro.
- El humo de las hojas mide las dos cosas cuadro por cuadro en los dos
  sentidos (y falla con cada arreglo deshecho).

## BlackCode 1.22.0 (2026-11-27)

Un lote de cinco cosas que Fran fue encontrando y probó en dev («impecable
todo»).

- **Clic derecho en Notes.** En una nota: *Edit*, *Pin*/*Unpin*, *Move to a
  folder…* y *Delete*, sobre ESA nota y no sobre la abierta (las acciones de
  la cabecera pasaron a tomar el id de la nota). El menú del núcleo no tiene
  submenús: *Move to a folder…* abre las carpetas en el mismo punto. En una
  carpeta, lo mismo que el botón de los tres puntos, que se queda («que estén
  ambos»). «Unfiled» no tiene menú, y seleccionando, el clic derecho en una
  nota no abre nada.
- **Las carpetas de Notes sin contador** de notas («no son necesarios»).
- **Borrar una carpeta se lleva sus notas**, para siempre como el borrado
  del usuario (antes quedaban sueltas). El aviso dice cuántas se van; si la
  abierta estaba adentro, la hoja se cierra y lo pendiente no se guarda; una
  nueva sin guardar queda suelta. En el store, `deleteFolder(id, { conNotas })`
  (sin la opción sigue como en NeonCode); el test lo prueba, y falla con la
  opción apagada.
- **La scrollbar de la conversación ya no queda flotando al cerrar un panel**
  (navegador, canvas, terminal). El hueco del panel se suelta recién cuando
  el panel terminó de irse, y hasta ahí la conversación sigue angosta: su
  pulgar quedaba solo en el medio. Ahora se funde con el panel y vuelve a
  entrar en su lugar; al abrir, entra fundiéndose en el lugar nuevo. El
  pulgar es un pseudo-elemento y no acepta transiciones, pero toma el valor
  andando de su dueño: `--dm-pulgar`, registrada con `@property`.
- **Una respuesta frenada antes de escribir nada ya no deja el nombre del
  agente colgando.** Un tramo vacío abre el turno solo si debajo vienen sus
  tools; si no, el nombre pasa al tramo siguiente. Y el tramo se pliega en
  vez de irse de golpe, con WAAPI y medidas en píxeles: `interpolate-size`
  en Chromium 152 deja el alto en `auto` hasta el final y salta.
- El humo comprueba todo lo anterior.

## BlackCode 1.21.2 (2026-11-27) · núcleo 0.21.3

Dos arreglos estéticos que pidió Fran.

- **El formulario del agente scrollea con esfumado, como Settings.** Antes
  scrolleaba el modal entero (el título y los botones se iban con el
  formulario) y lo recortado se cortaba en seco. Ahora el modal no
  scrollea: «New agent» y los botones quedan quietos, y el cuerpo es un
  `rad-scroll` del núcleo, que esfuma arriba y abajo lo que recorta. El
  cuerpo va de borde a borde (la scrollbar sigue contra el canto) y el
  esfumado ocupa el lugar del gap: el aire hasta los botones es el de antes;
  bajo el título, 12 px más.
- **La esquina del panel ya no se pone en punta al pasar de Memory a Notes**
  (núcleo). Notes es una vista de hojas: al ir a ella el escenario deja de
  recortar en el acto (para que la sombra de las hojas no se corte), y
  Memory, que se iba esfumando, mostraba sus esquinas cuadradas unos 130 ms.
  Medido por CDP sobre el píxel de la esquina: subía de 41 a 58–60 durante
  ese rato; ahora queda en 39–41. Cada `.rad-view` lleva
  `border-radius: inherit` (las esquinas del escenario).
- El humo comprueba las dos cosas (y las dos comprobaciones fallan sin el
  arreglo).

## BlackCode 1.21.1 (2026-11-27)

**En Telegram, la negrita de un agente salía en cursiva.** Fran lo vio
probando el puente con su bot: Zac escribía la negrita como se escribe en
Telegram (`*así*`), y en markdown común un asterisco solo es cursiva, que es
lo que BlackCode convierte. La nota que acompaña a un turno de Telegram ahora
le pide markdown común, con la negrita de dos asteriscos, y le aclara que las
imágenes de `run_code` (gráficos, moléculas) también le llegan al celu: Zac
no estaba seguro. El test de Telegram lo comprueba (y falla con la nota de
antes).

## BlackCode 1.21.0 (2026-11-27)

**Telegram: hablarle a un agente desde Telegram, con un bot propio.** Fran lo
pidió para hablar con Zac desde el celu, y eligió las cuatro recomendadas:
solo su cuenta, un chat que sigue hasta /new, los permisos con botones y,
además del texto, fotos, audios con Whisper y respuesta en audio.

- `main/telegram.cjs`: BlackCode le pregunta a Telegram por los mensajes del
  bot (getUpdates con espera larga), desde esta PC: sin servidor ni puerto
  abierto, así que el bot contesta mientras BlackCode está abierta (en la
  bandeja alcanza). El token se comprueba con Telegram al guardarlo, va
  cifrado en `_telegram` y no vuelve a la interfaz.
- **Solo la cuenta vinculada.** Hasta vincular, el bot solo dice cómo
  hacerlo; quien le escribió aparece en Settings › Integrations › Telegram
  con «This is me». Ya vinculado, a cualquier otro no le contesta nada, y lo
  suyo ni llega a la interfaz. Los grupos se ignoran.
- **Un chat que sigue.** Lo que llega va al chat de Telegram del agente
  elegido (`canal: 'telegram'`), en el grupo Channels con «Telegram ·» y la
  fecha; cada mensaje dice «Sent from Telegram» con un avión de papel (ícono
  nuevo, `avion`). /new arranca otro chat, /stop frena la respuesta, /help.
  `datos.deCanal(c)` reúne los chats de voz y los de Telegram.
- **Los permisos, con botones.** Un turno de Telegram va en manual salvo
  «Let Telegram act» (apagado de fábrica): lo que pide permiso llega como un
  mensaje con Allow / Always in this chat / Deny, y al tocarlo la tarjeta se
  cierra diciendo qué se eligió. Si se contesta en la PC, los botones se van.
- **Fotos, archivos y audios.** Una foto (o una imagen como archivo) entra
  como adjunto, un archivo de texto como los de la PC (hasta 256 KB). Un
  audio se pasa a PCM con ffmpeg (`main/ffmpeg.cjs`) y a texto con el mismo
  Whisper del Atom Echo; la respuesta vuelve como nota de voz (OGG/Opus) con
  la voz elegida en Settings › Voice, con el texto debajo si entra. Se apaga
  con «Answer voice messages with voice». `voz.cjs` suma `oir()` y
  `grabar()`: un turno que se graba no suena por los parlantes.
- La respuesta va en el HTML de Telegram (`main/telegram-formato.cjs`):
  negrita, cursiva, código, bloques de código, enlaces; los títulos en
  negrita y las tablas como texto alineado. Lo largo se parte en varios
  mensajes, y si Telegram rechaza el HTML va en texto plano. Las imágenes
  que dejaron `generate_image` y `run_code` se mandan como fotos.
- El agente sabe que lo leen en Telegram (una nota en las instrucciones), y
  si era un audio, que lo que conteste se va a oír.
- Pruebas: `tools/test-blackcode-telegram.mjs` (84, contra el Telegram de
  mentira de `main/telegram-simulado.cjs`, con ffmpeg de verdad) y una
  sección del humo con el circuito entero; la pasada 2 comprueba que el bot
  vuelve prendido, vinculado y conectado.

## BlackCode 1.20.0 (2026-11-27)

**Whisper queda cargado mientras el Atom Echo está conectado.** Medido en la
3060: en frío tarda unos 14 s, y como se descargaba a los cinco minutos sin
uso, la primera orden después de un rato esperaba unos 10 s de más (la carga
arrancaba con la palabra clave y solo una parte quedaba tapada por lo que se
hablaba). Fran eligió dejarlo siempre cargado.

- `escucha.cjs` acepta `mantener()`: mientras diga que sí, el rato sin uso no
  lo apaga. `voz.cjs` lo ata a «la escucha prendida y el Echo conectado»; si
  el Echo se desconecta, se apaga a lo sumo cinco minutos después.
- El modelo empieza a cargar apenas el Echo conecta (al abrir la app o al
  volver después de un corte), no recién con la palabra clave.
- Al cargar hace un ensayo con un segundo de silencio: la primera frase en la
  placa tardaba 0,9 s y ahora 0,4 (las demás, 0,3).
- Después de cada frase devuelve a la placa la memoria de trabajo
  (`torch.cuda.empty_cache()`): cargado ocupaba ~5 GB y ahora ~3,4, sin
  cambiar lo que tarda.
- Settings › Voice dice que el modelo queda cargado mientras el Echo esté
  conectado, y que carga cuando el Echo conecta.

## BlackCode 1.19.1 (2026-11-27)

**La tool `remember` ya no le dice al agente que su memoria la ven todos.**
Desde la 1.18.0 cada agente tiene la suya, pero la descripción de la tool
seguía diciendo que el recuerdo se sumaba a «the Memory list that every agent
in this app sees». Ahora dice que es SU lista y que ningún otro agente la ve.
El test de la memoria lo comprueba (y falla con el texto de antes).

## BlackCode 1.19.0 (2026-11-27)

**El celu edita los agentes, su memoria y las skills.** Fran: «necesito que
efectivamente sea el lugar donde pueda modificar a mis agentes… si estoy lejos
de la UCX igual pueda cambiarles el modelo, ajustar qué tools usan, modificar
el system prompt… e incluso crear un agente nuevo», y lo mismo con Memory y
Skills: «con todo esto va a ser prácticamente el control remoto de BlackCode».
Esta versión es la mitad de la PC: el puente (`main/movil.cjs` y
`renderer/movil.js`) suma lo que BlackCode Mobile necesita para eso.

- **Agentes:** `GET /api/agents/catalog` (los proveedores con sus modelos,
  los grupos de tools y con cuáles nace uno nuevo), `GET /api/agents/:id`,
  `POST /api/agents` (crear), `POST /api/agents/:id` (guardar),
  `POST /api/agents/:id/move` y `DELETE /api/agents/:id`. Los guarda la
  interfaz con las mismas funciones que el formulario de la PC, revisando lo
  que llega como él: nombre obligatorio y de hasta 40, un proveedor que
  exista, un modelo de su lista (o el que el agente ya tenía aunque haya
  salido de ella), solo tools que existen, y las marcas de un servidor MCP
  apagado se conservan. El último agente no se borra. `/api/state` dice
  además con qué habla cada uno y qué grupos de tools usa de verdad.
- **Memoria:** `GET /api/memory/:agente`, `POST /api/memory/:agente/core`
  (con su base, como la vista: lo que un agente agregó mientras tanto se
  conserva), y agregar, cambiar y borrar recuerdos. Siempre con el agente: la
  de uno nunca se cruza con la de otro.
- **Skills:** leerlas, escribirlas y renombrarlas, apagarlas, borrarlas,
  importar un `.md` (`POST /api/skills/from-md`) y ver, aprobar o descartar
  lo que propone un agente (`/review`, `/approve`, `/discard`).
- **Eventos nuevos para el celu:** `agentes` (cambió un agente, o lo que su
  formulario ofrece: modelos y tools), `memoria` (con el agente) y `skills`.
- Lo que llega del celu viaja con su nombre (`agente`, `recuerdo`, `skill`),
  nunca como `id`, que pisaría el número del pedido (el bug de la 1.12.0).
- Tests: el puente (las rutas nuevas, que `catalog` no se tome por un
  agente, que solo `true` prenda una skill, que mover sea de a un lugar) y
  el humo con los stores de verdad: un agente nace, se edita, se mueve y se
  borra desde el celu y la vista Agents de la PC lo sigue sola; un recuerdo
  no se cruza a otro agente; una skill se escribe, se apaga, se renombra
  (sigue apagada), se importa de un `.md` y se borra.

## BlackCode 1.18.1 (2026-11-27)

**Borrar un agente se lleva todo lo suyo.** Hasta ahora sus chats y sus tareas
se iban con él, pero sus canvas quedaban sueltos en la base y su memoria en su
cajón, sin que nadie los viera. Fran: «que se lleve todo a la tumba».

- **Sus canvas se borran de verdad**, sin pasar por la papelera: los que
  anotan su agente, los de antes de la 1.8.2 que no lo anotaban si su chat
  era de él, y los que ya estaban en la papelera. Un canvas huérfano viejo,
  sin agente ni chat, no es de nadie conocido y queda.
- **Su memoria entera se borra**: su «About you» y su lista. La de los demás
  agentes no se toca, y uno nuevo arranca vacío aunque se llame igual.
- El aviso antes de borrar lo dice: «…with its chats, its canvases and its
  memory».
- **Las tools de un servidor MCP llevan el enchufe de Integrations**, el de
  Settings, en diagonal, en vez del vertical que vino de NeonCode. Va el
  mismo dibujo de `piezas.js`, no una copia. El humo comprueba que la fila
  de una tool de MCP lo lleva.
- **El navegador redondea la página a 8 px, no a 12.** La scrollbar flotante
  de Chromium, ancha (con el mouse encima), va a 1 px del borde con puntas de
  ~5 px, y la curva de 12 le comía las de arriba y de abajo: hasta 47 px de la
  barra según la escala. Con 8 no toca nada a 100 % ni a 150 %, y a 125 %
  apenas el borde suavizado (18 % en 3 px). Medido sobre la barra de verdad
  (Electron 44.10.1, el mismo de Prism, donde Fran lo vio). Y 8 es además el
  radio concéntrico con el panel: 16 de la piel menos los 8 de margen del
  hueco. Cambian juntos `setBorderRadius` de la vista y `.dm-nav-hueco`.
- Lo de agentes borrados antes de esta versión sigue en la base, y el
  respaldo de la memoria de antes de la 1.18 también.
- Tests: `removeByAgent` (los suyos de las cuatro formas, los de otro
  agente y el huérfano sin dueño quedan) y `olvidar` (su cajón se va, el
  otro queda entero, olvidar dos veces no rompe). El humo comprueba que
  borrar un agente se lleva su memoria y no toca la del otro.

## BlackCode 1.18.0 (2026-11-27)

**La memoria es por agente.** Hasta ahora era una sola para toda la app (así
vino de NeonCode, que tenía un único agente): trabajando con Mat en algo de
ciberseguridad le aparecían a Fran recuerdos de Zac, y a Zac los de Mat. Lo
pidió así: «necesito que las memorias sean por agente, puras, sin cruces con
otros».

- **Cada agente tiene su cajón**: su «About you» y su lista. `remember` y
  `recall` trabajan sobre el del agente de la corrida (el del padre en un
  subagente, el de la tarea en una tarea); el bloque del system sale del
  cajón del agente del turno; un agente nuevo arranca vacío. Una corrida sin
  agente no tiene memoria.
- **La vista Memory muestra un agente a la vez**, elegido con un select en la
  cabecera (Fran lo eligió sobre pestañas); arranca en el agente del chat y
  lo sigue cuando se cambia de agente ahí (el select es para mirar otro). Al
  cambiar, lo escrito en las tarjetas se funde por color, cambia y vuelve, en
  orden. Lo pendiente del «About you» del que se deja se guarda antes.
- **Lo que había se reparte solo** la primera vez que la app lee la memoria,
  sin mirar lo que dice ningún recuerdo (Fran pidió que no se leyera): cada
  recuerdo que anotó un agente va al agente del turno con un `remember` que
  empezó más cerca antes de su hora; si dos empatan, no va a ninguno. El
  «About you» y lo agregado a mano van copiados a todos (elección de Fran:
  son sobre él; los recorta después). El documento viejo queda entero de
  respaldo en el mismo archivo, sin que lo vea ningún agente. Probado en seco
  sobre los datos de Fran (solo cuentas): Zac 4, Mat 4, ninguno sin dueño.
- Tests: por agente sin cruces (tools, bloque, buscar, ids, borrar), el
  reparto (turno más cercano, empate, remember fallido, agente borrado) y el
  respaldo. El humo cambia de agente en la vista, mira el relevo en orden y
  que otro agente no reciba la memoria del primero, ni en la vista ni en el
  system.

## BlackCode 1.17.0 (2026-11-26) · @rad/fonts 0.3.0

Lote que pidió Fran, probado por él en la app de dev:

- **La letra es Inter.** La eligió en el typo lab (`npm run typolab`,
  commit 9966476), comparando sobre la app real: Inter en la interfaz y en
  los títulos, XS 11,5 px, S 12,5 px, L 14 px y el peso fuerte en 550 (M y
  XL quedan los de la piel). Inter viaja con Rad, como Roboto Mono: está en
  `@rad/fonts` (variable, con peso y tamaño óptico, normal e itálica,
  convertida a woff2 sin tocar los glifos; trae griego, subíndices y
  flechas), así que no depende de que la PC la tenga instalada. La app la
  pide con `fonts: { ui: 'inter', display: 'inter', mono: 'roboto-mono' }`
  y los tamaños van en `blackcode.css`. El humo mira que la interfaz se pinte
  en Inter cargada desde `/@fonts` y con esos tamaños. Inter dibuja más
  ancho que Segoe: el formulario del agente pasa de 540 a 560 px para que
  «DeepSeek V4.1 Flash 1017 Uncensored» se siga leyendo entero (el humo lo
  agarró por 2 px).
- **Exportar y bajar con bandeja.** Los dos íconos tienen abajo una bandeja
  con un palito a cada costado, como la dibujó Fran, en vez de una sola
  línea. En bajar la flecha sube medio punto para no tocarla con la punta.
- **Sin «no tools».** Una respuesta que no usó tools ya no lo dice debajo
  («casi todo el tiempo no usa tools»): que no aparezca nada lo dice. Cuando
  usa, la cuenta sigue igual. El «no tools» de la barra de estado (el agente
  con las tools apagadas) queda.
- **El visor de imágenes ocupa la ventana entera**, sin esquinas, con la
  misma barra y los mismos botones («me da incomodidad visual que queden
  esos huecos en los laterales»). Tapa la titlebar y le anula el arrastre:
  si no, un clic arriba de la imagen movía la ventana. El humo lo mide.

## BlackCode 1.16.0 (2026-11-26)

**ElevenLabs como segunda voz de las respuestas habladas** (pedido de Fran:
«agregar como provider a elevenlabs… para hacer unas pruebas con los créditos
que tengo»):

- **La llave va en Settings › Providers**, como las de los modelos, con el
  ojito y cifrada (`_llave_elevenlabs`). Se comprueba pidiendo la primera voz
  de la cuenta (`GET /v2/voices?page_size=1`), que no gasta créditos; si la
  llave no puede leer las voces, lo dice y explica qué permiso falta.
- **En Voice › Spoken answers hay un select «Voice engine»:** Qwen3-TTS (esta
  PC, como hasta ahora) o ElevenLabs. Lo de cada motor va en su caja y la del
  que no se usa se pliega, con un relevo en orden (la que se va se apaga y se
  pliega, y recién después se abre la otra).
- **Las voces salen de la cuenta** (las de la biblioteca y las clonadas en su
  web; Fran ya tiene a Zac ahí): BlackCode no crea ni sube nada. El modelo
  arranca en **Flash v2.5** (eligió Fran: el más rápido y el que gasta la
  mitad), y los demás salen de `GET /v1/models` (solo los que hablan).
- **Suena igual que Qwen:** `main/elevenlabs.cjs` tiene la misma forma que
  `habla.cjs` y pide PCM de 16 bits a 24 kHz por streaming
  (`output_format=pcm_24000`), así que el audio va por el mismo camino a la
  interfaz. Una frase por pedido, con `previous_text`/`next_text` para que
  suene de corrido y `language_code` (salvo con Multilingual v2, que no lo
  acepta). La palabra clave y Stop cortan el pedido en curso, y lo que
  faltaba no se pide.
- **Sin gastar créditos en las pruebas:** en modo simulado no sale a
  internet; el humo y `tools/test-blackcode-elevenlabs.mjs` (36
  comprobaciones) hablan con un ElevenLabs de mentira en 127.0.0.1
  (`ELEVENLABS_BASE_URL`). El humo mira el relevo de las cajas cuadro por
  cuadro, y el `.mjs` que el audio se haya pedido con la voz, el modelo y el
  idioma elegidos.

## BlackCode 1.15.0 (2026-11-26)

Ajustes que pidió Fran, probados por él en la app de dev:

- **El ojito de las llaves.** En Settings › Providers (y en las llaves de los
  buscadores, en Tools) el campo tiene un ojo adentro, a la derecha, como el
  de NeonCode. Con el campo vacío trae la llave guardada y la muestra en mono
  para copiarla; con algo pegado, solo lo destapa. Se vuelve a tapar al
  tocarlo, al cambiar de pestaña y al cerrar Settings; sin llave ni nada
  pegado queda apagado. Entre puntitos y letras el texto se funde por color:
  sale en `base` acelerando y entra en `slow` frenando (con `fast` las dos
  mitades se sentía brusco). Fran eligió esto entre tres opciones (las otras:
  sumar un «Copy key», o solo «Copy key» sin mostrarla): la llave en claro
  ahora llega a la interfaz, pero solo con el ojito (`llave:ver`); nunca va a
  un agente ni a una tool.
- **El tacho de Channels ya no queda pegado.** Se veía con cualquier foco
  adentro de la fila, también el que deja un clic (en la cabeza, o en el
  tacho al volver del confirm). Ahora: el puntero encima o el foco de
  teclado (`:has(:focus-visible)`).
- **«Jump to latest» con foco de teclado brilla** en vez de llevar el anillo
  (el brillo de NeonCode, del color del foco: blanco en la piel mono).
- **All canvases con menos aire arriba del Close:** se sumaban el esfumado
  de la lista, el gap del modal y el margen del pie (48 px); se fue el
  margen y quedan 36. Vale también para el historial del navegador.
- En el humo: el tacho según el foco, el brillo, el aire del pie y el ojito
  (mostrar, tapar, lo pegado, pestaña, cierre, apagado sin llave).

## BlackCode 1.14.1 (2026-11-26) · núcleo 0.21.2

Ajustes que pidió Fran, probados por él en la app de dev:

- **La terminal, a 11 px** (eligió 11 sobre 12). A 13, en el panel de 560 px
  como mucho, entraban unas 56 columnas y la tabla de un `ls` de PowerShell
  partía los nombres letra por letra.
- **Su barra, del ancho de las demás.** xterm toma el ancho de la barra de
  `overviewRuler.width` (de fábrica, 14 px: el pulgar quedaba de 9, casi el
  doble que las otras); ahora usa `--rad-scroll-size`. Con eso xterm también
  arma su regla de marcas, que dejaba una raya clara al costado: no se dibuja.
- **Núcleo: el modal devuelve el foco sin el anillo si se abrió con el
  puntero.** Al renombrar un chat y cerrar con Enter, la fila quedaba con el
  anillo de foco (cerrar con una tecla dejaba a Chromium en modo teclado).
  Ahora el modal recuerda con qué se abrió: con el puntero, `focus({
  focusVisible: false })`; con el teclado, el anillo vuelve como siempre.
  Probado con mouse y teclas de verdad por CDP (al revés incluido), y en el
  humo de la vitrina se mira con qué opciones vuelve el foco.
- **El enchufe de Integrations, con el cable más largo** (4 en vez de 2: casi
  no se veía), centrado sin correrlo.

## BlackCode 1.14.0 (2026-11-26)

- **Las notas, desde el celu.** El puente suma `GET /api/notes`, `POST
  /api/notes` (crear), `POST /api/notes/:id` (guardar), `/pin`, `/folder` y
  `DELETE /api/notes/:id`, que la interfaz resuelve con los mismos canales de
  la vista Notes. En BlackCode Mobile: la lista con carpetas plegables,
  búsqueda y selección para borrar varias, y la nota que se lee dibujada y se
  edita como texto, guardándose sola. Crear, renombrar y borrar carpetas
  queda en la PC (Fran eligió ese alcance); desde el celu se mueve una nota a
  una carpeta que ya existe.
- El store de notas contesta que sí aunque la nota no exista: el puente se
  fija antes y da 404, y una carpeta que no existe también.
- Lo que cambia en un lado se ve en el otro: lo que escribe el celu le llega
  a la vista Notes de la PC como lo que escribe un agente (si hay texto sin
  guardar, no se pisa ninguna versión), y lo que se escribe en la PC (o un
  agente) se les avisa a los celus con el evento `notas`.
- Test del puente (60, las rutas nuevas probadas al revés) y su parte en el
  humo, con el store de verdad y la vista de la PC abierta.

## BlackCode 1.13.4 (2026-11-26)

- **Arreglado: en Settings se veía un select de otra pestaña.** El modelo de
  los subagentes (pestaña Tools) flotaba encima de las demás pestañas (Fran
  lo vio sobre la tarjeta del celu en Integrations). Las pestañas y las
  vistas se ocultan con `visibility: hidden`, y un hijo con `visibility:
  visible` propio le gana al padre. Lo que se prende adentro (los selects
  que se turnan, el «New chat», la barra de Notes, los paneles del chat) va
  ahora con `visibility: inherit`. Había dos fugas más del mismo tipo, sin
  ver: el «New chat» y la barra de Notes seguían a la vista con su vista
  oculta, tapados por la de encima.
- La sección `<fugas>` del humo recorre todas las vistas y las pestañas de
  Settings y busca algo de una oculta que se vea (probada al revés).

## BlackCode 1.13.3 (2026-11-26)

- **Borrar chats desde el celu.** El puente suma `DELETE /api/chats/:id`, que
  la interfaz resuelve como el tacho de la PC (`datos.borrarChat`): el chat
  se va en los dos lados. En BlackCode Mobile se seleccionan en el cajón,
  como en la PC (pedido de Fran: en el celu no había cómo borrarlos).
- Test del puente (49, la ruta probada al revés) y su parte en el humo.

## BlackCode 1.13.2 (2026-11-26)

- **Ctrl+Alt+B muestra o esconde BlackCode desde cualquier lado** (pedido de
  Fran, enseguida como toggle): al frente y con el foco la esconde en la
  bandeja (con la bandeja apagada, la minimiza); escondida, minimizada o
  detrás de otra ventana, la trae al frente como el ícono de la bandeja. Es
  un atajo global (`main/atajo.cjs`, sin Electron adentro): si otro programa
  lo tiene tomado BlackCode sigue igual, sin atajo, y Settings › General lo
  menciona solo si quedó registrado. Se suelta al cerrar. En el humo no se
  registra (no le roba el atajo a Fran mientras corre).
- Test con node pelado (16 comprobaciones, el toggle de ida y vuelta,
  probado al revés) y su parte en el humo de la bandeja.

## BlackCode 1.13.1 (2026-11-26) · núcleo 0.21.1

- **Notes: seleccionar y borrar varias**, como la lista de chats (pedido de
  Fran): la casilla al lado de la búsqueda entra a seleccionar, los botones
  de arriba dejan su lugar a la barra (Select all, cuántas, borrar, salir) y
  cada nota muestra su casilla; la nota se corre con transform y su fecha se
  apaga. Select all marca lo que se ve (con la búsqueda y fuera de las
  carpetas plegadas). Borrar es definitivo, como el de una nota (Notes no
  tiene papelera), y lo dice. Las carpetas no se seleccionan.
- **La lista de chats y la de notas se esfuman también abajo**, y la pista
  de la scrollbar se separa de las puntas lo mismo, así la curva de la hoja
  no le corta el pulgar.
- **Núcleo 0.21.1: sin la raya al pie de la hendidura.** Con una vista de
  hojas el escenario ya no recorta (cada hoja recorta lo suyo): la sombra de
  las dos hojas, que se suma en el aire del medio, se cortaba en seco en el
  borde de abajo del escenario y dejaba una línea recta. Ahora sigue de
  largo y se desvanece, como la del escenario.
- El humo mide las tres cosas (probado al revés).

## BlackCode 1.13.0 (2026-11-26) · núcleo 0.21.0

- **Chat y Notes en dos hojas sueltas**, como en Verba (pedido de Fran): el
  lado y la conversación (o la lista y la nota) son dos paneles flotantes
  con aire entre ellos, el mismo `space-2` que separa el escenario del borde
  de la ventana. La línea que separaba el lado se fue: separa el aire.
- **Núcleo 0.21.0: vistas de hojas.** Una vista con `sheets: true` se reparte
  en hojas `.rad-sheet` (el reparto es de la app). El router marca la vista
  y, mientras está activa, el escenario. Las hojas recortan lo de adentro
  como el escenario y llevan el canto en `::after`.
- **Pieles:** glass (y mono, que la hereda) pinta la vista de hojas como el
  telón, corrido igual que el escenario, así el aire se ve como el fondo de
  la ventana y la vista sigue tapando para el fundido; cada hoja lleva el
  velo, el brillo, el canto y `--skin-sheet-shadow` (glass 0.2.0). El
  escenario funde su canto y su sombra a la par del cambio de vista (la
  sombra a transparente con la misma forma, para que interpole). Classic
  0.6.0: la vista del color de la ventana y cada hoja del escenario.
- El humo mide el aire, el telón en el aire, el canto de las hojas y el
  fundido del escenario de ida y vuelta (probado al revés).

## BlackCode 1.12.0 (2026-11-26)

- **Canvases y Tasks en el celu.** El puente de BlackCode Mobile suma los
  canvas de un agente (los suyos y los huérfanos sin dueño, que son de
  todos), para leerlos, y las tareas programadas con su bandeja: listar,
  pausar o reanudar, correr ahora y leer un resultado, que queda leído. Los
  contesta la interfaz con los canales que ya usaba la pestaña Tasks y el
  panel del canvas; un agente no abre el canvas de otro. Cuando cambian (una
  corrida nueva, un canvas que escribe el agente) se le avisa al celu.
- **Un pedido del celu ya no se queda sin respuesta** si lo que pide se
  identifica con un `id` (un canvas, un resultado, una tarea): el número del
  pedido viajaba en el mismo campo y lo pisaba. Ahora va al final y los
  datos tienen sus nombres.

## BlackCode 1.11.0 (2026-11-26)

- **Buscar en la lista de chats.** Un campo «Search chats» debajo de «New
  chat» filtra los chats del agente por su nombre, sin importar tildes ni
  mayúsculas. Mientras se busca, los grupos plegados se abren (lo que
  coincide se ve siempre), y sin coincidencias la lista lo dice. La × o Esc
  borran lo buscado.
- **Borrar varios chats de una**, como en Umbra pero sin carpetas (Fran no
  las usa). El botón de al lado de la búsqueda entra a seleccionar: «New
  chat» deja su lugar a la barra de la selección (Select all, cuántos, borrar
  y salir), y cada fila muestra su casilla; un clic la marca en vez de abrir
  el chat. Select all marca lo que se ve con la búsqueda. Borrar pregunta
  antes y sale de la selección; Esc y cambiar de agente también salen. Los
  chats de canal no se seleccionan: su grupo ya tiene su «borrar todos». La
  casilla entra sin mover anchos (el texto se corre con transform).
- **Exportar con la flecha hacia arriba** (el del chat y el del canvas): la
  de abajo parecía bajar o importar. Ícono `exportar`; `bajar` queda para
  traer algo, como «Import» de Skills o «Save as…». Lo pidió Fran.
- Íconos nuevos en `piezas.js`: `lupa`, `seleccionar` y `exportar`.

## BlackCode 1.10.0 (2026-11-25)

- **El puente al celular**, para BlackCode Mobile (`S:\tools\BlackCodeMobile`,
  la app de Android que Fran está armando): los mismos agentes y chats, y los
  turnos corren en la PC. Se prende en Settings › Integrations › Phone
  (apagado de fábrica); al prenderlo nace una clave de 24 caracteres, cifrada
  con safeStorage, que la interfaz nunca ve: «Copy key» la copia desde el
  proceso principal. La tarjeta dice a qué dirección conectarse (el nombre de
  la PC o su IP de Tailscale) y cuántos celus hay conectados. Escucha en
  0.0.0.0:3830 y va detrás de Tailscale, nunca de un port-forward.
- **Cómo está hecho.** `main/movil.cjs` es solo transporte (HTTP, la clave, un
  canal de eventos por celu, las imágenes); los pedidos los contesta la
  interfaz (`renderer/movil.js`) con el estado vivo de los chats, por el
  mismo camino que la voz del Atom Echo. Lo que pasa en los chats llega al
  celu en vivo, también lo que se escribe en la PC, y el texto viaja en
  pedazos con su posición. Las imágenes van por referencia, nunca adentro del
  chat; desconectarse no frena un turno, solo el Stop. Un chat creado desde el
  celu no cambia el que está abierto en la PC (`crearChat(…, { elegir: false })`).
  Sale del puente de NeonCode, acotado a varios agentes.

## BlackCode 1.9.0 (2026-11-25)

- **Quién dijo cada cosa.** Arriba del primer mensaje de cada turno va el
  nombre de quien lo dijo, chico y en gris: el del agente (el de ahora, si se
  lo renombró) y el del usuario, que se pone en Settings › General («Your
  name»; vacío, «You»). Es solo de la interfaz: no viaja en ningún pedido a
  un agente (documento `perfil`). Es texto de verdad, así que entra al
  seleccionar y copiar, que sigue llevándose todo lo que se ve. Una respuesta
  partida en tramos lo lleva una vez, y si el agente llamó tools antes de
  escribir, el nombre queda igual arriba de ellas. Lo pidió Fran.
- **Exportar un chat a Markdown.** Un botón en la cabecera guarda el chat en
  un `.md` limpio (`renderer/exportar.js` lo arma, el proceso principal lo
  escribe con «Guardar como»): el título, el agente y la fecha, y cada turno
  con su nombre en negrita y lo que se dijo con su markdown original. Sin
  horas ni tools; las imágenes y los archivos como marcas; una respuesta
  cortada o fallida, con su nota. El formato lo aprobó Fran.
- **Los canvas sin chat tienen dueño** (lo encontró Zac: dos canvas del panel
  no le aparecían). Cada canvas guarda su agente al nacer, también el que
  crea una tarea programada; al borrar un chat sus canvas siguen siendo de su
  agente; y los huérfanos de antes, sin dueño conocido, los ve cualquier
  agente (las dos, decisiones de Fran). Columna `agent_id` en `canvas.db`,
  agregada sola en las bases que ya existían.

## BlackCode 1.8.1 (2026-11-25)

Retoques que Fran fue juntando al usar la 1.8.0:

- **La fila de la tool `canvas` lleva la hojita con el destello**, como el
  resto de la app desde la 1.5.2: la lista de íconos de las filas venía de
  NeonCode y seguía con los cuatro cuadrados.
- **El botón de tools de la cabecera:** prendido, en el gris de los botones
  de al lado (antes en blanco pleno, resaltaba más que ellos); apagado, más
  atenuado que ellos. Al pasarle el mouse se aclara como todos (su color
  propio le pisaba el del hover).
- **Sin anillo al cerrar el visor.** Al cerrarse, el visor le devuelve el foco
  a la miniatura, y con Esc Chromium le prendía el anillo de teclado, que
  quedaba pegado. Si se abrió con el mouse, ese foco vuelve sin anillo; si se
  abrió con el teclado, el anillo vuelve (dice dónde se está).
- **`chat_search` con menos ruido** (lo propuso Zac): de una tool se busca
  solo qué tocó (su ruta o su consulta), no lo que devolvió, y los mensajes
  van primero (las tools completan lo que sobra). Las fechas, en ISO
  (`2026-11-25 04:09`), como el sello de los mensajes.
- **El cursor de la terminal es el de NTX:** con foco, un bloque blanco del
  alto de la letra con aureola, que parpadea apagando las dos cosas juntas;
  sin foco, el mismo bloque apagado (no el contorno hueco de xterm). El
  bloque es un `::before` centrado en la celda, así el interlineado de la
  terminal no cambia.

## BlackCode 1.8.0 (2026-11-25)

- **Un agente puede recuperar lo que se habló en sus otros chats.** Lo propuso
  Zac y Fran lo pidió con una regla: **cada agente busca y lee SOLO en sus
  propios chats** (Zac no ve los de Oracle, ni con un id adivinado, ni desde un
  subagente o una tarea programada). Dos tools nuevas en el grupo Memory, de
  solo lectura, en `main/tools/chats.cjs`:
  - `chat_search`, portada de NeonCode (que la trajo de Umbra): palabras
    sueltas, primero los mensajes con todas y si no los que tienen alguna,
    agrupado por chat y con un fragmento. Cada coincidencia trae el id del
    chat y el número del mensaje. Sin consulta, los chats más recientes.
  - `chat_read`, nueva: un tramo de un chat, `around` un mensaje (cinco antes
    y cinco después) o `from`/`to`, por páginas. Las tools en una línea y las
    imágenes y los archivos como marcas.
- **Cada agente, sus canvas.** `read` abre también un canvas de otro chat
  propio (solo para leer), y el `list` con scope «all» y el `delete` ya no
  alcanzan los canvas de otros agentes: en NeonCode había un solo agente, acá
  varios. La tarjeta de permiso del borrado tampoco muestra uno ajeno. Una
  tarea programada, que antes podía leer cualquier canvas, ahora lee solo los
  de su agente.
- **Lo que no se hizo:** el resumen automático de cada chat que también
  proponía Zac (Fran: «es al pedo»).

## BlackCode 1.7.0 (2026-11-25)

- **Un visor de imágenes con zoom** (`renderer/visor.js`). Las imágenes del
  chat (la captura de `screen_capture`, las de `generate_image`, un gráfico
  de `run_code` y las que adjunta el usuario) se abren con un clic, con la
  lupa como cursor: casi del tamaño de la ventana, entera y con aire, con la
  rueda que acerca alrededor del puntero, arrastre cuando no entra, doble
  clic de entera a tamaño real, y `+` `-` `0` `1` y Esc. Pasado el 100 % se
  ven los píxeles. La imagen lleva esquinas redondeadas que miden lo mismo
  con cualquier zoom. Reemplaza al visor sin zoom de los adjuntos. Lo pidió
  Fran.
- **El clic derecho abre el menú de la imagen**, en la miniatura y adentro del
  visor. En una de `generate_image`, el de siempre (Open, Save as…, Show in
  folder, Copy path); antes un clic común abría ese menú, ahora abre el
  visor. Las que viajan en el chat (capturas, gráficos, adjuntos) no tienen
  archivo: traen Open y Save as…, y para eso el proceso principal las
  escribe (canales `imagenes:abrir-dato` e `imagenes:guardar-dato`).
- **El navegador abre los `.html` del disco**, para que un agente le muestre
  al usuario una página que armó. Solo `.html`, desde la barra o
  `browser_navigate` (ruta absoluta, `file:///…` o relativa a la carpeta del
  chat). La página carga lo de su carpeta y subcarpetas, salvo las que
  empiezan con punto y la carpeta de la app; una página web no lleva nunca
  a una local. Lo encierra un `protocol.handle('file')` en la sesión de las
  pestañas: sin él no se abre ninguna. Ver `docs/tools.md`.
- **La fila de `generate_image` lleva la varita** del grupo Images, en lugar
  del cuadro con la montaña.
- **La cabecera del chat dice solo su nombre:** el agente y el modelo ya los
  dice la barra de estado. Y la barra ya no dice a la izquierda en qué vista
  se está: lo dicen las pestañas.
- **El anillo de foco de la lista de chats sale entero.** Los grupos que se
  pliegan lo recortaban (arriba en la primera fila, a la izquierda en todas):
  ahora recortan con un margen del tamaño del anillo.
- **El tacho de Channels ya no se pone rojo** al pasarle el mouse: es como los
  demás tachos de la app. Lo de borrar lo avisa la confirmación.
- **Se acabó el nombre «daimon» donde se veía** (pedido de Fran): el paquete se
  llama `blackcode` (`npm run pack -w blackcode`) y el repo de releases,
  `kiddshady/blackcode-releases`. GitHub redirige `daimon-releases`, así que
  una instalada vieja se sigue actualizando. La caché del actualizador sale
  del nombre del paquete y pasa a `blackcode-updater`. El `appId` sigue
  siendo `com.umbrovex.daimon` a propósito: es lo que Windows usa para saber
  que es la misma app.

## BlackCode 1.6.0 (2026-11-25)

- **La app arranca en una pantalla de inicio.** Abría siempre en el último
  chat; ahora abre sin ningún chat elegido, con el símbolo de BlackCode (el
  dibujo entero, sin baldosa) en el centro y dos frases, las de Umbra: «Select
  or start a conversation» y «Create a new chat or select one from the sidebar
  to talk with an agent». El agente que estaba elegido sí se recuerda. La pidió
  Fran, «un estilo así como en Umbra».
- **Ahí no hay campo para escribir** (decisión de Fran): se escribe en un chat.
  Al crear o elegir uno, la pantalla de inicio se va y recién después entran
  la conversación y el campo, que queda con el foco. Tampoco dice con qué
  agente se va a hablar, porque se puede cambiar.
- Es también lo que se ve cuando un agente no tiene chat elegido: al cambiar
  de agente ya no se abre solo su último chat hasta que se elija uno en la
  sesión. La cabecera, sin chat, no dice «New chat».
- El símbolo sale del mismo script que el ícono (`scripts/icon.mjs` →
  `renderer/marca.png`): es el dibujo de la bandeja, a 368 px.

## BlackCode 1.5.2 (2026-11-25) · núcleo 0.20.1

- **Los avisos se ven con Settings abierto.** Desde que Settings es un modal,
  el aviso de «Check for updates» (y cualquier otro: una llave guardada, una
  tarea que terminó) salía por debajo de su velo: ni se veía ni se podía
  tocar. Lo vio Fran al actualizar a la 1.5.1.
- **En Tasks, el renglón de un resultado largo termina en puntos suspensivos.**
  Se cortaba a los 180 caracteres, y con la ventana ancha eso entraba en sus
  dos líneas: quedaba cortado en seco, a mitad de palabra. Ahora se corta más
  lejos (así el recorte del renglón pone los puntos) y, si se cortó, lo dice.
- **Los canvas tienen ícono nuevo:** un documento con la esquina doblada y un
  destello adentro («documento que escribió Zac»). Lo diseñó Fran con Zac;
  reemplaza a los cuatro cuadrados en el botón del chat, el panel y la
  biblioteca.
- **La pestaña Images lleva una varita mágica** con sus destellos, también
  diseñada por Fran con Zac, en lugar del cuadro con la montaña.
- **Settings también se esfuma abajo.** Lo que el borde del modal recorta al
  scrollear ya no se ve cortado: se esfuma, como en el canvas. Al llegar al
  final no queda esfumado, y una pestaña que entra entera no lo lleva.
- **Núcleo 0.20.1:** la pila de toasts va por encima de lo demás que flota
  (`z-index` propio en la capa de overlays; el tooltip, más arriba todavía).
  En la capa mandaba el orden de llegada, pero la pila se crea una sola vez,
  así que cualquier modal abierto después la tapaba. Pasaba con todos los
  modales; con uno que queda abierto mientras se trabaja, se nota.

## BlackCode 1.5.1 (2026-11-25)

Retoques de Settings y tres íconos, pedidos por Fran al ver la 1.5.0.

- **El título de la pestaña ya no lleva línea debajo.** Lo que sube se esfuma
  ahí en vez de cortarse contra una raya (el `rad-scroll` del núcleo). En
  reposo no hay esfumado, y el respiro de arriba mide lo mismo que él, así no
  toca la primera tarjeta. Abajo, contra el borde del modal, sigue cortando
  limpio.
- **Voice tiene su ícono:** la onda de Verba (las cinco barras de su marca, con
  sus proporciones). Llevaba el de los canales, que es el de los chats que
  entran solos.
- **Agents lleva el robotito de Umbra** (el `robot` de su `Icon.jsx`, tal cual:
  escalado de su grilla de 24 a la de 16, con el trazo compensado), en la
  titlebar y en «Manage agents».
- **El enchufe de Integrations va en diagonal,** como la llave y la
  herramienta que tiene arriba.

## BlackCode 1.5.0 (2026-11-25) · núcleo 0.20.0

- **Settings es un modal con pestañas.** Era una página larga con doce
  tarjetas una debajo de la otra: llegar a la voz o al About era scrollear
  todo. Ahora flota sobre la vista en la que uno esté (la forma del de Umbra):
  las pestañas a la izquierda, con ícono y nombre, y a la derecha el nombre de
  la que se ve, la × y sus tarjetas. Son siete: **General** (carpeta de
  trabajo, nombres de los chats, la bandeja), **Providers** (las llaves de
  Anthropic y Venice), **Tools** (el modo de permisos, la búsqueda web, los
  subagentes), **Images**, **Integrations** (los servidores MCP), **Voice** y
  **About**. Se cierra con Esc, con la × o con un clic afuera, y vuelve a
  abrir en la pestaña donde quedó. El botón Settings sigue en la titlebar.
- **El cambio de pestaña va en orden:** la que se ve se va del todo y recién
  ahí entra la nueva. El modal es de vidrio (su fondo no tapa), así que dos
  pestañas a medio ver en el mismo lugar se leerían una encima de la otra.
- **Ir a una vista lo cierra.** El «Open» de un aviso de voz, el ícono de la
  bandeja o «Review» de una skill llevan a su vista y Settings no queda
  tapándola. «Go to Settings», el aviso del chat cuando falta una llave, lo
  abre directo en Providers.
- **La llave es la de Prism** (la de su gestor de contraseñas, de contorno
  continuo y en diagonal), en la pestaña Providers y en ese aviso. La pidió
  Fran.
- **Núcleo 0.20.0:**
  - Un ítem de `views` con `action` (una función) en vez de `mount` va en la
    navegación como los demás pero no es una vista: al tocarlo corre su acción
    y la vista de atrás no cambia.
  - `openModal({ className, label })`: clases propias para el panel (un modal
    con otra forma) y un nombre accesible cuando no lleva título. El modal
    devuelve además `removed`, que se cumple cuando terminó de irse y salió
    del documento.
  - El router avisa `'go'` en cada pedido de ir a una vista, también a la que
    ya se ve (`'change'` sigue avisando solo cuando cambia).
  - `opacityNow()` de un nodo fuera del documento da 1 en vez de `NaN`: un
    relevo de texto en algo que todavía no se ve ya no tira.

## BlackCode 1.4.0 (2026-11-25)

- **Cada mensaje tiene su hora.** Se guarda con el mensaje (la del usuario, al
  mandarlo; la del agente, cuando termina de contestar) y se ve chica y gris
  debajo: `10:47` si es de hoy, `24/11 23:58` si es de otro día, y la fecha
  entera con los segundos en el tooltip. En la respuesta va en el renglón del
  contador de tools. Los chats de antes no tienen hora y no se les inventa una:
  abren como siempre. Lo dicho al Atom Echo la lleva al lado de su marca, y el
  chat que sigue a una tarea programada lleva las horas de la corrida.
- **El agente ve esas horas.** Cada mensaje del usuario le llega con su hora
  adelante, `[2026-11-25 10:47] hola`, y una línea fija en las instrucciones le
  explica el formato. Antes solo sabía la hora del momento, así que creía que
  toda la conversación pasaba «ahora»: no notaba que el usuario había vuelto
  dos horas después, o al otro día. El sello se agrega al armar el pedido: el
  texto guardado y el que se ve quedan limpios. Las respuestas del agente no lo
  llevan (lo copiaría en lo que escribe). También lo llevan el encargo de un
  subagente y el de una tarea programada.
- **La hora ya no va en el system prompt.** Iba en su primer renglón y cambiaba
  cada minuto; como el system es el principio del pedido, el caché del
  proveedor no podía reusar casi nunca lo que venía después, o sea el chat
  entero. Con la hora en cada mensaje, lo ya enviado no cambia más. (Lo pidió
  Zac con un diseño propio; esto último es lo único que se hizo distinto de lo
  que proponía, que era dejarla ahí actualizándose.)

## BlackCode 1.3.1 (2026-11-25)

- **Las tools no entran a la carpeta donde la app guarda lo suyo.** Un agente
  con solo las tools de archivos podía leer y editar los documentos de
  BlackCode: darse las tools de comandos (`agentes.json`), pasar la app a
  automático, prenderse «Let it act» o «Let voice act», o cambiar el comando de
  un servidor MCP. Ahora toda tool que toma una ruta (`fs_read`, `fs_write`,
  `fs_edit`, `fs_delete`, `sqlite_query`, `code_search`, `os_open`…) rechaza
  lo que cae en esa carpeta, también por una ruta relativa, un nombre corto o
  una junction, y antes de mostrar la tarjeta de permiso. Tampoco se puede
  mandar a la Papelera una carpeta que la contenga. La carpeta de trabajo y la
  de las imágenes, que están al lado, siguen como siempre. (Un agente con las
  tools de comandos sigue pudiendo lo que puede el usuario: esto cuida que
  tener menos no alcance para dárselas.)
- **`code_search` avisa cuando no encuentra nada por buscar como texto algo
  que parece una expresión regular.** Un agente buscó `encargo|Encargos`, le
  dio cero resultados (se buscó tal cual, con la barra) y concluyó que la
  palabra no estaba. Ahora ese «No matches» dice que se buscó como texto y que
  con `regex=true` es otra búsqueda. No cambia qué se busca: una `|` de verdad
  se sigue pudiendo buscar. La descripción de la tool también lo aclara.

## BlackCode 1.3.0 (2026-11-25)

- **Fijar chats.** El menú de un chat ofrece «Pin»: el chat sube al grupo
  «Pinned», arriba de todo, y los demás quedan debajo con el rótulo «Recent».
  Los dos grupos se pliegan y se acuerdan. Sin ningún chat fijado no hay ni
  grupo ni rótulos: la lista es la de siempre (y si se suelta el último fijado
  con «Recent» plegada, se abre sola: sin rótulo no habría cómo desplegarla).
  Las filas van sin ícono. Un chat de canal no se fija: ya tiene su grupo.
- **El ícono de la bandeja lleva el dibujo entero** del ícono común: el
  contorno, los rayos, los seis agentes y el núcleo, sin la baldosa. Hasta acá
  eran solo los puntos, porque a 16 px las líneas casi no se leen; Fran lo vio
  en su barra y lo quiso así igual. El kit de íconos acepta capas que se dejan
  ver a través (`alpha`): sin baldosa no hay contra qué aclarar una línea tenue.
- En Settings → Voice, un error viejo ya no queda pegado: «No voice sample
  set.» seguía en rojo después de elegir la muestra (Fran lo vio). Al cambiar
  el Python, la muestra o el modelo, el estado se limpia.

## BlackCode 1.2.0 (2026-11-25)

- **Arreglo: la 1.1.0 instalada no podía conectarse al Atom Echo.** Quedaba en
  «Connect failed during the Noise handshake: Unknown cipher». La conexión va
  cifrada con ChaCha20-Poly1305, que Node trae y Electron no (su `crypto` es
  BoringSSL). Las pruebas contra el Echo de verdad se habían hecho con node, y
  el humo usa un Echo de mentira: nada ejercitaba el cifrado adentro de la app.
  Ahora la app trae ese algoritmo (`main/chacha.cjs`, con `@noble/ciphers`) y
  el humo hace, dentro de Electron y con la librería de verdad, un saludo
  cifrado completo. Probado contra el Echo desde Electron.
- El nombre `.local` del Echo se busca tres veces (mDNS falló dos seguidas).
- **Los chats del Atom Echo van a un grupo «Channels», al fondo de la lista**
  de chats, como Fran lo tenía en Umbra: se pliega (y se acuerda), cada chat
  dice debajo cuándo fue, y el tacho de la cabeza los borra todos, preguntando.
  Sin contador. El ícono de las ondas reemplaza al micrófono, también en la
  marca del mensaje dicho.
- **El agente contesta en voz alta lo que se le dijo.** La respuesta de un
  turno de voz sale por los parlantes de la PC (el Atom Echo va sin parlante),
  con una voz clonada de una muestra que elige el usuario. La hace Qwen3-TTS en
  esta máquina, en otro Python del usuario (`motor/habla_motor.py`, con
  `faster-qwen3-tts`): el audio llega por tramos mientras se genera y empieza
  a sonar a medio segundo. Viene apagada.
- Solo se dice la respuesta de un turno de VOZ; lo tipeado se contesta por
  escrito. Al agente se le avisa que lo van a oír, así contesta en una o dos
  frases. Lo que se dice va sin markdown: el código, las tablas y los emojis
  se saltean, y una dirección web se dice «link».
- **Decir la palabra clave lo calla**: es la forma de interrumpirlo. Y si el
  turno queda esperando permiso, lo dice («Necesito tu permiso en la pantalla»).
- De la muestra se usa solo la huella de la voz, sin su texto: con el texto, una
  muestra en otro idioma le mezclaba los idiomas a la respuesta.
- Settings → Voice → Spoken answers: el Python de la voz, la muestra, el
  modelo (grande o chico), y «Say something» para probarla.
- El humo esperaba mal las condiciones asíncronas (una promesa siempre es
  verdadera): `until` ahora las espera.

## BlackCode 1.1.0 (2026-11-25)

- **Voz: darle una orden a un agente hablándole a un Atom Echo.** Se dice la
  palabra clave y lo que sigue entra a un chat como si se hubiera tipeado.
  BlackCode ocupa el lugar que tenía Home Assistant: se conecta al Echo por su
  API nativa de ESPHome (con `esphome-client`), se suscribe como asistente de
  voz, recibe el audio del micrófono por esa misma conexión, decide dónde
  termina la frase y le va avisando al Echo en qué va, que es lo que prende su
  LED. El firmware del Echo no se toca. BlackCode sale hacia el Echo: no abre
  ningún puerto. Viene apagada.
- **La frase se transcribe en esta máquina, con Whisper.** Corre en el Python
  del usuario (`motor/escucha_motor.py`, con `openai-whisper`): el modelo
  empieza a cargar apenas el Echo oye la palabra clave, mientras todavía se
  habla, y se suelta a los cinco minutos sin uso. El audio no se guarda. Lo que
  Whisper inventa en un silencio («Gracias.», los subtítulos de Amara) se
  descarta, y la palabra clave se saca del principio de la frase.
- **Lo dicho va a un chat de voz del agente elegido**, sin cambiar lo que hay
  en pantalla: un aviso dice qué se oyó y lleva al chat, y si nadie mira la
  ventana hay un aviso de Windows con la respuesta. El mensaje lleva un
  micrófono (es lo que Whisper entendió) y la fila del chat, otro. Tras media
  hora sin hablar, la frase siguiente abre un chat nuevo.
- **Un turno de voz va en manual** aunque la app esté en automático: lo que
  pide permiso muestra su tarjeta y espera. «Let voice act» lo deja correr
  solo; agendar una tarea y los servidores MCP con «preguntar» siguen
  preguntando. La frase la pudo haber dicho un video.
- Settings → Voice: la dirección del Echo, su llave (cifrada con
  `safeStorage`; la interfaz solo sabe si está puesta), el agente, el idioma,
  si Python tiene Whisper, y qué fue lo último que se oyó.

## BlackCode 1.0.1 (2026-11-25)

- En Skills, una skill que espera aprobación ya no lleva el canto amarillo a
  la izquierda: con el botón Review y su pie («proposed by an agent · not in
  use until you approve it») alcanza.
- En Tasks, «Run now» es un triángulo de play (era la flecha de mandar).
- **Una tabla pegada al renglón de arriba se dibuja como tabla.** Si el modelo
  la escribía sin una línea en blanco antes (un título en negrita y, debajo,
  la tabla), salía entera como texto, con sus barras. Fran lo vio en un chat.

## BlackCode 1.0.0 (2026-11-25) · núcleo 0.19.0

La primera versión 1.0: con las tareas programadas quedó hecho lo que estaba
planeado para la app (tools, memoria, skills, navegador, imágenes, MCP y tareas).

- **Tareas programadas.** Hay una pestaña nueva, **Tasks**: un pedido que un
  agente corre solo, una vez (en un rato o a una hora), cada tanto, o todos los
  días a una hora. Cada corrida deja su resultado en la bandeja de esa
  pestaña, con un aviso de Windows y un punto en la pestaña mientras haya
  algo sin leer. Un resultado se abre entero y se puede seguir en un chat.
- **La tarea es de un agente:** corre con su modelo, sus instrucciones, su
  memoria y sus skills, en un contexto nuevo (no recuerda ningún chat).
- **Sin nadie mirando, la corrida solo lee** (busca, lee archivos, notas y
  memoria). Cada tarea tiene un interruptor, «Let it act», para darle lo que
  tiene el agente. Ni con eso genera imágenes, usa un servidor MCP que
  pregunta antes de cada llamada, agenda otra tarea ni lanza subagentes.
- **Un agente puede crearlas** con la tool nueva `schedule` («recordame
  mañana», «todas las mañanas resumime…»), listarlas y borrarlas. Crear y
  borrar piden permiso **siempre**: también en automático y aunque el chat
  esté en «no preguntar más». Lo que crea un agente nace de solo lectura. Si
  un agente borra una tarea, la app avisa y deja deshacerlo.
- Una tarea no arranca mientras hay una respuesta en curso, ni corren dos a
  la vez. Lo que tocaba con la app cerrada corre **una vez** al abrirla, no
  una por cada vez que faltó. «Run now» corre una tarea ya sin mover su
  horario. Si el proveedor se queda cinco minutos sin mandar nada, la corrida
  se corta y lo dice. «Cada tanto» tiene un piso de 5 minutos.
- **BlackCode queda en la bandeja del sistema.** Cerrar la ventana ya no
  cierra la app: la esconde, y las tareas siguen corriendo. Vuelve con un clic
  en su ícono; se sale desde el menú de ese ícono. Se puede apagar en Settings
  («Keep running in the tray when the window is closed»).
- **Ícono de bandeja propio**, simplificado y sin baldosa: el núcleo y los
  seis agentes, sin el contorno ni los rayos, que a 16 px lo volvían un
  asterisco. Es claro u oscuro según la barra de Windows.
- **Núcleo 0.19.0:** `rad.start({ tray: { icon, tooltip, keep } })` le pone
  bandeja a cualquier app de Rad, y `rad.tray` la maneja (mostrar, esconder,
  salir). El actualizador avisa antes de instalar, porque cierra las ventanas
  antes de `before-quit`. Sin `tray`, todo sigue como estaba.
- La tool `schedule` va en un grupo nuevo, Tasks, que no es opcional: los
  agentes que tenían todas las tools la reciben.
- **Los agentes se pueden cambiar de lugar.** En la pestaña Agents cada uno
  tiene «Move up» y «Move down»; ese orden es también el del menú de agentes
  del chat.
- El tope de una pasada del humo pasó de 8 a 15 minutos: con MCP, la edición
  de imágenes y las tareas, la primera pasada ya tardaba 8.

## BlackCode 0.22.0 (2026-11-25)

- **Editar una imagen que ya existe.** `generate_image` tiene un parámetro
  nuevo, `input_images`: con él no genera de cero sino que cambia la imagen que
  se le pasa («que sea de noche», «sacale el fondo»). Con una imagen, la
  edita; con varias, la primera es la que se edita y las demás son de
  referencia (una persona, un estilo, un objeto para sumar). El resultado es
  una imagen nueva: la original queda como estaba.
- **Qué se puede editar:** una imagen de un archivo (una generada antes, o
  cualquiera del disco: PNG, JPEG o WebP) o **una que adjuntaste en el chat**.
  Los adjuntos no se copian al disco: cada uno tiene un número
  (`attachment:1`, `attachment:2`…, o `attachment:last`), que el agente ve
  al pie del mensaje que lo trajo.
- **Los modelos que editan son otra lista** (37 hoy en Venice), con su precio.
  En Settings, la tarjeta «Image generation» tiene un segundo selector, «Model
  for editing»; de fábrica va el de Venice (FireRed, $0.04 por edición).
- La tarjeta de permiso de una edición dice con qué modelo, **qué imágenes se
  le mandan a Venice** y cuánto sale (algunos modelos cobran aparte las
  imágenes de entrada).
- Se revisa antes de gastar: el tamaño de cada imagen (entre 256×256 y unos 33
  megapíxeles, menos de 25 MB), el formato, y cuántas acepta el modelo. Una
  edición cuenta para el tope de 8 imágenes por turno.
- En el registro del turno siguiente queda de qué imágenes salió cada edición.
- No usa `enhance_prompt` de Venice (cuesta aparte y tarda más): queda afuera.
- El PNG de mentira del humo pasó de 96 a 256 px, lo mínimo que se puede editar.

## BlackCode 0.21.0 (2026-11-25)

- **Servidores MCP.** En Settings hay una tarjeta nueva, «MCP servers», para
  conectar servidores que les suman tools a los agentes. Un servidor puede ser
  **local** (un comando que corre en esta PC: `npx`, `uvx`, `node`…) o
  **remoto** (una dirección https, con sus encabezados; sin OAuth). Se agregan
  con un formulario o pegando el bloque `mcpServers` de las instrucciones del
  servidor.
- **Cada servidor es un grupo de tools opcional**, apagado en todos los
  agentes: se prende por agente, desde el menú de tools del chat o el
  formulario del agente. Sus tools se llaman `mcp_<servidor>_<tool>` y llevan
  el ícono del enchufe.
- **«Ask before each call», por servidor.** Nace prendido: las tools de ese
  servidor piden permiso antes de cada llamada **también con la app en
  automático**, y la tarjeta dice de qué servidor es la tool. Apagado, siguen
  la regla general.
- **Las variables y los encabezados se guardan cifrados** (suelen ser llaves),
  como las llaves de las APIs. La interfaz solo recibe sus nombres: al cambiar
  un servidor el formulario muestra `<saved>` en lugar del valor, y dejarlo
  así conserva el guardado.
- La tarjeta dice cómo está cada servidor (conectando, conectado con cuántas
  tools, o por qué no conectó), y tiene un interruptor para apagarlo sin
  quitarlo y un botón para reconectar. Un servidor que se cae queda en error y
  deja de ofrecer sus tools. Apagado, los agentes que lo tenían lo conservan
  para cuando vuelva; quitado, se va también de los agentes.
- Topes: 80 tools por servidor (la tarjeta dice cuántas quedaron afuera), 900
  caracteres por descripción y 8000 por resultado. Lo que una tool dice de sí
  misma va marcado como texto del servidor, y la guía del agente le avisa que
  ese texto y sus resultados son datos, no instrucciones.
- Los subagentes no reciben tools de MCP.
- No hay todavía: OAuth, recursos ni prompts de MCP, ni aviso cuando un
  servidor cambia su lista de tools (hay que reconectarlo).
- Dependencia nueva: `@modelcontextprotocol/sdk` (el SDK oficial).

## BlackCode 0.20.2 (2026-11-25)

- El campo de las instrucciones de un agente (su system prompt) tiene el doble
  de alto: 14 renglones en vez de 7.

## BlackCode 0.20.1 (2026-11-25) · núcleo 0.18.1

- **Sobre la scrollbar de un campo de texto va la flecha**, no el cursor de
  texto. Era de Chromium, que le pone el cursor de texto al campo entero,
  barra incluida. Va en el núcleo: vale para todo campo de varios renglones de
  cualquier app de Rad.
- **Con un menú abierto, lo de atrás no se mueve.** Al abrir un desplegable
  (el de los modelos, por ejemplo) la página seguía scrolleando por debajo y
  el menú quedaba flotando lejos de su botón. También va en el núcleo.
- **About you** (Memory) tiene alto fijo, el doble que antes, y ya no trae la
  manija de la esquina para estirarlo. Lo que no entra, scrollea.
- Lo mismo los otros dos campos que tenían manija: el detalle de un recuerdo
  y las instrucciones de una skill quedan de alto fijo.

## BlackCode 0.20.0 (2026-11-25)

- **El nombre de un chat lo escribe un modelo.** Al mandar el primer mensaje,
  el chat se llama como siempre (el comienzo del mensaje) y, un momento
  después, un modelo le pone un título corto sobre el tema, en el idioma del
  mensaje.
- Es un pedido chico aparte, con un modelo barato: Claude Haiku para los
  agentes de Anthropic, el del propio agente para los de Venice. Lee el primer
  mensaje y los nombres de los adjuntos, no el resto de la conversación.
- Se nombra una sola vez. Un chat renombrado a mano no se toca. Si el pedido
  falla o tarda, queda el nombre de siempre.
- Se apaga en Settings, tarjeta «Chat names».

## BlackCode 0.19.1 (2026-11-25)

- **El agente ya no cree que inventó lo que dijo de una imagen.** En el turno
  siguiente a generar una, el agente solo veía que la tool había corrido, sin
  la ruta ni el formato que él mismo había dicho, y se retractaba. Ahora le
  queda anotado el prompt entero, el modelo, el formato, la semilla, si la
  miró y dónde se guardó.
- El registro de lo que corrió en turnos anteriores avisa, para todas las
  tools, que no trae lo que devolvió cada una.
- Cada imagen suelta queda con su semilla: la elige la app si el agente no
  pasó una, para poder repetirla o variarla después.

## BlackCode 0.19.0 (2026-11-25)

- **Generar imágenes.** Tool nueva, `generate_image`: el agente genera una
  imagen con Venice y queda en el chat, debajo de la llamada. Tocarla abre su
  menú: abrirla, guardarla, mostrarla en su carpeta.
- Usa la llave de Venice que ya está en Settings y cualquiera de los modelos de
  imagen que Venice ofrezca con esa llave. En Settings hay una tarjeta nueva,
  «Image generation», para elegir el modelo (dice cuánto sale cada imagen) y
  para el filtro de contenido adulto de Venice.
- **Gasta saldo de Venice en cada imagen.** Por eso viene apagada: se prende
  por agente, en el grupo Images. La tarjeta de permiso dice con qué modelo y
  cuánto sale, hay un tope de 8 imágenes por turno, y los subagentes no la
  tienen.
- Las imágenes se guardan como archivos, no adentro del chat: un chat con
  muchas imágenes no se vuelve pesado.
- El agente no ve lo que generó salvo que lo pida: no gasta tokens en mirar.
- Son 33 tools en 14 grupos.

## BlackCode 0.18.2 (2026-11-25)

- **Ir al final del chat.** Un botón redondo aparece sobre el campo para
  escribir cuando se subió a leer; tocarlo baja andando hasta lo último y deja
  el chat otra vez pegado a lo que llega. Es el de NeonCode.
- **El botón de la carpeta del chat es un toggle.** Tocarlo con el menú abierto
  lo cierra. Antes se cerraba y se volvía a abrir de un salto.

## BlackCode 0.18.1 (2026-11-25)

- **El pin de las notas**, igual que la estrella de los marcadores: en una nota
  fijada se rellena, y nada más. El botón ya no queda remarcado.

## BlackCode 0.18.0 (2026-11-25)

- **Scrollbars flotantes en las páginas del navegador**, como en Prism: un hilo
  que va encima de la página, aparece al mover la rueda y se ensancha al
  pararse arriba. La clásica de Chromium, con sus flechas, quedaba pegada al
  borde y las esquinas redondeadas del panel se la comían. La app instalada
  se relanza sola una vez al abrir para prenderlas (unos 0,2 s).
- **Historial en el navegador.** El reloj de la barra abre una ventana con las
  páginas por las que se anduvo, agrupadas por día, con buscador. Una entrada
  por dirección: volver a una página la sube. Entran también las que abrió un
  agente. Se saca una, o se vacía entero (pregunta antes). Ninguna tool lo lee.
- **La estrella de los marcadores**: en una página ya guardada se rellena, y
  nada más. El botón ya no queda remarcado.
- **El ícono de una tool que está corriendo se queda quieto**, en blanco. Lo
  que late es la lucecita de «Thinking».
- Íconos de NeonCode: el canvas es la grilla de cuatro cuadrados (también en el
  botón de «All canvases») y la memoria es el chip con el cuadrado adentro.

## BlackCode 0.17.0 (2026-11-24)

- **Cada chat tiene su carpeta de trabajo, y se ve.** Debajo del campo para
  escribir hay un botón con la carpeta donde está parado ese chat: ahí corren
  los comandos de su agente. Su menú deja elegir otra, abrirla en el
  Explorador, copiar la ruta o volver a la de inicio.
- Si un agente se mueve con `cd`, se mueve ese chat y ningún otro. Antes había
  una sola carpeta para toda la app, que no se mostraba: un agente terminaba
  parado donde lo había dejado otro.
- **Carpeta de inicio**, en Settings: donde arranca un chat nuevo. Quien
  actualiza arranca con la última carpeta que usó la app.
- Si la carpeta de un chat ya no existe, el botón lo avisa y el próximo
  mensaje usa la de inicio.
- La terminal abre en la carpeta del chat que se está viendo; reiniciarla la
  lleva a la del chat que se vea en ese momento.

## BlackCode 0.16.0 (2026-11-24)

- **Skills.** Procedimientos que el usuario les deja a sus agentes: cómo
  quiere un informe, los pasos para publicar una app. Vista nueva, Skills,
  para escribirlas, importarlas de un `.md` (el formato de las skills de
  Claude Code), cambiarlas, apagarlas y borrarlas.
- El agente con el grupo Skills prendido ve la lista en cada chat (el nombre
  y cuándo usarla) y carga las instrucciones de la que le sirve con la tool
  `skill`. Los que tenían todas las tools lo reciben prendido.
- **Lo que escribe un agente no queda en uso.** Con `create_skill` propone
  una skill, o un cambio a una que existe; el usuario recibe un aviso, la
  revisa (un cambio se ve con su diff) y la aprueba o la descarta. Mientras
  tanto la versión vigente sigue en uso. El agente no aprueba, apaga ni borra.
- Vienen de las skills de NeonCode 1.11.3, pero solo las de instrucciones. No
  vinieron las de código (un `.js` escrito por el modelo que corría adentro
  de la app con todos los permisos): para ejecutar código están `run_code` y
  los comandos, que piden permiso.
- Son 32 tools en 13 grupos.

## BlackCode 0.15.0 (2026-11-24)

- **Memoria.** Lo que la app recuerda del usuario de un chat a otro, y de un
  agente a otro. Vista nueva, Memory, con dos partes:
  - «About you»: un texto corto que va siempre al contexto de cada chat. Se
    guarda solo.
  - La lista: recuerdos de una línea que anotan los agentes (tool `remember`)
    o el usuario a mano. Cada uno puede llevar un detalle más largo, que no
    ocupa contexto: el agente lo lee cuando lo necesita (tool `recall`, que
    también busca por palabras).
- La ve el agente que tiene prendido su grupo Memory (en el menú de tools de
  la conversación), también si su modelo no acepta tools. Los que tenían todas
  las tools lo reciben prendido. Lo que hay en la memoria viaja al proveedor
  de ese agente con cada mensaje.
- Viene de la memoria de NeonCode 1.11.3, sin su recuerdo automático por
  similitud ni su modelo de embeddings: acá el agente ve la lista entera y
  decide qué leer. Tres cosas se hicieron distinto: pasado el tope quedan
  afuera las entradas más viejas (y se avisa), no se anota dos veces lo
  mismo, y el agente no puede borrar ni cambiar lo anotado.
- Son 30 tools en 12 grupos.

## BlackCode 0.14.2 (2026-11-24)

- **Ícono nuevo: la «Red hexagonal».** Seis agentes en los vértices de un
  hexágono, todos conectados al núcleo. Fran la eligió entre las variantes que
  armó con otro agente (`S:\mockups\daimon\variantes-hex-red.html`), y entre
  tres maneras de pintarla: quedó en el metal que ya tenía el ícono, con el
  núcleo blanco. Reemplaza al «Cubo». Es de líneas finas: en los tamaños
  chicos ningún trazo baja de un píxel ni un nodo de dos.

## BlackCode 0.14.1 (2026-11-24)

- **El navegador ya no cambia de color al estirarlo.** Estirado llevaba un
  fondo opaco para tapar la conversación, y pasaba de vidrio gris a casi
  negro. Ahora es el mismo vidrio que en el ancho de siempre (y que el canvas
  y la terminal): lo que se hace es recortar la conversación donde el panel
  la pisa (`clip-path`, que no remaqueta), así debajo queda la hoja. Al abrir
  y al cerrar, el recorte entra y sale con el panel.
- **En la terminal el texto ya no toca la barra de scroll.** xterm se medía
  contra una caja con padding y se pasaba de ancho: el texto quedaba debajo
  de la barra. Ahora se abre en una caja sin padding y deja una columna de
  aire antes de la barra.

## BlackCode 0.14.0 (2026-11-24) · núcleo 0.18.0

- **Terminal.** Un panel nuevo al lado de la conversación con una shell de
  verdad: PowerShell 7 con el profile del usuario (5.1 si no está instalado),
  en la carpeta donde trabajan las tools. Se abre con su botón o con Ctrl+T.
  El cursor es un bloque, del blanco de la app. Cerrar el panel no mata la
  shell; se reinicia con su botón. Ctrl+C copia si hay algo marcado y Ctrl+V
  pega. Viene de NeonCode 1.11.3 (`terminal.js`), con `@lydell/node-pty` y
  xterm 6.
- La terminal es del usuario: ninguna tool del agente llega a ella
  (`main/terminal.cjs` dice por qué, y un test lo cuida).
- xterm viaja adaptado a la CSP de la app en vez de aflojarla
  (`scripts/vendor-xterm.mjs`): los `<style>` que llena a mano pasan a ser
  hojas construidas y el color de 24 bits se pone por CSSOM.
- **El navegador se estira.** Una manija en su borde izquierdo lo agranda por
  encima de la conversación, sin empujarla, hasta dejar 120 px de chat a la
  vista. Doble clic (o Home) vuelve al ancho de siempre; con las flechas se
  mueve desde el teclado. El ancho dura la sesión. Como en NeonCode.
- **Canvas.** Lo que sube por debajo del título ahora se esfuma (se cortaba al
  aire). La tira de tarjetas se esfuma del lado que recorta, se mueve con la
  rueda y trae sola a la vista la tarjeta del canvas que se abre.
- **Los chats largos ya no frenan la app.** Medido con 700 mensajes:
  - Cada fila de tool que entraba congelaba la ventana (una tarea de 7,5 s):
    la lista hacía «viajar» a todos los mensajes. Era del núcleo (ver abajo).
    Un turno con seis rondas de tools pasó de 17 s a 5,4 s, lo mismo que en
    un chat corto.
  - Los mensajes fuera de la vista no se maquetan ni se pintan
    (`content-visibility`): teclear pasó de 25 ms a 5 ms por tecla, abrir el
    chat de 310 ms a 100 ms, y el texto que llega vuelve a ir a 60 cuadros.
  - El chat se guarda entero a lo sumo cada segundo y medio durante un turno,
    no con cada tool: con cien capturas (30 MB) cada guardado frenaba al
    proceso principal.
- **Núcleo 0.18.0:**
  - `reconcile` (listas): el viaje se mide contra el contenedor y no contra
    la ventana (un cambio de scroll ya no parece un movimiento de todos), se
    mide todo antes de animar (antes, una maquetación por fila) y lo que está
    fuera de la ventana no viaja. `flip` también mide antes de animar.
  - `.rad-scroll-x`: el esfumado del scroll, de costado (`at-start` /
    `at-end`, `data-rad-line="start|end|both"`). `wireScroll` lo reconoce.
- El humo de BlackCode pasa a tener 8 minutos por pasada.

## BlackCode 0.13.0 (2026-11-24)

- **Subagentes.** Tool nueva, `delegate` (grupo Subagents): el agente le pasa
  un trabajo a un subagente, una copia suya que arranca con el contexto vacío,
  trabaja con sus tools y le devuelve solo su informe. Lo que el subagente leyó
  no ocupa el contexto del agente. Viene de NeonCode 1.11.3, con sus textos.
- Hasta cuatro a la vez en una llamada. Solo miran (leer, buscar, la web, la
  pestaña abierta), salvo que el agente pida acceso completo; no pueden lanzar
  subagentes propios, y los que corren juntos no actúan en el navegador.
- En el chat, las tools de cada subagente cuelgan debajo de la fila de
  `delegate`, numeradas cuando son varios; la fila se abre para leer el
  informe. Lo que corrió un subagente no vuelve al modelo como si lo hubiera
  corrido el agente.
- La tarjeta de permiso dice cuándo la pide un subagente, y las de dos a la
  vez se piden de a una. El Stop los corta.
- Settings › Subagents elige con qué modelo corren: el del agente (de fábrica)
  u otro para todos, por ejemplo uno más barato.
- Son 28 tools en 11 grupos; los agentes que tenían todas reciben sola la
  nueva.
- El humo de BlackCode pasa a tener 6 minutos por pasada.

## BlackCode 0.12.4 (2026-11-24)

- **Los resultados de `web_search` salen limpios.** Un fragmento que traía el
  HTML de la página escapado (`&lt;div class="page"&gt;`) o etiquetas sueltas
  (`C<sub>max</sub>`) ahora llega como texto: sin entidades y sin etiquetas.
  Lo que no es una etiqueta («a < b») no se toca.
- **Fechas con Tavily.** Se le pide la fecha de publicación de cada resultado
  (antes solo la mandaba en búsquedas de noticias) y va al lado del título.
- **Solo lo reciente.** `web_search` gana un argumento, `recency` (día,
  semana, mes o año), que cada buscador recibe a su manera: `time_range` en
  Tavily, `freshness` en Brave, `df` en DuckDuckGo. La lista dice el plazo
  («Web results from Tavily (past week):»). Con un plazo pedido, DuckDuckGo
  no cae a sus respuestas instantáneas, que no tienen fecha.

## BlackCode 0.12.3 (2026-11-24)

- **El ícono pasa a metal.** El Cubo es el mismo dibujo, pero el trazo ya no es
  blanco: lleva el degradé gris del hexágono de UmbroSys (gris arriba, casi
  blanco abajo) y el resplandor bajó a menos de la mitad. Combina mejor con la
  piel mono de Rad.
- `tools/icon-kit.mjs` gana `gradientStops`, un degradé de varias paradas.
- **`web_search` trae todos los resultados que se le piden.** Con Tavily se
  pedían 5 y llegaba 1: la lista se cortaba en 2000 caracteres por renglones
  enteros, y con fragmentos largos solo entraba el primero. Ahora entra en
  4000 y el espacio se reparte: los fragmentos cortos van enteros y los largos
  se recortan hasta que entren todos.
- La lista dice de dónde salió (`Web results from Tavily:`) y cada resultado
  lleva su fecha cuando el buscador la manda.
- Un fragmento que es el código de la página y no su texto (pasó con una
  documentación en Tavily) se cambia por `(no readable excerpt)`.
- Los resultados de Brave salen sin sus etiquetas `<strong>`.

## BlackCode 0.12.2 (2026-11-24)

- **Settings elige con qué buscan los agentes.** Una tarjeta nueva, «Web
  search», con un selector entre DuckDuckGo (sin llave, el de fábrica), Tavily
  y Brave, y debajo la llave de cada uno de los dos que la piden. Se pueden
  cargar las dos y cambiar de uno a otro. Las llaves se guardan cifradas, como
  las de los modelos, y nunca llegan a la interfaz.
- Tavily y Brave ya estaban en la tool `web_search` desde el port de NeonCode,
  pero la app no tenía dónde elegirlos ni dónde cargar su llave: siempre caía
  en DuckDuckGo.
- Si se elige un buscador que pide llave y no la tiene, la tarjeta lo avisa y
  la tool falla diciendo qué falta, sin salir a la red.
- Las llaves de los buscadores no se comprueban al guardarlas: ninguno de los
  dos tiene un pedido gratis que diga si la llave sirve.

## BlackCode 0.12.1 (2026-11-24)

- **Ícono nuevo: el Cubo.** Un hexágono con sus tres aristas de adentro: un
  cubo visto de punta. Fran lo eligió para el nombre nuevo; es la candidata 12
  de la misma hoja en que había elegido el Radar, con el mismo oficio (el de
  NTX: baldosa negra a sangre, tinta blanca de punta redonda, resplandor en
  dos pasadas) y el mismo dibujo exacto en todos los tamaños, de 16 a 1024.
- `tools/icon-kit.mjs` gana `sdSegment`: un segmento de trazo con las puntas
  redondas; varios que comparten una punta dan una esquina redonda.

## BlackCode 0.12.0 (2026-11-24)

- **Adjuntos en los mensajes.** Imágenes y archivos de texto, por tres
  caminos: el botón **+** a la izquierda del redactor (o Ctrl+U), pegando
  (una captura del portapapeles, o archivos copiados) y arrastrando y soltando
  sobre la conversación. Lo adjuntado se ve arriba del texto, como miniaturas
  y chips con su ×; un clic en una miniatura la muestra entera.
- Son los adjuntos de NeonCode, con sus números: hasta 4 imágenes y 6 archivos
  de texto por mensaje, 256 KB por archivo. Una imagen se achica antes de
  guardarla (lado mayor 1568 px, en PNG; en JPEG solo si pesa demasiado). Un
  archivo de texto viaja antepuesto al mensaje, entre `<file name="…">` y
  `</file>`. Un PDF o un binario se rechazan, y se dice por qué.
- Al modelo le llegan como imágenes de verdad: bloques de imagen en Anthropic,
  partes `image_url` en Venice. Un mensaje puede ser solo una imagen.
- **Un modelo que no ve no las recibe** (en NeonCode viajaban igual y el
  proveedor rebotaba el pedido entero): se avisa antes de mandar, la imagen
  queda en el chat y al modelo se le dice que había una.
- Con el navegador abierto, el **+** ofrece además adjuntar una captura de la
  página que se está viendo.
- Todo se lee en la interfaz, de los archivos que el usuario eligió: el
  proceso principal no abre ninguna ruta por un adjunto. Un archivo soltado
  fuera de la conversación no hace nada.
- Las imágenes quedan guardadas con el chat y se reenvían en cada turno, como
  el resto de la conversación.
- El humo del navegador esperaba mal a la pestaña nueva y a veces fallaba en
  la app empaquetada: ahora espera a que esté activa.

## BlackCode 0.11.0 (2026-11-24)

- **Notas.** Una vista nueva (la pestaña Notes) con la libreta del usuario,
  que el agente también puede leer y escribir. Es el notepad de NeonCode: el
  store y las dos tools (`notepad` para leer y buscar, `notepad_write` para
  crear, corregir, mover, borrar y restaurar) vinieron portados tal cual, con
  sus pruebas y 150 más (260 comprobaciones); la vista se reescribió sobre Rad.
- Una nota es markdown y nada más: su primera línea es el título. Hay carpetas
  planas y un grupo «Unfiled»; las fijadas van arriba; un buscador filtra por
  contenido.
- **Se guarda sola**, un rato después de la última tecla. Los guardados van
  en fila (dos seguidos no duplican la nota) y antes de abrir otra o de irse a
  otra vista se espera al pendiente: no se pierde la última frase.
- **Nadie le pisa el borrador a nadie.** Si el agente cambia la nota abierta y
  no hay cambios sin guardar, se vuelve a leer; si los hay, queda el borrador
  y se avisa.
- Lo que borra el usuario se va del todo (y lo dice antes); lo que borra el
  agente queda una semana en la papelera y el aviso lo trae de vuelta.
- La nota se LEE dibujada (el markdown de la app, con fórmulas) y se EDITA
  como texto. En NeonCode era un editor que hacía las dos cosas a la vez
  (Milkdown), que no vino; tampoco arrastrar una nota a una carpeta, la
  selección múltiple ni «Clear all».
- El adaptador de SQLite ganó `transaction`, que el store de las notas usa
  para que mandar a la papelera, restaurar y borrar una carpeta sean todo o
  nada.
- Las notas viven en `%APPDATA%\BlackCode\tools\notes.db`, una base propia.
  Son 27 tools en 10 grupos; los agentes que tenían todas reciben solas las
  dos nuevas.

## BlackCode 0.10.0, antes Nix (2026-11-24) · núcleo 0.17.0

- **La app pasa a llamarse BlackCode.** Fran quería un nombre más genérico y
  que fuera con su estilo: el paso siguiente de NeonCode. Cambian el nombre a
  la vista, la ventana, el `.exe`, el instalador, la carpeta
  (`apps/BlackCode`), los archivos de pruebas (`tools/smoke-blackcode.*`,
  `tools/test-blackcode-*`), los comandos (`npm run blackcode`,
  `smoke:blackcode`, `pack:blackcode`…) y la variable del proveedor de
  mentira (`BLACKCODE_PROVEEDOR`). El agente de fábrica de una instalación
  nueva también se llama así.
- **No cambia, a propósito:** el `name` del paquete (`daimon`), el `appId`
  (`com.umbrovex.daimon`) y el repo `kiddshady/daimon-releases`, que es por
  donde la app instalada encuentra su actualización; y la partición del
  navegador (`persist:nix-browser`), donde están los inicios de sesión.
- **Los datos vienen enteros.** BlackCode estrena `%APPDATA%\BlackCode` y
  adopta lo de `%APPDATA%\Nix`: los agentes, los chats y las llaves (con la
  clave que las cifra), lo que guardaron las tools (los canvas, la base del
  agente, los favoritos y las pestañas del navegador) y el perfil del
  navegador, con sus inicios de sesión. No viajan los cachés ni el entorno de
  Python de `run_code`, que lleva rutas absolutas adentro y se arma solo de
  nuevo. La carpeta vieja no se toca.
- **Núcleo 0.17.0:** `rad.adoptData(nombre, { also, skip })`. `also` suma
  carpetas de la app vieja además de sus documentos; `skip(ruta)` deja afuera
  lo que no sirve copiar. Antes solo viajaban los documentos y la clave.

## Nix 0.9.0 (2026-11-24)

- **Navegador.** Un navegador de verdad en un panel al lado de la
  conversación (el botón del globo, o Ctrl+B). Es la MISMA pestaña la que usa
  el usuario a mano y la que maneja el agente: lo que uno abre lo ve el otro.
  Hasta cuatro pestañas, atrás, adelante, recargar, barra de direcciones (el
  texto suelto se busca en DuckDuckGo), favoritos y «abrir en tu navegador».
- **Seis tools para el agente** (grupo Browser): `browser_navigate`,
  `browser_read`, `browser_click`, `browser_type`, `browser_press` y
  `browser_upload`. Lee la página como texto más una lista de lo que se
  puede accionar, numerado; actúa sobre un número y vuelve a leer. Si el
  panel está cerrado, lo abre. El modelo sabe qué pestaña tiene el usuario a
  la vista y sus favoritos por nombre («abrí mi Moodle»).
- Es el navegador de NeonCode. Del lado main vino portado tal cual: sus 3000
  líneas (`agent-browser.cjs`, con tres cambiadas), los runners, las pestañas
  y favoritos guardados, y 504 comprobaciones. El panel se reescribió sobre
  Rad.
- **Sesión propia.** Las páginas viven en un perfil aparte del de la app
  (`persist:nix-browser`): los inicios de sesión quedan ahí. Solo abre http y
  https; niega cámara, micrófono, ubicación y notificaciones; cancela las
  descargas; y las páginas no tienen acceso a nada de la app.
- **La página no es parte de la interfaz:** es una capa nativa que se pinta
  encima de la ventana. Por eso, cuando la app pone algo sobre ella (un menú,
  un modal, la tarjeta de permiso de una tool) la capa se apaga y queda una
  foto de la página en su lugar; y aparece recién cuando el panel terminó de
  entrar.
- El navegador y el canvas comparten el mismo lugar: abrir uno cierra el otro.
- Lo que el agente teclea en una página no queda escrito en la fila del chat
  (por ahí pasan contraseñas).
- El humo lo prueba contra una página servida en la misma máquina, sin salir
  a internet. `RAD_SMOKE_TRAZA=1` hace que una excepción del guion diga en qué
  línea fue.
- No vino: ensanchar el panel arrastrando, mandar una captura de la página al
  chat (la app todavía no adjunta imágenes) ni descargas.

## Nix 0.8.0 (2026-11-24)

- **Canvas.** Un panel al lado de la conversación donde el agente deja un
  documento largo o un archivo de código, en vez de volcarlo en el mensaje.
  Es el canvas de NeonCode: la tool (`canvas`: create, read, edit, update,
  delete, list) y su store vinieron portados tal cual, con sus 116 pruebas y
  105 más; el panel, la barra de tarjetas y la biblioteca se reescribieron
  sobre Rad con sus mismas reglas.
- El agente corrige un canvas **por fragmentos** (`edit`), sin reescribirlo
  entero, y cada cambio sube su versión. Un documento se pinta con el markdown
  de la app (fórmulas incluidas); el código, con sus números de línea.
- Se edita a mano (Edit, Ctrl+S para guardar), se copia, se exporta a un
  archivo y se borra. **Nadie le pisa el borrador a nadie:** si el agente
  reescribe el canvas que se está editando, el borrador queda y se avisa; y
  un borrador sin guardar vuelve solo si el panel se cerró al cambiar de chat.
- Lo que borra el usuario se va del todo; lo que borra el agente queda una
  semana en la papelera, y se restaura desde el aviso o desde la biblioteca
  (el botón de la cabecera: todos los canvas de todos los chats, con
  buscador). Borrar un chat no borra sus canvas: quedan sueltos ahí.
- El panel **empuja** a la conversación, no la tapa (52 % del ancho, entre 320
  y 560 px). El hueco se reserva de un paso y lo que se mueve es el panel, con
  transform y opacidad: la conversación no se remaqueta en cada cuadro (el
  humo lo mide: dos anchos, no veinte).
- El cuerpo de un canvas no viaja en la conversación: el agente sabe cuáles
  hay por un bloque en su system prompt y los lee con la tool.
- **Quien tenía todas las tools recibe las nuevas.** Al sumar un grupo (ahora
  Canvas), el agente que tenía todas las de antes lo recibe prendido; el que
  había apagado alguna no cambia.
- Una tool que la app suma lleva su ícono desde antes (el del canvas ya
  estaba). Los canvas se guardan en `%APPDATA%\Nix\tools\canvas.db`.
- No vino: resaltado de sintaxis en el código (la app todavía no lo tiene en
  ningún lado) ni historial de versiones (allá tampoco había).

## Nix 0.7.4 (2026-11-24)

- **LaTeX en las respuestas.** Las fórmulas se dibujan con KaTeX: en bloque
  con `$$…$$` o `\[…\]`, y en línea con `$…$` o `\(…\)`. Viene con mhchem,
  así que `\ce{Fe2O3 + 2Al -> 2Fe + Al2O3}` sale como química. Los
  delimitadores y la forma de encontrar dónde cierra una fórmula son los que
  NeonCode afinó. «Cuesta $5 y $10» sigue siendo plata, un `$` adentro de un
  tramo de código sigue siendo código, y una fórmula que todavía está llegando
  se ve como texto hasta que cierra. Una fórmula ancha se desplaza sola, sin
  ensanchar la conversación.
- KaTeX corre con la CSP estricta de la app (`style-src 'self'`, sin
  `unsafe-inline`): arma nodos, nunca HTML, y `trust` va apagado. Se carga
  con la primera fórmula, no al abrir. Vive copiado en
  `renderer/vendor/katex` (`npm run katex -w daimon` lo vuelve a copiar).
- **`web_search` busca de verdad sin llave.** Fran vio al agente recibir «No
  web results found» para búsquedas con miles de resultados, y un «Unexpected
  end of JSON input». Sin llave, la tool iba a la API de respuestas
  instantáneas de DuckDuckGo, que no es un buscador: solo contesta por cosas
  con ficha propia, y para el resto devuelve vacío. Ahora lee los resultados
  web de DuckDuckGo y deja esa API de segundo intento. Y cuando la búsqueda
  no se pudo hacer, el modelo recibe un error que lo dice, no un «sin
  resultados» que nadie comprobó. Tavily y Brave, con llave, no cambian
  (todavía no hay dónde cargar esa llave en Settings).

## Nix 0.7.3 (2026-11-24)

- **Un agente nuevo nace con todas las tools prendidas** (pedido de Fran). El
  formulario de un agente nuevo trae los siete grupos prendidos, y el agente
  de fábrica también. Los agentes que ya existían no cambian: quedan como
  estaban.
- **Cada tool tiene su ícono**, como en NeonCode: es su mismo sistema, con los
  paths de su `icons.js` y el mapa de qué ícono lleva cada tool (el lápiz
  para escribir y editar, la carpeta para leer, la terminal para los comandos
  y los jobs, el ojo para la pantalla…). Las de una familia lo comparten. Una
  tool sin ícono propio lleva el genérico de siempre, la llave fija, que
  también sigue en el botón de la conversación. Están ya los íconos de las
  tools que todavía no vinieron (canvas, navegador, notas, skills, MCP).
- Varios de esos paths son de Feather Icons (MIT): el aviso viaja en el
  archivo y en `apps/Nix/THIRD-PARTY.md`, que va dentro del instalador.
- El proveedor de mentira contesta lo de siempre cuando el agente tiene tools
  y no se le pide ninguna (antes, una frase corta): ahora todos nacen con
  tools y el humo mide esa respuesta.

## Nix 0.7.2 (2026-11-24)

- **Las tools se prenden desde la conversación.** Arriba a la derecha del
  chat hay un botón que dice cuántas tools lleva el agente («6 tools», o
  «Tools: off») y abre un menú con los siete grupos, para prender y apagar
  cada uno, todos o ninguno. El cambio vale desde el mensaje siguiente.
  Con la 0.7.1 Fran vio «no tools» en sus dos agentes: tenían todos los
  grupos apagados, que es como nacen, y el único interruptor estaba al final
  del formulario del agente, que hay que scrollear para verlo.
- Se comprobó contra la lista pública de Venice que «GLM 5.3 Flash
  Uncensored» declara que acepta tools (y casi todos los demás también): no
  era el modelo.
- El humo prende y apaga tools desde ese menú y manda un pedido que las usa, y
  le prende tools desde el formulario a un agente que ya existía.

## Nix 0.7.1 (2026-11-24)

- **La barra de estado dice cuántas tools lleva el agente** («· 15 tools», o
  «· no tools»). Fran les preguntó a dos agentes si tenían tools y dijeron que
  no: las tools nacen apagadas en cada agente y, desde el chat, no había forma
  de saber si el modelo las estaba recibiendo. La cuenta es la que viaja en el
  pedido: cero si el modelo elegido no las acepta.
- **Humo en modo real** (`npm run smoke:nix:real`, y dentro de `npm run
  smoke`). El humo de siempre corre con el proveedor de mentira, que deja sin
  ejercer lo que une la interfaz con un proveedor de verdad. Este abre Nix sin
  él, con las dos APIs reemplazadas por un servidor local: guarda las llaves,
  manda un mensaje con un agente de Anthropic y otro de Venice que tienen
  todas las tools, y mira que el pedido las lleve con su protocolo, que la
  llamada corra y que su resultado vuelva. No toca la red ni gasta un token.
  Con las tools prendidas, las 18 viajan y corren, también en la app
  empaquetada: el reporte de Fran no se pudo reproducir como un defecto.

## Nix 0.7.0 (2026-11-24)

- **Ocho tools más, y son 18.** Se suman a los grupos que se prenden por
  agente: procesos en segundo plano (`job_start`, `job_output`, `job_kill`,
  en Commands), correr código (`run_code`, en Code), bases SQLite (`db_query`
  y `sqlite_query`, en Databases), abrir cosas (`os_open`, en Desktop) y mirar
  la pantalla (`screen_capture`, en Screen, sola en su grupo).
- **Siguen viniendo de NeonCode, portadas tal cual**, con sus comentarios. Las
  pruebas de los jobs vinieron con el código; las de `run_code`, SQLite y las
  capturas son nuevas, porque allá no tenían (486 comprobaciones entre las
  cuatro familias).
- **Los jobs sobreviven al turno.** Un servidor o un proceso largo queda
  corriendo mientras el chat sigue, se lee y se mata por su id, y el modelo de
  cualquier chat ve en su system prompt los que siguen vivos. Al cerrar Nix se
  matan todos, con su árbol de procesos.
- **`run_code` corre Python o Node** en una carpeta que se conserva de una
  llamada a la otra, con entorno virtual y `pip` a pedido. Las imágenes que
  deja (un gráfico) aparecen en la fila de esa llamada, sin abrirla.
- **SQLite sin módulo nativo.** NeonCode usaba `better-sqlite3`, que hay que
  recompilar con cada Electron; acá es `node:sqlite`, el que viene con Node,
  detrás de un adaptador que le da a las tools lo mismo que tenían.
- **El modelo ve la pantalla.** `screen_capture` saca un monitor o una ventana
  (por título, por el job que la abrió o por pid), y la imagen llega al modelo
  y a la fila del chat: el usuario ve lo mismo que vio el modelo. Con
  Anthropic viaja adentro del resultado de la llamada; con Venice, en un
  mensaje aparte, y solo a los modelos que Venice declara que aceptan
  imágenes (a los demás no se les ofrece la tool).
- **Lo que guardan las tools** (la carpeta de `run_code`, la base del agente)
  queda en `%APPDATA%\Nix\tools`.
- El humo de Nix recorre las tools nuevas con el proveedor de mentira:
  `os_open` anota lo que habría abierto en vez de abrirlo, y la pantalla que
  se captura es un degradé, no el escritorio. Con `RAD_SMOKE_KEEP=1` deja la
  carpeta de datos para mirarla y `RAD_SMOKE_TIMEOUT` estira su tope.
- Los defectos que vinieron con el código están anotados en
  `apps/Nix/docs/tools.md`, sin tocar. Sigue sin probarse con un modelo de
  verdad.

## Nix 0.6.0 (2026-11-23)

- **Tools: un agente puede actuar en la PC.** Diez para empezar, en tres
  grupos que se prenden por agente: archivos (`fs_read`, `fs_write`,
  `fs_edit`, `fs_delete`, `code_search`), comandos (`shell_exec`,
  `cmd_exec`) y web (`fetch`, `web_search`, `http_request`). Un agente sin
  ninguna prendida conversa como siempre.
- **Vienen de NeonCode, portadas tal cual.** El código de cada tool, el
  despachador, el corte de bucles y los textos de guardrail se trajeron de
  NeonCode 1.11.3 sin reescribir, con sus comentarios y sus pruebas (469
  comprobaciones entre las tres familias). Fran aprobó publicarlo. Lo que
  cuenta qué vino y qué no está en `apps/Nix/docs/tools.md`.
- **Un solo registro de lo que corrió, y lo leen tres.** Cada llamada deja
  una fila en la conversación con su estado (corriendo, hecha, fallida,
  rechazada, cancelada o cortada por repetirse), que se abre para ver lo que
  devolvió. Debajo de la respuesta va el contador del turno, también cuando
  no corrió ninguna. Y el modelo recibe ese mismo registro al final de cada
  pedido, que es donde decide.
- **Permiso.** De fábrica, cada llamada muestra una tarjeta con lo que va a
  correr y, si toca un archivo, el diff; se puede aprobar, rechazar o tildar
  «no preguntar más en este chat». En Settings se pasa a modo automático, que
  no pregunta. No hay límite de carpetas ni filtro de comandos: la única
  barrera es esa tarjeta.
- **Los dos proveedores tienen su loop.** El de Anthropic, con su formato; el
  de Venice, con el de OpenAI, para los modelos que Venice declara que aceptan
  tools (los demás conversan, y el formulario del agente lo dice). Un turno
  admite 15 rondas que cambien algo; las de pura lectura no se cobran. Al
  llegar al tope, la última ronda sale sin tools y la app declara el corte.
- **Sin probar con un modelo de verdad.** Todo se probó contra servidores
  locales y el proveedor de mentira, sin gastar un token.
- No vinieron todavía: deshacer, mandar un mensaje a mitad del turno, jobs,
  `run_code`, SQLite, canvas, notas, memoria, subagentes, MCP, skills,
  navegador y tareas programadas. Tampoco el detector de «dije que lo hice»,
  que es la única medida que juzga texto.

## Nix 0.5.0, antes Daimon (2026-11-23)

- **La app pasa a llamarse Nix** (así se llamaba la gatita de Fran). Cambian
  el nombre de la ventana, del ejecutable, del instalador y de los accesos
  directos, los textos de la interfaz, la carpeta del repo (`apps/Nix`) y
  los comandos (`npm run nix`, `smoke:nix`, `shots:nix`, `pack:nix`).
- **Los datos vienen solos.** La carpeta de datos sale del nombre de la app,
  así que Nix estrena una; la primera vez que abre copia de la de Daimon los
  agentes, los chats y las dos llaves de las APIs, que se siguen leyendo sin
  pegarlas de nuevo (lo nuevo del núcleo, abajo). La carpeta vieja no se toca.
- **No cambian** el nombre del paquete (`daimon`), el `appId`
  (`com.umbrovex.daimon`) ni el repo de releases
  (`kiddshady/daimon-releases`): es por donde la Daimon instalada encuentra
  esta versión y se actualiza a Nix sola.
- El agente con que arranca una instalación nueva se llama Nix. El de una
  instalación que ya existía no se toca: es un dato del usuario.

## @rad/core 0.16.0 (2026-11-23)

- **`rad.adoptData()` trae también lo cifrado.** Cuando una app cambia de
  nombre, sus datos se copian de la carpeta vieja, pero lo que había cifrado
  con `safeStorage` (una llave de una API) quedaba ilegible: Chromium cifra
  con una clave maestra que vive en el «Local State» de la carpeta de
  usuario, y la carpeta nueva estrenaba la suya. Ahora, al adoptar, se copia
  también ese archivo, y la app arranca con la misma clave. Solo si la
  carpeta nueva todavía no tiene uno (nunca pisa una clave en uso), y solo
  sirve antes de `app ready`: `adoptData` va arriba de todo en el main, y
  avisa por consola si se la llama tarde. Probado de punta a punta con el
  núcleo de verdad: una app adopta los datos de otra y lee un secreto que la
  otra cifró.


## Daimon 0.4.0 (2026-11-23)

- **Las vistas pasan a la titlebar, como pestañas, y se va el rail** (pedido
  de Fran, como en Umbra). Chat, Agents y Settings son lo primero de la
  barra, alineadas con la hoja; la activa muestra su nombre y las otras el
  ícono, con el nombre en el tooltip. El ancho que ocupaba el rail queda
  para el panel de chats, la conversación y lo que se abra al lado más
  adelante (el canvas).
- **La titlebar ya no dice «Daimon»**: arranca directo con las pestañas. La
  barra de abajo sigue diciendo en qué vista estás.

## @rad/core 0.15.0 · Rad 0.14.0 (2026-11-23)

- **Pestañas de vistas en la titlebar:** `createShell({ nav: 'titlebar' })`.
  Hasta acá las vistas solo podían ir en el rail; ahora también adentro de
  la titlebar, dejándole todo el ancho al escenario. La pestaña activa
  despliega su rótulo (la caja se abre de 0fr a 1fr, sin animar anchos a
  mano) y las demás quedan en el ícono, con el rótulo en el tooltip. Una
  vista sin ícono muestra el rótulo siempre. Las flechas a los lados las
  recorren, y de lo que ocupan no se arrastra la ventana. `nav` vale
  `'rail'` (por defecto), `'titlebar'` o `'none'`; `rail: false` sigue
  andando. Anatomía nueva: `.rad-tabs`, `.rad-tab`, `.rad-tab-label`,
  `.rad-tab-text`.
- **`title: false`** saca el nombre de la app de la titlebar.
- Las tres pieles visten las pestañas (classic 0.5.4, glass 0.1.5, mono
  0.1.3): la activa es la gota de vidrio del rail en glass y mono, y lleva
  el tinte del acento en classic.
- La vitrina (0.14.0) las muestra con `RAD_SHOWCASE_NAV=titlebar`, y el
  humo corre así su segunda pasada con cada piel: que no quede rail, que el
  escenario gane el ancho, que las plegadas midan lo mismo y no dejen ver su
  rótulo, y que el rótulo de la que se elige se despliegue de a poco.

## Daimon 0.3.1 (2026-11-23)

- **El ícono de verdad: el «Radar».** Dos aros cortados en lados opuestos y
  un punto en el centro, una presencia detectada. Lo eligió Fran entre
  diecisiete candidatas, con el oficio del ícono de NTX tal cual: baldosa
  negra con su degradé, tinta blanca de punta redonda y el resplandor en dos
  pasadas. Reemplaza la medialuna provisoria. Es el mismo dibujo, con su
  resplandor, en todos los tamaños del .ico (de 16 a 256) y en el de 1024.
- El kit de íconos (`tools/icon-kit.mjs`) suma lo que hacía falta para
  hornearlo sin dependencias: `rasterizeGlow` (copias desenfocadas del
  dibujo detrás del trazo, con un gaussiano de verdad en chico y tres
  promedios móviles en grande), `sdArc` (un arco de puntas redondas) y
  `gradient` (el color de una capa puede ser un degradé). El ícono de la
  vitrina sale idéntico byte a byte.

## Daimon 0.3.0 (2026-11-23)

- **Daimon se instala y se actualiza sola.** Tiene su repo de releases
  (`kiddshady/daimon-releases`, con el OK de Fran) y el aviso de versión
  nueva del núcleo: no baja nada sola, no dice «estás al día», e instala en
  silencio al tocar Restart (o al cerrar). Hasta acá solo se podía abrir
  desde el repo, con `npm run daimon`.
- **About tiene un botón para buscar una actualización ahora** (pedido de
  Fran: como el de NeonCode). Es un solo botón que cambia de oficio: buscar,
  bajar la que encontró, y reiniciar para instalarla. Al lado dice qué pasó,
  también cuando no hay nada («You’re on the latest version») y cuando no se
  pudo buscar. Mientras busca o baja, la tarjeta muestra el anillo de carga;
  el porcentaje de la descarga se escribe en su lugar, sin relevar el texto,
  y el botón no cambia de ancho con el rótulo. Abierta desde el repo no hay
  de dónde actualizar, y lo dice.
- El humo recorre los estados dándole al módulo los eventos que mandaría el
  núcleo (no se publica nada para probar), y contra la app empaquetada la
  búsqueda le pregunta a GitHub de verdad.

## @rad/core 0.14.0 (2026-11-23)

- **`rad.updates.check()` dice qué encontró.** Devolvía la versión o
  `null`, y con eso un botón «Buscar actualizaciones» no podía distinguir
  «estás al día» de «acá no hay updater» ni de «no se pudo buscar». Ahora
  devuelve `{ supported: false, reason }` fuera de la app instalada
  (`'dev'`, `'portable'`, `'disabled'`, `'missing'`) o
  `{ supported: true, available, version, error }`. Ninguna app usaba lo
  que devolvía: el aviso de `wireUpdates()` va por eventos y no cambia.

## Daimon 0.2.0 (2026-11-23)

- **La interfaz está en inglés.** Todo lo que se lee: las vistas, los
  formularios, los menús, los avisos, los errores de los dos proveedores y
  las notas de los modelos, y también lo que pone el núcleo (los botones de
  la ventana, los de un confirm), con `lang: 'en'`. El código y los
  comentarios siguen en castellano. Un chat todavía sin nombre que se había
  guardado como «Chat nuevo» pasa a «New chat», y la lista de modelos de
  Venice guardada (que traía las notas en castellano) se vuelve a pedir.
- **La fuente de código es Roboto Mono**, la que viaja con Rad: bloques de
  código, ids de modelos, datos. Antes quedaba la Cascadia de la piel.
- **El selector de agente dice solo el nombre**, como un select (pedido de
  Fran, como en Umbra). Antes llevaba debajo el proveedor y el modelo, y un
  modelo de nombre largo («Venice · DeepSeek V4.1 Flash 1017 Uncensored») se
  salía del botón y de la columna. Con qué modelo habla el agente lo dicen
  la cabecera de la conversación y la barra de estado.
- **Un modelo de nombre largo ya no tapa el chevron del select** (el arreglo
  es del núcleo, abajo). Además el formulario del agente es más ancho: los
  modelos de Venice se distinguen por el final del nombre, así que tienen
  que verse enteros.
- Los textos que no entran se cortan con puntos suspensivos en vez de salirse
  de su caja: el título de un chat en la lista (se metía debajo del botón de
  acciones), el de la conversación y su subtítulo, y el nombre y el modelo de
  la tarjeta de un agente. Era el mismo defecto del select.
- El humo comprueba que no quede texto en castellano a la vista ni en los
  rótulos (lo que escribe el guion va en inglés y sin acentos), que la mono
  sea Roboto Mono cargada de verdad, que el selector diga solo el nombre y
  que ningún texto largo se salga de su caja. Cada prueba nueva se vio
  fallar con el código roto.

## @rad/core 0.13.0 · Rad 0.13.0 (2026-11-23)

- **Idioma de los textos del núcleo:** `rad.start({ lang: 'en' })`. El
  núcleo pone pocos textos por su cuenta (los botones de la ventana, los de
  un `confirm`, el aviso de actualización, el placeholder de un select),
  pero una app en inglés no podía mostrarlos en castellano. Sin `lang`
  salen en castellano, como siempre. El renderer lo ve en `rad.lang`, el
  núcleo lo pone en el `lang` del documento, y los textos viven en
  `renderer/strings.js`. Un idioma que no existe frena el arranque.
- **Select: una etiqueta que no entra ya no tapa el chevron.** La celda del
  texto se achicaba con el botón, pero el texto (que no parte renglón) medía
  entero y se salía de la celda, por encima del chevron. Ahora se corta con
  puntos suspensivos, el chevron queda en su lugar, y el botón muestra la
  etiqueta entera en su tooltip (solo cuando está cortada). Fran lo vio en
  Daimon con un modelo de Venice de nombre largo.
- La vitrina (0.13.0) suma en Controles un select en un campo angosto, y el
  humo mide que la etiqueta se corte, que no llegue al chevron y que el
  tooltip la traiga entera; falla con el CSS de antes.

## Daimon 0.1.1 (2026-11-23)

- **La llave de Anthropic se comprueba contra la API, no se adivina.** La
  0.1.0 avisaba «es una llave de usuario: la API la rechaza» mirando cómo
  empezaba la llave, y era falso: la Console crea llaves personales que
  sirven si se las ata a un workspace al crearlas. Fran creó una así, la
  guardó y el aviso seguía. Ahora Daimon le pregunta a la API si la acepta,
  con un pedido que no gasta nada (listar un modelo), al guardarla y al abrir
  Ajustes:
  - mientras pregunta lo dice, la tarjeta muestra el anillo de carga y la
    llave todavía no figura como buena;
  - si la API la acepta, lo dice (y recién ahí el punto va en verde);
  - si la rechaza, dice por qué según lo que contestó la API: no es válida,
    se deshabilitó o venció (401); no está atada a un workspace (400), con la
    indicación de elegirlo al crearla; o no tiene permiso (403). Debajo va lo
    que dijo la API, tal cual;
  - si no se pudo comprobar (sin conexión, o la API anda mal), lo dice sin
    darla por mala, y hay un botón para comprobar de nuevo.
  Lo que la API ya contestó queda en memoria por llave (por su huella, nunca
  la llave) y no se vuelve a preguntar cada vez que se abre Ajustes.
- Ya no se rechaza al pegar lo que no empieza con `sk-ant-`: alcanza con que
  sea un texto largo y sin espacios. Si sirve o no, lo dice la API.
- La llave de Venice no se comprueba: su lista de modelos no pide llave, así
  que no hay un pedido gratis que la pruebe. Figura como guardada.
- El humo recorre cada resultado contra el proveedor simulado (incluida la
  llave «de usuario» que la API acepta, y falla si vuelve el aviso viejo), y
  `test-daimon-provider` prueba la comprobación de verdad contra el servidor
  local: qué pide, qué decide con cada respuesta y que nunca manda un mensaje.

## Daimon 0.1.0 (2026-11-23)

La primera app permanente hecha con Rad (`apps/Daimon`): un chat con IA
donde se arman varios agentes. Es un prototipo angosto, para ver si la idea
convence antes de invertirle más.

- **Agentes.** Cada uno tiene su nombre, su proveedor, su modelo y sus
  instrucciones, y sus propios chats. Se crean, se editan y se borran (el último no: siempre hay
  con quién hablar). Arranca con uno, para escribir sin armar nada.
- **Chats.** Se crean, se renombran y se borran, desde el botón de cada fila
  o con click derecho. Borrar pide confirmación. El título sale del primer
  mensaje hasta que se lo renombra.
- **La conversación.** La respuesta llega de a poco y se puede frenar; lo que
  había llegado queda. Markdown básico (títulos, negrita, cursiva, listas,
  citas, tablas, links y bloques de código con su botón de copiar), armado
  nodo por nodo: lo que escribe el modelo nunca se interpreta como HTML, y
  mientras llega solo se toca el bloque que cambió. Todo el texto se puede
  seleccionar. Enter manda, Shift+Enter baja de renglón.
- **Solo conversa:** sin herramientas. El pedido va en el proceso principal y
  el texto llega al renderer de a poco, por el puente.
- **Dos proveedores, y cada agente elige el suyo.**
  - *Anthropic* (Opus 5.5, Sonnet 5.5, Haiku 5.5 y Fable 5.2), con el SDK
    oficial. Si el modelo declina, la API reintenta sola con otro
    (`fallbacks`), menos en Haiku, que no lo tiene.
  - *Venice*, a pedido de Fran, que tiene tokens ahí. Su API es compatible
    con la de OpenAI y se habla con `fetch`, sin dependencia nueva. La lista
    de modelos no está escrita: se le pide a Venice al guardar la llave y se
    vuelve a pedir cada unas horas (sin llave de Venice, Daimon no llama a
    nadie). El pedido apaga el system prompt que Venice antepone por su
    cuenta, así las instrucciones del agente son las únicas.
  - En el formulario del agente, cada proveedor tiene su select de modelos y
    los dos se relevan en la misma celda.
- **Las llaves,** una por proveedor, se pegan en Ajustes y se guardan
  cifradas con `safeStorage`, en documentos que el renderer no puede leer.
  Nunca quedan en claro: al renderer le llega una pista para reconocerlas. Si
  una no se puede descifrar, dice que hay que pegarla de nuevo en vez de
  darla por buena, y avisa si lo que se pegó es una llave de usuario de
  Anthropic (`sk-ant-usr`), que la API rechaza. Si al agente abierto le falta
  la llave de su proveedor, el chat lo dice arriba del campo para escribir.
- Un documento por chat: abrir la app no lee todas las conversaciones.
- Piel mono, fija. Sin actualizaciones hasta que tenga su repo de releases.
  El ícono es provisorio.
- **Pruebas, sin gastar un token.** El humo (`tools/smoke-daimon.mjs`) corre
  contra un proveedor simulado y mide: crear y editar un agente, crear un
  chat, mandar un mensaje, ver llegar la respuesta de a poco, frenarla,
  cambiar de chat, borrar uno mientras contesta, renombrar, guardar las dos
  llaves (y que no queden en claro en el disco), un agente de Venice con su
  modelo, y que todo siga ahí al reabrir. `tools/test-daimon-provider.mjs`
  prueba los dos proveedores de verdad contra un servidor local que habla el
  protocolo de cada API: qué mandan, cómo leen el streaming (con los eventos
  partidos), cómo frenan y qué dicen cuando algo falla.

## @rad/core 0.12.0 · Rad 0.12.0 (2026-11-23)

Tres piezas que pidió la primera app de verdad. Ninguna cambia una API que
ya existiera.

- **Listas que se ponen al día por clave** (`reconcile()`, en
  `/@core/list.js`). Una lista que ya se ve no se rehace: el item que sigue
  es el mismo nodo y viaja a su lugar, el que se va se esfuma en el suyo
  (fuera del flujo, mientras los demás se acomodan) y el nuevo entra
  fundiéndose cuando el que se iba casi no se ve. El primer llenado no entra
  animado. Un nodo solo se mueve en el DOM si no está donde tiene que estar.
- **Menú contextual** (`contextMenu()`, en `/@core/menu.js`). El click
  derecho abre el menú con la esquina en ese punto, con los items de lo que
  se clickeó (sirve delegado: una vez en la lista). Sin items no abre nada,
  y nunca deja pasar el de Chromium. Desde el teclado sale junto al elemento,
  con el primero activo, y al cerrar el foco vuelve a donde estaba.
  `openMenu()` acepta `at` (un punto o una caja) en vez de `anchor`.
- **Borrar un documento** (`rad.store.remove()` en el main, `removeDoc()` en
  el renderer). Se van el archivo y su `.bak`. Va por la misma cola que los
  guardados: uno que estaba pendiente ya no se escribe, y uno que venía en
  vuelo termina antes y no lo resucita.
- Los documentos con `_` quedan dichos como lo que son: del proceso
  principal. El núcleo guarda ahí el lugar de la ventana y una app puede
  guardar lo que el renderer no tiene que ver.
- La vitrina muestra las listas y el menú contextual en Movimiento, y el
  humo los mide con las tres pieles: el viaje cuadro por cuadro, que la fila
  que se va no salte, que reordenar mueva los nodos en vez de rehacerlos, y
  dónde sale el menú. Con el viaje apagado a propósito, el humo falla.

## @rad/core 0.11.0 · Rad 0.11.0 (2026-11-23)

- **La vitrina pasa a llamarse Rad a secas.** Fran no quería el «Vitrina» en
  el nombre de la app instalada. Cambian el `productName`, el `.exe`
  (`Rad.exe`), el título de la ventana y el instalador
  (`Rad-Setup-<versión>.exe`). El `appId` y el repo de releases son los
  mismos, así que la instalada se actualiza sola. Adentro del repo sigue
  siendo «la vitrina» (`apps/showcase`): es su papel, no su nombre.
- **`rad.adoptData('Nombre viejo')`** (núcleo). La carpeta de datos sale del
  `productName`: una app que cambia de nombre arrancaría de cero. Esto copia
  los datos de la carpeta vieja si la nueva todavía no existe, a un temporal
  que se renombra al final (o queda entera o no queda). No pisa nada, no
  borra la vieja y se puede dejar para siempre. Va antes del primer uso del
  store. Con su prueba en `test-store` (y la prueba falla con el código roto).
- `test-update` acepta `--after "<.exe>"` para cuando la versión nueva le
  cambia el nombre al ejecutable.

## Rad Vitrina 0.10.1 (2026-11-23)

- Sale con @rad/skin-mono 0.1.2: los colores de estado a pleno, el rojo
  hondo en cerrar y en el botón destructivo, y el halo de color en los
  puntos de los toasts.

## @rad/skin-mono 0.1.2 (2026-11-23)

- **El halo de los puntos de un toast, de su color.** El de «sin tipo» es
  blanco, y esa regla les ganaba a las de glass por la capa (no por la
  especificidad): los puntos verde, ámbar y rojo salían con halo blanco, que
  les lavaba el color. Lo vio Fran. Ahora cada uno brilla de lo suyo.

## @rad/skin-mono 0.1.1 (2026-11-23)

- **Los colores de estado, a pleno.** Listo, atención y error eran pasteles
  (`#8fcfab`, `#dfc085`, `#e58e93`) y sobre negro y gris se leían casi blancos:
  Fran los pidió más notorios. Ahora son color de verdad (`#2fc27a`, `#eca21f`,
  `#ef4f58`): en una piel sin color, lo único que lo lleva tiene que verse.
- El rojo que rellena (el botón destructivo y la pastilla de cerrar) es uno
  más hondo, `--skin-danger-fill` (`#c92a35`), con letra clara encima en vez
  de la oscura de glass. El de texto y puntos queda más claro para leerse
  sobre el vidrio (5,6:1 sobre el fondo).

## @rad/core 0.10.0 · Rad Vitrina 0.10.0 (2026-11-23)

- **Botones de ventana en pastilla.** Fran los pidió como los de sus apps de
  Opal: rectángulos redondeados más chicos, separados del canto, en vez del
  bloque que llegaba hasta el borde. El botón sigue ocupando todo el alto y
  llegando a la esquina (con la ventana maximizada, tirar el mouse a la
  esquina sigue cerrando); lo que se pinta es una pastilla adentro.
- Cambio de anatomía para las pieles: el fondo del hover y el rojo de cerrar
  van en `.rad-winbtn::before`, no en el botón. El anillo del teclado también
  va en la pastilla, así no se corta contra el canto de la ventana. Perillas:
  `--rad-a-winbtn-plate` (el alto) y `--rad-a-winbtn-air` (el aire a los lados).
- Classic y glass ya la visten; mono la hereda de glass sin tocar nada.

## @rad/core 0.9.0 · @rad/skin-mono 0.1.0 · Rad Vitrina 0.9.0 (2026-11-23)

- **Mono, una piel nueva.** Glass sin color: vidrio oscuro acromático donde
  toda la luz es blanca (el canto, el foco, el resplandor, el anillo de
  carga). El telón ya no deja pasar color sino claridad. El blanco va en
  líneas y halos, no en superficies: lo prendido (el primario, el switch) es
  vidrio encendido y no un bloque blanco. Los colores de estado se quedan,
  más apagados.
- **Una piel puede heredar de otra** (`extends` en el manifiesto): el núcleo
  sirve la base en `/@base/` y la que hereda la importa entera y pone solo lo
  que cambia. Mono son dos archivos chicos sobre glass, y un arreglo en glass
  le llega sola. El verificador sigue la herencia.
- Glass ya no tiene el color del acento escrito a mano en sus resplandores:
  salen del token, que es lo que deja que otra piel la herede.

## @rad/core 0.8.0 · Rad Vitrina 0.8.0 (2026-11-23)

- **El anillo de carga**, una pieza nueva del núcleo: `setBusy(el, true)` hace
  que una luz con resplandor recorra el reborde de lo que está trabajando.
  Fran la vio en una barra de otra app y quiso tenerla.
- Va a la misma velocidad en todo el recorrido: es un contorno en SVG con
  trazos que avanzan, no un degradado cónico girando (que en algo ancho se
  arrastra por el medio y pega un latigazo en las puntas).
- Todos los anillos van en fase con la hora del documento: dos cosas que
  cargan a la vez giran juntas, y volver a prender uno que se estaba yendo lo
  releva sin salto. Entra y sale fundiéndose, sigue el redondeo de su dueño
  (también en una píldora) y marca `aria-busy`.
- Colores, grosor, resplandor y vuelta son perillas `--rad-a-busy-*`. Glass
  le pone cola violeta y cabeza de hielo.
- En la vitrina: Movimiento → Cargando. En el humo: la luz avanza lo que
  marca su vuelta, los trazos comparten la cabeza, dos anillos van en fase y
  al apagar no queda nada. Esa prueba encontró el primer bug: con un número
  en una punta de la animación y un `calc` en la otra no hay interpolación, y
  la luz quedaba quieta sin dar ningún error.

## Rad Vitrina 0.7.1 (2026-11-23)

- **Se retira la piel cyberpunk.** Fran la probó y el estilo cyberpunk puro no
  le cerró para la interfaz de una app. Quedan classic y glass. El código de
  la piel está en el historial (`ceefd16`), y lo que dejó sigue valiendo: una
  piel puede traer sus propias entradas, y el humo no le exige respiro de
  scrollbar a una piel sin esquinas redondeadas.
- Si la vitrina tenía guardada una piel que ya no existe, abre con classic.

## @rad/skin-cyberpunk 0.1.0 · Rad Vitrina 0.7.0 (2026-11-23)

- **Cyberpunk, la tercera piel.** Neón sobre negro y todo a filo: cian para lo
  principal, magenta para lo que cambia (el foco, la selección, el modal) y
  amarillo para lo clave. Los tres cuadraditos de la titlebar son la firma.
  Bahnschrift para la interfaz, etiquetas en mayúsculas, el radio es un rombo
  y el switch un bloque que cruza.
- Los planos no se separan con sombra sino con una línea de luz, y lo que
  flota resplandece. Los botones van completos y no hay cuadrícula de fondo
  (Fran ya había sacado las dos cosas de este estilo); las líneas de monitor
  van casi invisibles.
- **Entradas propias de una piel**, sin tocar el núcleo: el menú y el tooltip
  se despliegan desde el borde por donde nacen, el toast desde la derecha y
  el modal se enciende como un monitor, desde una raya en el medio.
- El humo ya no le exige respiro de scrollbar a una piel sin esquinas
  redondeadas.

## @rad/core 0.7.1 · Rad Vitrina 0.6.1 (2026-11-23)

- **El respiro de la scrollbar.** En algo que scrollea y tiene las esquinas
  redondeadas, el pulgar llegaba hasta la punta y la curva lo cortaba (Fran lo
  vio en la hoja de glass). El núcleo suma la perilla `--rad-a-scroll-inset`:
  cuánto se separa la pista de las dos puntas. La declara quien redondea y
  vale solo para ese elemento, no para los scrolls de adentro.
- Glass la usa en la vista (la hoja es redonda de los cuatro lados), el menú,
  el modal y el textarea; classic, en el menú, el modal y el textarea.
- El humo comprueba que la pista tome el respiro de su dueño y que no se herede.

## @rad/core 0.7.0 · @rad/skin-glass 0.1.0 · Rad Vitrina 0.6.0 (2026-11-23)

- **Glass, la segunda piel.** Vidrio ahumado sobre una luz lejana: el fondo de
  la ventana es un telón casi negro con tres campos de color apagados, el
  chrome vive directo sobre él y el escenario es una hoja que lo deja pasar.
  Los campos son pozos tallados, el primario es el único vidrio con luz propia,
  y lo que flota (menús, toasts, tooltips, el velo del modal) esmerila de
  verdad lo que tiene atrás.
- **Contrato v4: las superficies 1 a 3 pueden ser translúcidas.** `surface-0`
  sigue opaca. El verificador mide las otras compuestas sobre ella. No hay
  tokens nuevos: classic no cambió.
- Lo que el vidrio pidió y cómo se resolvió sin tocar el núcleo: el escenario
  se pinta opaco (el velo sobre el mismo telón, alineado) para que el fundido
  entre vistas siga tapando; el canto de la hoja va en un `::after` por encima
  de las vistas; el escenario aísla su apilado para no pintarse sobre un
  modal; y lo que esmerila entra y sale solo por opacidad.
- La vitrina tiene un **selector de piel** (la vista Pieles): se cierra y
  vuelve a abrir con la elegida, y se acuerda. `RAD_SKIN=<id>` la fuerza.
- El **humo corre una vez por piel**, y la segunda pasada comprueba que la
  vitrina se acordó de la piel. Las esperas del guion salen de las duraciones
  de la piel, y se suma una comprobación: una vista tiene que tapar.
- `npm run shots -- <piel>`: capturas de la vitrina escena por escena, para
  diseñar una piel mirándola.

## @rad/core 0.6.1 · Rad Vitrina 0.5.2 (2026-11-23)

- Actualizaciones desde GitHub (`updater.cjs` + `wireUpdates()`), probadas de
  punta a punta: la 0.5.1 instalada encontró la 0.5.2, avisó, la bajó con el
  botón, se instaló en silencio y el humo pasó entero sobre la versión nueva.
- `tools/release.mjs` publica verificando contra lo que quedó en GitHub;
  `tools/test-update.mjs` prueba una actualización real.
- La vitrina publica en `kiddshady/rad-releases` (0.5.0, 0.5.1 y 0.5.2) y
  muestra su versión en Datos.

## Rad Vitrina 0.5.0, la primera empaquetada (2026-11-23)

- electron-builder 26 en el monorepo. La vitrina se empaqueta con su bloque
  `build`, y los paquetes `@rad/*` entran al asar como dependencias normales:
  el asar quedó con el núcleo, la piel, las fuentes y la app, nada más (384 KB).
- Instalador NSIS (`Rad Vitrina-Setup-0.5.0.exe`) con los campos del
  ejecutable de Kidd Shady · Umbrovex Systems.
- Ícono horneado desde el código con la baldosa estándar: un núcleo y su
  anillo, en los colores de classic. `tools/icon-kit.mjs` dibuja cada tamaño a
  su tamaño y arma el .ico (PNG de 128 para arriba, DIB abajo);
  `tools/icon-sheet.py` lo compara con los íconos de las otras apps.
- La ventana usa el `.ico` en Windows, igual que el ejecutable.
- `npm run smoke:pack` corre las dos pasadas del humo contra la app
  empaquetada: pasaron enteras, con el protocolo leyendo desde el asar.

## @rad/core 0.5.2 (2026-11-23)

- Los tooltips ya no quedan pegados al recorrer rápido con Tab. Cerrar algo
  que todavía venía entrando daba vuelta su animación de CSS; al rato el
  temporizador de la entrada lo asentaba (apagaba la animación), eso
  cancelaba la vuelta y el elemento quedaba entero, abierto y fuera de toda
  salida. Ahora la salida a mitad de la entrada es una animación propia
  encima, desde la opacidad que tiene, y sale del DOM al terminar o al
  vencer su plazo, pase lo que pase. Nada se asienta mientras se va.
- Lo que ya terminó de entrar (el modal, que nunca se asienta) sigue
  saliendo con su salida propia.
- El humo recorre los tooltips cerrándolos a mitad de la entrada con
  distintas esperas, y comprueba la salida del modal.

## @rad/core 0.5.1 (2026-11-23)

- El relevo de un texto (la statusbar, el subtítulo, el valor de un select)
  ya no encima las dos frases: lo viejo sube apenas y se va del todo, y
  recién ahí entra lo nuevo subiendo desde abajo. Antes el nuevo asomaba con
  el viejo todavía al 9 %.
- La frase nueva ya no salta de costado en el lado derecho de la
  statusbar: los ítems del relevo se alinean al lado de su celda. Antes nacía
  contra la izquierda del ancho de la vieja y saltaba 50 px al irse esta.
- El humo mide el relevo cuadro por cuadro (las dos opacidades y el borde
  del texto con un Range, no de la caja) y muestra sus datos también cuando
  falla.

## @rad/core 0.5.0 · @rad/skin-classic 0.5.0 (2026-11-23)

La etapa 5: classic completa.

- Campos (`.rad-field`, `.rad-input`, etiqueta y pista) con su propio estado
  de foco: en un campo de texto Chromium prende `:focus-visible` también con
  el mouse, así que ahí no va el anillo de teclado. Sin flechitas en los de
  número ni manija para estirar en los de texto largo.
- `setFieldError()`: el renglón del error se despliega y se pliega, y el
  mensaje se releva si cambia.
- Check, radio y switch dibujados: el input nativo queda adentro, invisible
  pero vivo (teclado, formularios, lectores de pantalla). El tilde se dibuja,
  el punto crece y el pulgar viaja.
- `createSelect()`: un select propio que despliega un menú del ancho del
  botón, abre con el elegido activo, saltea los deshabilitados y resuelve la
  trampa del ancla. El menú suma items con tilde (`checked`).
- `.rad-iconbutton`, con estado apretado (`aria-pressed`).
- Classic los viste: los campos son un pozo un escalón más abajo que la
  hoja, y el contorno pasa al acento al enfocarlos.
- La vitrina suma la vista Controles con un formulario de verdad, y lo
  provisorio (el campo de la nota, los botones de ícono) pasa a ser del núcleo.
- El humo prueba cada control: el tilde entero, el pulgar que viaja, un solo
  radio por grupo, el deshabilitado, el select con teclado y el error que se
  despliega y se pliega.

## @rad/fonts 0.2.0 · @rad/core 0.4.2 · @rad/skin-classic 0.4.2 (2026-11-23)

- Cada app elige sus fuentes al arrancar: `rad.start({ fonts: { mono:
  'roboto-mono' } })`. La elegida va adelante y la de la piel queda de
  reserva. Sin elección, manda la piel.
- `@rad/fonts/catalog.json` lista las fuentes y para qué rol sirve cada una
  (`roboto-mono`, `cascadia-mono`). Un id que no existe frena el arranque con
  la lista de los que hay.
- El núcleo carga el CSS de la fuente elegida, la pide explícitamente y
  espera a que esté antes de entrar.
- Classic ya no carga Roboto Mono: su mono sigue siendo Cascadia.
- El humo corre la segunda pasada con Roboto Mono elegida.

## @rad/fonts 0.1.0 · @rad/core 0.4.1 · @rad/skin-classic 0.4.1 (2026-11-23)

- Nuevo paquete `@rad/fonts`, con Roboto Mono variable (pesos 100 a 700,
  normal e itálica, latin y latin-ext; licencia OFL). Se sirve en
  `rad://app/@fonts/` y cualquier piel o app la carga con
  `@import url('/@fonts/roboto-mono.css')`.
- Va con `font-display: block`, y el arranque espera a `document.fonts.ready`
  antes de entrar: el texto nunca cambia de forma ya a la vista.
- Classic la carga y la vitrina muestra Cascadia Mono y Roboto Mono lado a
  lado. El mono de classic sigue siendo Cascadia hasta decidirlo.
- El verificador de pieles sigue los `@import` absolutos (`/@fonts/`, `/@core/`).

## @rad/core 0.4.0 · @rad/skin-classic 0.4.0 (2026-11-23)

La etapa 4: el guardado y el puente.

- Store de documentos JSON: temporal único, cola por documento, `.bak` del
  anterior, reintentos ante EPERM/EBUSY/EACCES, y un documento roto se
  aparta y se recupera del `.bak` en vez de pisarse. Lo pendiente baja al
  disco antes de salir.
- `openDoc()` en el renderer: `get`, `set`, `patch`, `update`, `on`, con los
  valores por defecto mezclados si el archivo es viejo.
- La ventana se acuerda de su lugar, su tamaño y si estaba maximizada, y
  vuelve al centro si su monitor ya no está.
- Instancia única.
- Puente de la app: `rad.handle` / `rad.send` en el main, `rad.invoke` /
  `rad.on` en el renderer, solo por canales `app:*`.
- Los links a la web se abren en el navegador del sistema.
- `hold()`: el arranque espera a que la app arme su interfaz, para que no
  aparezca de golpe después del fundido de entrada.
- `RAD_DATA` para correr con datos descartables.
- `npm test` prueba el store con node pelado; el humo abre la vitrina dos
  veces sobre los mismos datos y la primera sale por el cierre normal.

## @rad/core 0.3.1 (2026-11-23)

- El toast que se va ya no baja de golpe antes de deslizarse. La pila está
  anclada abajo y, al sacarlo del flujo, se achicaba y se lo llevaba (52 px
  con tres toasts); el último, que la dejaba vacía, se cortaba contra el
  borde de la ventana. Ahora sale anclado por abajo y se queda en su lugar.
- Lo que se cierra antes de pintar su primer cuadro de entrada se va directo,
  en vez de aparecer entero para desvanecerse.
- El humo ya no depende de quien esté usando la PC: su ventana no toma el
  foco, no recibe el mouse real y sigue pintando aunque esté tapada.

## @rad/core 0.3.0 · @rad/skin-classic 0.3.0 (2026-11-23)

La etapa 3: lo que flota.

- Capa de overlays hermana de la raíz, con una pila que decide quién atiende
  el Escape, y `place()` para colocar junto a un ancla dándose vuelta si no
  entra.
- `present()` / `dismiss()`: entrada, asentado y salida. Cerrar algo que
  todavía venía entrando da vuelta la entrada desde donde iba.
- `flip()`: lo que cambia de lugar viaja con transform.
- Tooltips con `data-rad-tip` (y atajo opcional), con espera la primera vez y
  enseguida las siguientes.
- Menús con teclado completo, items deshabilitados, peligrosos y separadores,
  y la trampa del ancla resuelta.
- Modales con la app inert atrás, Tab que da la vuelta y foco que vuelve; y
  `confirm()`.
- Toasts que se apilan, viajan al acomodarse, se frenan con el mouse y nunca
  pasan de cuatro.
- `.rad-button` en el núcleo, con variantes primaria, peligrosa y callada.
- Contrato v3: anchos de menú, modal, toast y tooltip. Las perillas de
  anatomía (`--rad-a-*`) no son tokens y una piel las puede pisar.
- El humo prueba todo esto desde adentro de la vitrina.

## @rad/core 0.2.0 · @rad/skin-classic 0.2.0 (2026-11-23)

La etapa 2: el shell y el router.

- `createShell()`: titlebar propia con minimizar, maximizar/restaurar (los
  íconos se relevan) y cerrar; rail con indicador que viaja y navegación con
  flechas; escenario; statusbar de dos lados.
- `createRouter()`: vistas que se montan al primer uso y quedan vivas con su
  scroll. El cambio es un fundido con la nueva quieta debajo; dos cambios
  seguidos apilan bien, y una vista que vuelve sube desde donde iba.
- `motion.js`: duraciones y curvas leídas de los tokens, plazo de red en toda
  salida y `swapText()`, el relevo chico de un texto.
- La raíz apaga su animación de entrada al terminar, para no retener opacidad
  ni transform.
- Contrato v2: cinco tokens de medidas del shell (`titlebar-height`,
  `rail-width`, `statusbar-height`, `control-height`, `icon-size`).
- El puente expone la piel y la versión del núcleo, y avisa al maximizar.
- Classic viste el shell: chrome sobre el fondo y el escenario como una hoja
  un escalón más arriba.
- El humo corre un guion adentro de la vitrina: mide el fundido cuadro por
  cuadro, la ida y vuelta, el apilado, la statusbar, el indicador y el scroll.

## @rad/core 0.1.0 · @rad/skin-classic 0.1.0 (2026-11-23)

La etapa 1: el esqueleto.

- El monorepo con workspaces de npm: el núcleo, la piel classic y la vitrina.
- El contrato de tokens v1: 54 tokens en superficies, texto, acento, estado,
  líneas, scroll, forma, espacio, tipografía, elevación y movimiento.
- La ventana sin flash: nace fuera de pantalla, se muestra ahí y a los 200 ms
  se muda a su lugar, con el fondo de la piel desde el primer frame.
- El protocolo `rad://` que sirve el núcleo, la piel y la app desde un solo
  origen, leyendo con fs para que ande también empaquetado.
- El puente `window.rad` con los controles de ventana.
- El arranque del renderer: el contenido entra recién con la ventana en su lugar.
- Lo nativo de Chromium reemplazado: foco, selección y scrollbar propios, y el
  esfumado del scroll por lado.
- La piel classic: grafito, acento azul acero, sombras suaves.
- Verificadores del núcleo y de las pieles, y el humo de la vitrina.
