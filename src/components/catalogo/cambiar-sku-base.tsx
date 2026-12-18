'use client'

import { useActionState, useEffect, useState } from 'react'
import { cambiarSkuBase, type EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import { skuConNuevaBase } from '@/lib/catalogo'

const inicial: EstadoABM = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm uppercase outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

/**
 * Cambiar la raíz del SKU de un producto, con todas sus variantes.
 *
 * Va en dos pasos: primero se escribe el SKU nuevo y se ve, variante por
 * variante, cómo va a quedar; recién después se confirma. Las variantes cuyo
 * SKU no sale de la raíz (cargadas a mano distinto) quedan como están, y se
 * avisa cuáles son.
 */
export function CambiarSkuBase({
  productoId,
  skuBase,
  skus,
}: {
  productoId: number
  skuBase: string
  skus: string[]
}) {
  const [abierto, setAbierto] = useState(false)
  const [revisando, setRevisando] = useState(false)
  const [nuevo, setNuevo] = useState(skuBase)
  const [estado, accion, pendiente] = useActionState(cambiarSkuBase, inicial)

  // Hecho el cambio, se pliega: el SKU base de arriba ya muestra el nuevo.
  useEffect(() => {
    if (estado.ok) {
      setRevisando(false)
      setAbierto(false)
    }
  }, [estado])

  const limpio = nuevo.trim().toUpperCase()
  const valido = /^[A-Z0-9-]+$/.test(limpio)
  const cambios = skus.map((sku) => ({ sku, nuevo: skuConNuevaBase(sku, skuBase, limpio) }))
  const seCambian = cambios.filter((c) => c.nuevo !== null)
  const quedan = cambios.filter((c) => c.nuevo === null)

  if (!abierto) {
    return (
      <div className="text-sm">
        {estado.ok && (
          <p role="status" className="mb-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
            {estado.ok}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setNuevo(skuBase)
            setAbierto(true)
          }}
          className="text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          Cambiar SKU base
        </button>
      </div>
    )
  }

  return (
    <form action={accion} className="space-y-3 rounded-md border border-stone-200 bg-stone-50 p-3 text-sm">
      <input type="hidden" name="id" value={productoId} />
      <input type="hidden" name="sku_base" value={limpio} />

      <label className="block max-w-xs">
        <span className="mb-1 block font-medium">SKU base nuevo</span>
        <input
          value={nuevo}
          onChange={(e) => {
            setNuevo(e.target.value)
            setRevisando(false)
          }}
          disabled={revisando}
          autoFocus
          className={`${campo} ${revisando ? 'bg-stone-100' : 'bg-white'}`}
        />
        <span className="mt-1 block text-xs text-stone-500">
          Hoy es <strong>{skuBase}</strong>. Letras, números y guiones.
        </span>
      </label>

      {!revisando ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!valido || limpio === skuBase}
            onClick={() => setRevisando(true)}
            className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-800 disabled:opacity-40"
          >
            Revisar el cambio
          </button>
          <button
            type="button"
            onClick={() => setAbierto(false)}
            className="rounded-md px-3 py-1.5 text-stone-600 hover:text-stone-900"
          >
            Cancelar
          </button>
          {limpio !== '' && !valido && (
            <span className="self-center text-xs text-red-700">
              Sólo letras, números y guiones.
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
            <p className="font-medium">
              Atención: el SKU base pasa de {skuBase} a {limpio}
              {seCambian.length > 0 &&
                ` y se ${seCambian.length === 1 ? 'renombra 1 variante' : `renombran ${seCambian.length} variantes`}`}
              .
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
              <li>El stock, los precios, las recetas y las fotos siguen igual: van por variante, no por SKU.</li>
              <li>Los pedidos ya hechos conservan el SKU viejo, el que tenían al venderse.</li>
              <li>
                Si cargás ventas o publicaciones a mano (Mercado Libre, planillas), desde ahora usá
                los SKUs nuevos.
              </li>
              <li>Un cliente que tenga una de estas variantes en el carrito la va a tener que volver a agregar.</li>
            </ul>
          </div>

          {seCambian.length > 0 && (
            <table className="text-xs">
              <thead>
                <tr className="text-left text-stone-500">
                  <th className="pr-4 font-medium">Antes</th>
                  <th className="pr-4 font-medium" aria-hidden />
                  <th className="font-medium">Después</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {seCambian.map((c) => (
                  <tr key={c.sku}>
                    <td className="pr-4 text-stone-500">{c.sku}</td>
                    <td className="pr-4 text-stone-400">→</td>
                    <td className="text-stone-900">{c.nuevo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {quedan.length > 0 && (
            <p className="text-xs text-stone-600">
              {quedan.length === 1 ? 'Ésta no empieza' : 'Éstas no empiezan'} con {skuBase} y{' '}
              {quedan.length === 1 ? 'queda' : 'quedan'} como está:{' '}
              <span className="font-mono">{quedan.map((c) => c.sku).join(', ')}</span>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pendiente}
              className="rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {pendiente ? 'Cambiando…' : 'Sí, cambiar todo'}
            </button>
            <button
              type="button"
              disabled={pendiente}
              onClick={() => setRevisando(false)}
              className="rounded-md px-3 py-1.5 text-stone-600 hover:text-stone-900"
            >
              Volver
            </button>
          </div>
        </div>
      )}

      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          {estado.error}
        </p>
      )}
    </form>
  )
}
