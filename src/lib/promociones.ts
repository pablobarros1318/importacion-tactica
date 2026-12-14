/**
 * Las promociones y combos, del lado de la tienda.
 *
 * Una promoción es un paquete con precio fijo (`supabase/promociones.sql`):
 * trae uno o más componentes, y cada componente es una cantidad de una
 * variante fija o "a elegir" entre varias. Se cargan y se prenden desde el
 * panel (Promociones), sin tocar el precio de lista de nada.
 *
 * Neutro: ni cliente ni servidor. Lo usan la página (que la lee de la base),
 * la vidriera, el carrito y el panel.
 */

import type { Producto } from '@/lib/vidriera'
import { precioSegunGrupo } from '@/lib/grupos-precio'

export type ComponentePromo = {
  id: number
  /** Cuántas unidades trae, por cada vez que se lleva la promo. */
  cantidad: number
  /** Las variantes entre las que se elige. Una sola: es fija. */
  variantes: number[]
}

export type Promocion = {
  id: number
  nombre: string
  descripcion: string | null
  /** El cartel: "Liquidación", "Combo"… */
  etiqueta: string | null
  /** El precio del paquete entero, una vez. */
  precio: number
  foto: string | null
  /** Hasta cuándo, si tiene fecha. */
  hasta: string | null
  orden: number
  componentes: ComponentePromo[]
}

/** Lo que llega de `v_promociones_publicas`, con los números como números. */
export function normalizarPromociones(filas: unknown[] | null | undefined): Promocion[] {
  return (filas ?? [])
    .map((f) => {
      const x = f as Record<string, unknown>
      const comps = Array.isArray(x.componentes) ? x.componentes : []
      return {
        id: Number(x.id),
        nombre: String(x.nombre ?? ''),
        descripcion: (x.descripcion as string | null) ?? null,
        etiqueta: (x.etiqueta as string | null) ?? null,
        precio: Number(x.precio),
        foto: (x.foto as string | null) ?? null,
        hasta: (x.hasta as string | null) ?? null,
        orden: Number(x.orden ?? 0),
        componentes: comps.map((c) => {
          const y = c as Record<string, unknown>
          return {
            id: Number(y.id),
            cantidad: Number(y.cantidad),
            variantes: (Array.isArray(y.variantes) ? y.variantes : []).map(Number),
          }
        }),
      }
    })
    .filter((p) => p.id > 0 && p.precio > 0 && p.componentes.length > 0)
    .sort((a, b) => a.orden - b.orden || a.id - b.id)
}

/** Un componente con las variantes que de verdad están en la vidriera. */
export type ComponenteVisto = ComponentePromo & { opciones: Producto[] }

/**
 * La promo cruzada con la vidriera. Sólo se ofrece si cada componente tiene al
 * menos una opción publicada: si no, no hay forma de armarla.
 */
export function verPromocion(p: Promocion, productos: Producto[]) {
  const porId = new Map(productos.map((x) => [Number(x.variante_id), x]))
  const componentes: ComponenteVisto[] = p.componentes.map((c) => ({
    ...c,
    opciones: c.variantes.map((id) => porId.get(id)).filter((x): x is Producto => !!x),
  }))
  const armable = componentes.every((c) => c.opciones.length > 0)
  // Hay stock si cada componente tiene al menos una opción con stock. El
  // reparto fino lo valida la base al confirmar.
  const hayStock = armable && componentes.every((c) => c.opciones.some((o) => o.hay_stock))

  // Lo que saldría todo junto a precio de lista, para tacharlo al lado del de
  // la promo. Sólo si todas las partes tienen precio: si no, sería inventado.
  const partes = componentes.map((c) => {
    const precios = c.opciones
      .map((o) => precioSegunGrupo(o, c.cantidad))
      .filter((x) => x > 0)
    return precios.length > 0 ? Math.min(...precios) * c.cantidad : null
  })
  const lista = partes.every((x) => x != null)
    ? partes.reduce<number>((a, x) => a + (x ?? 0), 0)
    : null

  return {
    promo: p,
    componentes,
    armable,
    hayStock,
    /** A precio de lista, si se puede calcular y es más caro que la promo. */
    lista: lista != null && lista > p.precio ? lista : null,
  }
}

export type PromoVista = ReturnType<typeof verPromocion>

/** La foto de tapa: la propia, o la de la primera opción que tenga. */
export function fotoDePromo(v: PromoVista): string | null {
  if (v.promo.foto) return v.promo.foto
  for (const c of v.componentes) {
    for (const o of c.opciones) {
      if (o.foto) return o.foto
    }
  }
  return null
}

/** "50 decants 8 ml (a elegir) + 1 caja": lo que trae, en una línea. */
export function resumenPromo(v: PromoVista): string {
  return v.componentes
    .map((c) => {
      const nombre =
        c.opciones.length === 1
          ? (c.opciones[0].nombre_corto ?? c.opciones[0].producto)
          : comunDe(c.opciones)
      return `${fmt(c.cantidad)} ${nombre}${c.opciones.length > 1 ? ' (a elegir)' : ''}`
    })
    .join(' + ')
}

const fmt = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 3 })

/** Lo que tienen en común los nombres de las opciones: "Decants Linea Basicos". */
function comunDe(opciones: Producto[]): string {
  const productos = new Set(opciones.map((o) => o.producto))
  if (productos.size === 1) return opciones[0].producto
  return opciones.map((o) => o.nombre_corto ?? o.producto).join(' / ')
}

/**
 * La elección de una promo en el carrito: cuántas veces, y por componente
 * cuánto de cada SKU. Con una sola opción no hay nada que elegir.
 */
export type EleccionPromo = {
  veces: number
  /** componente → sku → cantidad (por el total, no por vez). */
  eleccion: Record<string, Record<string, number>>
}

/** Lo que va a la base: la lista plana que lee `fn_renglones_promocion`. */
export function paraLaBase(promocionId: number, e: EleccionPromo) {
  return {
    promocion_id: promocionId,
    veces: e.veces,
    eleccion: Object.entries(e.eleccion).flatMap(([componente, skus]) =>
      Object.entries(skus)
        .filter(([, n]) => n > 0)
        .map(([sku, cantidad]) => ({ componente_id: Number(componente), sku, cantidad })),
    ),
  }
}

/**
 * Si la elección cierra con la promo de hoy: cada componente suma lo que trae
 * por la cantidad de veces, y todo lo elegido es una opción válida con stock.
 */
export function eleccionValida(v: PromoVista, e: EleccionPromo): boolean {
  if (!(e.veces >= 1) || !Number.isInteger(e.veces)) return false
  return v.componentes.every((c) => {
    const elegidos = e.eleccion[String(c.id)] ?? {}
    const validos = new Set(c.opciones.filter((o) => o.hay_stock).map((o) => o.sku))
    const suma = Object.entries(elegidos).reduce((a, [sku, n]) => {
      if (n > 0 && !validos.has(sku)) return NaN
      return a + (n > 0 ? n : 0)
    }, 0)
    return suma === c.cantidad * e.veces
  })
}

/** La elección de arranque: todo en la primera opción con stock. */
export function eleccionInicial(v: PromoVista, veces = 1): EleccionPromo {
  const eleccion: EleccionPromo['eleccion'] = {}
  for (const c of v.componentes) {
    const o = c.opciones.find((x) => x.hay_stock) ?? c.opciones[0]
    if (o) eleccion[String(c.id)] = { [o.sku]: c.cantidad * veces }
  }
  return { veces, eleccion }
}
