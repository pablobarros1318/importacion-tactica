'use client'

import { useActionState, useState } from 'react'
import { guardarDescripcion, type EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import type { DestinoDescripcion } from '@/lib/descripciones'

const inicial: EstadoABM = {}

/** El texto de un nivel. Vacío se borra, y en la tienda no aparece nada. */
export function EditorDescripcion({
  destino,
  texto,
  etiqueta,
  ejemplo,
}: {
  destino: DestinoDescripcion
  texto: string
  /** De qué es el texto. Se lee en el lector de pantalla. */
  etiqueta: string
  ejemplo?: string
}) {
  const [estado, accion, pendiente] = useActionState(guardarDescripcion, inicial)
  const [escrito, setEscrito] = useState(texto)
  const cambiado = escrito.trim() !== texto.trim()

  return (
    <form action={accion} className="space-y-2">
      {Object.entries(destino).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <textarea
        name="texto"
        rows={2}
        maxLength={1000}
        value={escrito}
        onChange={(e) => setEscrito(e.target.value)}
        placeholder={ejemplo}
        aria-label={`Descripción de ${etiqueta}`}
        className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente || !cambiado}
          className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
        {estado.error && (
          <span role="alert" className="text-xs text-red-700">
            {estado.error}
          </span>
        )}
        {estado.ok && !cambiado && (
          <span role="status" className="text-xs text-emerald-700">
            {estado.ok}
          </span>
        )}
      </div>
    </form>
  )
}
