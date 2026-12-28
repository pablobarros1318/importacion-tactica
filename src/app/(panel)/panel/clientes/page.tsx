import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { numero, pesos, haceCuanto } from '@/lib/format'
import { FormCliente, type Cliente } from '@/components/pedidos/form-cliente'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { BotonAgenda } from '@/components/clientes/boton-agenda'
import { PosiblesDuplicados, type Duplicado } from '@/components/clientes/posibles-duplicados'
import { marcarAgendado } from './acciones'
import { paraBuscar } from '@/lib/buscar'
import { compararNatural } from '@/lib/orden'

export const metadata = { title: 'Clientes' }

type Fila = Cliente & {
  link_whatsapp: string | null
  pedidos: number
  comprado: number
  ultimo_pedido: string | null
  activo: boolean
  agendado_at: string | null
}

/** `alReves` es lo que se lee cuando se toca de nuevo el que ya está elegido. */
const ORDENES = [
  { v: 'nombre', l: 'Nombre A-Z', alReves: 'Nombre Z-A' },
  { v: 'alta', l: 'Más nuevos', alReves: 'Más antiguos' },
  { v: 'ultimo', l: 'Compraron hace poco', alReves: 'Hace más que no compran' },
  { v: 'comprado', l: 'Más compraron', alReves: 'Menos compraron' },
  { v: 'deuda', l: 'Más deben', alReves: 'Menos deben' },
] as const

export default async function Clientes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; orden?: string; dir?: string }>
}) {
  await requireAdmin()
  const { q = '', orden: ordenPedido, dir } = await searchParams
  const orden = ORDENES.find((o) => o.v === ordenPedido)?.v ?? 'nombre'
  const alReves = dir === 'inv'
  const supabase = await createClient()

  const [{ data, error }, ctaRes, altasRes, dupRes] = await Promise.all([
    supabase.from('v_clientes').select('*').order('nombre_contacto'),
    supabase.from('v_cuentas_corrientes').select('cliente_id, habilitada, saldo'),
    // La vista no trae cuándo se dio de alta cada uno
    supabase.from('clientes').select('id, created_at'),
    // Existe recién después de supabase/regalo-primeros-100.sql
    supabase.rpc('fn_panel_duplicados'),
  ])
  if (altasRes.error) console.error('[clientes] altas', altasRes.error.message)
  if (dupRes.error) console.error('[clientes] duplicados', dupRes.error.message)
  const altas = new Map(
    ((altasRes.data ?? []) as { id: number; created_at: string }[]).map((x) => [
      Number(x.id),
      x.created_at,
    ]),
  )
  const cuentas = new Map(
    ((ctaRes.data ?? []) as { cliente_id: number; habilitada: boolean; saldo: number }[]).map(
      (x) => [Number(x.cliente_id), x],
    ),
  )

  if (error) console.error('[clientes]', error.message)
  const todos = (data ?? []) as Fila[]

  const busqueda = paraBuscar(q)
  const encontrados = busqueda
    ? todos.filter((c) =>
        [c.nombre_contacto, c.email, c.whatsapp, c.instagram, c.ciudad]
          .filter(Boolean)
          .some((x) => paraBuscar(x).includes(busqueda)),
      )
    : todos

  // Por qué número se ordena. null es "no aplica" —nunca compró, no debe— y va
  // siempre al final, también al revés: si no, "hace más que no compran"
  // empezaría por los que no compraron nunca.
  const valorDe = (c: Fila): number | null => {
    const positivo = (n: number) => (n > 0 ? n : null)
    const momento = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null)
    switch (orden) {
      case 'alta':
        return momento(altas.get(Number(c.id)))
      case 'ultimo':
        return momento(c.ultimo_pedido)
      case 'comprado':
        return positivo(Number(c.comprado))
      case 'deuda':
        return positivo(Number(cuentas.get(Number(c.id))?.saldo ?? 0))
      default:
        return null
    }
  }
  const filas = [...encontrados].sort((a, b) => {
    const porNombre = compararNatural(a.nombre_contacto, b.nombre_contacto)
    if (orden === 'nombre') return alReves ? -porNombre : porNombre
    const va = valorDe(a)
    const vb = valorDe(b)
    if (va === vb) return porNombre
    if (va === null) return 1
    if (vb === null) return -1
    return alReves ? va - vb : vb - va
  })
  const hayDeuda = [...cuentas.values()].some((x) => Number(x.saldo) > 0)
  const enlaceOrden = (v: string, inv: boolean) => {
    const p = new URLSearchParams()
    if (q) p.set('q', q)
    if (v !== 'nombre') p.set('orden', v)
    if (inv) p.set('dir', 'inv')
    const s = p.toString()
    return `/panel/clientes${s ? `?${s}` : ''}`
  }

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

      <PosiblesDuplicados pares={(dupRes.data ?? []) as Duplicado[]} />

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
        <BuscadorEnVivo
          valorInicial={q}
          placeholder="Buscar por nombre, mail, WhatsApp…"
          conservar={{ orden: orden === 'nombre' ? '' : orden, dir: alReves ? 'inv' : '' }}
        />
        <div className="ml-auto">
          <BotonAgenda pendientes={paraAgendar} />
        </div>
        <div className="flex w-full flex-wrap items-center gap-1.5">
          <span className="text-xs text-stone-500">Ordenar por</span>
          {ORDENES.filter((o) => o.v !== 'deuda' || hayDeuda || orden === 'deuda').map((o) => {
            const activo = o.v === orden
            return (
              <Link
                key={o.v}
                href={enlaceOrden(o.v, activo && !alReves)}
                scroll={false}
                aria-current={activo || undefined}
                title={activo ? 'Tocá de nuevo para darlo vuelta' : undefined}
                className={[
                  'rounded-full border px-2.5 py-0.5 text-xs transition',
                  activo
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400',
                ].join(' ')}
              >
                {activo && alReves ? o.alReves : o.l}
                {activo && ' ⇅'}
              </Link>
            )
          })}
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
                  {altas.has(Number(c.id)) && ` · alta ${haceCuanto(altas.get(Number(c.id)))}`}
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
