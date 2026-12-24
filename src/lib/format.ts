/** Formatos argentinos, en un solo lugar. */

export const ZONA = 'America/Argentina/Buenos_Aires'

const ISO_LOCAL = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA })

/**
 * Hoy en Argentina, como 'YYYY-MM-DD'.
 * No sirve `new Date().toISOString()`: el servidor corre en UTC y de las 21:00
 * en adelante devolvería el día siguiente, con lo cual el reporte "de hoy"
 * arrancaría mañana.
 */
export function hoyLocal(): string {
  return ISO_LOCAL.format(new Date())
}

/** Suma (o resta, con negativo) días a una fecha 'YYYY-MM-DD'. */
export function sumarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(a, m - 1, d))
  t.setUTCDate(t.getUTCDate() + dias)
  return t.toISOString().slice(0, 10)
}

/** Suma meses a una fecha 'YYYY-MM-DD'. */
export function sumarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(a, m - 1 + meses, d))
  return t.toISOString().slice(0, 10)
}

const MONEDA = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

const MONEDA_DECIMAL = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
})

/**
 * Los costos unitarios sí llevan decimales.
 *
 * Un frasco puede costar $0,4831 después de prorratear el flete entre mil
 * unidades: redondear eso a pesos enteros pierde la diferencia que justamente
 * define el margen. La base guarda cuatro decimales, así que acá se muestran
 * hasta cuatro, sin obligar a los ceros de más cuando el número es redondo.
 */
const MONEDA_COSTO = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})

// "US$ 4,20": el símbolo explícito para que nunca se confunda con pesos.
const DOLARES = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})

/** Costo en dólares: "US$ 4,2031". */
export const dolares = (n: number | null | undefined) =>
  n == null ? '—' : `US$ ${DOLARES.format(n)}`

const NUMERO = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

const FECHA = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

/** Para las fechas sin hora: `new Date('2026-08-01')` es medianoche en UTC. */
const FECHA_SOLA = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
})

const FECHA_HORA = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export const pesos = (n: number | null | undefined) =>
  n == null ? '—' : MONEDA.format(n)

export const pesosExactos = (n: number | null | undefined) =>
  n == null ? '—' : MONEDA_DECIMAL.format(n)

/** Para costos unitarios: hasta cuatro decimales. */
export const pesosCosto = (n: number | null | undefined) =>
  n == null ? '—' : MONEDA_COSTO.format(n)

/**
 * Lee un número escrito a mano, con coma o con punto.
 *
 * Acá se escribe "1234,56", pero un `<input type="number">` con locale inglés
 * descarta la coma y devuelve vacío — el usuario ve "poné un costo válido"
 * sin entender por qué. Por eso los campos de dinero son de texto y la
 * conversión pasa por acá, tanto en el navegador como en el servidor.
 */
export function aNumero(v: unknown): number {
  const t = String(v ?? '').trim().replace(/\s/g, '')
  if (!t) return NaN
  // Si tiene coma y punto, el último separador es el decimal.
  const coma = t.lastIndexOf(',')
  const punto = t.lastIndexOf('.')
  let limpio = t
  if (coma > -1 && punto > -1) {
    limpio = coma > punto
      ? t.replace(/\./g, '').replace(',', '.')
      : t.replace(/,/g, '')
  } else if (coma > -1) {
    limpio = t.replace(',', '.')
  }
  return Number(limpio)
}

/**
 * Lo mismo para montos en pesos, donde "6.000" es seis mil y no seis: cobros,
 * precios de venta, gastos y cotización del dólar. "0.483" sigue siendo decimal.
 *
 * No usarla para costos unitarios, dólares ni cantidades: ahí "4.203" puede ser
 * de verdad cuatro con dos, y eso lo lee `aNumero`.
 */
export function aPesos(v: unknown): number {
  const t = String(v ?? '').trim()
  return /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : aNumero(t)
}

export const numero = (n: number | null | undefined) =>
  n == null ? '—' : NUMERO.format(n)

/**
 * La base escribe las cantidades con tres decimales y punto ("50.000" es
 * cincuenta), que acá se lee como cincuenta mil. Las pasa a como se escriben
 * en Argentina: "50", "1.120", "12,5".
 *
 * Sólo para mensajes donde se sabe que las cantidades vienen crudas: un "1.000"
 * que ya estaba bien escrito quedaría en 1. La plata ("$ 50.000") no se toca.
 */
export const cantidadesLegibles = (mensaje: string): string =>
  mensaje.replace(/(?<![\w.,$-]|\$\s)\d+\.\d{3}(?![\w,-]|\.\d)/g, (n) =>
    Number(n).toLocaleString('es-AR', { maximumFractionDigits: 3 }),
  )

export const fecha = (iso: string | null | undefined) =>
  iso ? (iso.length === 10 ? FECHA_SOLA : FECHA).format(new Date(iso)) : '—'

export const fechaHora = (iso: string | null | undefined) =>
  iso ? FECHA_HORA.format(new Date(iso)) : '—'

/** "hace 3 días", "hace 2 h". Para las bandejas. */
export function haceCuanto(iso: string | null | undefined): string {
  if (!iso) return '—'
  const ms = Date.now() - new Date(iso).getTime()
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  const hs = Math.floor(min / 60)
  if (hs < 24) return `hace ${hs} h`
  const dias = Math.floor(hs / 24)
  if (dias === 1) return 'ayer'
  if (dias < 30) return `hace ${dias} días`
  return fecha(iso)
}

/**
 * Enlace que abre WhatsApp con el mensaje ya escrito.
 * Espeja fn_link_whatsapp() de la base, para poder armar el enlace en el
 * cliente sin ir a buscarlo.
 */
export function linkWhatsApp(telefono: string | null | undefined, texto?: string) {
  if (!telefono) return null
  const digitos = telefono.replace(/\D/g, '')
  if (!digitos) return null
  const base = `https://wa.me/${digitos}`
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base
}
