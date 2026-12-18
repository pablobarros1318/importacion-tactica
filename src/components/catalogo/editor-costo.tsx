'use client'

import { useActionState, useState } from 'react'
import { fijarCosto } from '@/app/(panel)/panel/catalogo/acciones'
import type { EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import { CampoDecimal } from '@/components/campo-decimal'
import { pesosCosto, dolares } from '@/lib/format'
import type { CostoDolar } from '@/lib/dolar'

const inicial: EstadoABM = {}

export type Desglose = {
  sku: string
  cantidad: number
  costo: number
  subtotal: number
}

/**
 * El costo se edita sólo donde tiene sentido editarlo.
 *
 * Un insumo o un producto simple lleva el costo que se le carga (o el que trae
 * la importación). Un armado NO: su costo es la suma de su receta, así que se
 * muestra el desglose y se explica dónde tocar.
 *
 * El costo se puede cargar en dólares (queda en dólares y se pasa a pesos con
 * el dólar del día) o en pesos (queda fijo, no se mueve con el dólar).
 */
export function EditorCosto({
  varianteId,
  productoId,
  costo,
  esArmado,
  desglose,
  enDolares = null,
  dolarHoy = null,
}: {
  varianteId: number
  productoId: number
  costo: number
  esArmado: boolean
  desglose: Desglose[]
  enDolares?: CostoDolar | null
  dolarHoy?: number | null
}) {
  const [estado, accion, pendiente] = useActionState(fijarCosto, inicial)
  const enUsd = enDolares?.costo_usd != null
  const [moneda, setMoneda] = useState<'USD' | 'ARS'>(
    (estado.valores?.moneda as 'USD' | 'ARS' | undefined) ?? (enUsd ? 'USD' : 'ARS'),
  )
  const precioDolar = (n: number) =>
    n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  if (esArmado) {
    const suma = desglose.reduce((a, d) => a + Number(d.subtotal), 0)
    return (
      <div className="rounded-md bg-stone-50 px-3 py-2 text-sm">
        <p>
          Costo{' '}
          <strong className="font-medium">
            {pesosCosto(enDolares?.costo_hoy ?? costo)}
          </strong>
          {enDolares && enDolares.parte_usd > 0 && (
            <span className="ml-2 text-xs text-stone-500 tabular-nums">
              hoy: {dolares(enDolares.parte_usd)}
              {enDolares.parte_ars > 0 && ` + ${pesosCosto(enDolares.parte_ars)}`} · al
              armar la receta {pesosCosto(costo)}
            </span>
          )}
          <span className="ml-2 text-xs text-stone-500">
            se calcula desde la receta, no se carga a mano
          </span>
        </p>
        {desglose.length > 0 ? (
          <ul className="mt-2 space-y-0.5 text-xs text-stone-600">
            {desglose.map((d) => (
              <li key={d.sku} className="tabular-nums">
                {d.sku} × {Number(d.cantidad)} · {pesosCosto(Number(d.costo))} ={' '}
                {pesosCosto(Number(d.subtotal))}
              </li>
            ))}
            <li className="border-t border-stone-200 pt-0.5 tabular-nums font-medium">
              Total {pesosCosto(suma)}
            </li>
          </ul>
        ) : (
          <p className="mt-1 text-xs text-stone-500">
            Cargale la receta y el costo aparece solo.
          </p>
        )}
        <p className="mt-2 text-xs text-stone-500">
          Si cambia el costo de un insumo, este se actualiza solo. La rotura no
          lo modifica: la merma es sólo estadística.
        </p>
      </div>
    )
  }

  return (
    <form action={accion} className="rounded-md bg-stone-50 px-3 py-2">
      <input type="hidden" name="variante_id" value={varianteId} />
      <input type="hidden" name="producto_id" value={productoId} />
      <input type="hidden" name="moneda" value={moneda} />

      {enUsd && enDolares && (
        <p className="mb-2 text-sm tabular-nums">
          <strong className="font-medium">{dolares(enDolares.costo_usd)}</strong>
          {enDolares.costo_hoy != null && (
            <span className="ml-2 text-stone-600">
              = {pesosCosto(enDolares.costo_hoy)} hoy
              {dolarHoy != null && (
                <span className="text-xs text-stone-400"> (dólar ${precioDolar(dolarHoy)})</span>
              )}
            </span>
          )}
          <span className="block text-xs text-stone-500">
            Entró a {pesosCosto(costo)}
            {enDolares.dolar_entrada != null &&
              ` con el dólar a $${precioDolar(enDolares.dolar_entrada)}`}
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">Moneda</span>
          <div className="flex rounded-md border border-stone-300 p-0.5">
            {(['USD', 'ARS'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMoneda(m)}
                aria-pressed={moneda === m}
                className={[
                  'rounded px-2.5 py-1 text-sm',
                  moneda === m ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
                ].join(' ')}
              >
                {m === 'USD' ? 'US$' : '$'}
              </button>
            ))}
          </div>
        </div>
        <label className="w-36 text-sm">
          <span className="mb-1 block text-xs text-stone-500">
            Costo unitario {moneda === 'USD' ? 'en dólares' : 'en pesos'}
          </span>
          <CampoDecimal
            key={moneda}
            name="costo"
            required
            defaultValue={
              estado.valores?.costo ??
              (moneda === 'USD'
                ? enDolares?.costo_usd != null
                  ? String(enDolares.costo_usd)
                  : ''
                : costo > 0
                  ? String(costo)
                  : '')
            }
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
          />
        </label>
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">
            Motivo <span className="text-stone-400">(opcional)</span>
          </span>
          <input
            name="motivo"
            placeholder="subió el proveedor, nuevo tipo de cambio…"
            defaultValue={estado.valores?.motivo ?? ''}
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar costo'}
        </button>

        {estado.error && (
          <p role="alert" className="w-full text-sm text-red-700">
            {estado.error}
          </p>
        )}
        {estado.ok && (
          <p role="status" className="w-full text-sm text-emerald-700">
            {estado.ok}
          </p>
        )}
      </div>

      <p className="mt-2 text-xs text-stone-500">
        Es lo que te cuesta a vos cada unidad. Se usa para el margen. En
        dólares, en Precios se pasa a pesos con el dólar del día; en pesos queda
        fijo. Cuando recibas un embarque en dólares, se actualiza solo.
        {moneda === 'USD' && dolarHoy == null && (
          <span className="block text-amber-700">
            Todavía no hay dólar cargado: cargalo en Precios para poder guardar en dólares.
          </span>
        )}
      </p>
    </form>
  )
}
