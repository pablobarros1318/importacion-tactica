'use client'

import { useActionState, useState } from 'react'
import { elegirPacks, type EstadoPed } from '@/app/(panel)/panel/pedidos/acciones'
import { numero } from '@/lib/format'
import { esGranel } from '@/lib/unidades'
import { aproxPack, redondo, tamanioPack, textoSueltas, type Medida } from '@/lib/packs'

const inicial: EstadoPed = {}

/**
 * Con qué packs armados sale un renglón del pedido.
 *
 * Lo armado está en packs para facilitar la venta: si piden 150 y hay packs
 * de 100 y de 50, se entrega uno de cada uno en vez de contar sueltas. Lo que
 * se elige queda apartado para este pedido —no se ofrece en otro ni en una
 * transferencia— y sale del stock al despachar. El resto va suelto.
 *
 * `disponibles` ya descuenta lo que eligieron otros pedidos y transferencias,
 * pero no lo que eligió este mismo renglón. `sugerido` es el paquete que se
 * vendió: viene escrito, falta guardarlo.
 */
export function ElegirPacks({
  pedidoId,
  itemId,
  cantidad,
  elegidos,
  disponibles,
  medida = {},
  sugerido,
}: {
  pedidoId: number
  itemId: number
  cantidad: number
  elegidos: Record<string, number>
  disponibles: Record<string, number>
  medida?: Medida
  sugerido?: { tamanio: number; packs: number }
}) {
  const [estado, accion, pendiente] = useActionState(elegirPacks, inicial)

  // Los tamaños que hay en la sede, más los elegidos aunque ya no estén
  const tamanios = [
    ...new Set([...Object.keys(disponibles), ...Object.keys(elegidos)].map(Number)),
  ]
    .filter((t) => t > 0)
    .sort((a, b) => b - a)

  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      tamanios.map((t) => {
        const sinElegir = Object.keys(elegidos).length === 0
        const n =
          sinElegir && sugerido?.tamanio === t
            ? Math.min(sugerido.packs, Number(disponibles[t] ?? 0))
            : Number(elegidos[t] ?? 0)
        return [t, n > 0 ? String(n) : '']
      }),
    ),
  )

  if (tamanios.length === 0) return null

  const enPacks = tamanios.reduce((a, t) => a + t * (Number(valores[t]) || 0), 0)
  const sueltas = redondo(cantidad - enPacks)
  const pasado = tamanios.some((t) => (Number(valores[t]) || 0) > Number(disponibles[t] ?? 0))
  const cambiado = tamanios.some((t) => (Number(valores[t]) || 0) !== Number(elegidos[t] ?? 0))

  return (
    <form action={accion} className="mt-1.5 flex flex-wrap items-end gap-2 text-xs text-stone-500">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input type="hidden" name="item_id" value={itemId} />
      <span className="pb-1">Sale en</span>
      {tamanios.map((t) => (
        <label key={t} className="flex items-center gap-1">
          <input type="hidden" name="pack_tamanio" value={t} />
          <input
            name="pack_cantidad"
            inputMode="numeric"
            value={valores[t] ?? ''}
            placeholder="0"
            onChange={(e) =>
              /^\d*$/.test(e.target.value) && setValores((v) => ({ ...v, [t]: e.target.value }))
            }
            aria-label={`Packs de ${t}`}
            className={[
              'w-14 rounded border px-1.5 py-0.5 text-right text-xs tabular-nums text-stone-900 outline-none focus:border-stone-900',
              (Number(valores[t]) || 0) > Number(disponibles[t] ?? 0)
                ? 'border-amber-500'
                : 'border-stone-300',
            ].join(' ')}
          />
          <span>
            × {esGranel(medida.unidad) ? tamanioPack(t, medida) : numero(t)}{' '}
            {aproxPack(t, medida) && (
              <span className="text-stone-400">{aproxPack(t, medida)} </span>
            )}
            <span className="text-stone-400">(hay {numero(Number(disponibles[t] ?? 0))})</span>
          </span>
        </label>
      ))}
      <span className={['pb-1', sueltas < 0 ? 'text-red-700' : ''].join(' ')}>
        {sueltas < 0
          ? `· los packs suman ${numero(enPacks)} y el pedido lleva ${numero(cantidad)}`
          : `· ${textoSueltas(sueltas, medida)}`}
      </span>
      {cambiado && (
        <button
          type="submit"
          disabled={pendiente || sueltas < 0 || pasado}
          className="rounded bg-stone-900 px-2 py-0.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
      )}
      {estado.error && (
        <span role="alert" className="w-full text-red-700">
          {estado.error}
        </span>
      )}
      {estado.aviso && !cambiado && (
        <span role="status" className="w-full text-amber-700">
          {estado.aviso}
        </span>
      )}
      {estado.ok && !cambiado && (
        <span role="status" className="pb-1 text-emerald-700">
          {estado.ok}
        </span>
      )}
    </form>
  )
}
