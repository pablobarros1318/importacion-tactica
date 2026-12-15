import Link from 'next/link'
import {
  borrarNovedad,
  cambiarNovedadActiva,
} from '@/app/(panel)/panel/promociones/acciones-novedades'
import { FormNovedad } from '@/components/promociones/form-novedad'
import { urlDeFoto } from '@/lib/imagenes'
import { COLUMNAS_NOVEDAD, normalizarNovedades, type Novedad } from '@/lib/novedades'
import type { createClient } from '@/lib/supabase/server'

type Supa = Awaited<ReturnType<typeof createClient>>

/** Todas, prendidas o no. `null` si la tabla todavía no existe. */
export async function leerNovedadesPanel(supabase: Supa): Promise<Novedad[] | null> {
  const { data, error } = await supabase
    .from('novedades')
    .select(COLUMNAS_NOVEDAD)
    .order('orden')
    .order('id')
  if (error) return null
  return normalizarNovedades(data)
}

function situacion(n: Novedad): { texto: string; clase: string } {
  const ahora = Date.now()
  if (!n.activa) return { texto: 'Apagada', clase: 'bg-stone-100 text-stone-600' }
  if (n.desde && new Date(n.desde).getTime() > ahora)
    return { texto: 'Programada', clase: 'bg-indigo-50 text-indigo-700' }
  if (n.hasta && new Date(n.hasta).getTime() <= ahora)
    return { texto: 'Vencida', clase: 'bg-amber-50 text-amber-700' }
  return { texto: 'En la tienda', clase: 'bg-emerald-50 text-emerald-700' }
}

const dia = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
      })
    : null

const nombreDe = (n: Novedad) =>
  n.tipo === 'imagen'
    ? n.alt || 'Imagen sin descripción'
    : [n.titulo, n.destacado].filter(Boolean).join(' ')

/**
 * El banner de novedades: el bajo, entre las ofertas y el catálogo completo.
 * Con varias láminas vigentes pasa a ser un carrusel, en el orden de la lista.
 */
export function SeccionNovedades({
  novedades,
  editar,
  creada,
}: {
  novedades: Novedad[] | null
  /** 'nueva' o el id de la que se edita. */
  editar?: string
  creada?: string
}) {
  if (novedades === null) {
    return (
      <section id="novedades" className="space-y-3 pt-4">
        <h2 className="text-lg font-semibold tracking-tight">Banner de novedades</h2>
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-6 py-8 text-center text-sm text-amber-800">
          Falta preparar la base: corré <code>supabase/novedades.sql</code> en el editor SQL de
          Supabase. Mientras tanto la tienda muestra el banner que está escrito en{' '}
          <code>src/lib/anuncios.ts</code>.
        </div>
      </section>
    )
  }

  const editando = editar ? novedades.find((n) => n.id === Number(editar)) : undefined
  const conForm = !!editando || editar === 'nueva'

  return (
    <section id="novedades" className="space-y-4 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Banner de novedades</h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500">
            El banner bajo de la tienda, entre las ofertas y el catálogo. Con más de una lámina
            prendida pasa a ser un carrusel, en el orden de esta lista. Sin ninguna, no aparece.
          </p>
        </div>
        {editar !== 'nueva' && (
          <Link
            href="/panel/promociones?novedad=nueva#novedades"
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            + Nueva novedad
          </Link>
        )}
      </div>

      {creada && !conForm && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          Listo, se creó la novedad.
        </p>
      )}

      {conForm && (
        <section className="rounded-lg border border-stone-200 bg-white px-4 py-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-medium">
              {editando ? `Editar: ${nombreDe(editando)}` : 'Nueva novedad'}
            </h3>
            <Link
              href="/panel/promociones#novedades"
              className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
            >
              Cerrar
            </Link>
          </div>
          <FormNovedad key={editando?.id ?? 'nueva'} novedad={editando} />
        </section>
      )}

      {novedades.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">
          Todavía no hay novedades. Creá la primera con «Nueva novedad».
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
          {novedades.map((n) => {
            const s = situacion(n)
            const miniatura = urlDeFoto(n.foto)
            return (
              <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div
                  className={[
                    'flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded border',
                    n.tipo === 'texto' && n.tema === 'claro'
                      ? 'border-amber-200 bg-amber-50'
                      : 'border-stone-700 bg-stone-800',
                  ].join(' ')}
                >
                  {miniatura ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={miniatura} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-[10px] uppercase tracking-wide text-amber-400">Texto</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{nombreDe(n)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${s.clase}`}>{s.texto}</span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-stone-500">
                    {n.tipo === 'imagen' ? 'Imagen propia' : (n.etiqueta ?? 'Texto con la marca')}
                    {(n.desde || n.hasta) && ' · '}
                    {n.desde && `desde el ${dia(n.desde)}`}
                    {n.desde && n.hasta && ' '}
                    {n.hasta && `hasta el ${dia(n.hasta)}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <form action={cambiarNovedadActiva}>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="activa" value={n.activa ? '0' : '1'} />
                    <button
                      type="submit"
                      className={[
                        'rounded-md px-3 py-1.5 text-xs font-medium',
                        n.activa
                          ? 'border border-stone-300 text-stone-700 hover:bg-stone-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700',
                      ].join(' ')}
                    >
                      {n.activa ? 'Apagar' : 'Prender'}
                    </button>
                  </form>
                  <Link
                    href={`/panel/promociones?novedad=${n.id}#novedades`}
                    className="rounded-md border border-stone-300 px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100"
                  >
                    Editar
                  </Link>
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-md px-2 py-1.5 text-xs text-stone-400 hover:text-red-700">
                      Borrar
                    </summary>
                    <form
                      action={borrarNovedad}
                      className="absolute right-0 z-10 mt-1 w-56 rounded-md border border-stone-200 bg-white p-3 text-xs shadow-lg"
                    >
                      <input type="hidden" name="id" value={n.id} />
                      <p className="text-stone-600">
                        ¿Borrarla con sus fotos? Si sólo querés que no se vea, apagala.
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
