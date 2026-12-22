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
- **La clave** se creó el 10/12/2026 y viaja desde el núcleo 0.30.1 (huella
  `97a2b765a93ace8b`: los primeros 16 hex del sha256 de la pública).
- **Sin clave pública** (si `CLAVE_PUBLICA` fuera `null`), la app no instala
  ninguna actualización y `release.mjs` no publica. Cierra por las dos puntas:
  no se puede repartir un núcleo que después no sepa verificar.

Lo prueba `tools/test-core-firma.mjs` (en `npm test`) con claves de usar y
tirar: instalador alterado, sin firma, firmado con otra clave, de otra app,
reetiquetado con otra versión, y la caché cambiada después de verificar.

## Crear la clave

```
node tools/release-key.mjs --out "<ruta fuera del repo>\rad-release.radkey"
```

**Lo corre Fran en su terminal** (decisión del 10/12/2026: la clave va cifrada
y la contraseña la tipea él). Pide la contraseña dos veces, sin mostrarla, de 12
caracteres o más. La privada queda en un `.radkey` cifrado
(`tools/clave-release.mjs`): scrypt con N = 2^17, unos 0,3 s y 128 MB por
intento, así que probar contraseñas contra una copia robada sale caro, más
AES-256-GCM. El cifrado PEM de Node usa PBKDF2 con 2048 vueltas, que es
demasiado barato. La pública queda escrita en `clave-actualizaciones.cjs`, que
se commitea con una subida del núcleo. `release-key.mjs` no pisa una clave que
ya existe, no escribe adentro del repo y no cambia una pública que ya está sin
`--reemplazar`.

Para publicar, `RAD_RELEASE_KEY` apunta al `.radkey` y `release.mjs` pide la
contraseña en la terminal. Sin terminal se niega, así que **un agente no puede
publicar solo**, y tampoco firmar aunque lea el archivo. Publicar pasa a
necesitar a Fran: el agente prepara la versión y Fran corre `release.mjs`.
`RAD_RELEASE_KEY_PASS` existe para los tests; ponerla en el entorno
de la PC tira abajo esta protección.

Lo que esto cubre, según dónde quede la clave:

- Un token de GitHub robado o la cuenta tomada desde afuera: sin la clave y su
  contraseña no hay release que una app instale.
- Un agente con shell en la UCX: lee el `.radkey`, pero no la contraseña.
  Podría esperar a que Fran la tipee y leerla de la terminal: para eso tiene que
  estar corriendo con su shell en ese momento.

Hay que guardar una copia del `.radkey` en otro lado (un pendrive), y no
olvidarse la contraseña. **Si se pierde cualquiera de las dos, las apps
instaladas no pueden actualizarse nunca más**: todo lo firmado con una clave
nueva lo rechazan. La única salida es reinstalar a mano en cada PC con un
instalador nuevo.

### La copia en papel

`tools/release-key-papel.mjs` (lo corre Fran) pasa el `.radkey`, **cifrado**, a
una hoja para imprimir: un QR y 8 renglones de 30 caracteres A–Z y 2–7 (sin 0/O
ni 1/I), cada uno con dos letras de control. Son 144 bytes: los parámetros de
scrypt, la sal, el iv, el tag, la privada cifrada, la pública y un control
general (`tools/clave-papel.mjs`).

```
node tools/release-key-papel.mjs hoja          # la hoja, al lado del .radkey
node tools/release-key-papel.mjs comprobar     # tipear (o pegar lo que lee el celu) y ver que da la misma clave y abre
node tools/release-key-papel.mjs restaurar --out <ruta>\rad-release.radkey
```

Si un renglón se tipea mal, dice cuál. La hoja explica el formato, así que se
puede recuperar aunque no esté el repo. La contraseña no va en la hoja: va en
otro papel y en otro lugar. Lo prueba `tools/test-release-papel.mjs`, que lee el
QR con jsQR.

Aparte de la firma: el token que usan los agentes para `git push` no debería
poder crear releases. Un token *fine-grained* limitado a los repos de código
alcanza.

## Plan de transición para las instaladas viejas

El problema: una app con núcleo 0.29.1 o anterior no verifica nada. La primera
versión que trae la verificación le llega como cualquier otra, **sin
verificar**. Ese salto no se puede cerrar desde el código: lo instala el
updater viejo.

1. **Crear la clave:** Fran corre `release-key.mjs` en su terminal. Después se
   commitea la pública con una subida del núcleo.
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
   contra la versión siguiente firmada. El rechazo ya se probó de punta a
   punta el 2026-12-10: la vitrina 0.16.0 empaquetada, haciéndose pasar por la
   0.15.0, contra un servidor local. Sin firma, no ofrece la versión. Con una
   firma de otra clave, o con el instalador alterado (y el sha512 del yml puesto
   a tono), la baja, la rechaza, la borra de la caché y no instala. Con el
   release publicado de verdad, queda «lista».

## Las apps que no están hechas con Rad

Scrawl, Umbral y Calco usan la misma clave desde el 22/12/2026 (0.9.1, 1.3.4 y
0.8.1). Cada una lleva en `firma/` (o `src/firma/`) una copia de `firma.cjs`,
de `clave-actualizaciones.cjs` y de `tools/firma-suelta/barrera.cjs`, que pone
en su updater las mismas tres barreras. Lo propio es `app.cjs`, con su appId.

- `node tools/firma-suelta/copiar.mjs S:/tools/<App>` pone las copias al día.
  Si cambia la clave o `firma.cjs`, hay que correrlo en las tres.
- Se publican igual que las de acá, con la ruta de la app:
  `node tools/release.mjs S:/tools/<App> --title "…" --notes …`. Se niega si una
  copia no es la de Rad, si el appId no coincide, si hay cambios sin commitear o
  si el tag no está subido. La portable va al release sin firma: no se actualiza.

## Lo que no cubre

- Un agente con shell que esté corriendo justo cuando Fran tipea la contraseña
  (ver arriba).
- El `app.asar` ya instalado: la instalación es por usuario y sin los fuses de
  integridad de Electron, así que cualquier proceso de Fran lo puede retocar. Es
  local y queda fuera de este modelo de amenaza.
- La caché del updater es del usuario. Lo que se cambie ahí después de
  verificado se vuelve a verificar al instalar, pero entre ese hash y el momento
  en que corre el instalador hay un instante.
