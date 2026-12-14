'use client'

import Link from 'next/link'
import { useCarritoGuardado, usePromosGuardadas } from '@/components/portal/use-cesta'

/**
 * El carrito del encabezado, con cuántos productos tiene.
 *
 * Cuenta productos distintos y no unidades: acá se vende de a 50, y un "350"
 * arriba del ícono no dice nada. Vacío no muestra número.
 */
export function BotonCarrito({ href }: { href: string }) {
  // Cada promoción cuenta como un producto más.
  const n = Object.keys(useCarritoGuardado()).length + Object.keys(usePromosGuardadas()).length

  return (
    <Link
      href={href}
      aria-label={
        n === 0 ? 'Carrito vacío' : `Ver el carrito: ${n} ${n === 1 ? 'producto' : 'productos'}`
      }
      title="Carrito"
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-tinta transition hover:bg-crema-hueso group-data-[oscuro]/cab:text-crema-hueso group-data-[oscuro]/cab:hover:bg-white/10"
    >
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3 4h2.2l2.3 11h10.2l2-8H6" />
        <circle cx="9" cy="19" r="1.4" />
        <circle cx="16.5" cy="19" r="1.4" />
      </svg>
      {n > 0 && (
        <span
          // La clave reinicia la animación cada vez que cambia el número.
          key={n}
          data-cuenta-carrito
          className="aparece absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-oro px-1 text-[11px] font-semibold leading-none text-tinta tabular-nums"
        >
          {n > 99 ? '99+' : n}
        </span>
      )}
    </Link>
  )
}
