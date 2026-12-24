'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { guardarOferta, type EstadoOferta } from '@/app/(panel)/panel/promociones/acciones-ofertas'
import { ComboBusqueda } from '@/components/combo-busqueda'
import type { VarianteElegible } from '@/components/promociones/form-promocion'
import type { OfertaPanel } from '@/lib/ofertas-panel'

const inicial: EstadoOferta = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

/** "2026-12-31T23:59:59-03:00" → "2026-12-31", en hora de Argentina. */
function aDia(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}

/** Alta y edición de una oferta: qué productos entran y a cuánto por cantidad. */
export function FormOferta({
  oferta,
  variantes,
}: {
  oferta?: OfertaPanel
  variantes: VarianteElegible[]
}) {
  const router = useRouter()
  const [estado, accion, pendiente] = useActionState(guardarOferta, inicial)
  // Los campos van controlados: React vacía los que no lo están al terminar la
  // acción, y con un error habría que escribir todo de nuevo.
  const [datos, setDatos] = useState({
    nombre: oferta?.nombre ?? '',
    etiqueta: oferta?.etiqueta ?? '',
    desde: aDia(oferta?.desde),
    hasta: aDia(oferta?.hasta),
    activa: oferta?.activa ?? false,
  })
  const poner = (k: keyof typeof datos, v: string | boolean) => setDatos((d) => ({ ...d, [k]: v }))
  const [elegidas, setElegidas] = useState<number[]>(
    oferta?.variantes.map((v) => v.variante_id) ?? [],
  )
  const [escalones, setEscalones] = useState<{ desde: string; precio: string }[]>(
    oferta?.escalas.length
      ? oferta.escalas.map((e) => ({ desde: String(e.desde), precio: String(e.precio).replace('.', ',') }))
      : [
          { desde: '', precio: '' },
          { desde: '', precio: '' },
        ],
  )
  // Para vaciar el buscador después de elegir: se rehace con otra clave.
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (estado.ok) router.replace('/panel/promociones?ofertaGuardada=1')
  }, [estado, router])

  const nombreDe = (id: number) => {
    const v =
      variantes.find((x) => x.variante_id === id) ??
      oferta?.variantes.find((x) => x.variante_id === id)
    return v ? `${v.nombre} · ${v.sku}` : `#${id}`
  }
  const cambiar = (i: number, k: 'desde' | 'precio', v: string) =>
    setEscalones((x) => x.map((e, j) => (j === i ? { ...e, [k]: v } : e)))

  return (
    <form action={accion} className="space-y-4">
      {oferta && <input type="hidden" name="id" value={oferta.id} />}
      <input type="hidden" name="variantes" value={JSON.stringify(elegidas)} />
      <input type="hidden" name="escalones" value={JSON.stringify(escalones)} />

      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Nombre</span>
          <input
            name="nombre"
            required
            value={datos.nombre}
            onChange={(e) => poner('nombre', e.target.value)}
            placeholder="Liquidación decants 8 ml"
            className={campo}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">
            Cartel <span className="font-normal text-stone-400">(si no, dice «Promo»)</span>
          </span>
          <input
            name="etiqueta"
            value={datos.etiqueta}
            onChange={(e) => poner('etiqueta', e.target.value)}
            placeholder="Liquidación"
            className={campo}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">
            Desde <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            type="date"
            name="desde"
            value={datos.desde}
            onChange={(e) => poner('desde', e.target.value)}
            className={campo}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">
            Hasta <span className="font-normal text-stone-400">(opcional, inclusive)</span>
          </span>
          <input
            type="date"
            name="hasta"
            value={datos.hasta}
            onChange={(e) => poner('hasta', e.target.value)}
            className={campo}
          />
        </label>
      </div>

      <fieldset className="space-y-2 rounded-md border border-stone-200 p-3">
        <legend className="px-1 text-sm font-medium">Qué productos entran</legend>
        <p className="text-xs text-stone-500">
          Todos comparten estos precios y suman cantidad entre sí. Si un tamaño tiene otro precio,
          hacele su propia promoción.
        </p>
        <ComboBusqueda
          key={vuelta}
          name="_buscar"
          etiqueta="Buscar un producto por nombre o SKU"
          opciones={variantes
            .filter((v) => !elegidas.includes(v.variante_id))
            .map((v) => ({ valor: String(v.variante_id), etiqueta: v.nombre, detalle: v.sku }))}
          alElegir={(v) => {
            const id = Number(v)
            if (id > 0) setElegidas((x) => [...x, id])
            setVuelta((x) => x + 1)
          }}
        />
        <div className="flex flex-wrap gap-1.5 text-xs">
          {elegidas.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2 py-0.5"
            >
              {nombreDe(id)}
              <button
                type="button"
                onClick={() => setElegidas((x) => x.filter((y) => y !== id))}
                aria-label={`Sacar ${nombreDe(id)}`}
                className="text-stone-400 hover:text-red-700"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2 rounded-md border border-stone-200 p-3">
        <legend className="px-1 text-sm font-medium">Precios por cantidad</legend>
        {escalones.map((e, i) => (
          <div key={i} className="flex items-end gap-2">
            <label className="w-32 text-sm">
              <span className="mb-1 block text-xs text-stone-500">Desde (unidades)</span>
              <input
                inputMode="decimal"
                value={e.desde}
                onChange={(x) => cambiar(i, 'desde', x.target.value)}
                placeholder={i === 0 ? '50' : '100'}
                className={campo}
              />
            </label>
            <label className="w-40 text-sm">
              <span className="mb-1 block text-xs text-stone-500">Precio por unidad</span>
              <input
                inputMode="decimal"
                value={e.precio}
                onChange={(x) => cambiar(i, 'precio', x.target.value)}
                placeholder={i === 0 ? '400' : '350'}
                className={campo}
              />
            </label>
            <button
              type="button"
              onClick={() => setEscalones((x) => x.filter((_, j) => j !== i))}
              disabled={escalones.length === 1}
              aria-label="Quitar este escalón"
              className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setEscalones((x) => [...x, { desde: '', precio: '' }])}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Agregar escalón
        </button>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="activa"
          value="1"
          checked={datos.activa}
          onChange={(e) => poner('activa', e.target.checked)}
          className="h-4 w-4"
        />
        Prendida (se cobra y se ve en la tienda)
      </label>

      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : oferta ? 'Guardar cambios' : 'Crear promoción'}
      </button>
    </form>
  )
}
