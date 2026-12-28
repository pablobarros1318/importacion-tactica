import { createClient } from '@supabase/supabase-js'
import { revalidateTag, unstable_cache, updateTag } from 'next/cache'
import { normalizarCategorias, normalizarRama } from '@/lib/categorias'
import { lineaDelGrupo, saltoDeRama } from '@/lib/grupos-precio'
import { normalizarOfertas, ofertaPorVariante } from '@/lib/ofertas'
import { COLUMNAS_DESCRIPCION, descripcionesDe, textosPorClave } from '@/lib/descripciones'
import { ordenarPor } from '@/lib/orden'
import { normalizarPromociones, type Promocion } from '@/lib/promociones'
import { NOVEDADES, type Anuncio } from '@/lib/anuncios'
import { aAnuncio, COLUMNAS_NOVEDAD, normalizarNovedades } from '@/lib/novedades'
import { leerConfig } from '@/lib/supabase/config'
import {
  agruparFotosCategoria,
  type Categoria,
  type FotosCategoria,
  type Producto,
} from '@/lib/vidriera'

/**
 * El catálogo de la tienda, guardado en el servidor.
 *
 * `v_vidriera` tarda más de un segundo en la base, y se pedía entera en cada
 * cambio de página: ir al carrito y volver eran dos esperas. Como es lo mismo
 * para todo el mundo, con cuenta o sin ella, se lee una vez y se comparte.
 *
 * Se lee SIEMPRE como anónimo, nunca con la sesión de quien entra: lo que se
 * guarda acá lo ve cualquiera.
 *
 * Se renueva solo cada minuto, por detrás: el que llega justo ve lo anterior y
 * no espera. Y el panel avisa cuando cambia algo (las dos funciones de abajo).
 * Si alguna vez queda viejo no se cobra mal: el precio del pedido y el stock
 * los resuelve la base.
 *
 * Sólo para el servidor.
 */

const ETIQUETA = 'catalogo-publico'

/**
 * Todas las columnas de `v_vidriera` MENOS `hermanas_de_grupo`. Esa la calcula
 * la base con `fn_hermanas_de_grupo`, que por cada fila recorre el catálogo
 * entero: crece al cuadrado con los productos y con 90 ya pasaba los 3
 * segundos que Supabase le da a una consulta anónima ("statement timeout"),
 * así que la tienda salía vacía. Es contar cuántas filas comparten
 * `grupo_precio`, y eso se hace acá abajo en un instante.
 */
const COLUMNAS_VIDRIERA = [
  'variante_id', 'sku', 'producto_id', 'producto', 'descripcion_corta', 'nombre_corto',
  'atributos', 'unidad', 'peso_gr', 'categoria_id', 'categoria', 'categoria_slug',
  'categoria_orden', 'categoria_ruta', 'categoria_rama', 'foto', 'fotos', 'precio_desde',
  'minimo_compra', 'hay_stock', 'presentaciones', 'escalas', 'grupo_precio',
  'agrupa_cantidades', 'atributo_variante',
].join(', ')

export type CatalogoPublico = {
  productos: Producto[]
  categorias: Categoria[]
  masVendidos: number[]
  fotosCategoria: FotosCategoria
  /** Las promociones vigentes (`v_promociones_publicas`). */
  promociones: Promocion[]
  /** Las láminas vigentes del banner de novedades (supabase/novedades.sql). */
  novedades: Anuncio[]
}

/** Tira si la base falla: un error no se guarda, se reintenta en la próxima. */
export const leerCatalogo = unstable_cache(
  async (): Promise<CatalogoPublico> => {
    const { url, anonKey } = leerConfig()
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const [catRes, rubrosRes, masRes, fotosRes, minimosRes, promosRes, novRes, ofertasRes, descRes, saltosRes] = await Promise.all([
      supabase.from('v_vidriera').select(COLUMNAS_VIDRIERA).order('producto'),
      // La tabla y no `v_categorias_publicas`: esa vista cuenta los productos
      // de cada rama recorriendo la vidriera, y con 108 variantes ya pasaba
      // los 3 segundos de una consulta anónima ("statement timeout"). La
      // tienda salía vacía y el carrito daba error. Qué categorías se ven y
      // cuántos productos tienen se saca acá abajo de las ramas de la vidriera.
      supabase
        .from('categorias')
        .select('id, padre_id, slug, nombre, orden, activo')
        .order('orden'),
      // Si la vista todavía no existe, falla sola y el menú sale sin "Más vendidos".
      supabase.from('v_mas_vendidos').select('variante_id').order('puesto'),
      // Las fotos de grupo de cada subcategoría (supabase/fotos-categoria.sql).
      supabase.from('imagenes_categoria').select('categoria_id, path, alt').order('orden').order('id'),
      // El mínimo por variante de cada línea (supabase/minimo-por-linea.sql).
      // Si la columna todavía no existe falla sola y queda el 10 de siempre.
      supabase.from('categorias').select('id, minimo_por_variante'),
      // Las promociones vigentes (supabase/promociones.sql). Si la vista
      // todavía no existe, falla sola y la tienda sale sin promociones.
      supabase.from('v_promociones_publicas').select('*'),
      // El banner de novedades (supabase/novedades.sql): la política deja ver
      // sólo las prendidas y en fecha.
      supabase.from('novedades').select(COLUMNAS_NOVEDAD).order('orden').order('id'),
      // Los escalones promocionales (supabase/ofertas.sql). Si la vista todavía
      // no existe, falla sola y todo sale a precio de lista.
      supabase.from('v_ofertas_publicas').select('*'),
      // Los textos por nivel (supabase/descripciones.sql). Si la tabla todavía
      // no existe, falla sola y queda la descripción del producto.
      supabase.from('descripciones').select(COLUMNAS_DESCRIPCION),
      // De a cuánto se pide en cada categoría (supabase/saltos-por-categoria.sql).
      // Si la columna todavía no existe, falla sola y va cualquier cantidad.
      supabase.from('categorias').select('id, salto_cantidad').not('salto_cantidad', 'is', null),
    ])
    const error = catRes.error ?? rubrosRes.error
    if (error) throw new Error(`[catalogo] ${error.message}`)

    const minimoDeLinea = new Map(
      (minimosRes.data ?? []).map((c) => [Number(c.id), Number(c.minimo_por_variante)]),
    )
    const saltos = new Map(
      (saltosRes.data ?? []).map((c) => [Number(c.id), Number(c.salto_cantidad)]),
    )
    const filas = (catRes.data ?? []) as unknown as Omit<Producto, 'hermanas_de_grupo'>[]
    // Cuántas variantes publicadas comparten el grupo de precio (lo que antes
    // venía de la base como `hermanas_de_grupo`).
    const porGrupo = new Map<string, number>()
    for (const p of filas) {
      if (p.grupo_precio != null) porGrupo.set(p.grupo_precio, (porGrupo.get(p.grupo_precio) ?? 0) + 1)
    }
    const ofertas = ofertaPorVariante(ofertasRes.error ? [] : normalizarOfertas(ofertasRes.data))
    const textos = textosPorClave(descRes.data)
    const productos = filas.map((fila): Producto => {
      const p = {
        ...fila,
        hermanas_de_grupo: fila.grupo_precio == null ? 1 : (porGrupo.get(fila.grupo_precio) ?? 1),
        // Lo que se vende en paquetes tiene precio propio: no entra en ofertas.
        oferta:
          (fila.presentaciones ?? []).length > 0
            ? null
            : (ofertas.get(Number(fila.variante_id)) ?? null),
        descripciones: descripcionesDe(fila, textos),
        salto_cantidad: saltoDeRama(normalizarRama(fila.categoria_rama), saltos),
      } as Producto
      const linea = lineaDelGrupo(p)
      const minimo = linea == null ? undefined : minimoDeLinea.get(linea)
      return minimo && minimo > 0 ? { ...p, minimo_por_variante: minimo } : p
    })

    return {
      productos: ordenarPor(
        productos,
        (p) => p.categoria_orden,
        (p) => p.producto,
        (p) => p.sku,
      ),
      categorias: categoriasPublicas(rubrosRes.data, productos),
      masVendidos: (masRes.data ?? []).map((x) => Number(x.variante_id)),
      fotosCategoria: agruparFotosCategoria(fotosRes.data),
      promociones: promosRes.error ? [] : normalizarPromociones(promosRes.data),
      // Si la tabla todavía no existe, quedan las que estaban escritas a mano.
      novedades: novRes.error
        ? NOVEDADES
        : normalizarNovedades(novRes.data)
            .map(aAnuncio)
            .filter((a): a is Anuncio => a !== null),
    }
  },
  // La base de la que salió forma parte de la clave: cambiar de proyecto de
  // Supabase no puede servir el catálogo del anterior.
  // 'promos': la forma cambió al sumar las promociones; lo guardado antes no sirve.
  [ETIQUETA, 'ofertas', 'promos', 'novedades', 'fotos-con-nombre', 'descripciones', process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''],
  { tags: [ETIQUETA], revalidate: 60 },
)

type FilaCategoria = {
  id: unknown
  padre_id: unknown
  slug: string
  nombre: string
  orden: number
  activo: boolean | null
}

/**
 * Lo que antes daba `v_categorias_publicas`: las categorías activas que
 * tienen algo publicado en su rama, con cuántos productos cuelgan de ella
 * (contando toda la rama) y en qué nivel están (la raíz es el 1).
 *
 * La rama de cada variante ya viene de la vidriera (`categoria_rama`, de la
 * raíz a la subcategoría), así que alcanza con recorrerla una vez.
 */
function categoriasPublicas(filas: unknown, productos: Producto[]): Categoria[] {
  const todas = normalizarCategorias((filas ?? []) as FilaCategoria[]).filter(
    (c) => c.activo !== false,
  )

  const productosPorCategoria = new Map<number, Set<number>>()
  for (const p of productos) {
    for (const id of normalizarRama(p.categoria_rama)) {
      let set = productosPorCategoria.get(id)
      if (!set) productosPorCategoria.set(id, (set = new Set()))
      set.add(Number(p.producto_id))
    }
  }

  const padreDe = new Map(todas.map((c) => [c.id, c.padre_id]))
  const nivelDe = (id: number) => {
    let nivel = 1
    // Con tope: si alguna vez llegara un ciclo, el nivel sale mal pero no cuelga.
    for (let p = padreDe.get(id) ?? null; p != null && nivel < 12; p = padreDe.get(p) ?? null) nivel++
    return nivel
  }

  return todas
    .filter((c) => productosPorCategoria.has(c.id))
    .map((c) => ({
      id: c.id,
      padre_id: c.padre_id,
      slug: c.slug,
      nombre: c.nombre,
      orden: Number(c.orden),
      nivel: nivelDe(c.id),
      productos: productosPorCategoria.get(c.id)!.size,
    }))
}

/** Para la portada: si la base no contesta, la tienda abre igual, sin productos. */
export async function leerCatalogoOVacio(): Promise<CatalogoPublico> {
  try {
    return await leerCatalogo()
  } catch (e) {
    console.error((e as Error)?.message ?? e)
    return { productos: [], categorias: [], masVendidos: [], fotosCategoria: {}, promociones: [], novedades: [] }
  }
}

/**
 * Cambió un precio, una foto, un nombre, qué se publica: el que entre después
 * ya tiene que verlo, aunque espere. Sólo desde una acción del servidor.
 */
export function catalogoCambio(): void {
  updateTag(ETIQUETA)
}

/**
 * Se movió stock, que pasa todo el día y en la tienda sólo cambia "hay" o "se
 * encarga": se renueva por detrás, sin hacer esperar a nadie.
 */
export function stockCambio(): void {
  revalidateTag(ETIQUETA, 'max')
}
