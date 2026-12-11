'use client'

import { useEffect, useRef, useState } from 'react'
import { pesos } from '@/lib/format'
import { Destello } from '@/components/marca'
import type { Destacado } from '@/components/portal/portada'

/** Cada cuánto pasa sola a la siguiente. */
const INTERVALO_MS = 5000

/**
 * Los más vendidos en la portada, de a uno, como en las vidrieras.
 *
 * Pasa sola, pero se queda quieta mientras el mouse está encima (alguien la
 * está mirando) y cuando el sistema pide menos movimiento. En el celular se
 * desliza con el dedo. Cada tarjeta entera es el enlace a su producto.
 */
export function CarruselDestacados({ items }: { items: Destacado[] }) {
  const [actual, setActual] = useState(0)
  const [quieto, setQuieto] = useState(false)
  const toque = useRef<number | null>(null)
  const n = items.length

  useEffect(() => {
    if (n < 2 || quieto) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = window.setInterval(() => setActual((i) => (i + 1) % n), INTERVALO_MS)
    return () => window.clearInterval(t)
  }, [n, quieto])

  if (n === 0) return null
  const ir = (i: number) => setActual((i + n) % n)

  return (
    <div
      className="relative mx-auto w-full max-w-md"
      onMouseEnter={() => setQuieto(true)}
      onMouseLeave={() => setQuieto(false)}
      onFocus={() => setQuieto(true)}
      onBlur={() => setQuieto(false)}
      onTouchStart={(e) => (toque.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (toque.current == null) return
        const dx = e.changedTouches[0].clientX - toque.current
        toque.current = null
        if (Math.abs(dx) > 40) ir(actual + (dx < 0 ? 1 : -1))
      }}
      role="region"
      aria-roledescription="carrusel"
      aria-label="Más vendidos"
    >
      <div className="overflow-hidden rounded-3xl border border-crema/10 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <div
          className="flex transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${actual * 100}%)` }}
        >
          {items.map((d, i) => (
            <a
              key={d.clave}
              href={d.ancla}
              aria-hidden={i !== actual}
              tabIndex={i === actual ? 0 : -1}
              className="group relative block w-full shrink-0 bg-crema-suave"
            >
              <div className="aspect-[4/3] overflow-hidden sm:aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={d.foto}
                  alt={d.nombre}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              </div>

              <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-tinta/85 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-oro-claro backdrop-blur">
                <Destello size={9} className="text-oro" />
                {d.etiqueta}
              </span>

              <div className="flex items-end justify-between gap-4 bg-crema-hueso px-5 py-4 text-tinta">
                <div className="min-w-0">
                  <p className="titulo truncate text-xl">{d.nombre}</p>
                  {d.precio > 0 && (
                    <p className="mt-0.5 text-sm text-tinta-suave">
                      desde{' '}
                      <span className="font-medium tabular-nums text-tinta">{pesos(d.precio)}</span>{' '}
                      c/u
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-sm font-medium text-oro-oscuro transition group-hover:translate-x-0.5">
                  Ver producto →
                </span>
              </div>
            </a>
          ))}
        </div>
      </div>

      {n > 1 && (
        <>
          {/* Flechas sobre la foto, a media altura. */}
          {(['anterior', 'siguiente'] as const).map((lado) => (
            <button
              key={lado}
              type="button"
              onClick={() => ir(actual + (lado === 'siguiente' ? 1 : -1))}
              aria-label={lado === 'siguiente' ? 'Siguiente producto' : 'Producto anterior'}
              className={[
                'absolute top-[38%] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-tinta/70 text-crema-hueso backdrop-blur transition hover:bg-tinta',
                lado === 'siguiente' ? 'right-3' : 'left-3',
              ].join(' ')}
            >
              <span aria-hidden>{lado === 'siguiente' ? '›' : '‹'}</span>
            </button>
          ))}

          <div className="mt-4 flex justify-center gap-2">
            {items.map((d, i) => (
              <button
                key={d.clave}
                type="button"
                onClick={() => ir(i)}
                aria-label={`Ver ${d.nombre}`}
                aria-current={i === actual}
                className={[
                  'h-1.5 rounded-full transition-all',
                  i === actual ? 'w-6 bg-oro' : 'w-1.5 bg-crema/30 hover:bg-crema/60',
                ].join(' ')}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
