/**
 * Cotizaciones de Correo Argentino, por la API de MiCorreo.
 *
 * La API pide un token JWT que se saca con usuario y contraseña (Basic Auth) en
 * /token, y con ese token se llama a /rates. Las credenciales las da el Correo,
 * una para cada ambiente (QA y producción), y el `customerId` es el de la cuenta
 * de MiCorreo de la empresa. Sin esas variables la calculadora avisa y listo.
 *
 * Documentación: "Correo Argentino - API MiCorreo", versión del 2026-05-18.
 *
 * Ojo: según esa versión, la cotización toma como origen la sucursal de la
 * cuenta de MiCorreo (`customerId`), aunque igual hay que mandar el CP de origen.
 *
 * Sólo para el servidor: las credenciales no pueden llegar al navegador.
 */

const URL_QA = 'https://apitest.correoargentino.com.ar/micorreo/v1'

export type TipoEntrega = 'D' | 'S'

export type Cotizacion = {
  /** "D": a domicilio. "S": a retirar en sucursal. */
  tipo: TipoEntrega
  producto: string
  precio: number
  /** Días hábiles que tarda, según el Correo. Null si no lo informa. */
  diasMin: number | null
  diasMax: number | null
}

export type ResultadoCotizacion =
  | { ok: true; cotizaciones: Cotizacion[]; validoHasta: string | null }
  | { ok: false; error: string }

export type Paquete = {
  /** En gramos: de 1 a 50.000. */
  pesoGramos: number
  /** En centímetros: hasta 200 cada lado y 300 entre los tres. */
  alto: number
  ancho: number
  largo: number
}

export const LIMITES = { pesoGramos: 50000, ladoCm: 200, sumaLadosCm: 300 } as const

function config() {
  return {
    url: (process.env.MICORREO_URL || URL_QA).replace(/\/+$/, ''),
    usuario: process.env.MICORREO_USUARIO ?? '',
    clave: process.env.MICORREO_CLAVE ?? '',
    customerId: process.env.MICORREO_CUSTOMER_ID ?? '',
    cpOrigen: process.env.MICORREO_CP_ORIGEN ?? '',
  }
}

export function correoArgentinoConfigurado(): boolean {
  const c = config()
  return Boolean(c.usuario && c.clave && c.customerId)
}

export function cpOrigenPorDefecto(): string {
  return config().cpOrigen
}

/**
 * El Correo cotiza con el CP de 4 números ("1842"). La gente muchas veces
 * escribe el CPA completo ("B1842ZAB"): de ahí se sacan los 4 números.
 * Devuelve null si no se reconoce.
 */
export function normalizarCP(cp: string): string | null {
  const s = cp.trim().toUpperCase().replace(/\s+/g, '')
  const m = /^[A-Z]?(\d{4})[A-Z]{0,3}$/.exec(s)
  return m ? m[1] : null
}

// El token se guarda en memoria del proceso y se reusa hasta poco antes de que
// venza: pedir uno por cotización es lento y el Correo limita las llamadas.
let token: { valor: string; vence: number } | null = null

/** "2022-04-26 21:16:20", en hora de Argentina. */
function leerVencimiento(expires: unknown): number {
  if (typeof expires === 'string') {
    const t = Date.parse(expires.replace(' ', 'T') + '-03:00')
    if (Number.isFinite(t)) return t
  }
  // Si viene en otro formato, se renueva a los 10 minutos por las dudas.
  return Date.now() + 10 * 60_000
}

async function obtenerToken(forzar = false): Promise<string> {
  if (!forzar && token && token.vence - 60_000 > Date.now()) return token.valor

  const c = config()
  const basic = Buffer.from(`${c.usuario}:${c.clave}`).toString('base64')
  const res = await fetch(`${c.url}/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    throw new ErrorCorreo(
      res.status === 401
        ? 'El Correo no aceptó el usuario y la contraseña de MiCorreo.'
        : `El Correo no dio el token (HTTP ${res.status}).`,
    )
  }
  const datos = (await res.json()) as { token?: string; expires?: string }
  if (!datos.token) throw new ErrorCorreo('El Correo respondió sin token.')
  token = { valor: datos.token, vence: leerVencimiento(datos.expires) }
  return token.valor
}

class ErrorCorreo extends Error {}

function dias(v: string | number | null | undefined): number | null {
  const n = Number(v)
  return v != null && v !== '' && Number.isFinite(n) ? n : null
}

async function postRates(cuerpo: unknown, forzarToken = false): Promise<Response> {
  const c = config()
  return fetch(`${c.url}/rates`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await obtenerToken(forzarToken)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cuerpo),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
}

/**
 * Cotiza un paquete. Sin `tipo` trae las dos opciones (domicilio y sucursal) en
 * una sola llamada.
 */
export async function cotizarEnvio(params: {
  cpOrigen: string
  cpDestino: string
  paquete: Paquete
  tipo?: TipoEntrega
}): Promise<ResultadoCotizacion> {
  if (!correoArgentinoConfigurado()) {
    return {
      ok: false,
      error:
        'Falta configurar MiCorreo: MICORREO_USUARIO, MICORREO_CLAVE y MICORREO_CUSTOMER_ID en .env.local.',
    }
  }

  const { paquete } = params
  const cuerpo = {
    customerId: config().customerId,
    postalCodeOrigin: params.cpOrigen,
    postalCodeDestination: params.cpDestino,
    ...(params.tipo ? { deliveredType: params.tipo } : {}),
    // La API los quiere enteros: gramos y centímetros.
    dimensions: {
      weight: Math.max(1, Math.round(paquete.pesoGramos)),
      height: Math.max(1, Math.ceil(paquete.alto)),
      width: Math.max(1, Math.ceil(paquete.ancho)),
      length: Math.max(1, Math.ceil(paquete.largo)),
    },
  }

  try {
    let res = await postRates(cuerpo)
    // El token pudo haber vencido antes de lo que decía (o reiniciaron del
    // lado del Correo): se pide otro y se prueba una vez más.
    if (res.status === 401) res = await postRates(cuerpo, true)

    const datos = (await res.json().catch(() => null)) as {
      message?: string
      validTo?: string
      rates?: {
        deliveredType: string
        productName: string
        price: number
        deliveryTimeMin?: string | number | null
        deliveryTimeMax?: string | number | null
      }[]
    } | null

    if (!res.ok) {
      console.error('[correo-argentino] /rates', res.status, datos?.message)
      return {
        ok: false,
        error: datos?.message
          ? `El Correo dice: ${datos.message}`
          : res.status === 429
            ? 'El Correo está recibiendo demasiadas consultas. Probá en un rato.'
            : `El Correo no pudo cotizar (HTTP ${res.status}).`,
      }
    }

    const cotizaciones = (datos?.rates ?? [])
      .map((r) => ({
        tipo: (r.deliveredType === 'S' ? 'S' : 'D') as TipoEntrega,
        producto: r.productName,
        precio: Number(r.price),
        diasMin: dias(r.deliveryTimeMin),
        diasMax: dias(r.deliveryTimeMax),
      }))
      .filter((r) => Number.isFinite(r.precio))
      .sort((a, b) => a.precio - b.precio)

    if (cotizaciones.length === 0) {
      return { ok: false, error: 'El Correo no devolvió precios para ese destino.' }
    }
    return { ok: true, cotizaciones, validoHasta: datos?.validTo ?? null }
  } catch (e) {
    if (e instanceof ErrorCorreo) return { ok: false, error: e.message }
    console.error('[correo-argentino]', e)
    return {
      ok: false,
      error:
        e instanceof Error && e.name === 'TimeoutError'
          ? 'El Correo tardó demasiado en responder. Probá de nuevo.'
          : 'No se pudo hablar con el Correo. Probá de nuevo.',
    }
  }
}
