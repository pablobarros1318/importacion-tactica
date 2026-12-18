/**
 * En qué caja va un pedido y cuánto pesa, para estimar el envío.
 *
 * Todo redondea para arriba: el estimado no tiene que quedar nunca por debajo
 * de lo que cobra el Correo.
 *
 * - Cada pieza ocupa largo × ancho × alto (cm, redondeados para arriba), de la
 *   variante. Se suma un 30 % por el espacio que se pierde al acomodar.
 * - Se elige la caja más chica que tenga ese volumen y donde entre la pieza más
 *   grande. Si no entra en la más grande, van varias de ésas.
 * - Peso de cada caja: lo de adentro, más un 10 % y 150 g de embalaje.
 * - El Correo cobra el mayor entre ese peso y el volumétrico de la caja
 *   (largo × ancho × alto / 6000).
 */

import type { Unidad } from '@/lib/unidades'

/** Las cajas que se usan. Cambiar acá si cambian. */
export const CAJAS = [
  [15, 15, 10],
  [15, 15, 15],
  [20, 20, 10],
  [20, 16, 18],
  [22, 17, 20],
  [30, 20, 20],
] as const

const HOLGURA_ACOMODO = 1.3
const DIVISOR_VOLUMETRICO = 6000

type Medidas = readonly [number, number, number]

export type Variante = {
  unidad: Unidad
  peso_gr: number | null
}

export type Renglon = {
  v: Variante
  /** En la unidad de la variante. */
  cantidad: number
  /** De una pieza, en cm. Null si no está cargado. */
  medidas: Medidas | null
}

export type Caja = {
  medidas: Medidas
  /** Lo que pesa con embalaje. */
  gramos: number
  /** Lo que cobra el Correo: el mayor entre el real y el volumétrico. */
  pesoKg: number
}

export type Envio =
  | { ok: true; cajas: Caja[] }
  | { ok: false; motivo: 'faltan-datos' | 'no-entra' }

const volumen = (m: Medidas) => m[0] * m[1] * m[2]
const ordenadas = (m: Medidas) => [...m].sort((a, b) => b - a) as unknown as Medidas
/** Si la pieza entra en la caja, girándola como haga falta. */
const entra = (pieza: Medidas, caja: Medidas) => {
  const p = ordenadas(pieza)
  const c = ordenadas(caja)
  return p[0] <= c[0] && p[1] <= c[1] && p[2] <= c[2]
}

/** Cuántas piezas son. Lo que se vende por peso se cuenta con lo que pesa una. */
function piezas(r: Renglon): number | null {
  if (r.v.unidad === 'unidad') return r.cantidad
  const g = Number(r.v.peso_gr)
  return g > 0 ? Math.ceil(r.cantidad / g) : null
}

function gramos(r: Renglon): number | null {
  if (r.v.unidad === 'gramo' || r.v.unidad === 'mililitro') return r.cantidad
  const g = Number(r.v.peso_gr)
  return g > 0 ? g * r.cantidad : null
}

const conEmbalaje = (g: number) => Math.ceil(g * 1.1 + 150)

function cajaCon(medidas: Medidas, gramosAdentro: number): Caja {
  const g = conEmbalaje(gramosAdentro)
  return {
    medidas,
    gramos: g,
    pesoKg: Math.max(g / 1000, volumen(medidas) / DIVISOR_VOLUMETRICO),
  }
}

type Grupo = { vol: number; gramos: number; tamanios: Medidas[] }

const CAJAS_POR_TAMANIO = [...CAJAS].sort((a, b) => volumen(a) - volumen(b))

/** La caja más chica para ese grupo de piezas, o null si no hay. */
function cajaPara(g: Grupo): Medidas | null {
  return (
    CAJAS_POR_TAMANIO.find(
      (c) => volumen(c) >= g.vol * HOLGURA_ACOMODO && g.tamanios.every((m) => entra(m, c)),
    ) ?? null
  )
}

export function armarEnvio(renglones: Renglon[]): Envio {
  // Primero se mira que esté todo: con un dato faltante no se estima nada.
  const datos: { n: number; gPieza: number; m: Medidas }[] = []
  for (const r of renglones) {
    if (r.cantidad <= 0) continue
    const n = piezas(r)
    const g = gramos(r)
    if (n == null || g == null || !r.medidas || r.medidas.some((x) => !(x > 0))) {
      return { ok: false, motivo: 'faltan-datos' }
    }
    const m = r.medidas.map((x) => Math.ceil(x)) as unknown as Medidas
    datos.push({ n, gPieza: g / n, m })
  }
  if (datos.length === 0) return { ok: false, motivo: 'faltan-datos' }

  const total: Grupo = {
    vol: datos.reduce((s, d) => s + volumen(d.m) * d.n, 0),
    gramos: datos.reduce((s, d) => s + d.gPieza * d.n, 0),
    tamanios: datos.map((d) => d.m),
  }
  const unaSola = cajaPara(total)
  if (unaSola) return { ok: true, cajas: [cajaCon(unaSola, total.gramos)] }

  // No entra en una: se llenan cajas grandes en orden, pieza por pieza, como
  // se arma de verdad (las pesadas quedan juntas, no se reparte el peso
  // parejo). La última se achica a la más chica que alcance.
  const grande = CAJAS_POR_TAMANIO[CAJAS_POR_TAMANIO.length - 1]
  if (!datos.every((d) => entra(d.m, grande))) return { ok: false, motivo: 'no-entra' }
  const capacidad = volumen(grande) / HOLGURA_ACOMODO
  const grupos: Grupo[] = []
  let actual: Grupo = { vol: 0, gramos: 0, tamanios: [] }
  for (const d of datos) {
    const v = volumen(d.m)
    for (let i = 0; i < d.n; i++) {
      if (actual.vol > 0 && actual.vol + v > capacidad) {
        grupos.push(actual)
        actual = { vol: 0, gramos: 0, tamanios: [] }
      }
      actual.vol += v
      actual.gramos += d.gPieza
      if (!actual.tamanios.includes(d.m)) actual.tamanios.push(d.m)
    }
  }
  grupos.push(actual)

  return {
    ok: true,
    cajas: grupos.map((g) => cajaCon(cajaPara(g) ?? grande, g.gramos)),
  }
}
