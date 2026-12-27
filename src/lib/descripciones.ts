import { valorAtributo, type Atributos } from '@/lib/arbol-variantes'

/**
 * Los textos que explican en la tienda para qué sirve cada cosa, por nivel
 * (supabase/descripciones.sql). El del producto es su `descripcion_corta`.
 * Módulo neutro: ni cliente ni servidor.
 */

/** A qué corresponde un texto. */
export type DestinoDescripcion =
  | { categoria_id: number }
  | { producto_id: number; atributo: string; valor: string }
  | { variante_id: number }

export type Descripcion = {
  clave: string
  categoria_id: number | null
  producto_id: number | null
  atributo: string | null
  valor: string | null
  variante_id: number | null
  texto: string
}

export const COLUMNAS_DESCRIPCION =
  'clave, categoria_id, producto_id, atributo, valor, variante_id, texto'

const parejo = (t: string) => t.trim().toLowerCase()

/** Una por destino. "Capacidad" y "capacidad" son el mismo atributo. */
export function claveDescripcion(d: DestinoDescripcion): string {
  if ('categoria_id' in d) return `categoria:${d.categoria_id}`
  if ('variante_id' in d) return `variante:${d.variante_id}`
  return `producto:${d.producto_id}:${JSON.stringify([parejo(d.atributo), parejo(d.valor)])}`
}

/** Los textos por clave. Si la tabla todavía no existe llega null: vacío. */
export function textosPorClave(filas: unknown): Map<string, string> {
  return new Map(((filas ?? []) as Descripcion[]).map((f) => [f.clave, f.texto]))
}

type ConNiveles = {
  variante_id: number
  producto_id: number
  atributos?: Atributos
  atributo_variante: string | null
  categoria_ruta: { id: number }[] | null
}

/**
 * Lo que se dice de una variante, además de lo del producto: el texto de su
 * categoría (la más cercana que tenga) y los puntuales, de lo que comparte con
 * otras (su medida) a lo que es sólo suyo.
 */
export function descripcionesDe(
  v: ConNiveles,
  textos: Map<string, string>,
): { categoria: string | null; puntuales: string[] } {
  const categoria =
    [...(v.categoria_ruta ?? [])]
      .reverse()
      .map((n) => textos.get(claveDescripcion({ categoria_id: Number(n.id) })))
      .find(Boolean) ?? null

  const atributos = (v.atributo_variante ?? '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
  const puntuales = [
    ...atributos.map((atributo) =>
      textos.get(
        claveDescripcion({
          producto_id: Number(v.producto_id),
          atributo,
          valor: valorAtributo(v.atributos, atributo),
        }),
      ),
    ),
    textos.get(claveDescripcion({ variante_id: Number(v.variante_id) })),
  ].filter((t): t is string => !!t)

  return { categoria, puntuales }
}
