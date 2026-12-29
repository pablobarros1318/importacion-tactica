'use client'

import { useActionState, useState } from 'react'
import { corregirPrecios, type EstadoPed } from '@/app/(panel)/panel/pedidos/acciones'
import { CampoDecimal } from '@/components/campo-decimal'
import type { RenglonManual } from '@/components/pedidos/form-pedido'
import { aNumero, aPesos, pesosExactos } from '@/lib/format'
import { cantidad, porUnidad } from '@/lib/unidades'

const inicial: EstadoPed = {}

export type RenglonPrecio = {
  id: number
  sku: string
  producto: string
  cantidad: number
  /** 'gramo' o 'mililitro' si va por peso o volumen; sin esto, se cuenta. */
  unidad?: string
  precio: number
  subtotal: number
  /** Parte de una promoción: el precio es el del paquete, no se toca. */
  promo: boolean
  /** Escrito a mano, fuera de catálogo: se puede quitar. */
  manual: boolean
}

const centavos = (n: number) => Math.round(n * 100) / 100

/**
 * Corregir a cuánto se vendió cada producto y agregar lo que se vendió fuera
 * de catálogo, sin mover lo que se cobró. Sirve aunque el pedido ya salió.
 *
 * El escalón lo calcula el sistema, y a veces se cobró otro. Sin esto la
 * diferencia quedaba como "se cobró de más" en vez de en el producto.
 */
export function FormPrecios({
  pedidoId,
  items,
  cobrado,
  aCuenta,
  pendiente: sinConfirmar,
}: {
  pedidoId: number
  items: RenglonPrecio[]
  /** Lo que entró o quedó a cuenta; null si todavía no se cobró. */
  cobrado: number | null
  aCuenta: boolean
  /** Mientras está pendiente los renglones se pueden volver a guardar. */
  pendiente: boolean
}) {
  const [res, accion, pendiente] = useActionState(corregirPrecios, inicial)
  const [abierto, setAbierto] = useState(false)
  // Sólo lo que se tocó: lo demás no viaja y queda como está.
  const [escritos, setEscritos] = useState<Record<number, string>>({})

  const [nuevos, setNuevos] = useState<RenglonManual[]>([])
  const [quitados, setQuitados] = useState<number[]>([])
  const cambiarNuevo = (i: number, k: keyof RenglonManual, v: string) =>
    setNuevos((x) => x.map((y, j) => (j === i ? { ...y, [k]: v } : y)))

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
      >
        Corregir precios o agregar productos fuera de catálogo
      </button>
    )
  }

  const filas = items.filter((i) => !quitados.includes(i.id)).map((i) => {
    const texto = escritos[i.id]
    const precio = texto === undefined ? i.precio : aPesos(texto)
    const valido = Number.isFinite(precio) && precio > 0
    const cambio = valido && precio !== i.precio
    return { ...i, nuevo: precio, valido, cambio, sub: cambio ? centavos(i.cantidad * precio) : i.subtotal }
  })
  const subNuevo = (r: RenglonManual) => {
    const s = aNumero(r.cantidad) * aPesos(r.precio)
    return Number.isFinite(s) && s > 0 ? centavos(s) : 0
  }
  const total = centavos(
    filas.reduce((a, f) => a + f.sub, 0) + nuevos.reduce((a, r) => a + subNuevo(r), 0),
  )
  const cambios = filas.filter((f) => f.cambio)
  const invalido =
    filas.some((f) => !f.valido) || nuevos.some((r) => !r.nombre.trim() || subNuevo(r) === 0)
  const sinCambios = cambios.length === 0 && nuevos.length === 0 && quitados.length === 0
  const diferencia = cobrado == null ? 0 : centavos(cobrado - total)

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input
        type="hidden"
        name="precios"
        value={JSON.stringify(cambios.map((f) => ({ item_id: f.id, precio_unitario: f.nuevo })))}
      />
      <input type="hidden" name="manuales" value={JSON.stringify(nuevos)} />
      <input type="hidden" name="quitar" value={JSON.stringify(quitados)} />
      <h3 className="text-sm font-medium">Corregir el detalle</h3>
      <ul className="divide-y divide-stone-100 text-sm">
        {filas.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 flex-1">
              {f.producto}
              <span className="ml-2 text-xs text-stone-400">
                {f.sku} · {cantidad(f.cantidad, f.unidad)}
              </span>
            </span>
            {f.promo ? (
              <span className="text-xs text-stone-500">precio de la promoción</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="text-stone-500">$</span>
                <CampoDecimal
                  value={escritos[f.id] ?? String(f.precio).replace('.', ',')}
                  onChange={(v) => setEscritos((x) => ({ ...x, [f.id]: v }))}
                  aria-label={`Precio ${porUnidad(f.unidad)} de ${f.producto}`}
                  className={`w-28 rounded-md border px-2.5 py-1.5 text-right text-sm tabular-nums outline-none focus:border-stone-900 ${
                    f.valido ? 'border-stone-300' : 'border-red-400'
                  }`}
                />
                <span className="text-xs text-stone-500">{porUnidad(f.unidad)}</span>
              </span>
            )}
            <span className="w-32 text-right tabular-nums">{pesosExactos(f.sub)}</span>
            {f.manual && (
              <button
                type="button"
                onClick={() => setQuitados((x) => [...x, f.id])}
                aria-label={`Quitar ${f.producto}`}
                className="rounded-md px-2 py-1 text-stone-500 hover:bg-stone-100"
              >
                ✕
              </button>
            )}
          </li>
        ))}
        {nuevos.map((r, i) => (
          <li key={`nuevo-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <input
              value={r.nombre}
              onChange={(e) => cambiarNuevo(i, 'nombre', e.target.value)}
              placeholder="Producto fuera de catálogo"
              aria-label="Nombre del producto fuera de catálogo"
              className="min-w-40 flex-1 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
            />
            <CampoDecimal
              value={r.cantidad}
              onChange={(v) => cambiarNuevo(i, 'cantidad', v)}
              placeholder="cantidad"
              aria-label="Cantidad"
              className="w-24 rounded-md border border-stone-300 px-2.5 py-1.5 text-right text-sm tabular-nums outline-none focus:border-stone-900"
            />
            <span className="flex items-center gap-1.5">
              <span className="text-stone-500">$</span>
              <CampoDecimal
                value={r.precio}
                onChange={(v) => cambiarNuevo(i, 'precio', v)}
                placeholder="precio"
                aria-label="Precio por unidad"
                className="w-28 rounded-md border border-stone-300 px-2.5 py-1.5 text-right text-sm tabular-nums outline-none focus:border-stone-900"
              />
              <span className="text-xs text-stone-500">c/u</span>
            </span>
            <span className="w-32 text-right tabular-nums">{pesosExactos(subNuevo(r))}</span>
            <button
              type="button"
              onClick={() => setNuevos((x) => x.filter((_, j) => j !== i))}
              aria-label="Quitar producto fuera de catálogo"
              className="rounded-md px-2 py-1 text-stone-500 hover:bg-stone-100"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setNuevos((x) => [...x, { nombre: '', cantidad: '1', precio: '' }])}
        className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
      >
        + Agregar uno fuera de catálogo
      </button>

      <div className="space-y-1 text-right text-sm tabular-nums">
        <p>
          Suman los productos <strong className="font-semibold">{pesosExactos(total)}</strong>
        </p>
        {cobrado != null && (
          <p className={diferencia === 0 ? 'text-emerald-700' : 'text-amber-700'}>
            {aCuenta ? 'A cuenta' : 'Cobrado'} {pesosExactos(cobrado)} ·{' '}
            {diferencia === 0
              ? 'coincide'
              : diferencia > 0
                ? `${pesosExactos(diferencia)} de más, sin producto que lo explique`
                : `${pesosExactos(-diferencia)} de menos, queda como descuento`}
          </p>
        )}
      </div>

      <p className="text-xs text-stone-500">
        {cobrado != null
          ? aCuenta
            ? 'No cambia lo que debe el cliente. '
            : 'No cambia lo que se cobró. '
          : 'Cambia el total a cobrar. '}
        La lista de precios y el stock quedan igual.
        {sinConfirmar &&
          ' Ojo: si después tocás “Guardar renglones”, vuelven los precios de lista.'}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pendiente || invalido || sinCambios}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar el detalle'}
        </button>
        <button
          type="button"
          onClick={() => {
            setEscritos({})
            setNuevos([])
            setQuitados([])
            setAbierto(false)
          }}
          className="px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
        >
          Cancelar
        </button>
      </div>
      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
    </form>
  )
}
