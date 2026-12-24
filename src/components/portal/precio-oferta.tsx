import type { OfertaDeProducto } from '@/lib/ofertas'
import type { PrecioVisto } from '@/lib/grupos-precio'
import { precioPorUnidad, type Unidad } from '@/lib/unidades'

/** El cartel de que un producto está en promoción. */
export function CartelOferta({ oferta }: { oferta: OfertaDeProducto }) {
  return (
    <span
      title={oferta.nombre}
      className="rounded-full bg-red-700 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white"
    >
      {oferta.etiqueta || 'Promo'}
    </span>
  )
}

/** El precio de lista tachado, para poner antes del promocional. Nada si la
 *  promoción no se está aplicando. */
export function PrecioTachado({ visto, unidad }: { visto: PrecioVisto; unidad: Unidad }) {
  if (!visto.enOferta) return null
  return (
    <s className="mr-1.5 text-[0.75em] font-normal text-tinta-suave">
      <span className="sr-only">Precio original: </span>
      {precioPorUnidad(visto.lista, unidad)}
    </s>
  )
}
