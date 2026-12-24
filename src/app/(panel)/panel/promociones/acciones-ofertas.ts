'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { catalogoCambio } from '@/lib/catalogo-publico'
import { aNumero, aPesos } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

export type EstadoOferta = { error?: string; ok?: string; id?: number }

/** La tienda y el panel ven el cambio enseguida, sin esperar el minuto del caché. */
function avisar() {
  catalogoCambio()
  revalidatePath('/panel/promociones')
  revalidatePath('/portal')
  revalidatePath('/')
}

function fallo(donde: string, e: { message: string; code?: string }): EstadoOferta {
  console.error(`[ofertas] ${donde} —`, e.code ?? '', e.message)
  return { error: e.message }
}

/** Alta o edición. La base la guarda entera o no guarda nada. */
export async function guardarOferta(_prev: EstadoOferta, formData: FormData): Promise<EstadoOferta> {
  await requireAdmin()

  const id = Number(formData.get('id') ?? 0) || null
  const nombre = String(formData.get('nombre') ?? '').trim()
  const desde = String(formData.get('desde') ?? '').trim()
  const hasta = String(formData.get('hasta') ?? '').trim()

  let escalones: { desde: number; precio: number }[]
  let variantes: number[]
  try {
    const e = JSON.parse(String(formData.get('escalones') ?? '[]')) as Record<string, unknown>[]
    escalones = e
      .filter((x) => String(x.desde ?? '').trim() || String(x.precio ?? '').trim())
      .map((x) => ({ desde: aNumero(x.desde), precio: aPesos(x.precio) }))
    const v = JSON.parse(String(formData.get('variantes') ?? '[]')) as unknown[]
    variantes = [...new Set(v.map(Number))].filter((x) => x > 0)
  } catch {
    return { error: 'No pudimos leer la promoción. Probá de nuevo.' }
  }

  if (!nombre) return { error: 'Ponele un nombre.' }
  if (variantes.length === 0) return { error: 'Agregá al menos un producto.' }
  if (escalones.length === 0) return { error: 'Cargá al menos un escalón de precio.' }
  if (escalones.some((e) => !(e.desde > 0) || !(e.precio > 0)))
    return { error: 'Cada escalón necesita una cantidad y un precio por unidad mayores a cero.' }
  if (new Set(escalones.map((e) => e.desde)).size < escalones.length)
    return { error: 'Hay dos escalones con la misma cantidad.' }
  const orden = [...escalones].sort((a, b) => a.desde - b.desde)
  if (orden.some((e, i) => i > 0 && e.precio > orden[i - 1].precio))
    return { error: 'Un escalón de más cantidad no puede salir más caro por unidad que el anterior.' }
  if (desde && hasta && hasta < desde) return { error: 'La fecha de fin es antes que la de inicio.' }

  const supabase = await createClient()

  // Lo que se vende en paquetes tiene su propio precio: la oferta no haría nada.
  const { data: conPaquetes, error: errPaq } = await supabase
    .from('presentaciones')
    .select('variantes(sku)')
    .eq('activo', true)
    .in('variante_id', variantes)
    .limit(1)
  if (errPaq) return fallo('presentaciones', errPaq)
  if (conPaquetes && conPaquetes.length > 0) {
    const sku = (conPaquetes[0] as unknown as { variantes: { sku: string } | null }).variantes?.sku
    return {
      error: `${sku ?? 'Uno de los productos'} se vende por paquete, con precio propio: no puede tener escalones promocionales.`,
    }
  }

  const { data, error } = await supabase.rpc('fn_guardar_oferta', {
    p_id: id,
    p_nombre: nombre,
    p_etiqueta: String(formData.get('etiqueta') ?? '').trim() || null,
    p_activa: formData.getAll('activa').includes('1'),
    p_desde: desde ? `${desde}T00:00:00-03:00` : null,
    p_hasta: hasta ? `${hasta}T23:59:59-03:00` : null,
    p_escalones: escalones,
    p_variantes: variantes,
  })
  if (error) return fallo('guardar', error)

  avisar()
  return { ok: 'Promoción guardada.', id: Number(data) }
}

/** Prenderla o apagarla. Puede fallar si un producto ya está en otra prendida. */
export async function prenderOferta(_prev: EstadoOferta, formData: FormData): Promise<EstadoOferta> {
  await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_prender_oferta', {
    p_id: Number(formData.get('id')),
    p_activa: formData.get('activa') === '1',
  })
  if (error) return fallo('prender', error)
  avisar()
  return {}
}

/** Borrarla. Los pedidos ya hechos no cambian: guardan el precio que se cobró. */
export async function borrarOferta(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return
  const supabase = await createClient()
  const { error } = await supabase.from('ofertas').delete().eq('id', id)
  if (error) fallo('borrar', error)
  avisar()
}
