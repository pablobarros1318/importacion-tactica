'use client'

import { aNumero } from '@/lib/format'
import { subirASalto } from '@/lib/grupos-precio'
import {
  cantidad as enUnidad,
  esGranel,
  paso,
  simbolo,
} from '@/lib/unidades'
import type { Cesta, Producto } from '@/lib/vidriera'

/**
 * El casillero de cantidad: menos, número, más.
 *
 * Estaba escrito adentro de la tarjeta de la vidriera. Ahora hace falta en tres
 * lugares —la tarjeta, el renglón de cada color en la ficha del producto y el
 * resumen del carrito—, así que vive solo. Las tres reglas raras que aprendió a
 * fuerza de errores viajan con él:
 *
 *  · lo que se vende por peso NO puede ser `type="number"`, porque ese tipo
 *    valida contra la locale del navegador y se come la coma de "250,5";
 *  · el paso del más y del menos es el mínimo de la variante, no uno: si se
 *    vende de a 50, tocar "+" tiene que sumar 50 (y 10 si combina con su línea).
 *    Si su categoría tiene un salto, el paso es ése, y al salir del casillero
 *    lo escrito sube al salto que sigue: 23 de a 10 queda en 30;
 *  · mientras alguien escribe, se guarda lo tecleado tal cual — si no, "250,"
 *    se reformatea a "250" y la coma desaparece justo antes de los decimales.
 *    Y borrar el número para escribir otro no saca el producto del carrito.
 */
export function ContadorCantidad({
  p,
  cesta,
  etiqueta,
}: {
  p: Producto
  cesta: Cesta
  /** Cómo nombrarlo en los lectores de pantalla. Por defecto, el SKU. */
  etiqueta?: string
}) {
  const nombre = etiqueta ?? p.sku
  const enCarrito = cesta.carrito[p.sku]?.paquetes ?? 0
  const enPaquetes = (p.presentaciones ?? []).length > 0
  const granel = esGranel(p.unidad) && !enPaquetes
  // De a cuánto suman el más y el menos: el mínimo de la variante (10 si
  // combina con su línea; si va sola, el de siempre).
  const minimo = enPaquetes ? 1 : cesta.minimoVariante(p)
  // El de su categoría, si tiene: ahí sólo valen los múltiplos.
  const fijo = enPaquetes ? 1 : cesta.saltoDe(p)
  const salto = fijo > 1 ? fijo : minimo
  // Bajar por debajo del mínimo la saca del carrito: dejar 5 cuando van al
  // menos 10 sería armar un pedido que después no se puede confirmar.
  const bajar = () => {
    // Con salto fijo, de 23 se baja a 20 y no a 13.
    const n = fijo > 1 ? (Math.ceil(enCarrito / fijo) - 1) * fijo : enCarrito - salto
    cesta.poner(p.sku, n >= minimo ? n : 0)
  }
  const subir = () =>
    cesta.poner(
      p.sku,
      fijo > 1 ? Math.max(minimo, (Math.floor(enCarrito / fijo) + 1) * fijo) : enCarrito + salto,
    )

  return (
    <div>
    <div className="flex items-stretch overflow-hidden rounded-lg border border-arena bg-white">
      <button
        type="button"
        onClick={bajar}
        aria-label={
          enPaquetes
            ? `Sacar un paquete de ${nombre}`
            : `Sacar ${enUnidad(salto, p.unidad)} de ${nombre}`
        }
        className="px-3 text-lg leading-none text-tinta-suave transition hover:bg-crema-suave hover:text-tinta"
      >
        −
      </button>

      <input
        type={granel ? 'text' : 'number'}
        inputMode="decimal"
        min={granel ? undefined : '0'}
        step={granel ? undefined : fijo > 1 ? fijo : paso(p.unidad)}
        value={
          cesta.crudos[p.sku] ?? (granel ? String(enCarrito).replace('.', ',') : enCarrito)
        }
        onChange={(e) => {
          const v = e.target.value
          if (granel && !/^[\d.,]*$/.test(v)) return
          cesta.escribir(p.sku, v)
          const n = granel ? aNumero(v) : Number(v)
          if (n > 0) cesta.poner(p.sku, n)
        }}
        onBlur={() => {
          // Vacío vuelve a lo que había; un cero escrito lo saca del carrito.
          const v = cesta.crudos[p.sku]
          if (v === undefined) return
          const n = granel ? aNumero(v) : Number(v)
          if (v.trim() !== '' && !(n > 0)) cesta.poner(p.sku, 0)
          else if (fijo > 1) {
            // Vacío: lo último que quedó puede ser un número a medio borrar.
            const escrito = v.trim() === '' ? enCarrito : n
            cesta.poner(p.sku, Math.max(minimo, subirASalto(escrito, fijo)))
          }
          cesta.escribir(p.sku, null)
        }}
        aria-label={`Cantidad de ${nombre}`}
        className="w-full min-w-0 border-x border-arena py-2 text-center text-sm tabular-nums outline-none focus:bg-crema-suave"
      />

      <span className="flex items-center whitespace-nowrap pr-2 text-xs text-tinta-suave">
        {/* Abreviado: en la grilla de dos columnas del celular, "paquetes"
            entero le come el lugar al número y lo deja cortado. */}
        {enPaquetes ? 'paq.' : simbolo(p.unidad)}
      </span>

      <button
        type="button"
        onClick={subir}
        aria-label={
          enPaquetes
            ? `Sumar un paquete a ${nombre}`
            : `Sumar ${enUnidad(salto, p.unidad)} a ${nombre}`
        }
        className="px-3 text-lg leading-none text-tinta-suave transition hover:bg-crema-suave hover:text-tinta"
      >
        +
      </button>
    </div>
    {fijo > 1 && (
      <p className="mt-1 text-center text-[11px] text-tinta-suave">
        se pide de a {enUnidad(fijo, p.unidad)}
      </p>
    )}
    </div>
  )
}
