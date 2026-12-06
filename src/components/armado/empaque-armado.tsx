'use client'

import { useActionState, useState } from 'react'
import { ajustarPacks, type EstadoArmado } from '@/app/(panel)/panel/armado/acciones'
import { numero } from '@/lib/format'

const inicial: EstadoArmado = {}

export type PackArmado = { tamanio: number; packs: number }

/** "2 × 100 · 1 × 50 · 30 sueltas": cómo está armado lo que hay. */
export function resumenEmpaque(packs: PackArmado[], sueltas: number) {
  const partes = packs
    .filter((p) => p.packs > 0)
    .map((p) => `${numero(p.packs)} × ${numero(p.tamanio)}`)
  if (sueltas > 0 || partes.length === 0) {
    partes.push(`${numero(sueltas)} ${sueltas === 1 ? 'suelta' : 'sueltas'}`)
  }
  return partes.join(' · ')
}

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
}: {
  sedeId: number
  varianteId: number
  fisico: number
  tamanios: number[]
  packs: PackArmado[]
}) {
  const [estado, accion, pendiente] = useActionState(ajustarPacks, inicial)

  // Los tamaños de la ficha, más cualquiera del que haya packs aunque ya no
  // esté en la ficha: si no, no habría forma de abrirlos.
  const todos = [...new Set([...tamanios, ...packs.map((p) => p.tamanio)])].sort((a, b) => b - a)
  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      todos.map((t) => [t, String(packs.find((p) => p.tamanio === t)?.packs ?? 0)]),
    ),
  )

  const enPacks = todos.reduce((a, t) => a + t * (Number(valores[t]) || 0), 0)
  const sueltas = fisico - enPacks

  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="sede_id" value={sedeId} />
      <input type="hidden" name="variante_id" value={varianteId} />

      <div className="flex flex-wrap items-end gap-3">
        {todos.map((t) => (
          <label key={t} className="text-xs text-stone-500">
            <span className="mb-1 block">Packs de {numero(t)}</span>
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
        <span
          className={[
            'pb-1.5 text-xs tabular-nums',
            sueltas < 0 ? 'text-red-700' : 'text-stone-500',
          ].join(' ')}
        >
          {sueltas < 0
            ? `Son ${numero(enPacks)} en packs y armadas hay ${numero(fisico)}.`
            : `Quedan ${numero(sueltas)} sueltas.`}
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
