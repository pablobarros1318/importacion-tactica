import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getSedeActiva } from '@/lib/sede'
import { numero, pesos, dolares } from '@/lib/format'
import { costosEnDolares } from '@/lib/dolar'
import { FilaStockDetalle, type FilaStock } from '@/components/stock/fila-stock'
import { FormCarga, type OpcionSku } from '@/components/stock/form-carga'
import { llevaPacks } from '@/lib/packs'
import { ordenarPor } from '@/lib/orden'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { paraBuscar } from '@/lib/buscar'
import { FiltrosProductos } from '@/components/filtros-productos'
import { cargarDatosFiltro, filtrarProductos, filtroEnUrl, leerFiltro } from '@/lib/filtro-productos'

export const metadata = { title: 'Stock' }

type FilaDisponibilidad = {
  sede_id: number
  variante_id: number
  sku: string
  producto: string
  nombre_corto: string | null
  es_compuesto: boolean
  armado_fisico: number
  reservado: number
  armado_disponible: number
  armable: number
  vendible: number
  insumo_limitante: string | null
}

export default async function Stock({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; clase?: string; bajo?: string; con?: string; cat?: string; cap?: string }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const { q = '', clase = '', bajo = '', con = '' } = sp
  const sede = await getSedeActiva()

  if (!sede) {
    return (
      <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
        No hay sedes cargadas.
      </p>
    )
  }

  const supabase = await createClient()
  const [dispRes, insumosRes, stockRes, catalogoRes, enDolares, datosFiltro] = await Promise.all([
    // Vendibles: trae armado, armable y reservado ya calculados
    supabase.from('v_disponibilidad').select('*').eq('sede_id', sede.id).order('sku'),
    // Los insumos no están en v_disponibilidad a propósito (no se venden)
    supabase
      .from('variantes')
      .select('id, sku, nombre_corto, es_insumo, es_compuesto, unidad, costo_actual, peso_gr, packs_armado, productos(nombre)')
      .eq('activo', true)
      .order('sku'),
    supabase
      .from('stock')
      .select('variante_id, cantidad, cantidad_reservada, stock_minimo, ubicacion, ultimo_conteo')
      .eq('sede_id', sede.id),
    supabase.from('v_catalogo_admin').select('sku, nombre_corto, producto').eq('activo', true),
    costosEnDolares(),
    cargarDatosFiltro(supabase),
  ])

  if (dispRes.error) console.error('[stock]', dispRes.error.message)

  const disp = ordenarPor(
    (dispRes.data ?? []) as FilaDisponibilidad[],
    (f) => f.producto ?? f.sku,
    (f) => f.sku,
  )
  const variantes = (insumosRes.data ?? []) as {
    id: number
    sku: string
    nombre_corto: string | null
    es_insumo: boolean
    es_compuesto: boolean
    costo_actual: number
    unidad: string | null
    peso_gr: number | null
    packs_armado: number[] | null
    productos: { nombre: string } | { nombre: string }[] | null
  }[]

  const porVariante = new Map(
    ((stockRes.data ?? []) as {
      variante_id: number
      cantidad: number
      cantidad_reservada: number
      stock_minimo: number
      ubicacion: string | null
      ultimo_conteo: string | null
    }[]).map((s) => [Number(s.variante_id), s]),
  )
  const dispPorVariante = new Map(disp.map((d) => [Number(d.variante_id), d]))

  const nombreProducto = (v: (typeof variantes)[number]) =>
    v.nombre_corto ??
    (Array.isArray(v.productos) ? v.productos[0]?.nombre : v.productos?.nombre) ??
    v.sku

  // Una fila por variante activa, tenga o no stock en esta sede: si no está en
  // la lista no se puede contar, y contar lo que hay en cero es justamente lo
  // que hace falta al arrancar.
  const filas: FilaStock[] = variantes.map((v) => {
    const s = porVariante.get(Number(v.id))
    const d = dispPorVariante.get(Number(v.id))
    return {
      variante_id: Number(v.id),
      sku: v.sku,
      producto: nombreProducto(v),
      unidad: v.unidad,
      clase: v.es_insumo ? 'insumo' : v.es_compuesto ? 'armado' : 'simple',
      fisico: Number(s?.cantidad ?? 0),
      reservado: Number(s?.cantidad_reservada ?? 0),
      disponible: Number(s?.cantidad ?? 0) - Number(s?.cantidad_reservada ?? 0),
      armable: Number(d?.armable ?? 0),
      vendible: Number(d?.vendible ?? Number(s?.cantidad ?? 0)),
      minimo: Number(s?.stock_minimo ?? 0),
      ubicacion: s?.ubicacion ?? null,
      ultimo_conteo: s?.ultimo_conteo ?? null,
      insumo_limitante: d?.insumo_limitante ?? null,
    }
  })

  const busqueda = paraBuscar(q)

  /**
   * Si de este SKU hay algo hoy.
   *
   * Se cuenta lo físico y también lo que se puede armar: un decant con cero
   * frascos armados pero cuarenta armables SÍ se puede entregar, y mandarlo al
   * fondo con los que no existen sería esconder mercadería que está.
   */
  const hayAlgo = (f: FilaStock) => f.fisico > 0 || f.vendible > 0

  // El orden lo pone acá y no la consulta: alfabéticamente FRA-10ML iría antes
  // que FRA-5ML, que es justo lo que se quería evitar. Y ahora lo que no hay se
  // va al fondo: la lista completa sigue estando —hace falta para contar y para
  // cargar lo que llegó— pero deja de tapar lo que sí se puede mover hoy.
  const enOrden = ordenarPor(
    filas,
    (f) => (hayAlgo(f) ? 0 : 1),
    // Entre los que hay algo, primero lo que está armado y en la estantería.
    (f) => (f.fisico > 0 ? 0 : 1),
    (f) => f.producto,
    (f) => f.sku,
  ).filter((f) => {
    if (clase && f.clase !== clase) return false
    if (bajo && !(f.minimo > 0 && f.fisico <= f.minimo)) return false
    return !con || hayAlgo(f)
  })
  const rapido = filtrarProductos({
    datos: datosFiltro,
    filas: enOrden,
    idDe: (f) => f.variante_id,
    coincide: (f) =>
      !busqueda ||
      paraBuscar(f.sku).includes(busqueda) ||
      paraBuscar(f.producto).includes(busqueda),
    ...leerFiltro(sp),
  })
  const visibles = rapido.filas

  const enCero = filas.filter((f) => !hayAlgo(f)).length

  const bajoMinimo = filas.filter((f) => f.minimo > 0 && f.fisico <= f.minimo)
  const sinNada = filas.every((f) => f.fisico === 0)
  // Valorizado con el costo de HOY (dólares × dólar del día), y cuánto de eso
  // está en dólares.
  const cantidadDe = (id: number) => Number(porVariante.get(id)?.cantidad ?? 0)
  const valorizado = variantes.reduce((a, v) => {
    const c = enDolares.get(Number(v.id))
    return a + cantidadDe(Number(v.id)) * (c?.costo_hoy ?? Number(v.costo_actual))
  }, 0)
  const valorizadoUsd = variantes.reduce(
    (a, v) => a + cantidadDe(Number(v.id)) * (enDolares.get(Number(v.id))?.parte_usd ?? 0),
    0,
  )

  const opciones: OpcionSku[] = (
    (catalogoRes.data ?? []) as { sku: string; nombre_corto: string | null; producto: string }[]
  ).map((c) => {
    // Cuánto hay hoy de ese SKU en esta sede: el formulario lo usa para
    // mostrar en cuánto va a quedar el total antes de confirmar.
    const v = variantes.find((x) => x.sku === c.sku)
    const cantidad = Number(porVariante.get(Number(v?.id ?? 0))?.cantidad ?? 0)
    return {
      sku: c.sku,
      nombre: c.nombre_corto ?? c.producto,
      tiene_stock: cantidad > 0,
      cantidad,
      medida: { unidad: v?.unidad, pesoGr: v?.peso_gr },
      // Los insumos no se cargan en packs
      packs: v && llevaPacks(v) ? (v.packs_armado ?? []).map(Number) : undefined,
    }
  })

  const filtro = (cambios: Record<string, string>) => {
    const p = new URLSearchParams()
    const base: Record<string, string> = {
      q,
      clase,
      bajo,
      con,
      ...filtroEnUrl(rapido),
      ...cambios,
    }
    Object.entries(base).forEach(([k, v]) => v && p.set(k, v))
    const s = p.toString()
    return `/panel/stock${s ? `?${s}` : ''}`
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Stock · {sede.nombre}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {numero(filas.filter((f) => f.fisico > 0).length)} de {numero(filas.length)} SKUs con
            stock acá
            {valorizado > 0 && ` · ${pesos(valorizado)} valorizado a hoy`}
            {valorizadoUsd > 0 && ` (${dolares(Math.round(valorizadoUsd))} en dólares)`}. La sede se
            cambia arriba a la derecha.
            {enCero > 0 && !con && (
              <>
                {' '}
                {numero(enCero)} en cero{' '}
                {enCero === 1 ? 'quedó' : 'quedaron'} al final de la lista;{' '}
                <Link href={filtro({ con: '1' })} className="underline underline-offset-4">
                  escondelos
                </Link>
                .
              </>
            )}
          </p>
        </div>
        <FormCarga
          sedeId={Number(sede.id)}
          sedeNombre={sede.nombre}
          opciones={opciones}
          abiertoInicial={sinNada}
        />
      </div>

      {bajoMinimo.length > 0 && !bajo && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {numero(bajoMinimo.length)}{' '}
          {bajoMinimo.length === 1
            ? 'producto está en el mínimo o por debajo'
            : 'productos están en el mínimo o por debajo'}
          .{' '}
          <Link href={filtro({ bajo: '1' })} className="underline underline-offset-4">
            Ver cuáles
          </Link>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3">
        <BuscadorEnVivo
          valorInicial={q ?? ''}
          placeholder="Buscar por nombre o SKU…"
          conservar={{ clase, bajo, con, ...filtroEnUrl(rapido) }}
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
          {/* Los dos filtros de stock conviven: prendidos juntos muestran lo
              que hay pero está por caerse, que es la lista con la que se sale a
              comprar. */}
          <Link
            href={filtro({ con: con ? '' : '1' })}
            className={[
              'rounded-md px-2.5 py-1.5 text-sm',
              con ? 'bg-emerald-700 text-white' : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            Con stock
          </Link>
          <Link
            href={filtro({ bajo: bajo ? '' : '1' })}
            className={[
              'rounded-md px-2.5 py-1.5 text-sm',
              bajo ? 'bg-amber-600 text-white' : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            Bajo mínimo
          </Link>
        </div>
        <FiltrosProductos filtro={rapido} href={filtro} />
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          {filas.length === 0
            ? 'Todavía no hay productos en el catálogo.'
            : 'Ningún producto coincide con el filtro.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col />
              <col className="w-24" />
              <col className="w-24" />
              <col className="w-24" />
              <col className="w-40" />
              <col className="w-24" />
              <col className="w-40" />
            </colgroup>
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                <th className="px-4 py-2 font-normal">Producto</th>
                <th className="px-2 py-2 font-normal">Clase</th>
                <th className="px-2 py-2 text-right font-normal">Hay</th>
                <th className="px-2 py-2 text-right font-normal">Reservado</th>
                <th className="px-2 py-2 text-right font-normal">Vendible</th>
                <th className="px-2 py-2 text-right font-normal">Mínimo</th>
                <th className="px-4 py-2 text-right font-normal" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {visibles.map((f) => (
                <FilaStockDetalle key={f.variante_id} fila={f} sedeId={Number(sede.id)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-stone-500">
        La lista arranca por lo que hay y termina en lo que está en cero.{' '}
        <strong>Con stock</strong> directamente esconde esos últimos.{' '}
        <strong>Hay</strong> es lo que está físicamente en {sede.nombre}.{' '}
        <strong>Vendible</strong> suma lo que está armado y libre más lo que se
        podría armar con los insumos que hay. Los insumos no se venden sueltos,
        por eso no llevan columna de vendible.
      </p>
    </div>
  )
}
