'use client'

import { useActionState, useState } from 'react'
import { ajustarPacks, type EstadoArmado } from '@/app/(panel)/panel/armado/acciones'
import { numero } from '@/lib/format'
import { esGranel, simbolo } from '@/lib/unidades'
import {
  aproxPack,
  redondo,
  tamanioPack,
  textoSueltas,
  type Medida,
  type PackArmado,
} from '@/lib/packs'

const inicial: EstadoArmado = {}

/**
 * Corregir cómo está armado: abrir un pack de 100 en dos de 50, cerrar
 * sueltas en un pack, o abrir un pack para vender sueltas. Las unidades no se
 * mueven; sólo cambia cuántas están cerradas.
 */
export function EmpaqueArmado({
  sedeId,
  varianteId,
  fisico,
  tamanios,
  packs,
  medida = {},
}: {
  sedeId: number
  varianteId: number
  fisico: number
  tamanios: number[]
  packs: PackArmado[]
  medida?: Medida
}) {
  const [estado, accion, pendiente] = useActionState(ajustarPacks, inicial)

  // Tamaños escritos en el momento, que no están en la ficha. Al guardar con
  // packs de ese tamaño, la base los agrega a la ficha.
  const [extras, setExtras] = useState<number[]>([])
  const [nuevoTam, setNuevoTam] = useState('')

  // Los tamaños de la ficha, más cualquiera del que haya packs aunque ya no
  // esté en la ficha: si no, no habría forma de abrirlos.
  const todos = [
    ...new Set([...tamanios, ...packs.map((p) => p.tamanio), ...extras]),
  ].sort((a, b) => b - a)
  const tamNuevo = Number(nuevoTam) || 0
  const nuevoValido = Number.isInteger(tamNuevo) && tamNuevo >= 2 && !todos.includes(tamNuevo)
  const agregarTamanio = () => {
    if (!nuevoValido) return
    setExtras((x) => [...x, tamNuevo])
    setValores((v) => ({ ...v, [tamNuevo]: v[tamNuevo] ?? '0' }))
    setNuevoTam('')
  }
  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      todos.map((t) => [t, String(packs.find((p) => p.tamanio === t)?.packs ?? 0)]),
    ),
  )

  const enPacks = todos.reduce((a, t) => a + t * (Number(valores[t]) || 0), 0)
  const sueltas = redondo(fisico - enPacks)
  const granel = esGranel(medida.unidad)

  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="sede_id" value={sedeId} />
      <input type="hidden" name="variante_id" value={varianteId} />

      <div className="flex flex-wrap items-end gap-3">
        {todos.map((t) => (
          <label key={t} className="text-xs text-stone-500">
            <span className="mb-1 block">
              Packs de {granel ? tamanioPack(t, medida) : numero(t)}
              {aproxPack(t, medida) && (
                <span className="block text-stone-400">{aproxPack(t, medida)}</span>
              )}
            </span>
            <input type="hidden" name="pack_tamanio" value={t} />
            <input
              name="pack_cantidad"
              inputMode="numeric"
              value={valores[t] ?? '0'}
              onChange={(e) =>
                /^\d*$/.test(e.target.value) &&
                setValores((v) => ({ ...v, [t]: e.target.value }))
              }
              className="w-20 rounded-md border border-stone-300 px-2 py-1 text-sm tabular-nums text-stone-900 outline-none focus:border-stone-900"
            />
          </label>
        ))}
        <label className="text-xs text-stone-500">
          <span className="mb-1 block">{todos.length ? 'Otro tamaño' : `${granel ? 'Cantidad' : 'Unidades'} por pack`}</span>
          <span className="flex items-center gap-1">
            <input
              inputMode="numeric"
              value={nuevoTam}
              onChange={(e) => /^\d*$/.test(e.target.value) && setNuevoTam(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  agregarTamanio()
                }
              }}
              placeholder={`${simbolo(medida.unidad)} por pack`}
              className="w-24 rounded-md border border-stone-300 px-2 py-1 text-sm tabular-nums text-stone-900 outline-none focus:border-stone-900"
            />
            <button
              type="button"
              onClick={agregarTamanio}
              disabled={!nuevoValido}
              className="rounded-md border border-stone-300 px-2 py-1 text-xs text-stone-700 hover:bg-stone-100 disabled:opacity-50"
            >
              Sumar
            </button>
          </span>
        </label>
        <span
          className={[
            'pb-1.5 text-xs tabular-nums',
            sueltas < 0 ? 'text-red-700' : 'text-stone-500',
          ].join(' ')}
        >
          {sueltas < 0
            ? `Son ${numero(enPacks)} en packs y hay ${numero(fisico)}.`
            : `Quedan ${textoSueltas(sueltas, medida)}.`}
        </span>
        <button
          type="submit"
          disabled={pendiente || sueltas < 0}
          className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
      </div>

      {estado.error && (
        <p role="alert" className="text-xs text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  )
}
