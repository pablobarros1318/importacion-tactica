'use client'

import { useActionState, useState } from 'react'
import { juntarClientes, type EstadoJuntar } from '@/app/(panel)/panel/clientes/acciones'

export type Duplicado = {
  coincidencia: 'segura' | 'revisar'
  manual_id: number
  nombre_manual: string
  tel_manual: string | null
  pedidos_manual: number
  web_id: number
  nombre_web: string
  tel_web: string | null
  email_web: string | null
  pedidos_web: number
}

const inicial: EstadoJuntar = {}
const cuantos = (n: number) => `${n} ${n === 1 ? 'pedido' : 'pedidos'}`

/**
 * Fichas cargadas a mano que coinciden en el teléfono con alguien que se
 * registró en la web (supabase/fusionar-clientes.sql).
 *
 * Nunca se juntan solas: el teléfono del registro no está verificado, y quien
 * queda unido a una ficha ve sus pedidos y su deuda.
 */
export function PosiblesDuplicados({ pares }: { pares: Duplicado[] }) {
  const [estado, accion, pendiente] = useActionState(juntarClientes, inicial)
  const [elegido, setElegido] = useState<string | null>(null)

  if (pares.length === 0 && !estado.ok) return null

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {estado.ok && <p role="status">{estado.ok}</p>}
      {estado.error && (
        <p role="alert" className="text-red-700">
          {estado.error}
        </p>
      )}
      {pares.length > 0 && (
        <details open={pares.some((d) => d.coincidencia === 'segura') || undefined}>
          <summary className="cursor-pointer font-medium">
            {pares.length} {pares.length === 1 ? 'posible duplicado' : 'posibles duplicados'}
          </summary>
          <p className="mt-1 text-xs">
            Coinciden en el teléfono. Juntalos sólo si son la misma persona: va a ver los pedidos y
            la deuda de la ficha cargada a mano.
          </p>
          <ul className="mt-2 divide-y divide-amber-200">
            {pares.map((d) => {
              const clave = `${d.manual_id}-${d.web_id}`
              return (
                <li key={clave} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
                  <div>
                    <p>
                      <span className="font-medium">{d.nombre_manual}</span>{' '}
                      <span className="text-xs">
                        a mano · {d.tel_manual} · {cuantos(Number(d.pedidos_manual))}
                      </span>
                    </p>
                    <p>
                      <span className="font-medium">{d.nombre_web}</span>{' '}
                      <span className="text-xs">
                        web · {[d.tel_web, d.email_web].filter(Boolean).join(' · ')} ·{' '}
                        {cuantos(Number(d.pedidos_web))}
                      </span>
                    </p>
                    {d.coincidencia === 'revisar' && (
                      <p className="text-xs text-red-700">
                        Mirá bien: falta el código de área, o hay más de una ficha con ese número.
                      </p>
                    )}
                  </div>
                  {elegido === clave ? (
                    <form action={accion} className="ml-auto flex flex-wrap items-center gap-2">
                      <input type="hidden" name="manual_id" value={d.manual_id} />
                      <input type="hidden" name="web_id" value={d.web_id} />
                      <span>¿Son la misma persona? No se puede deshacer desde acá.</span>
                      <button
                        type="submit"
                        disabled={pendiente}
                        className="rounded-md bg-stone-900 px-2.5 py-1 font-medium text-white hover:bg-stone-800 disabled:opacity-60"
                      >
                        {pendiente ? 'Juntando…' : 'Sí, juntar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setElegido(null)}
                        disabled={pendiente}
                        className="rounded-md px-2 py-1 hover:bg-amber-100"
                      >
                        No
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setElegido(clave)}
                      disabled={pendiente}
                      className="ml-auto rounded-md border border-amber-300 bg-white px-2.5 py-1 hover:bg-amber-100 disabled:opacity-60"
                    >
                      Juntar
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </section>
  )
}
