import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero, pesosCosto, dolares, fecha } from '@/lib/format'
import { obtenerDolar, obtenerMargenMinimo, costosEnDolares } from '@/lib/dolar'
import { BarraDolar } from '@/components/precios/barra-dolar'
import { ordenarPor } from '@/lib/orden'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'

export const metadata = { title: 'Precios' }

type FilaPrecio = {
  sku: string
  producto: string
  nombre_corto: string | null
  cantidad_desde: number
  cantidad_hasta: number | null
  precio_unitario: number
  costo_actual: number
  margen_sobre_costo_pct: number | null
  multiplicador: number | null
  ganancia_unitaria: number | null
}

export default async function Precios({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; margen?: string }>
}) {
  await requireAdmin()
  const { q = '', margen } = await searchParams
  const soloBajos = margen === 'bajo'
  const supabase = await createClient()

  // El dólar primero: si es el primer ingreso del día, lo trae y revisa los
  // márgenes antes de leerlos.
  const dolar = await obtenerDolar()

  const [preciosRes, catalogoRes, margenRes, costos, margenMinimo] = await Promise.all([
    supabase.from('v_precios_vigentes').select('*').order('sku').order('cantidad_desde'),
    supabase
      .from('v_catalogo_admin')
      .select('variante_id, sku, nombre_corto, producto, producto_id, clase, escalas_de_precio')
      .neq('clase', 'insumo')
      .eq('activo', true),
    supabase.from('v_margen_hoy').select('sku, cantidad_desde, costo_hoy, margen_hoy_pct'),
    costosEnDolares(),
    obtenerMargenMinimo(),
  ])

  if (preciosRes.error) console.error('[precios]', preciosRes.error.message)

  // El orden lo pone la aplicación: alfabéticamente "10 ml" iría antes que
  // "5 ml", que es lo que confundía en el listado.
  const filas = ordenarPor(
    (preciosRes.data ?? []) as FilaPrecio[],
    (f) => f.producto,
    (f) => f.sku,
    (f) => Number(f.cantidad_desde),
  )
  const catalogo = (catalogoRes.data ?? []) as {
    variante_id: number
    sku: string
    nombre_corto: string | null
    producto: string
    producto_id: number
    escalas_de_precio: number
  }[]

  // El buscador filtra acá y no en la consulta: con menos de 50 SKUs traer
  // todo y filtrar en memoria es más simple, y así busca por nombre corto, por
  // nombre de producto y por SKU con la misma caja.
  const busqueda = q.trim().toLowerCase()
  const coincide = (t: { sku: string; producto: string; nombre_corto: string | null }) =>
    !busqueda ||
    t.sku.toLowerCase().includes(busqueda) ||
    t.producto.toLowerCase().includes(busqueda) ||
    (t.nombre_corto ?? '').toLowerCase().includes(busqueda)

  // El margen con el costo de hoy, por escala. Si la vista todavía no existe
  // (falta correr la migración), se queda con el de entrada.
  const hoy = new Map(
    ((margenRes.data ?? []) as {
      sku: string
      cantidad_desde: number
      costo_hoy: number | null
      margen_hoy_pct: number | null
    }[]).map((m) => [`${m.sku}|${Number(m.cantidad_desde)}`, m]),
  )
  const costoPorSku = new Map([...costos.values()].map((c) => [c.sku, c]))
  const margenHoy = (f: FilaPrecio) => {
    const m = hoy.get(`${f.sku}|${Number(f.cantidad_desde)}`)
    if (!m) return f.margen_sobre_costo_pct == null ? null : Number(f.margen_sobre_costo_pct)
    return m.margen_hoy_pct == null ? null : Number(m.margen_hoy_pct)
  }
  const costoHoy = (f: FilaPrecio) => {
    const m = hoy.get(`${f.sku}|${Number(f.cantidad_desde)}`)
    return m?.costo_hoy != null ? Number(m.costo_hoy) : Number(f.costo_actual)
  }

  /** El margen más bajo de las escalas de un SKU, con el costo de hoy. */
  const minimoHoy = (sku: string) => {
    const ms = filas
      .filter((f) => f.sku === sku)
      .map(margenHoy)
      .filter((m): m is number => m != null)
    return ms.length ? Math.min(...ms) : null
  }

  const skusBajos = [...new Set(filas.map((f) => f.sku))].filter((sku) => {
    const m = minimoHoy(sku)
    return m != null && m < margenMinimo
  })

  const visibles = filas
    .filter(coincide)
    .filter((f) => !soloBajos || skusBajos.includes(f.sku))
  const sinPrecio = catalogo.filter((c) => Number(c.escalas_de_precio) === 0).filter(coincide)
  const porSku = [...new Set(visibles.map((f) => f.sku))]

  /*
   * El margen se mide sobre el COSTO: con $81,30 de costo y $478 de venta da
   * 487,9%, que es como se piensa al poner el precio. El otro modo de contarlo
   * —sobre la venta, 83%— es el que usan los reportes, porque es el que
   * después tiene que cubrir los gastos fijos.
   *
   * El costo que manda es el de HOY: dólares × dólar del día. El de entrada
   * (lo que costó en pesos cuando llegó) se muestra al lado para comparar.
   */
  const pct = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Precios</h1>
        <p className="mt-1 text-sm text-stone-500">
          Precio de venta por rangos de cantidad. El margen va medido sobre el
          costo: 100% es venderlo al doble de lo que salió. Se editan desde la
          ficha de cada producto.
        </p>
      </div>

      <BarraDolar
        venta={dolar?.venta ?? null}
        fechaTexto={dolar ? fecha(`${dolar.fecha}T12:00:00`) : null}
        fuente={dolar?.fuente ?? null}
        margenMinimo={margenMinimo}
      />

      {(skusBajos.length > 0 || soloBajos) && (
        <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            {skusBajos.length === 0 ? (
              'Ningún producto está por debajo del margen.'
            ) : (
              <>
                <strong className="font-medium">
                  {numero(skusBajos.length)}{' '}
                  {skusBajos.length === 1 ? 'producto' : 'productos'}
                </strong>{' '}
                no {skusBajos.length === 1 ? 'llega' : 'llegan'} al {pct(margenMinimo)}% con el
                costo de hoy. Los precios no se cambiaron: remarcalos desde la ficha si
                hace falta.
              </>
            )}
          </p>
          <Link
            href={soloBajos ? '/panel/precios' : '/panel/precios?margen=bajo'}
            className="underline underline-offset-4 hover:text-amber-950"
          >
            {soloBajos ? 'Ver todos' : 'Ver sólo esos'}
          </Link>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3">
        <BuscadorEnVivo valorInicial={q ?? ''} placeholder="Buscar por nombre o SKU…" />
        {busqueda && (
          <Link
            href="/panel/precios"
            className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
          >
            Ver todos
          </Link>
        )}
        {busqueda && (
          <span className="text-xs text-stone-500">
            {porSku.length === 0
              ? 'ningún producto coincide'
              : `${numero(porSku.length)} ${porSku.length === 1 ? 'producto' : 'productos'}`}
          </span>
        )}
      </div>

      {sinPrecio.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-medium text-amber-900">
            {numero(sinPrecio.length)}{' '}
            {sinPrecio.length === 1 ? 'variante sin precio' : 'variantes sin precio'}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {sinPrecio.map((c) => (
              <li key={c.variante_id}>
                <Link
                  href={`/panel/catalogo/${c.producto_id}`}
                  className="rounded-md border border-amber-300 bg-white px-2 py-1 text-xs text-amber-900 hover:bg-amber-100"
                >
                  {c.nombre_corto ?? c.sku} · {c.sku}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {porSku.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          {busqueda
            ? `Nada coincide con "${q.trim()}".`
            : 'Todavía no hay precios cargados.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                <th className="px-4 py-2 font-normal">Producto</th>
                <th className="px-4 py-2 font-normal">Rango</th>
                <th className="px-4 py-2 text-right font-normal">Precio</th>
                <th className="px-4 py-2 text-right font-normal">Costo hoy</th>
                <th className="px-4 py-2 text-right font-normal">Margen hoy</th>
                <th className="px-4 py-2 text-right font-normal">Ganancia por unidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {porSku.map((sku) => {
                const delSku = visibles.filter((f) => f.sku === sku)
                const min = minimoHoy(sku)
                const c = costoPorSku.get(sku)
                return delSku.map((f, i) => {
                  const mHoy = margenHoy(f)
                  const mEntrada =
                    f.margen_sobre_costo_pct == null ? null : Number(f.margen_sobre_costo_pct)
                  const cHoy = costoHoy(f)
                  const bajo = mHoy != null && mHoy < margenMinimo
                  return (
                    <tr key={`${sku}-${f.cantidad_desde}`}>
                      {i === 0 && (
                        <td rowSpan={delSku.length} className="px-4 py-2 align-top">
                          <span className="font-medium">{f.nombre_corto ?? f.producto}</span>
                          <span className="ml-2 text-xs text-stone-400">{sku}</span>
                          {min != null && min < margenMinimo && (
                            <span className="mt-1 block text-xs text-amber-600">
                              margen mínimo hoy {pct(min)}% — debajo del {pct(margenMinimo)}%
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-2 tabular-nums text-stone-600">
                        {numero(Number(f.cantidad_desde))}
                        {f.cantidad_hasta != null
                          ? `–${numero(Number(f.cantidad_hasta))}`
                          : ' y más'}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {pesos(Number(f.precio_unitario))}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-stone-500">
                        {cHoy > 0 ? (
                          <>
                            {pesosCosto(cHoy)}
                            {i === 0 && c && c.parte_usd > 0 && (
                              <span className="block text-xs text-stone-400">
                                {dolares(c.parte_usd)}
                                {c.parte_ars > 0 && ` + ${pesosCosto(c.parte_ars)}`}
                                {c.costo_entrada != null &&
                                  Math.abs(c.costo_entrada - cHoy) >= 0.01 &&
                                  ` · entró a ${pesosCosto(c.costo_entrada)}`}
                              </span>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className={[
                          'px-4 py-2 text-right tabular-nums',
                          mHoy == null
                            ? 'text-stone-300'
                            : bajo
                              ? 'text-amber-600'
                              : 'text-stone-600',
                        ].join(' ')}
                      >
                        {mHoy == null ? (
                          '—'
                        ) : (
                          <>
                            {pct(mHoy)}%
                            <span className="ml-2 text-xs text-stone-400">
                              ×{(1 + mHoy / 100).toLocaleString('es-AR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            {mEntrada != null && Math.abs(mEntrada - mHoy) >= 0.1 && (
                              <span className="block text-xs text-stone-400">
                                {mHoy < mEntrada ? '▼' : '▲'} al entrar {pct(mEntrada)}%
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-stone-500">
                        {cHoy > 0 ? pesosCosto(Number(f.precio_unitario) - cHoy) : '—'}
                      </td>
                    </tr>
                  )
                })
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
