'use client'

import { useActionState } from 'react'
import { cotizar, type EstadoCotizacion } from '@/app/(panel)/panel/envios/acciones'
import { pesosExactos, fechaHora } from '@/lib/format'

const inicial: EstadoCotizacion = {}

const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

/** Cajas que se usan seguido, para no tipear las medidas cada vez. */
const CAJAS = [
  { nombre: 'Chica', alto: 10, ancho: 15, largo: 20 },
  { nombre: 'Mediana', alto: 20, ancho: 30, largo: 40 },
  { nombre: 'Grande', alto: 30, ancho: 40, largo: 60 },
]

const ETIQUETA_TIPO = { D: 'A domicilio', S: 'Retira en sucursal' } as const

function plazo(c: { diasMin: number | null; diasMax: number | null }): string | null {
  const { diasMin: a, diasMax: b } = c
  if (a == null && b == null) return null
  if (a == null || b == null || a === b) return `${a ?? b} días hábiles`
  return `${a} a ${b} días hábiles`
}

export function CalculadoraEnvio({ cpOrigen }: { cpOrigen: string }) {
  const [estado, accion, pendiente] = useActionState(cotizar, inicial)
  const v = estado.valores ?? {}

  // Las medidas se cargan desde las cajas tocando los inputs del form, sin
  // pasar a estado controlado: el form sigue funcionando sin JS.
  function usarCaja(form: HTMLFormElement | null, c: (typeof CAJAS)[number]) {
    if (!form) return
    for (const k of ['alto', 'ancho', 'largo'] as const) {
      const input = form.elements.namedItem(k) as HTMLInputElement | null
      if (input) input.value = String(c[k])
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        action={accion}
        className="space-y-4 rounded-lg border border-stone-200 bg-white p-5"
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="mb-1 block text-stone-600">CP de origen</span>
            <input
              name="cp_origen"
              defaultValue={v.cp_origen ?? cpOrigen}
              placeholder="1842"
              className={campo}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-stone-600">CP de destino</span>
            <input
              name="cp_destino"
              defaultValue={v.cp_destino}
              placeholder="5000"
              className={campo}
              required
              autoFocus
            />
          </label>
        </div>

        <label className="block text-sm">
          <span className="mb-1 block text-stone-600">Peso (kg)</span>
          <input
            name="peso_kg"
            defaultValue={v.peso_kg}
            inputMode="decimal"
            placeholder="1,5"
            className={campo}
            required
          />
          <span className="mt-1 block text-xs text-stone-500">Hasta 50 kg.</span>
        </label>

        <fieldset>
          <legend className="mb-1 text-sm text-stone-600">Medidas de la caja (cm)</legend>
          <div className="grid grid-cols-3 gap-3">
            {(['alto', 'ancho', 'largo'] as const).map((k) => (
              <label key={k} className="block text-sm">
                <span className="mb-1 block text-xs capitalize text-stone-500">{k}</span>
                <input
                  name={k}
                  defaultValue={v[k]}
                  inputMode="decimal"
                  className={campo}
                  required
                />
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {CAJAS.map((c) => (
              <button
                key={c.nombre}
                type="button"
                onClick={(e) => usarCaja(e.currentTarget.form, c)}
                className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600 hover:bg-stone-100"
              >
                {c.nombre} · {c.alto}×{c.ancho}×{c.largo}
              </button>
            ))}
          </div>
          <span className="mt-1 block text-xs text-stone-500">Hasta 200 cm por lado y 300 cm sumando los tres.</span>
        </fieldset>

        <button
          type="submit"
          disabled={pendiente}
          className="w-full rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Consultando al Correo…' : 'Cotizar'}
        </button>
      </form>

      <section aria-live="polite" className="space-y-3">
        {estado.error && (
          <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {estado.error}
          </p>
        )}

        {estado.cotizaciones && (
          <>
            <p className="text-sm text-stone-500">{estado.resumen}</p>
            <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
              {estado.cotizaciones.map((c) => (
                <li
                  key={`${c.tipo}-${c.producto}`}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div>
                    <p className="font-medium">{ETIQUETA_TIPO[c.tipo]}</p>
                    <p className="text-sm text-stone-500">
                      {c.producto}
                      {plazo(c) && ` · ${plazo(c)}`}
                    </p>
                  </div>
                  <p className="text-lg font-semibold tabular-nums">
                    {pesosExactos(c.precio)}
                  </p>
                </li>
              ))}
            </ul>
            {estado.validoHasta && (
              <p className="text-xs text-stone-500">
                Precio válido hasta {fechaHora(estado.validoHasta)}.
              </p>
            )}
          </>
        )}

        {!estado.error && !estado.cotizaciones && (
          <p className="rounded-lg border border-dashed border-stone-300 px-5 py-10 text-center text-sm text-stone-500">
            Cargá el destino, el peso y las medidas para ver cuánto sale.
          </p>
        )}
      </section>
    </div>
  )
}
