/**
 * Precios aproximados de Correo Argentino (PAQ.AR Clásico y Expreso), sacados a
 * mano de la web de MiCorreo con la cuenta de la empresa, desde la sucursal de
 * origen MONTE GRANDE (1842). Desde BANFIELD (1828) dio exactamente lo mismo
 * (79 cotizaciones de control, a domicilio y a sucursal): vale para las dos.
 *
 * Es un parche hasta tener las credenciales de la API: cuando estén cargadas,
 * la calculadora cotiza con el Correo y esto no se usa. Los precios cambian
 * cuando el Correo actualiza su tarifario: hay que volver a cotizar y cargar
 * los números de abajo (ver CORREO-ARGENTINO.md, "Tabla de precios aproximados").
 *
 * Cómo cobra el Correo, según lo que se probó:
 * - Por zona de destino: 4 zonas, por provincia; en Buenos Aires el Gran Buenos
 *   Aires y algunos corredores van aparte (zona 1, como CABA) del resto de
 *   la provincia (zona 2): ver esZona1Bonaerense.
 * - Por escalón de peso: hasta 0,5 / 1 / 2 / 3 / 5 / 10 / 15 / 20 / 25 / 30 /
 *   40 / 50 kg. Entre 25 y 50 sólo se probaron 30, 40 y 50 kg.
 * - El peso que cuenta es el mayor entre el real y el volumétrico:
 *   largo × ancho × alto (cm) / 6000.
 */

import type { Cotizacion, Paquete, TipoEntrega } from '@/lib/correo-argentino'

/** Última vez que se controlaron los precios de abajo contra MiCorreo. */
export const FECHA_TARIFAS = '2026-12-25'

export const PROVINCIAS = [
  { letra: 'B', nombre: 'Buenos Aires' },
  { letra: 'C', nombre: 'Capital Federal' },
  { letra: 'K', nombre: 'Catamarca' },
  { letra: 'H', nombre: 'Chaco' },
  { letra: 'U', nombre: 'Chubut' },
  { letra: 'X', nombre: 'Córdoba' },
  { letra: 'W', nombre: 'Corrientes' },
  { letra: 'E', nombre: 'Entre Ríos' },
  { letra: 'P', nombre: 'Formosa' },
  { letra: 'Y', nombre: 'Jujuy' },
  { letra: 'L', nombre: 'La Pampa' },
  { letra: 'F', nombre: 'La Rioja' },
  { letra: 'M', nombre: 'Mendoza' },
  { letra: 'N', nombre: 'Misiones' },
  { letra: 'Q', nombre: 'Neuquén' },
  { letra: 'R', nombre: 'Río Negro' },
  { letra: 'A', nombre: 'Salta' },
  { letra: 'J', nombre: 'San Juan' },
  { letra: 'D', nombre: 'San Luis' },
  { letra: 'Z', nombre: 'Santa Cruz' },
  { letra: 'S', nombre: 'Santa Fe' },
  { letra: 'G', nombre: 'Santiago del Estero' },
  { letra: 'V', nombre: 'Tierra del Fuego' },
  { letra: 'T', nombre: 'Tucumán' },
] as const

type Zona = 1 | 2 | 3 | 4

const ZONA_PROVINCIA: Record<string, Zona> = {
  C: 1,
  B: 2, // salvo el Gran Buenos Aires: ver zona()
  X: 2, E: 2, L: 2, S: 2,
  K: 3, H: 3, W: 3, P: 3, F: 3, M: 3, N: 3, Q: 3, R: 3, J: 3, D: 3, G: 3, T: 3,
  U: 4, Y: 4, A: 4, Z: 4, V: 4,
}

/**
 * En Buenos Aires la zona 1 no es exactamente el Gran Buenos Aires: sigue las
 * rutas del Correo. Lo que se sabe, cotizado en MiCorreo (diciembre 2026):
 *
 * - Los CP de 1000 a 1893 dieron todos zona 1 (unos 70 probados, de Escobar y
 *   Pilar a Cañuelas, San Vicente y Berazategui).
 * - Desde 1894 (Villa Elisa, City Bell, Gonnet, La Plata) es zona 2.
 * - Fuera de ese rango, dieron zona 1 sólo los de la lista de abajo (el
 *   corredor de Zárate–Campana–Baradero–San Pedro y el de Areco). Atucha (2808),
 *   Luján, Pergamino, Arrecifes, Rojas, Colón, Ramallo, San Nicolás, Giles,
 *   Bragado y el resto del interior dieron zona 2.
 *
 * Un CP que no está en la lista se toma como zona 2, que es más cara: si el
 * Correo lo cobra como zona 1, el estimado queda por encima y no por debajo.
 */
const ZONA_1_FUERA_DEL_RANGO = new Set([
  2752, 2760, 2764, // Capitán Sarmiento, San Antonio de Areco, Solís
  2800, 2801, 2802, 2803, 2804, 2805, 2806, 2812, 2814, // Zárate, Campana, Lima, Capilla, Cardales
  2930, 2935, 2942, 2944, 2946, // San Pedro, Baradero y alrededores
])

function esZona1Bonaerense(cp: number): boolean {
  return (cp >= 1000 && cp <= 1893) || ZONA_1_FUERA_DEL_RANGO.has(cp)
}

function zona(provincia: string, cp: number): Zona | null {
  const z = ZONA_PROVINCIA[provincia]
  if (!z) return null
  return provincia === 'B' && esZona1Bonaerense(cp) ? 1 : z
}

const ESCALONES_KG = [0.5, 1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50] as const

/** [Clásico, Expreso] por escalón, en el orden de ESCALONES_KG. */
type Fila = readonly (readonly [number, number])[]

const TARIFAS: Record<TipoEntrega, Record<Zona, Fila>> = {
  D: {
    1: [[8713, 9587], [9041, 9947], [9921, 10914], [10219, 11241], [13505, 14853], [16805, 18486], [21952, 26342], [23353, 28017], [27025, 29730], [28344, 34010], [36183, 43424], [39992, 44727]],
    2: [[10062, 13836], [10841, 14903], [11161, 15348], [11785, 16211], [17929, 24652], [23980, 35172], [37156, 52299], [44695, 64486], [52239, 76752], [59781, 93301], [80791, 120621], [95316, 144578]],
    3: [[10955, 20080], [11808, 21643], [12195, 22355], [13293, 24369], [20090, 42447], [28565, 77542], [45026, 121249], [55191, 156524], [65359, 191794], [75523, 227071], [101784, 374631], [121559, 462092]],
    4: [[11020, 25262], [11894, 27269], [12896, 29549], [14182, 32502], [22161, 50790], [34346, 120443], [54217, 177846], [67453, 226401], [80679, 273689], [93914, 322480], [126304, 419949], [152199, 518744]],
  },
  S: {
    1: [[5668, 6235], [5754, 6327], [6165, 6784], [6352, 6986], [8395, 9230], [12180, 13401], [18327, 20489], [20798, 22874], [23271, 25596], [25744, 28362], [32014, 35214], [36436, 40079]],
    2: [[6869, 9450], [7143, 9827], [8404, 11554], [9294, 12779], [14893, 20487], [22782, 33413], [35298, 49683], [42459, 61261], [49940, 73459], [57552, 88636], [76752, 114589], [90549, 137350]],
    3: [[7545, 13832], [7860, 14405], [9156, 16782], [10543, 22571], [17943, 40323], [27137, 73666], [42775, 117803], [52823, 153146], [63059, 188492], [73299, 223840], [96694, 366553], [115481, 454140]],
    4: [[7798, 17867], [8210, 18815], [9872, 22627], [11950, 26452], [21054, 46378], [32629, 110566], [51781, 166369], [65082, 211305], [78384, 256250], [91688, 306355], [119988, 411867], [145588, 510789]],
  },
}

/** Lo que muestra la web de MiCorreo, igual para todos los destinos. */
const PLAZOS = { clasico: [2, 5], expreso: [1, 3] } as const

/** La provincia del CPA ("B1842ZAB" → "B"), si la trae. */
export function provinciaDelCP(cp: string): string | null {
  const m = /^([A-Z])\d{4}/.exec(cp.trim().toUpperCase().replace(/\s+/g, ''))
  return m && m[1] in ZONA_PROVINCIA ? m[1] : null
}

export function esProvincia(letra: string): boolean {
  return letra in ZONA_PROVINCIA
}

const sinTildes = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()

/** "Córdoba" → "X". Acepta también "Ciudad Autónoma de Buenos Aires" y "CABA". */
export function letraDeProvincia(nombre: string): string | null {
  const n = sinTildes(nombre)
  if (!n) return null
  if (n === 'CABA' || n.includes('AUTONOMA') || n === 'CAPITAL FEDERAL') return 'C'
  return PROVINCIAS.find((p) => sinTildes(p.nombre) === n)?.letra ?? null
}

export type PrecioAproximado = { clasico: number; expreso: number }

/**
 * Lo que sale un paquete del peso dado (ya con el volumétrico, si se sabe), o
 * null si la provincia no se reconoce o pasa de 50 kg.
 */
export function tarifaPorPeso(params: {
  provincia: string
  cpDestino: string
  pesoKg: number
  tipo: TipoEntrega
}): PrecioAproximado | null {
  const z = zona(params.provincia, Number(params.cpDestino))
  const i = ESCALONES_KG.findIndex((tope) => params.pesoKg <= tope + 1e-9)
  if (!z || i < 0) return null
  const [clasico, expreso] = TARIFAS[params.tipo][z][i]
  return { clasico, expreso }
}

export const PESO_MAXIMO_KG = ESCALONES_KG[ESCALONES_KG.length - 1]

/** El peso que cobra el Correo: el real o el volumétrico, el mayor. */
export function pesoACobrarKg(p: Paquete): number {
  return Math.max(p.pesoGramos / 1000, (p.alto * p.ancho * p.largo) / 6000)
}

export type ResultadoAproximado =
  | { ok: true; cotizaciones: Cotizacion[]; pesoKg: number }
  | { ok: false; error: string }

export function cotizarAproximado(params: {
  provincia: string
  cpDestino: string
  paquete: Paquete
}): ResultadoAproximado {
  const z = zona(params.provincia, Number(params.cpDestino))
  if (!z) return { ok: false, error: 'Elegí la provincia de destino.' }

  const pesoKg = pesoACobrarKg(params.paquete)
  const i = ESCALONES_KG.findIndex((tope) => pesoKg <= tope + 1e-9)
  if (i < 0) {
    return {
      ok: false,
      error: `Con esas medidas el Correo lo cobra como ${pesoKg.toLocaleString('es-AR', { maximumFractionDigits: 1 })} kg, y la tabla llega hasta 50 kg.`,
    }
  }

  const cotizaciones: Cotizacion[] = (['D', 'S'] as const).flatMap((tipo) => {
    const [clasico, expreso] = TARIFAS[tipo][z][i]
    return [
      { tipo, producto: 'PAQ.AR Clásico', precio: clasico, diasMin: PLAZOS.clasico[0], diasMax: PLAZOS.clasico[1] },
      { tipo, producto: 'PAQ.AR Expreso', precio: expreso, diasMin: PLAZOS.expreso[0], diasMax: PLAZOS.expreso[1] },
    ]
  })
  cotizaciones.sort((a, b) => a.precio - b.precio)
  return { ok: true, cotizaciones, pesoKg }
}
