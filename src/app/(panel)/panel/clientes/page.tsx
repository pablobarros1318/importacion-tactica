import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, haceCuanto } from '@/lib/format'
import { FormCliente, type Cliente } from '@/components/pedidos/form-cliente'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { BotonAgenda } from '@/components/clientes/boton-agenda'
import { marcarAgendado } from './acciones'
import { paraBuscar } from '@/lib/buscar'

export const metadata = { title: 'Clientes' }

type Fila = Cliente & {
  link_whatsapp: string | null
  pedidos: number
  comprado: number
  ultimo_pedido: string | null
  activo: boolean
  agendado_at: string | null
}

export default async function Clientes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  await requireAdmin()
  const { q = '' } = await searchParams
  const supabase = await createClient()

  const [{ data, error }, ctaRes] = await Promise.all([
    supabase.from('v_clientes').select('*').order('nombre_contacto'),
    supabase.from('v_cuentas_corrientes').select('cliente_id, habilitada, saldo'),
  ])
  const cuentas = new Map(
    ((ctaRes.data ?? []) as { cliente_id: number; habilitada: boolean; saldo: number }[]).map(
      (x) => [Number(x.cliente_id), x],
    ),
  )

  if (error) console.error('[clientes]', error.message)
  const todos = (data ?? []) as Fila[]

  const busqueda = paraBuscar(q)
  const filas = busqueda
    ? todos.filter((c) =>
        [c.nombre_contacto, c.email, c.whatsapp, c.instagram, c.ciudad]
          .filter(Boolean)
          .some((x) => paraBuscar(x).includes(busqueda)),
      )
    : todos

  const sinWhatsapp = todos.filter((c) => !c.whatsapp)
  const tieneCelular = (c: Fila) => Boolean(c.whatsapp?.trim() || c.telefono?.trim())
  const paraAgendar = todos.filter((c) => !c.agendado_at && tieneCelular(c)).length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Clientes</h1>
        <p className="mt-1 text-sm text-stone-500">
          {numero(todos.length)} {todos.length === 1 ? 'cliente' : 'clientes'}. El WhatsApp es lo
          que habilita los botones para escribirles desde cada pedido.
        </p>
      </div>

      {sinWhatsapp.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {numero(sinWhatsapp.length)}{' '}
          {sinWhatsapp.length === 1 ? 'cliente sin WhatsApp' : 'clientes sin WhatsApp'}:
          en sus pedidos no van a aparecer los botones.
        </p>
      )}

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Nuevo cliente</h2>
        </div>
        <div className="px-4 py-4">
          <FormCliente />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3">
        <BuscadorEnVivo valorInicial={q ?? ''} placeholder="Buscar por nombre, mail, WhatsApp…" />
        <div className="ml-auto">
          <BotonAgenda pendientes={paraAgendar} />
        </div>
      </div>

      {filas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
          {todos.length === 0 ? 'Todavía no cargaste clientes.' : 'Ningún cliente coincide.'}
        </p>
      ) : (
        <div className="space-y-3">
          {filas.map((c) => (
            <section key={c.id} className="rounded-lg border border-stone-200 bg-white px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{c.nombre_contacto}</span>
                <span className="text-xs text-stone-500">
                  {[c.whatsapp, c.email, c.ciudad].filter(Boolean).join(' · ') || 'sin datos de contacto'}
                </span>
                <span className="text-xs text-stone-500">
                  {Number(c.pedidos) > 0
                    ? `${numero(Number(c.pedidos))} ${Number(c.pedidos) === 1 ? 'pedido' : 'pedidos'} · ${pesos(Number(c.comprado))}`
                    : 'sin pedidos'}
                  {c.ultimo_pedido && ` · último ${haceCuanto(c.ultimo_pedido)}`}
                </span>

                {(() => {
                  const cta = cuentas.get(Number(c.id))
                  if (!cta) return null
                  const saldo = Number(cta.saldo)
                  return (
                    <Link
                      href={`/panel/cuentas/${c.id}`}
                      className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 hover:bg-indigo-100"
                    >
                      cuenta corriente
                      {saldo > 0 ? ` · debe ${pesos(saldo)}` : cta.habilitada ? '' : ' · cerrada'}
                    </Link>
                  )
                })()}

                {c.agendado_at ? (
                  <form action={marcarAgendado} className="inline-flex">
                    <input type="hidden" name="cliente_id" value={c.id} />
                    <input type="hidden" name="agendado" value="0" />
                    <button
                      type="submit"
                      title={`Agendado ${haceCuanto(c.agendado_at)}. Tocá para desmarcar y que vuelva a salir en el próximo Excel.`}
                      className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 hover:bg-emerald-100"
                    >
                      agendado
                    </button>
                  </form>
                ) : tieneCelular(c) ? (
                  <form action={marcarAgendado} className="inline-flex">
                    <input type="hidden" name="cliente_id" value={c.id} />
                    <input type="hidden" name="agendado" value="1" />
                    <button
                      type="submit"
                      title="Sale en el próximo Excel. Tocá para marcarlo como agendado sin bajarlo."
                      className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 hover:bg-amber-100"
                    >
                      sin agendar
                    </button>
                  </form>
                ) : null}

                <div className="ml-auto flex items-center gap-3">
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
                  <Link
                    href={`/panel/pedidos/nuevo`}
                    className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
                  >
                    Nuevo pedido
                  </Link>
                  <FormCliente cliente={c} />
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
