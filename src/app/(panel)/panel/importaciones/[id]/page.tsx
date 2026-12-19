import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin, getSedes } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, fecha, fechaHora, pesosCosto, dolares } from '@/lib/format'
import { obtenerDolar } from '@/lib/dolar'
import {
  FormImportacion,
  type Opcion,
  type Importacion,
} from '@/components/importaciones/form-importacion'
import { EditorItems, type OpcionSku, type Renglon } from '@/components/importaciones/editor-items'
import { FormRecepcion, type ItemRecepcion } from '@/components/importaciones/form-recepcion'
import { BotonEliminarImportacion } from '@/components/importaciones/boton-eliminar-importacion'
import { CorregirCostos, type CostoRecibido } from '@/components/importaciones/corregir-costos'
import {
  FacturasImportacion,
  type Factura,
} from '@/components/importaciones/facturas-importacion'

type ItemVista = {
  variante_id: number
  sku: string
  producto: string
  cantidad_pedida: number
  cantidad_recibida: number
  cantidad_rota_recepcion: number
  utiles: number
  costo_unitario_origen: number
  costo_unitario_ars: number | null
  costo_unitario_final: number | null
  pct_rotura: number | null
}

export default async function DetalleImportacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ nuevo?: string; recibida?: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const { nuevo, recibida: reciendRecibida } = await searchParams
  const impId = Number(id)
  if (!impId) notFound()

  const supabase = await createClient()
  const [impRes, vistaRes, itemsRes, sedes, catalogoRes, mermaRes, facturasRes] = await Promise.all([
    supabase.from('importaciones').select('*').eq('id', impId).maybeSingle(),
    supabase.from('v_importaciones').select('*').eq('id', impId).maybeSingle(),
    supabase.from('v_importacion_items').select('*').eq('importacion_id', impId).order('sku'),
    getSedes(),
    supabase.from('v_catalogo_admin').select('sku, nombre_corto, producto').eq('activo', true).order('sku'),
    supabase.from('v_merma_por_importacion').select('*').eq('importacion_id', impId).maybeSingle(),
    supabase
      .from('importacion_facturas')
      .select('id, nombre, descripcion, tipo, tamano, created_at, perfiles(nombre, apellido)')
      .eq('importacion_id', impId)
      .order('created_at', { ascending: false }),
  ])

  const imp = impRes.data as Importacion & { estado: string } | null
  if (!imp) notFound()

  const vista = vistaRes.data as {
    codigo: string
    estado: string
    transporte_texto: string | null
    mercaderia_ars: number
    total_ars: number
    sede_recepcion: string | null
    fecha_arribo: string | null
  } | null

  const items = (itemsRes.data ?? []) as ItemVista[]
  const merma = mermaRes.data as {
    rotas_al_recibir: number
    rotas_al_armar: number
    rotas_totales: number
    pct_rotura: number | null
  } | null

  const recibida = imp.estado === 'recibida'

  type FilaFactura = {
    id: number
    nombre: string
    descripcion: string | null
    tipo: string | null
    tamano: number | null
    created_at: string
    perfiles: { nombre: string; apellido: string | null } | null
  }
  // Si todavía no se corrió supabase/facturas-importacion.sql la consulta
  // falla y la lista sale vacía; al subir, el aviso dice qué falta.
  const facturas: Factura[] = ((facturasRes.data ?? []) as unknown as FilaFactura[]).map((f) => ({
    id: Number(f.id),
    nombre: f.nombre,
    descripcion: f.descripcion,
    tipo: f.tipo,
    tamano: f.tamano != null ? Number(f.tamano) : null,
    subida: fechaHora(f.created_at),
    quien: f.perfiles
      ? [f.perfiles.nombre, f.perfiles.apellido].filter(Boolean).join(' ')
      : null,
  }))

  // En dólares: lo que costó cada unidad al entrar, y cuánto es eso en pesos
  // con el dólar de hoy. Para un embarque en dólares el dólar de entrada es su
  // tipo de cambio; en otra moneda no hay forma de saberlo desde acá.
  const moneda = (imp.moneda_origen || 'USD').toUpperCase()
  const dolarEntrada =
    moneda === 'USD' && Number(imp.tipo_cambio) > 1 ? Number(imp.tipo_cambio) : null
  const dolar = await obtenerDolar()
  const precioDolar = (n: number) =>
    n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const opciones: OpcionSku[] = (
    (catalogoRes.data ?? []) as { sku: string; nombre_corto: string | null; producto: string }[]
  ).map((c) => ({ sku: c.sku, nombre: c.nombre_corto ?? c.producto }))

  const renglones: Renglon[] = items.map((i) => ({
    sku: i.sku,
    cantidad: String(Number(i.cantidad_pedida)),
    costo: String(Number(i.costo_unitario_origen)),
  }))

  const costosRecibidos: CostoRecibido[] = items.map((i) => ({
    sku: i.sku,
    producto: i.producto,
    costo: Number(i.costo_unitario_origen),
  }))

  const paraRecibir: ItemRecepcion[] = items.map((i) => ({
    sku: i.sku,
    producto: i.producto,
    cantidad_pedida: Number(i.cantidad_pedida),
  }))

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link
          href="/panel/importaciones"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver a importaciones
        </Link>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h1 className="text-xl font-semibold tracking-tight">{imp.codigo}</h1>
          {!recibida && <BotonEliminarImportacion id={impId} codigo={imp.codigo} />}
        </div>
        <p className="mt-1 text-sm text-stone-500">
          {vista?.transporte_texto ?? 'sin indicar cómo viaja'} ·{' '}
          {imp.estado.replace('_', ' ')} · costos en{' '}
          {moneda === 'ARS' ? 'pesos' : 'dólares'}
          {recibida && dolarEntrada && ` · dólar al entrar $${precioDolar(dolarEntrada)}`}
          {vista?.sede_recepcion && ` · entra por ${vista.sede_recepcion}`}
          {vista?.fecha_arribo && ` · arribo ${fecha(vista.fecha_arribo)}`}
        </p>
      </div>

      {reciendRecibida !== undefined && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Recepción registrada: el stock entró en{' '}
          {vista?.sede_recepcion ?? 'la sede de recepción'} y cada producto quedó
          con su costo real.
          {Number(reciendRecibida) > 0 && (
            <>
              {' '}
              Las {numero(Number(reciendRecibida))} unidades rotas quedaron en la
              estadística de merma, sin encarecer las que sí llegaron.
            </>
          )}
        </p>
      )}

      {nuevo && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Embarque creado. Ahora cargale los productos que vienen.
        </p>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Datos del embarque</h2>
        </div>
        <div className="px-4 py-4">
          <FormImportacion
            importacion={imp}
            sedes={sedes.map((s) => ({ id: Number(s.id), nombre: s.nombre }))}
            soloLectura={recibida}
            dolarHoy={dolar?.venta ?? null}
          />
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Productos</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            {recibida
              ? dolarEntrada
                ? `Costo de cada uno en dólares, lo que salió en pesos al entrar (dólar $${precioDolar(dolarEntrada)}) y lo que vale hoy${dolar ? ` (dólar $${precioDolar(dolar.venta)})` : ''}.`
                : 'Con el costo de cada uno, ya convertido a pesos.'
              : 'Qué viene y a qué precio de origen.'}
          </p>
        </div>

        <div className="px-4 py-4">
          {recibida ? (
            <div className="space-y-4">
              <div className="-mx-4 overflow-x-auto px-4">
                <table className="w-full min-w-[32rem] text-sm">
                  <thead>
                    <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                      <th className="py-2 font-normal">Producto</th>
                      <th className="px-2 py-2 text-right font-normal">Llegaron</th>
                      <th className="px-2 py-2 text-right font-normal">Rotas</th>
                      <th className="px-2 py-2 text-right font-normal">Costo unitario</th>
                      {dolarEntrada && (
                        <>
                          <th className="px-2 py-2 text-right font-normal">Al entrar</th>
                          <th className="px-2 py-2 text-right font-normal">Hoy</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {items.map((i) => (
                      <tr key={i.sku}>
                        <td className="py-2">
                          {i.producto}
                          <span className="ml-2 text-xs text-stone-400">{i.sku}</span>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {numero(Number(i.cantidad_recibida))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {Number(i.cantidad_rota_recepcion) > 0 ? (
                            <span className="text-amber-700">
                              {numero(Number(i.cantidad_rota_recepcion))}
                              {i.pct_rotura != null && (
                                <span className="ml-1 text-xs">({Number(i.pct_rotura)}%)</span>
                              )}
                            </span>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>
                        {dolarEntrada ? (
                          <>
                            <td className="px-2 py-2 text-right tabular-nums font-medium">
                              {dolares(Number(i.costo_unitario_final) / dolarEntrada)}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                              {pesosCosto(Number(i.costo_unitario_final))}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {dolar
                                ? pesosCosto(
                                    Math.round(
                                      (Number(i.costo_unitario_final) / dolarEntrada) *
                                        dolar.venta *
                                        10000,
                                    ) / 10000,
                                  )
                                : '—'}
                            </td>
                          </>
                        ) : (
                          <td className="px-2 py-2 text-right tabular-nums font-medium">
                            {pesosCosto(Number(i.costo_unitario_final))}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <CorregirCostos
                importacionId={impId}
                items={costosRecibidos}
                moneda={moneda === 'ARS' ? 'ARS' : 'USD'}
                tipoCambio={moneda === 'ARS' ? 1 : Number(imp.tipo_cambio) || 1}
              />
            </div>
          ) : (
            <EditorItems
              importacionId={impId}
              opciones={opciones}
              items={renglones}
              moneda={moneda === 'ARS' ? 'ARS' : 'USD'}
              tipoCambio={moneda === 'ARS' ? 1 : (dolar?.venta ?? 1)}
            />
          )}
        </div>
      </section>

      {!recibida && items.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Recibir el embarque</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Cuando llegue: cuántas unidades entraron de cada cosa y cuántas
              venían rotas.
            </p>
          </div>
          <div className="px-4 py-4">
            <FormRecepcion
              importacionId={impId}
              items={paraRecibir}
              moneda={moneda === 'ARS' ? 'ARS' : 'USD'}
              dolarHoy={dolar?.venta ?? null}
              dolarFecha={dolar ? fecha(`${dolar.fecha}T12:00:00`) : null}
            />
          </div>
        </section>
      )}

      {recibida && merma && (
        <section className="rounded-lg border border-stone-200 bg-white px-4 py-4">
          <h2 className="font-medium">Rotura de este embarque</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-stone-500">Al abrir la caja</p>
              <p className="text-xl font-semibold tabular-nums">
                {numero(Number(merma.rotas_al_recibir))}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Apareció al armar</p>
              <p className="text-xl font-semibold tabular-nums">
                {numero(Number(merma.rotas_al_armar))}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Total</p>
              <p className="text-xl font-semibold tabular-nums">
                {numero(Number(merma.rotas_totales))}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Sobre lo recibido</p>
              <p className="text-xl font-semibold tabular-nums">
                {merma.pct_rotura != null ? `${Number(merma.pct_rotura)}%` : '—'}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-stone-500">
            La rotura que aparece armando se atribuye al último embarque
            recibido que trajo esos insumos. Ninguna de las dos encarece el
            producto: el costo es el de la mercadería.
          </p>
        </section>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Facturas</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            El historial de facturas del embarque. Subir una nueva no pisa las
            anteriores.
          </p>
        </div>
        <div className="px-4 py-4">
          <FacturasImportacion importacionId={impId} facturas={facturas} />
        </div>
      </section>

      {vista && (
        <p className="text-xs text-stone-500">
          Mercadería:{' '}
          <strong className="text-stone-700">{pesos(Number(vista.total_ars))}</strong>
          {recibida && dolarEntrada && (
            <>
              {' '}· {dolares(Number(vista.total_ars) / dolarEntrada)}
              {dolar && (
                <>
                  {' '}· hoy{' '}
                  <strong className="text-stone-700">
                    {pesos((Number(vista.total_ars) / dolarEntrada) * dolar.venta)}
                  </strong>
                </>
              )}
            </>
          )}
        </p>
      )}
    </div>
  )
}
