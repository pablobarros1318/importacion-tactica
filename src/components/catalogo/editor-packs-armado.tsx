'use client'

import { useActionState } from 'react'
import {
  guardarPacksArmado,
  type EstadoABM,
} from '@/app/(panel)/panel/catalogo/acciones'

const inicial: EstadoABM = {}

/**
 * En qué tamaños se cierra un armado: "50, 100". Vacío es que se arma suelto.
 *
 * No es un precio ni una forma de venta —eso siguen siendo los escalones—:
 * es para poder registrar "armé 3 packs de 50" y saber, al preparar un
 * pedido, si lo que hay está suelto o cerrado en packs.
 */
export function EditorPacksArmado({
  varianteId,
  productoId,
  tamanios,
}: {
  varianteId: number
  productoId: number
  tamanios: number[]
}) {
  const [estado, accion, pendiente] = useActionState(guardarPacksArmado, inicial)

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="variante_id" value={varianteId} />
      <input type="hidden" name="producto_id" value={productoId} />

      <label className="block text-sm">
        <span className="mb-1 block text-xs text-stone-500">
          Tamaños de pack, en unidades, separados por coma
        </span>
        <input
          name="tamanios"
          inputMode="numeric"
          defaultValue={estado.valores?.tamanios ?? tamanios.join(', ')}
          placeholder="50, 100"
          className="w-48 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900"
        />
        <span className="mt-1 block text-xs text-stone-500">
          Dejalo vacío si se arma sólo suelta. El precio no cambia: sigue por escalones.
        </span>
      </label>

      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {estado.ok}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : 'Guardar packs'}
      </button>
    </form>
  )
}
