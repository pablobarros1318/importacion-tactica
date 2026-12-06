'use client'

import { useActionState, useEffect, useRef } from 'react'
import { exportarAgenda, type EstadoAgenda } from '@/app/(panel)/panel/clientes/acciones'

const inicial: EstadoAgenda = {}

/**
 * Baja el Excel (Nombre, Celular) con los clientes sin agendar. Al bajarlo,
 * quedan marcados: la próxima descarga trae solo los nuevos.
 */
export function BotonAgenda({ pendientes }: { pendientes: number }) {
  const [estado, accion, pendiente] = useActionState(exportarAgenda, inicial)
  const bajada = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!estado.archivo || !estado.marca || bajada.current === estado.marca) return
    bajada.current = estado.marca

    const bytes = Uint8Array.from(atob(estado.archivo), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = estado.nombreArchivo ?? 'clientes.xlsx'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [estado])

  return (
    <form action={accion} className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={pendiente}
        title="Baja nombre y celular de los clientes sin agendar y los marca como agendados"
        className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-60"
      >
        {pendiente
          ? 'Armando Excel…'
          : `Descargar para agendar${pendientes > 0 ? ` (${pendientes})` : ''}`}
      </button>
      {estado.error ? (
        <span role="alert" className="text-xs text-red-700">
          {estado.error}
        </span>
      ) : (
        estado.ok && <span className="text-xs text-stone-500">{estado.ok}</span>
      )}
    </form>
  )
}
