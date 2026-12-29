import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero, pesosCosto, dolares, fecha } from '@/lib/format'
import { obtenerDolar, obtenerMargenMinimo, costosEnDolares } from '@/lib/dolar'
import { BarraDolar } from '@/components/precios/barra-dolar'
import { ordenarPor } from '@/lib/orden'
import { listaAtributos } from '@/lib/catalogo'
import { PreciosArbol } from '@/components/precios/precios-arbol'
import { PreciosPaquetes } from '@/components/precios/precios-paquetes'
import { CostosArbol } from '@/components/precios/costos-arbol'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { paraBuscar } from '@/lib/buscar'
import { FiltrosProductos } from '@/components/filtros-productos'
import { paquetesPorSku } from '@/lib/unidades-panel'
import { esGranel, type Unidad } from '@/lib/unidades'
import { cargarDatosFiltro, filtrarProductos, filtroEnUrl, leerFiltro } from '@/lib/filtro-productos'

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
  searchParams: Promise<{ q?: string; margen?: string; ver?: string; cat?: string; cap?: string }>
}) {
  await requireAdmin()
  const sp = await searchParams
  const { q = '', margen, ver } = sp
  const verCostos = ver === 'costos'
  const soloBajos = margen === 'bajo'
  const supabase = await createClient()

  // El dólar primero: si es el primer ingreso del día, lo trae y revisa los
  // márgenes antes de leerlos.
  const dolar = await obtenerDolar()

  const [preciosRes, catalogoRes, margenRes, costos, margenMinimo, variantesRes, productosRes, datosFiltro, paquetes] = await Promise.all([
    supabase.from('v_precios_vigentes').select('*').order('sku').order('cantidad_desde'),
    supabase
      .from('v_catalogo_admin')
      .select('variante_id, sku, nombre_corto, producto, producto_id, clase, escalas_de_precio')
      .neq('clase', 'insumo')
      .eq('activo', true),
    supabase.from('v_margen_hoy').select('sku, cantidad_desde, costo_hoy, margen_hoy_pct'),
    costosEnDolares(),
    obtenerMargenMinimo(),
    supabase
      .from('variantes')
      .select('id, sku, nombre_corto, producto_id, atributos, unidad, costo_actual, es_compuesto, activo'),
    supabase.from('productos').select('id, nombre, atributo_variante'),
    cargarDatosFiltro(supabase),
    paquetesPorSku(supabase),
  ])

  if (preciosRes.error) console.error('[precios]', preciosRes.error.message)

  // El orden lo pone la aplicación: alfabéticamente "10 ml" iría antes que
  // "5 ml", que es lo que confundía en el listado.
  const filas = ordenarPor(
    // Lo que se vende en paquetes no usa escalones: si le quedó alguno de
    // cuando iba por unidad, mostrarlo sería mostrar un precio que no se cobra.
    ((preciosRes.data ?? []) as FilaPrecio[]).filter((f) => !paquetes[f.sku]),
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

  const noTienePrecio = (c: { sku: string; escalas_de_precio: number }) =>
    !paquetes[c.sku] && Number(c.escalas_de_precio) === 0

  // El buscador filtra acá y no en la consulta: con menos de 50 SKUs traer
  // todo y filtrar en memoria es más simple, y así busca por nombre corto, por
  // nombre de producto y por SKU con la misma caja.
  const busqueda = paraBuscar(q)
  const coincide = (t: { sku: string; producto: string; nombre_corto: string | null }) =>
    !busqueda ||
    paraBuscar(t.sku).includes(busqueda) ||
    paraBuscar(t.producto).includes(busqueda) ||
    paraBuscar(t.nombre_corto).includes(busqueda)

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

  /** El margen de cada paquete: su precio contra el costo de lo que trae. */
  const margenesPaquetes = (sku: string) => {
    const costo = Number(costoPorSku.get(sku)?.costo_hoy ?? 0)
    return costo > 0
      ? (paquetes[sku] ?? []).map((x) => (x.precio / (x.contenido * costo) - 1) * 100)
      : []
  }

  /** El margen más bajo de un SKU (escalas o paquetes), con el costo de hoy. */
  const minimoHoy = (sku: string) => {
    if (paquetes[sku]) {
      const ms = margenesPaquetes(sku)
      return ms.length ? Math.min(...ms) : null
    }
    const ms = filas
      .filter((f) => f.sku === sku)
      .map(margenHoy)
      .filter((m): m is number => m != null)
    return ms.length ? Math.min(...ms) : null
  }

  const conPaquetes = catalogo.filter((c) => paquetes[c.sku]).map((c) => c.sku)
  const skusBajos = [...new Set([...filas.map((f) => f.sku), ...conPaquetes])].filter((sku) => {
    const m = minimoHoy(sku)
    return m != null && m < margenMinimo
  })

  const variantes = (variantesRes.data ?? []) as {
    id: number
    sku: string
    nombre_corto: string | null
    producto_id: number
    atributos: Record<string, string> | null
    unidad: string | null
    costo_actual: number | null
    es_compuesto: boolean
    activo: boolean
  }[]
  const productos = (productosRes.data ?? []) as {
    id: number
    nombre: string
    atributo_variante: string | null
  }[]

  // El filtro rápido, sobre lo que lista cada solapa. En Costos entran también
  // los insumos, y no los productos que son todo armado: no se les carga costo.
  const conCosto = new Set(
    variantes.filter((v) => v.activo && !v.es_compuesto).map((v) => Number(v.producto_id)),
  )
  const nombreDe = new Map(productos.map((p) => [Number(p.id), p.nombre]))
  const rapido = filtrarProductos({
    datos: datosFiltro,
    filas: verCostos
      ? variantes
          .filter((v) => v.activo && conCosto.has(Number(v.producto_id)))
          .map((v) => ({
            id: Number(v.id),
            sku: v.sku,
            nombre_corto: v.nombre_corto,
            producto: nombreDe.get(Number(v.producto_id)) ?? '',
          }))
      : catalogo
          .filter(
            (c) =>
              !soloBajos || skusBajos.includes(c.sku) || noTienePrecio(c),
          )
          .map((c) => ({
            id: Number(c.variante_id),
            sku: c.sku,
            nombre_corto: c.nombre_corto,
            producto: c.producto,
          })),
    idDe: (f) => f.id,
    coincide,
    ...leerFiltro(sp),
  })
  const skusRapido = new Set(rapido.filas.map((f) => f.sku))
  const pasa = (t: { sku: string; producto: string; nombre_corto: string | null }) =>
    rapido.cat ? skusRapido.has(t.sku) : coincide(t)

  const visibles = filas
    .filter(pasa)
    .filter((f) => !soloBajos || skusBajos.includes(f.sku))
  const sinPrecio = catalogo.filter(noTienePrecio).filter(pasa)
  const porSku = [...new Set(visibles.map((f) => f.sku))]

  // Un árbol por producto. Se busca y se filtra por PRODUCTO: si una variante
  // coincide va el producto entero, porque un nivel a medias mentiría sobre a
  // cuántas les cambia el precio.
  const extra = new Map(variantes.map((v) => [Number(v.id), v]))
  const ordenDe = new Map(productos.map((p) => [Number(p.id), listaAtributos(p.atributo_variante)]))
  const escalasDe = new Map<string, { desde: number; precio: number }[]>()
  for (const f of filas) {
    const e = { desde: Number(f.cantidad_desde), precio: Number(f.precio_unitario) }
    const ya = escalasDe.get(f.sku)
    if (ya) ya.push(e)
    else escalasDe.set(f.sku, [e])
  }
  const porUnidad = ordenarPor(
    // Lo que va por peso tiene su precio en el paquete: está aparte, abajo.
    catalogo.filter((c) => (extra.get(Number(c.variante_id))?.unidad ?? 'unidad') === 'unidad'),
    (c) => c.producto,
    (c) => c.sku,
  )
  const mostrados = new Set(
    porUnidad
      .filter((c) => pasa(c) && (!soloBajos || skusBajos.includes(c.sku)))
      .map((c) => Number(c.producto_id)),
  )
  const arboles = [...mostrados].map((id) => {
    const suyas = porUnidad.filter((c) => Number(c.producto_id) === id)
    return {
      id,
      nombre: suyas[0].producto,
      variantes: suyas.map((c) => {
        const v = extra.get(Number(c.variante_id))
        return {
          id: Number(c.variante_id),
          sku: c.sku,
          nombre: c.nombre_corto ?? c.sku,
          atributos: v?.atributos ?? null,
          escalas: escalasDe.get(c.sku) ?? [],
          costo: costoPorSku.get(c.sku)?.costo_hoy ?? Number(v?.costo_actual ?? 0),
        }
      }),
    }
  })

  // Lo que va por peso o volumen: el precio es el de cada paquete.
  const porPeso = ordenarPor(
    catalogo.filter(
      (c) =>
        esGranel(extra.get(Number(c.variante_id))?.unidad) &&
        pasa(c) &&
        (!soloBajos || skusBajos.includes(c.sku)),
    ),
    (c) => c.producto,
    (c) => c.sku,
  ).map((c) => {
    const v = extra.get(Number(c.variante_id))
    return {
      id: Number(c.variante_id),
      productoId: Number(c.producto_id),
      sku: c.sku,
      nombre: c.nombre_corto ?? c.producto,
      unidad: v?.unidad as Unidad,
      costo: Number(costoPorSku.get(c.sku)?.costo_hoy ?? v?.costo_actual ?? 0),
      paquetes: paquetes[c.sku] ?? [],
    }
  })

  // Los costos: también los insumos, que en Precios no están. Un producto con todo armado no tiene ningún costo para cargar.
  const arbolesCosto = !verCostos
    ? []
    : ordenarPor(productos, (p) => p.nombre).flatMap((p) => {
        const suyas = ordenarPor(
          variantes.filter((v) => v.activo && Number(v.producto_id) === Number(p.id)),
          (v) => v.sku,
        )
        if (
          suyas.every((v) => v.es_compuesto) ||
          !suyas.some((v) => pasa({ sku: v.sku, producto: p.nombre, nombre_corto: v.nombre_corto }))
        ) {
          return []
        }
        return [
          {
            id: Number(p.id),
            nombre: p.nombre,
            variantes: suyas.map((v) => {
              const c = costos.get(Number(v.id))
              return {
                id: Number(v.id),
                sku: v.sku,
                nombre: v.nombre_corto ?? v.sku,
                atributos: v.atributos,
                unidad: v.unidad ?? 'unidad',
                esArmado: v.es_compuesto,
                costoUsd: c?.costo_usd ?? null,
                costoPesos: c?.costo_hoy ?? Number(v.costo_actual ?? 0),
              }
            }),
          },
        ]
      })
  // Cambiar una cosa no borra las otras.
  const actuales = {
    ver: verCostos ? 'costos' : '',
    margen: soloBajos ? 'bajo' : '',
    ...filtroEnUrl(rapido),
  }
  const enlace = (cambios: Record<string, string>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ q, ...actuales, ...cambios })) if (v) p.set(k, v)
    const t = p.toString()
    return `/panel/precios${t ? `?${t}` : ''}`
  }

  /*
   * El margen se mide sobre el COSTO: con $81,30 de costo y $478 de venta da
   * 487,9%, que es como se piensa al poner el precio. El otro modo de contarlo
   * —sobre la venta, 83%— es el que usan los reportes, porque es el que
   * después tiene que cubrir los gastos fijos.
   *
   * El costo que manda es el de HOY: dólares × dólar del día. El de entrada
   * (lo que costó en pesos cuando llegó) se muestra al lado para comparar.
   */
  const encontrados = verCostos
    ? arbolesCosto.length
    : new Set([...porSku, ...porPeso.map((x) => x.sku)]).size
  const pct = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Precios</h1>
        <p className="mt-1 text-sm text-stone-500">
          Precio de venta por rangos de cantidad. El margen va medido sobre el
          costo: 100% es venderlo al doble de lo que salió. El precio que ponés en
          un nivel lo toma todo lo de abajo.
        </p>
      </div>

      <BarraDolar
        venta={dolar?.venta ?? null}
        fechaTexto={dolar ? fecha(`${dolar.fecha}T12:00:00`) : null}
        fuente={dolar?.fuente ?? null}
        margenMinimo={margenMinimo}
      />

      <nav aria-label="Qué ver" className="flex w-fit rounded-md border border-stone-300 bg-white p-0.5 text-sm">
        {[
          { texto: 'Precios', href: enlace({ ver: '', margen: '' }), activo: !verCostos },
          { texto: 'Costos', href: enlace({ ver: 'costos', margen: '' }), activo: verCostos },
        ].map((x) => (
          <Link
            key={x.texto}
            href={x.href}
            aria-current={x.activo ? 'page' : undefined}
            className={[
              'rounded px-3 py-1',
              x.activo ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
            ].join(' ')}
          >
            {x.texto}
          </Link>
        ))}
      </nav>

      {!verCostos && (skusBajos.length > 0 || soloBajos) && (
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
                costo de hoy. Los precios no se cambiaron: remarcalos acá abajo si hace
                falta.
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
        <BuscadorEnVivo valorInicial={q ?? ''} placeholder="Buscar por nombre o SKU…"
          conservar={actuales}
        />
        {(busqueda || rapido.cat) && (
          <Link
            href={verCostos ? '/panel/precios?ver=costos' : '/panel/precios'}
            className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
          >
            Ver todos
          </Link>
        )}
        {(busqueda || rapido.cat) && (
          <span className="text-xs text-stone-500">
            {encontrados === 0
              ? 'ningún producto coincide'
              : `${numero(encontrados)} ${encontrados === 1 ? 'producto' : 'productos'}`}
          </span>
        )}
        <FiltrosProductos filtro={rapido} href={enlace} />
        {rapido.cap && (
          <p className="text-xs text-stone-500">
            {verCostos ? 'Los costos se cargan' : 'Los precios se cargan'} por producto: se muestran
            enteros los que tienen {rapido.cap}, con sus otras capacidades.
          </p>
        )}
      </div>

      {verCostos && (
        <>
          <p className="text-xs text-stone-500">
            El costo que ponés en un nivel lo toma todo lo de abajo, menos los armados: el de
            ellos sale de la receta. Los precios no cambian.
          </p>
          {arbolesCosto.map((a) => (
            <section key={a.id} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
              <CostosArbol
                nombre={a.nombre}
                atributos={ordenDe.get(a.id) ?? []}
                variantes={a.variantes}
                dolarHoy={dolar?.venta ?? null}
              />
            </section>
          ))}
          {arbolesCosto.length === 0 && (
            <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
              {rapido.cat
                ? 'Nada coincide con los filtros.'
                : busqueda
                  ? `Nada coincide con "${q.trim()}".`
                  : 'Todavía no hay productos.'}
            </p>
          )}
        </>
      )}

      {!verCostos && sinPrecio.length > 0 && (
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

      {!verCostos && arboles.map((a) => (
        <section key={a.id} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <PreciosArbol
            nombre={a.nombre}
            atributos={ordenDe.get(a.id) ?? []}
            variantes={a.variantes}
            margenMinimo={margenMinimo}
          />
        </section>
      ))}

      {!verCostos && porPeso.length > 0 && (
        <PreciosPaquetes variantes={porPeso} margenMinimo={margenMinimo} />
      )}

      {verCostos ? null : porSku.length === 0 ? (arboles.length > 0 || porPeso.length > 0 ? null : (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          {rapido.cat
            ? 'Nada coincide con los filtros.'
            : busqueda
            ? `Nada coincide con "${q.trim()}".`
            : 'Todavía no hay precios cargados.'}
        </p>
      )) : (
        <details open={soloBajos || undefined} className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
            Costo y margen, variante por variante
          </summary>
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
        </details>
      )}
    </div>
  )
}
