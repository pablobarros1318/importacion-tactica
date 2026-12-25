'use client'

import { useMemo, useState, useTransition } from 'react'
import { guardarCostosNivel, type EstadoABM } from '@/app/(panel)/panel/catalogo/acciones'
import { Arbol, RamaArbol } from '@/components/arbol'
import { CampoDecimal } from '@/components/campo-decimal'
import { BotonEditar } from '@/components/precios/precios-arbol'
import { aNumero, dolares, numero, pesosCosto } from '@/lib/format'
import {
  armarArbol,
  claveCosto,
  clavePropia,
  otrosIguales,
  representante,
  valorAtributo,
  type Nodo,
} from '@/lib/arbol-variantes'

export type VarianteCosto = {
  id: number
  sku: string
  nombre: string
  atributos: Record<string, string> | null
  unidad: string
  /** Su costo sale de la receta: se muestra, no se carga. */
  esArmado: boolean
  /** Null si el costo es en pesos. */
  costoUsd: number | null
  /** En pesos: el de hoy si es en dólares, el cargado si no. 0 es sin costo. */
  costoPesos: number
}

type Moneda = 'USD' | 'ARS'

const cargables = (vs: VarianteCosto[]) => vs.filter((v) => !v.esArmado)
const porUnidad = (u: string) => (u === 'unidad' ? '' : `por ${u}`)

/**
 * El costo de un producto, por nivel: el gemelo de `PreciosArbol`. Se pone en
 * cualquier nivel y lo toma todo lo que cuelga de él, menos los armados.
 */
export function CostosArbol({
  nombre,
  atributos,
  variantes,
  dolarHoy,
}: {
  nombre: string
  atributos: string[]
  variantes: VarianteCosto[]
  dolarHoy: number | null
}) {
  const raiz = useMemo(() => armarArbol(variantes, atributos, nombre), [variantes, atributos, nombre])
  const propias = useMemo(() => clavePropia(raiz, claveCosto), [raiz])
  /** Qué se está editando: la clave de un nivel, o `v<id>` si es una variante. */
  const [editando, setEditando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const comun: Comun = {
    raiz,
    propias,
    ultimo: atributos[atributos.length - 1] ?? '',
    dolarHoy,
    editando,
    editar: (k) => {
      setEditando(k)
      setAviso(null)
    },
    listo: (texto) => {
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
  raiz: Nodo<VarianteCosto>
  propias: Set<number>
  ultimo: string
  dolarHoy: number | null
  editando: string | null
  editar: (k: string | null) => void
  listo: (texto: string) => void
}

function Rama({ nodo, nivel, ...c }: { nodo: Nodo<VarianteCosto>; nivel: number } & Comun) {
  const suyas = cargables(nodo.variantes)
  const armados = nodo.variantes.length - suyas.length
  const comun = representante(nodo, c.propias, claveCosto)
  const sinCosto = suyas.filter((v) => !claveCosto(v)).length
  const conPropio = suyas.filter((v) => c.propias.has(v.id)).length
  const hojas = nodo.hijos.length === 0
  const abierto = c.editando === nodo.clave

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
          {hojas && conPropio > 0 && <span>{numero(conPropio)} con costo propio</span>}
          {armados > 0 && (
            <span>
              {numero(armados)} {armados === 1 ? 'armado' : 'armados'}: sale de la receta
            </span>
          )}
          {sinCosto > 0 && <span className="text-amber-700">{numero(sinCosto)} sin costo</span>}
        </>
      }
      acciones={
        <>
          <span className="text-xs tabular-nums text-stone-600">
            {comun ? (
              <Costo v={comun} />
            ) : nodo.variantes.length === 1 && armados === 1 ? (
              <Costo v={nodo.variantes[0]} />
            ) : sinCosto === suyas.length ? null : (
              'costos distintos adentro'
            )}
          </span>
          {suyas.length > 0 && (
            <BotonEditar
              abierto={abierto}
              etiqueta={`Cambiar el costo de ${nodo.titulo}`}
              onClick={() => c.editar(abierto ? null : nodo.clave)}
            />
          )}
        </>
      }
      debajo={
        abierto && (
          <Editor
            variantes={suyas}
            inicial={comun}
            otros={otrosIguales(nodo, c.raiz, c.propias, claveCosto)}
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
                  titulo={valorAtributo(v.atributos, c.ultimo) || v.nombre}
                  detalle={
                    <>
                      <span className="text-stone-400">{v.sku}</span>
                      {c.propias.has(v.id) && (
                        <span className="rounded-full bg-stone-100 px-2 text-stone-600">costo propio</span>
                      )}
                      {v.esArmado && <span>armado: sale de la receta</span>}
                    </>
                  }
                  acciones={
                    <>
                      <span className="text-xs tabular-nums text-stone-600">
                        <Costo v={v} />
                      </span>
                      {!v.esArmado && (
                        <BotonEditar
                          abierto={c.editando === k}
                          etiqueta={`Cambiar el costo de ${v.nombre}`}
                          onClick={() => c.editar(c.editando === k ? null : k)}
                        />
                      )}
                    </>
                  }
                  debajo={
                    c.editando === k && (
                      <Editor variantes={[v]} inicial={claveCosto(v) ? v : null} otros={[]} {...c} />
                    )
                  }
                />
              )
            })
          : null}
    </RamaArbol>
  )
}

function Editor({
  variantes,
  inicial,
  otros,
  propias,
  dolarHoy,
  editar,
  listo,
}: {
  variantes: VarianteCosto[]
  inicial: VarianteCosto | null
  otros: Nodo<VarianteCosto>[]
} & Comun) {
  const [moneda, setMoneda] = useState<Moneda>(() =>
    // Sin un costo común, la moneda en la que ya está cargado algo de acá.
    inicial ? (inicial.costoUsd ? 'USD' : 'ARS') : variantes.some((v) => v.costoUsd) ? 'USD' : 'ARS',
  )
  const [costo, setCosto] = useState(() =>
    inicial ? String(inicial.costoUsd || inicial.costoPesos).replace('.', ',') : '',
  )
  const [motivo, setMotivo] = useState('')
  // Las de costo propio arrancan afuera; el resto toma el costo del nivel.
  const [elegidas, setElegidas] = useState<Set<number>>(
    () => new Set(variantes.filter((v) => variantes.length === 1 || !propias.has(v.id)).map((v) => v.id)),
  )
  const [estado, setEstado] = useState<EstadoABM>({})
  const [pendiente, empezar] = useTransition()

  const alternar = (ids: number[], poner: boolean) =>
    setElegidas((s) => {
      const n = new Set(s)
      for (const id of ids) if (poner) n.add(id)
      else n.delete(id)
      return n
    })

  const todas = [...variantes, ...otros.flatMap((o) => cargables(o.variantes))]
  const marcadas = todas.filter((v) => elegidas.has(v.id))
  const distintos = new Set(marcadas.map(claveCosto).filter(Boolean)).size
  const unidades = [...new Set(marcadas.map((v) => v.unidad))]
  const n = aNumero(costo)

  const guardar = () =>
    empezar(async () => {
      const r = await guardarCostosNivel(marcadas.map((v) => v.id), costo, moneda, motivo)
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
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div role="group" aria-label="Moneda del costo" className="flex rounded-md border border-stone-300 bg-white p-0.5">
          {(['USD', 'ARS'] as const).map((m) => (
            <button
              key={m}
              type="button"
              // El número escrito es de la otra moneda: no se arrastra.
              onClick={() => {
                if (m === moneda) return
                setMoneda(m)
                setCosto('')
              }}
              aria-pressed={moneda === m}
              className={[
                'rounded px-2.5 py-1 text-sm',
                moneda === m ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
              ].join(' ')}
            >
              {m === 'USD' ? 'US$' : '$'}
            </button>
          ))}
        </div>
        <CampoDecimal
          value={costo}
          onChange={setCosto}
          required
          aria-label={`Costo ${unidades.length === 1 ? `por ${unidades[0]}` : 'unitario'} en ${moneda === 'USD' ? 'dólares' : 'pesos'}`}
          className="w-28 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 tabular-nums outline-none focus:border-stone-900"
        />
        <input
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Motivo (opcional)"
          aria-label="Motivo del cambio"
          className="min-w-40 flex-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 outline-none focus:border-stone-900"
        />
        <span className="w-full text-xs tabular-nums text-stone-500">
          {moneda === 'USD' && dolarHoy == null ? (
            <span className="text-amber-700">
              Todavía no hay dólar cargado: cargalo en Precios para poder guardar en dólares.
            </span>
          ) : !Number.isFinite(n) ? (
            moneda === 'USD' ? 'Se pasa a pesos con el dólar del día.' : 'Queda fijo en pesos.'
          ) : moneda === 'USD' ? (
            `${dolares(n)} = ${pesosCosto(n * (dolarHoy ?? 0))} con el dólar de hoy`
          ) : (
            `${pesosCosto(n)}, fijo: no se mueve con el dólar`
          )}
        </span>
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
                {propias.has(v.id) && <span className="text-stone-400">(costo propio)</span>}
              </label>
            ))}
          </div>
          {otros.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-200 pt-2">
              <span className="text-xs text-stone-500">Hoy cuestan lo mismo:</span>
              {otros.map((o) => {
                const ids = cargables(o.variantes).filter((v) => !propias.has(v.id)).map((v) => v.id)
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

      {unidades.length > 1 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Ojo: hay elegidas que se miden distinto ({unidades.map((u) => `por ${u}`).join(', ')}) y
          van a quedar con el mismo número.
        </p>
      )}
      {distintos > 1 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Las elegidas hoy tienen {numero(distintos)} costos distintos. Al guardar quedan todas con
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

function Costo({ v }: { v: VarianteCosto }) {
  if (!v.costoUsd && !(v.costoPesos > 0)) return <>sin costo</>
  return (
    <>
      {v.costoUsd ? (
        <>
          {dolares(v.costoUsd)} <span className="text-stone-400">hoy {pesosCosto(v.costoPesos)}</span>
        </>
      ) : (
        pesosCosto(v.costoPesos)
      )}
      {v.unidad !== 'unidad' && <span className="text-stone-400"> {porUnidad(v.unidad)}</span>}
    </>
  )
}
