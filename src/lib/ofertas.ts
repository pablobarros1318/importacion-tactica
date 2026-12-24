/**
 * Las ofertas: escalones de precio promocionales, por unidad, que se aplican
 * solos mientras están prendidas (`supabase/ofertas.sql`). Un pack o combo es
 * otra cosa: ver `src/lib/promociones.ts`.
 *
 * Neutro: ni cliente ni servidor. La cuenta del precio está en
 * `src/lib/grupos-precio.ts`, junto con la de los escalones de siempre.
 */

/** Un tramo de la oferta: de cuántas a cuántas, y a cuánto cada una. */
export type EscalaOferta = { desde: number; hasta: number | null; precio: number }

/** Lo que un producto sabe de la oferta en la que está. */
export type OfertaDeProducto = {
  id: number
  nombre: string
  etiqueta: string | null
  /** Hasta cuándo, si tiene fecha. */
  hasta: string | null
  escalas: EscalaOferta[]
}

export type Oferta = OfertaDeProducto & { variantes: number[] }

/** De escalones sueltos ("desde 50") a tramos ("50 a 99"), ordenados. */
export function aEscalas(escalones: { desde: number; precio: number }[]): EscalaOferta[] {
  const orden = [...escalones].sort((a, b) => a.desde - b.desde)
  return orden.map((e, i) => ({
    desde: e.desde,
    hasta: orden[i + 1] ? orden[i + 1].desde - 1 : null,
    precio: e.precio,
  }))
}

/** Lo que llega de `v_ofertas_publicas`, con los números como números. */
export function normalizarOfertas(filas: unknown[] | null | undefined): Oferta[] {
  return (filas ?? [])
    .map((f) => {
      const x = f as Record<string, unknown>
      const escalones = (Array.isArray(x.escalones) ? x.escalones : []) as Record<string, unknown>[]
      return {
        id: Number(x.id),
        nombre: String(x.nombre ?? ''),
        etiqueta: (x.etiqueta as string | null) ?? null,
        hasta: (x.hasta as string | null) ?? null,
        variantes: (Array.isArray(x.variantes) ? x.variantes : []).map(Number),
        escalas: aEscalas(
          escalones.map((e) => ({ desde: Number(e.desde), precio: Number(e.precio) })),
        ),
      }
    })
    .filter((o) => o.id > 0 && o.escalas.length > 0 && o.variantes.length > 0)
    .sort((a, b) => a.id - b.id)
}

/** Variante → su oferta. Si hubiera dos, la de menor id, igual que la base. */
export function ofertaPorVariante(ofertas: Oferta[]): Map<number, OfertaDeProducto> {
  const mapa = new Map<number, OfertaDeProducto>()
  for (const { variantes, ...oferta } of ofertas) {
    for (const id of variantes) if (!mapa.has(id)) mapa.set(id, oferta)
  }
  return mapa
}
