'use client'

import { useMemo, useState, useTransition } from 'react'
import { guardarPreciosNivel, type EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import { Arbol, RamaArbol } from '@/components/arbol'
import { CampoDecimal } from '@/components/campo-decimal'
import { aNumero, numero, pesos } from '@/lib/format'
import {
  armarArbol,
  clavePrecio,
  conPrecioPropio,
  precioDelNodo,
  ultimosNodos,
  valorAtributo,
  type EscalaPrecio,
  type Nodo,
} from '@/lib/arbol-variantes'

export type VariantePrecio = {
  id: number
  sku: string
  nombre: string
  atributos: Record<string, string> | null
  escalas: EscalaPrecio[]
  /** El costo de hoy, o 0 si todavía no tiene. */
  costo: number
}

type Fila = { desde: string; precio: string }

const aFilas = (e: EscalaPrecio[] | null): Fila[] =>
  e?.length
    ? e.map((x) => ({ desde: String(x.desde), precio: String(x.precio).replace('.', ',') }))
    : [{ desde: '', precio: '' }]

/**
 * El precio de un producto, por nivel.
 *
 * Se pone en cualquier nivel —todo Pastel, Pastel 10x15cm o un solo color— y lo
 * toma todo lo que cuelga de él. No hay una lista de precios aparte: cada
 * variante guarda el suyo, y lo que se ve acá se deduce de cuáles coinciden.
 */
export function PreciosArbol({
  nombre,
  atributos,
  variantes,
  margenMinimo,
}: {
  nombre: string
  atributos: string[]
  variantes: VariantePrecio[]
  margenMinimo: number
}) {
  const raiz = useMemo(() => armarArbol(variantes, atributos, nombre), [variantes, atributos, nombre])
  const propias = useMemo(() => conPrecioPropio(raiz), [raiz])
  /** Qué se está editando: la clave de un nivel, o `v<id>` si es una variante. */
  const [editando, setEditando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const comun = {
    raiz,
    propias,
    atributos,
    editando,
    margenMinimo,
    editar: (k: string | null) => {
      setEditando(k)
      setAviso(null)
    },
    listo: (texto: string) => {
      setEditando(null)
      setAviso(texto)
    },
  }

  return (
    <div>
      {aviso && (
        <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {aviso}
        </p>
      )}
      <Arbol>
        <Rama nodo={raiz} nivel={0} {...comun} />
      </Arbol>
    </div>
  )
}

type Comun = {
  raiz: Nodo<VariantePrecio>
  propias: Set<number>
  atributos: string[]
  editando: string | null
  margenMinimo: number
  editar: (k: string | null) => void
  listo: (texto: string) => void
}

function Rama({ nodo, nivel, ...c }: { nodo: Nodo<VariantePrecio>; nivel: number } & Comun) {
  const precio = precioDelNodo(nodo, c.propias)
  const sinPrecio = nodo.variantes.filter((v) => v.escalas.length === 0).length
  const conPropio = nodo.variantes.filter((v) => c.propias.has(v.id)).length
  const ultimo = c.atributos[c.atributos.length - 1]
  const hojas = nodo.hijos.length === 0

  const editarNodo = c.editando === nodo.clave

  return (
    <RamaArbol
      clave={nodo.clave}
      inicial={nivel === 0}
      titulo={<span className={nivel === 0 ? 'font-semibold' : 'font-medium'}>{nodo.titulo}</span>}
      detalle={
        <>
          <span>
            {numero(nodo.variantes.length)} {nodo.variantes.length === 1 ? 'variante' : 'variantes'}
          </span>
          {hojas && conPropio > 0 && <span>{numero(conPropio)} con precio propio</span>}
          {sinPrecio > 0 && <span className="text-amber-700">{numero(sinPrecio)} sin precio</span>}
        </>
      }
      acciones={
        <>
          <span className="text-xs tabular-nums text-stone-600">
            {precio ? (
              <Escalones escalas={precio} />
            ) : sinPrecio === nodo.variantes.length ? null : (
              'precios distintos adentro'
            )}
          </span>
          <BotonEditar
            abierto={editarNodo}
            etiqueta={`Cambiar el precio de ${nodo.titulo}`}
            onClick={() => c.editar(editarNodo ? null : nodo.clave)}
          />
        </>
      }
      debajo={
        editarNodo && (
          <Editor
            variantes={nodo.variantes}
            iniciales={precio}
            otros={otrosIguales(nodo, c.raiz, c.propias)}
            {...c}
          />
        )
      }
    >
      {!hojas
        ? nodo.hijos.map((h) => <Rama key={h.clave} nodo={h} nivel={nivel + 1} {...c} />)
        : nodo.variantes.length > 1
          ? nodo.variantes.map((v) => {
              const k = `v${v.id}`
              return (
                <RamaArbol
                  key={k}
                  clave={k}
                  titulo={valorAtributo(v.atributos, ultimo ?? '') || v.nombre}
                  detalle={
                    <>
                      <span className="text-stone-400">{v.sku}</span>
                      {c.propias.has(v.id) && (
                        <span className="rounded-full bg-stone-100 px-2 text-stone-600">precio propio</span>
                      )}
                    </>
                  }
                  acciones={
                    <>
                      <span className="text-xs tabular-nums text-stone-600">
                        {v.escalas.length ? <Escalones escalas={v.escalas} /> : 'sin precio'}
                      </span>
                      <BotonEditar
                        abierto={c.editando === k}
                        etiqueta={`Cambiar el precio de ${v.nombre}`}
                        onClick={() => c.editar(c.editando === k ? null : k)}
                      />
                    </>
                  }
                  debajo={
                    c.editando === k && (
                      <Editor variantes={[v]} iniciales={v.escalas} otros={[]} {...c} />
                    )
                  }
                />
              )
            })
          : null}
    </RamaArbol>
  )
}

/**
 * Los otros niveles que hoy valen lo mismo y terminan en el mismo valor: al
 * cambiar Color · 5 ml, Degrade · 5 ml y Mate · 5 ml. Se ofrecen, no se suman
 * solos.
 */
function otrosIguales(
  nodo: Nodo<VariantePrecio>,
  raiz: Nodo<VariantePrecio>,
  propias: Set<number>,
): Nodo<VariantePrecio>[] {
  const precio = precioDelNodo(nodo, propias)
  if (!precio || nodo.hijos.length > 0 || nodo.camino.length < 2) return []
  const valor = nodo.camino[nodo.camino.length - 1]
  return ultimosNodos(raiz).filter((n) => {
    if (n.clave === nodo.clave || n.camino[n.camino.length - 1] !== valor) return false
    const suyo = precioDelNodo(n, propias)
    return !!suyo && clavePrecio(suyo) === clavePrecio(precio)
  })
}

function Editor({
  variantes,
  iniciales,
  otros,
  propias,
  margenMinimo,
  editar,
  listo,
}: {
  variantes: VariantePrecio[]
  iniciales: EscalaPrecio[] | null
  otros: Nodo<VariantePrecio>[]
} & Comun) {
  const [filas, setFilas] = useState<Fila[]>(() => aFilas(iniciales))
  // Las de precio propio arrancan afuera; el resto toma el precio del nivel.
  const [elegidas, setElegidas] = useState<Set<number>>(
    () => new Set(variantes.filter((v) => variantes.length === 1 || !propias.has(v.id)).map((v) => v.id)),
  )
  const [estado, setEstado] = useState<EstadoABM>({})
  const [pendiente, empezar] = useTransition()

  const cambiar = (i: number, k: keyof Fila, v: string) =>
    setFilas((f) => f.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const alternar = (ids: number[], poner: boolean) =>
    setElegidas((s) => {
      const n = new Set(s)
      for (const id of ids) if (poner) n.add(id)
      else n.delete(id)
      return n
    })

  const todas = [...variantes, ...otros.flatMap((o) => o.variantes)]
  const marcadas = todas.filter((v) => elegidas.has(v.id))
  // El margen se mide con la más cara de las elegidas: si esa da, dan todas.
  const costo = Math.max(0, ...marcadas.map((v) => v.costo))
  const distintas = new Set(
    marcadas.filter((v) => v.escalas.length > 0).map((v) => clavePrecio(v.escalas)),
  ).size

  const guardar = () =>
    empezar(async () => {
      const r = await guardarPreciosNivel(marcadas.map((v) => v.id), filas)
      if (r.ok) listo(r.ok)
      else setEstado(r)
    })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        guardar()
      }}
      className="my-1 ml-6 space-y-4 rounded-md border border-stone-200 bg-stone-50 px-4 py-4"
    >
      <div className="space-y-2">
        {filas.map((f, i) => {
          const p = aNumero(f.precio)
          const m = costo > 0 && p > 0 ? ((p - costo) / costo) * 100 : null
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-stone-500">Desde</span>
              <input
                type="number"
                min="1"
                value={f.desde}
                onChange={(e) => cambiar(i, 'desde', e.target.value)}
                aria-label={`Escalón ${i + 1}: desde cuántas unidades`}
                className="w-24 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 outline-none focus:border-stone-900"
              />
              <span className="text-xs text-stone-500">a $</span>
              <CampoDecimal
                value={f.precio}
                onChange={(v) => cambiar(i, 'precio', v)}
                aria-label={`Escalón ${i + 1}: precio por unidad`}
                className="w-28 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 outline-none focus:border-stone-900"
              />
              <span className={`w-28 text-xs tabular-nums ${m != null && m < margenMinimo ? 'text-amber-700' : 'text-stone-500'}`}>
                {m == null ? '' : `margen ${numero(Math.round(m * 10) / 10)}%`}
              </span>
              <button
                type="button"
                disabled={filas.length === 1}
                onClick={() => setFilas((x) => x.filter((_, j) => j !== i))}
                aria-label={`Quitar el escalón ${i + 1}`}
                className="rounded-md px-2 py-1 text-stone-500 hover:bg-stone-200 disabled:opacity-30"
              >
                ✕
              </button>
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => setFilas((f) => [...f, { desde: '', precio: '' }])}
          className="text-xs text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Agregar escalón
        </button>
      </div>

      {todas.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-stone-600">Se aplica a</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {variantes.map((v) => (
              <label key={v.id} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={elegidas.has(v.id)}
                  onChange={(e) => alternar([v.id], e.target.checked)}
                />
                {v.nombre}
                {propias.has(v.id) && <span className="text-stone-400">(precio propio)</span>}
              </label>
            ))}
          </div>
          {otros.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-200 pt-2">
              <span className="text-xs text-stone-500">Hoy valen lo mismo:</span>
              {otros.map((o) => {
                const ids = o.variantes.filter((v) => !propias.has(v.id)).map((v) => v.id)
                return (
                  <label key={o.clave} className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={ids.every((id) => elegidas.has(id))}
                      onChange={(e) => alternar(ids, e.target.checked)}
                    />
                    {o.camino.filter(Boolean).join(' · ')} ({numero(ids.length)})
                  </label>
                )
              })}
            </div>
          )}
        </fieldset>
      )}

      {distintas > 1 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Las elegidas hoy tienen {numero(distintas)} precios distintos. Al guardar quedan todas con
          el de arriba.
        </p>
      )}
      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pendiente || marcadas.length === 0}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente
            ? 'Guardando…'
            : `Guardar en ${numero(marcadas.length)} ${marcadas.length === 1 ? 'variante' : 'variantes'}`}
        </button>
        <button type="button" onClick={() => editar(null)} className="text-sm text-stone-500 hover:text-stone-900">
          Cancelar
        </button>
      </div>
    </form>
  )
}

function Escalones({ escalas }: { escalas: EscalaPrecio[] }) {
  return (
    <span className="flex flex-wrap justify-end gap-x-3">
      {[...escalas]
        .sort((a, b) => a.desde - b.desde)
        .map((e) => (
          <span key={e.desde}>
            <span className="text-stone-400">{numero(e.desde)}+</span> {pesos(e.precio)}
          </span>
        ))}
    </span>
  )
}

function BotonEditar({ abierto, etiqueta, onClick }: { abierto: boolean; etiqueta: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={abierto}
      aria-label={etiqueta}
      className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-xs hover:bg-stone-50"
    >
      {abierto ? 'Cerrar' : 'Cambiar'}
    </button>
  )
}
