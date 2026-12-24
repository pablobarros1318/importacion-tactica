import Link from 'next/link'
import { borrarOferta } from '@/app/(panel)/panel/promociones/acciones-ofertas'
import { BotonOferta } from '@/components/promociones/boton-oferta'
import { FormOferta } from '@/components/promociones/form-oferta'
import type { VarianteElegible } from '@/components/promociones/form-promocion'
import { numero, pesos } from '@/lib/format'
import type { OfertaPanel } from '@/lib/ofertas-panel'

/** Las promociones por cantidad: escalones promocionales que se aplican solos. */
export function SeccionOfertas({
  ofertas,
  variantes,
  editar,
  guardada,
  situacion,
}: {
  /** Null si falta correr supabase/ofertas.sql. */
  ofertas: OfertaPanel[] | null
  variantes: VarianteElegible[]
  /** El id que se edita, o "nueva". */
  editar?: string
  guardada: boolean
  situacion: (o: OfertaPanel) => { texto: string; clase: string }
}) {
  const editando = ofertas?.find((o) => o.id === Number(editar))
  const conForm = !!ofertas && (editar === 'nueva' || !!editando)

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Precios por cantidad</h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500">
            Escalones promocionales por unidad. Se aplican solos: en la tienda se ve el precio de
            lista tachado y al lado el promocional. Lo que está acá no suma para el escalón de los
            demás productos de su línea.
          </p>
        </div>
        {ofertas && editar !== 'nueva' && (
          <Link
            href="/panel/promociones?oferta=nueva"
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            + Nuevo precio por cantidad
          </Link>
        )}
      </div>

      {!ofertas && (
        <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-6 py-6 text-center text-sm text-amber-800">
          Falta preparar la base: corré <code>supabase/ofertas.sql</code> en el editor SQL de
          Supabase.
        </p>
      )}

      {guardada && !conForm && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          Promoción guardada.
        </p>
      )}

      {conForm && (
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-medium">
              {editando ? `Editar: ${editando.nombre}` : 'Nuevo precio por cantidad'}
            </h3>
            <Link
              href="/panel/promociones"
              className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
            >
              Cerrar
            </Link>
          </div>
          <FormOferta key={editando?.id ?? 'nueva'} oferta={editando} variantes={variantes} />
        </div>
      )}

      {ofertas && ofertas.length === 0 && !conForm && (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-8 text-center text-sm text-stone-500">
          Todavía no hay ninguna.
        </p>
      )}

      {ofertas && ofertas.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
          {ofertas.map((o) => {
            const s = situacion(o)
            return (
              <li key={o.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{o.nombre}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${s.clase}`}>{s.texto}</span>
                  </p>
                  <p className="mt-0.5 text-sm tabular-nums">
                    {o.escalas
                      .map((e) => `desde ${numero(e.desde)}: ${pesos(e.precio)} c/u`)
                      .join(' · ')}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {o.variantes.map((v) => v.nombre).join(' / ')}
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <BotonOferta id={o.id} activa={o.activa} />
                  <Link
                    href={`/panel/promociones?oferta=${o.id}`}
                    className="rounded-md border border-stone-300 px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100"
                  >
                    Editar
                  </Link>
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-md px-2 py-1.5 text-xs text-stone-400 hover:text-red-700">
                      Borrar
                    </summary>
                    <form
                      action={borrarOferta}
                      className="absolute right-0 z-10 mt-1 w-56 rounded-md border border-stone-200 bg-white p-3 text-xs shadow-lg"
                    >
                      <input type="hidden" name="id" value={o.id} />
                      <p className="text-stone-600">
                        ¿Borrarla? Los pedidos ya hechos no cambian. Si sólo querés frenarla,
                        apagala.
                      </p>
                      <button
                        type="submit"
                        className="mt-2 rounded-md bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800"
                      >
                        Sí, borrar
                      </button>
                    </form>
                  </details>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
