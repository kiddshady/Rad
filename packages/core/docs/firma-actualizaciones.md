# La firma de las actualizaciones (núcleo 0.30.0)

IPC-1 de la auditoría de BlackCode (9/12/2026). Hasta el núcleo 0.29.1,
electron-updater instalaba lo que hubiera en el repo de releases de cada app. El
sha512 del `latest.yml` viene del mismo release que el instalador, así que no
dice quién lo armó. Quien pudiera publicar en ese repo (el token de `gh` de una
PC o la cuenta de GitHub) le hacía instalar un `.exe` propio a todas las apps
instaladas, en la UCX y en la UCK1, con un clic en «Descargar».

## Cómo funciona

- **Un par ed25519 propio.** La clave pública va en
  `packages/core/main/clave-actualizaciones.cjs`, adentro de cada app. La
  privada vive fuera del repo, que es público, y nunca se imprime.
- **Qué se firma** (`firma.cjs`, `mensaje()`): `rad-update-v1`, el `appId` de la
  app, la versión y el sha512 del `.exe`, un dato por renglón. Por el `appId`,
  la firma de una app no sirve para otra. Por la versión, un instalador viejo y
  firmado no se puede volver a servir como versión nueva.
- **Dónde viaja:** un campo más del `latest.yml`, `radSignature: <base64>`. El
  updater ya baja ese archivo y lo entrega entero, así que la firma llega con la
  info de la versión, sin otro pedido y sin armar URLs. Las instaladas viejas
  ignoran el campo.
- **Quién firma:** `tools/release.mjs`. Antes de compilar comprueba que la clave
  privada sea la pareja de la pública que trae el núcleo, y que el `appId` del
  build sea el mismo que la app le pasa a `rad.start`. Después de compilar firma
  y verifica dos veces: el `dist` local y lo que sirve GitHub.
- **Quién verifica:** `updater.cjs`, en tres lugares.
  1. Al encontrar una versión: sin firma, no se ofrece bajarla.
  2. Al terminar de bajar: calcula el sha512 del archivo bajado (no lo lee del
     `latest.yml`) y verifica. Si no da, lo borra de la caché y no queda «lista».
  3. Al instalar: tapa el `install` del updater, que es lo que llaman
     `quitAndInstall` y la instalación sola al cerrar la app
     (`autoInstallOnAppQuit`). Vuelve a calcular el hash del archivo que se va a
     correr. Es la barrera que cuenta; las otras dos sirven para avisar antes.
- **Qué ve Fran:** un toast de peligro, «La versión X no viene con una firma
  válida: no se instala» (en BlackCode también en Settings › About). Viaja como
  `{ state: 'error', reason: 'signature', version, message }`.
- **Sin clave pública** (mientras `CLAVE_PUBLICA` es `null`), la app no instala
  ninguna actualización y `release.mjs` no publica. Cierra por las dos puntas:
  no se puede repartir un núcleo que después no sepa verificar.

Lo prueba `tools/test-core-firma.mjs` (en `npm test`) con claves de usar y
tirar: instalador alterado, sin firma, firmado con otra clave, de otra app,
reetiquetado con otra versión, y la caché cambiada después de verificar.

## Crear la clave (lo decide Fran)

```
node tools/release-key.mjs --out "<ruta fuera del repo>\rad-release.pem"
```

Con `RAD_RELEASE_KEY_PASS` en el entorno, la privada sale cifrada con esa
contraseña. La pública queda escrita en `clave-actualizaciones.cjs`, que se
commitea con una subida del núcleo. `release-key.mjs` no pisa un `.pem` que ya
existe, no escribe adentro del repo, y no cambia una clave pública que ya está
sin `--reemplazar`.

Dónde guardarla define de qué protege:

- **En la UCX, sin contraseña** (o con la contraseña en una variable de
  entorno): protege del caso principal de la auditoría, un token de GitHub
  robado o la cuenta tomada desde afuera. No protege de un agente con shell en
  la UCX, que puede leer la clave igual que lee el token. Se sigue pudiendo
  publicar sin que Fran esté.
- **Cifrada, con una contraseña que tipea Fran en cada release**, o en un
  pendrive que se conecta solo para publicar: protege también de un agente con
  shell. Publicar pasa a necesitar a Fran.

Hay que guardar una copia de la privada en otro lado. **Si se pierde, las apps
instaladas no pueden actualizarse nunca más**: todo lo firmado con una clave
nueva lo rechazan. La única salida es reinstalar a mano en cada PC con un
instalador nuevo.

Aparte de la firma: el token que usan los agentes para `git push` no debería
poder crear releases. Un token *fine-grained* limitado a los repos de código
alcanza.

## Plan de transición para las instaladas viejas

El problema: una app con núcleo 0.29.1 o anterior no verifica nada. La primera
versión que trae la verificación le llega como cualquier otra, **sin
verificar**. Ese salto no se puede cerrar desde el código: lo instala el
updater viejo.

1. **Crear la clave** y commitear la pública con el núcleo (con el OK de Fran
   sobre dónde guardarla).
2. **Publicar una versión puente de cada app** (BlackCode, Idiolect, Krums y la
   vitrina) con el núcleo 0.30.0 y la clave. Conviene hacerlo todo junto y
   enseguida: mientras la cuenta de GitHub está en manos de Fran, el salto sin
   verificar instala lo que publicó él. `release.mjs` ya comprueba que lo que
   sirve GitHub es lo que se compiló y que la firma verifica.
3. **Actualizar las dos PCs** (UCX y UCK1), cada app, y mirar en «Acerca de» que
   la versión sea la puente o una posterior. Una app que se queda vieja (la UCK1
   apagada unas semanas) mantiene el salto abierto: cuando vuelva, instala sin
   verificar la última versión que encuentre, sea cual sea. Mientras haya una
   así, el riesgo de antes sigue para esa app en esa PC.
4. **Desde ahí, todo se verifica.** Un release sin firma o con otra firma se
   rechaza y se avisa. `release.mjs` ya no publica sin firmar.
5. **Probarlo de verdad** con `tools/test-update.mjs` sobre una instalada puente,
   contra la versión siguiente firmada. Queda pendiente una prueba de punta a
   punta del rechazo: la app instalada contra un servidor local que sirva un
   `latest.yml` sin firma.

## Lo que no cubre

- Un agente con shell que lea la clave privada, si la clave queda a su alcance
  (ver arriba).
- El `app.asar` ya instalado: la instalación es por usuario y sin los fuses de
  integridad de Electron, así que cualquier proceso de Fran lo puede retocar. Es
  local y queda fuera de este modelo de amenaza.
- La caché del updater es del usuario. Lo que se cambie ahí después de
  verificado se vuelve a verificar al instalar, pero entre ese hash y el momento
  en que corre el instalador hay un instante.
