import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero, pesosCosto, dolares } from '@/lib/format'
import { costosEnDolares, obtenerDolar, obtenerMargenMinimo } from '@/lib/dolar'
import { listaAtributos, ordenEnSku } from '@/lib/catalogo'
import { armarArbol, valorAtributo, valoresDe, type Nodo } from '@/lib/arbol-variantes'
import { FormProducto, type Opcion, type ProductoEditable } from '@/components/catalogo/form-producto'
import { FormVariante } from '@/components/catalogo/form-variante'
import { CambiarSkuBase } from '@/components/catalogo/cambiar-sku-base'
import { RenombrarVariante } from '@/components/catalogo/renombrar-variante'
import { EditarAtributos } from '@/components/catalogo/editar-atributos'
import { CambiarClase } from '@/components/catalogo/cambiar-clase'
import { CambiarUnidad } from '@/components/catalogo/cambiar-unidad'
import { SubcategoriaVariante } from '@/components/catalogo/subcategoria-variante'
import { EditorReceta, type OpcionInsumo } from '@/components/catalogo/editor-receta'
import { Arbol, RamaArbol } from '@/components/arbol'
import { PreciosArbol } from '@/components/precios/precios-arbol'
import { CostosArbol } from '@/components/precios/costos-arbol'
import { EditorPresentaciones } from '@/components/catalogo/editor-presentaciones'
import { llevaPacks } from '@/lib/packs'
import { simbolo } from '@/lib/unidades'
import { EditorPacksArmado } from '@/components/catalogo/editor-packs-armado'
import { EditorCosto, type Desglose } from '@/components/catalogo/editor-costo'
import { BotonEliminar } from '@/components/catalogo/boton-eliminar'
import { EditorFotos, type Foto } from '@/components/catalogo/editor-fotos'
import { EditorDescripcion } from '@/components/catalogo/editor-descripcion'
import {
  claveDescripcion,
  COLUMNAS_DESCRIPCION,
  textosPorClave,
  type Descripcion,
} from '@/lib/descripciones'
import { archivarVariante, destacarVariante, publicarVariante } from '../acciones'

type Variante = {
  id: number
  sku: string
  nombre_corto: string | null
  atributos: Record<string, string>
  es_compuesto: boolean
  es_insumo: boolean
  activo: boolean
  costo_actual: number
  peso_gr: number | null
  unidad: 'unidad' | 'gramo' | 'mililitro'
  categoria_id: number | null
  packs_armado: number[] | null
  /** Falta si no se corrió supabase/publicar-por-variante.sql. */
  publicada?: boolean
}

export default async function DetalleProducto({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const nuevo = typeof sp.nuevo === 'string' ? sp.nuevo : undefined
  const productoId = Number(id)
  if (!productoId) notFound()

  const supabase = await createClient()

  const [prodRes, varsRes, cats, insumosRes, costosRes, catalogoRes, fotosRes, presRes] =
    await Promise.all([
    supabase.from('productos').select('*').eq('id', productoId).maybeSingle(),
    supabase.from('variantes').select('*').eq('producto_id', productoId).order('sku'),
    supabase.from('categorias').select('id, nombre, slug, padre_id, orden').eq('activo', true).order('orden'),
    // Todo lo que puede entrar en una receta: la base sólo prohíbe anidar
    // armados. Antes esta consulta pedía es_insumo=true y dejaba afuera, por
    // ejemplo, un adaptador que se vende suelto y además va dentro de un kit.
    supabase
      .from('v_insumos_posibles')
      .select('sku, nombre, costo_actual, es_insumo')
      .order('sku'),
    supabase.from('v_costos').select('variante_id, costo_actual, costo_receta, desglose'),
    supabase
      .from('v_catalogo_admin')
      .select('variante_id, no_borrable, stock_total')
      .eq('producto_id', productoId),
    supabase
      .from('imagenes_producto')
      .select('id, variante_id, path, alt, orden')
      .eq('producto_id', productoId)
      .order('orden')
      .order('id'),
    supabase
      .from('presentaciones')
      .select('variante_id, contenido, precio, nombre')
      .order('contenido'),
  ])

  // El costo en dólares y su equivalente con el dólar de hoy.
  const [enDolares, dolar, margenMinimo] = await Promise.all([
    costosEnDolares(),
    obtenerDolar(),
    obtenerMargenMinimo(),
  ])

  const producto = prodRes.data as (ProductoEditable & { descripcion_corta: string | null }) | null
  if (!producto) notFound()

  const variantes = (varsRes.data ?? []) as Variante[]
  const atributos = listaAtributos(producto.atributo_variante)

  const costos = new Map(
    ((costosRes.data ?? []) as {
      variante_id: number
      costo_actual: number
      costo_receta: number | null
      desglose: Desglose[] | null
    }[]).map((c) => [Number(c.variante_id), c]),
  )
  const filasAdmin = (catalogoRes.data ?? []) as {
    variante_id: number
    no_borrable: string | null
    stock_total: number
  }[]
  const borrable = new Map(filasAdmin.map((c) => [Number(c.variante_id), c.no_borrable]))
  // Cambiar la unidad de algo que ya tiene stock necesita un factor de
  // conversión; sin stock, es un cambio inofensivo.
  const stockDe = new Map(filasAdmin.map((c) => [Number(c.variante_id), Number(c.stock_total)]))
  // Un producto se borra sólo si TODAS sus variantes se pueden borrar
  const motivoProducto =
    variantes.length === 0
      ? null
      : (variantes.map((v) => borrable.get(v.id)).find((m) => m) ?? null)

  const insumos: OpcionInsumo[] = (
    (insumosRes.data ?? []) as {
      sku: string
      nombre: string | null
      costo_actual: number
      es_insumo: boolean
    }[]
  ).map((x) => ({
    sku: x.sku,
    nombre: x.nombre ?? x.sku,
    costo: Number(x.costo_actual),
    esInsumo: x.es_insumo,
  }))

  // Las fotos: las que tienen `variante_id` nulo valen para todo el producto y
  // se usan de reserva cuando una variante no tiene las suyas.
  const todasLasFotos = (fotosRes.data ?? []) as (Foto & { variante_id: number | null })[]
  const fotosDelProducto = todasLasFotos.filter((f) => f.variante_id === null)
  const fotosDe = (id: number) => todasLasFotos.filter((f) => Number(f.variante_id) === id)

  const presentacionesDe = (id: number) =>
    ((presRes.data ?? []) as {
      variante_id: number
      contenido: number
      precio: number
      nombre: string | null
    }[])
      .filter((x) => Number(x.variante_id) === id)
      .map((x) => ({
        contenido: String(Number(x.contenido)).replace('.', ','),
        precio: String(Number(x.precio)).replace('.', ','),
        nombre: x.nombre ?? '',
      }))

  // Recetas y precios de todas las variantes, en dos consultas
  const ids = variantes.map((v) => v.id)
  const [recetasRes, preciosRes, descRes] = await Promise.all([
    ids.length
      ? supabase
          .from('composiciones')
          .select('compuesto_id, cantidad, merma_esperada_pct, orden, variantes!composiciones_componente_id_fkey(sku)')
          .in('compuesto_id', ids)
          .order('orden')
      : Promise.resolve({ data: [] }),
    ids.length
      ? supabase
          .from('precios')
          .select('variante_id, cantidad_desde, precio_unitario')
          .in('variante_id', ids)
          .order('cantidad_desde')
      : Promise.resolve({ data: [] }),
    // Falla sola si todavía no se corrió supabase/descripciones.sql.
    supabase
      .from('descripciones')
      .select(COLUMNAS_DESCRIPCION)
      .or([`producto_id.eq.${productoId}`, ids.length && `variante_id.in.(${ids})`].filter(Boolean).join(',')),
  ])

  type FilaReceta = {
    compuesto_id: number
    cantidad: number
    merma_esperada_pct: number
    variantes: { sku: string } | { sku: string }[] | null
  }
  const recetas = (recetasRes.data ?? []) as FilaReceta[]
  const precios = (preciosRes.data ?? []) as {
    variante_id: number
    cantidad_desde: number
    precio_unitario: number
  }[]

  // Las descripciones: una por cada valor de lo que distingue a las variantes.
  // Las que quedaron de un valor que ya no existe se muestran para poder
  // borrarlas o copiarlas.
  const textos = textosPorClave(descRes.data)
  const textoDeVariante = (id: number) => textos.get(claveDescripcion({ variante_id: id })) ?? ''
  const descripciones = atributos
    .map((atributo) => {
      const valores = valoresDe(variantes.filter((v) => v.activo && !v.es_insumo), atributo)
        .filter(Boolean)
        .map((valor) => ({ valor, usado: true }))
      const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
      const sueltos = ((descRes.data ?? []) as Descripcion[])
        .filter((d) => d.atributo != null && igual(d.atributo, atributo))
        .filter((d) => !valores.some((x) => igual(x.valor, d.valor ?? '')))
        .map((d) => ({ valor: d.valor ?? '', usado: false }))
      return {
        atributo,
        valores: [...valores, ...sueltos].map((x) => ({
          ...x,
          texto:
            textos.get(claveDescripcion({ producto_id: productoId, atributo, valor: x.valor })) ?? '',
        })),
      }
    })
    // Con un solo valor alcanza con la descripción del producto.
    .filter((d) => d.valores.length > 1 || d.valores.some((x) => x.texto))

  // ---------------------------------------------------------------- filtros -
  // Con muchas variantes, editar las de 10 ml o las de Facetado era buscarlas
  // en una lista larga. Un filtro por atributo (`a0`, `a1`… en la URL, en el
  // orden en que el producto los declara). Por subcategoría no: es para la
  // vidriera y dice lo mismo que los atributos.
  // Van en la URL para que sobrevivan al guardar: las acciones recargan la
  // página y un estado del navegador se perdería.
  const leer = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '')
  const VACIO = '__vacio'
  const valorDe = (v: Variante, a: string) => (v.atributos ?? {})[a]?.trim() || VACIO

  const filtros = atributos
    .map((a, i) => ({
      clave: `a${i}`,
      titulo: a,
      opciones: [...new Set(variantes.map((v) => valorDe(v, a)))]
        .sort((x, y) => (x === VACIO ? 1 : y === VACIO ? -1 : x.localeCompare(y, 'es', { numeric: true })))
        .map((x) => ({ valor: x, etiqueta: x === VACIO ? 'sin cargar' : x })),
      cumple: (v: Variante, elegido: string) => valorDe(v, a) === elegido,
    }))
    // Un filtro con una sola opción no filtra nada.
    .filter((f) => f.opciones.length > 1)

  const elegidos = Object.fromEntries(filtros.map((f) => [f.clave, leer(f.clave)]))
  const hayFiltro = filtros.some((f) => elegidos[f.clave])
  const filtradas = variantes.filter((v) =>
    filtros.every((f) => !elegidos[f.clave] || f.cumple(v, elegidos[f.clave])),
  )
  const raiz = armarArbol(filtradas, atributos)

  // Los precios por nivel: sólo lo que se vende por unidad (lo que va en
  // paquetes tiene su precio en el paquete).
  const conPrecio = variantes
    .filter((v) => v.activo && !v.es_insumo && (v.unidad ?? 'unidad') === 'unidad')
    .map((v) => ({
      id: Number(v.id),
      sku: v.sku,
      nombre: v.nombre_corto ?? v.sku,
      atributos: v.atributos,
      costo: enDolares.get(v.id)?.costo_hoy ?? Number(v.costo_actual),
      escalas: precios
        .filter((p) => Number(p.variante_id) === Number(v.id))
        .map((p) => ({ desde: Number(p.cantidad_desde), precio: Number(p.precio_unitario) })),
    }))

  // Los costos por nivel: también los insumos y lo que va por peso. Los armados
  // se muestran, pero su costo sale de la receta.
  const conCosto = variantes
    .filter((v) => v.activo)
    .map((v) => ({
      id: Number(v.id),
      sku: v.sku,
      nombre: v.nombre_corto ?? v.sku,
      atributos: v.atributos,
      unidad: v.unidad ?? 'unidad',
      esArmado: v.es_compuesto,
      costoUsd: enDolares.get(v.id)?.costo_usd ?? null,
      costoPesos: enDolares.get(v.id)?.costo_hoy ?? Number(v.costo_actual),
    }))

  // Para el alta: los valores que ya existen y, si se llegó desde un nivel
  // ("Agregar acá"), los de ese nivel (`n0`, `n1`… en la URL).
  const ordenSku = ordenEnSku(producto.sku_base, atributos, variantes)
  const existentes = Object.fromEntries(
    atributos.map((a) => [a, valoresDe(variantes, a).filter(Boolean)]),
  )
  const iniciales = Object.fromEntries(atributos.map((a, i) => [a, leer(`n${i}`)]))
  const agregarEn = (camino: string[]) =>
    `/panel/catalogo/${productoId}?${new URLSearchParams(
      camino.map((x, i): [string, string] => [`n${i}`, x]),
    )}#agregar`
  const conFiltro = (clave: string, valor: string) => {
    const q = new URLSearchParams()
    for (const f of filtros) {
      const x = f.clave === clave ? valor : elegidos[f.clave]
      if (x) q.set(f.clave, x)
    }
    const t = q.toString()
    return `/panel/catalogo/${productoId}${t ? `?${t}` : ''}#variantes`
  }

  const skuDe = (r: FilaReceta) =>
    Array.isArray(r.variantes) ? (r.variantes[0]?.sku ?? '') : (r.variantes?.sku ?? '')

  const renglon = (v: Variante) => {
              const clase = v.es_insumo ? 'insumo' : v.es_compuesto ? 'armado' : 'simple'
              const ultimo = atributos[atributos.length - 1]
              const valor = ultimo ? valorAtributo(v.atributos, ultimo) : ''
              const stock = Number(stockDe.get(v.id) ?? 0)
              // Lo que falta cargar se avisa en el renglón: plegado no se vería.
              const falta = [
                v.es_compuesto && !recetas.some((r) => Number(r.compuesto_id) === v.id) && 'receta',
                !v.es_insumo &&
                  (v.unidad ?? 'unidad') === 'unidad' &&
                  !precios.some((p) => Number(p.variante_id) === v.id) &&
                  'precio',
                !v.es_insumo &&
                  (v.unidad ?? 'unidad') !== 'unidad' &&
                  presentacionesDe(v.id).length === 0 &&
                  'paquetes',
              ].filter(Boolean)
              const receta = recetas
                .filter((r) => Number(r.compuesto_id) === v.id)
                .map((r) => ({
                  sku: skuDe(r),
                  cantidad: String(r.cantidad),
                  merma: String(r.merma_esperada_pct),
                }))
              return (
                <RamaArbol
                  key={v.id}
                  clave={`v${v.id}`}
                  esHoja
                  titulo={
                    <span className={v.activo ? '' : 'text-stone-400 line-through'}>
                      {valor || (v.nombre_corto ?? v.sku)}
                    </span>
                  }
                  detalle={
                    <>
                      {valor && v.nombre_corto && <span>{v.nombre_corto}</span>}
                      <span className="text-stone-400">{v.sku}</span>
                      <span className={stock > 0 ? '' : 'text-stone-400'}>
                        {stock > 0 ? `stock ${numero(stock)}` : 'sin stock'}
                      </span>
                      {v.activo && !v.es_insumo && v.publicada === false && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                          oculta en la tienda
                        </span>
                      )}
                      {falta.length > 0 && (
                        <span className="text-amber-700">falta {falta.join(' y ')}</span>
                      )}
                    </>
                  }
                >
                  <div className="px-2 pb-4 pt-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                      {clase}
                    </span>
                    {v.unidad && v.unidad !== 'unidad' && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
                        se vende por {v.unidad === 'gramo' ? 'peso' : 'volumen'}
                      </span>
                    )}
                    {Object.entries(v.atributos ?? {}).map(([k, val]) => (
                      <span key={k} className="text-xs text-stone-500">
                        {k}: <strong className="font-medium">{val}</strong>
                      </span>
                    ))}

                    {/* Las acciones van en su propio grupo: así el formulario de
                        "Cambiar clase", que se abre a lo ancho, no parte la fila
                        y deja "Archivar" colgando en un renglón suelto. */}
                    <div className="ml-auto flex flex-wrap items-center gap-3">
                      <span className="text-xs text-stone-500">
                        costo{' '}
                        {(() => {
                          const cd = enDolares.get(v.id)
                          if (cd && cd.parte_usd > 0 && cd.costo_hoy != null) {
                            return `${dolares(cd.parte_usd)}${cd.parte_ars > 0 ? ` + ${pesosCosto(cd.parte_ars)}` : ''} · hoy ${pesosCosto(cd.costo_hoy)}`
                          }
                          return Number(v.costo_actual) > 0 ? pesosCosto(Number(v.costo_actual)) : '—'
                        })()}
                      </span>
                      <BotonEliminar
                        tipo="variante"
                        id={v.id}
                        nombre={v.nombre_corto ?? v.sku}
                        motivo={borrable.get(v.id) ?? null}
                      />
                      <RenombrarVariante
                        varianteId={v.id}
                        productoId={productoId}
                        nombre={v.nombre_corto}
                        sku={v.sku}
                      />
                      <EditarAtributos
                        // Los campos van por posición: si cambia el orden, se rearman.
                        key={atributos.join('|')}
                        ordenSku={ordenSku}
                        varianteId={v.id}
                        productoId={productoId}
                        atributosProducto={atributos}
                        valores={v.atributos ?? {}}
                        sku={v.sku}
                        skuBase={producto.sku_base}
                      />
                      <CambiarClase
                        varianteId={v.id}
                        productoId={productoId}
                        clase={clase}
                        sku={v.sku}
                        tieneReceta={receta.length > 0}
                      />
                      <CambiarUnidad
                        varianteId={v.id}
                        productoId={productoId}
                        unidad={v.unidad ?? 'unidad'}
                        sku={v.sku}
                        pesoGr={v.peso_gr}
                        tieneStock={Number(stockDe.get(v.id) ?? 0) > 0}
                      />
                      <SubcategoriaVariante
                        varianteId={v.id}
                        productoId={productoId}
                        categoriaProducto={producto.categoria_id}
                        categoriaVariante={v.categoria_id}
                        categorias={(cats.data ?? []) as Opcion[]}
                        sku={v.sku}
                      />
                      {/* Sólo si la base ya tiene la columna (supabase/mas-vendidos.sql). */}
                      {'destacado' in v && (
                        <form action={destacarVariante}>
                          <input type="hidden" name="variante_id" value={v.id} />
                          <input type="hidden" name="producto_id" value={productoId} />
                          <input
                            type="hidden"
                            name="destacar"
                            value={(v as { destacado?: boolean }).destacado ? '0' : '1'}
                          />
                          <button
                            type="submit"
                            title="Completa «Más vendidos» y el carrusel de la portada mientras haya pocas ventas."
                            className={
                              (v as { destacado?: boolean }).destacado
                                ? 'rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800'
                                : 'text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline'
                            }
                          >
                            {(v as { destacado?: boolean }).destacado ? '★ Destacada' : '☆ Destacar'}
                          </button>
                        </form>
                      )}
                      {/* Sólo si la base ya tiene la columna (supabase/publicar-por-variante.sql). */}
                      {v.publicada !== undefined && v.activo && !v.es_insumo && (
                        <form action={publicarVariante}>
                          <input type="hidden" name="variante_id" value={v.id} />
                          <input type="hidden" name="producto_id" value={productoId} />
                          <input type="hidden" name="publicar" value={v.publicada ? '0' : '1'} />
                          <button
                            type="submit"
                            title={
                              v.publicada
                                ? 'El cliente deja de verla; en el panel sigue igual.'
                                : producto.publicado
                                  ? 'Vuelve a verse en la tienda.'
                                  : 'Se va a ver cuando también publiques el producto.'
                            }
                            className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
                          >
                            {v.publicada ? 'Ocultar en la tienda' : 'Publicar en la tienda'}
                          </button>
                        </form>
                      )}
                      <form action={archivarVariante}>
                        <input type="hidden" name="variante_id" value={v.id} />
                        <input type="hidden" name="producto_id" value={productoId} />
                        <input type="hidden" name="archivar" value={v.activo ? '1' : '0'} />
                        <button
                          type="submit"
                          className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
                        >
                          {v.activo ? 'Archivar' : 'Reactivar'}
                        </button>
                      </form>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 pl-1">
                    <EditorCosto
                      varianteId={v.id}
                      productoId={productoId}
                      costo={Number(v.costo_actual)}
                      esArmado={v.es_compuesto}
                      desglose={costos.get(v.id)?.desglose ?? []}
                      enDolares={enDolares.get(v.id) ?? null}
                      dolarHoy={dolar?.venta ?? null}
                    />

                    {!v.es_insumo && (
                      <details className="rounded-md bg-stone-50 px-3 py-2">
                        <summary className="cursor-pointer text-sm font-medium">
                          Fotos{' '}
                          <span className="font-normal text-stone-500">
                            {fotosDe(v.id).length
                              ? `· ${numero(fotosDe(v.id).length)} propias`
                              : fotosDelProducto.length
                                ? '· usa las viejas del producto'
                                : '· sin foto propia: usa la de grupo de su subcategoría'}
                          </span>
                        </summary>
                        <div className="mt-3">
                          <EditorFotos
                            productoId={productoId}
                            varianteId={v.id}
                            sku={v.sku}
                            fotos={fotosDe(v.id)}
                            heredadas={fotosDelProducto.length}
                          />
                        </div>
                      </details>
                    )}

                    {!v.es_insumo && !descRes.error && (
                      <details className="rounded-md bg-stone-50 px-3 py-2">
                        <summary className="cursor-pointer text-sm font-medium">
                          Descripción{' '}
                          <span className="font-normal text-stone-500">
                            {textoDeVariante(v.id) ? '· propia' : '· opcional, sólo de esta variante'}
                          </span>
                        </summary>
                        <div className="mt-3">
                          <EditorDescripcion
                            destino={{ variante_id: v.id }}
                            texto={textoDeVariante(v.id)}
                            etiqueta={v.sku}
                          />
                        </div>
                      </details>
                    )}

                    {v.es_compuesto && (
                      <details open={receta.length === 0} className="rounded-md bg-stone-50 px-3 py-2">
                        <summary className="cursor-pointer text-sm font-medium">
                          Receta{' '}
                          <span className="font-normal text-stone-500">
                            {receta.length
                              ? `· ${numero(receta.length)} insumos`
                              : '· falta cargarla'}
                          </span>
                        </summary>
                        <div className="mt-3">
                          {insumos.length === 0 ? (
                            <p className="text-sm text-stone-500">
                              No hay nada para poner en la receta. Cargá primero los insumos
                              —frascos, tapas, atomizadores— como variantes de otro producto.
                            </p>
                          ) : (
                            <EditorReceta
                              varianteId={v.id}
                              productoId={productoId}
                              insumos={insumos}
                              receta={receta}
                            />
                          )}
                        </div>
                      </details>
                    )}

                    {llevaPacks(v) && (
                      <details className="rounded-md bg-stone-50 px-3 py-2">
                        <summary className="cursor-pointer text-sm font-medium">
                          Packs{' '}
                          <span className="font-normal text-stone-500">
                            {(v.packs_armado ?? []).length
                              ? `· de ${(v.packs_armado ?? []).map((t) => numero(t)).join(', ')} ${simbolo(v.unidad)}`
                              : '· va suelto'}
                          </span>
                        </summary>
                        <div className="mt-3">
                          <EditorPacksArmado
                            varianteId={v.id}
                            productoId={productoId}
                            tamanios={(v.packs_armado ?? []).map(Number)}
                            medida={{ unidad: v.unidad, pesoGr: v.peso_gr }}
                          />
                        </div>
                      </details>
                    )}

                    {!v.es_insumo && v.unidad !== 'unidad' && (
                      <details
                        open={presentacionesDe(v.id).length === 0}
                        className="rounded-md bg-stone-50 px-3 py-2"
                      >
                        <summary className="cursor-pointer text-sm font-medium">
                          Paquetes{' '}
                          <span className="font-normal text-stone-500">
                            {presentacionesDe(v.id).length
                              ? `· ${numero(presentacionesDe(v.id).length)} tamaños`
                              : '· falta cargarlos'}
                          </span>
                        </summary>
                        <div className="mt-3">
                          <EditorPresentaciones
                            varianteId={v.id}
                            productoId={productoId}
                            unidad={v.unidad}
                            presentaciones={presentacionesDe(v.id)}
                          />
                        </div>
                      </details>
                    )}

                  </div>
                  </div>
                </RamaArbol>
              )
  }

  // Cada nivel es una rama y cada variante una hoja que se abre para editarla.
  // Al filtrar se abren solas: lo que se buscó tiene que quedar a la vista.
  const rama = (n: Nodo<Variante>): ReactNode => (
    <RamaArbol
      key={n.clave}
      clave={n.clave}
      inicial={hayFiltro}
      titulo={<span className="font-medium">{n.titulo}</span>}
      detalle={`${numero(n.variantes.length)} ${n.variantes.length === 1 ? 'variante' : 'variantes'}`}
      acciones={
        <Link
          href={agregarEn(n.camino)}
          className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          + Agregar acá
        </Link>
      }
    >
      {n.hijos.length > 0 ? n.hijos.map(rama) : n.variantes.map(renglon)}
    </RamaArbol>
  )

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/panel/catalogo"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver al catálogo
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">{producto.nombre}</h1>
        <p className="mt-1 text-sm text-stone-500">
          {producto.sku_base} · {variantes.length}{' '}
          {variantes.length === 1 ? 'variante' : 'variantes'}
        </p>
      </div>

      {nuevo && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Producto creado. Ahora agregale las variantes: son los SKUs que se stockean y se venden.
        </p>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Datos del producto</h2>
          <div className="ml-auto">
            <BotonEliminar
              tipo="producto"
              id={productoId}
              nombre={producto.nombre}
              motivo={motivoProducto}
            />
          </div>
        </div>
        <div className="px-4 py-4">
          <FormProducto producto={producto} categorias={(cats.data ?? []) as Opcion[]} />
          <div className="mt-4 border-t border-stone-100 pt-3">
            <CambiarSkuBase
              productoId={productoId}
              skuBase={producto.sku_base}
              skus={variantes.map((v) => v.sku)}
            />
          </div>
        </div>
      </section>

      {descripciones.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Descripciones</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Opcionales. Lo que escribís en un valor se lee en la tienda al elegirlo, en todas las
              variantes que lo tengan. La general es la «Descripción corta» de arriba; la de una
              sola variante va en la variante, y la de la categoría en{' '}
              <Link href="/panel/catalogo/categorias" className="underline underline-offset-2">
                Categorías
              </Link>
              .
            </p>
            {descRes.error && (
              <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Para cargarlas falta correr <code>supabase/descripciones.sql</code> en Supabase.
              </p>
            )}
          </div>
          {!descRes.error && (
            <div className="divide-y divide-stone-100">
              {descripciones.map((d) => {
                const con = d.valores.filter((x) => x.texto).length
                return (
                  <details key={d.atributo} className="px-4 py-2">
                    <summary className="cursor-pointer text-sm">
                      <span className="font-medium capitalize">{d.atributo}</span>{' '}
                      <span className="text-xs text-stone-500">
                        · {con ? `${numero(con)} de ${numero(d.valores.length)} con descripción` : 'sin descripciones'}
                      </span>
                    </summary>
                    <ul className="mt-3 space-y-4 pb-2">
                      {d.valores.map((x) => (
                        <li key={x.valor}>
                          <p className="mb-1 text-sm">
                            {x.valor}
                            {!x.usado && (
                              <span className="ml-2 text-xs text-amber-700">
                                ninguna variante tiene este valor: no se ve
                              </span>
                            )}
                          </p>
                          <EditorDescripcion
                            destino={{ producto_id: productoId, atributo: d.atributo, valor: x.valor }}
                            texto={x.texto}
                            etiqueta={`${d.atributo} ${x.valor}`}
                            ejemplo="Para qué sirve, qué entra…"
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Las fotos generales se cargan por subcategoría, en Catálogo ›
          Categorías › Fotos de grupo. Acá sólo quedan, para poder quitarlas,
          las que se habían subido al producto antes de ese cambio. */}
      {fotosDelProducto.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Fotos viejas del producto</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Las fotos generales ahora van en{' '}
              <Link href="/panel/catalogo/categorias" className="underline underline-offset-2">
                Categorías › Fotos de grupo
              </Link>
              . Éstas se siguen usando de reserva para las variantes sin foto propia
              hasta que las borres.
            </p>
          </div>
          <div className="px-4 py-4">
            <EditorFotos
              productoId={productoId}
              sku={producto.sku_base}
              fotos={fotosDelProducto}
              sinSubir
            />
          </div>
        </section>
      )}

      {/* Los filtros, en su propio bloque arriba de las variantes: el ancla
          `#variantes` cae acá, así al elegir uno se siguen viendo los filtros. */}
      {filtros.length > 0 && (
        <section
          id="variantes"
          aria-label="Filtros de variantes"
          className="scroll-mt-4 rounded-lg border border-stone-300 bg-stone-50"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-4 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-700">
              Filtros de variantes
            </h2>
            <span className="text-xs text-stone-500">
              {hayFiltro
                ? `Mostrando ${numero(filtradas.length)} de ${numero(variantes.length)}`
                : `${numero(variantes.length)} variantes`}
            </span>
            {hayFiltro && (
              <Link
                href={`/panel/catalogo/${productoId}#variantes`}
                scroll={false}
                className="ml-auto text-xs text-stone-500 underline underline-offset-2 hover:text-stone-900"
              >
                Quitar filtros
              </Link>
            )}
          </div>
          <div className="space-y-2 px-4 py-3">
            {filtros.map((f) => (
              <div key={f.clave} className="flex flex-wrap items-center gap-1.5">
                <span className="w-28 shrink-0 text-xs capitalize text-stone-500">{f.titulo}</span>
                {[{ valor: '', etiqueta: 'Todas' }, ...f.opciones].map((o) => {
                  const activo = elegidos[f.clave] === o.valor
                  return (
                    <Link
                      key={o.valor || 'todas'}
                      href={conFiltro(f.clave, o.valor)}
                      scroll={false}
                      aria-current={activo ? 'true' : undefined}
                      className={[
                        'rounded-full border px-2.5 py-0.5 text-xs transition',
                        activo
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400',
                      ].join(' ')}
                    >
                      {o.etiqueta}
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      {conPrecio.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Precios</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              El precio que ponés en un nivel lo toma todo lo de abajo. Una variante puede
              tener el suyo.
            </p>
          </div>
          <PreciosArbol
            nombre={producto.nombre}
            atributos={atributos}
            variantes={conPrecio}
            margenMinimo={margenMinimo}
          />
        </section>
      )}

      {conCosto.some((v) => !v.esArmado) && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Costos</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Lo que te cuesta a vos cada unidad. El costo que ponés en un nivel lo toma todo lo
              de abajo, menos los armados. Los precios no cambian.
            </p>
          </div>
          <CostosArbol
            nombre={producto.nombre}
            atributos={atributos}
            variantes={conCosto}
            dolarHoy={dolar?.venta ?? null}
          />
        </section>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Variantes</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Cada variante es un SKU con su propio stock y — si es armada — su receta.
          </p>
        </div>

        {variantes.length === 0 ? (
          <p className="py-8 text-center text-sm text-stone-400">
            Todavía no tiene variantes.
          </p>
        ) : filtradas.length === 0 ? (
          <p className="py-8 text-center text-sm text-stone-400">
            Ninguna variante tiene esa combinación.
          </p>
        ) : (
          <div>
            {/* Con otro filtro el árbol arranca de nuevo, abierto. */}
            <Arbol key={JSON.stringify(elegidos)}>
              {raiz.hijos.length > 0 ? raiz.hijos.map(rama) : raiz.variantes.map(renglon)}
            </Arbol>
          </div>
        )}
      </section>

      <section id="agregar" className="scroll-mt-4 rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Agregar una variante</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Si su nivel ya tiene un precio o un costo, entra con ésos.
          </p>
        </div>
        <div className="px-4 py-4">
          <FormVariante
            key={JSON.stringify([atributos, iniciales])}
            ordenSku={ordenSku}
            existentes={existentes}
            iniciales={iniciales}
            productoId={productoId}
            skuBase={producto.sku_base}
            atributos={atributos}
          />
        </div>
      </section>
    </div>
  )
}
