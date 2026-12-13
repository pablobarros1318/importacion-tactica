'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/**
 * Avisa la primera vez que un elemento asoma en pantalla. Va con la clase
 * `.revelar` (globals.css): el elemento sube y aparece cuando se lo ve, en vez
 * de estar ya ahí, quieto, desde que cargó la página.
 *
 * Es una sola vez: volver a subir no lo hace desaparecer. Sin
 * IntersectionObserver (navegadores muy viejos) se muestra de entrada.
 */
export function useRevelar<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [visto, setVisto] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || visto) return
    if (typeof IntersectionObserver === 'undefined') return setVisto(true)
    const io = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          setVisto(true)
          io.disconnect()
        }
      },
      // Un poco antes de llegar al borde, para que no se vea el hueco vacío.
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [visto])

  return [ref, visto] as const
}

/** El retraso de una pieza que aparece escalonada (`--d`). */
export const retrasoDe = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Un bloque que aparece al asomar en pantalla. */
export function Revelar({
  children,
  className = '',
  retraso = 0,
}: {
  children: ReactNode
  className?: string
  retraso?: number
}) {
  const [ref, visto] = useRevelar<HTMLDivElement>()
  return (
    <div
      ref={ref}
      data-visible={visto || undefined}
      className={`revelar ${className}`}
      style={retrasoDe(retraso)}
    >
      {children}
    </div>
  )
}
