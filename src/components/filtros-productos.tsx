import type { ReactNode } from 'react'
import Link from 'next/link'
import type { FiltroAplicado } from '@/lib/filtro-productos'

type Eleccion = { cat: string; cap: string }

/**
 * Las filas de botones del filtro rápido: categoría, subcategorías y, con una
 * categoría elegida, capacidad.
 *
 * En las páginas del servidor cada botón es un link (`href`). Adentro de un
 * formulario que se está completando se usa `alElegir`, que no navega y no
 * pierde lo escrito.
 */
export function FiltrosProductos({
  filtro,
  href,
  alElegir,
}: {
  filtro: FiltroAplicado
  href?: (e: Eleccion) => string
  alElegir?: (e: Eleccion) => void
}) {
  const { niveles, capacidades, cap } = filtro
  const cat = filtro.cat ? String(filtro.cat) : ''
  if (niveles.length === 0) return null

  const chip = (clave: string, texto: string, activo: boolean, e: Eleccion) => {
    const clases = [
      'rounded-full border px-2.5 py-0.5 text-xs transition',
      activo
        ? 'border-stone-900 bg-stone-900 text-white'
        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400',
    ].join(' ')
    return href ? (
      <Link
        key={clave}
        href={href(e)}
        scroll={false}
        aria-current={activo ? 'true' : undefined}
        className={clases}
      >
        {texto}
      </Link>
    ) : (
      <button
        key={clave}
        type="button"
        onClick={() => alElegir?.(e)}
        aria-pressed={activo}
        className={clases}
      >
        {texto}
      </button>
    )
  }

  return (
    <div role="group" aria-label="Filtros" className="w-full space-y-2">
      {niveles.map((n, i) => (
        <Renglon key={n.padre ?? 'raiz'} titulo={i === 0 ? 'Categoría' : 'Subcategoría'}>
          {chip('todas', 'Todas', n.elegido === null, {
            cat: n.padre ? String(n.padre) : '',
            cap: '',
          })}
          {n.opciones.map((c) =>
            chip(String(c.id), c.nombre, n.elegido === c.id, { cat: String(c.id), cap: '' }),
          )}
        </Renglon>
      ))}
      {capacidades.length > 0 && (
        <Renglon titulo="Capacidad">
          {chip('todas', 'Todas', !cap, { cat, cap: '' })}
          {capacidades.map((v) => chip(`v-${v}`, v, cap === v, { cat, cap: v }))}
        </Renglon>
      )}
    </div>
  )
}

function Renglon({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-28 shrink-0 text-xs text-stone-500">{titulo}</span>
      {children}
    </div>
  )
}
