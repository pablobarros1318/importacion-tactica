'use client'

import { useLinkStatus } from 'next/link'

/** El circulito que gira. Toma el tamaño y el color de donde se lo pone. */
export function Girador({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  )
}

/**
 * Va ADENTRO de un `<Link>`: gira desde el clic hasta que aparece la página.
 * Ocupa siempre su lugar, para que el botón no cambie de ancho.
 */
export function GiradorDeEnlace() {
  const { pending } = useLinkStatus()
  return (
    <span className={`inline-flex transition-opacity ${pending ? 'opacity-100' : 'opacity-0'}`}>
      <Girador className="h-3.5 w-3.5" />
      {pending && (
        <span role="status" className="sr-only">
          Cargando…
        </span>
      )}
    </span>
  )
}
