import Link from 'next/link'
import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero, fecha } from '@/lib/format'
import { cantidad, esGranel, porUnidad, precioPorUnidad, totalLargo } from '@/lib/unidades'
import { textoPorcentaje } from '@/lib/descuento'
import { granelPorSku } from '@/lib/unidades-panel'
import { correoConfigurado } from '@/lib/correo'
import { cancelarMiPedido } from '../acciones'

export const metadata = { title: 'Mis pedidos' }

type Pedido = {
  id: number
  numero: string
  estado: string
  estado_pago: string
  estado_texto: string
  metodo_entrega: string
  direccion_envio: string | null
  total: number
  descuento_pago: number
  total_cobrado: number
  seguimiento: string | null
  observaciones: string | null
  motivo_cancelacion: string | null
  fecha: string
  sede: string
  sede_direccion: string | null
}

type Item = {
  pedido_id: number
  sku: string
  producto: string
  cantidad: number
  precio_unitario: number
  subtotal: number
  /** Si el renglón salió de una promoción (supabase/promociones-pedidos.sql). */
  promocion_id?: number | null
  promocion_nombre?: string | null
  promocion_veces?: number | null
}

/**
 * Los renglones de una promo se muestran juntos, como lo que se pidió: un
 * paquete con su precio, y adentro qué trajo. Su precio por unidad es un
 * reparto interno y no dice nada.
 */
function agrupar(items: Item[]) {
  const sueltos = items.filter((i) => !i.promocion_id)
  const promos = new Map<number, Item[]>()
  for (const i of items) {
    if (!i.promocion_id) continue
    promos.set(i.promocion_id, [...(promos.get(i.promocion_id) ?? []), i])
  }
  return { sueltos, promos: [...promos.values()] }
}

const COLOR: Record<string, string> = {
  pendiente: 'bg-stone-100 text-stone-600',
  confirmado: 'bg-indigo-50 text-indigo-700',
  armando: 'bg-amber-50 text-amber-700',
  listo: 'bg-emerald-50 text-emerald-700',
  enviado: 'bg-emerald-50 text-emerald-700',
  entregado: 'bg-stone-100 text-stone-500',
  cancelado: 'bg-stone-100 text-stone-400',
}

export default async function MisPedidos({
  searchParams,
}: {
  searchParams: Promise<{ nuevo?: string }>
}) {
  await requireCliente()
  const { nuevo } = await searchParams
  const supabase = await createClient()

  const [pedRes, itemsRes, ctaRes, pagRes, granel] = await Promise.all([
    supabase.from('v_mis_pedidos').select('*').order('id', { ascending: false }),
    supabase.from('v_mis_pedido_items').select('*'),
    supabase.from('v_mi_cuenta_pedidos').select('pedido_id'),
    supabase.from('v_mis_pedidos_pagado').select('pedido_id, pagado').gt('pagado', 0),
    granelPorSku(supabase),
  ])
  const aCuenta = new Set((ctaRes.data ?? []).map((r) => Number(r.pedido_id)))
  // Lo que ya pagó de cada pedido que todavía no está pago completo (la seña).
  const pagadoDe = new Map(
    ((pagRes.data ?? []) as { pedido_id: number; pagado: number }[]).map((r) => [
      Number(r.pedido_id),
      Number(r.pagado),
    ]),
  )

  const pedidos = (pedRes.data ?? []) as Pedido[]
  const items = (itemsRes.data ?? []) as Item[]
  /** "250 g" si va por peso; el número solo si se cuenta. */
  const cuanto = (i: Item) =>
    esGranel(granel[i.sku]) ? cantidad(Number(i.cantidad), granel[i.sku]) : numero(Number(i.cantidad))

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mis pedidos</h1>
          <p className="mt-1 text-sm text-stone-500">
            En qué anda cada uno. Cualquier duda, escribinos.
          </p>
        </div>
        <Link
          href="/portal"
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          Volver al catálogo
        </Link>
      </div>

      {nuevo && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Recibimos tu pedido <strong>{nuevo}</strong>. Te vamos a escribir para
          coordinar el pago y la entrega.
          {correoConfigurado() && ' Cuando lo confirmemos te mandamos el detalle por mail.'}
        </p>
      )}

      {pedidos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 px-6 py-16 text-center text-sm text-stone-400">
          Todavía no hiciste ningún pedido.{' '}
          <Link href="/portal" className="underline underline-offset-4">
            Mirá el catálogo
          </Link>
          .
        </p>
      ) : (
        <div className="space-y-4">
          {pedidos.map((p) => {
            const suyos = items.filter((i) => Number(i.pedido_id) === Number(p.id))
            return (
              <section key={p.id} className="rounded-lg border border-stone-200 bg-white">
                <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-3">
                  <span className="font-medium">{p.numero}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${COLOR[p.estado]}`}>
                    {/* La base dice "para que lo pases a buscar", y puede ir en moto. */}
                    {p.metodo_entrega !== 'envio' && p.estado === 'listo'
                      ? 'Listo, acordamos la entrega'
                      : p.estado_texto}
                  </span>
                  <span className="text-xs text-stone-500">
                    {fecha(p.fecha)} · {' '}
                    {totalLargo(
                      suyos.map((i) => ({ cantidad: Number(i.cantidad), unidad: granel[i.sku] })),
                    )}
                  </span>
                  <span className="ml-auto text-right">
                    <span className="block font-medium tabular-nums">
                      {Number(p.descuento_pago ?? 0) > 0 && (
                        <s className="mr-2 text-xs font-normal text-stone-400">
                          {pesos(Number(p.total))}
                        </s>
                      )}
                      {pesos(Number(p.total_cobrado ?? p.total))}
                    </span>
                    {Number(p.descuento_pago ?? 0) > 0 && (
                      <span className="block text-xs text-emerald-700">
                        con {pesos(Number(p.descuento_pago))} de descuento
                        {(() => {
                          const pct = textoPorcentaje(Number(p.total), Number(p.descuento_pago))
                          return pct && ` (${pct})`
                        })()}
                      </span>
                    )}
                  </span>
                </div>

                <div className="px-4 py-3">
                  <ul className="space-y-1 text-sm">
                    {agrupar(suyos).promos.map((g) => (
                      <li key={`promo-${g[0].promocion_id}`} className="flex flex-wrap gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="mr-1.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-700">
                            Promo
                          </span>
                          {g[0].promocion_nombre}
                          {Number(g[0].promocion_veces ?? 1) > 1 && ` × ${numero(Number(g[0].promocion_veces))}`}
                          <span className="block text-xs text-stone-400">
                            {g.map((i) => `${cuanto(i)} × ${i.producto}`).join(' · ')}
                          </span>
                        </span>
                        <span className="tabular-nums text-stone-600">
                          {pesos(g.reduce((a, i) => a + Number(i.subtotal), 0))}
                        </span>
                      </li>
                    ))}
                    {agrupar(suyos).sueltos.map((i) => (
                      <li key={i.sku} className="flex flex-wrap gap-2">
                        <span className="min-w-0 flex-1">
                          {i.producto}
                          <span className="ml-2 text-xs text-stone-400">
                            × {cuanto(i)} a {precioPorUnidad(Number(i.precio_unitario), granel[i.sku])}
                            {granel[i.sku] && ` ${porUnidad(granel[i.sku])}`}
                          </span>
                        </span>
                        <span className="tabular-nums text-stone-600">
                          {pesos(Number(i.subtotal))}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {p.seguimiento && (
                    <p className="mt-3 text-sm">
                      Seguimiento:{' '}
                      <strong className="font-medium tabular-nums">{p.seguimiento}</strong>
                    </p>
                  )}

                  <p className="mt-3 text-xs text-stone-500">
                    {p.metodo_entrega === 'envio'
                      ? `Envío a ${p.direccion_envio}`
                      : 'Entrega a acordar por WhatsApp'}
                    {p.estado_pago === 'pagado'
                      ? ' · pago recibido'
                      : aCuenta.has(Number(p.id))
                        ? ' · a cuenta corriente'
                      : pagadoDe.has(Number(p.id)) && p.estado !== 'cancelado'
                        ? ` · recibimos ${pesos(pagadoDe.get(Number(p.id)) ?? 0)}, falta ${pesos(
                            Math.max(Number(p.total_cobrado ?? p.total) - (pagadoDe.get(Number(p.id)) ?? 0), 0),
                          )}`
                      : p.estado !== 'cancelado'
                        ? ` · total a pagar ${pesos(Number(p.total_cobrado ?? p.total))}, te escribimos para coordinar el pago`
                        : ''}
                  </p>
                  {p.observaciones && (
                    <p className="mt-1 text-xs text-stone-500">Nota: {p.observaciones}</p>
                  )}
                  {p.motivo_cancelacion && (
                    <p className="mt-1 text-xs text-stone-500">{p.motivo_cancelacion}</p>
                  )}

                  {p.estado === 'pendiente' && (
                    <form action={cancelarMiPedido} className="mt-3">
                      <input type="hidden" name="pedido_id" value={p.id} />
                      <button
                        type="submit"
                        className="text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
                      >
                        Cancelar este pedido
                      </button>
                    </form>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
