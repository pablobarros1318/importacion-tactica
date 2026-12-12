'use client'

import { useActionState, useEffect, useState } from 'react'
import { eliminarPedido, type EstadoPed } from '@/app/(panel)/panel/pedidos/acciones'

const inicial: EstadoPed = {}

/**
 * Borrar del todo un pedido pendiente o cancelado. Al cliente no se le avisa.
 *
 * Si el pedido dejó algo —pagos, armado, gastos— la base no lo deja y dice por
 * qué (supabase/eliminar-cancelados.sql).
 */
export function BotonEliminarPedido({ id, numero }: { id: number; numero: string }) {
  const [confirmando, setConfirmando] = useState(false)
  const [estado, accion, pendiente] = useActionState(eliminarPedido, inicial)

  // Borrado el pedido, la ficha ya no existe: se vuelve al listado con una
  // navegación completa, como al borrar una importación.
  useEffect(() => {
    if (estado.ok) window.location.assign('/panel/pedidos')
  }, [estado.ok])

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className="text-sm text-red-700 underline-offset-4 hover:underline"
      >
        Eliminar definitivamente
      </button>
    )
  }

  return (
    <form action={accion} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="pedido_id" value={id} />
      <span className="text-sm text-stone-600">
        ¿Borrar {numero} para siempre? No se puede deshacer.
      </span>
      <button
        type="submit"
        disabled={pendiente || !!estado.ok}
        className="rounded-md bg-red-700 px-2.5 py-1 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
      >
        {pendiente || estado.ok ? 'Borrando…' : 'Sí, borrar'}
      </button>
      <button
        type="button"
        onClick={() => setConfirmando(false)}
        disabled={pendiente || !!estado.ok}
        className="rounded-md px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
      >
        No
      </button>
      {estado.error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  )
}
