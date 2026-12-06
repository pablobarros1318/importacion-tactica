'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'

/**
 * El buscador de las listas del panel: filtra a medida que se escribe.
 *
 * La búsqueda sigue viviendo en la URL (`?q=`), como antes con el botón: así
 * se puede recargar, compartir o volver atrás y la lista sigue filtrada. Lo
 * que cambia es que no hace falta apretar nada: a los 250 ms de dejar de
 * tipear, la página se vuelve a pedir con lo escrito.
 *
 * Los otros filtros de la página (clase, con stock…) los pasa la página en
 * `conservar`, para no perderlos al buscar. Se pasan como props en vez de
 * leerlos con useSearchParams, que obligaría a envolver todo en Suspense.
 */
export function BuscadorEnVivo({
  valorInicial,
  placeholder,
  conservar = {},
  nombre = 'q',
}: {
  valorInicial: string
  placeholder: string
  conservar?: Record<string, string | undefined>
  nombre?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [valor, setValor] = useState(valorInicial)
  const [buscando, startTransition] = useTransition()
  const ultimo = useRef(valorInicial)

  useEffect(() => {
    const limpio = valor.trim()
    if (limpio === ultimo.current.trim()) return

    const t = setTimeout(() => {
      ultimo.current = limpio
      const params = new URLSearchParams()
      for (const [k, v] of Object.entries(conservar)) if (v) params.set(k, v)
      if (limpio) params.set(nombre, limpio)
      const qs = params.toString()
      startTransition(() => {
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
      })
    }, 250)
    return () => clearTimeout(t)
    // `conservar` llega como objeto nuevo en cada render del servidor: se
    // compara por contenido para no relanzar la búsqueda por eso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, pathname, nombre, JSON.stringify(conservar)])

  return (
    <div className="relative min-w-0 flex-1">
      <input
        type="search"
        name={nombre}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        // Enter no tiene que mandar nada: ya está buscando.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 pr-20 text-sm outline-none focus:border-stone-900"
      />
      {buscando && (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-stone-400">
          buscando…
        </span>
      )}
    </div>
  )
}
