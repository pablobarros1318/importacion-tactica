'use client'

import { useActionState, useState } from 'react'
import { guardarCajas, type EstadoCajas } from '@/app/(panel)/panel/reportes/mes/acciones'
import { CAJAS } from '@/lib/cajas'

export type CategoriaConCaja = { id: number; etiqueta: string; raiz: boolean; caja: string }

const inicial: EstadoCajas = {}

/** Qué categorías de productos son Lumau y cuáles 3D. */
export function FormCajas({ categorias }: { categorias: CategoriaConCaja[] }) {
  const [estado, accion, pendiente] = useActionState(guardarCajas, inicial)
  const [cajas, setCajas] = useState<Record<number, string>>(() =>
    Object.fromEntries(categorias.map((c) => [c.id, c.caja])),
  )

  // Al terminar la acción React reinicia el formulario y los desplegables
  // vuelven a la primera opción aunque el estado diga otra cosa: se rearman.
  const [visto, setVisto] = useState(estado)
  const [clave, setClave] = useState(0)
  if (estado !== visto) {
    setVisto(estado)
    setClave((k) => k + 1)
  }

  return (
    <form key={clave} action={accion} className="space-y-3">
      <ul className="divide-y divide-stone-100">
        {categorias.map((c) => (
          <li key={c.id}>
            <label className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span className={c.raiz ? 'font-medium' : 'text-stone-600'}>{c.etiqueta}</span>
              <select
                name={`cat_${c.id}`}
                value={cajas[c.id]}
                onChange={(e) => setCajas((v) => ({ ...v, [c.id]: e.target.value }))}
                className="rounded-md border border-stone-300 px-2 py-1 text-sm"
              >
                <option value="">{c.raiz ? 'Importación Táctica' : 'Igual que la de arriba'}</option>
                {CAJAS.filter((k) => !c.raiz || k.valor !== 'general').map((k) => (
                  <option key={k.valor} value={k.valor}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      {estado.error && (
        <p role="alert" className="text-sm text-red-700">
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {estado.ok}
        </p>
      )}
      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : 'Guardar la separación'}
      </button>
    </form>
  )
}
