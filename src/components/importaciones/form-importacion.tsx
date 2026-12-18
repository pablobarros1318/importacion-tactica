'use client'

import { useActionState, useState } from 'react'
import { guardarImportacion, type EstadoImp } from '@/app/(panel)/panel/importaciones/acciones'

const inicial: EstadoImp = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type Opcion = { id: number; nombre: string }

export type Importacion = {
  id: number
  codigo: string
  transporte: string | null
  moneda_origen: string
  tipo_cambio: number
  fecha_pedido: string | null
  fecha_embarque: string | null
  fecha_arribo: string | null
  sede_recepcion_id: number | null
  notas: string | null
}

export const TRANSPORTES = [
  { valor: 'aereo', label: 'Avión' },
  { valor: 'maritimo', label: 'Barco' },
  { valor: 'courier', label: 'Courier' },
  { valor: 'terrestre', label: 'Camión' },
]

export function FormImportacion({
  importacion,
  sedes,
  soloLectura = false,
  codigoSugerido,
  dolarHoy,
}: {
  importacion?: Importacion
  sedes: Opcion[]
  soloLectura?: boolean
  /** Para un embarque nuevo: el próximo IMP-AAAA-NNN. Se puede pisar. */
  codigoSugerido?: string
  /** El dólar oficial de hoy, como referencia al cargar el tipo de cambio. */
  dolarHoy?: number | null
}) {
  const [estado, accion, pendiente] = useActionState(guardarImportacion, inicial)
  const esNueva = !importacion
  // Por defecto en dólares. Un embarque viejo en otra moneda extranjera
  // también se toma como dólares.
  const [moneda, setMoneda] = useState<'USD' | 'ARS'>(
    (estado.valores?.moneda_origen ?? importacion?.moneda_origen ?? 'USD').toUpperCase() === 'ARS'
      ? 'ARS'
      : 'USD',
  )
  const v = (k: keyof Importacion) => {
    const x = importacion?.[k]
    return x === null || x === undefined ? '' : String(x)
  }

  if (soloLectura) {
    return (
      <p className="rounded-md bg-stone-50 px-3 py-2 text-sm text-stone-600">
        Este embarque ya se recibió: sus costos se aplicaron al stock, así que no
        se puede editar. Si algo salió mal, corregilo con un ajuste de stock.
      </p>
    )
  }

  return (
    <form action={accion} className="space-y-4">
      {importacion && <input type="hidden" name="id" value={importacion.id} />}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Código</span>
          <input
            name="codigo"
            required
            placeholder="IMP-2026-001"
            defaultValue={estado.valores?.codigo ?? (v('codigo') || codigoSugerido)}
            className={`${campo} uppercase`}
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">¿Cómo viaja?</span>
          <select
            name="transporte"
            defaultValue={estado.valores?.transporte ?? v('transporte')}
            className={campo}
          >
            <option value="">— sin indicar —</option>
            {TRANSPORTES.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-stone-500">
            Es lo que permite comparar cuánto se rompe por cada vía.
          </span>
        </label>

        <fieldset className="text-sm sm:col-span-2">
          <legend className="mb-1 block font-medium">¿Cómo cargás los costos?</legend>
          <div className="flex rounded-md border border-stone-300 p-0.5 sm:w-fit">
            {([
              { valor: 'USD', label: 'En dólares' },
              { valor: 'ARS', label: 'En pesos' },
            ] as const).map((m) => (
              <label
                key={m.valor}
                className={[
                  'flex-1 cursor-pointer rounded px-3 py-1.5 text-center text-sm sm:flex-none',
                  moneda === m.valor
                    ? 'bg-stone-900 font-medium text-white'
                    : 'text-stone-600 hover:bg-stone-100',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="moneda_origen"
                  value={m.valor}
                  checked={moneda === m.valor}
                  onChange={() => setMoneda(m.valor)}
                  className="sr-only"
                />
                {m.label}
              </label>
            ))}
          </div>
          <span className="mt-1 block text-xs text-stone-500">
            {moneda === 'USD' ? (
              <>
                {dolarHoy != null ? (
                  <>
                    Dólar oficial hoy{' '}
                    <strong className="font-medium tabular-nums text-stone-700">
                      ${dolarHoy.toLocaleString('es-AR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                    .{' '}
                  </>
                ) : (
                  <span className="text-amber-700">
                    Todavía no hay dólar oficial cargado (se carga en Precios).{' '}
                  </span>
                )}
                No hace falta cargar el tipo de cambio: se fija solo con el dólar
                oficial del día que recibís el embarque. El costo queda en dólares
                y en Precios se pasa a pesos con el dólar de cada día.
              </>
            ) : (
              'Los costos quedan en pesos y no se mueven con el dólar.'
            )}
          </span>
        </fieldset>

        <label className="text-sm">
          <span className="mb-1 block font-medium">Entra por</span>
          <select name="sede_recepcion_id" defaultValue={v('sede_recepcion_id')} className={campo}>
            <option value="">— la central —</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">Fecha de pedido</span>
          <input type="date" name="fecha_pedido" defaultValue={v('fecha_pedido')} className={campo} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Embarque</span>
          <input
            type="date"
            name="fecha_embarque"
            defaultValue={estado.valores?.fecha_embarque ?? v('fecha_embarque')}
            className={campo}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Arribo</span>
          <input
            type="date"
            name="fecha_arribo"
            defaultValue={estado.valores?.fecha_arribo ?? v('fecha_arribo')}
            className={campo}
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block font-medium">
          Notas <span className="font-normal text-stone-400">(opcional)</span>
        </span>
        <input
          name="notas"
          defaultValue={estado.valores?.notas ?? v('notas')}
          className={campo}
        />
      </label>

      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {estado.ok}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : esNueva ? 'Crear embarque' : 'Guardar cambios'}
      </button>
    </form>
  )
}
