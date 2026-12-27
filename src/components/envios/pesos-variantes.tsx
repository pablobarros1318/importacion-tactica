'use client'

import { useActionState, useMemo, useState } from 'react'
import { FiltrosProductos } from '@/components/filtros-productos'
import { paraBuscar } from '@/lib/buscar'
import { filtrarProductos, type DatosFiltro } from '@/lib/filtro-productos'
import { guardarPesos, type EstadoPesos } from '@/app/(panel)/panel/envios/pesos'

const inicial: EstadoPesos = {}

export type VariantePeso = {
  id: number
  sku: string
  nombre: string
  unidad: 'unidad' | 'gramo' | 'mililitro'
  peso_gr: number | null
  largo_cm: number | null
  ancho_cm: number | null
  alto_cm: number | null
}

const CAMPOS = [
  { campo: 'peso_gr', titulo: 'Peso (g)' },
  { campo: 'largo_cm', titulo: 'Largo' },
  { campo: 'ancho_cm', titulo: 'Ancho' },
  { campo: 'alto_cm', titulo: 'Alto' },
] as const

const completa = (v: VariantePeso) => CAMPOS.every((c) => Number(v[c.campo]) > 0)

const texto = (n: number | null) => (n && n > 0 ? String(n).replace('.', ',') : '')

/**
 * Peso y medidas por pieza de cada variante, todas juntas, para que el carrito
 * pueda elegir la caja y estimar el envío.
 */
export function PesosVariantes({
  variantes,
  datosFiltro,
  sinMedidas = false,
}: {
  variantes: VariantePeso[]
  datosFiltro: DatosFiltro
  /** La base todavía no tiene las columnas de medidas. */
  sinMedidas?: boolean
}) {
  const [estado, accion, pendiente] = useActionState(guardarPesos, inicial)
  const [soloFaltan, setSoloFaltan] = useState(false)
  const [q, setQ] = useState('')
  const [elegido, setElegido] = useState<{ cat: number | null; cap: string }>({ cat: null, cap: '' })

  const porPieza = variantes
  const faltan = porPieza.filter((v) => !completa(v)).length
  const rapido = useMemo(() => {
    const busqueda = paraBuscar(q)
    return filtrarProductos({
      datos: datosFiltro,
      filas: soloFaltan ? porPieza.filter((v) => !completa(v)) : porPieza,
      idDe: (v) => v.id,
      coincide: (v) =>
        !busqueda ||
        paraBuscar(v.sku).includes(busqueda) ||
        paraBuscar(v.nombre).includes(busqueda),
      ...elegido,
    })
  }, [datosFiltro, soloFaltan, porPieza, q, elegido])
  const visibles = new Set(rapido.filas)
  const campos = sinMedidas ? CAMPOS.slice(0, 1) : CAMPOS

  return (
    <form action={accion} className="space-y-4 rounded-lg border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Peso y medidas de los productos</h2>
          <p className="text-sm text-stone-500">
            De una pieza: el peso en gramos y el largo, ancho y alto en centímetros. Con
            esto el carrito puede calcular la caja y el costo aproximado del envío. Por
            ahora el cliente no lo ve: se activa cuando estén todos cargados.
          </p>
        </div>
        <p
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            faltan ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {faltan ? `Faltan ${faltan} de ${porPieza.length}` : 'Están todos'}
        </p>
      </div>

      {sinMedidas && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Para cargar las medidas, primero hay que correr{' '}
          <code>supabase/medidas-envio.sql</code> en el editor SQL de Supabase. Mientras
          tanto se puede cargar el peso.
        </p>
      )}

      <label className="flex items-center gap-2 text-sm text-stone-600">
        <input type="checkbox" checked={soloFaltan} onChange={(e) => setSoloFaltan(e.target.checked)} />
        Mostrar sólo los que faltan
      </label>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        // Enter guardaría el formulario
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        placeholder="Buscar por nombre o SKU…"
        aria-label="Buscar producto"
        autoComplete="off"
        className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
      />
      <FiltrosProductos
        filtro={rapido}
        alElegir={(e) => setElegido({ cat: Number(e.cat) || null, cap: e.cap })}
      />

      <div className="max-h-[28rem] overflow-y-auto rounded-md border border-stone-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-stone-50 text-left text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">SKU</th>
              {campos.map((c) => (
                <th key={c.campo} className="w-20 px-2 py-2 text-right font-medium">
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {porPieza.map((v) => (
              // Las ocultas siguen en el form (hidden), así no se pierde lo tipeado.
              <tr key={v.id} hidden={!visibles.has(v)}>
                <td className="px-3 py-1.5">{v.nombre}</td>
                <td className="px-3 py-1.5 font-mono text-xs text-stone-500">{v.sku}</td>
                {campos.map((c) => (
                  <td key={c.campo} className="px-2 py-1.5 text-right">
                    <input
                      type="hidden"
                      name={`antes_${c.campo}_${v.id}`}
                      value={texto(v[c.campo])}
                    />
                    <input
                      name={`${c.campo}_${v.id}`}
                      defaultValue={texto(v[c.campo])}
                      inputMode="decimal"
                      placeholder="—"
                      aria-label={`${c.titulo} de ${v.nombre}`}
                      className="w-16 rounded-md border border-stone-300 px-2 py-1 text-right tabular-nums outline-none focus:border-stone-900"
                    />
                  </td>
                ))}
              </tr>
            ))}
            {visibles.size === 0 && (
              <tr>
                <td colSpan={2 + campos.length} className="px-3 py-8 text-center text-stone-400">
                  Ningún producto coincide con el filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-stone-500">
        Las medidas son de una pieza sola, en cm (si viene con tapa, con la tapa
        puesta). Al estimar se suma un 30 % de espacio por cómo se acomoda, se elige la
        caja más chica que alcance y se le suma un 10 % y 150 g de embalaje al peso.
        Todo redondea para arriba.
      </p>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar pesos'}
        </button>
        {estado.error && <p role="alert" className="text-sm text-red-700">{estado.error}</p>}
        {estado.ok && <p className="text-sm text-emerald-700">{estado.ok}</p>}
      </div>
    </form>
  )
}
