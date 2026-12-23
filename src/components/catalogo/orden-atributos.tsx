'use client'

import { useState } from 'react'
import { listaAtributos } from '@/lib/catalogo'

const boton =
  'rounded px-1.5 py-0.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30'

/**
 * Los atributos del producto en orden de jerarquía. Se guardan como siempre,
 * en un texto separado por comas; acá sólo se ordenan sin tener que escribirlo.
 */
export function OrdenAtributos({ inicial }: { inicial: string }) {
  const [lista, setLista] = useState(() => listaAtributos(inicial))
  const [nuevo, setNuevo] = useState('')

  const mover = (i: number, d: 1 | -1) =>
    setLista((l) => {
      const x = [...l]
      ;[x[i], x[i + d]] = [x[i + d], x[i]]
      return x
    })
  const yaEsta = (a: string) => lista.some((x) => x.toLowerCase() === a.toLowerCase())
  const agregar = () => {
    const suma = listaAtributos(nuevo).filter((a) => !yaEsta(a))
    if (suma.length) setLista((l) => [...l, ...suma])
    setNuevo('')
  }
  // Lo escrito y sin agregar también se guarda: si no, se perdería en silencio.
  const pendientes = listaAtributos(nuevo).filter((a) => !yaEsta(a))

  return (
    <div className="space-y-2">
      <input type="hidden" name="atributo_variante" value={[...lista, ...pendientes].join(', ')} />
      {lista.length > 0 && (
        <ol className="space-y-1">
          {lista.map((a, i) => (
            <li
              key={a}
              style={{ marginLeft: `${i * 1.25}rem` }}
              className="flex max-w-sm items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1"
            >
              <span className="mr-auto">
                <span className="mr-2 text-xs text-stone-400">{i + 1}</span>
                {a}
              </span>
              <button type="button" className={boton} disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${a}`}>
                ↑
              </button>
              <button type="button" className={boton} disabled={i === lista.length - 1} onClick={() => mover(i, 1)} aria-label={`Bajar ${a}`}>
                ↓
              </button>
              <button type="button" className={boton} onClick={() => setLista((l) => l.filter((_, j) => j !== i))} aria-label={`Quitar ${a}`}>
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex max-w-sm gap-2">
        <input
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              agregar()
            }
          }}
          aria-label="Agregar un atributo"
          placeholder={lista.length ? 'otro atributo' : 'capacidad'}
          className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900"
        />
        <button type="button" onClick={agregar} className="rounded-md border border-stone-300 px-3 text-sm hover:bg-stone-50">
          Agregar
        </button>
      </div>
    </div>
  )
}
