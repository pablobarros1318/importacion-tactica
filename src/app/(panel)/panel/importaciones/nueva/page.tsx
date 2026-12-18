import Link from 'next/link'
import { requireAdmin, getSedes } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { FormImportacion } from '@/components/importaciones/form-importacion'
import { hoyLocal } from '@/lib/format'
import { obtenerDolar } from '@/lib/dolar'

export const metadata = { title: 'Nuevo embarque' }

export default async function NuevaImportacion() {
  await requireAdmin()
  const supabase = await createClient()

  // El código se sugiere como IMP-AAAA-NNN: el año en curso (en Argentina, no
  // en UTC, para que el 31/12 a la noche no salte de año) y un número que
  // arranca en 001 cada año. Se toma el más alto que ya exista +1, no la
  // cantidad: si se borró un embarque del medio, contar repetiría un código.
  const anio = hoyLocal().slice(0, 4)
  const prefijo = `IMP-${anio}-`
  const [sedes, codigosRes, dolar] = await Promise.all([
    getSedes(),
    supabase.from('importaciones').select('codigo').ilike('codigo', `${prefijo}%`),
    obtenerDolar(),
  ])

  const ultimo = ((codigosRes.data ?? []) as { codigo: string }[]).reduce((max, { codigo }) => {
    const n = Number(codigo.slice(prefijo.length))
    return Number.isInteger(n) && n > max ? n : max
  }, 0)
  const codigoSugerido = `${prefijo}${String(ultimo + 1).padStart(3, '0')}`

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link
          href="/panel/importaciones"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver a importaciones
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Nuevo embarque</h1>
        <p className="mt-1 text-sm text-stone-500">
          Primero los datos del embarque. Después le cargás los productos, y
          cuando llegue, lo recibís.
        </p>
      </div>

      <div className="rounded-lg border border-stone-200 bg-white px-4 py-4">
        <FormImportacion
          codigoSugerido={codigoSugerido}
          dolarHoy={dolar?.venta ?? null}
          sedes={sedes.map((s) => ({ id: Number(s.id), nombre: s.nombre }))}
        />
      </div>
    </div>
  )
}
