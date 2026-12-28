'use client'

import { useActionState, useState } from 'react'
import {
  guardarCategoria,
  borrarCategoria,
  type EstadoABM,
} from '@/app/(panel)/panel/catalogo/acciones'
import { hijasDe, conSangria, type NodoCategoria } from '@/lib/categorias'
import { ComboBusqueda } from '@/components/combo-busqueda'

const inicial: EstadoABM = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type CategoriaPanel = NodoCategoria & {
  activo: boolean
  nivel: number
  ruta: string | null
  hijas: number
  productos: number
  variantes: number
  /** Si las variantes que cuelgan de acá suman entre sí para el escalón. */
  agrupa_cantidades: boolean
  /** Cuántas variantes arman grupo justo en este nodo (no en toda la rama). */
  agrupadas: number
  /**
   * Lo menos que va de cada variante cuando la línea suma. Null si la base
   * todavía no tiene la columna (supabase/minimo-por-linea.sql).
   */
  minimo_por_variante: number | null
  /**
   * De a cuánto se pide lo que cuelga de acá. Null si no tiene uno propio (vale
   * el de arriba); undefined si la base todavía no tiene la columna
   * (supabase/saltos-por-categoria.sql).
   */
  salto_cantidad?: number | null
}

/**
 * El árbol de categorías.
 *
 * Se dibuja anidado y no como una lista con sangría porque la pregunta que uno
 * se hace mirándolo es "¿qué cuelga de qué?", y eso se lee de un vistazo con
 * la indentación real.
 *
 * Mover una categoría es cambiarle el padre desde el mismo formulario de
 * edición. La base no deja armar ciclos ni pasarse del tope de niveles, así
 * que acá se puede ofrecer todo y dejar que el error explique.
 */
export function ArbolCategorias({ categorias }: { categorias: CategoriaPanel[] }) {
  const [editando, setEditando] = useState<number | null>(null)
  const [creandoEn, setCreandoEn] = useState<number | null | 'raiz'>(null)

  const raices = hijasDe(categorias, null)

  return (
    <div className="space-y-4">
      {raices.length === 0 && creandoEn !== 'raiz' && (
        <p className="text-sm text-stone-500">
          Todavía no hay ninguna categoría.
        </p>
      )}

      <ul className="space-y-1">
        {raices.map((c) => (
          <Rama
            key={c.id}
            cat={c}
            todas={categorias}
            editando={editando}
            setEditando={setEditando}
            creandoEn={creandoEn}
            setCreandoEn={setCreandoEn}
          />
        ))}
      </ul>

      {creandoEn === 'raiz' ? (
        <FormCategoria
          categorias={categorias}
          padreId={null}
          alCerrar={() => setCreandoEn(null)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setCreandoEn('raiz')}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Categoría nueva
        </button>
      )}
    </div>
  )
}

function Rama({
  cat,
  todas,
  editando,
  setEditando,
  creandoEn,
  setCreandoEn,
}: {
  cat: CategoriaPanel
  todas: CategoriaPanel[]
  editando: number | null
  setEditando: (v: number | null) => void
  creandoEn: number | null | 'raiz'
  setCreandoEn: (v: number | null | 'raiz') => void
}) {
  const hijas = hijasDe(todas, cat.id)
  const enUso = cat.productos + cat.variantes

  return (
    <li>
      {editando === cat.id ? (
        <FormCategoria
          categorias={todas}
          cat={cat}
          padreId={cat.padre_id}
          alCerrar={() => setEditando(null)}
        />
      ) : (
        <div
          /* El nombre queda como anclaje: sin esto, cualquier selector por
             texto agarra también a la categoría padre, porque el <li> de
             arriba contiene el texto de todas las que le cuelgan. */
          data-categoria={cat.nombre}
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md px-2 py-1.5 hover:bg-stone-50"
        >
          <span className={cat.activo ? 'font-medium' : 'font-medium text-stone-400'}>
            {cat.nombre}
          </span>
          {!cat.activo && (
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">
              oculta
            </span>
          )}
          {/* Sólo se marca lo excepcional. Que sumen es la regla, y un cartel
              en cada nodo diciendo lo normal no informa: hace ruido. */}
          {!cat.agrupa_cantidades && cat.agrupadas > 0 && (
            <span
              data-sin-agrupar
              title="Las variantes de este nodo no suman entre sí: cada una llega sola al mínimo y al escalón."
              className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800"
            >
              no suman entre sí
            </span>
          )}
          {/* Lo mismo con el mínimo: sólo se marca cuando no es el de siempre. */}
          {cat.agrupa_cantidades && cat.minimo_por_variante != null && cat.minimo_por_variante !== 10 && (
            <span
              title="De cada variante de esta línea van al menos estas unidades."
              className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600"
            >
              mín. {cat.minimo_por_variante} por variante
            </span>
          )}
          {cat.salto_cantidad != null && (
            <span
              title="De cada variante se piden sólo múltiplos de este número. Vale también para las subcategorías que no tengan el suyo."
              className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600"
            >
              {cat.salto_cantidad === 1 ? 'sin saltos' : `de a ${cat.salto_cantidad}`}
            </span>
          )}
          <span className="text-xs text-stone-500">
            {enUso === 0
              ? 'sin nada adentro'
              : `${cat.productos} producto(s) · ${cat.variantes} variante(s)`}
          </span>

          <span className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCreandoEn(cat.id)}
              className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
            >
              + Subcategoría
            </button>
            <button
              type="button"
              onClick={() => setEditando(cat.id)}
              className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
            >
              Editar
            </button>
            <BotonBorrar id={cat.id} nombre={cat.nombre} />
          </span>
        </div>
      )}

      {(hijas.length > 0 || creandoEn === cat.id) && (
        <ul className="ml-5 space-y-1 border-l border-stone-200 pl-3">
          {hijas.map((h) => (
            <Rama
              key={h.id}
              cat={h}
              todas={todas}
              editando={editando}
              setEditando={setEditando}
              creandoEn={creandoEn}
              setCreandoEn={setCreandoEn}
            />
          ))}
          {creandoEn === cat.id && (
            <li>
              <FormCategoria
                categorias={todas}
                padreId={cat.id}
                alCerrar={() => setCreandoEn(null)}
              />
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

function BotonBorrar({ id, nombre }: { id: number; nombre: string }) {
  const [res, accion, pendiente] = useActionState(borrarCategoria, inicial)

  return (
    <form action={accion} className="inline">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pendiente}
        aria-label={`Borrar ${nombre}`}
        className="text-xs text-stone-500 underline-offset-4 hover:text-red-700 hover:underline disabled:opacity-50"
      >
        Borrar
      </button>
      {/* La base explica por qué no se puede: que tiene subcategorías, o
          cuántos productos la están usando. */}
      {res.error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {res.error}
        </p>
      )}
    </form>
  )
}

function FormCategoria({
  categorias,
  cat,
  padreId,
  alCerrar,
}: {
  categorias: CategoriaPanel[]
  cat?: CategoriaPanel
  padreId: number | null
  alCerrar: () => void
}) {
  const [res, accion, pendiente] = useActionState(guardarCategoria, inicial)

  // Al editar, una categoría no se puede colgar de sí misma ni de las suyas.
  // La base lo rechaza igual; sacarlas de la lista evita el viaje.
  const prohibidas = cat ? ramaCompleta(categorias, cat.id) : []
  // El salto que rige si este queda vacío: el de la más cercana hacia arriba.
  const heredado = saltoDeArriba(categorias, cat?.padre_id ?? padreId)
  const posibles = conSangria(categorias).filter((x) => !prohibidas.includes(x.cat.id))

  return (
    <form action={accion} className="space-y-2 rounded-md bg-stone-50 px-3 py-3">
      {cat && <input type="hidden" name="id" value={cat.id} />}

      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">Nombre</span>
          <input
            name="nombre"
            defaultValue={cat?.nombre ?? ''}
            placeholder="Básicos"
            required
            autoFocus
            className={campo}
          />
        </label>

        <label className="min-w-40 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">Cuelga de</span>
          <ComboBusqueda
            name="padre_id"
            etiqueta="Buscar de qué categoría cuelga"
            placeholder="— es una categoría principal —"
            valorInicial={String(cat?.padre_id ?? padreId ?? '')}
            opciones={posibles.map(({ cat: c, etiqueta }) => ({
              valor: String(c.id),
              etiqueta,
              buscar: c.slug,
            }))}
          />
        </label>

        <label className="w-20 text-sm">
          <span className="mb-1 block text-xs text-stone-500">Orden</span>
          <input
            type="number"
            name="orden"
            defaultValue={cat?.orden ?? 0}
            className={campo}
          />
        </label>
      </div>

      {/* El interruptor del precio compartido.
          Va prendido por defecto porque es lo que se quiere casi siempre: los
          colores de una misma línea y tamaño suman entre sí. Se apaga cuando
          en un mismo nodo conviven cosas que no se pueden mezclar —los Decants
          Básicos, que están todos juntos pero son de tamaños distintos—.
          El campo oculto va antes: un casillero sin tildar no manda nada, y
          sin él "destildado" y "no vino el campo" serían lo mismo. */}
      <input type="hidden" name="agrupa_cantidades" value="0" />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="agrupa_cantidades"
          value="1"
          defaultChecked={cat?.agrupa_cantidades ?? true}
          className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-stone-900"
        />
        <span>
          Las cantidades se suman entre sí
          <span className="mt-0.5 block text-xs text-stone-500">
            3 de un color y 5 de otro son 8 para el escalón de precio y para el
            mínimo. Destildalo si acá adentro conviven tamaños distintos: cada
            variante vuelve a contar sola.
            {cat && cat.agrupadas > 0 && (
              <> Hoy arman grupo acá {cat.agrupadas} variante(s).</>
            )}
          </span>
        </span>
      </label>

      {/* Sólo si la base ya tiene la columna: sin ella, mandar el campo haría
          fallar el guardado entero. Al crear una categoría se ofrece igual. */}
      {(cat ? cat.minimo_por_variante != null : categorias.some((c) => c.minimo_por_variante != null)) && (
        <label className="flex flex-wrap items-center gap-2 pl-6 text-sm">
          <span>Mínimo por variante</span>
          <input
            type="number"
            name="minimo_por_variante"
            min={1}
            step={1}
            defaultValue={cat?.minimo_por_variante ?? 10}
            className={`${campo} w-20`}
          />
          <span className="block w-full text-xs text-stone-500">
            Cuando las cantidades se suman, de cada variante van al menos estas
            unidades: con 50, se pueden juntar 50 de 10 ml y 50 de 5 ml, pero no
            90 de una y 10 de otra. Vale lo que diga la línea (la categoría más
            alta que suma); en las de abajo no se usa.
          </span>
        </label>
      )}

      {/* Igual que el mínimo: sólo si la base ya tiene la columna. */}
      {categorias.some((c) => c.salto_cantidad !== undefined) && (
        <label className="flex flex-wrap items-center gap-2 pl-6 text-sm">
          <span>Se pide de a</span>
          <input
            type="number"
            name="salto_cantidad"
            min={1}
            step={1}
            defaultValue={cat?.salto_cantidad ?? ''}
            placeholder={heredado ? String(heredado.salto) : '—'}
            className={`${campo} w-20`}
          />
          <span className="block w-full text-xs text-stone-500">
            Con 50, de cada variante se piden 50, 100, 150… y nunca 73. Vale para
            todo lo que cuelga de acá, salvo las subcategorías que tengan el suyo.{' '}
            {heredado
              ? `Vacío usa el de ${heredado.nombre} (de a ${heredado.salto}); con 1 se pide cualquier cantidad.`
              : 'Vacío, se pide cualquier cantidad.'}{' '}
            Desde el panel se puede vender igual cualquier número.
          </span>
        </label>
      )}

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
        <button
          type="button"
          onClick={alCerrar}
          className="text-sm text-stone-500 hover:text-stone-900"
        >
          {res.ok ? 'Cerrar' : 'Cancelar'}
        </button>
      </div>
    </form>
  )
}

/** La categoría más cercana hacia arriba que tiene un salto, desde `id`. */
function saltoDeArriba(
  cats: CategoriaPanel[],
  id: number | null,
): { nombre: string; salto: number } | null {
  for (let i = 0; id != null && i < 12; i++) {
    const c = cats.find((x) => x.id === id)
    if (!c) return null
    if (c.salto_cantidad != null) return { nombre: c.nombre, salto: c.salto_cantidad }
    id = c.padre_id
  }
  return null
}

/** Ella y todo lo que le cuelga: los lugares donde no se puede mudar. */
function ramaCompleta(cats: CategoriaPanel[], id: number): number[] {
  const dentro = [id]
  for (let i = 0; i < dentro.length && i < 500; i++) {
    for (const c of cats) {
      if (c.padre_id === dentro[i] && !dentro.includes(c.id)) dentro.push(c.id)
    }
  }
  return dentro
}
