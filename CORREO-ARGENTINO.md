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
- [ ] Llegaron las credenciales de **Test**
- [ ] Probado en la compu (paso 3)
- [ ] Llegaron las credenciales de **Producción**
- [ ] Cargado en el servidor (paso 4)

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
