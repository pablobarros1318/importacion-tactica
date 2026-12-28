import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import {
  ArbolCategorias,
  type CategoriaPanel,
} from '@/components/catalogo/arbol-categorias'
import { EditorFotos, type Foto } from '@/components/catalogo/editor-fotos'
import { EditorDescripcion } from '@/components/catalogo/editor-descripcion'
import { conSangria } from '@/lib/categorias'
import { claveDescripcion, COLUMNAS_DESCRIPCION, textosPorClave } from '@/lib/descripciones'

export const metadata = { title: 'Categorías' }

export default async function Categorias() {
  await requireAdmin()

  const supabase = await createClient()
  const [{ data }, fotosRes, minimosRes, descRes, saltosRes] = await Promise.all([
    supabase.from('v_arbol_categorias').select('*').order('orden').order('nombre'),
    // Falla sola si todavía no se corrió supabase/fotos-categoria.sql.
    supabase
      .from('imagenes_categoria')
      .select('id, categoria_id, path, alt, orden')
      .order('orden'),
    // Falla sola si todavía no se corrió supabase/minimo-por-linea.sql: ahí el
    // formulario no muestra el campo y todo sigue con el 10 de siempre.
    supabase.from('categorias').select('id, minimo_por_variante'),
    // Falla sola si todavía no se corrió supabase/descripciones.sql.
    supabase.from('descripciones').select(COLUMNAS_DESCRIPCION).not('categoria_id', 'is', null),
    // Falla sola si todavía no se corrió supabase/saltos-por-categoria.sql.
    supabase.from('categorias').select('id, salto_cantidad'),
  ])

  const minimos = minimosRes.error
    ? null
    : new Map((minimosRes.data ?? []).map((c) => [Number(c.id), Number(c.minimo_por_variante)]))
  const saltos = saltosRes.error
    ? null
    : new Map(
        (saltosRes.data ?? []).map((c) => [
          Number(c.id),
          c.salto_cantidad == null ? null : Number(c.salto_cantidad),
        ]),
      )
  const categorias = ((data ?? []) as CategoriaPanel[]).map((c) => ({
    ...c,
    minimo_por_variante: minimos ? (minimos.get(Number(c.id)) ?? 10) : null,
    // undefined = la base no tiene la columna; null = no tiene uno propio.
    salto_cantidad: saltos ? (saltos.get(Number(c.id)) ?? null) : undefined,
  }))
  const fotos = (fotosRes.data ?? []) as (Foto & { categoria_id: number })[]
  const textos = textosPorClave(descRes.data)
  const textoDe = (id: number) => textos.get(claveDescripcion({ categoria_id: id })) ?? ''
  const fotosDe = (id: number) => fotos.filter((x) => Number(x.categoria_id) === id)

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link
          href="/panel/catalogo"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver al catálogo
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Categorías</h1>
        <p className="mt-1 text-sm text-stone-500">
          Una categoría puede colgar de otra: Decants → Básicos → Dorada. El
          producto elige el punto que vale para todas sus variantes, y cada
          variante puede afinar una capa más.
        </p>
        <p className="mt-2 text-sm text-stone-500">
          Para el escalón de precio{' '}
          <strong className="font-medium text-stone-700">
            se suma la línea entera
          </strong>
          : la categoría más alta del camino que tenga tildado «las cantidades
          se suman entre sí». Todo lo que cuelga de ella —tapas, tamaños,
          terminaciones— suma junto, con un mínimo por variante que se elige en la línea (10 si
          no se toca). Si una
          subcategoría lo tiene destildado, sus variantes cuentan solas.
        </p>
      </div>

      {minimosRes.error && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Para elegir el mínimo por variante de cada línea falta correr{' '}
          <code>supabase/minimo-por-linea.sql</code> en Supabase. Mientras tanto es 10.
        </p>
      )}

      {saltosRes.error && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Para que se pida de a saltos (de 10 en 10, de 50 en 50) falta correr{' '}
          <code>supabase/saltos-por-categoria.sql</code> en Supabase. Mientras tanto va
          cualquier cantidad.
        </p>
      )}

      <section className="rounded-lg border border-stone-200 bg-white px-4 py-4">
        <ArbolCategorias categorias={categorias} />
      </section>

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-4 py-3">
          <h2 className="text-sm font-semibold">Descripciones</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Opcionales. Se leen en la tienda al abrir un producto de la categoría, arriba de la
            descripción del producto. Si una subcategoría no tiene, usa la de la categoría de
            arriba.
          </p>
          {descRes.error && (
            <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Para cargarlas falta correr <code>supabase/descripciones.sql</code> en Supabase.
            </p>
          )}
        </div>
        {!descRes.error && (
          <ul className="divide-y divide-stone-100">
            {conSangria(categorias.filter((c) => c.activo)).map(({ cat, etiqueta }) => (
              <li key={cat.id} className="px-4 py-2">
                <details>
                  <summary className="cursor-pointer text-sm">
                    {etiqueta}{' '}
                    <span className="text-xs text-stone-500">
                      {textoDe(Number(cat.id)) ? '· con descripción' : '· sin descripción'}
                    </span>
                  </summary>
                  <div className="mt-3">
                    <EditorDescripcion
                      destino={{ categoria_id: Number(cat.id) }}
                      texto={textoDe(Number(cat.id))}
                      etiqueta={cat.nombre}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-4 py-3">
          <h2 className="text-sm font-semibold">Fotos de grupo</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Las fotos con todos los colores juntos: «Facetado», «10 ml». Van de
            tapa en la tarjeta de la tienda y primeras en la ficha; al elegir un
            color se ve el PNG de esa variante. Si una subcategoría no tiene,
            usa la de la categoría de arriba.
          </p>
          {fotosRes.error && (
            <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Para cargarlas falta correr <code>supabase/fotos-categoria.sql</code> en
              Supabase.
            </p>
          )}
        </div>
        {!fotosRes.error && (
          <ul className="divide-y divide-stone-100">
            {conSangria(categorias.filter((c) => c.activo)).map(({ cat, etiqueta }) => (
              <li key={cat.id} className="px-4 py-2">
                <details>
                  <summary className="cursor-pointer text-sm">
                    {etiqueta}{' '}
                    <span className="text-xs text-stone-500">
                      {fotosDe(cat.id).length
                        ? `· ${fotosDe(cat.id).length} foto${fotosDe(cat.id).length === 1 ? '' : 's'}`
                        : '· sin fotos'}
                    </span>
                  </summary>
                  <div className="mt-3">
                    <EditorFotos
                      categoriaId={cat.id}
                      sku={`categorias/${cat.slug}`}
                      fotos={fotosDe(cat.id)}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-stone-500">
        En la vidriera del cliente los filtros salen de acá, y un producto
        aparece bajo toda su rama: uno que está en Dorada se encuentra también
        entrando por Básicos o por Decants. Las categorías sin nada publicado
        adentro no se muestran, para que no haya puertas que no lleven a
        ningún lado.
      </p>
    </div>
  )
}
