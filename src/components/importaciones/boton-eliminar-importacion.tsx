'use client'

import { useActionState, useEffect, useState } from 'react'
import {
  eliminarImportacion,
  type EstadoImp,
} from '@/app/(panel)/panel/importaciones/acciones'

const inicial: EstadoImp = {}

/**
 * Borrar un embarque que todavía no se recibió.
 *
 * Una vez recibido, su stock y sus costos ya se aplicaron y la base no deja
 * borrarlo; por eso la ficha sólo muestra este botón antes de la recepción.
 */
export function BotonEliminarImportacion({
  id,
  codigo,
}: {
  id: number
  codigo: string
}) {
  const [confirmando, setConfirmando] = useState(false)
  const [estado, accion, pendiente] = useActionState(eliminarImportacion, inicial)

  // Borrado el embarque, la ficha ya no existe: se vuelve al listado con una
  // navegación completa, por lo mismo que en el catálogo (ver BotonEliminar):
  // el router de Next traería el listado de su caché con el embarque adentro.
  useEffect(() => {
    if (estado.ok) window.location.assign('/panel/importaciones')
  }, [estado.ok])

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className="text-sm text-red-700 underline-offset-4 hover:underline"
      >
        Eliminar embarque
      </button>
    )
  }

  return (
    <form action={accion} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="importacion_id" value={id} />
      <span className="text-sm text-stone-600">
        ¿Borrar {codigo} con todos sus productos?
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
        disabled={pendiente}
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
