/**
 * Las variantes de un producto como un árbol de atributos.
 *
 * El orden lo decide cada producto en "¿Qué distingue a sus variantes?":
 * 'diseño, capacidad, color' quiere decir que primero va el diseño, adentro de
 * cada diseño sus capacidades y adentro de cada capacidad sus colores. El
 * último atributo no arma nivel: son las variantes mismas.
 *
 * Lo usan la tienda (elegir tamaño y después color), el panel (poner el precio
 * en un nivel y que lo tome todo lo de abajo) y el alta de variantes (heredar
 * el precio del nivel). Módulo neutro: ni cliente ni servidor.
 */

import { listaAtributos } from '@/lib/catalogo'
import { compararNatural } from '@/lib/orden'

export type Atributos = Record<string, string> | null | undefined

/** El valor de un atributo, sin importar mayúsculas en el nombre. '' si falta. */
export function valorAtributo(atributos: Atributos, nombre: string): string {
  const n = nombre.trim().toLowerCase()
  for (const [k, v] of Object.entries(atributos ?? {})) {
    if (k.trim().toLowerCase() === n) return String(v ?? '').trim()
  }
  return ''
}

/**
 * Los atributos que de verdad distinguen a estas variantes, en su orden. Uno
 * con el mismo valor en todas (la línea, adentro de Pastel) no es una elección.
 */
export function nivelesQueDistinguen(
  variantes: { atributos?: Atributos }[],
  atributoVariante: string | null | undefined,
): string[] {
  return listaAtributos(atributoVariante).filter(
    (a) => new Set(variantes.map((v) => valorAtributo(v.atributos, a))).size > 1,
  )
}

/** Los valores de un atributo, sin repetir y en orden natural (5 ml antes que 10 ml). */
export function valoresDe(variantes: { atributos?: Atributos }[], atributo: string): string[] {
  return [...new Set(variantes.map((v) => valorAtributo(v.atributos, atributo)))].sort((a, b) =>
    a === '' ? 1 : b === '' ? -1 : compararNatural(a, b),
  )
}

export type Nodo<T> = {
  /** Única adentro del producto. La raíz es ''. */
  clave: string
  /** El valor del nivel: "Facetado", o "Facetado · 10 ml" si adentro hay uno solo. */
  titulo: string
  /** Los valores desde la raíz, uno por nivel. */
  camino: string[]
  hijos: Nodo<T>[]
  /** Todas las variantes que cuelgan de acá, a cualquier profundidad. */
  variantes: T[]
}

export function armarArbol<T extends { atributos?: Atributos }>(
  variantes: T[],
  atributos: string[],
  titulo = '',
): Nodo<T> {
  const niveles = atributos.slice(0, -1)
  const armar = (vs: T[], camino: string[], nombre: string): Nodo<T> => {
    const nivel = niveles[camino.length]
    const hijos =
      nivel === undefined
        ? []
        : valoresDe(vs, nivel).map((x) =>
            armar(
              vs.filter((v) => valorAtributo(v.atributos, nivel) === x),
              [...camino, x],
              x || `sin ${nivel}`,
            ),
          )
    // Un nivel con un solo hijo son dos renglones que dicen lo mismo: se juntan.
    if (hijos.length === 1) {
      const h = hijos[0]
      return camino.length === 0
        ? { ...h, titulo: nombre }
        : { ...h, titulo: `${nombre} · ${h.titulo}` }
    }
    return { clave: JSON.stringify(camino), titulo: nombre, camino, hijos, variantes: vs }
  }
  return armar(variantes, [], titulo)
}

/** Los nodos de más abajo: los que tienen variantes y no más niveles. */
export function ultimosNodos<T>(n: Nodo<T>): Nodo<T>[] {
  return n.hijos.length === 0 ? [n] : n.hijos.flatMap(ultimosNodos)
}

// ----------------------------------------------- lo que vale en cada nivel -
//
// Sirve para el precio y para el costo: `clave` dice cuándo dos variantes valen
// lo mismo, y '' es que no tiene nada cargado.

type ConId = { id: number; atributos?: Atributos }

/**
 * Las que tienen un valor propio: en su nivel, más de la mitad de las que
 * tienen algo valen lo mismo y éstas no (el surtido entre los colores). Sin
 * mayoría no hay un valor "del nivel" y ninguna es excepción. Las vacías tampoco.
 */
export function clavePropia<T extends ConId>(raiz: Nodo<T>, clave: (v: T) => string): Set<number> {
  const propias = new Set<number>()
  for (const n of ultimosNodos(raiz)) {
    const con = n.variantes.filter((v) => clave(v) !== '')
    const cuenta = new Map<string, number>()
    for (const v of con) cuenta.set(clave(v), (cuenta.get(clave(v)) ?? 0) + 1)
    const [mayor] = [...cuenta].sort((a, b) => b[1] - a[1])
    if (!mayor || mayor[1] * 2 <= con.length) continue
    for (const v of con) if (clave(v) !== mayor[0]) propias.add(v.id)
  }
  return propias
}

/** Una variante que muestra lo que vale el nivel, si todo lo de abajo (menos lo propio) vale igual. */
export function representante<T extends ConId>(
  n: Nodo<T>,
  propias: Set<number>,
  clave: (v: T) => string,
): T | null {
  const vs = n.variantes.filter((v) => !propias.has(v.id) && clave(v) !== '')
  return vs.length > 0 && vs.every((v) => clave(v) === clave(vs[0])) ? vs[0] : null
}

/**
 * Los otros niveles que hoy valen lo mismo y terminan en el mismo valor: al
 * cambiar Color · 5 ml, Degrade · 5 ml y Mate · 5 ml. Se ofrecen, no se suman
 * solos.
 */
export function otrosIguales<T extends ConId>(
  nodo: Nodo<T>,
  raiz: Nodo<T>,
  propias: Set<number>,
  clave: (v: T) => string,
): Nodo<T>[] {
  const suyo = representante(nodo, propias, clave)
  if (!suyo || nodo.hijos.length > 0 || nodo.camino.length < 2) return []
  const valor = nodo.camino[nodo.camino.length - 1]
  return ultimosNodos(raiz).filter((n) => {
    if (n.clave === nodo.clave || n.camino[n.camino.length - 1] !== valor) return false
    const otro = representante(n, propias, clave)
    return !!otro && clave(otro) === clave(suyo)
  })
}

/**
 * La hermana de la que una variante nueva toma el valor: la del nivel más
 * cercano que tenga uno solo, de abajo hacia arriba. Si el primero con algo
 * cargado tiene valores distintos, null: no se adivina.
 */
export function heredada<T extends ConId>(
  hermanas: T[],
  atributosProducto: string[],
  nueva: Atributos,
  clave: (v: T) => string,
): T | null {
  const niveles = atributosProducto.slice(0, -1)
  const propias = clavePropia(armarArbol(hermanas, atributosProducto), clave)
  for (let hasta = niveles.length; hasta >= 0; hasta--) {
    const variantes = hermanas.filter((h) =>
      niveles
        .slice(0, hasta)
        .every((a) => valorAtributo(h.atributos, a) === valorAtributo(nueva, a)),
    )
    if (!variantes.some((v) => clave(v) !== '')) continue
    return representante({ clave: '', titulo: '', camino: [], hijos: [], variantes }, propias, clave)
  }
  return null
}

// ------------------------------------------------------------------ precios -

export type EscalaPrecio = { desde: number; precio: number }
export type ConEscalas = { id: number; atributos?: Atributos; escalas: EscalaPrecio[] }

/** Dos variantes valen lo mismo si esto da igual. '' es sin precio. */
export function clavePrecio(escalas: EscalaPrecio[]): string {
  return [...escalas]
    .sort((a, b) => a.desde - b.desde)
    .map((e) => `${e.desde}:${e.precio}`)
    .join('|')
}

/** Las que tienen precio propio, distinto del de su nivel. */
export function conPrecioPropio<T extends ConEscalas>(raiz: Nodo<T>): Set<number> {
  return clavePropia(raiz, (v) => clavePrecio(v.escalas))
}

/** El precio de un nivel, si todo lo de abajo (menos lo propio) vale lo mismo. */
export function precioDelNodo<T extends ConEscalas>(
  n: Nodo<T>,
  propias: Set<number>,
): EscalaPrecio[] | null {
  return representante(n, propias, (v) => clavePrecio(v.escalas))?.escalas ?? null
}

/** El precio que le toca a una variante nueva. Null si ninguno: se carga a mano. */
export function precioHeredado<T extends ConEscalas>(
  hermanas: T[],
  atributosProducto: string[],
  nueva: Atributos,
): EscalaPrecio[] | null {
  return (
    heredada(hermanas, atributosProducto, nueva, (v) => clavePrecio(v.escalas))?.escalas ?? null
  )
}

// ------------------------------------------------------------------- costos -

export type ConCosto = {
  /** Su costo sale de la receta: no cuenta en lo que vale el nivel. */
  esArmado: boolean
  /** Null si el costo es en pesos. */
  costoUsd: number | null
  costoPesos: number
}

/** Dos variantes cuestan lo mismo si esto da igual. '' es sin costo. */
export function claveCosto(v: ConCosto): string {
  if (v.esArmado) return ''
  return v.costoUsd ? `USD:${v.costoUsd}` : v.costoPesos > 0 ? `ARS:${v.costoPesos}` : ''
}
