import type { createClient } from '@/lib/supabase/server'
import {
  caminoHasta,
  hijasDe,
  normalizarCategorias,
  ramaDe,
  type NodoCategoria,
} from '@/lib/categorias'

/**
 * El filtro rápido de las listas del panel: categoría en cascada y capacidad.
 *
 * La categoría es la del PRODUCTO, igual que en Catálogo y en Armado.
 */
export type DatosFiltro = {
  categorias: NodoCategoria[]
  /** Por id de variante. */
  variantes: Map<number, { categoria: number | null; capacidad: string }>
}

export type FiltroAplicado = {
  cat: number | null
  cap: string
  niveles: { padre: number | null; elegido: number | null; opciones: NodoCategoria[] }[]
  capacidades: string[]
}

/** Lo que hace falta para filtrar. Si algo falla, la lista queda sin filtro. */
export async function cargarDatosFiltro(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<DatosFiltro> {
  const [variantesRes, categoriasRes] = await Promise.all([
    supabase.from('variantes').select('id, atributos, productos(categoria_id)'),
    supabase.from('categorias').select('id, nombre, slug, padre_id, orden').eq('activo', true),
  ])
  if (variantesRes.error) console.error('[filtro] variantes', variantesRes.error.message)
  if (categoriasRes.error) console.error('[filtro] categorías', categoriasRes.error.message)

  type ConCategoria = { categoria_id: number | null }
  const variantes = (variantesRes.data ?? []) as {
    id: number
    atributos: Record<string, string> | null
    productos: ConCategoria | ConCategoria[] | null
  }[]
  return {
    categorias: normalizarCategorias(
      (categoriasRes.data ?? []) as {
        id: number
        nombre: string
        slug: string
        padre_id: number | null
        orden: number
      }[],
    ),
    variantes: new Map(
      variantes.map((v) => {
        const prod = Array.isArray(v.productos) ? v.productos[0] : v.productos
        // "Capacidad" y "capacidad" son el mismo atributo
        const capacidad = Object.entries(v.atributos ?? {}).find(
          ([k]) => k.trim().toLowerCase() === 'capacidad',
        )?.[1]
        return [
          Number(v.id),
          {
            categoria: prod?.categoria_id == null ? null : Number(prod.categoria_id),
            capacidad: String(capacidad ?? '').trim(),
          },
        ]
      }),
    ),
  }
}

/**
 * Filtra y arma las opciones que se ofrecen.
 *
 * La capacidad aparece recién con una categoría elegida: sin eso se mezclan
 * los ml de las jeringas y los decants con los cm de las bolsas.
 */
export function filtrarProductos<T>({
  datos,
  filas,
  idDe,
  coincide = () => true,
  cat: catPedida,
  cap: capPedida,
}: {
  datos: DatosFiltro
  /** Con los demás filtros de la pantalla ya puestos, menos lo escrito. */
  filas: T[]
  idDe: (fila: T) => number
  /** Lo escrito en el buscador: achica la lista pero no las categorías. */
  coincide?: (fila: T) => boolean
  cat: number | null
  cap: string
}): FiltroAplicado & { filas: T[] } {
  const { categorias, variantes } = datos
  const de = (f: T) => variantes.get(Number(idDe(f)))
  // Una categoría que ya no existe no filtra: dejaría la lista vacía sin
  // ningún botón prendido que lo explique.
  const cat = categorias.some((c) => c.id === catPedida) ? catPedida : null
  const cap = cat ? capPedida : ''

  const rama = cat ? new Set(ramaDe(categorias, cat)) : null
  const antesDeCapacidad = filas.filter((f) => {
    const c = de(f)?.categoria
    return (!rama || (c != null && rama.has(c))) && coincide(f)
  })

  const camino = caminoHasta(categorias, cat)
  const usadas = new Set([
    ...camino.map((c) => c.id),
    ...filas.flatMap((f) => caminoHasta(categorias, de(f)?.categoria ?? null).map((c) => c.id)),
  ])
  const capacidades = cat
    ? [...new Set([...antesDeCapacidad.map((f) => de(f)?.capacidad ?? ''), cap])]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
    : []

  return {
    cat,
    cap,
    filas: cap ? antesDeCapacidad.filter((f) => de(f)?.capacidad === cap) : antesDeCapacidad,
    niveles: [null, ...camino.map((c) => c.id)]
      .map((padre, i) => ({
        padre,
        elegido: camino[i]?.id ?? null,
        opciones: hijasDe(categorias, padre).filter((c) => usadas.has(c.id)),
      }))
      .filter((n) => n.opciones.length > 0),
    // Una sola no filtra nada, salvo que esté elegida (para poder sacarla)
    capacidades: capacidades.length > 1 || cap ? capacidades : [],
  }
}

/** Lee `cat` y `cap` de la URL. */
export const leerFiltro = (sp: { cat?: string | string[]; cap?: string | string[] }) => ({
  cat: Number(typeof sp.cat === 'string' ? sp.cat : '') || null,
  cap: typeof sp.cap === 'string' ? sp.cap : '',
})

/** Para la URL: como texto, y vacío lo que no está puesto. */
export const filtroEnUrl = (f: FiltroAplicado) => ({ cat: f.cat ? String(f.cat) : '', cap: f.cap })
