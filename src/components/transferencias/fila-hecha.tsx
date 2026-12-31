'use client'

import { useId, useState, type ReactNode } from 'react'

/**
 * Una transferencia ya hecha: tocando el número se abre debajo qué llevaba.
 *
 * Las celdas y el detalle llegan armados del servidor; acá sólo vive si está
 * abierta o no.
 */
export function FilaHecha({
  numero,
  celdas,
  children,
}: {
  numero: string
  /** Las otras tres celdas de la fila. */
  celdas: ReactNode
  children: ReactNode
}) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()

  return (
    <>
      <tr data-transferencia={numero}>
        <td className="px-4 py-2 whitespace-nowrap">
          <button
            type="button"
            aria-expanded={abierta}
            aria-controls={id}
            onClick={() => setAbierta(!abierta)}
            className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
          >
            <svg
              viewBox="0 0 16 16"
              width={12}
              height={12}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              aria-hidden
              className={`shrink-0 text-stone-500 transition-transform ${abierta ? 'rotate-90' : ''}`}
            >
              <path d="m6 3.5 4.5 4.5L6 12.5" />
            </svg>
            {numero}
          </button>
        </td>
        {celdas}
      </tr>
      <tr id={id} hidden={!abierta} className="bg-stone-50">
        <td colSpan={4} className="px-4 py-3">
          {children}
        </td>
      </tr>
    </>
  )
}
