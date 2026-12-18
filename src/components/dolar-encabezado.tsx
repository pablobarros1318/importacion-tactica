import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { hoyLocal } from '@/lib/format'

/**
 * Cuánto tiene que moverse el dólar contra el día anterior cargado para
 * marcarse en rojo. 2% en un día ya cambia los márgenes de forma visible.
 */
export const FLUCTUACION_ALERTA_PCT = 2

const dosDecimales = (n: number) =>
  n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const diaMes = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/**
 * El dólar oficial en el encabezado del panel, debajo de la sede.
 *
 * Muestra la variación contra el día anterior que haya cargado (los fines de
 * semana no hay cotización nueva, así que compara con el último día hábil
 * guardado). Si se movió {FLUCTUACION_ALERTA_PCT}% o más, para arriba o para
 * abajo, se pone en rojo. Lleva a Precios, donde están los márgenes.
 */
export async function DolarEncabezado() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('cotizaciones_dolar')
    .select('fecha, venta')
    .order('fecha', { ascending: false })
    .limit(2)

  // Sin la tabla (falta la migración) o sin cotizaciones: no se muestra nada.
  if (error || !data || data.length === 0) return null

  const hoy = { fecha: String(data[0].fecha), venta: Number(data[0].venta) }
  const antes = data[1] ? { fecha: String(data[1].fecha), venta: Number(data[1].venta) } : null
  const variacion = antes && antes.venta > 0 ? ((hoy.venta - antes.venta) / antes.venta) * 100 : null
  const fuerte = variacion != null && Math.abs(variacion) >= FLUCTUACION_ALERTA_PCT
  const esDeHoy = hoy.fecha === hoyLocal()

  const titulo = [
    `Dólar oficial (venta) del ${diaMes(hoy.fecha)}: $${dosDecimales(hoy.venta)}`,
    antes && `Anterior (${diaMes(antes.fecha)}): $${dosDecimales(antes.venta)}`,
    fuerte && `Se movió más de ${FLUCTUACION_ALERTA_PCT}%: revisá los márgenes en Precios`,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <Link
      href="/panel/precios"
      title={titulo}
      className={[
        'inline-flex items-center gap-1 rounded px-1.5 text-xs tabular-nums leading-5 transition',
        fuerte
          ? 'bg-red-50 font-medium text-red-700 hover:bg-red-100'
          : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900',
      ].join(' ')}
    >
      <span>Dólar</span>
      <strong className={fuerte ? 'font-semibold' : 'font-medium text-stone-700'}>
        ${dosDecimales(hoy.venta)}
      </strong>
      {variacion != null && Math.abs(variacion) >= 0.05 && (
        <span>
          {variacion > 0 ? '▲' : '▼'}
          {Math.abs(variacion).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%
        </span>
      )}
      {!esDeHoy && <span className="text-stone-400">· {diaMes(hoy.fecha)}</span>}
    </Link>
  )
}
