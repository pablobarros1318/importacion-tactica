'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { guardarPromocion, type EstadoPromo } from '@/app/(panel)/panel/promociones/acciones'
import { ComboBusqueda } from '@/components/combo-busqueda'
import { aNumero } from '@/lib/format'
import type { PromoPanel } from '@/lib/promociones-panel'

const inicial: EstadoPromo = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type VarianteElegible = { variante_id: number; sku: string; nombre: string }

type Comp = { id?: number; cantidad: string; variantes: number[] }

/** "2026-12-31T23:59:59-03:00" → "2026-12-31", en hora de Argentina. */
function aDia(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}

/**
 * Alta y edición de una promoción.
 *
 * Lo que trae se arma por renglones: una cantidad y de qué productos puede
 * ser. Con un solo producto es fijo ("1 caja"); con varios, el cliente
 * reparte la cantidad entre ellos ("50 decants de 8 ml, tapa negra o
 * transparente, como quieras").
 */
export function FormPromocion({
  promo,
  variantes,
}: {
  promo?: PromoPanel
  variantes: VarianteElegible[]
}) {
  const router = useRouter()
  const [estado, accion, pendiente] = useActionState(guardarPromocion, inicial)
  const [comps, setComps] = useState<Comp[]>(
    promo?.componentes.length
      ? promo.componentes.map((c) => ({
          id: c.id,
          cantidad: String(c.cantidad),
          variantes: c.opciones.map((o) => o.variante_id),
        }))
      : [{ cantidad: '', variantes: [] }],
  )
  // Para vaciar el buscador después de elegir: se rehace con otra clave.
  const [vuelta, setVuelta] = useState(0)

  // Recién creada: se cierra el formulario y vuelve a la lista, con el aviso.
  // Si quedara abierto, parecería uno nuevo y guardar pisaría la que se creó.
  useEffect(() => {
    if (!promo && estado.id && estado.ok) router.replace(`/panel/promociones?creada=${estado.id}`)
  }, [estado, promo, router])

  const nombreDe = (id: number) => {
    const v = variantes.find((x) => x.variante_id === id)
    return v ? `${v.nombre} · ${v.sku}` : `#${id}`
  }
  const cambiar = (i: number, c: Comp) => setComps((x) => x.map((y, j) => (j === i ? c : y)))

  return (
    <form action={accion} className="space-y-4">
      {promo && <input type="hidden" name="id" value={promo.id} />}
      <input
        type="hidden"
        name="componentes"
        value={JSON.stringify(
          comps.map((c) => ({ id: c.id, cantidad: c.cantidad, variantes: c.variantes })),
        )}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Nombre</span>
          <input
            name="nombre"
            required
            defaultValue={promo?.nombre ?? ''}
            placeholder="Liquidación decants 8 ml × 50"
            className={campo}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Cartel <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            name="etiqueta"
            defaultValue={promo?.etiqueta ?? ''}
            placeholder="Liquidación, Combo, 2x1…"
            className={campo}
          />
        </label>

        <label className="text-sm sm:col-span-3">
          <span className="mb-1 block font-medium">
            Descripción <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            name="descripcion"
            defaultValue={promo?.descripcion ?? ''}
            placeholder="Hasta agotar stock, por discontinuación."
            className={campo}
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">Precio del paquete</span>
          <input
            name="precio"
            required
            inputMode="decimal"
            defaultValue={promo ? String(promo.precio).replace('.', ',') : ''}
            placeholder="20000"
            className={campo}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Desde <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input type="date" name="desde" defaultValue={aDia(promo?.desde ?? null)} className={campo} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Hasta <span className="font-normal text-stone-400">(opcional, inclusive)</span>
          </span>
          <input type="date" name="hasta" defaultValue={aDia(promo?.hasta ?? null)} className={campo} />
        </label>
      </div>

      <fieldset className="space-y-3 rounded-md border border-stone-200 p-3">
        <legend className="px-1 text-sm font-medium">Qué trae</legend>
        {comps.map((c, i) => (
          <div key={i} className="space-y-2 rounded-md bg-stone-50 p-3">
            <div className="flex flex-wrap items-end gap-2">
              <label className="w-28 text-sm">
                <span className="mb-1 block text-xs text-stone-500">Cantidad</span>
                <input
                  inputMode="decimal"
                  required
                  value={c.cantidad}
                  onChange={(e) => cambiar(i, { ...c, cantidad: e.target.value })}
                  placeholder="50"
                  className={campo}
                />
              </label>
              <label className="min-w-0 flex-1 text-sm">
                <span className="mb-1 block text-xs text-stone-500">
                  {c.variantes.length === 0
                    ? 'De qué producto'
                    : 'Sumar otra opción (el cliente elige entre ellas)'}
                </span>
                <ComboBusqueda
                  key={`${i}-${vuelta}`}
                  name={`_buscar_${i}`}
                  etiqueta="Buscar un producto por nombre o SKU"
                  opciones={variantes
                    .filter((v) => !c.variantes.includes(v.variante_id))
                    .map((v) => ({ valor: String(v.variante_id), etiqueta: v.nombre, detalle: v.sku }))}
                  alElegir={(v) => {
                    const id = Number(v)
                    if (id > 0) cambiar(i, { ...c, variantes: [...c.variantes, id] })
                    setVuelta((x) => x + 1)
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setComps((x) => (x.length === 1 ? x : x.filter((_, j) => j !== i)))}
                disabled={comps.length === 1}
                aria-label="Quitar este renglón"
                className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-30"
              >
                ✕
              </button>
            </div>

            {c.variantes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-stone-500">
                  {c.variantes.length === 1 ? 'Fijo:' : `A elegir entre ${c.variantes.length}:`}
                </span>
                {c.variantes.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2 py-0.5"
                  >
                    {nombreDe(id)}
                    <button
                      type="button"
                      onClick={() =>
                        cambiar(i, { ...c, variantes: c.variantes.filter((x) => x !== id) })
                      }
                      aria-label={`Sacar ${nombreDe(id)}`}
                      className="text-stone-400 hover:text-red-700"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setComps((x) => [...x, { cantidad: '', variantes: [] }])}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Agregar otro producto (para un combo)
        </button>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="activa" value="0" />
          <input
            type="checkbox"
            name="activa"
            value="1"
            defaultChecked={promo?.activa ?? false}
            className="h-4 w-4"
          />
          Prendida (se ve en la tienda)
        </label>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Orden
          <input
            name="orden"
            type="number"
            defaultValue={promo?.orden ?? 0}
            className="w-20 rounded-md border border-stone-300 px-2 py-1 text-sm"
          />
        </label>
      </div>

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

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : promo ? 'Guardar cambios' : 'Crear promoción'}
        </button>
        <Resumen comps={comps} />
      </div>
    </form>
  )
}

function Resumen({ comps }: { comps: Comp[] }) {
  const unidades = comps.reduce((a, c) => a + (aNumero(c.cantidad) || 0), 0)
  if (!unidades) return null
  return (
    <span className="text-xs text-stone-500">
      {unidades.toLocaleString('es-AR')} unidades en total por paquete
    </span>
  )
}
