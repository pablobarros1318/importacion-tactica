'use client'

import { useActionState, useState } from 'react'
import {
  guardarDolarManual,
  guardarMargenMinimo,
  type EstadoDolar,
} from '@/app/(panel)/panel/precios/acciones'
import { CampoDecimal } from '@/components/campo-decimal'

const inicial: EstadoDolar = {}
const campo =
  'w-28 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900'
const boton =
  'rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60'

/**
 * Arriba de Precios: el dólar con el que se está leyendo el costo de hoy y el
 * margen mínimo por debajo del cual se avisa. Ninguno de los dos cambia un
 * precio.
 */
export function BarraDolar({
  venta,
  fechaTexto,
  fuente,
  margenMinimo,
}: {
  venta: number | null
  fechaTexto: string | null
  fuente: string | null
  margenMinimo: number
}) {
  const [editandoDolar, setEditandoDolar] = useState(false)
  const [editandoMargen, setEditandoMargen] = useState(false)
  const [estD, accD, pendD] = useActionState(guardarDolarManual, inicial)
  const [estM, accM, pendM] = useActionState(guardarMargenMinimo, inicial)

  const precio = (n: number) =>
    n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  return (
    <section className="space-y-2 rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {editandoDolar ? (
          <form
            action={async (fd) => {
              await accD(fd)
              setEditandoDolar(false)
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-stone-500">Dólar oficial hoy $</span>
            <CampoDecimal
              name="venta"
              required
              defaultValue={venta != null ? String(venta) : ''}
              className={campo}
            />
            <button type="submit" disabled={pendD} className={boton}>
              {pendD ? 'Guardando…' : 'Guardar'}
            </button>
            <button
              type="button"
              onClick={() => setEditandoDolar(false)}
              className="text-stone-500 hover:text-stone-900"
            >
              Cancelar
            </button>
          </form>
        ) : (
          <p>
            <span className="text-stone-500">Dólar oficial </span>
            {venta != null ? (
              <>
                <strong className="font-semibold tabular-nums">${precio(venta)}</strong>
                <span className="ml-2 text-xs text-stone-400">
                  {fechaTexto}
                  {fuente === 'manual' ? ' · cargado a mano' : ' · automático'}
                </span>
              </>
            ) : (
              <span className="text-amber-700">todavía sin cargar</span>
            )}
            <button
              type="button"
              onClick={() => setEditandoDolar(true)}
              className="ml-3 text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
            >
              cambiar
            </button>
          </p>
        )}

        {editandoMargen ? (
          <form
            action={async (fd) => {
              await accM(fd)
              setEditandoMargen(false)
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-stone-500">Avisar debajo de</span>
            <CampoDecimal name="margen" required defaultValue={String(margenMinimo)} className={campo} />
            <span className="text-stone-500">% sobre el costo</span>
            <button type="submit" disabled={pendM} className={boton}>
              {pendM ? 'Guardando…' : 'Guardar'}
            </button>
            <button
              type="button"
              onClick={() => setEditandoMargen(false)}
              className="text-stone-500 hover:text-stone-900"
            >
              Cancelar
            </button>
          </form>
        ) : (
          <p>
            <span className="text-stone-500">Aviso si el margen baja de </span>
            <strong className="font-semibold tabular-nums">
              {margenMinimo.toLocaleString('es-AR', { maximumFractionDigits: 2 })}%
            </strong>
            <button
              type="button"
              onClick={() => setEditandoMargen(true)}
              className="ml-3 text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
            >
              cambiar
            </button>
          </p>
        )}
      </div>

      {(estD.error || estM.error) && (
        <p role="alert" className="text-red-700">
          {estD.error ?? estM.error}
        </p>
      )}
      {(estD.ok || estM.ok) && (
        <p role="status" className="text-emerald-700">
          {estD.ok ?? estM.ok}
        </p>
      )}

      <p className="text-xs text-stone-500">
        El costo de lo importado está en dólares y se pasa a pesos con este
        dólar. Si algún producto queda debajo del margen, te llega un aviso: los
        precios no se cambian solos.
      </p>
    </section>
  )
}
