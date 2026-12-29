'use client'

import { useState } from 'react'
import { EditorPresentaciones } from '@/components/catalogo/editor-presentaciones'
import { BotonEditar } from '@/components/precios/precios-arbol'
import { numero, pesos, pesosCosto } from '@/lib/format'
import { cantidad, porUnidad, simbolo, type Unidad } from '@/lib/unidades'
import type { Paquete } from '@/lib/unidades-panel'

export type VariantePaquetes = {
  id: number
  productoId: number
  sku: string
  nombre: string
  unidad: Unidad
  /** El costo de hoy de un gramo (o ml), o 0 si todavía no tiene. */
  costo: number
  paquetes: Paquete[]
}

const conComa = (n: number) => String(n).replace('.', ',')

/**
 * Los precios de lo que va por peso o volumen. No tienen escalones: cada
 * paquete tiene el suyo, y se cambian con el mismo editor que en la ficha.
 */
export function PreciosPaquetes({
  variantes,
  margenMinimo,
}: {
  variantes: VariantePaquetes[]
  margenMinimo: number
}) {
  const [editando, setEditando] = useState<number | null>(null)

  return (
    <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 py-3">
        <h2 className="text-sm font-semibold">Por peso o volumen</h2>
        <p className="mt-0.5 text-xs text-stone-500">Se venden en paquetes: cada uno tiene su precio.</p>
      </div>
      <ul className="divide-y divide-stone-100">
        {variantes.map((v) => (
          <li key={v.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{v.nombre}</span>
              <span className="text-xs text-stone-400">{v.sku}</span>
              {v.costo > 0 && (
                <span className="text-xs text-stone-500">
                  costo hoy {pesosCosto(v.costo)} {porUnidad(v.unidad)}
                </span>
              )}
              <span className="ml-auto">
                <BotonEditar
                  abierto={editando === v.id}
                  etiqueta={`Cambiar los precios de ${v.nombre}`}
                  onClick={() => setEditando(editando === v.id ? null : v.id)}
                />
              </span>
            </div>

            {editando === v.id ? (
              <div className="rounded-md border border-stone-200 bg-stone-50 px-4 py-4">
                <EditorPresentaciones
                  varianteId={v.id}
                  productoId={v.productoId}
                  unidad={v.unidad}
                  presentaciones={v.paquetes.map((x) => ({
                    contenido: conComa(x.contenido),
                    precio: conComa(x.precio),
                    nombre: x.nombre ?? '',
                  }))}
                />
              </div>
            ) : v.paquetes.length === 0 ? (
              <p className="text-xs text-amber-700">Falta cargar los paquetes.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-stone-500">
                      <th className="py-1 font-normal">Paquete</th>
                      <th className="px-2 py-1 text-right font-normal">Precio</th>
                      <th className="px-2 py-1 text-right font-normal">Sale el {simbolo(v.unidad)}</th>
                      <th className="py-1 pl-2 text-right font-normal">Margen hoy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.paquetes.map((x) => {
                      const m = v.costo > 0 ? (x.precio / (x.contenido * v.costo) - 1) * 100 : null
                      return (
                        <tr key={x.id}>
                          <td className="py-1">
                            {cantidad(x.contenido, v.unidad)}
                            {x.nombre && <span className="ml-2 text-xs text-stone-400">{x.nombre}</span>}
                          </td>
                          <td className="px-2 py-1 text-right">{pesos(x.precio)}</td>
                          <td className="px-2 py-1 text-right text-stone-500">
                            {pesosCosto(x.precio / x.contenido)}
                          </td>
                          <td
                            className={`py-1 pl-2 text-right ${
                              m != null && m < margenMinimo ? 'text-amber-700' : 'text-stone-500'
                            }`}
                          >
                            {m == null ? '—' : `${numero(Math.round(m * 10) / 10)}%`}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
