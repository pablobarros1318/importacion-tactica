# Calculadora de envíos con Correo Argentino

La pantalla **Panel → Envíos** (`/panel/envios`) cotiza un paquete con la
**API MiCorreo** de Correo Argentino. Muestra el precio y el plazo a domicilio
y a sucursal, para Clásico y, si el Correo lo devuelve, también Expreso.

El código ya está hecho. **Para que funcione faltan las credenciales**, que las
da el Correo. Mientras no estén cargadas, la pantalla avisa y no cotiza.

> **El código está en la rama `calculadora-envios`, no en `main`.** No va a la
> web hasta probarlo con las credenciales. Para trabajar en ella:
> `git checkout calculadora-envios`. Para volver: `git checkout main`.
> Cuando esté probado, se une a `main` con `git checkout main` y después
> `git merge calculadora-envios`, y se sube como siempre (ver DEPLOY.md).

**Pegá los comandos de a uno.** Esperá a que termine cada uno antes de pegar el
siguiente.

---

## Estado

- [x] Calculadora programada (`src/lib/correo-argentino.ts`, `src/app/(panel)/panel/envios/`)
- [x] Pedido de credenciales enviado al Correo, por el formulario →
      opción **"Asesoramiento sobre integración con app"**
- [x] Mientras tanto: tabla de precios aproximados (ver abajo), tomada el 17/12/2026 y controlada el 25/12/2026 (sin cambios)
- [ ] Llegaron las credenciales de **Test**
- [ ] Probado en la compu (paso 3)
- [ ] Llegaron las credenciales de **Producción**
- [ ] Cargado en el servidor (paso 4)

---

## Tabla de precios aproximados (mientras no estén las credenciales)

Sin credenciales, la calculadora no le pregunta al Correo: usa una tabla con
precios sacados de la web de MiCorreo, con la cuenta de la empresa y desde la
sucursal de **Monte Grande**. Avisa en pantalla que el precio es aproximado.
Desde **Banfield** dio exactamente lo mismo (79 cotizaciones de control el
17/12/2026, a domicilio y a sucursal), así que la tabla vale para las dos.
Cuando se cargan las credenciales, la tabla deja de usarse sola.

- Los números están en `src/lib/tarifas-correo.ts` (y en `tarifas-correo.csv`,
  para abrir en Excel).
- El Correo cobra por **zona** (4, por provincia; el Gran Buenos Aires es zona 1
  como CABA), por **escalón de peso** (0,5 / 1 / 2 / 3 / 5 / 10 / 15 / 20 / 25 /
  30 / 40 / 50 kg) y por el **mayor entre el peso real y el volumétrico**
  (largo × ancho × alto ÷ 6000).
- **Hay que actualizarla cuando el Correo cambie sus precios.** Se vuelve a
  cotizar en MiCorreo un destino por zona (Capital Federal, Córdoba, Mendoza y
  Salta) para cada escalón, a domicilio y a sucursal, y se reemplazan los
  números y `FECHA_TARIFAS`. Se le puede pedir a Claude que lo haga con la
  extensión de Chrome, con la sesión de MiCorreo iniciada.
- **Desde el 25/12/2026 el cliente no ve el estimado en el carrito**, hasta que
  estén cargados todos los pesos y medidas. Para volver a mostrarlo:
  `MOSTRAR_ESTIMACION = true` en `src/components/portal/estimacion-envio.tsx`.
- **El carrito de los clientes también la usa** (cuando está activado): muestra el costo aproximado
  del envío (no lo suma al total) con la provincia y el CP que pone el cliente.
  Para eso cada variante necesita **peso y medidas de una pieza**, que se cargan
  en **Panel → Envíos → Peso y medidas de los productos**. Antes hay que correr
  `supabase/medidas-envio.sql` en el editor SQL de Supabase (agrega las columnas
  de medidas). Si a algún producto del carrito le falta un dato, no se muestra.
- Cómo arma el paquete (`src/lib/peso-envio.ts`): suma el volumen de las piezas
  más un 30 % por cómo se acomodan, elige la caja más chica de las que se usan
  (15×15×10, 15×15×15, 20×20×10, 20×16×18, 22×17×20 y 30×20×20) donde entre,
  y si no entra en la de 30×20×20 usa varias. Al peso le suma un 10 % y 150 g de
  embalaje, y cada caja se cobra por el mayor entre su peso y su volumétrico.
  Todo redondea para arriba. Si cambian las cajas, se cambian en `CAJAS`.
- Zonas: verificadas el 17/12/2026 con 46 pueblos del interior (todas las
  provincias dieron la zona de su provincia) y 111 CP de Buenos Aires. En
  Buenos Aires la zona 1 es 1000–1893 más una lista de CP sueltos
  (`ZONA_1_FUERA_DEL_RANGO`); un CP que no está se toma como zona 2, que es
  más cara, así el estimado no queda por debajo.
- Dudas que quedaron: entre 25 y 50 kg sólo se probaron 30, 40 y 50 kg.

---

## 1. Qué tienen que mandar desde el Correo

Para **cada ambiente** (Test y Producción):

- un **usuario** de API
- una **contraseña** de API

No son el mail y la contraseña con los que se entra a la web de MiCorreo: son
otros. Además hace falta la **cuenta de MiCorreo** de la empresa (con CUIT), que
se usa en el paso 2 para sacar el `customerId`.

Si hay que volver a pedirlas, este es el texto que se mandó:

> Hola. Tenemos una tienda online propia y queremos integrar la **API MiCorreo**
> para cotizar envíos (endpoints `/rates` y `/rates/packages`) y más adelante
> importar envíos (`/shipping/import`).
>
> Solicitamos las **credenciales de acceso (usuario y contraseña para el /token)
> para el ambiente de Test y para Producción**.
>
> Cuenta de MiCorreo: [mail de la cuenta]
> CUIT: [CUIT de la empresa]
>
> Gracias.

---

## 2. Sacar el `customerId`

Es el número de cliente de la cuenta de MiCorreo, y la API lo pide en cada
cotización. Se saca una vez por ambiente, desde **PowerShell** en la compu.

**2.1 — Elegir el ambiente**

Para Test:

```powershell
$url = "https://apitest.correoargentino.com.ar/micorreo/v1"
```

Para Producción, en su lugar:

```powershell
$url = "https://api.correoargentino.com.ar/micorreo/v1"
```

**2.2 — Armar la clave de acceso** con el usuario y la contraseña **de la API**
(reemplazá lo que está en mayúsculas):

```powershell
$basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("USUARIO_API:CLAVE_API"))
```

**2.3 — Pedir el token**

```powershell
$token = (Invoke-RestMethod -Method Post -Uri "$url/token" -Headers @{Authorization="Basic $basic"}).token
```

Si no muestra nada, anduvo. Si dice **401**, el usuario o la contraseña de la
API están mal, o son del otro ambiente.

**2.4 — Pedir el `customerId`** con el mail y la contraseña **de la cuenta de
MiCorreo** (los de la web):

```powershell
Invoke-RestMethod -Method Post -Uri "$url/users/validate" -Headers @{Authorization="Bearer $token"} -ContentType "application/json" -Body '{"email":"MAIL_MICORREO","password":"CLAVE_MICORREO"}'
```

Responde algo como `customerId : 0090000025`. **Anotá ese número.**

Si dice **404 "Usuario no valido o inexistente"**, esa cuenta no existe en ese
ambiente. En Test puede pasar: hay que pedirle al Correo un usuario de prueba.

**2.5 — (Opcional) Probar una cotización a mano**

```powershell
Invoke-RestMethod -Method Post -Uri "$url/rates" -Headers @{Authorization="Bearer $token"} -ContentType "application/json" -Body '{"customerId":"0090000025","postalCodeOrigin":"1842","postalCodeDestination":"5000","dimensions":{"weight":1000,"height":10,"width":20,"length":30}}' | ConvertTo-Json -Depth 5
```

---

## 3. Cargarlo en la compu y probar

**3.1 — Abrí `.env.local`** en la carpeta del proyecto y agregá al final, con
los datos de **Test**:

```
MICORREO_URL=""
MICORREO_USUARIO="USUARIO_API"
MICORREO_CLAVE="CLAVE_API"
MICORREO_CUSTOMER_ID="0090000025"
MICORREO_CP_ORIGEN="1842"
```

- `MICORREO_URL` vacío usa Test.
- `MICORREO_CP_ORIGEN` es el CP desde donde se despacha. En la pantalla se puede
  cambiar en cada cotización.

**3.2 — Reiniciá el servidor de desarrollo:** Ctrl+C en la terminal donde
corre, y después:

```bash
npm run dev
```

**3.3 — Probá:** entrá a **Panel → Envíos**, cargá un CP de destino, el peso y
las medidas, y tocá **Cotizar**.

---

## 4. Cargarlo en el servidor (producción)

Antes de esto, el código de la calculadora tiene que estar subido al servidor
(ver [DEPLOY.md](DEPLOY.md)).

**4.1 — Repetí el paso 2 con las credenciales de Producción.** El `customerId`
puede ser distinto al de Test.

**4.2 — Entrá al servidor** por SSH, como en DEPLOY.md, y abrí el archivo:

```bash
nano /var/www/importacion-tactica/.env.local
```

**4.3 — Agregá al final**, con los datos de **Producción**:

```
MICORREO_URL="https://api.correoargentino.com.ar/micorreo/v1"
MICORREO_USUARIO="USUARIO_API_PROD"
MICORREO_CLAVE="CLAVE_API_PROD"
MICORREO_CUSTOMER_ID="CUSTOMER_ID_PROD"
MICORREO_CP_ORIGEN="1842"
```

Guardá con **Ctrl+O** y **Enter**, y salí con **Ctrl+X**.

**4.4 — Reiniciá la app**

```bash
pm2 restart importacion
```

**4.5 — Probá** en la web: Panel → Envíos.

---

## Cuidados

- Las credenciales van **solo** en `.env.local`, que no se sube a GitHub. No las
  pases por WhatsApp ni las pegues en ningún archivo del proyecto.
- El Correo cotiza **desde la sucursal de la cuenta de MiCorreo**: cambiar el CP
  de origen puede no cambiar el precio. Lo dice su documentación.
- Límites por paquete: **50 kg**, **200 cm por lado** y **300 cm sumando alto +
  ancho + largo**. La calculadora los controla antes de consultar.

## Errores comunes

| Lo que dice | Qué pasa |
|---|---|
| "Falta configurar MiCorreo…" | Falta alguna variable en `.env.local`, o no se reinició el servidor |
| "El Correo no aceptó el usuario y la contraseña" | Usuario o contraseña de API mal, o son del otro ambiente (Test vs. Producción) |
| "Cliente FAP no identificado" | El `MICORREO_CUSTOMER_ID` está mal o es del otro ambiente |
| "El Correo está recibiendo demasiadas consultas" | Límite de llamadas del Correo: esperar un rato |

---

## Documentación del Correo

- **API MiCorreo**, versión del 2026-05-18 (PDF "Correo Argentino - API
  MiCorreo"). Es la que usa la calculadora. Versión vieja:
  https://www.correoargentino.com.ar/MiCorreo/public/img/pag/apiMiCorreo.pdf
- **API Paq.ar v2** (PDF "apiPaqAr-v2"): es **otra** API, para clientes con
  acuerdo comercial (`agreement` + API-Key). **No sirve para cotizar.** Tiene
  alta de envíos, rótulos y seguimiento.

## Para más adelante

- **Cotizar el carrito en el portal** con `/rates/packages`, que acomoda varios
  productos en un solo bulto. Antes hay que cargar peso y medidas a los
  productos del catálogo.
- **Dar de alta el envío desde el pedido** con `/shipping/import`, y seguirlo
  con `/shipping/tracking`. Así el número de seguimiento se carga solo.
