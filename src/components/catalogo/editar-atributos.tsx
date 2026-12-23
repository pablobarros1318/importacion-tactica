'use client'

import { useActionState, useState } from 'react'
import { editarAtributosVariante, type EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import { sugerirSku } from '@/lib/catalogo'

const inicial: EstadoABM = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1 text-sm outline-none focus:border-stone-900'

/**
 * Editar los valores de atributo —y con ellos el SKU— de una variante ya creada.
 *
 * Muestra un campo por cada atributo que el producto define hoy, así una
 * variante creada antes de que se sumara un atributo nuevo puede completarlo.
 * Si a la variante le falta alguno, el botón lo avisa.
 *
 * El SKU se resugiere igual que al crear la variante mientras nadie lo
 * escriba a mano.
 */
export function EditarAtributos({
  varianteId,
  productoId,
  atributosProducto,
  valores,
  sku,
  skuBase,
  ordenSku,
}: {
  varianteId: number
  productoId: number
  atributosProducto: string[]
  valores: Record<string, string>
  sku: string
  skuBase: string
  /** El orden de los atributos adentro del SKU, que no es el de la jerarquía. */
  ordenSku: string[]
}) {
  const [abierto, setAbierto] = useState(false)
  const [estado, accion, pendiente] = useActionState(editarAtributosVariante, inicial)
  const [vals, setVals] = useState<string[]>(() =>
    atributosProducto.map((a) => valores?.[a] ?? ''),
  )
  const [skuNuevo, setSkuNuevo] = useState(sku)
  const [skuTocado, setSkuTocado] = useState(false)

  if (atributosProducto.length === 0) return null

  const faltan = atributosProducto.filter((a) => !(valores?.[a] ?? '').trim())

  const cambiar = (i: number, v: string) => {
    const nuevos = [...vals]
    nuevos[i] = v
    setVals(nuevos)
    if (!skuTocado) setSkuNuevo(sugerirSku(skuBase, ordenSku.map((a) => nuevos[atributosProducto.indexOf(a)] ?? '')))
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className={
          faltan.length
            ? 'text-xs font-medium text-amber-700 underline-offset-4 hover:underline'
            : 'text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline'
        }
      >
        {faltan.length ? `Completar ${faltan.join(', ')}` : 'Editar atributos'}
      </button>
    )
  }

  return (
    <form action={accion} className="flex w-full flex-wrap items-end gap-2">
      <input type="hidden" name="variante_id" value={varianteId} />
      <input type="hidden" name="producto_id" value={productoId} />
      {atributosProducto.map((a, i) => (
        <label key={a} className="min-w-32 flex-1 text-xs">
          <span className="mb-0.5 block font-medium capitalize text-stone-600">{a}</span>
          <input type="hidden" name="attr_nombre" value={a} />
          <input
            name="attr_valor"
            value={vals[i] ?? ''}
            onChange={(e) => cambiar(i, e.target.value)}
            aria-label={`${a} de ${sku}`}
            className={campo}
          />
        </label>
      ))}
      <label className="min-w-40 flex-1 text-xs">
        <span className="mb-0.5 block font-medium text-stone-600">SKU</span>
        <input
          name="sku"
          required
          value={skuNuevo}
          onChange={(e) => {
            setSkuNuevo(e.target.value.toUpperCase())
            setSkuTocado(true)
          }}
          className={`${campo} uppercase`}
        />
      </label>
      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : 'Guardar'}
      </button>
      <button
        type="button"
        onClick={() => setAbierto(false)}
        className="px-2 py-1 text-xs text-stone-500 hover:text-stone-900"
      >
        Cancelar
      </button>

      {skuNuevo !== sku && (
        <p className="w-full text-xs text-stone-500">
          El SKU pasa de <strong>{sku}</strong> a <strong>{skuNuevo || '—'}</strong>. Los
          pedidos ya hechos conservan el viejo.
        </p>
      )}
      {estado.error && (
        <p role="alert" className="w-full text-xs text-red-700">
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="w-full text-xs text-emerald-700">
          {estado.ok}
        </p>
      )}
    </form>
  )
}
