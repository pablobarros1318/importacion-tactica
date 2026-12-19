'use client'

import { useActionState, useState } from 'react'
import { CampoDecimal } from '@/components/campo-decimal'
import { corregirCostos, type EstadoImp } from '@/app/(panel)/panel/importaciones/acciones'
import { aNumero, dolares, pesosCosto } from '@/lib/format'

const inicial: EstadoImp = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-right text-sm tabular-nums outline-none focus:border-stone-900'

// Como se escribe acá: con coma decimal.
const comoTexto = (i: { costo: number }) => String(i.costo).replace('.', ',')

export type CostoRecibido = { sku: string; producto: string; costo: number }

/**
 * Corregir el costo de origen de un embarque ya recibido. Queda cerrado hasta
 * que se pide: es una corrección, no algo de todos los días.
 */
export function CorregirCostos({
  importacionId,
  items,
  moneda,
  tipoCambio,
}: {
  importacionId: number
  items: CostoRecibido[]
  moneda: 'USD' | 'ARS'
  /** El tipo de cambio con que se recibió (en pesos, 1). */
  tipoCambio: number
}) {
  const enUsd = moneda === 'USD'
  const [abierto, setAbierto] = useState(false)
  const [estado, accion, pendiente] = useActionState(
    async (prev: EstadoImp, fd: FormData) => {
      const r = await corregirCostos(prev, fd)
      if (r.ok) setAbierto(false)
      return r
    },
    inicial,
  )
  const [valores, setValores] = useState<string[]>(() => items.map(comoTexto))

  if (!abierto) {
    return (
      <div className="space-y-2">
        {estado.ok && (
          <p
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          >
            {estado.ok}
          </p>
        )}
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          Corregir costos
        </button>
      </div>
    )
  }

  return (
    <form
      action={accion}
      className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3"
    >
      <input type="hidden" name="importacion_id" value={importacionId} />
      <p className="text-xs text-stone-600">
        Costo unitario {enUsd ? 'en dólares' : 'en pesos'}, como en la factura.
        Las cantidades y el stock no cambian. Si este es el último embarque que
        trajo el producto, su costo actual y el de los armados que lo usan se
        actualizan.
        {enUsd && tipoCambio > 1 &&
          ` En pesos se calcula con el dólar con que entró ($${tipoCambio.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`}
      </p>

      <div className="divide-y divide-stone-200">
        {items.map((it, i) => {
          const n = aNumero(valores[i])
          const cambio = Number.isFinite(n) && Math.abs(n - it.costo) > 1e-9
          return (
            <div key={it.sku} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <input type="hidden" name="costo_sku" value={it.sku} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="break-words">{it.producto}</span>
                <span className="ml-2 text-xs text-stone-400">{it.sku}</span>
              </span>
              <span className="w-24 text-right text-xs tabular-nums text-stone-400">
                {cambio ? `antes ${enUsd ? dolares(it.costo) : pesosCosto(it.costo)}` : ''}
              </span>
              <label className="w-28">
                <span className="sr-only">Costo de {it.producto}</span>
                <CampoDecimal
                  name="costo_valor"
                  value={valores[i]}
                  onChange={(v) =>
                    setValores((x) => x.map((y, j) => (j === i ? v : y)))
                  }
                  required
                  className={campo}
                />
              </label>
              {enUsd && tipoCambio > 1 && (
                <span className="w-24 text-right text-xs tabular-nums text-stone-500">
                  {Number.isFinite(n) ? `≈ ${pesosCosto(n * tipoCambio)}` : ''}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {estado.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar costos'}
        </button>
        <button
          type="button"
          onClick={() => {
            setValores(items.map(comoTexto))
            setAbierto(false)
          }}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
