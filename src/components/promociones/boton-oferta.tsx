'use client'

import { useActionState } from 'react'
import { prenderOferta, type EstadoOferta } from '@/app/(panel)/panel/promociones/acciones-ofertas'

const inicial: EstadoOferta = {}

/** Prender o apagar una oferta, con el motivo a la vista si no se puede. */
export function BotonOferta({ id, activa }: { id: number; activa: boolean }) {
  const [estado, accion, pendiente] = useActionState(prenderOferta, inicial)
  return (
    <form action={accion}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="activa" value={activa ? '0' : '1'} />
      <button
        type="submit"
        disabled={pendiente}
        className={[
          'rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-60',
          activa
            ? 'border border-stone-300 text-stone-700 hover:bg-stone-100'
            : 'bg-emerald-600 text-white hover:bg-emerald-700',
        ].join(' ')}
      >
        {activa ? 'Apagar' : 'Prender'}
      </button>
      {estado.error && (
        <p role="alert" className="mt-1 max-w-56 text-xs text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  )
}
