import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero } from '@/lib/format'
import { ordenarPor } from '@/lib/orden'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { caminoHasta, hijasDe, ramaDe, type NodoCategoria } from '@/lib/categorias'
import { paraBuscar } from '@/lib/buscar'

export const metadata = { title: 'Catálogo' }

type FilaCatalogo = {
  variante_id: number
  sku: string
  nombre_corto: string | null
  activo: boolean
  clase: 'insumo' | 'armado' | 'simple'
  producto_id: number
  sku_base: string
  producto: string
  publicado: boolean
  producto_activo: boolean
  categoria: string | null
  stock_total: number
  insumos_en_receta: number
  escalas_de_precio: number
  precio_unidad: number | null
}

/** Los atributos que se ofrecen como filtro en la lista general, en minúscula. */
const ATRIBUTOS_EN_LISTA = ['capacidad']

const COLOR_CLASE: Record<string, string> = {
  insumo: 'bg-stone-100 text-stone-600',
  armado: 'bg-indigo-50 text-indigo-700',
  simple: 'bg-emerald-50 text-emerald-700',
}

export default async function Catalogo({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin()
  const sp = await searchParams
  const leer = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '')
  const q = leer('q')
  const clase = leer('clase')
  const con = leer('con')
  const cat = Number(leer('cat')) || null

  const supabase = await createClient()
  const [catalogoRes, pendientesRes, variantesRes, productosRes, categoriasRes, ocultasRes] = await Promise.all([
    supabase.from('v_catalogo_admin').select('*').order('sku_base').order('sku'),
    supabase.from('v_catalogo_pendientes').select('variante_id, falta'),
    // Para los filtros: los atributos de cada variante y la categoría del
    // producto. La subcategoría propia de la variante no: es para ordenar la
    // vidriera y dice lo mismo que los atributos.
    supabase.from('variantes').select('id, atributos'),
    supabase.from('productos').select('id, categoria_id'),
    supabase.from('categorias').select('id, nombre, slug, padre_id, orden').eq('activo', true),
    // Si la columna todavía no existe (supabase/publicar-por-variante.sql),
    // falla sola y ninguna sale como oculta.
    supabase.from('variantes').select('id').eq('publicada', false),
  ])

  if (catalogoRes.error) console.error('[catalogo]', catalogoRes.error.message)

  const ocultas = new Set(((ocultasRes.data ?? []) as { id: number }[]).map((x) => Number(x.id)))

  // Lo que está en cero se va al fondo, acá y adentro de cada producto: la
  // lista completa hace falta —de acá se edita y se archiva— pero lo que no hay
  // no tiene por qué encabezarla.
  const todas = ordenarPor(
    (catalogoRes.data ?? []) as FilaCatalogo[],
    (f) => (Number(f.stock_total) > 0 ? 0 : 1),
    (f) => f.producto,
    (f) => f.sku,
  )
  const faltas = new Map(
    ((pendientesRes.data ?? []) as { variante_id: number; falta: string }[]).map((x) => [
      Number(x.variante_id),
      x.falta,
    ]),
  )

  // ---------------------------------------------------------------- filtros -
  // Por la categoría del PRODUCTO, en cascada (una fila por nivel), y por
  // atributo. Las subcategorías que afinan cada variante (Facetado, 5 ml…)
  // quedan afuera: son para la vidriera y repiten lo que dicen los atributos. Los atributos se ofrecen según lo que queda después de los
  // otros filtros: entrar a Linea Color muestra sus colores y tamaños, no la
  // lista de todos los atributos del catálogo mezclados.
  const categorias = (categoriasRes.data ?? []) as NodoCategoria[]
  const catDeProducto = new Map(
    ((productosRes.data ?? []) as { id: number; categoria_id: number | null }[]).map((x) => [
      Number(x.id),
      x.categoria_id == null ? null : Number(x.categoria_id),
    ]),
  )
  const extra = new Map(
    (
      (variantesRes.data ?? []) as {
        id: number
        atributos: Record<string, string> | null
      }[]
    ).map((x) => [Number(x.id), x]),
  )
  const catDe = (f: FilaCatalogo) => catDeProducto.get(Number(f.producto_id)) ?? null
  // Los nombres de atributo se comparan en minúscula: "Color" y "color" son
  // el mismo filtro aunque dos productos los hayan escrito distinto.
  const atributosDe = (f: FilaCatalogo) => {
    const m = new Map<string, string>()
    for (const [k, v] of Object.entries(extra.get(Number(f.variante_id))?.atributos ?? {})) {
      const nombre = k.trim().toLowerCase()
      const valor = String(v ?? '').trim()
      if (nombre && valor) m.set(nombre, valor)
    }
    return m
  }

  const PREFIJO = 'a.'
  // Recién con una categoría elegida: sin eso se mezclan los ml de las jeringas
  // y los decants con los cm de las bolsas. Sin categoría, el de la URL se ignora.
  const elegidosAtributo = (cat ? Object.entries(sp) : [])
    .filter(([k, v]) => k.startsWith(PREFIJO) && typeof v === 'string' && v)
    .map(([k, v]) => [k.slice(PREFIJO.length), v as string] as const)
    .filter(([k]) => ATRIBUTOS_EN_LISTA.includes(k))

  const dentroDeCat = cat ? new Set(ramaDe(categorias, cat)) : null

  const busqueda = paraBuscar(q)
  // Todo menos los atributos: sobre esto se calculan las opciones de atributo.
  const antesDeAtributos = todas.filter((f) => {
    if (clase && f.clase !== clase) return false
    if (con && Number(f.stock_total) <= 0) return false
    if (dentroDeCat) {
      const c = catDe(f)
      if (c == null || !dentroDeCat.has(c)) return false
    }
    if (!busqueda) return true
    return (
      paraBuscar(f.sku).includes(busqueda) ||
      paraBuscar(f.producto).includes(busqueda) ||
      paraBuscar(f.nombre_corto).includes(busqueda)
    )
  })
  const filas = antesDeAtributos.filter((f) => {
    if (elegidosAtributo.length === 0) return true
    const a = atributosDe(f)
    return elegidosAtributo.every(([k, v]) => a.get(k) === v)
  })

  // Las opciones de cada atributo, con lo que queda filtrado por los DEMÁS
  // atributos: elegir "10 ml" achica los colores a los que hay en 10 ml.
  // En la lista general sólo la capacidad: con todos los atributos de todos
  // los productos juntos (colores, tapas, terminaciones) se hacía confuso. El
  // detalle por atributo está en la ficha de cada producto.
  const nombresAtributo = ATRIBUTOS_EN_LISTA.filter(
    (n) => cat && antesDeAtributos.some((f) => atributosDe(f).has(n)),
  )
  const filtrosAtributo = nombresAtributo
    .map((nombre) => {
      const base = antesDeAtributos.filter((f) => {
        const a = atributosDe(f)
        return elegidosAtributo.every(([k, v]) => k === nombre || a.get(k) === v)
      })
      const valores = [
        ...new Set(base.map((f) => atributosDe(f).get(nombre)).filter((x): x is string => !!x)),
      ].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
      const elegido = elegidosAtributo.find(([k]) => k === nombre)?.[1] ?? ''
      return { nombre, valores, elegido }
    })
    // Uno con un solo valor no filtra nada, salvo que ya esté elegido (para
    // poder sacarlo).
    .filter((x) => x.valores.length > 1 || x.elegido)

  // La cascada de categorías: las raíces, y debajo las hijas de cada elegida.
  // Sólo las que tienen algo adentro con los demás filtros puestos.
  const usadas = new Set(
    todas
      .filter((f) => (!clase || f.clase === clase) && (!con || Number(f.stock_total) > 0))
      .map(catDe)
      .filter((c): c is number => c != null)
      .flatMap((c) => caminoHasta(categorias, c).map((x) => x.id)),
  )
  const camino = cat ? caminoHasta(categorias, cat) : []
  const nivelesCategoria = [null, ...camino.map((c) => c.id)]
    .map((padre, i) => ({
      elegido: camino[i]?.id ?? null,
      padre,
      opciones: hijasDe(categorias, padre).filter((c) => usadas.has(c.id)),
    }))
    .filter((n) => n.opciones.length > 0)

  // Agrupamos por producto para que se lea como un catálogo y no como una lista
  const productos = [...new Map(filas.map((f) => [f.producto_id, f])).values()]

  const enCero = todas.filter((f) => Number(f.stock_total) <= 0).length

  // Todos los filtros que hay en la URL, para que cambiar uno no borre los otros.
  const actuales: Record<string, string> = {
    clase,
    con,
    cat: cat ? String(cat) : '',
    ...Object.fromEntries(elegidosAtributo.map(([k, v]) => [PREFIJO + k, v])),
  }
  const filtro = (cambios: Record<string, string>) => {
    const p = new URLSearchParams()
    if (q) p.set('q', q)
    for (const [k, v] of Object.entries({ ...actuales, ...cambios })) if (v) p.set(k, v)
    const s = p.toString()
    return `/panel/catalogo${s ? `?${s}` : ''}`
  }
  // Al cambiar de categoría los atributos elegidos dejan de tener sentido.
  const sinAtributos = Object.fromEntries(elegidosAtributo.map(([k]) => [PREFIJO + k, '']))
  const hayFiltros = !!cat || elegidosAtributo.length > 0
  const chip = (activo: boolean) =>
    [
      'rounded-full border px-2.5 py-0.5 text-xs transition',
      activo
        ? 'border-stone-900 bg-stone-900 text-white'
        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400',
    ].join(' ')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Catálogo</h1>
          <p className="mt-1 text-sm text-stone-500">
            {numero(todas.length)} variantes en{' '}
            {numero(new Set(todas.map((f) => f.producto_id)).size)} productos
            {enCero > 0 && `, ${numero(enCero)} sin stock`}.
          </p>
        </div>
        <Link
          href="/panel/catalogo/nuevo"
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
        >
          Nuevo producto
        </Link>
        <Link
          href="/panel/catalogo/categorias"
          className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50"
        >
          Categorías
        </Link>
      </div>

      {faltas.size > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Hay {numero(faltas.size)}{' '}
          {faltas.size === 1 ? 'variante que no se puede vender' : 'variantes que no se pueden vender'} todavía.
          Están marcadas abajo.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3">
        <BuscadorEnVivo
          valorInicial={q ?? ''}
          placeholder="Buscar por nombre o SKU…"
          conservar={actuales}
        />
        <div className="flex gap-1">
          {[
            { v: '', l: 'Todo' },
            { v: 'simple', l: 'Simples' },
            { v: 'armado', l: 'Armados' },
            { v: 'insumo', l: 'Insumos' },
          ].map((x) => (
            <Link
              key={x.v}
              href={filtro({ clase: x.v })}
              className={[
                'rounded-md px-2.5 py-1.5 text-sm',
                clase === x.v ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
              ].join(' ')}
            >
              {x.l}
            </Link>
          ))}
          <Link
            href={filtro({ con: con ? '' : '1' })}
            className={[
              'rounded-md px-2.5 py-1.5 text-sm',
              con ? 'bg-emerald-700 text-white' : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            Con stock
          </Link>
        </div>
      </div>

      {(nivelesCategoria.length > 0 || filtrosAtributo.length > 0) && (
        <section
          aria-label="Filtros"
          className="rounded-lg border border-stone-300 bg-stone-50"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-4 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-700">
              Filtros
            </h2>
            <span className="text-xs text-stone-500">
              {numero(filas.length)} {filas.length === 1 ? 'variante' : 'variantes'} en{' '}
              {numero(productos.length)} {productos.length === 1 ? 'producto' : 'productos'}
            </span>
            {hayFiltros && (
              <Link
                href={filtro({ cat: '', ...sinAtributos })}
                scroll={false}
                className="ml-auto text-xs text-stone-500 underline underline-offset-2 hover:text-stone-900"
              >
                Quitar filtros
              </Link>
            )}
          </div>
          <div className="space-y-2 px-4 py-3">
            {nivelesCategoria.map((n, i) => (
              <div key={n.padre ?? 'raiz'} className="flex flex-wrap items-center gap-1.5">
                <span className="w-28 shrink-0 text-xs text-stone-500">
                  {i === 0 ? 'Categoría' : 'Subcategoría'}
                </span>
                <Link
                  href={filtro({ cat: n.padre ? String(n.padre) : '', ...sinAtributos })}
                  scroll={false}
                  className={chip(n.elegido === null)}
                >
                  Todas
                </Link>
                {n.opciones.map((c) => (
                  <Link
                    key={c.id}
                    href={filtro({ cat: String(c.id), ...sinAtributos })}
                    scroll={false}
                    className={chip(n.elegido === c.id)}
                  >
                    {c.nombre}
                  </Link>
                ))}
              </div>
            ))}
            {filtrosAtributo.map((a) => (
              <div key={a.nombre} className="flex flex-wrap items-center gap-1.5">
                <span className="w-28 shrink-0 text-xs capitalize text-stone-500">{a.nombre}</span>
                <Link
                  href={filtro({ [PREFIJO + a.nombre]: '' })}
                  scroll={false}
                  className={chip(!a.elegido)}
                >
                  Todas
                </Link>
                {a.valores.map((v) => (
                  <Link
                    key={v}
                    href={filtro({ [PREFIJO + a.nombre]: v })}
                    scroll={false}
                    className={chip(a.elegido === v)}
                  >
                    {v}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {productos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          {todas.length === 0
            ? 'Todavía no cargaste ningún producto.'
            : con
              ? 'Ningún producto con stock coincide con la búsqueda.'
              : 'Ningún producto coincide con la búsqueda.'}
        </p>
      ) : (
        <div className="space-y-4">
          {productos.map((p) => {
            const suyas = filas.filter((f) => f.producto_id === p.producto_id)
            return (
              <section
                key={p.producto_id}
                className="overflow-hidden rounded-lg border border-stone-200 bg-white"
              >
                <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-3">
                  <Link
                    href={`/panel/catalogo/${p.producto_id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {p.producto}
                  </Link>
                  <span className="text-xs text-stone-400">{p.sku_base}</span>
                  {p.categoria && (
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                      {p.categoria}
                    </span>
                  )}
                  {!p.publicado && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                      sin publicar
                    </span>
                  )}
                  <Link
                    href={`/panel/catalogo/${p.producto_id}`}
                    className="ml-auto text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
                  >
                    Editar
                  </Link>
                </div>

                {/* Ancho fijo: si no, cada producto arma su propia grilla y las
                    columnas bailan de sección en sección. */}
                <div className="overflow-x-auto">
                  <table className="w-full table-fixed text-sm">
                    <colgroup>
                      <col />
                      <col className="w-24" />
                      <col className="w-24" />
                      <col className="w-28" />
                      <col className="w-56" />
                    </colgroup>
                    <tbody className="divide-y divide-stone-100">
                      {suyas.map((v) => {
                        const falta = faltas.get(Number(v.variante_id))
                        return (
                          <tr key={v.variante_id} className={!v.activo ? 'text-stone-400' : undefined}>
                            <td className="py-2 pl-4 pr-2">
                              <span className={!v.activo ? 'line-through' : undefined}>
                                {v.nombre_corto ?? v.sku}
                              </span>
                              <span className="ml-2 text-xs text-stone-400">{v.sku}</span>
                              {v.activo && v.clase !== 'insumo' && ocultas.has(Number(v.variante_id)) && (
                                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                                  oculta
                                </span>
                              )}
                              {!v.activo && (
                                <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs">
                                  archivada
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs ${COLOR_CLASE[v.clase]}`}
                              >
                                {v.clase}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                              {numero(Number(v.stock_total))} u
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {v.clase === 'insumo'
                                ? <span className="text-stone-300">—</span>
                                : v.precio_unidad != null
                                  ? pesos(Number(v.precio_unidad))
                                  : <span className="text-stone-300">sin precio</span>}
                            </td>
                            <td className="py-2 pl-2 pr-4 text-right">
                              {falta && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
                                  {falta}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
