# Las tools de BlackCode

Un agente con tools prendidas puede actuar en la PC: leer y escribir archivos,
correr comandos (también en segundo plano), correr código, consultar bases
SQLite, usar la web, abrir cosas y mirar la pantalla. Este documento cuenta
cómo está armado, de dónde viene cada parte y qué falta.

## De dónde viene

Casi todo es código de NeonCode 1.11.3, portado tal cual (no reescrito): cada
función llegó con los comentarios que explican por qué existe, y con sus pruebas.
Fran aprobó publicarlo el 23/11/2026. Cada archivo de `main/tools/` dice en su
encabezado de qué parte de NeonCode salió y qué se le adaptó.

| Archivo | Qué es |
|---|---|
| `defs.cjs` | Las definiciones de las tools (nombre, descripción, argumentos) y sus dos formatos |
| `motor.cjs` | El despachador: por acá pasa TODA llamada. Registro, corte de bucles, permiso |
| `guardas.cjs` | Lo que la app le dice al modelo sobre lo que corrió, y lo que limpia de lo que escribe |
| `sesion.cjs` | La sesión de un turno: presupuesto de rondas y qué va al principio y al final de cada pedido |
| `base.cjs` | Carpeta de trabajo, escritura atómica, salida acotada de un proceso |
| `fs.cjs`, `diff.cjs` | `fs_read`, `fs_write`, `fs_edit`, `fs_delete` y el diff de la tarjeta de permiso |
| `ver.cjs` | `fs_view`: mirar una imagen, las páginas de un PDF o un video en cuadros |
| `shell.cjs` | `shell_exec` (PowerShell) y `cmd_exec` |
| `jobs.cjs` | `job_start`, `job_output`, `job_kill`: procesos que siguen vivos después del turno |
| `code.cjs` | `run_code`: un fragmento de Python o de Node, en una carpeta que se conserva |
| `sqlite.cjs` | `db_query` (la base propia del agente) y `sqlite_query` (un archivo que ya existe) |
| `search.cjs`, `code-search-worker.cjs` | `code_search`, que corre en un proceso aparte |
| `web.cjs` | `fetch`, `web_search`, `http_request` |
| `abrir.cjs` | `os_open`: abre un archivo, una carpeta o una URL como lo haría el usuario |
| `captura.cjs` | `screen_capture`: una foto de un monitor o de una ventana, que el modelo ve |
| `canvas.cjs`, `canvas-store.cjs` | `canvas`: documentos y código en el panel de al lado, y su base |
| `notas.cjs`, `notes-store.cjs` | `notepad` y `notepad_write`: la libreta del usuario, y su base |
| `delegar.cjs` | `delegate`: los subagentes |
| `agentes.cjs` | `ask_agent`: encargarle algo al agente de otra PC (el transporte es `main/enlace.cjs`) |
| `memoria.cjs` | `remember` y `recall`: la memoria (la memoria en sí es `main/memoria.cjs`) |
| `skills.cjs` | `skill` y `create_skill`: las skills (las skills en sí son `main/skills.cjs`) |
| `navegador.cjs`, `browser/` | Las seis `browser_*` y el navegador que manejan (`agent-browser.cjs`), con su preload de sesión |
| `index.cjs` | Arma todo y es lo único que conoce el chat |

Los loops de cada proveedor están en `main/anthropic.cjs` y `main/venice.cjs`.
Son nuevos: se escribieron para BlackCode siguiendo las reglas de los de NeonCode y la
documentación de cada API.

## Los grupos

Las tools se prenden por grupo y por agente. Un agente nuevo nace con todas
prendidas (desde la 0.7.3; los de antes quedaron como estaban). Hay dos
lugares para cambiarlas: el botón de arriba a la derecha de la conversación (dice
cuántas lleva el agente y su menú cambia cada grupo) y el formulario del
agente. La barra de estado repite la cuenta.

| Grupo | Tools |
|---|---|
| Files | `fs_read`, `fs_view`, `fs_write`, `fs_edit`, `fs_delete`, `code_search` |
| Commands | `shell_exec`, `cmd_exec`, `job_start`, `job_output`, `job_kill` |
| Code | `run_code` |
| Databases | `db_query`, `sqlite_query` |
| Web | `fetch`, `web_search`, `http_request` |
| Browser | `browser_navigate`, `browser_read`, `browser_click`, `browser_type`, `browser_press`, `browser_upload` |
| Desktop | `os_open` |
| Screen | `screen_capture` |
| Canvas | `canvas` |
| Notes | `notepad`, `notepad_write` |
| Subagents | `delegate` |
| Memory | `remember`, `recall`, `chat_search`, `chat_read` |
| Skills | `skill`, `create_skill` |
| Tasks | `schedule` |
| Images (opcional) | `generate_image` |
| Other agents (opcional) | `ask_agent` |

Images y Other agents son **opcionales**: uno gasta plata del usuario en cada
llamada y el otro hace cosas en otra PC, así que no entran en «todas» (un agente nuevo nace sin ellos, y a los que ya
existen no se les suman). Se prenden a mano, por agente.

Desde la 0.21.0 hay además **un grupo opcional por cada servidor MCP**
conectado («MCP: <nombre>»), con las tools que ese servidor ofrezca. Ver «Los
servidores MCP».

La pantalla va sola en su grupo: es lo más privado que una tool puede mirar
(lo que haya abierto, sin elegir qué), y se prende aparte de todo lo demás.

## La idea que ordena todo

Hay **un** registro de lo que pasó en el turno (`run.steps`) y lo leen los tres
que importan:

- **el modelo**, en un bloque que la app le pone al final de cada pedido;
- **las filas** de la conversación, una por llamada, con su estado;
- **el contador** que va debajo de la respuesta.

Si alguno dijera otra cosa, uno de los tres estaría mintiendo. Y la app enuncia
hechos, nunca juicios: «este turno no corrió ninguna tool» es siempre verdad;
«el modelo mintió» es una acusación que un falso positivo destruye.

El problema que esto ataca es que un modelo diga «listo, ya lo hice» sin haber
llamado nada. No es un problema de moral del modelo sino de dónde está la
evidencia: por eso el registro va al final del pedido, que es donde el modelo
decide, y no solo en el system prompt.

## Cómo corre una llamada

1. El modelo pide una tool. El loop del proveedor se la pasa a la sesión.
2. Si los argumentos no se pueden leer o no tienen la forma de la tool, no
   corre nada: queda su fila como fallida y el modelo recibe qué llegó.
3. El despachador (`runTool`) resuelve las rutas a absolutas una sola vez,
   anota el paso, y corta si el turno ya se frenó o si esa llamada viene
   repitiéndose en bucle.
4. En modo manual, la interfaz muestra la tarjeta de permiso con lo que va a
   correr y, si es un archivo, el diff. Un «no» deja la fila como rechazada.
5. Corre la tool. Un resultado que empieza con `error:` cuenta como fracaso
   aunque la tool no haya tirado.
6. El resultado vuelve al modelo, y la fila pasa a su estado final.

## Las medidas de guardrail

Los números son los del documento de guardrails de NeonCode.

| | Qué hace | En BlackCode |
|---|---|---|
| M1 | Cada llamada deja un paso con su desenlace | Sí |
| M2 | Filas con estado y contador incondicional | Sí |
| M3 | La última ronda va sin tools y la app declara el corte | Sí |
| M4 | El registro del turno al final de cada pedido | Sí |
| M5 | El protocolo de tools en el system prompt, con una línea de puente que las instrucciones del agente no pueden borrar | Sí |
| M6 | El registro de los turnos anteriores viaja plegado (`<tools_ran>`) | Sí |
| M7 | Una llamada escrita como texto se rescata y se corre | Sí, en el loop de Venice |
| M8 | Detectar «dije que lo hice» sin tools y pedir una revisión | **No.** Es la única que juzga texto, y tuvo tres postmortems por falsos positivos |
| M9 | Corte de bucles (la misma llamada fallando, o devolviendo lo mismo) | Sí |
| M10 | Pedir que se corran los tests después de editar código | No |
| M11 | Compactar un chat que no entra en el contexto | No |
| M12 | El recordatorio de arranque, cuando todavía no corrió nada | Sí |

## Lo que cada una guarda, y dónde

Las tools tienen su carpeta al lado de los documentos de la app:
`%APPDATA%\BlackCode\tools`.

- `code-workspace\`: la carpeta donde corre `run_code`. Se conserva de una
  llamada a la otra, con el entorno virtual de Python que arma la primera vez
  que se le pide un paquete (`pip`). Para Python hace falta tenerlo instalado;
  para Node se usa el de la propia app.
- `agent.db`: la base de `db_query`. Es una sola para todos los agentes.

SQLite es `node:sqlite`, el que viene con Node, y no `better-sqlite3` como en
NeonCode: no hay módulo nativo que recompilar con cada Electron. Dos cosas que
aquel traía y este no: `UPDATE` o `DELETE` con `LIMIT`, y la función
`soundex()`.

Los jobs viven fuera de los turnos: sobreviven al turno y al chat que los
arrancó (hasta 8 a la vez), el system prompt de cada turno lista los que siguen
vivos, y al cerrar la app se matan todos, con su árbol de procesos.

## El canvas

El agente deja ahí lo largo (un documento, un archivo de código) en vez de
volcarlo en el mensaje. Cómo está armado:

- **El cuerpo no viaja en la conversación.** El modelo sabe qué canvas tiene
  este chat por un bloque de su system prompt (`## Open canvases`, solo título,
  id y versión) y lee el contenido con `read`. El bloque se arma al empezar el
  turno, no en cada ronda.
- **Edición por fragmentos.** `edit` usa el mismo motor que `fs_edit`; `update`
  reemplaza todo y queda para cuando hace falta. La tarjeta de permiso de
  `edit`, `update` y `delete` muestra el cambio.
- **Su base es propia** (`canvas.db`, al lado de `agent.db`), porque con
  `db_query` el modelo puede hacer lo que quiera con la otra.
- **Dos formas de borrar.** El usuario borra del todo. El agente manda a una
  papelera que dura 7 días (en modo automático nadie aprobó ese borrado).
- **Los canales del panel** (`canvas:lista`, `:todos`, `:abrir`, `:guardar`,
  `:borrar`, `:restaurar`, `:exportar`, `:huerfanos`) están en `chat.cjs` y no
  se acotan a un chat: la biblioteca del usuario muestra todos. La tool sí.
- **Cada agente, sus canvas** (1.8.0). En NeonCode había un solo agente (Neo),
  así que «la biblioteca entera» eran todos suyos; acá hay varios, y Fran pidió
  que no se crucen. La tool solo ve los canvas de los chats de SU agente
  (`esSuyo` en `canvas.cjs`, con `agenteDeChat` que llega por `configurar`):
  `list` con scope «all» lista los de todos sus chats, `read` abre también los
  de otro chat suyo (solo lectura), y `delete` borra solo uno de sus chats. El
  de otro agente da «not found», y la tarjeta de permiso tampoco lo muestra.
  `edit` y `update` siguen acotados al chat, como siempre.
- **De quién es un canvas** (1.8.2). En la 1.8.0 el dueño salía solo del chat,
  y un canvas «sin chat» no era de nadie: Zac no encontraba dos que el panel
  mostraba. Un canvas queda sin chat de dos formas: se borra su chat (la app
  lo desengancha para no perderlo) o lo crea una tarea programada (que no
  tiene chat). Hasta la 1.18.0 también al borrar el agente entero. Ahora cada canvas guarda su agente al
  nacer (`agent_id`, columna agregada por `ALTER` en las bases que ya
  existían), y al desenganchar un chat se anota el agente en los que no lo
  tenían (`canvas:huerfanos` recibe `{ chats, agente }`). El dueño es ese
  agente; si no lo tiene, el de su chat; y un huérfano viejo, sin agente ni
  chat, es de TODOS (decisión de Fran). Borrar un chat no borra sus canvas:
  siguen siendo de su agente (también decisión de Fran).
- **Borrar un agente se lleva sus canvas** (1.18.1, Fran: «que se lleve todo a
  la tumba»). `agente:enterrar` recibe `{ agente, chats }` y
  `removeByAgent` borra de verdad, sin papelera (ya no queda quién los vea ni
  los restaure): los que anotan ese agente, los de antes de la 1.8.2 que no
  lo anotaban si su chat era de él, y los de la papelera. Un huérfano viejo
  sin agente ni chat no es de nadie conocido y queda. Los canvas de agentes
  borrados antes de la 1.18.1 siguen en la base.
- La interfaz está en `renderer/canvas.js`. Un documento se pinta con
  `markdown.js`; el código va sin resaltado.

## Las notas

La libreta del usuario, que el agente lee y escribe.

- **Dos tools y no una con `action`:** `notepad` solo lee (y por eso sus
  rondas no se cobran y repetirla no cuenta como bucle); `notepad_write`
  cambia cosas. Leer pide `query` porque la libreta crece sin techo.
- **Una nota es su texto:** no hay columna de título. La primera línea es el
  título, acá y en lo que lee el modelo.
- **Base propia** (`notes.db`), con la papelera en una tabla aparte, para que
  ninguna consulta «resucite» una nota borrada.
- **Dos formas de borrar,** como en el canvas: el usuario borra del todo; el
  agente manda a la papelera (7 días) y puede restaurar.
- **No hay un bloque de notas en el system prompt:** el modelo se entera de lo
  que hay llamando a `notepad`.
- Si la base no abre, las dos tools no se ofrecen (se decide antes del turno).
- Los canales de la vista (`notas:*`) están en `chat.cjs`; los cuerpos, en
  `notas.cjs` (`ipc`). Cuando el agente escribe, la vista se entera por
  `notas:evento`. La interfaz está en `renderer/notas.js`.

## El navegador

Un navegador de verdad, en un panel, que comparten el usuario y el agente.

- **La página es una capa nativa** (`WebContentsView`), no DOM ni `<webview>`
  (una webview heredaría el preload de la app, con todo su IPC). El proceso
  principal la pinta sobre el hueco que le deja el panel; el panel le manda
  dónde está ese hueco (`browser:bounds`) cada vez que cambia.
- **Como tapa todo**, la interfaz la apaga cuando pone algo encima («eclipse»,
  en `renderer/navegador.js`) y deja una foto de la página. Sin eso la tarjeta
  de permiso de una tool queda tapada y el turno colgado. También se apaga con
  otra vista de la app al frente y al minimizar.
- **Sin CDP para leer:** corre un script en cada frame de la página y arma un
  texto con lo visible y la lista de lo accionable (`ref_N`). Paginado: 12.000
  caracteres y 120 elementos por página.
- **Las tools exigen el panel abierto:** si no lo está, se lo piden a la
  interfaz (`browser:open`) y esperan hasta 3 segundos.
- **Sesión propia** (`persist:nix-browser`), sin preload de la app, con
  sandbox. http y https (sin esquema escrito va https, salvo a una dirección
  local o privada, que va por http; un `http://` explícito se respeta), y los
  `.html` del disco (abajo). Permisos negados; descargas del usuario a su
  carpeta Descargas con un toast, y las que dispara una tool del agente
  (mientras corre y 10 s después) canceladas (1.56.0);
  `alert`/`confirm`/`prompt` neutralizados (un `alert` congelaba la pestaña).
- **Las páginas locales** (1.7.0, pedido de Fran: que un agente le muestre en el
  panel una página que armó). Solo `.html`, y solo los abren la barra,
  `browser_navigate` (ruta absoluta, `file:///…` o relativa a la carpeta del
  chat si existe) y las pestañas que vuelven. Lo abierto así marca su carpeta
  como raíz: la página carga lo que está en ella y en sus subcarpetas (salvo
  las que empiezan con punto; con una raíz demasiado ancha, como la de un disco
  o la del usuario, solo esa carpeta) y nada de la carpeta de la app. Lo hace
  cumplir `ses.protocol.handle('file', …)` en la sesión de las pestañas: si no
  se pudo poner, no se abre ninguna. Una página web no lleva nunca a una local
  (link, `window.open` ni redirección). Probado de punta a punta con un
  Electron de verdad: lo de afuera sale 403 y la prueba falla con el filtro
  roto.
- **En el system prompt:** los favoritos por nombre y la pestaña que el
  usuario tiene a la vista (título y dirección, no el contenido).
- Pestañas, favoritos e historial se guardan en `%APPDATA%\BlackCode\tools`
  (`browser-pestanas.json`, `browser-favoritos.json`,
  `browser-historial.json`).
- **El historial** (desde la 0.18.0, `main/tools/historial.cjs`): por dónde se
  anduvo, para volver. Una entrada por dirección (volver a una página la sube y
  le suma una vez), hasta 1500; entran las páginas http(s) del marco principal
  y los cambios de dirección de una SPA, también las que abrió el agente (la
  pestaña es la misma). Lo que la app reabre sola al arrancar no cuenta como
  visita. El motor avisa (`onVisita`: `did-navigate`,
  `did-navigate-in-page` y `page-title-updated`, porque el título llega
  después). **Es del usuario: ninguna tool lo lee** (un título es texto que
  escribe la página; lo cuida `tools/test-blackcode-historial.mjs`). Su
  ventana (el reloj de la barra) busca, saca una entrada y lo vacía; canales
  `browser:hist-list|hist-remove|hist-clear|hist-open`.
- **Las scrollbars de las páginas son flotantes** (desde la 0.18.0), como en
  Prism: la feature `OverlayScrollbar` de Chromium. La clásica reservaba un
  carril con flechas pegado al borde de la capa, y las esquinas redondeadas se
  lo comían. Desde Electron 44 eso se decide antes de que corra `main.cjs`:
  el flag tiene que venir en la línea de comandos. Los scripts lo pasan, y la
  app instalada que arranca sin él se relanza una vez con él
  (`apps/BlackCode/main.cjs`). Las scrollbars de la app no cambian: las dibuja
  el núcleo, y una con estilo nunca es flotante.
- **Las de las páginas con estilo propio también son flotantes** (desde la
  1.32.11). El flag solo alcanza a las barras sin estilo: las que la página
  dibuja con `::-webkit-scrollbar`, como las de Drive y Gmail, seguían siendo
  clásicas. El preload de las páginas (`chrome-preload.cjs`) busca las que
  ocupan un carril y les pone `scrollbar-width: thin`, que hace que Chromium
  ignore el estilo. Busca por medida y no con un CSS para todas: así no
  aparecen las que la página escondió a propósito (los carruseles) ni cambian
  las normales. Lo que la página agrega o muestra se revisa en el mismo cuadro,
  antes de dibujarse, y una vez cada medio segundo pasa una revisión entera de
  respaldo. Lo prueba `tools/test-blackcode-barras.mjs`.
- Con `screenshot: true`, `browser_read` le manda al modelo una foto de la
  página, si el modelo ve (igual que `screen_capture`).

## Las imágenes

Hay dos caminos, y no son el mismo:

- **Las que hace `run_code`** (un gráfico guardado en su carpeta) se le
  muestran **al usuario**, en la fila de esa llamada. El modelo recibe la
  lista de archivos, no la imagen.
- **Las de `screen_capture`** se le muestran **al modelo** y además al
  usuario, que ve exactamente lo que vio el modelo. La foto se reescala a 1568
  px de lado largo y viaja en JPEG. Con Anthropic va adentro del resultado de
  esa llamada; con Venice, que no admite imágenes en un resultado, en un
  mensaje aparte detrás de los resultados de la ronda. Para leer letra chica,
  el modelo pide una `region` de una captura anterior y el recorte se hace
  sobre los píxeles reales.

Un modelo de Venice que no declara que acepta imágenes no recibe `screen_capture`, aunque
el agente la tenga prendida: la imagen le llegaría igual y Venice rebotaría el
pedido entero. Los de Anthropic ven todos.

Las imágenes quedan guardadas con el chat (hasta 4 por llamada), así que un
chat con muchas capturas pesa.

## El presupuesto de rondas

Un turno admite 15 rondas que corran algo que no sea leer. Las rondas de pura
lectura no se cobran («leer no es entregar»), con un tope de 45 vueltas reales.
Al llegar al tope, la ronda siguiente sale sin tools y con un aviso: el modelo
escribe qué hizo de verdad y qué quedó sin hacer, y el contador lo dice.

## Permiso

Dos modos, en Settings: **manual** (pregunta antes de cada llamada; es el de
fábrica) y **automático** (no pregunta nunca). En manual, la tarjeta tiene «no
preguntar más en este chat», que dura hasta cerrar la app.

La tarjeta abre con el foco en el panel, no en «Allow» (1.62.0): aparece sola,
muchas veces mientras el usuario escribe, y el Enter o la barra que venía
tecleando la aprobaba sin que la leyera. Con Tab se llega a los botones. Pasar a
automático, y prender «Let it act» en la voz o en Telegram, piden confirmación.

La excepción son las tools de un servidor MCP con «Ask before each call»
prendido (así nace cada servidor): preguntan también en automático. «No
preguntar más en este chat» vale también para ellas.

Y `schedule` cuando crea o borra una tarea: pregunta **siempre**, y ahí «no
preguntar más en este chat» no cuenta (ver «Las tareas programadas»).

En una llamada de voz la regla es otra: lo que actúa lo decide
`main/tools/llamada-politica.cjs` con el nivel de cada grupo (Off, Ask o
Allow), la tarjeta va sin «no preguntar más» pero con «Allow for this call»
(que vale para todo el grupo hasta que la llamada termina), vence a los 20 s,
y una llamada del celu no muestra ninguna (ver «La llamada de voz»).

Lo que queda guardado de los argumentos en la fila va sin contraseñas
(`argsParaFila` en `motor.cjs`): las claves con nombre de secreto, las de una
URL o una cadena de conexión, las de un JSON adentro de un texto y, siempre, el
`text` de `browser_type` (desde acá no se sabe si el campo era de contraseña).
La salida de una tool no se tapa: si una la imprime, queda.

**No hay más rejas que esa.** No hay límite de carpetas ni filtro de comandos:
una tool puede leer o escribir cualquier ruta que pueda el usuario de Windows y
correr cualquier comando. Es la decisión de NeonCode, y viene con el código.

## Lo que el modelo recibe cuando hay tools

Para que las rutas sean reales y no adivinadas, el system prompt lleva el
usuario de Windows, las carpetas de inicio, Escritorio, Documentos y Descargas
y la carpeta de trabajo. Eso sale hacia el proveedor (Anthropic o Venice) en
cada pedido de un agente con tools. La fecha y la hora ya no van ahí (desde la
1.4.0): van adelante de cada mensaje del usuario. Ver «La hora de cada
mensaje».

## La carpeta de trabajo

Desde la 0.17.0 **cada chat tiene la suya**. Es donde corren los comandos de su
agente y contra qué se resuelven sus rutas relativas.

- **Dónde vive.** En la entrada del chat (`carpeta`, en el documento de los
  chats que guarda la interfaz). Viaja en cada pedido (`chat:enviar`), la
  sesión arranca ahí (`crearSesion({ cwd })`) y el final del turno devuelve
  dónde quedó parado el agente (`carpeta` en los eventos `fin` y `error`):
  si hizo `cd`, se movió ese chat y ningún otro.
- **La de inicio.** Donde nace un chat nuevo. Se cambia en Settings (canal
  `chat:carpeta-inicio`) y se guarda en el documento de las tools. Cambiarla
  no mueve los chats que ya tienen mensajes o una carpeta elegida; el chat
  vacío que seguía en la de inicio sí la sigue. Un chat cuya carpeta ya no
  existe usa la de inicio en su próximo turno, y el botón lo avisa.
- **Se ve.** Debajo del campo para escribir hay un botón con la carpeta del
  chat; su menú deja elegir otra (el diálogo del sistema, canal
  `chat:elegir-carpeta`), abrirla en el Explorador, copiar la ruta o volver a
  la de inicio. Mientras el agente responde no se puede cambiar.
- **Por qué.** Hasta la 0.16.0 había una sola carpeta para toda la app, que se
  movía con el `cd` de cualquier agente, se guardaba y no se mostraba en
  ningún lado: un agente terminaba parado donde lo había dejado otro, y no
  había forma de saberlo ni de cambiarlo sin pedírselo al agente. Quien
  actualiza arranca con esa última carpeta como carpeta de inicio.
- Un subagente arranca en la carpeta de su padre en ese momento, y lo que se
  mueva no mueve al padre (eso no cambió).

## Las imágenes generadas

Desde la 0.19.0: `generate_image`, en `main/tools/imagenes.cjs`. Es de
BlackCode (NeonCode no la tenía). El proveedor es Venice: con una sola llave da
todo su catálogo de modelos de imagen.

- **La llave** es la de Venice que la app ya guarda cifrada (la de los agentes
  de Venice). No hay otra, ni va por el entorno.
- **Los modelos no están escritos en el código**: se le piden a Venice
  (`GET /models?type=image`), con el tope del prompt, los formatos y el precio
  de cada uno, y se guardan diez minutos. El que se usa: el que pide el agente
  (`model`), si no el de Settings, si no el que Venice marca como
  predeterminado.
- **Lo que pide** (`POST /image/generate`): `model`, `prompt`, y si vienen,
  `negative_prompt`, `aspect_ratio`, `resolution`, `style_preset`, `seed`,
  `variants` (1 a 4); siempre `return_binary: false`, `format: 'webp'`,
  `hide_watermark: true`. No manda `width`/`height`: hay modelos que los
  rechazan. La respuesta trae `images`, una lista de base64.
- **Gasta plata en cada llamada.** Por eso el grupo es opcional, los subagentes
  no la tienen, la tarjeta de permiso dice con qué modelo y cuánto sale
  (`vista`, con el precio de la lista de Venice), y hay un tope de 8 imágenes
  por turno entre todas las llamadas (en modo automático nadie mira cada una).
- **El filtro de contenido adulto** de Venice (`safe_mode`: borronea lo que
  clasifica como adulto) es un interruptor de Settings, prendido de fábrica.
  **No es un parámetro de la tool**: el agente no lo puede cambiar. Si Venice
  devolvió la imagen borroneada (`x-venice-is-blurred`), se le dice al agente.
- **Las imágenes van a archivos**, en `%APPDATA%\BlackCode\tools\images\<año-mes>\`,
  y a la fila del chat va la ruta (`imagenes: [{ name, archivo }]`). Las
  capturas van adentro del documento del chat, en base64; con imágenes
  generadas un chat pasaría a pesar decenas de MB. La interfaz las pide por su
  ruta (`imagenes:ver`) cuando la fila se acerca a la vista, y el proceso
  principal solo le da archivos de esa carpeta (`esMia`). El formato se decide
  por los primeros bytes, no por lo que se pidió.
- **El modelo no recibe la imagen**, salvo que pase `look: true` y vea: el que
  la juzga es el usuario, y mandársela cuesta tokens. El resultado se lo dice
  («no describas lo que no miraste»).
- **Lo que queda para los turnos siguientes.** Entre turnos el modelo no
  vuelve a ver el resultado de ninguna tool: recibe un registro de qué corrió
  (`<tools_ran>`, en `guardas.cjs`). Para una imagen eso no alcanzaba: Opus
  5.5 dijo la ruta y el formato (los había visto), y al turno siguiente, sin
  encontrarlos en el registro, se retractó creyendo que los había inventado.
  Desde la 0.19.1 la tool deja un `detalle` con la fila (el prompt ENTERO, el
  modelo, el formato, la semilla y si la miró) y el registro lo lleva, junto
  con la ruta de cada archivo: `generate_image(<prompt>) -> ok · model … ·
  16:9 · seed … · you did not look at it · saved: <ruta>`. Y el encabezado
  del registro dice, para todas las tools, que trae la llamada y no lo que
  devolvió.
- **La semilla.** Si el agente no pasa una y pide una sola imagen, la elige
  la tool y se la dice: Venice no devuelve la que usó, y sin ella no se puede
  repetir ni variar una imagen que gustó. Con varias variantes no se manda.
- **Los errores de Venice se traducen**: sin saldo (402), prompt rechazado (422,
  con el `suggested_prompt` si vino), demasiados pedidos (429), modelo sin
  lugar (503), modelo solo para Pro.
- **En el humo no hay Venice**: los modelos son dos de mentira y la imagen es un
  PNG de 256 px armado acá, con un color que sale del prompt.
- Settings: la tarjeta «Image generation» (el modelo, con su precio, y el
  filtro). Canales `imagenes:modelos|ver|abrir|mostrar|guardar-como`; lo
  elegido queda en el documento `imagenes`.
- Lo que no está: agrandar una imagen y quitarle el fondo como operaciones
  propias (no se verificaron en la documentación de Venice).

### Editar una imagen que ya existe

Desde la 0.22.0, la misma tool. Con `input_images` no genera: edita.

- **Los endpoints** (documentación de Venice leída el 25/11/2026; los marca
  como experimentales). Una imagen: `POST /image/edit` con `model` e `image`.
  Varias: `POST /image/multi-edit` con `modelId` (el campo se llama distinto)
  e `images`; la primera es la base y las demás son de referencia. Las imágenes
  viajan en base64 adentro del JSON. **La respuesta es la imagen en binario**,
  no un JSON como en `/image/generate`. No hay semilla, variantes, prompt
  negativo ni estilo: si el agente los pasa, no viajan.
- **Los modelos** son otra lista: `GET /models?type=inpaint` (es pública: no
  pide llave). De cada uno se toma el precio (`pricing.inpaint`, o el de la
  resolución), cuántas imágenes acepta (`constraints.maxInputImages`; si
  falta, 3, y 1 cuando `combineImages` es false) y si cobra las imágenes de
  entrada (`pricing.inputImages`: cuántas incluye y cuánto sale cada una
  más). El de fábrica es `firered-image-edit`. En Settings se elige con «Model
  for editing» (`modeloEdicion` en el documento `imagenes`); un modelo de
  generar no edita, son ids distintos.
- **Qué se puede pasar en `input_images`.** Una ruta (contra la carpeta del
  chat) de un PNG, JPEG o WebP, o `attachment:N`: la enésima imagen que el
  usuario adjuntó en ese chat (`attachment:last`, la última). **Los adjuntos
  no se copian al disco** (Fran decidió antes no sacarlos del documento del
  chat): llegan al proceso principal con el pedido de cada turno, y
  `chat.cjs` se los deja a la tool en `run.adjuntas`. Para que el agente no
  los cuente a ojo, si tiene `generate_image` cada mensaje con imágenes lleva
  al pie una nota con sus números (`[For generate_image, the image attached to
  this message is attachment:1.]`). Sirve también con un modelo que no ve.
- **Lo que se revisa antes de pedir:** el formato por los primeros bytes (un
  GIF no se edita), menos de 25 MB, y entre 65.536 y 33.177.600 píxeles, con el
  ancho y el alto leídos de la cabecera (`medidas`). Y contra el modelo: el
  largo de la instrucción, cuántas imágenes, la proporción (`auto`, o nada, es
  la de la imagen de entrada: no se manda) y la resolución.
- **Lo que deja:** un archivo nuevo en la misma carpeta de imágenes. El
  original no se toca. Una edición cuenta como una imagen para el tope del
  turno. En el `detalle` de la fila van las `entradas`, y el registro del
  turno siguiente dice `edited from <ruta o attachment:N>`.
- **La tarjeta de permiso** dice que edita, con qué modelo, qué imágenes se le
  mandan a Venice (con sus medidas) y cuánto sale.
- **`enhance_prompt`** (un modelo que reescribe la instrucción mirando la
  imagen, con costo aparte) no se usa ni es un parámetro de la tool.
- En el humo los modelos de edición son dos de mentira, y la «editada» es otro
  PNG cuyo color sale de la instrucción y de las imágenes de entrada.

## Los subagentes

`delegate` (grupo Subagents, desde la 0.13.0) le pasa un trabajo a un
**subagente**: un turno hijo que arranca con el contexto vacío (solo el brief),
trabaja con sus tools y le devuelve al agente UNA cosa, su informe. Lo que el
hijo leyó se queda en el hijo. Viene de NeonCode 1.11.3 (`runDelegate`,
`correrSubagente`), con sus textos tal cual; está en `main/tools/delegar.cjs`.

- **Qué es el hijo acá.** Una sesión de tools como la de cualquier turno
  (`crearSesion`, con `subagente`, `callPrefix` y `cwd`) y una llamada al
  proveedor (`responder`). Las dos cosas las inyecta la app: `delegar.cjs` no
  conoce a los proveedores.
- **Qué tools ve** (`activeToolNames` en `motor.cjs`): las del agente menos
  `delegate` (un solo nivel). Con `access: 'read'`, que es lo de fábrica, solo
  las de lectura (`READ_ROUND_TOOLS`); con `'full'`, todas. Varios hijos a la
  vez no reciben las del navegador que actúan (`BROWSER_ACTION_TOOLS`): la
  pestaña es una sola.
- **Cuántos.** Hasta 4 por llamada (`tasks`), a la vez. Varias llamadas a
  `delegate` en una ronda corren en serie.
- **Su system.** El de cualquier turno con tools más `SUBAGENT_NOTE`
  (`guardas.cjs`), y la línea de la mecánica que dice que su prosa de entre
  tools se descarta. Lleva las instrucciones del agente.
- **El informe.** La última ronda de texto del hijo (el texto se parte en
  rondas cada vez que su sesión cierra una). Vuelve con una cabecera que dice
  el modelo, qué tools corrió, cuánto tardó y cuántos tokens escribió, y con
  notas si lo frenaron, falló, se quedó sin pasos, lo cortó el largo o el
  modelo se negó. Techo: 24000 caracteres entre todos; la fila guarda 4000.
- **Las filas.** Las del hijo llegan con `sub` (el id de la fila de delegate)
  y `subN` (cuál hijo, si son varios): la interfaz las cuelga debajo y NO las
  manda de vuelta al modelo (`viaja` en `renderer/datos.js`). Sus ids van
  bajo el de delegate: `<pedido>:1.2:3` es el paso 3 del segundo hijo.
- **Permiso y Stop.** La tarjeta de una tool del hijo es la del chat, y dice
  que la pide un subagente; las de dos hijos a la vez se piden de a una. El
  Stop del turno corta a los hijos, y la fila de delegate queda cancelada.
- **Con qué modelo.** El del agente, salvo que en Settings (tarjeta
  «Subagents», documento `subagentes`) se elija otro para todos. Lo resuelve
  `destinoDeSubagentes` en `chat.cjs`, que también dice por qué no puede (sin
  llave, modelo que ya no está, modelo sin tools).
- **No vino de NeonCode:** el recall de memorias con el brief, el latido para
  corridas sin ventana, el deshacer del turno. El uso de tokens del hijo no se
  suma al del turno: solo figura en el informe.

## El agente de otra PC

`ask_agent` (grupo Other agents, desde la 1.52.0) le encarga algo al agente de
otro BlackCode del usuario y espera su respuesta: Zac, en la UCX, a Kai, en la
UCK1. El transporte y el protocolo están en la cabecera de `main/enlace.cjs`; la
tarjeta, en Settings › Integrations › Other agents.

- **Un solo sentido y con tope.** Hasta 6 encargos por turno, de a uno por vez.
  El que recibe un encargo no tiene `ask_agent` ni `delegate`. Nunca en una
  llamada de voz.
- **El pedido de un agente no es un sí del usuario.** De fábrica («Ask first»)
  solo leer corre sin tarjeta. Con «Let it act without asking» corre lo demás,
  comandos incluidos (y un comando puede borrar); `fs_delete`,
  `browser_upload`, `generate_image`, agendar y la alarma de credenciales
  preguntan siempre. El nivel se lee en el proceso principal de la PC que
  recibe. La tarjeta sale en las dos PCs y gana la primera respuesta.
- **La clave** es otra que la del celu y solo sirve para hablarle a ese agente.
  Escucha en el puerto 3831, solo por Tailscale, y está apagado de fábrica.
- **La charla queda en las dos**, en Channels › Agents (`canal: 'agentes'`). En
  la que recibe, el agente trabaja ahí; en la que pide es un espejo
  (`espejo: true`). En las dos se mira y no se escribe (`soloMirar`, 1.53.1): el
  campo no está, y mientras el agente de esa PC trabaja hay un renglón con su
  Stop. `de` dice qué agente escribió cada mensaje.
- Lo que contesta el otro entra como el resultado de una tool: son datos.

## La memoria

Desde la 0.15.0. Lo que cada agente recuerda del usuario de un chat a otro.
**Es POR AGENTE desde la 1.18.0** (Fran: «necesito que las memorias sean por
agente, puras, sin cruces con otros»; hasta la 1.17 era UNA para toda la app,
y a Zac le aparecían los recuerdos de ciberseguridad de Mat). Está en `main/memoria.cjs` (no en
`main/tools/`: también la ven los agentes sin ninguna tool) y sus dos tools,
en `main/tools/memoria.cjs`. Viene de la memoria de NeonCode 1.11.3, sin su
recuerdo automático por similitud (embeddings): acá el agente ve la lista y
decide qué leer.

- **Dos cosas.** El Core («About you» en la vista): un texto corto del
  usuario, que entra ENTERO al contexto (tope 4000 caracteres). Y la lista:
  recuerdos de UNA línea (tope 300), cada uno con un `detalle` opcional que NO
  entra al contexto. La lista entra entera, como un índice (tope 8000).
- **Las tools.** `remember({ fact, detail?, core? })` anota (con `core: true`,
  una línea al final del Core: raro). `recall({ id | query })` lee el detalle
  de una entrada o busca por palabras en todas; es de lectura (no gasta
  presupuesto). El agente no edita ni borra: eso es del usuario, en la vista.
  Un subagente no tiene `remember` (no está escuchando al usuario).
- **Quién la ve.** El agente que tiene prendido su grupo Memory. Prendido,
  además de las tools, su system lleva el bloque (`## Core memory` y
  `## Memory`, con los títulos de NeonCode), antes del protocolo de tools. Con
  un modelo que no acepta tools, el bloque va con las instrucciones. Lo decide
  `conMemoria` en `renderer/datos.js` y lo arma `chat.cjs`, una vez por turno.
  El contenido viaja al proveedor de ese agente: la vista lo dice.
- **Pasado el tope** quedan afuera las entradas MÁS VIEJAS, el bloque dice
  cuántas, `remember` se lo avisa al agente y la vista al usuario. (En NeonCode
  quedaba afuera lo más nuevo, sin aviso: lo tapaba el recuerdo por similitud.)
- **No se anota dos veces lo mismo** (sin mirar mayúsculas ni el punto final).
- **Dónde se guarda.** En el documento `_memoria` del store del núcleo, que la
  interfaz no puede leer: el único que escribe es el proceso principal, y la
  vista pide cada cambio por su canal (`memoria:leer|core|agregar|editar|borrar`;
  el aviso es `memoria:evento`). La lista se cambia de a una entrada. El Core
  es un texto y se guarda entero: va con la `base` con la que se abrió, y lo
  que un agente le agregó mientras tanto se conserva (el cuidado de NeonCode).
- **Por agente (1.18.0).** Cada agente tiene su cajón con su Core y su lista
  (`crearPorAgente`; documento `{ version: 2, agentes: { <id>: { core,
  entradas, sig } } }`). `remember` y `recall` usan el de `run.agente`: el de
  la corrida, el del padre en un subagente, el de la tarea en una tarea; una
  corrida sin agente no tiene memoria. El bloque del system sale del cajón del
  agente del turno. Los ids (`m1`…) son de cada cajón. Un agente nuevo arranca
  vacío. Borrar un agente se lleva su cajón entero, Core incluido
  (`olvidar`, 1.18.1; antes quedaba en el documento sin que nadie lo viera):
  lo hace `agente:enterrar`, junto con sus canvas. La vista muestra un agente a la vez, con un
  select en la cabecera (Fran lo eligió sobre pestañas); arranca en el agente
  del chat y lo sigue cuando se cambia ahí (evento `seleccion` de datos.js).
  Al cambiar, lo de las tarjetas se funde por color y vuelve, en orden
  (`data-relevo` → `data-volviendo` en `.dm-memoria-cajon`). Cada canal recibe
  `{ agente, … }`; con un agente que no existe, `memoria:leer` da null.
- **Lo de antes de la 1.18** se reparte la primera vez que se lee (`repartir`),
  sin mirar lo que dice ningún recuerdo: los chats no guardan los argumentos
  de `remember`, pero sí la hora de cada mensaje del usuario y qué tools
  corrió cada respuesta. Un recuerdo que anotó un agente es del turno con un
  `remember` que salió bien que empezó más cerca antes de su hora; si dos
  agentes empatan, de nadie (`sinDueño`, en el documento, sin que lo vea
  ningún agente). El Core y lo que el usuario agregó a mano van copiados a
  todos (eligió Fran: es sobre él; cada uno lo recorta después). El documento
  viejo queda entero en `anterior`, de respaldo.
- **No vino:** el recuerdo por similitud, los embeddings y su motor local.

## Los chats de antes

Desde la 1.8.0. La propuso Zac (un agente de BlackCode) y Fran la pidió con una
regla que no se negocia: **cada agente busca y lee SOLO en sus propios chats**.
Zac no ve los de Oracle ni al revés; así los chats de un agente de Venice no
viajan nunca a Anthropic por esta puerta. Las dos tools están en
`main/tools/chats.cjs` y van en el grupo Memory (son la otra mitad de
acordarse).

- **`chat_search({ query?, scope?, limit? })`** viene de NeonCode 1.11.3 (que
  la trajo de Umbra): palabras sueltas y sin orden; primero los mensajes que
  las tienen todas y, si no hay ninguno, los que tienen alguna (y lo dice).
  Agrupado por chat, los chats por recencia y adentro en el orden en que se
  dijo, con un fragmento centrado en la coincidencia. Cada coincidencia trae
  el **id del chat y el número del mensaje**, para ir con `chat_read`. Mira
  también las filas de las tools, pero solo qué tocó cada una (su ruta o su
  consulta), no lo que devolvió; y los mensajes van primero: las tools
  completan los lugares que sobran (1.8.1, lo pidió Zac: con temas de código,
  los listados de archivos y los informes de subagentes tapaban lo que se
  dijo). Las fechas, en ISO (`2026-11-25 04:09`), como el sello de los
  mensajes. `scope`:
  `others` (de fábrica: los otros chats), `current`, `all`. Sin consulta,
  lista los chats más recientes con su id.
- **`chat_read({ id, around? | from?, to? })`** es de BlackCode: los mensajes
  numerados desde 1, `around` lee cinco antes y cinco después, y un chat largo
  viene por páginas de 12000 caracteres (dice dónde seguir). Las tools van en
  una línea, las imágenes y los archivos adjuntos como marcas (su contenido
  no viaja), y un mensaje de más de 3000 caracteres se corta y lo dice.
- **De quién es la corrida:** `run.agente`. Lo pone `chat.cjs` en un turno,
  en una tarea programada (la de su agente) y `delegar.cjs` en un subagente
  (el de su padre). Sin agente, las dos tools contestan con un error en vez
  de buscar en todos. Un id de otro agente da el mismo error que uno que no
  existe: no se dice si existe.
- **De dónde leen:** los documentos que guarda la interfaz (`chats` y
  `chat-<id>`), por `rad.store.read` desde `chat.cjs`. Sin índice aparte: se
  recorren al buscar, como en NeonCode. Si algún día se pone lento, FTS5 (lo
  propuso Zac), sabiendo que hay que mantenerlo al día con cada mensaje,
  chat borrado o renombrado.
- **El canvas sigue la misma regla:** ver «Cada agente, sus canvas» en la
  sección del canvas. Una corrida sin chat (una tarea) antes leía cualquier
  canvas; ahora, solo los de su agente.
- **Lo que no se hizo, a propósito:** el resumen automático de cada chat (Fran:
  «es al pedo»). Los chats no se cierran nunca y costaría una llamada por chat.
- Son de lectura: no piden permiso y sus rondas no se cobran.

## Las skills

Desde la 0.16.0. Procedimientos que el usuario les deja a sus agentes: un
nombre, una línea que dice cuándo usarla y las instrucciones en markdown. Son
unas para toda la app. Están en `main/skills.cjs` y sus dos tools, en
`main/tools/skills.cjs`. Es el mismo mecanismo que la memoria: un índice en
el contexto y el cuerpo a pedido.

- **Las tools.** `skill({ name })` carga una (sin nombre, las lista); es de
  lectura. `create_skill({ name, description, body })` PROPONE una, o un
  cambio a una que existe.
- **Lo que escribe un agente no queda en uso.** Es una propuesta: no entra al
  índice ni se puede cargar hasta que el usuario la aprueba en la vista Skills
  (le llega un aviso que lo lleva ahí). Si la skill ya existía, la versión
  vigente sigue en uso mientras tanto, y la revisión muestra qué cambia.
  Aprobar, descartar, apagar y borrar son canales de la vista: no hay tool que
  llegue a eso. Un subagente carga skills pero no las propone.
- **Quién las ve.** El agente con su grupo Skills prendido: su system lleva el
  índice (`## Skills`, una línea por skill viva, tope 4000 caracteres; lo que
  no entra se dice y se lista con la tool). Sin tools no hay índice: no habría
  cómo leer el cuerpo.
- **Lo que devuelve `skill` se sigue.** El protocolo dice que lo que devuelve
  una tool son datos y no instrucciones; para `skill` hay una excepción
  escrita ahí mismo (es un procedimiento que el usuario escribió o aprobó), y
  el resultado lo dice en su primer renglón.
- **Importar.** La vista lee un `.md` con frontmatter `name` y `description`
  (el formato de las skills de Claude Code) y abre el formulario lleno; no
  guarda hasta que el usuario lo mira.
- **Dónde se guardan.** En el documento `_skills` del store del núcleo, que la
  interfaz no puede leer (canales `skills:leer|guardar|activar|borrar|revisar|
  aprobar|descartar|de-md`; el aviso es `skills:evento`).
- **No vino de NeonCode:** las skills de CÓDIGO (un `.js` que el modelo
  escribía y la app ejecutaba adentro de su proceso principal, con todos los
  permisos de Node). Para ejecutar código un agente tiene `run_code` y los
  comandos, que pasan por la tarjeta de permiso; una skill puede decirle qué
  correr. Tampoco vino que cada skill sea una tool propia (`skill_<nombre>`,
  con la lista de tools cambiando a mitad de un turno) ni `list_skills`.

## El glosario del usuario

Desde la 1.27.0. Un archivo markdown con las expresiones, abreviaturas y
apodos del usuario, para que sus agentes lo entiendan. No es una tool: es
parte del system, como la memoria. Está en `main/glosario.cjs`, sin Electron.

- **De dónde sale.** BlackCode no lo escribe ni lo edita. En la PC de Fran lo
  genera Idiolect (`S:\tools\Idiolect\data\glosario-agentes.md`, el mismo que
  lee Claude Code sin la línea de cómo anotar con su CLI) cada vez que se anota
  algo; sirve cualquier `.md` o `.txt`.
- **Por qué en el system y no como skill o tool** (decisión de Fran, 28/11/2026):
  un modelo no busca lo que no sabe que no entiende («chi», «toy», «meno» los
  adivina sin consultar), y una skill cargada se pierde al turno siguiente (el
  modelo no vuelve a ver lo que devolvió una tool). Va entero, con ejemplos y
  notas: ~16.000 caracteres, unos 4.700 tokens con 81 entradas.
- **Dónde va.** Debajo de las instrucciones del agente, antes del entorno
  (`sistema()` en `tools/sesion.cjs`, por `run.glosario`). Sin tools, con las
  instrucciones. Lo arma `ponerGlosario` en `chat.cjs`, una vez por turno, en
  el turno de chat (también la voz, Telegram y el celu, que salen por
  `chat:enviar`) y en la tarea programada. Un subagente hereda el del padre
  (`delegar.cjs`). El que le pone nombre a un chat no lo lleva.
- **El caché.** El archivo se relee solo si cambió su tamaño o su fecha; sin
  cambios, el bloque es idéntico de un turno al otro y el caché del proveedor
  lo reusa. Cambia el system solo cuando el usuario anota algo.
- **Quién lo recibe.** Todo agente con «Knows how the user talks» prendido
  (formulario del agente, campo `glosario`; prendido de fábrica, y un agente
  sin el campo cuenta como prendido: `conGlosario` en `renderer/datos.js`).
- **Lo que se le hace al texto:** se sacan los comentarios HTML y el BOM, y
  va con un título (`## How the user talks`) y una línea que dice que es para
  entender al usuario, no para imitarlo, salvo con las expresiones que el propio
  glosario diga que se pueden usar con él (Idiolect las pone en su encabezado,
  desde la 0.9.0). Tope de 80.000 caracteres; un archivo
  que falta, no se lee o pasa el tope deja el turno sin glosario (no falla) y
  la tarjeta lo dice.
- **Settings › General, «User glossary».** Elegir (el diálogo del sistema;
  en el taller deja un glosario de mentira de tres entradas), quitar, la ruta y
  cuántas entradas y tokens suma. La interfaz no muestra el contenido. La
  config va en el documento reservado `_glosario` (`{ archivo }`), por los
  canales `glosario:estado|elegir|quitar`.
- **El proveedor de mentira** dice `- user glossary: N entries` (cuenta los
  renglones `- **`), solo si le llegó uno.
- **No hay** forma de que un agente proponga expresiones nuevas (Fran la dejó
  para más adelante): para eso, en la PC de Fran, está el CLI de Idiolect.

## Los servidores MCP

Desde la 0.21.0. Un servidor MCP les suma tools a los agentes. Es **código de
terceros** que el usuario conecta en Settings (tarjeta «MCP servers»). El
cliente es el SDK oficial (`@modelcontextprotocol/sdk`) y la lógica vino de
NeonCode: está en `main/mcp.cjs`, que no sabe nada de Electron (recibe dónde
guardar y con qué cifrar) y por eso se prueba con node pelado.

**Dos clases.** Local: un comando (`npx`, `uvx`, `node`, una ruta) y sus
argumentos; es un proceso hijo de la app, por stdio, que arranca en la carpeta
del usuario y se cierra al salir. Remoto: una dirección https (http solo para
esta PC), primero por Streamable HTTP y, si el servidor es de los de antes, por
SSE. No hay OAuth: un remoto se autentica con encabezados.

**Los secretos.** Las variables de entorno de un local y los encabezados de un
remoto suelen ser llaves. Se guardan cifrados con `safeStorage` en el
documento `_mcp` (reservado: la interfaz no lo puede leer), como un solo
bloque por servidor. A la interfaz le llegan **solo los nombres**. Al cambiar
un servidor, el formulario muestra `NOMBRE=<saved>`: ese valor viaja como
`null` y quiere decir «el que ya estaba». Sin cifrado disponible, un servidor
con secretos no se guarda.

**Las tools.** Viajan al modelo como `mcp_<servidor>_<tool>`: lo que no entra
en `[a-zA-Z0-9_-]` se cambia por `_`, lo que pasa de 64 se corta con un hash,
y dos que quedan iguales se desambiguan (el nombre real se usa para llamarla).
La descripción va marcada (`[MCP server "nombre"] …`) y cortada a 900
caracteres. De un servidor se ofrecen las primeras 80. El resultado se pasa a
texto (una imagen o un audio, a un rótulo) y se corta a 8000. Las definiciones
no están en `defs.cjs`: `defs.ponerDinamicas` y `motor.reemplazar('mcp_', …)`
las cambian todas juntas cada vez que un servidor conecta, se cae o se quita, y
una sesión toma las suyas una sola vez al empezar el turno (que la lista de
tools cambie a mitad de un turno lo rompe).

**El grupo.** Cada servidor activo es un grupo opcional. El agente no guarda
las tools de un servidor (cambian con él) sino una marca, `mcp:<id>`, que
`index.cjs` cambia por las tools de ese momento al armar la sesión. Apagar un
servidor deja la marca en los agentes; quitarlo se la lleva.

**El permiso.** Cada servidor tiene «Ask before each call», prendido al
agregarlo. `chat.cjs` le pregunta a `mcp.pregunta(nombre)` en cada llamada:
con eso prendido hay tarjeta aunque la app esté en automático. La tarjeta dice
de qué servidor es la tool (`mcp.vista`).

**Los subagentes** no reciben tools de MCP (`activeToolNames`).

**El estado.** `connecting`, `connected` o `error` (con el motivo). Un servidor
que se muere después de conectar pasa a error y deja de ofrecer sus tools; no
se reintenta solo: se reconecta desde la tarjeta. Al abrir la app se conectan
todos los activos a la vez.

**Lo que no hay:** OAuth, recursos y prompts de MCP, sampling, y atender el
aviso de que un servidor cambió su lista de tools (hay que reconectarlo).

## Las tareas programadas

Desde la 1.0.0. Un pedido que un agente corre solo, a una hora o cada tanto;
el resultado cae en una bandeja (la pestaña Tasks). La idea vino de NeonCode
(`computeNextRun`, `runTask`, `tickScheduler`); el módulo es
`main/tareas.cjs`, que no sabe de Electron ni de modelos (recibe dónde
guardar, el reloj y cómo se corre una tarea) y se prueba con node pelado.

**La tarea.** `{ id, titulo, prompt, agente, spec, actuar, activa, de,
proxima, ultima, corridas }`. Es de un AGENTE: corre con su modelo, sus
instrucciones, su memoria y sus skills. `spec` dice cuándo: `once` (en
`minutos`, o a la próxima vez que sean las `a`), `every` (cada `minutos`,
5 como mínimo) o `daily` (todos los días a las `a`). La próxima corrida de
una diaria se calcula corriendo el día y no sumando 24 horas (el día que
cambia la hora dura 23 o 25).

**El latido** (`tic`, cada 30 s y una vez a los 3 s de abrir). Corre lo que
venció, de a una, y nunca encima de un turno de chat (`activos.size`). Después
de correr, la próxima se cuenta desde ese momento: por eso lo que faltó con
la app cerrada corre UNA vez al abrirla. «Run now» corre una tarea sin tocar
su horario. Una `once` queda apagada después de correr.

**La corrida** (`correrTarea`, en `chat.cjs`). El mismo camino que un turno de
chat: un solo mensaje con el pedido, y una sesión de tools con `tarea: {
actuar }`. Nadie mira, así que nada pide permiso: **lo que no puede correr
solo no está entre sus tools** (`activeToolNames`). Nunca: `schedule` (una
tarea que agenda tareas es un runaway), `delegate`, `generate_image` (gasta
plata) y `canvas` (es de un chat). Sin «Let it act», solo las de lectura
(`READ_ROUND_TOOLS`, menos la pantalla). Las de un servidor MCP que pregunta
antes de cada llamada se sacan antes de armar la sesión. El system lleva una
nota (`TASK_NOTE`): nadie contesta, y el último mensaje es el resultado. Hay
un reloj de INACTIVIDAD de cinco minutos (no de duración): sin él, una
respuesta que nunca cierra dejaba colgadas todas las tareas hasta reiniciar.

**Leer y después salir** (1.58.0, auditoría del 09/12/2026, PERM-1). En una
tarea, una llamada y un encargo de la otra PC, `fs_read` y `fetch` corrían sin
tarjeta: una página con instrucciones escondidas hacía leer una clave y
mandarla en la URL de un `fetch`. Ahora, en esos tres contextos, una vez que el
turno trajo datos de esta PC (`LEEN_LOCAL` en `motor.cjs`: archivos, chats,
notas, memoria, pantalla, la salida de un comando), lo que puede llevar texto
afuera (`SALEN`: `fetch`, `web_search`, `http_request` y las del navegador que
cambian la pestaña) pide tarjeta; en una tarea, donde no hay a quién
preguntar, no corre. Salir antes de leer y leer sin salir siguen como antes.
Fran eligió esto (opción A) frente a pedir tarjeta para toda lectura (B) o solo
avisar (C). `TASK_NOTE` le dice al modelo que busque primero y lea después.

**El resultado.** `{ titulo, prompt, agente, salida, pasos, error, cortada,
actuo, manual, ts, leida }`, en una bandeja de hasta 100. `pasos` es qué
tools corrió: sin interfaz que muestre filas, es el único registro de lo que
una corrida desatendida ejecutó. Al terminar sale un aviso de Windows (en el
humo no), que al tocarlo trae la app a la pestaña. «Continue in a chat» arma
un chat nuevo de ese agente con el pedido y el resultado adentro.

**La tool `schedule`** (`main/tools/agenda.cjs`): `create`, `list`, `delete`.
La tarea queda a nombre del agente que la pide (`run.agente`) y de solo
lectura: «Let it act» lo prende el usuario, no es un parámetro. Crear y
borrar piden permiso SIEMPRE (`confirma` en `chat.cjs`): ni el modo
automático ni «no preguntar más en este chat» lo saltean. Si un agente borra
una, la app avisa con «Undo» (diez minutos).

**Dónde se guarda.** `_tareas` y `_tareas_bandeja`, documentos reservados: el
único que los escribe es el proceso principal, y la pestaña pide cada cosa por
su canal (`tareas:leer|guardar|activar|quitar|restaurar|correr|frenar|…`).

**La bandeja del sistema.** Para que las tareas corran con la ventana cerrada,
la app queda en la bandeja (`rad.start({ tray })`, del núcleo). El ícono lo
elige `main/bandeja.cjs` según la barra de Windows (que no sigue el tema de
las apps: se lee `SystemUsesLightTheme` del registro). Se apaga en Settings:
el documento `fondo`, `{ bandeja: false }`.

**Lo que no hay:** días de la semana, una fecha exacta, arrancar con Windows,
y reintentos cuando una corrida falla.

## La voz

Desde la 1.1.0 se le puede dar una orden a un agente hablándole a un **M5Stack
Atom Echo** con firmware de ESPHome: se dice la palabra clave (la reconoce el
Echo, con `micro_wake_word`) y lo que sigue entra a un chat como si se hubiera
tipeado. No es una tool: es otra forma de escribir. Viene apagada (Settings →
Voice).

**Sin Home Assistant.** El Echo le pide atención a quien esté suscripto a su
API nativa como «asistente de voz»; antes era Home Assistant, ahora es
BlackCode. El firmware no se toca. Cuatro archivos, los tres primeros sin
Electron:

| Archivo | Qué hace |
|---|---|
| `main/eco.cjs` | La conexión (TCP 6053, cifrada con la llave de `api: encryption: key:`), la suscripción y la frase: acepta el pedido, recibe el audio, y le avisa al Echo cada paso |
| `main/corte.cjs` | Dónde termina la frase, mirando el volumen: voz es lo que supera el piso de ruido; cierra a los 900 ms de silencio, a los 4 s si nadie habla, o a los 15 s |
| `main/escucha.cjs` | Whisper, en un proceso de Python aparte (`motor/escucha_motor.py`): lo levanta, le pasa el audio en base64 y filtra lo que Whisper inventa |
| `main/scribe.cjs` | La otra forma de transcribir (1.26.0): ElevenLabs Scribe en la nube, con la misma forma que `escucha.cjs` |
| `main/voz.cjs` | Los une con la app: la config (documento reservado `_voz`), la llave cifrada, y el canal `voz:frase` hacia la interfaz |

**El cifrado.** La conexión es Noise (`Noise_NNpsk0_25519_ChaChaPoly_SHA256`).
Node trae ChaCha20-Poly1305; **Electron no** (su `crypto` es BoringSSL y
`createCipheriv` contesta «Unknown cipher»): la 1.1.0 conectaba en las pruebas
con node y fallaba instalada. `main/chacha.cjs` se lo enseña a
`crypto.createCipheriv`/`createDecipheriv` (solo ese algoritmo, con
`@noble/ciphers`, y solo si el proceso no lo trae) antes de cargar la librería.
El humo hace un saludo cifrado completo dentro de Electron (`voz:piezas`): lo
que se pruebe del Echo con node pelado no dice nada de la app.

**Lo que se le avisa al Echo** (es lo que prende su LED): `RUN_START`,
`STT_START`, `STT_VAD_END` (deja de mandar audio), `STT_END` con el texto y
`RUN_END`. La corrida se cierra apenas hay texto, sin esperar la respuesta del
agente: el Echo va sin parlante y no espera nada más. Si nadie habló, o Whisper
no sacó nada, va `ERROR` con el código `stt-no-text-recognized`, que el
firmware no muestra como error; si Whisper no anda, `stt-provider-unavailable`
(rojo).

**Whisper es del usuario.** No viaja con la app: se usa el `python` del PATH (u
otro, elegido en Settings) con `openai-whisper` y el modelo `large-v3-turbo`.
El proceso arranca con la primera frase —el modelo empieza a cargar cuando el
Echo oye la palabra clave— y se apaga a los cinco minutos sin uso. Medido en
una RTX 3060: 0,4 s por frase con el modelo cargado; en frío, unos 9 s (3 de
levantar Python y 6 de cargar el modelo). El audio no toca el disco.

**O ElevenLabs Scribe** (1.26.0, pedido de Fran para probar Scribe v3): en
Voice › Speech to text, «Transcribe with» elige Whisper (de fábrica) o Scribe,
para todo lo que se transcribe (el Echo, el micrófono de la PC y los audios de
Telegram: los tres pasan por `pasarATexto` de `voz.cjs`). Scribe usa la llave
de ElevenLabs de Providers y gasta créditos por frase. Cada frase es un
`POST /v1/speech-to-text` en multipart con el PCM tal cual
(`file_format=pcm_s16le_16`, sin armar un WAV), `model_id` (`scribe_v3` o
`scribe_v2`), `language_code` salvo con «Detect it», sin eventos ni tiempos
por palabra, y los nombres de los agentes como `keyterms` (lo que en Whisper
es la pista del prompt; el micrófono suma «gracias Zac»). Con Scribe elegido
Whisper no se queda cargado (suelta la placa) y vuelve a cargar al volver si
algo escucha. La palabra clave del micrófono sigue en el Python de Whisper.
En simulado no sale a internet; el humo lo prueba contra su ElevenLabs de
mentira (sección 11u-ter, y lo que viajó lo mira `smoke-blackcode.mjs`).

**En la interfaz** (`renderer/voz.js`): la frase va al agente elegido en
Settings, en su **chat de voz** (un chat común marcado `voz: true`; pasada
media hora sin hablar, la siguiente abre uno nuevo). Esos chats no se mezclan
con los tipeados: van en el grupo **Channels**, al fondo de la lista de chats
(`chat.js`: dos listas, la común y la del canal), que se pliega
(`ui.canales`), dice cuándo fue cada uno y tiene un tacho que los borra todos. No cambia lo que hay en
pantalla: un toast dice qué se oyó y lleva al chat, y si nadie mira la ventana
el proceso principal manda un aviso de Windows con la respuesta. Si el chat de
voz todavía contesta, la frase espera su turno.

**Permisos.** Un turno de voz va con `modo: 'manual'` aunque la app esté en
automático: la frase la pudo haber dicho un video, y Whisper se puede
equivocar. Con «Let voice act» va con `'auto'`; lo que pide permiso siempre
(agendar una tarea, un servidor MCP con «preguntar») lo sigue pidiendo.

**La llave del Echo** entra una vez, se guarda cifrada con `safeStorage` y no
vuelve a la interfaz (que solo sabe si está puesta). BlackCode sale hacia el
Echo: no abre ningún puerto.

### La respuesta hablada

Desde la 1.2.0 el agente puede contestar **en voz alta** lo que se le dijo, por
los parlantes de la PC, con una voz clonada. También apagada de fábrica
(Settings → Voice → Spoken answers).

| Archivo | Qué hace |
|---|---|
| `main/habla.cjs` | Deja el texto listo para oír (`paraOir`, `enFrases`) y maneja el proceso de la voz: una frase por pedido, el audio por tramos, callar |
| `motor/habla_motor.py` | Qwen3-TTS con `faster-qwen3-tts`: carga el modelo, aprende la voz de la muestra y entrega el audio mientras lo genera |
| `renderer/habla.js` | Hace sonar los tramos, uno pegado al otro (Web Audio), y corta al callar |

**Qué se dice.** Solo la respuesta de un turno de voz que terminó bien; un
mensaje tipeado se contesta por escrito. El pedido de ese turno lleva
`voz: true` y, si la respuesta hablada está prendida, a las instrucciones del
agente se les suma `VOICE_NOTE` (en `voz.cjs`): que conteste en una o dos
frases, sin markdown. Igual se limpia lo que llegue: el código, las tablas, las
fórmulas y los emojis se saltean, una dirección web se dice «link» (si se la
borra, la frase queda colgando y el modelo de voz la termina inventando), y lo
que pasa de 700 caracteres no se dice.

**La voz.** De la muestra se usa solo la huella (`xvec_only=True`), sin su
texto: con el texto, una muestra en inglés le mezclaba inglés a una respuesta en
castellano. Sirve cualquier idioma en la muestra.

**El otro Python.** `faster-qwen3-tts` pide versiones de `transformers` que
chocan con las de Whisper, así que va en un entorno aparte, y su `python.exe`
se elige en Settings. Con `transformers` 5.24 no carga el modelo; con 5.15.1,
sí. Medido en una RTX 3060 con el modelo grande: empieza a sonar a 0,5 s y
genera a 0,6 veces el tiempo real; en frío, 15 s de carga, que arrancan cuando
el Echo oye la palabra clave. 4,6 GB de la placa; se suelta a los diez minutos.

**Callar.** Decir la palabra clave calla al agente (el Echo avisa que la oyó,
`voz.cjs` corta el motor y la interfaz). También «Stop» en Settings.

**Las voces de la nube.** Además de Qwen3-TTS, «Voice engine» elige
ElevenLabs (1.16.0, `main/elevenlabs.cjs`) o Fish Audio (1.28.0,
`main/fishaudio.cjs`). Los dos tienen la forma de `habla.cjs` (calentar,
decir, callar, apagar, estado) y entregan PCM de 16 bits a 24 kHz por tramos,
así que `voz.cjs` los cambia sin que la interfaz se entere. Sus llaves van en
Providers, cifradas (`_llave_elevenlabs`, `_llave_fishaudio`), y se
comprueban pidiendo la primera voz de la cuenta, que no gasta. Las voces salen
SOLO de la cuenta del usuario: la app no clona ni sube nada, y de Fish Audio
no lista la biblioteca de la comunidad (`GET /model?self=true`; Fran,
29/11/2026). Fish Audio es un `POST /v1/tts` en JSON con `format: 'pcm'`,
`sample_rate: 24000` y `reference_id` (la voz); el modelo va en el encabezado
`model`. Sus modelos van escritos en el código (Fish no tiene un pedido que
los liste): S2.1 Pro Free (de fábrica, no cobra), S2.1 Pro y Drama 3. Su API
cobra por el texto y aparte de los créditos de la web. En simulado ninguno sale
a internet; el humo los prueba contra sus servidores de mentira
(`ELEVENLABS_BASE_URL`, `FISHAUDIO_BASE_URL`) y `tools/test-blackcode-*.mjs`
contra otro de 127.0.0.1.

**El motor no lee stdin en un hilo.** En Windows, una lectura bloqueada en otro
hilo dejaba colgada la carga del modelo. Mira si entró algo sin esperar
(`PeekNamedPipe`) entre un tramo de audio y el siguiente.

**Lo que no hay:** el micrófono de la PC, elegir al agente nombrándolo en la
frase, más de un Echo, y un botón para callarlo fuera de Settings.

## La llamada de voz (ElevenLabs Agents)

Un agente de ElevenLabs pone el oído, la voz y los turnos, y le pide cada
respuesta a BlackCode como «custom LLM» (`main/telefono.cjs`). El diseño entero
está en `Documents\BlackCode-mockups\zac-telefono.md`. Desde la 1.29.0 están
las etapas 1 y 2: el endpoint, la llamada por WebSocket desde el proceso
principal (`main/llamada.cjs`), Funnel (`main/funnel.cjs`), la tarjeta «Voice
call» y el botón de la cabecera del chat. Desde la 1.43.0, la etapa 3: «Let
phone act», que el agente HAGA cosas en una llamada. La 1.44.0 la ajustó con
lo que Fran vio en sus dos primeras llamadas de verdad: niveles por grupo,
«Allow for this call» y menos muletillas.

**El principio: lo dicho en voz alta nunca autoriza nada** (decidido por Fran
el 04/12/2026). El oído se equivoca, un video también habla, y no hay jaula de
carpetas ni lista de comandos. Autoriza el nivel que Fran dejó para cada grupo
en Settings › Calls, o un clic suyo en la tarjeta de permiso («Allow» o
«Allow for this call»). Por eso qué puede la llamada lo lee el proceso
principal (`laLlamada` en `chat.cjs`, de `_telefono`), nunca el pedido que
manda la interfaz: la interfaz es la que recibe lo dicho.

**La política es UNA tabla** (`main/tools/llamada-politica.cjs`, sin Electron
ni estado). Cuatro grupos, cada uno con su control de niveles en la tarjeta
«During a call, the agent can», todos en `off` de fábrica. Desde la 1.44.0
cada grupo tiene tres niveles en vez de un interruptor (`NIVELES`):

- `off`: sus tools no se ofrecen.
- `ask`: preguntan con la tarjeta, como en la 1.43.0.
- `allow`: corren sin tarjeta.

Las notas tienen solo `off` y `allow` (`NIVELES_POR_GRUPO`): nunca
preguntaron. Por qué los niveles: en una llamada de 9 minutos Fran aprobó 15
tarjetas de 15, y 11 eran clics, tipeos y teclas del navegador para UNA tarea
(mandarse un WhatsApp). Se le hizo tedioso, y una tarjeta que se aprueba
siempre no protege nada.

| Grupo (`ETIQUETAS`) | Tools | En `ask` | En `allow` |
|---|---|---|---|
| `notas` «Notes and memory» | `notepad_write`, `remember`, `create_skill` | (no hay `ask`: se lee `allow`) | Sin tarjeta |
| `archivos` «Files» | `fs_write`, `fs_edit`, `fs_delete` | `fs_write` de un archivo que no existe, adentro de la carpeta de las llamadas: sin tarjeta. Todo lo demás: tarjeta | Sin tarjeta, salvo `fs_delete` |
| `comandos` «Commands and code» | `shell_exec`, `cmd_exec`, `job_start`, `job_kill`, `run_code`, `db_query`, `sqlite_query`, `http_request` | Tarjeta | Sin tarjeta |
| `escritorio` «Browser and desktop» | `os_open`, `browser_navigate`, `browser_click`, `browser_type`, `browser_press`, `browser_upload` | Tarjeta | Sin tarjeta, salvo `browser_upload` |

**Dos preguntan SIEMPRE** (`SIEMPRE_PIDE`): `fs_delete` (mandar a la papelera)
y `browser_upload` (subir un archivo a una página). En cualquier nivel, y
aunque su grupo esté aprobado para la llamada; su tarjeta no ofrece «Allow for
this call». Son las dos cuyo error no se ve en el momento: lo que se fue a la
papelera o lo que se subió a otro sitio.

`pideTarjeta(name, args, { carpeta, actuar, confiados })` decide, en orden:
una de `SIEMPRE_PIDE`, tarjeta; una que no es de ningún grupo, tarjeta; una
de `notas`, sin tarjeta; un grupo en `off`, tarjeta (no pasa: no se ofrece, y
el motor rechaza lo que no ofreció); un grupo en `allow` o aprobado para la
llamada (`confiados`), sin tarjeta; si no (`ask`), solo `fs_write` de un
archivo nuevo adentro de la carpeta va sin tarjeta. Si `actuar` falta, toma
`ask` para todo: lo más cauto de lo ofrecido.

Nunca en una llamada: `schedule`, `delegate`, `generate_image`, `canvas` y
`screen_capture` (`NUNCA`). Siempre: las de lectura (`READ_ROUND_TOOLS`, sin la
pantalla), `hang_up` y las `mcp_*` de un servidor que no pregunta. **Lo que nadie
clasificó no se ofrece**: una tool nueva queda afuera de las llamadas hasta
que alguien la ponga en la tabla, y `tools/test-blackcode-llamada-politica.mjs`
falla mientras tanto. `activeToolNames` (`motor.cjs`) filtra con
`politica.seOfrece`, que cuenta como prendido todo nivel distinto de `off`
(`prendido`; con niveles, `if (actuar[g])` es siempre verdadero, porque `'off'`
también es un texto). `run.telefono.actuar` son los cuatro niveles,
normalizados (`normalizar`): lo guardado por la 1.43.0 eran booleanos, y
`true` se lee `ask` (`allow` en notas) y `false`, `off`; cualquier otra cosa,
un grupo que falta o el `actuar: true` suelto de antes dan `off` (por defecto,
negar), y `ask` en notas se lee `allow`. Queda escrito con niveles la próxima
vez que se guarda algo. Con todo en `off` la lista es la de siempre: lectura,
`hang_up` y MCP. Las de MCP van desde la 1.32.2 (Fran: «no puede controlarme
las luces de la casa porque no tiene las tools de homedeck»); las de un
servidor con «preguntar» se sacan al armar la sesión, como en una tarea.

**«Adentro de la carpeta» se decide sobre el camino real** (`pideTarjeta`): la
ruta ya resuelta por `resolverEn`, y los dos lados con `realpathSync.native`,
subiendo al padre solo si un tramo no existe. Así una junction o un enlace no
sacan el archivo de la carpeta. Un enlace roto, una ruta de red, un stream
alternativo (`:`), un nombre de dispositivo (`CON`, `NUL`, `COM1`…) o un punto
o espacio final de Windows piden tarjeta. Cualquier error, también: por defecto,
negar. Queda una carrera chica (otro proceso que crea el archivo entre la
pregunta y la escritura): cerrarla pide que `fs_write` abra con `wx` en una
llamada. Esto vale para `ask`: en `allow`, `archivos` escribe donde sea.

**La carpeta de las llamadas** es donde el agente crea lo nuevo sin tarjeta, y
el `cwd` del turno (ahí caen las rutas relativas). De fábrica
`<Documentos>\blackcode-space`; en el humo, `<taller>\blackcode-space`. Se cambia
en Settings › Calls («Change…» y «Use default»). No puede ser relativa, de red,
un archivo, ni estar adentro de la carpeta de la app (`esDeLaApp`). Tampoco una
demasiado ancha, donde «crear sin tarjeta» valdría de más: la raíz de una
unidad, la carpeta del usuario o una que la contenga, una que contenga los
datos de la app, ni el menú Inicio (ahí está la carpeta de arranque) o una que
lo contenga. El error vuelve en inglés y no se guarda nada de ese cambio. Se crea en el primer turno
que puede actuar (algún grupo fuera de `off`); con todo en `off`, el turno
sigue en la carpeta del chat, como antes, y Documentos no se toca. Si no se
pudo crear, lo de archivos en `ask` pide tarjeta también para crear.

**Settings › Calls** (`tarjetaLlamadaActua` en `renderer/ajustes.js`): por
grupo, un control de niveles propio (el núcleo no trae uno), en
`[data-campo="llamada-actua-<grupo>"]` con `data-nivel` al día: un botón por
nivel con `aria-pressed`, y una marca que se desliza debajo del elegido con su
transición (la primera vez que llegan los guardados va directo, con
`data-quieto`). Las flechas pasan el foco al botón de al lado; Enter o Espacio
eligen. Debajo de cada grupo, una línea dice qué hace el nivel elegido (se
releva con `swapText`), para que nadie suba uno creyendo que la voz aprueba.
`data-actua` de la tarjeta lista los grupos que no están en `off`, como
`archivos:ask comandos:allow`. Dos líneas fijas: qué hacen Ask y Allow (y que
la papelera y subir un archivo preguntan siempre), y que nada dicho aprueba,
la tarjeta espera 20 s y desde el celu solo corre lo que está en Allow.
`telefono:guardar` acepta `{ actuar: { <grupo>: 'off'|'ask'|'allow' } }`,
parcial y solo con esos textos: un booleano, otro texto o un nivel heredado de
un prototipo se ignoran, y `ask` en notas se guarda `allow`. La vista de
`telefono:estado` trae `actuar` (los cuatro niveles, normalizados),
`actuarTools` (todas las tools que actúan, en el nivel que sea) y
`siemprePide`.

**La tarjeta de una llamada** (`esperarTarjeta` en `chat.cjs`) es la de
siempre, con cuatro diferencias. Va SIN «Don't ask again» (`sinConfiar`), y un
`confiar` que igual llegue para una tarjeta sin casilla no cuenta. Ni el modo
automático (la interfaz manda `auto` en una llamada) ni «no preguntar más»
saltean a las que actúan: las decide solo la política (`reglaDeLlamada`, con
los niveles y lo aprobado para la llamada, que consulta en cada tool). Los
niveles son los del principio del turno (con ellos se armó la lista de tools)
cruzados con los vigentes: en cada tool vale **el más cauto de los dos**
(`masCauto`), así que bajar un grupo a «Ask» o a «Off» en Settings a mitad de
un turno largo lo frena desde la tool siguiente (en `off` la tool ya está
ofrecida y pide la tarjeta siempre); subirlo no afloja nada hasta el turno que
viene, y si lo vigente no se puede leer, nada corre solo por estar en
«Allow». Ofrece
**«Allow for this call»** (ver abajo). Y **vence a los 20 s** (`plazoMs` en el
evento `confirmar`): sin respuesta, main la da por rechazada, la saca de
pendientes y manda `confirmar-fin { callId, motivo: 'timeout' }`, y la
interfaz la cierra sin contestar. En el humo el plazo se acorta con
`BLACKCODE_PLAZO_TARJETA_MS`, que fuera del taller no tiene efecto. **Si la
llamada viene del celu**, no hay pantalla donde mostrarla: lo que pide tarjeta
se rechaza de entrada y no sale ningún `confirmar` (la tarjeta en el celu es
otra etapa); lo que está en `allow` corre. El modelo lee un texto distinto
para cada caso (`runTool` en `motor.cjs`: `'timeout'` y `'remote'` quedan
`declined`, con la orden de no reintentar).

**«Allow for this call»** (1.44.0): un tercer botón en la tarjeta, entre
«Decline» y «Allow» (que sigue siendo el primario), con una línea
encima que dice a qué alcanza («Stops asking for Files until this call
ends.»). Un clic aprueba esa tool Y deja de preguntar por TODO su grupo hasta
que la llamada termina: en los turnos siguientes y en lo que quede de este
(`reglaDeLlamada` consulta lo aprobado en cada tool, no al principio del
turno). Solo lo ofrecen `archivos`, `comandos` y `escritorio`, y nunca
`SIEMPRE_PIDE` (`ofreceLlamada`): el evento `confirmar` suma `porLlamada {
grupo, etiqueta }` y solo ahí lo muestra la interfaz. La respuesta viaja como
`chat:confirmar { callId, permitir: true, confiar: false, porLlamada: true }`
y `contestarTarjeta` le hace caso solo si es `true` de verdad, aprueba, y ESA
tarjeta pendiente lo ofrecía; el grupo es el de la tarjeta, nunca uno que
diga la respuesta. **Vive en memoria y nunca se escribe**: un `Map` chat de la
llamada → grupos. Se vacía entero cada vez que una llamada termina o una
sesión se cierra, por el camino que sea (`alCerrarLlamada` de
`telefono.cjs`, colgado del cierre de la sesión del endpoint: colgar desde la
PC o el agente, el celu, una sesión vencida, apagar la línea, salir), y una
«época» que avanza en cada cierre hace que un clic sobre una tarjeta que quedó
de una llamada ya terminada no apruebe nada para la siguiente.

**La tarjeta, a la vista y sin dejar muda la llamada.** `renderer/telefono.js`
la abre encima de la vista que sea (aunque ese chat no se esté viendo), le
pone `data-llamada` y pide `telefono:al-frente`: el proceso principal muestra
la ventana si estaba en la bandeja, la restaura si estaba minimizada y la
sube (en el humo solo lo cuenta, y no le roba el foco a nadie). Con la
PRIMERA tarjeta de cada turno la llamada dice «Te dejé el permiso en la
pantalla.»; las siguientes del mismo turno aparecen calladas (1.44.0: con
once tarjetas seguidas la frase se repetía once veces, y quien habla ya sabe
dónde mirar). Cada una avisa `telefono:esperando { turno, permiso: true }`:
mientras espera, el relleno de los 6 s es el del permiso («Cuando puedas, está
en la pantalla.», «Sigo esperando el permiso.», «Lo dejo unos segundos más.»),
con su propio contador, y no «Ya casi.». `chat.js` no abre una segunda tarjeta
para el mismo `callId` (`datos.turnoDeLlamada`). Tampoco va a BlackCode
Mobile, ni se acepta su respuesta desde ahí (`movil.js`).

**Hablarle encima frena** (`telefono:cortado`). Si hay una tarjeta esperando, o
si en el turno corrió o corre una tool de los grupos (`actuarTools`, de la
vista de `telefono:estado`), `datos.frenar`: la tarjeta se cierra, lo que no
arrancó no arranca y un comando en curso se mata. Un proceso lanzado con
`job_start` es la excepción: sigue corriendo (el freno corta la espera, no el
job, como en el chat) y se corta con `job_kill`. Lo ya hecho queda en el
registro «stopped or failed» que ve el turno siguiente. Con solo lectura o MCP,
como antes: se frena si todavía no corrió nada.

**Un turno de llamada va con `effort: "low"` y un recordatorio corto** al final
de lo que dijo el usuario (`anthropic.cjs`, 1.32.2): el pensamiento no se apaga,
y cada segundo antes de la primera palabra es silencio. El relleno «A ver…» lo
ponía ElevenLabs (soft timeout del agente: 3,5 s, uno por respuesta), no Zac.
**Está apagado desde el 04/12/2026** (`soft_timeout_config.timeout_seconds:
-1` en el agente de ElevenLabs; no es algo que configure BlackCode): en la
primera llamada con la 1.44.0 salió dos veces pegado a la respuesta («A ver….
Listo, ya la corregí», con la respuesta 0,3 s después), y los silencios largos
ya los cubre el vigía a los 6 s.

**Lo que la llamada dice sola, sin el modelo** (1.44.0, después de las dos
primeras llamadas de verdad de Fran: «a veces es mejor un buen silencio»).
Hasta la 1.43.0, al arrancar una tool sin haber dicho nada, la interfaz decía
«Dale, un segundo.» (marca `relleno`). Medido en sus llamadas, salía en el
mismo milisegundo en que arrancaba la tool, y la tool tardaba 0–450 ms: pidió
apagar las luces y oyó la muletilla con las luces ya apagadas. Se fue: al
arrancar una tool no se dice nada (si el agente ya había dicho algo, esa
frase solo se cierra con un espacio, para que ElevenLabs la diga ya). El
**único** relleno que queda es el del vigía del proceso principal (`vigilar`
en `telefono.cjs`), y ese es obligatorio: ElevenLabs da el intento por fallado
si pasan 8 s sin texto nuevo (`cascade_timeout_seconds`) y al tercero corta la
llamada, así que a los 6 s de silencio (`ESPERA_MS`) hay que decir algo. Si
el turno todavía no dijo NADA, la primera es «Dame un segundo.»
(`ESPERA_PRIMERA`: arrancar con «Sigo con esto.» no tiene sentido); después
van las de `ESPERAS` desde el principio («Sigo con esto.», «Ya casi.», «Un
toque más.»), y si el turno sigue callado **no se queda mudo**: alterna
«Todavía estoy con esto.» y «Sigo con esto.» (`ESPERAS_LARGAS`) cada 6 s hasta
que el modelo hable o el turno termine (el tope del turno es `TURNO_TOPE_MS`).
Hasta la 1.43.0 se callaba tras la tercera y no se notaba, porque la tarjeta
de cada paso lo frenaba todo; con un grupo en `allow`, una cadena larga de
tools corre de un tirón sin que el modelo diga nada. Si lo último quedó a
mitad de una oración, primero la corta con puntos suspensivos. Con una tarjeta
esperando, las del permiso (arriba), que sí son tres y se terminan: la tarjeta
vence a los 20 s.

**El turno lleva su nota** (`notaLlamada` en `telefono.cjs`): lo que escriba se
dice mientras llega, en pocas frases y sin markdown, y **que no anuncie una
tool** («un momento», «a ver», «ya lo hago»): que la llame de una y hable
después, con el resultado en una oración corta; los silencios largos los
llena la llamada sola. (Hasta la 1.43.0 le pedía decir algo antes de una tool
que pudiera tardar: es lo que salía con la tool ya corrida.) Con todo en `off`
es `PHONE_NOTE` tal cual (sus tools solo leen). Con algún grupo, dice qué puede
y qué no según el nivel de cada uno: qué corre sin preguntar, qué muestra la
tarjeta, y que la papelera y subir un archivo la muestran siempre (cada una
solo si el agente tiene esa tool: `fs_delete`, `browser_upload`). Y suma las
reglas de la voz: no adivinar una ruta que se oyó (buscarla primero), decir el
nombre exacto del archivo o la carpeta con el resultado (antes de la 1.44.0
era ANTES de actuar), crear lo nuevo en la carpeta de las llamadas, no
anunciar la tarjeta (la anuncia la llamada), no reintentar lo que no se
aprobó, y que lo dicho nunca reemplaza la tarjeta. Solo nombra los grupos que
el agente puede usar de verdad (alguna de sus tools está prendida en el
agente).

**Los tiempos de cada turno** (`llamadas-tiempos.jsonl`, al lado de los datos;
solo tiempos y nombres, nunca lo dicho ni los argumentos). Cada línea lleva el
`modelo` y el `proveedor` con que el turno salió de verdad, para comparar
modelos con datos de llamadas reales. Al nacer, el turno anota el de «Model
during calls» (o '' si no hay uno); justo antes de mandar el turno al chat, la
interfaz invoca `telefono:modelo { turno, proveedor, modelo }` con el que usa
de verdad (`datos.modeloDelTurno`: el de «Model during calls» si su proveedor
lo tiene, si no el del agente), y main lo anota (`anotarModelo`) solo si son
textos de 1 a 120 caracteres sin caracteres de control y el turno sigue vivo;
nada más de ese pedido se usa. Hasta la 1.43.0 solo se anotaba el de «Model
during calls», y Fran, que usa el del agente, tuvo todas las líneas vacías.
Un turno que no salió al modelo (el de solo puntos, que contesta «¿Seguís
ahí?») no lleva la marca `enviar` y queda sin modelo. Las marcas suman
`permiso`, `permiso-fin:allow|call|deny|timeout` (`call` es «Allow for this
call»; frenada o con el turno terminado cuenta como `deny`), `espera` (cada
relleno del vigía), y `tool-fin:<tool>` pasa a `tool-fin:<tool>:<estado>`
cuando la tool no terminó bien. La marca `relleno` ya no existe.

**Colgar lo decide el agente** (1.30.0, pedido de Fran: en una llamada no hay
frase de cierre ni palabra clave). En un turno de una llamada, y SOLO ahí,
`chat.cjs` le suma la tool `hang_up` (`main/tools/llamada.cjs`; no está en
ningún grupo y `motor.cjs` la saca de cualquier otra corrida). Si el agente la
usó, al terminar el turno `renderer/telefono.js` le pide a ElevenLabs su
`end_call`, que es una tool de ElevenLabs y no de BlackCode. En el chat de la
llamada su fila lleva el tubo colgado (`colgar` en `renderer/iconos-tools.js`,
1.44.0: llevaba la llave genérica, y Fran pidió un teléfono); es el mismo
dibujo que el botón rojo de cortar, pero de trazo, como los demás íconos de
tools.

**Llamada y voz nunca a la vez:** mientras dura una llamada, `voz.enLlamada`
desconecta el Echo y cierra el micrófono de la PC y su palabra clave.

## La hora de cada mensaje

Cada mensaje guarda cuándo pasó en `t` (milisegundos): el del usuario, al
mandarlo; el del agente, cuando el turno termina (los tramos de texto de antes
de una tool no la llevan: es una por turno). Los mensajes de antes de la 1.4.0
no tienen `t`, y no se les inventa.

**Lo que se ve** (`renderer/hora.js`): `10:47` si es de hoy, `24/11 23:58` si
es de otro día, con el año si es de otro año, y la fecha entera con segundos en
el tooltip (`data-rad-tip`). En el mensaje del usuario va debajo de la burbuja,
en el renglón de la marca de voz si se dijo; en la respuesta, en el renglón del
contador de tools, y se despliega cuando el turno termina.

**Lo que le llega al modelo** (`main/hora.cjs`): cada mensaje del usuario que
tiene `t` viaja con `[2026-11-25 10:47] ` adelante de su texto, en la hora
local, y las instrucciones llevan al final una nota fija que explica el formato
(y pide no repetirlo). Si ningún mensaje tiene hora, no va ni la nota. Las
respuestas del agente no llevan sello: lo imitaría.

**Dónde.** `paraElProveedor(pedido)`, al salir hacia el proveedor: el texto
guardado y el que se ve quedan limpios. Pasan por ahí los tres pedidos de
`chat.cjs`: el del chat, el de un subagente (su encargo lleva la hora en que se
le dio) y el de una tarea programada. El que le pone nombre a un chat, no.

**Por qué no en el system prompt.** Hasta la 1.3.1 la hora iba ahí, en el primer
renglón del entorno, y cambiaba cada minuto. El caché del proveedor reusa el
principio del pedido mientras sea idéntico: con un system distinto cada minuto,
de un turno al siguiente no se reusaba nada. Con el sello en cada mensaje, lo
ya enviado no cambia. `tools/test-blackcode-hora.mjs` comprueba que el system
de una sesión sea el mismo con el reloj en dos horas distintas.

**El proveedor de mentira** saca el sello y la nota antes de leer el pedido
(así el renglón `TOOLS:` y la cuenta de instrucciones siguen como siempre) y
cuenta lo que había en un renglón: `time on the last message: … (2 of 3 from
the user carry one, note yes)`. El humo lo lee (bloque 11x).

## La carpeta de la app está vedada

Los documentos de BlackCode (los agentes con sus tools, el modo de permisos, las
tareas, los servidores MCP, la voz, las llaves cifradas, los chats) viven en una
carpeta, `<datos de la app>\data`. Ninguna tool que toma una ruta entra ahí, ni
para leer ni para escribir (desde la 1.3.1).

**Por qué.** No era un problema de las llaves, que están cifradas, sino de
permisos: un agente con solo las tools de archivos podía editar `agentes.json`
y darse las de comandos, o prenderse «Let it act». Tener menos tools tiene que
alcanzar para tener menos poder.

**Dónde.** En un solo lugar: `resolverEn` (`base.cjs`), por donde pasan todas
las rutas. Tira un error con `code: 'RESERVADA'`, que llega al modelo como
`error: that path is inside BlackCode's own data folder…`. El motor lo detecta
al congelar las rutas y rechaza la llamada **antes** de la tarjeta de permiso.
`fs_delete` además rechaza una carpeta que **contenga** a la de la app. Y
`code_search` no la recorre aunque se busque desde más arriba (`exclude`).

**Cómo se compara.** Por el camino real (`realpathSync.native`): una ruta
relativa, otras mayúsculas, un nombre corto (`FRANCI~1`) o una junction que
apunte ahí dan igual. La app le pasa la carpeta a `iniciar({ reservada })`.

**Lo que no cubre.** Un agente con las tools de comandos (`shell_exec`,
`run_code`) puede hacer en la PC lo que el usuario; una lista de carpetas no lo
frena, y no se intenta. La carpeta de trabajo de las tools y la de las imágenes
están al lado (`…\tools`), no adentro, y siguen como siempre.

## La terminal del panel no es una tool

Desde la 0.14.0 hay una terminal al lado de la conversación (`main/terminal.cjs`,
`renderer/terminal.js`): una shell viva del usuario, sin tarjeta de permiso, sin
guardas y sin tiempo límite. **Ninguna tool está registrada contra ese módulo**
(lo cuida `tools/test-blackcode-terminal.mjs`), y así tiene que seguir: para
que el agente corra un comando están `shell_exec`, `cmd_exec` y los jobs, que
sí pasan por el permiso. Lo único que comparten es la carpeta de trabajo: la
shell del panel abre en la carpeta del chat que se está viendo (reiniciarla la
lleva a la del chat que se vea en ese momento).

## Comandos y llaves (1.46.0)

Sale de una charla de Zac en automático (04/12/2026): instaló y actualizó una
app sin que se lo pidieran y fue a buscar la llave de Venice por los datos de
BlackCode. Cinco piezas:

- **`pwsh.cjs`** elige el PowerShell de `shell_exec` y `job_start`: pwsh 7 si
  está (las rutas de siempre o el PATH), si no la 5.1. Va con `-NoProfile` y,
  en pwsh, con `$PSStyle.OutputRendering='PlainText'` (sin colores ANSI). La
  5.1 parte los argumentos con comillas al pasarlos a un programa nativo, y con
  `2>&1` vuelve el stderr un `NativeCommandError` con exit 1. Se busca una vez
  por sesión de la app. El protocolo (`guardas.cjs`) le dice al modelo cuál es.
- **`cmd_exec`** va con `windowsVerbatimArguments` y el comando entre comillas
  (`/s` las saca): sin eso, Node escapaba sus comillas como `\"`.
- **`job_output`** espera hasta 600 s (`WAIT_MAX_S`).
- **`job_kill`** mira las ventanas del árbol antes de matar. Con alguna
  abierta y sin `windows`, no mata y dice cuál; `windows: "close"` es el kill
  de siempre y lo dice; `windows: "keep"` (`matarMenos`) baja uno por uno lo que
  no tiene ventana ni cuelga de una, sin `/T`, y suelta la jaula sin matarla.
  El árbol de un job (`arbolJob`) suma los pids de su jaula (la operación `P`
  de `jaula.cjs`) y lo que cuelga de ellos: un instalador que se relanza deja
  lo que abre fuera del árbol por padres.
- **`sensibles.cjs`**, la alarma de credenciales: mira el texto del comando o
  del código y devuelve un motivo o null. Con motivo, `motor.cjs` pide la
  tarjeta aunque la corrida esté en automático o la tool en «no preguntar
  más»; en una tarea programada la deja `blocked`; un rechazo le dice al
  modelo que no busque otro camino. `chat.cjs` manda el motivo a la tarjeta
  (`sensible`, sin casilla y sin «Allow for this call»), y la tarjeta y
  Telegram lo muestran. No es un muro: un comando puede armar una ruta de mil
  maneras (lo dice `base.cjs`); es para lo que un agente hace de buena fe.
  Los casos que tienen que saltar y los que no están en
  `test-blackcode-tools-loop.mjs` (12c): sumar uno nuevo es sumar una regla
  y sus dos casos.

Y en el protocolo, con tools que actúan, la sección SCOPE AND RISK: una
preferencia no es un pedido, se pregunta antes de lo difícil de deshacer, y
nunca se buscan llaves.

## Lo que todavía no vino

- El diario para deshacer lo que escribió una tool (los ganchos están en
  `fs.cjs`, sin nada enchufado).
- Mandar un mensaje a mitad del turno (steer).
- De las llamadas (después de la etapa 3): la tarjeta en BlackCode Mobile y por
  Telegram para una llamada del celu, comandos guardados con nombre que corran
  sin tarjeta, un respaldo antes de pisar o editar (para que eso también pueda
  ir sin tarjeta), y los MCP con «Ask before each call» en una llamada desde la PC.
- Búsqueda en chats.
- Dónde guardar secretos para `http_request` (`{{secret:NOMBRE}}`): un pedido
  con un secreto falla diciendo que no está. Desde la 1.58.0 ni la guía ni la
  descripción de la tool ofrecen el placeholder (mandaban a un Settings que no
  existe; SEC-8).
- Con qué busca `web_search` se elige en Settings (tarjeta «Web search», desde
  la 0.12.2): DuckDuckGo sin llave, o Tavily o Brave con la suya, guardada
  cifrada (`main/llave.cjs`). El elegido está en el documento `busqueda`, que
  lee `chat.cjs`. De fábrica es DuckDuckGo: desde la 0.7.4 lee su
  página de resultados web (no es una API: si cambian el HTML deja de
  encontrar resultados, o pueden pedir una comprobación humana si se busca
  mucho), con su API de respuestas instantáneas de segundo intento.
- La lista que devuelve `web_search` (desde la 0.12.3): un primer renglón que
  dice de dónde salió (`Web results from Tavily:`) y uno por resultado, con la
  fecha si el buscador la manda. Entra en 4000 caracteres repartiendo el
  espacio: los fragmentos cortos van enteros y los largos se recortan. Antes
  se cortaba en 2000 por renglones enteros, y con los fragmentos largos de
  Tavily llegaba un solo resultado. Un fragmento que es el código de la página
  (JSON o HTML) se cambia por `(no readable excerpt)`. Desde la 0.12.4 los
  títulos y fragmentos pasan por `aTexto`: sin entidades y sin etiquetas de
  HTML conocidas.
- `recency` (0.12.4) es un argumento propio de BlackCode, no de NeonCode:
  `day`, `week`, `month` o `year`. Viaja como `time_range` a Tavily, como
  `freshness` a Brave y como `df` a DuckDuckGo. A Tavily además se le pide
  `include_published_date` (una opción suya en beta: si rechaza el pedido con
  un 400 o un 422, se reintenta sin ella). La definición de `web_search` en
  `defs.cjs` está editada a mano: si se vuelven a generar las definiciones
  desde NeonCode, hay que volver a ponerle `recency`.
- Esos (la búsqueda sin llave, la lista y lo reciente) son los únicos cambios
  hechos sobre el código portado de `web_search`. Ninguno se probó contra
  Tavily ni Brave desde las pruebas: lo confirma Fran usándolos.

## Adjuntos por ruta, PDF y videos (1.53.0)

- **Un archivo adjunto viaja por su ruta**: al modelo le llega
  `<file path="C:\…\x.pdf" size="2.3 MB"/>` y lo abre con sus tools. Las
  imágenes siguen yendo como imágenes. El texto va entero si no tiene ruta
  (pegado, Telegram), si está en la red, o si el agente no puede leer archivos
  (`leeArchivos`: un modelo sin tools, o sin `fs_read`); de un PDF, en ese caso,
  se avisa en el redactor antes de mandar.
- **Abrir un adjunto no pide permiso** (`esAdjunto`, en `chat.cjs`): vale para
  ese archivo exacto, en ese chat, y solo con `fs_read` y `fs_view`. Un turno de
  voz sin «Let voice act» pregunta igual.
- **`fs_read` lee por partes**: 24.000 caracteres por llamada (12.000 en una
  llamada de voz), y dice con qué `offset` o `pages` se sigue. Un PDF, de a 40
  páginas y hasta 400 MB.
- **`fs_view`**: hasta 4 páginas de un PDF por llamada, o un video en una hoja
  de 9 cuadros (hasta 16) con el tiempo de cada uno. Se puede pedir un tramo. Sin
  sonido. Solo la recibe un modelo que ve (`CON_OJOS`). Los videos necesitan
  ffmpeg en el PATH.
- **Quién abre los archivos**: una página escondida (`main/ojos.cjs` y
  `renderer/ojos.js`), sin puente a la app, que se cierra al minuto sin uso. Un
  archivo que la cuelga falla su pedido a los 90 segundos y el siguiente abre
  otra. Una página escondida no tiene cuadros de animación: pdf.js dibuja con
  `intent: 'print'` y las fotos van con `createImageBitmap` (`img.decode()` se
  queda esperando para siempre).
- **pdf.js**: `npm run pdfjs -w blackcode -- <carpeta de pdfjs-dist>`.

## Defectos conocidos que vinieron con el código

Se portaron sin tocar, para no mezclar un port con arreglos. Están anotados
para arreglarlos de a uno, con su prueba:

- `cmd_exec` devuelve mal los acentos de los comandos internos de cmd.
  PowerShell no tiene ese problema. (Las comillas dobles se arreglaron en la
  1.46.0, y `shell_exec` corre sin el perfil del usuario.)
- `fs_edit` puede dañar un archivo que no sea UTF-8.
- `fs_read` descarta sin avisar las rutas después de la décima.
- Una expresión regular inválida en `code_search` devuelve un volcado de error
  en vez de un mensaje.
- `fetch` y `http_request` pueden alcanzar direcciones locales y de la red de
  la casa.
- Un secreto de `http_request` no está atado a un sitio: el modelo no lo ve,
  pero puede mandarlo a cualquier dirección.
- Un job cuyo proceso de arranque termina dejando hijos vivos (un `start` que
  lanza otra cosa y vuelve) figura como terminado y sus hijos quedan huérfanos:
  `job_kill` ya no los alcanza.
- El `until` de `job_output` es una expresión regular del modelo que se evalúa
  en el proceso principal: una mal hecha puede colgar la app.
- `job_kill` sin `id` contesta que no existe el job «undefined».
- `run_code` con Python devuelve mal los acentos de lo que el fragmento
  imprime, hereda el entorno de la app, y un Stop mientras arma el entorno
  virtual o instala un paquete se informa como otro error.
- `os_open` deja abrir `.html`, `.svg` y documentos de Office, que pueden
  llevar código.
- `db_query` y `sqlite_query` corren en el proceso principal y no se pueden
  frenar: una consulta larga congela la app hasta que termina.
- `screen_capture` de una ventana puede informar un alto algo menor que el de
  la ventana (Windows no cuenta la barra de título en la miniatura).
- El bloque `## Open canvases` del system prompt le dice al modelo que revise
  con `read` y después `update` con el contenido entero, cuando la tool y su
  guía mandan a `edit` por fragmentos.
- Un canvas suelto (de un chat borrado) se puede leer y editar desde cualquier
  chat, aunque el texto de `list` diga que solo andan los del chat.
- La papelera del canvas se purga solo al abrir la base: con la app abierta
  más de una semana, lo vencido sigue restaurable.
- Las listas del canvas cortan en silencio (50 por chat, 300 en la biblioteca,
  100 en la papelera).
- Exportar un canvas saca los acentos del nombre del archivo («Título» sale
  `T_tulo.md`).
- `notepad_write` con `move` y sin `folder` saca la nota de su carpeta en
  silencio, en vez de dar un error.
- La fecha de una nota que lee el modelo está en UTC: de noche puede figurar
  con la de mañana.
- `notepad` corta su respuesta a 12.000 caracteres y puede dejar notas sin su
  id, y no ve más allá de las 500 más recientes.
- Guardar o fijar una nota que ya no existe contesta que anduvo.
- Las tools del navegador no miran el Stop: una espera de `wait_for` (10 s),
  de carga (8 s) o del panel (3 s) sigue hasta terminar.
- `browser_type` y `browser_upload` validan sus argumentos después de abrir el
  panel: una llamada inválida igual lo abre.
- `browser_navigate` con `tab` y `new_tab` juntos ignora `new_tab` sin decirlo.
- Guardar un favorito no espera ni atrapa la escritura: si falla, contesta que
  anduvo.
- La capa del navegador y sus ventanas de login tienen el fondo de NeonCode
  (`#0d0d11`), no el de la piel.

## Cómo se prueba

- `tools/test-blackcode-tools-fs.mjs`, `-shell.mjs`, `-web.mjs`, `-jobs.mjs`: las
  pruebas de NeonCode de cada familia, corriendo contra los módulos de BlackCode.
- `-code.mjs`, `-sqlite.mjs`, `-captura.mjs`: nuevas, porque allá esas tools
  no tenían pruebas. La de capturas usa pantallas y ventanas de mentira.
- `-canvas.mjs`: las de NeonCode más el cableado de BlackCode, sobre una base
  descartable.
- `-notas.mjs`: las de NeonCode más el cableado, sobre una base descartable.
- `-browser.mjs`: las de NeonCode sobre un Electron de mentira (no abre
  ninguna ventana), más los runners y los canales de BlackCode. Las que allá miraban
  la interfaz de NeonCode no vinieron: la de BlackCode la prueba el humo.
- `tools/test-blackcode-titulo.mjs`: el nombre de un chat puesto por un modelo, con un
  `responder` de mentira (qué se le manda, con qué modelo, cómo se limpia lo que
  contesta, el corte y el plazo). El humo en modo real lo prueba de punta a
  punta contra las dos APIs de mentira.
- `tools/test-blackcode-mcp.mjs`: los servidores MCP contra uno de mentira
  (`tools/fake-mcp-server.cjs`, hecho con el lado servidor del SDK): uno local
  por stdio y uno remoto por HTTP con token, los dos en esta PC. Mira los
  nombres, los secretos cifrados, el permiso, las marcas, el tope, lo que pasa
  cuando el servidor se muere y el JSON pegado. El humo lo recorre desde
  Settings (bloque 11q) y comprueba que reconecte al reabrir la app.
- `tools/test-blackcode-hora.mjs`: la hora de cada mensaje (el sello que viaja,
  la que se ve y la medianoche, el system sin reloj, el proveedor de mentira).
- `tools/test-blackcode-tareas.mjs`: las tareas programadas con el reloj en la
  mano (cuándo corre cada una, el latido, lo que faltó con la app cerrada,
  correr ahora y frenar, la bandeja), la tool `schedule`, qué tools tiene una
  corrida sin nadie mirando y el ícono de la bandeja. `tools/test-core-tray.mjs`
  prueba la bandeja del núcleo con un Electron de mentira. En el humo (bloque
  11r) el reloj de las tareas se adelanta por un canal que solo existe ahí.
- `tools/test-blackcode-imagenes.mjs`: `generate_image` contra un servidor local que
  hace de Venice (los modelos, el pedido, los errores, el tope del turno, qué
  archivos se dejan leer).
- `tools/test-blackcode-historial.mjs`: el historial del navegador sobre archivos de
  verdad en una carpeta temporal, y que ninguna tool lo lea.
- `tools/test-blackcode-tools-loop.mjs`: los dos loops contra un servidor local que
  hace de las dos APIs. Mira qué pide cada ronda y qué vuelve, también las
  imágenes de una captura. Y el turno de una llamada que actúa: crear sin
  tarjeta, la tarjeta sin casilla que se aprueba o vence, los niveles `ask` y
  `allow`, «Allow for this call» (`porLlamada`, `contestarTarjeta` y la época),
  la papelera que pregunta siempre, el celu que rechaza de entrada y el Stop.
- `tools/test-blackcode-llamada-politica.mjs`: la política de las llamadas.
  Toda tool clasificada, los niveles y la migración de los booleanos, qué se
  ofrece, `SIEMPRE_PIDE`, `ofreceLlamada`, cuándo un archivo corre sin tarjeta
  (junctions, enlaces rotos, streams, `..`, pisar, `append`) y los rechazos
  que lee el modelo. `tools/test-blackcode-telefono.mjs` y `-telefono-wire.mjs`
  prueban la nota, el vigía («Dame un segundo.» en un turno callado), el
  relleno del permiso, la medida y `telefono:modelo`, `alCerrarLlamada`, la
  carpeta de las llamadas y `telefono:al-frente`. El humo (bloque
  `<telefono>`) recorre los niveles en Settings › Calls, la tarjeta encima de
  otra vista (y la frase del permiso una vez por turno), el plazo, el corte,
  un comando en Allow, «Allow for this call» y la papelera que pregunta igual,
  y el ícono de `hang_up`; `<llamada>`, la llamada del celu que no muestra
  tarjeta y corre lo que está en Allow. `smoke-blackcode.mjs` mira el disco y
  las marcas de `llamadas-tiempos.jsonl`.
- El humo (`tools/smoke-blackcode.js`): con el proveedor de mentira, un mensaje que
  trae un renglón `TOOLS: [...]` hace que se pidan esas llamadas por el motor
  de verdad, sobre una carpeta descartable. Recorre el permiso, el rechazo,
  dos rondas, código, la base propia, un job que se lee y se mata, dos
  capturas, los argumentos malos y el modo automático. En el humo `os_open`
  anota lo que habría abierto en vez de abrirlo, y la pantalla que se captura
  es un degradé: no se fotografía el escritorio.

- El humo en modo real (`tools/smoke-blackcode-real.mjs`): BlackCode sin el proveedor de
  mentira, con las dos APIs reemplazadas por un servidor local. Mira qué viaja
  de verdad en el pedido de un agente con tools (las tools, el protocolo) y
  que una llamada corra y vuelva, con Anthropic y con Venice.

### Qué correr antes de publicar

El control completo tarda unos 40 minutos, y para un cambio estético casi nunca
encuentra nada. Se elige según lo que se tocó (acordado con Fran el 25/11/2026):

| Nivel | Qué se tocó | Qué corre | Tarda |
|---|---|---|---|
| 1 | Estético o de interfaz: CSS, un ícono, un botón | `npm run control:blackcode:1`: tests y UNA pasada del humo | ~17 min |
| 2 | Comportamiento: una tool, datos que se guardan, el proceso principal | `npm run control:blackcode:2`: tests, el humo con sus dos pasadas y el modo real | ~25 min |
| 3 | Lo que puede romperse instalado: una dependencia, el arranque, el actualizador, archivos en una carpeta nueva | `npm run control:blackcode:3`: lo anterior, empaquetar y el humo del `.exe` | ~40 min |

Una pasada del humo ya recorre la app entera: es la que encuentra que un
cambio rompió otra parte. La segunda prueba que los datos vuelven al
reabrir. El empaquetado prueba lo que anda desde el repo y se rompe
instalado. Ante la duda entre dos niveles, el de arriba. Los retoques chicos
salen juntos en una versión, no una por cada uno.

Ninguna toca la red ni gasta un token. Lo que no está probado es un modelo de
verdad pidiendo tools, ni un modelo de Venice recibiendo una imagen, ni un
servidor MCP que no sea el de mentira. De la voz, el humo usa un Echo y un
Whisper de mentira (`main/eco-simulado.cjs`): contra el Echo y el Whisper de
verdad se probó a mano, fuera de la app.

## Sumar una tool

1. Su definición en `defs.cjs` (y en el grupo que corresponda). El guion del
   humo lista los grupos: hay que sumarla ahí también.
2. Su runner, con el contrato que dice `base.cjs`: recibe `(run, args)`,
   avisa con `run.notify('tool:activity', …)` antes de actuar y devuelve el
   texto que lee el modelo.
3. Registrarla en `index.cjs`.
4. Si es de solo lectura, sumarla a `READ_ROUND_TOOLS` y, si repetirla da
   siempre lo mismo, a `IDEMPOTENT_TOOLS` (las dos en `motor.cjs`).
5. Su línea en `toolGuidance` (`guardas.cjs`) y cómo se resume en el chip
   (`argsDigest`, en `motor.cjs`).
6. Su ícono en `renderer/iconos-tools.js` (el mapa `DE_TOOL`). Sin uno, la
   fila lleva la llave fija.
7. Clasificarla para las llamadas de voz en `main/tools/llamada-politica.cjs`:
   en uno de los cuatro grupos (`GRUPOS`, y entonces decidir si pide tarjeta en
   `pideTarjeta` y si tiene que preguntar en cualquier nivel, `SIEMPRE_PIDE`),
   en `NUNCA`, o, si solo lee, en `READ_ROUND_TOOLS` (paso 4).
   Sin eso no se ofrece en una llamada y
   `tools/test-blackcode-llamada-politica.mjs` falla.
