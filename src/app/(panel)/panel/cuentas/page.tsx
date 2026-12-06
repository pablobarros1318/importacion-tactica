import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, fecha } from '@/lib/format'
import { FormAbrirCuenta } from '@/components/cuentas/forms-cuenta'

export const metadata = { title: 'Cuentas corrientes' }

type FilaCuenta = {
  cliente_id: number
  cliente: string
  whatsapp: string | null
  link_whatsapp: string | null
  habilitada: boolean
  cargado: number
  pagado: number
  saldo: number
  pedidos_impagos: number
  deuda_desde: string | null
  dias_deuda: number | null
  ultimo_pedido: string | null
  ultimo_pago: string | null
}

/** Cuántos días hace, en palabras cortas. */
function dias(n: number | null) {
  if (n == null) return '—'
  if (n <= 0) return 'hoy'
  if (n === 1) return 'hace 1 día'
  return `hace ${numero(n)} días`
}

export default async function Cuentas() {
  await requireAdmin()
  const supabase = await createClient()

  const [ctaRes, cliRes] = await Promise.all([
    supabase.from('v_cuentas_corrientes').select('*'),
    supabase.from('v_clientes').select('id, nombre_contacto').order('nombre_contacto'),
  ])
  if (ctaRes.error) console.error('[cuentas]', ctaRes.error.message)

  // Primero los que deben, el que debe hace más tiempo arriba.
  const filas = ((ctaRes.data ?? []) as FilaCuenta[]).sort(
    (a, b) =>
      Number(b.saldo > 0) - Number(a.saldo > 0) ||
      Number(b.dias_deuda ?? -1) - Number(a.dias_deuda ?? -1) ||
      a.cliente.localeCompare(b.cliente, 'es'),
  )
  const conCuenta = new Set(filas.filter((f) => f.habilitada).map((f) => Number(f.cliente_id)))
  const sinCuenta = ((cliRes.data ?? []) as { id: number; nombre_contacto: string }[])
    .filter((c) => !conCuenta.has(Number(c.id)))
    .map((c) => ({ id: Number(c.id), nombre: c.nombre_contacto }))

  const deudores = filas.filter((f) => Number(f.saldo) > 0)
  const totalDeuda = deudores.reduce((a, f) => a + Number(f.saldo), 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Cuentas corrientes</h1>
        <p className="mt-1 text-sm text-stone-500">
          {deudores.length > 0 ? (
            <>
              Te deben <strong className="font-medium text-stone-900">{pesos(totalDeuda)}</strong>{' '}
              entre {numero(deudores.length)} {deudores.length === 1 ? 'cliente' : 'clientes'}.
            </>
          ) : (
            'Nadie te debe nada.'
          )}{' '}
          Los pedidos se dan a cuenta desde la pantalla de cada pedido.
        </p>
      </div>

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Abrir una cuenta</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Un cliente con cuenta puede llevarse pedidos y pagarlos después, de a partes.
          </p>
        </div>
        <div className="px-4 py-4">
          <FormAbrirCuenta clientes={sinCuenta} />
        </div>
      </section>

      {filas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          Todavía no hay cuentas abiertas.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                <th className="px-4 py-2 font-normal">Cliente</th>
                <th className="px-2 py-2 text-right font-normal">Debe</th>
                <th className="px-2 py-2 font-normal">Debe desde</th>
                <th className="px-2 py-2 text-right font-normal">Pedidos impagos</th>
                <th className="px-2 py-2 font-normal">Último pago</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filas.map((f) => {
                const saldo = Number(f.saldo)
                const d = f.dias_deuda == null ? null : Number(f.dias_deuda)
                return (
                  <tr key={f.cliente_id}>
                    <td className="px-4 py-2">
                      <Link
                        href={`/panel/cuentas/${f.cliente_id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {f.cliente}
                      </Link>
                      {!f.habilitada && (
                        <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">
                          cerrada
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-2 py-2 text-right tabular-nums ${
                        saldo > 0 ? 'font-medium' : saldo < 0 ? 'text-emerald-700' : 'text-stone-400'
                      }`}
                    >
                      {saldo < 0 ? `${pesos(-saldo)} a favor` : pesos(saldo)}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {saldo > 0 && f.deuda_desde ? (
                        <>
                          {fecha(f.deuda_desde + 'T12:00:00')}
                          <span
                            className={`ml-2 text-xs ${
                              d != null && d > 30 ? 'text-red-700' : 'text-stone-500'
                            }`}
                          >
                            {dias(d)}
                          </span>
                        </>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-stone-600">
                      {Number(f.pedidos_impagos) || '—'}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-stone-600">
                      {f.ultimo_pago ? fecha(f.ultimo_pago + 'T12:00:00') : 'nunca'}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {f.link_whatsapp && (
                        <a
                          href={f.link_whatsapp}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mr-3 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          WhatsApp
                        </a>
                      )}
                      <Link
                        href={`/panel/cuentas/${f.cliente_id}`}
                        className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
                      >
                        Ver cuenta
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
