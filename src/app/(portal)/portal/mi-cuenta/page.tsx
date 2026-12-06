import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, fecha } from '@/lib/format'

export const metadata = { title: 'Mi cuenta corriente' }

type Cuenta = {
  habilitada: boolean
  cargado: number
  pagado: number
  saldo: number
  pedidos_impagos: number
  deuda_desde: string | null
  dias_deuda: number | null
  ultimo_pago: string | null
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
  created_at: string
}

/** Una fecha 'YYYY-MM-DD' sin que el huso la corra al día anterior. */
const dia = (iso: string) => fecha(iso.length === 10 ? `${iso}T12:00:00` : iso)

function haceDias(n: number) {
  if (n <= 0) return 'hoy'
  if (n === 1) return 'hace 1 día'
  return `hace ${numero(n)} días`
}

export default async function MiCuenta() {
  await requireCliente()
  const supabase = await createClient()

  const [ctaRes, pedRes, pagRes] = await Promise.all([
    supabase.from('v_mi_cuenta').select('*').maybeSingle(),
    supabase.from('v_mi_cuenta_pedidos').select('*').order('a_cuenta_at', { ascending: true }),
    supabase.from('v_mis_pagos_cuenta').select('*').order('fecha', { ascending: true }),
  ])

  const c = ctaRes.data as Cuenta | null
  if (!c) notFound()

  const pedidos = (pedRes.data ?? []) as PedidoCta[]
  const pagos = (pagRes.data ?? []) as Pago[]
  const saldo = Number(c.saldo)
  const impagos = pedidos.filter((p) => Number(p.pendiente) > 0)

  // Pedidos y pagos en una sola lista, del más viejo al más nuevo para llevar
  // el saldo, y después dados vuelta para mostrar lo último arriba.
  const movs = [
    ...pedidos.map((p) => ({
      clave: `p${p.pedido_id}`,
      fecha: p.entregado_at ?? p.a_cuenta_at,
      orden: p.a_cuenta_at,
      detalle: `Pedido ${p.numero}`,
      extra: p.entregado_at ? '' : 'todavía no salió',
      debe: Number(p.monto),
      haber: 0,
    })),
    ...pagos.map((g) => ({
      clave: `g${g.id}`,
      fecha: g.fecha,
      orden: g.created_at,
      detalle: 'Pago',
      extra: [g.metodo, g.referencia].filter(Boolean).join(' · '),
      debe: 0,
      haber: Number(g.monto),
    })),
  ].sort((a, b) => a.orden.localeCompare(b.orden))

  let corrido = 0
  const conSaldo = movs.map((m) => {
    corrido += m.debe - m.haber
    return { ...m, saldo: corrido }
  })
  conSaldo.reverse()

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/portal"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver al catálogo
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Mi cuenta corriente</h1>
        <p className="mt-1 text-sm text-stone-500">
          Lo que te llevaste a cuenta y lo que fuiste pagando. Cada pago se descuenta de los
          pedidos más viejos primero.
        </p>
      </div>

      {!c.habilitada && (
        <p className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
          Tu cuenta corriente está cerrada: los pedidos nuevos se pagan al recibirlos.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">
            {saldo > 0 ? 'Debés' : saldo < 0 ? 'A tu favor' : 'Saldo'}
          </p>
          <p
            className={`text-2xl font-semibold tabular-nums ${
              saldo > 0 ? 'text-stone-900' : 'text-emerald-700'
            }`}
          >
            {pesos(Math.abs(saldo))}
          </p>
          {saldo === 0 && <p className="text-xs text-emerald-700">Estás al día</p>}
        </div>
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">Debés desde</p>
          <p className="text-lg font-medium">
            {saldo > 0 && c.deuda_desde ? dia(c.deuda_desde) : '—'}
          </p>
          {saldo > 0 && c.dias_deuda != null && (
            <p className="text-xs text-stone-500">
              {haceDias(Number(c.dias_deuda))} · {numero(Number(c.pedidos_impagos))}{' '}
              {Number(c.pedidos_impagos) === 1 ? 'pedido sin pagar' : 'pedidos sin pagar'}
            </p>
          )}
        </div>
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs text-stone-500">En total</p>
          <p className="text-sm tabular-nums">
            Te llevaste {pesos(Number(c.cargado))}
            <br />
            Pagaste {pesos(Number(c.pagado))}
          </p>
          {c.ultimo_pago && (
            <p className="mt-0.5 text-xs text-stone-500">Último pago: {dia(c.ultimo_pago)}</p>
          )}
        </div>
      </div>

      {impagos.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Lo que falta pagar, pedido por pedido</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Pedido</th>
                  <th className="px-2 py-2 font-normal">Te lo llevaste</th>
                  <th className="px-2 py-2 text-right font-normal">Monto</th>
                  <th className="px-4 py-2 text-right font-normal">Falta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {impagos.map((p) => (
                  <tr key={p.pedido_id}>
                    <td className="px-4 py-2 font-medium">{p.numero}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {p.entregado_at ? (
                        <>
                          {dia(p.entregado_at)}
                          <span className="ml-2 text-xs text-stone-500">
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
            Todavía no tenés movimientos en la cuenta.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Fecha</th>
                  <th className="px-2 py-2 font-normal">Detalle</th>
                  <th className="px-2 py-2 text-right font-normal">Te llevaste</th>
                  <th className="px-2 py-2 text-right font-normal">Pagaste</th>
                  <th className="px-4 py-2 text-right font-normal">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {conSaldo.map((m) => (
                  <tr key={m.clave}>
                    <td className="px-4 py-2 whitespace-nowrap">{dia(m.fecha)}</td>
                    <td className="px-2 py-2">
                      <span className="font-medium">{m.detalle}</span>
                      {m.extra && <span className="ml-2 text-xs text-stone-500">{m.extra}</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {m.debe ? pesos(m.debe) : ''}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700">
                      {m.haber ? pesos(m.haber) : ''}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-stone-600">
                      {pesos(m.saldo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-center text-xs text-stone-500">
        ¿Algo no te cierra? Escribinos y lo revisamos.
      </p>
    </div>
  )
}
