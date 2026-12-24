import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos } from '@/lib/format'
import { ordenarPor } from '@/lib/orden'
import { leerPromocionesPanel, type PromoPanel } from '@/lib/promociones-panel'
import { FormPromocion, type VarianteElegible } from '@/components/promociones/form-promocion'
import { leerNovedadesPanel, SeccionNovedades } from '@/components/promociones/seccion-novedades'
import { SeccionOfertas } from '@/components/promociones/seccion-ofertas'
import { leerOfertasPanel } from '@/lib/ofertas-panel'
import { borrarPromocion, cambiarActiva } from './acciones'

export const metadata = { title: 'Promociones y novedades' }

/** En qué está una promo, dicho como se lee: prendida no alcanza si ya venció. */
function situacion(p: Pick<PromoPanel, 'activa' | 'desde' | 'hasta'>): { texto: string; clase: string } {
  const ahora = Date.now()
  if (!p.activa) return { texto: 'Apagada', clase: 'bg-stone-100 text-stone-600' }
  if (p.desde && new Date(p.desde).getTime() > ahora)
    return { texto: 'Programada', clase: 'bg-indigo-50 text-indigo-700' }
  if (p.hasta && new Date(p.hasta).getTime() <= ahora)
    return { texto: 'Vencida', clase: 'bg-amber-50 text-amber-700' }
  return { texto: 'En la tienda', clase: 'bg-emerald-50 text-emerald-700' }
}

const dia = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
      })
    : null

/**
 * Las promociones: ofertas, liquidaciones y combos con precio fijo.
 *
 * No tocan el precio de lista de nada: se prenden, se apagan (o vencen solas
 * con la fecha) y la tienda vuelve a lo de siempre.
 */
export default async function Promociones({
  searchParams,
}: {
  searchParams: Promise<{
    editar?: string
    nueva?: string
    creada?: string
    oferta?: string
    ofertaGuardada?: string
    novedad?: string
    novedadCreada?: string
  }>
}) {
  await requireAdmin()
  const { editar, nueva, creada, oferta, ofertaGuardada, novedad, novedadCreada } = await searchParams
  const supabase = await createClient()

  const [promos, catRes, novedades, ofertas] = await Promise.all([
    leerPromocionesPanel(supabase),
    supabase
      .from('v_catalogo_admin')
      .select('variante_id, sku, nombre_corto, producto, clase, activo')
      .neq('clase', 'insumo')
      .eq('activo', true),
    leerNovedadesPanel(supabase),
    leerOfertasPanel(supabase),
  ])

  if (promos === null) {
    return (
      <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-6 py-12 text-center text-sm text-amber-800">
        Falta preparar la base: corré <code>supabase/promociones.sql</code> y{' '}
        <code>supabase/promociones-pedidos.sql</code> en el editor SQL de Supabase.
      </div>
    )
  }

  const variantes: VarianteElegible[] = ordenarPor(
    (
      (catRes.data ?? []) as {
        variante_id: number
        sku: string
        nombre_corto: string | null
        producto: string
      }[]
    ).map((v) => ({
      variante_id: Number(v.variante_id),
      sku: v.sku,
      nombre: v.nombre_corto ?? v.producto,
    })),
    (v) => v.nombre,
    (v) => v.sku,
  )

  const editando = editar ? promos.find((p) => p.id === Number(editar)) : undefined
  const conForm = !!editando || nueva === '1'

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Promociones</h1>

      <SeccionOfertas
        ofertas={ofertas}
        variantes={variantes}
        editar={oferta}
        guardada={ofertaGuardada === '1'}
        situacion={situacion}
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Packs y combos</h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500">
            Uno o varios productos juntos, con precio fijo por paquete. No cambian el precio de
            lista de los productos: cuando la apagás, todo vuelve a lo de siempre.
          </p>
        </div>
        {nueva !== '1' && (
          <Link
            href="/panel/promociones?nueva=1"
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            + Nuevo pack o combo
          </Link>
        )}
      </div>

      {creada && !conForm && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          Listo, se creó «{promos.find((p) => p.id === Number(creada))?.nombre ?? 'la promoción'}».
        </p>
      )}

      {conForm && (
        <section className="rounded-lg border border-stone-200 bg-white px-4 py-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-medium">{editando ? `Editar: ${editando.nombre}` : 'Nuevo pack o combo'}</h2>
            <Link
              href="/panel/promociones"
              className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
            >
              Cerrar
            </Link>
          </div>
          <FormPromocion key={editando?.id ?? 'nueva'} promo={editando} variantes={variantes} />
        </section>
      )}

      {promos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">
          Todavía no hay packs ni combos. Creá el primero con «Nuevo pack o combo».
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
          {promos.map((p) => {
            const s = situacion(p)
            return (
              <li key={p.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{p.nombre}</span>
                    {p.etiqueta && (
                      <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-red-700">
                        {p.etiqueta}
                      </span>
                    )}
                    <span className={`rounded-full px-2 py-0.5 text-xs ${s.clase}`}>{s.texto}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {p.componentes
                      .map(
                        (c) =>
                          `${numero(c.cantidad)} × ${
                            c.opciones.length === 1
                              ? c.opciones[0].nombre
                              : `a elegir entre ${c.opciones.map((o) => o.nombre).join(' / ')}`
                          }`,
                      )
                      .join(' + ') || 'Sin productos cargados'}
                  </p>
                  {(p.desde || p.hasta) && (
                    <p className="mt-0.5 text-xs text-stone-400">
                      {p.desde && `Desde el ${dia(p.desde)}`}
                      {p.desde && p.hasta && ' · '}
                      {p.hasta && `hasta el ${dia(p.hasta)}`}
                    </p>
                  )}
                </div>

                <span className="w-28 text-right font-medium tabular-nums">{pesos(p.precio)}</span>

                <div className="flex items-center gap-2">
                  <form action={cambiarActiva}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="activa" value={p.activa ? '0' : '1'} />
                    <button
                      type="submit"
                      className={[
                        'rounded-md px-3 py-1.5 text-xs font-medium',
                        p.activa
                          ? 'border border-stone-300 text-stone-700 hover:bg-stone-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700',
                      ].join(' ')}
                    >
                      {p.activa ? 'Apagar' : 'Prender'}
                    </button>
                  </form>
                  <Link
                    href={`/panel/promociones?editar=${p.id}`}
                    className="rounded-md border border-stone-300 px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100"
                  >
                    Editar
                  </Link>
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-md px-2 py-1.5 text-xs text-stone-400 hover:text-red-700">
                      Borrar
                    </summary>
                    <form
                      action={borrarPromocion}
                      className="absolute right-0 z-10 mt-1 w-56 rounded-md border border-stone-200 bg-white p-3 text-xs shadow-lg"
                    >
                      <input type="hidden" name="id" value={p.id} />
                      <p className="text-stone-600">
                        ¿Borrarla? Los pedidos que ya la usaron no cambian. Si sólo querés que
                        no se vea, apagala.
                      </p>
                      <button
                        type="submit"
                        className="mt-2 rounded-md bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800"
                      >
                        Sí, borrar
                      </button>
                    </form>
                  </details>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <SeccionNovedades novedades={novedades} editar={novedad} creada={novedadCreada} />
    </div>
  )
}
