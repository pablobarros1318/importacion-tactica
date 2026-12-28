/**
 * El escalón de precio se decide con la línea entera, no con cada SKU.
 *
 * Vive en un módulo neutro —ni cliente ni servidor— porque lo usan los dos: el
 * carrito del cliente y el armador de pedidos del panel, que son componentes
 * de cliente, y las pantallas que se arman en el servidor.
 *
 * Esto repite lo que la base hace en `fn_precio_en_pedido` (supabase/ofertas.sql).
 * Está duplicado a propósito: el precio que manda es el que calcula la base al
 * guardar el pedido, pero mientras alguien escribe cantidades hace falta
 * mostrarlo sin ir y volver al servidor por cada tecla. Si los dos no dan lo
 * mismo, el que está mal es éste.
 */

export type Escala = { desde: number | string; hasta: number | string | null; precio: number | string }

/** Lo mínimo que hace falta saber de un producto para ponerle precio. */
export type ConPrecio = {
  sku: string
  escalas: Escala[] | null
  precio_desde: number | null
  minimo_compra?: number | string
  /** La clave que agrupa: la subcategoría donde cuelga el producto. */
  grupo_precio?: string | null
  /** La oferta en la que está, si hay una prendida (`src/lib/ofertas.ts`). */
  oferta?: { id: number; escalas: Escala[] } | null
}

/** Un renglón del carrito: un SKU y cuántas unidades. */
export type Renglon = { sku: string; cantidad: number }

/**
 * Cuántas unidades hay de cada grupo.
 *
 * Los productos sin grupo declarado quedan solos, con una clave propia: es
 * mejor no agrupar que agrupar de más, porque agrupar de más cobra menos de lo
 * que corresponde y eso no se nota hasta que llega el reporte.
 */
export function cantidadesPorGrupo(
  renglones: Renglon[],
  productos: ConPrecio[],
): Map<string, number> {
  const total = new Map<string, number>()
  for (const r of renglones) {
    const p = productos.find((x) => x.sku === r.sku)
    if (!p) continue
    const g = grupoDe(p)
    total.set(g, (total.get(g) ?? 0) + r.cantidad)
  }
  return total
}

/**
 * Lo mínimo que puede ir de cada variante cuando suma con otras de su línea,
 * si la línea no dice otro (`categorias.minimo_por_variante`, por defecto 10).
 * Repite `fn_minimo_por_variante` de la base: si se cambia allá, cambiarlo acá.
 */
export const MINIMO_POR_VARIANTE = 10

/**
 * El mínimo de UNA variante. Si suma con otras de la línea, es el que tiene
 * configurado la línea (o el mínimo del grupo, si fuera menor); si va sola, su
 * mínimo es el del grupo entero.
 */
export function minimoDeVariante(
  p: { agrupa_cantidades?: boolean; hermanas_de_grupo?: number; minimo_por_variante?: number },
  minimoDelGrupo: number,
): number {
  return p.agrupa_cantidades && (p.hermanas_de_grupo ?? 1) > 1
    ? Math.min(p.minimo_por_variante ?? MINIMO_POR_VARIANTE, minimoDelGrupo)
    : minimoDelGrupo
}

/**
 * De a cuánto se pide, según la rama de categorías (de la raíz a la propia):
 * manda la más cercana que tenga un salto cargado. 1 si no hay ninguno.
 * Repite `fn_salto_de_variante` de la base (supabase/saltos-por-categoria.sql).
 */
export function saltoDeRama(rama: number[], saltos: Map<number, number | null>): number {
  for (let i = rama.length - 1; i >= 0; i--) {
    const s = saltos.get(rama[i])
    if (s != null && Number(s) > 0) return Number(s)
  }
  return 1
}

/** La cantidad que se puede pedir más cercana hacia arriba: 23 de a 10 → 30. */
export function subirASalto(n: number, salto: number): number {
  return salto > 1 ? Math.ceil(n / salto) * salto : n
}

/**
 * La categoría que arma el grupo de una variante, sacada de su clave: la base
 * la manda como `cat:<id>` cuando el grupo es una línea. Null si no lo es.
 */
export function lineaDelGrupo(p: ConPrecio): number | null {
  const id = /^cat:(\d+)$/.exec(grupoDe(p))?.[1]
  return id ? Number(id) : null
}

export function grupoDe(p: ConPrecio): string {
  return p.grupo_precio ?? `sku:${p.sku}`
}

/** El precio de ESTE producto para una cantidad total de su grupo. */
export function precioSegunGrupo(p: ConPrecio, cantidadDelGrupo: number): number {
  const escalas = p.escalas ?? []
  const aplica = escalas
    .filter((e) => cantidadDelGrupo >= Number(e.desde))
    .sort((a, b) => Number(b.desde) - Number(a.desde))[0]
  return Number(aplica?.precio ?? p.precio_desde ?? 0)
}

/**
 * Lo que hay en el pedido, contado de las tres formas que hacen falta:
 *
 *   linea      todo lo de cada grupo. Decide el mínimo de compra.
 *   sinOferta  lo mismo sin lo que está en oferta: lo que está en oferta no le
 *              sube el escalón a los demás productos de su línea.
 *   oferta     lo que suman entre sí los productos de cada oferta.
 */
export type Cuenta = {
  linea: Map<string, number>
  sinOferta: Map<string, number>
  oferta: Map<number, number>
}

export function contar(renglones: Renglon[], productos: ConPrecio[]): Cuenta {
  const porSku = new Map(productos.map((p) => [p.sku, p]))
  const oferta = new Map<number, number>()
  for (const r of renglones) {
    const id = porSku.get(r.sku)?.oferta?.id
    if (id != null) oferta.set(id, (oferta.get(id) ?? 0) + r.cantidad)
  }
  return {
    linea: cantidadesPorGrupo(renglones, productos),
    sinOferta: cantidadesPorGrupo(
      renglones.filter((r) => !porSku.get(r.sku)?.oferta),
      productos,
    ),
    oferta,
  }
}

/** Lo que cuenta para el escalón de ESTE producto (el de la oferta, si está en una). */
export function cantidadQueCuenta(p: ConPrecio, c: Cuenta): number {
  return (p.oferta ? c.oferta.get(p.oferta.id) : c.sinOferta.get(grupoDe(p))) ?? 0
}

/** `lista` es el precio sin la oferta: se tacha sólo si `enOferta`. */
export type PrecioVisto = { precio: number; lista: number; enOferta: boolean }

/** El precio con `deLista` unidades para la lista y `deOferta` para la oferta. */
function conCantidades(p: ConPrecio, deLista: number, deOferta: number): PrecioVisto {
  const lista = precioSegunGrupo(p, deLista)
  const promo = p.oferta
    ? precioSegunGrupo({ sku: p.sku, escalas: p.oferta.escalas, precio_desde: null }, deOferta)
    : 0
  // Se cobra lo más barato: una oferta nunca encarece.
  const enOferta = promo > 0 && (lista <= 0 || promo < lista)
  return { precio: enOferta ? promo : lista, lista, enOferta: enOferta && lista > 0 }
}

/** Lo que se cobra por unidad de este producto en este pedido. */
export function precioEnPedido(p: ConPrecio, c: Cuenta): PrecioVisto {
  const deLista = (p.oferta ? c.linea : c.sinOferta).get(grupoDe(p)) ?? 0
  return conCantidades(p, deLista, p.oferta ? cantidadQueCuenta(p, c) : 0)
}

/** Lo que saldría pidiendo sólo `cantidad` de éste: el precio de vidriera. */
export function precioSolo(p: ConPrecio, cantidad: number): PrecioVisto {
  return conCantidades(p, cantidad, cantidad)
}

/** El escalón que sigue: primero el de la oferta y, si no hay, el de lista. */
export function proximoEnPedido(p: ConPrecio, c: Cuenta): ProximoEscalon | null {
  if (!p.oferta) return proximoEscalon(p, cantidadQueCuenta(p, c))
  const { precio } = precioEnPedido(p, c)
  const deOferta = proximoEscalon(
    { sku: p.sku, escalas: p.oferta.escalas, precio_desde: precio },
    cantidadQueCuenta(p, c),
  )
  if (deOferta && deOferta.precio < precio) return deOferta
  const deLista = proximoEscalon(p, c.linea.get(grupoDe(p)) ?? 0)
  return deLista && deLista.precio < precio ? deLista : null
}

/**
 * Con quiénes suma para el escalón: dos productos con la misma clave se
 * empujan el precio entre sí. No es lo mismo que `grupoDe`, que es la línea.
 */
export function conQuienSuma(p: ConPrecio): string {
  return p.oferta ? `oferta:${p.oferta.id}` : grupoDe(p)
}

export type ProximoEscalon = {
  /** Cuántas unidades más hay que sumar al grupo. */
  faltan: number
  /** El precio unitario que se consigue al llegar. */
  precio: number
  /** El que se está pagando ahora. */
  actual: number
  /** A partir de cuántas unidades arranca ese escalón. */
  desde: number
}

/**
 * El escalón siguiente, si conviene y si está cerca.
 *
 * Devuelve null cuando no hay uno mejor, o cuando el que sigue está tan lejos
 * que decirlo sería vender en vez de informar. El tope es proporcional: se
 * avisa mientras falte menos de lo que ya se lleva, así el aviso aparece
 * cuando de verdad está a mano.
 */
export function proximoEscalon(
  p: ConPrecio,
  cantidadDelGrupo: number,
): ProximoEscalon | null {
  if (cantidadDelGrupo <= 0) return null
  const actual = precioSegunGrupo(p, cantidadDelGrupo)

  const siguiente = (p.escalas ?? [])
    .filter((e) => Number(e.desde) > cantidadDelGrupo && Number(e.precio) < actual)
    .sort((a, b) => Number(a.desde) - Number(b.desde))[0]

  if (!siguiente) return null

  const faltan = Number(siguiente.desde) - cantidadDelGrupo
  if (faltan > cantidadDelGrupo) return null

  return { faltan, precio: Number(siguiente.precio), actual, desde: Number(siguiente.desde) }
}

/**
 * Lo que falta para el mínimo del grupo.
 *
 * El mínimo se cumple entre todas las variantes de la línea: si son 50 y hay
 * 3 azules y 5 negros, faltan 42, no 47 de cada color. Se toma el mínimo más
 * alto de los que están en el carrito, para que agregar una unidad de algo
 * barato no le baje el mínimo a todo el grupo.
 */
export function faltaParaElMinimo(
  renglones: Renglon[],
  productos: ConPrecio[],
): { grupo: string; falta: number; minimo: number; nombreSku: string }[] {
  const cantidades = cantidadesPorGrupo(renglones, productos)
  const minimos = new Map<string, { minimo: number; sku: string }>()

  for (const r of renglones) {
    const p = productos.find((x) => x.sku === r.sku)
    if (!p) continue
    const m = Number(p.minimo_compra ?? 1)
    const g = grupoDe(p)
    const ya = minimos.get(g)
    if (!ya || m > ya.minimo) minimos.set(g, { minimo: m, sku: p.sku })
  }

  const faltas: { grupo: string; falta: number; minimo: number; nombreSku: string }[] = []
  for (const [g, { minimo, sku }] of minimos) {
    const hay = cantidades.get(g) ?? 0
    if (hay > 0 && hay < minimo) {
      faltas.push({ grupo: g, falta: minimo - hay, minimo, nombreSku: sku })
    }
  }
  return faltas
}
