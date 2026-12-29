import { aNumero } from '@/lib/format'

/** "12,5" → 12.5. Null si está vacío o no es un descuento posible. */
export function leerPorcentaje(t: string): number | null {
  const n = aNumero(t)
  return t.trim() !== '' && Number.isFinite(n) && n > 0 && n < 100 ? n : null
}

/**
 * Lo que queda por pagar después de un descuento de `pct`%.
 *
 * El porcentaje va sobre el total del pedido y no sobre lo que falta: el 10% de
 * un pedido es el mismo haya o no una seña. Puede dar negativo si ya pagó más.
 */
export function conPorcentaje(total: number, falta: number, pct: number): number {
  const descuento = Math.round(total * pct) / 100
  return Math.round((falta - descuento) * 100) / 100
}

/** "10%" si el descuento es un porcentaje justo del total; null si es un monto suelto. */
export function textoPorcentaje(total: number, descuento: number): string | null {
  if (!(total > 0) || !(descuento > 0)) return null
  const pct = Math.round((descuento / total) * 1000) / 10
  if (pct <= 0 || Math.abs(Math.round(total * pct) / 100 - descuento) > 0.011) return null
  return `${pct.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`
}
