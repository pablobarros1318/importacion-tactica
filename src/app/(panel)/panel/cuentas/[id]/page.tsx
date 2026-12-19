import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, fecha, hoyLocal } from '@/lib/format'
import { FormPagoCuenta, BotonHabilitar } from '@/components/cuentas/forms-cuenta'
import { borrarPagoCuenta } from '../acciones'

type Cuenta = {
  cliente_id: number
  cliente: string
  link_whatsapp: string | null
  habilitada: boolean
  cargado: number
  pagado: number
  saldo: number
  pedidos_impagos: number
  deuda_desde: string | null
  dias_deuda: number | null
}

type PedidoCta = {
  pedido_id: number
  numero: string
  estado: string
  created_at: string
  a_cuenta_at: string
  entregado_at: string | null
  total: number
  monto: number
  pendiente: number
  dias: number
}

type Pago = {
  id: number
  fecha: string
  monto: number
  metodo: string | null
  referencia: string | null
  notas: string | null
  created_at: string
}

/** Una fecha 'YYYY-MM-DD' sin que el huso la corra al día anterior. */
const dia = (iso: string) => fecha(iso.length === 10 ? `${iso}T12:00:00` : iso)

function haceDias(n: number) {
  if (n <= 0) return 'hoy'
  if (n === 1) return 'hace 1 día'
  return `hace ${numero(n)} días`
}

export default async function CuentaCliente({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  const clienteId = Number(id)
  if (!clienteId) notFound()

  const supabase = await createClient()
  const [ctaRes, pedRes, pagRes] = await Promise.all([
    supabase.from('v_cuentas_corrientes').select('*').eq('cliente_id', clienteId).maybeSingle(),
    supabase
      .from('v_cuenta_pedidos')
      .select('*')
      .eq('cliente_id', clienteId)
      .order('a_cuenta_at', { ascending: false }),
    supabase
      .from('pagos_cuenta')
      .select('id, fecha, monto, metodo, referencia, notas, created_at')
      .eq('cliente_id', clienteId)
      .order('fecha', { ascending: false })
      .order('id', { ascending: false }),
  ])

  const c = ctaRes.data as Cuenta | null
  if (!c) notFound()

  const pedidos = (pedRes.data ?? []) as PedidoCta[]
  const pagos = (pagRes.data ?? []) as Pago[]
  const saldo = Number(c.saldo)
  const impagos = pedidos
    .filter((p) => Number(p.pendiente) > 0)
    .sort((a, b) => Number(b.dias) - Number(a.dias))

  // Los movimientos en una sola lista, del más viejo al más nuevo para poder
  // llevar el saldo, y después dados vuelta para mostrar lo último arriba.
  type Mov = {
    clave: string
    fecha: string
    orden: string
    detalle: ReactNode
    debe: number
    haber: number
    pagoId?: number
  }
  const movs: Mov[] = [
    ...pedidos.map((p) => ({
      clave: `p${p.pedido_id}`,
      fecha: p.entregado_at ?? p.a_cuenta_at,
      orden: p.a_cuenta_at,
      detalle: (
        <>
          <Link
            href={`/panel/pedidos/${p.pedido_id}`}
            className="font-medium underline-offset-4 hover:underline"
          >
            Pedido {p.numero}
          </Link>
          <span className="ml-2 text-xs text-stone-500">
            pedido el {dia(p.created_at)}
            {p.entregado_at ? '' : ' · todavía no salió'}
            {Number(p.monto) !== Number(p.total) && ` · lista ${pesos(Number(p.total))}`}
          </span>
        </>
      ),
      debe: Number(p.monto),
      haber: 0,
    })),
    ...pagos.map((g) => ({
      clave: `g${g.id}`,
      fecha: g.fecha,
      orden: g.created_at,
      detalle: (
        <>
          <span className="font-medium">Pago</span>
          <span className="ml-2 text-xs text-stone-500">
            {[g.metodo, g.referencia, g.notas].filter(Boolean).join(' · ')}
          </span>
        </>
      ),
      debe: 0,
      haber: Number(g.monto),
      pagoId: Number(g.id),
    })),
  ].sort((a, b) => a.orden.localeCompare(b.orden))

  let corrido = 0
  const conSaldo = movs.map((m) => {
    corrido += m.debe - m.haber
    return { ...m, saldo: corrido }
  })
  conSaldo.reverse()

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link
          href="/panel/cuentas"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver a cuentas corrientes
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{c.cliente}</h1>
          {!c.habilitada && (
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">
              cuenta cerrada
            </span>
          )}
          {c.link_whatsapp && (
            <a
              href={c.link_whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              WhatsApp
            </a>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">{saldo < 0 ? 'A favor' : 'Debe'}</p>
          <p
            className={`text-2xl font-semibold tabular-nums ${
              saldo > 0 ? 'text-stone-900' : 'text-emerald-700'
            }`}
          >
            {pesos(Math.abs(saldo))}
          </p>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">Debe desde</p>
          <p className="text-lg font-medium">
            {saldo > 0 && c.deuda_desde ? dia(c.deuda_desde) : '—'}
          </p>
          {saldo > 0 && c.dias_deuda != null && (
            <p
              className={`text-xs ${Number(c.dias_deuda) > 30 ? 'text-red-700' : 'text-stone-500'}`}
            >
              {haceDias(Number(c.dias_deuda))} · {numero(Number(c.pedidos_impagos))}{' '}
              {Number(c.pedidos_impagos) === 1 ? 'pedido impago' : 'pedidos impagos'}
            </p>
          )}
        </div>
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">En total</p>
          <p className="text-sm tabular-nums">
            Se llevó {pesos(Number(c.cargado))}
            <br />
            Pagó {pesos(Number(c.pagado))}
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Anotar un pago</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Va a la cuenta, no a un pedido: se descuenta de los pedidos más viejos primero.
          </p>
        </div>
        <div className="px-4 py-4">
          <FormPagoCuenta clienteId={clienteId} saldo={saldo} hoy={hoyLocal()} />
        </div>
      </section>

      {impagos.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Lo que debe, pedido por pedido</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Pedido</th>
                  <th className="px-2 py-2 font-normal">Lo pidió</th>
                  <th className="px-2 py-2 font-normal">Se lo llevó</th>
                  <th className="px-2 py-2 text-right font-normal">Monto</th>
                  <th className="px-4 py-2 text-right font-normal">Falta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {impagos.map((p) => (
                  <tr key={p.pedido_id}>
                    <td className="px-4 py-2">
                      <Link
                        href={`/panel/pedidos/${p.pedido_id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {p.numero}
                      </Link>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">{dia(p.created_at)}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {p.entregado_at ? (
                        <>
                          {dia(p.entregado_at)}
                          <span
                            className={`ml-2 text-xs ${
                              Number(p.dias) > 30 ? 'text-red-700' : 'text-stone-500'
                            }`}
                          >
                            {haceDias(Number(p.dias))}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-stone-500">todavía no salió</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-stone-600">
                      {pesos(Number(p.monto))}
                    </td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums">
                      {pesos(Number(p.pendiente))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Movimientos</h2>
        </div>
        {conSaldo.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-stone-400">
            Todavía no se le dio nada a cuenta.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Fecha</th>
                  <th className="px-2 py-2 font-normal">Detalle</th>
                  <th className="px-2 py-2 text-right font-normal">Se llevó</th>
                  <th className="px-2 py-2 text-right font-normal">Pagó</th>
                  <th className="px-2 py-2 text-right font-normal">Saldo</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {conSaldo.map((m) => (
                  <tr key={m.clave}>
                    <td className="px-4 py-2 whitespace-nowrap">{dia(m.fecha)}</td>
                    <td className="px-2 py-2">{m.detalle}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {m.debe ? pesos(m.debe) : ''}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700">
                      {m.haber ? pesos(m.haber) : ''}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-stone-600">
                      {pesos(m.saldo)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {m.pagoId && (
                        <form action={borrarPagoCuenta}>
                          <input type="hidden" name="pago_id" value={m.pagoId} />
                          <input type="hidden" name="cliente_id" value={clienteId} />
                          <button
                            type="submit"
                            className="text-xs text-red-700 underline-offset-4 hover:underline"
                          >
                            Borrar
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <BotonHabilitar clienteId={clienteId} habilitada={c.habilitada} />
    </div>
  )
}
