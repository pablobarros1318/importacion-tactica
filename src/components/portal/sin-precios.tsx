'use client'

import { createContext, useContext } from 'react'
import Link from 'next/link'

/**
 * Si quien mira no tiene cuenta. A esa pantalla los precios le llegan vacíos
 * (`src/lib/ocultar-precios.ts`): esto es para no dibujar "$0" en su lugar.
 */
const Contexto = createContext(false)

export const SinPrecios = Contexto.Provider

export const useSinPrecios = () => useContext(Contexto)

/** Lo que va donde iría el precio. */
export function VerPrecio({ className = 'text-xs' }: { className?: string }) {
  return (
    <Link
      href="/registro"
      className={`inline-block font-medium text-oro-oscuro underline decoration-oro underline-offset-4 transition hover:text-tinta ${className}`}
    >
      Registrate para ver el precio
    </Link>
  )
}
