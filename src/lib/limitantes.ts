/**
 * Qué insumo frena el armado de un producto, según su receta.
 *
 * Es la misma cuenta que `fn_armable` en la base —lo libre de cada insumo
 * dividido lo que lleva cada unidad, y manda el más corto—, pero con todos los
 * insumos a la vista, y no sólo el primero que corta.
 */

export type InsumoReceta = {
  id: number
  sku: string
  nombre: string
  unidad: string | null
  /** Cuánto lleva cada unidad armada. */
  lleva: number
}

export type StockInsumo = {
  sede_id: number
  variante_id: number
  cantidad: number
  cantidad_reservada: number
}

export type Limite = {
  /** Cuántas se pueden armar con lo que hay libre. */
  armable: number
  /** Por insumo: lo libre, lo reservado y para cuántas alcanza. */
  insumos: Map<number, { libre: number; reservado: number; alcanza: number }>
  /** Los que cortan. Más de uno si empatan. */
  limitan: InsumoReceta[]
  /** Hasta cuántas se llegaría reponiendo sólo los que cortan. Nulo si cortan todos. */
  siguiente: number | null
}

export function limiteDeSede(
  receta: InsumoReceta[],
  stock: StockInsumo[],
  sedeId: number,
): Limite | null {
  if (receta.length === 0) return null

  const insumos: Limite['insumos'] = new Map()
  for (const r of receta) {
    const s = stock.find(
      (x) => Number(x.sede_id) === Number(sedeId) && Number(x.variante_id) === r.id,
    )
    const reservado = Number(s?.cantidad_reservada ?? 0)
    const libre = Math.max(0, Number(s?.cantidad ?? 0) - reservado)
    insumos.set(r.id, { libre, reservado, alcanza: Math.floor(libre / r.lleva) })
  }

  const alcances = [...insumos.values()].map((x) => x.alcanza)
  const armable = Math.min(...alcances)
  const resto = alcances.filter((n) => n > armable)
  return {
    armable,
    insumos,
    limitan: receta.filter((r) => insumos.get(r.id)!.alcanza === armable),
    siguiente: resto.length > 0 ? Math.min(...resto) : null,
  }
}
