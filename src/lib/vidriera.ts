/**
 * El catálogo del lado del cliente: de una lista de SKU a algo que se puede
 * mirar.
 *
 * La base devuelve la vidriera con un renglón por VARIANTE, que es lo correcto
 * —cada SKU tiene su precio, su stock y su foto— pero no es como se mira un
 * catálogo. Nadie quiere recorrer veintidós tarjetas de la misma línea para
 * encontrar el azul: quiere ver "Línea Color" una vez y entrar a elegir.
 *
 * Acá se hace ese pasaje, y sólo ése. Ni pide datos ni dibuja nada, así que se
 * puede usar desde el servidor y desde el navegador por igual.
 */

import type { PrecioVisto, ProximoEscalon } from '@/lib/grupos-precio'
import type { OfertaDeProducto } from '@/lib/ofertas'
import type { RenglonCarrito } from '@/lib/carrito'
import { normalizarRama } from '@/lib/categorias'
import type { Unidad } from '@/lib/unidades'
import { nivelesQueDistinguen } from '@/lib/arbol-variantes'

export type Escala = { desde: number; hasta: number | null; precio: number }

/** Un eslabón del camino de categorías, tal como lo arma `fn_ruta_categoria`. */
export type NodoRuta = { id: number; nombre: string; slug: string }

/** "Decants › Linea Color › Color › 5 ml". La base manda la lista, no el texto. */
export function rutaTexto(ruta: NodoRuta[] | null | undefined): string | null {
  if (!Array.isArray(ruta) || ruta.length === 0) return null
  return ruta.map((x) => x.nombre).join(' › ')
}

/** Un paquete a la venta: cuánto trae y cuánto sale, entero. */
export type Presentacion = {
  id: number
  contenido: number
  precio: number
  nombre: string | null
}

/**
 * Un renglón de la vidriera: una variante concreta, con su precio y su stock.
 *
 * Se sigue llamando `Producto` porque así lo importan las pantallas desde que
 * existe el portal, y renombrarlo hoy sería tocar cuatro archivos para no
 * cambiar nada. Lo que representa es un SKU.
 */
export type Producto = {
  variante_id: number
  sku: string
  producto_id: number
  producto: string
  descripcion_corta: string | null
  nombre_corto: string | null
  categoria: string
  /** Con qué palabra se distinguen las variantes de este producto: "color de
   *  tapa", "capacidad". La escribe quien carga el producto. */
  atributo_variante: string | null
  /** Los valores: { capacidad: '10x15cm', color: 'Azul' }. */
  atributos?: Record<string, string> | null
  categoria_id: number | null
  categoria_slug: string
  categoria_orden: number
  /** El camino entero, de la raíz a la hoja: [{id, nombre, slug}, …]. */
  categoria_ruta: NodoRuta[] | null
  /** Todas las categorías bajo las que tiene que aparecer, de la raíz para
   *  abajo: la rama del producto más la de la variante. */
  categoria_rama: number[] | null
  unidad: Unidad
  /** Lo que pesa una pieza. Sólo para decirle al cliente cuánto le rinde. */
  peso_gr: number | null
  foto: string | null
  fotos: string[] | null
  precio_desde: number | null
  minimo_compra: number
  // Booleano a propósito: la cantidad exacta no sale de la base. Publicarla
  // sería contarle el inventario a cualquiera que abra la vidriera.
  hay_stock: boolean
  escalas: Escala[] | null
  /** La subcategoría que agrupa las cantidades para el escalón de precio. */
  grupo_precio: string | null
  /** La oferta prendida en la que está. La pega `leerCatalogo` (`src/lib/ofertas.ts`). */
  oferta?: OfertaDeProducto | null
  /** Los textos de su categoría, su medida y suyos. Los pega `leerCatalogo`. */
  descripciones?: { categoria: string | null; puntuales: string[] }
  /** Si ese grupo suma entre variantes o cada una cuenta sola. */
  agrupa_cantidades: boolean
  /** Cuántas variantes publicadas hay en el grupo, ésta incluida. */
  hermanas_de_grupo: number
  /**
   * Lo menos que va de esta variante cuando suma con su línea. No viene de la
   * vista: lo pega `leerCatalogo` desde la línea (`categorias.minimo_por_variante`).
   * Sin él, 10.
   */
  minimo_por_variante?: number
  /**
   * De a cuánto se pide (10, 20, 30…). Lo pega `leerCatalogo` desde la
   * categoría (`categorias.salto_cantidad`). Sin él, cualquier cantidad.
   */
  salto_cantidad?: number
  /** Si tiene, este producto se vende SÓLO así: en paquetes de precio fijo. */
  presentaciones: Presentacion[] | null
}

export type Categoria = {
  id: number
  padre_id: number | null
  slug: string
  nombre: string
  nivel: number
  orden: number
  productos: number
}

/**
 * Una tarjeta de la vidriera: un producto, o la parte de un producto que cuelga
 * de una misma subcategoría (ver `fichas`).
 */
export type Ficha = {
  /** Única por tarjeta: `<producto>` o `<producto>:<subcategoría>`. */
  clave: string
  /** El producto. Varias tarjetas pueden compartirlo. */
  id: number
  nombre: string
  descripcion: string | null
  variantes: Producto[]
  /** La primera con stock, o la primera a secas: la que abre la ficha. */
  portada: Producto
  hayStock: boolean
  /** Todas las categorías bajo las que el producto tiene que aparecer. */
  rama: number[]
  /** El camino más largo de sus variantes, para el rastro de migas. */
  ruta: string | null
  /**
   * Qué se elige adentro, en orden de jerarquía: ['capacidad', 'color']. Sólo lo
   * que cambia entre las variantes de ESTA tarjeta. Vacío si nadie lo cargó.
   */
  niveles: string[]
  /**
   * Las fotos de grupo de su subcategoría (rutas del bucket), la portada
   * primero. Si la subcategoría no tiene, las de la más cercana hacia arriba
   * que sí tenga. Vacío si ninguna tiene: ahí manda la foto de la variante.
   */
  fotosGrupo: string[]
  /** El nombre con que se cargó cada una: "color 5ml" dice de qué tamaño es. */
  nombresFotos: Record<string, string>
}

/** Las fotos de grupo, por subcategoría: { [categoria_id]: [{ path, alt }, …] }. */
export type FotosCategoria = Record<number, { path: string; alt: string }[]>

/**
 * Arma el mapa de fotos de grupo con lo que devuelve `imagenes_categoria`, ya
 * ordenado por `orden`. Si la tabla todavía no existe llega null: mapa vacío.
 */
export function agruparFotosCategoria(
  filas: { categoria_id: number; path: string; alt?: string | null }[] | null | undefined,
): FotosCategoria {
  const mapa: FotosCategoria = {}
  for (const f of filas ?? []) {
    const id = Number(f.categoria_id)
    ;(mapa[id] ??= []).push({ path: f.path, alt: f.alt ?? '' })
  }
  return mapa
}

/**
 * Junta las variantes en tarjetas, respetando el orden en que vinieron.
 *
 * Una tarjeta por producto Y subcategoría. Si las variantes de un producto
 * cuelgan de subcategorías distintas —Linea Básicos › Tapa Transparentes y
 * › Tapa Negra—, cada una va en su tarjeta: son cosas que el cliente quiere
 * ver por separado, aunque en la base sean un solo producto y al comprarlas
 * sumen juntas para el precio (eso lo decide la línea, no la tarjeta).
 *
 * El orden importa: la pantalla ya ordenó por categoría y por nombre antes de
 * llamar acá, y rehacerlo con un `sort` propio sería pisar esa decisión desde
 * un lugar que no sabe por qué se tomó.
 */
export function fichas(variantes: Producto[], fotosCategoria: FotosCategoria = {}): Ficha[] {
  const por = new Map<string, Producto[]>()
  for (const v of variantes) {
    const clave = `${Number(v.producto_id)}:${v.categoria_id ?? ''}`
    const ya = por.get(clave)
    if (ya) ya.push(v)
    else por.set(clave, [v])
  }

  // Cuántas tarjetas salen de cada producto: si es una sola, se llama como el
  // producto; si son varias, cada una lleva el nombre de su subcategoría.
  const partes = new Map<number, number>()
  for (const vs of por.values()) {
    const id = Number(vs[0].producto_id)
    partes.set(id, (partes.get(id) ?? 0) + 1)
  }

  return [...por.entries()].map(([clave, vs]) => {
    const id = Number(vs[0].producto_id)
    const partido = (partes.get(id) ?? 1) > 1
    // La portada es la primera que se puede pedir hoy: abrir una ficha en un
    // color agotado, teniendo seis disponibles al lado, se lee como que no hay
    // nada.
    const portada = vs.find((v) => v.hay_stock) ?? vs[0]
    const rama = new Set<number>()
    for (const v of vs) for (const c of normalizarRama(v.categoria_rama)) rama.add(c)

    // De la subcategoría de la tarjeta hacia arriba, la primera con fotos.
    const fotos =
      [...(portada.categoria_ruta ?? [])]
        .reverse()
        .map((n) => fotosCategoria[Number(n.id)])
        .find((x) => x && x.length > 0) ?? []

    return {
      clave: partido ? clave : String(id),
      fotosGrupo: fotos.map((f) => f.path),
      nombresFotos: Object.fromEntries(fotos.map((f) => [f.path, f.alt])),
      id,
      nombre: partido ? `${vs[0].producto} · ${vs[0].categoria}` : vs[0].producto,
      descripcion: vs.find((v) => v.descripcion_corta)?.descripcion_corta ?? null,
      variantes: vs,
      portada,
      hayStock: vs.some((v) => v.hay_stock),
      rama: [...rama],
      // El atributo sale del producto, así que es el mismo en todas; se busca el
      // primero no vacío por si alguna llega nula.
      niveles: nivelesQueDistinguen(
        vs,
        vs.map((v) => (v.atributo_variante ?? '').trim()).find(Boolean),
      ),
      // El rastro más largo de sus variantes: el que más contexto da. Si el
      // producto está en "Decants › Linea Color" y un SKU baja hasta
      // "› Color › 5 ml", el segundo ubica mejor y contiene al primero.
      ruta: vs
        .map((v) => rutaTexto(v.categoria_ruta) ?? v.categoria)
        .reduce<string | null>((mejor, r) => ((r ?? '').length > (mejor ?? '').length ? r : mejor), null),
    }
  })
}

/**
 * Lo que distingue a esta variante de sus hermanas: "tapa dorada".
 *
 * Los nombres cortos vienen con el producto adelante —"Decant 5 ml tapa
 * dorada"— porque en un listado plano hace falta. Adentro de la ficha del
 * Decant 5 ml, repetirlo en cada renglón es ruido que además no entra en una
 * miniatura. Si sacarle el prefijo no deja nada, se devuelve entero: es el caso
 * de la variante única, donde el nombre del producto ES el nombre.
 */
export function etiquetaCorta(p: Producto, producto: string): string {
  const nombre = (p.nombre_corto ?? p.sku).trim()
  const base = producto.trim()
  if (!base || !nombre.toLowerCase().startsWith(base.toLowerCase())) return nombre
  const resto = nombre.slice(base.length).replace(/^[\s\-–—·,:]+/, '').trim()
  return resto || nombre
}

/**
 * Cómo invitar a entrar a un producto de varias variantes.
 *
 * "Elegir colores" estaba bien para los decants y mal para todo lo demás: los
 * Básicos se distinguen por tamaño y las jeringas por capacidad. La palabra
 * sale del producto —la escribe quien lo carga— y cuando no está se cae a
 * "opciones", que no promete nada que no sea cierto.
 */
export function comoElegir(f: Ficha): string {
  return f.niveles.length ? `Elegir ${f.niveles.join(' y ').toLowerCase()}` : 'Elegir opciones'
}

/** "cada color de tapa", "cada uno". Para el título de la ficha. */
export function comoCadaUno(f: Ficha): string {
  const a = f.niveles[f.niveles.length - 1]
  return a ? `cada ${a.toLowerCase()}` : 'cada uno'
}

/**
 * Un bloque de la ficha: las variantes que suman entre sí, juntas.
 *
 * Es la misma división que usa la base para cobrar, dibujada. Si "Color › 5 ml"
 * y "Color › 10 ml" son dos grupos, la ficha muestra dos bloques y el cliente
 * ve por qué las veinte que puso de un lado no le bajaron el precio del otro.
 */
export type Bloque = {
  clave: string
  /** El nombre de la subcategoría que arma el grupo. */
  nombre: string
  /** Si las cantidades de este bloque suman entre sí. */
  agrupa: boolean
  variantes: Producto[]
}

export function bloques(f: Ficha): Bloque[] {
  const por = new Map<string, Bloque>()
  for (const v of f.variantes) {
    // Se agrupa por el NODO donde cuelga la variante, no por la clave de
    // precio. Con el interruptor apagado la clave es distinta para cada SKU, y
    // dividir la ficha en un bloque por color sería mostrar cuatro cajitas que
    // dicen todas "Decants Básicos". Van juntas porque van juntas; que sumen o
    // no es otra cosa, y se dice en el encabezado.
    const clave = v.categoria_id != null ? `cat:${v.categoria_id}` : `prod:${v.producto_id}`
    const ya = por.get(clave)
    if (ya) ya.variantes.push(v)
    else
      por.set(clave, {
        clave,
        nombre: v.categoria,
        agrupa: v.agrupa_cantidades,
        variantes: [v],
      })
  }
  return [...por.values()]
}

/**
 * Lo que el carrito necesita saber hacer, en un solo objeto.
 *
 * Se pasa entero en vez de siete props sueltas: las pantallas de adentro no
 * tienen estado propio —el carrito vive arriba, uno solo para toda la página—
 * y esto deja que la ficha y la grilla usen las mismas funciones sin que cada
 * una tenga que recibir la lista completa de productos.
 */
export type Cesta = {
  carrito: Record<string, RenglonCarrito>
  crudos: Record<string, string>
  escribir: (sku: string, texto: string | null) => void
  poner: (sku: string, paquetes: number, presentacionId?: number | null) => void
  /** Cuántas unidades hay en el carrito del grupo de esta variante. */
  delGrupo: (p: Producto) => number
  /** El precio de ESTA variante, según lo que sume todo su grupo. */
  precioDe: (p: Producto) => number
  /**
   * El precio para mostrar, con el de lista para tachar si está en oferta: el
   * de lo que ya suma en el carrito o, si no suma nada, el de pedir el mínimo.
   */
  visible: (p: Producto) => PrecioVisto
  /** Lo que cuenta para el escalón de esta variante (no es lo del mínimo). */
  cuentaPara: (p: Producto) => number
  /** El escalón que sigue, si está a mano. */
  proximo: (p: Producto) => ProximoEscalon | null
  /** El paquete elegido, o el más chico si todavía no eligió. */
  presentacionDe: (p: Producto) => Presentacion | null
  /** De a cuánto se pide: 50 es 50, 100, 150… 1 si va cualquier cantidad. */
  saltoDe: (p: Producto) => number
  /** El mínimo de compra ya normalizado a la unidad de la variante y a su salto. */
  minimoDe: (p: Producto) => number
  /** Lo menos que puede ir de ESTA variante: 10 si suma con su línea. */
  minimoVariante: (p: Producto) => number
}
