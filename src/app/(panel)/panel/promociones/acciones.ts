'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { catalogoCambio } from '@/lib/catalogo-publico'
import { aNumero, aPesos } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

export type EstadoPromo = { error?: string; ok?: string; id?: number }

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[promociones] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

/** La tienda y el panel ven el cambio enseguida, sin esperar el minuto del caché. */
function avisar() {
  catalogoCambio()
  revalidatePath('/panel/promociones')
  revalidatePath('/portal')
  revalidatePath('/')
}

type ComponenteForm = { id?: number; cantidad: number; variantes: number[] }

/** "2026-12-31" (del input de fecha) → el final de ese día en Argentina. */
function fechaHasta(t: string): string | null {
  return t ? `${t}T23:59:59-03:00` : null
}
function fechaDesde(t: string): string | null {
  return t ? `${t}T00:00:00-03:00` : null
}

/**
 * Alta o edición de una promoción con todo lo que trae.
 *
 * Los componentes que ya existían se actualizan en su lugar, no se borran y
 * se vuelven a crear: un pedido pendiente recuerda de qué componente salió
 * cada renglón, y cambiarle el id lo dejaría sin poder editarse.
 */
export async function guardarPromocion(
  _prev: EstadoPromo,
  formData: FormData,
): Promise<EstadoPromo> {
  await requireAdmin()

  const id = Number(formData.get('id') ?? 0) || null
  const nombre = String(formData.get('nombre') ?? '').trim()
  const precio = aPesos(formData.get('precio'))
  const desde = String(formData.get('desde') ?? '').trim()
  const hasta = String(formData.get('hasta') ?? '').trim()

  let componentes: ComponenteForm[] = []
  try {
    const crudo = JSON.parse(String(formData.get('componentes') ?? '[]'))
    componentes = (Array.isArray(crudo) ? crudo : []).map((c: Record<string, unknown>) => ({
      id: Number(c?.id) > 0 ? Number(c.id) : undefined,
      cantidad: aNumero(c?.cantidad),
      variantes: [...new Set((Array.isArray(c?.variantes) ? c.variantes : []).map(Number))].filter(
        (v) => v > 0,
      ),
    }))
  } catch {
    return { error: 'No pudimos leer lo que trae la promoción. Probá de nuevo.' }
  }

  if (!nombre) return { error: 'Ponele un nombre.' }
  if (!(precio > 0)) return { error: 'El precio tiene que ser un número mayor a cero.' }
  if (componentes.length === 0) return { error: 'Agregá al menos un producto a la promoción.' }
  const malo = componentes.findIndex((c) => !(c.cantidad > 0) || c.variantes.length === 0)
  if (malo >= 0)
    return {
      error: `Revisá el producto ${malo + 1}: necesita una cantidad mayor a cero y al menos una opción.`,
    }
  if (desde && hasta && hasta < desde) return { error: 'La fecha de fin es antes que la de inicio.' }

  const fila = {
    nombre,
    descripcion: String(formData.get('descripcion') ?? '').trim() || null,
    etiqueta: String(formData.get('etiqueta') ?? '').trim() || null,
    precio,
    // El tilde viaja junto con un "0" oculto (para que destildado también
    // llegue): vale si entre los dos hay un "1".
    activa: formData.getAll('activa').includes('1'),
    desde: fechaDesde(desde),
    hasta: fechaHasta(hasta),
    orden: Math.floor(Number(formData.get('orden') ?? 0)) || 0,
  }

  const supabase = await createClient()

  let promoId = id
  if (promoId) {
    const { error } = await supabase.from('promociones').update(fila).eq('id', promoId)
    if (error) {
      loguear('guardar', error)
      return { error: error.message }
    }
  } else {
    const { data, error } = await supabase.from('promociones').insert(fila).select('id').single()
    if (error || !data) {
      loguear('crear', error)
      return { error: error?.message ?? 'No se pudo crear la promoción.' }
    }
    promoId = Number(data.id)
  }

  // Los componentes: los que siguen se actualizan, los nuevos se crean y los
  // que se sacaron se borran (con sus opciones, en cascada).
  const { data: actuales } = await supabase
    .from('promocion_componentes')
    .select('id')
    .eq('promocion_id', promoId)
  const quedan = new Set(componentes.map((c) => c.id).filter(Boolean))
  const sacar = (actuales ?? []).map((c) => Number(c.id)).filter((x) => !quedan.has(x))
  if (sacar.length > 0) {
    const { error } = await supabase.from('promocion_componentes').delete().in('id', sacar)
    if (error) {
      loguear('sacar componentes', error)
      return { error: error.message, id: promoId }
    }
  }

  for (const [orden, c] of componentes.entries()) {
    let compId = c.id && (actuales ?? []).some((x) => Number(x.id) === c.id) ? c.id : null
    if (compId) {
      const { error } = await supabase
        .from('promocion_componentes')
        .update({ cantidad: c.cantidad, orden })
        .eq('id', compId)
      if (error) {
        loguear('componente', error)
        return { error: error.message, id: promoId }
      }
    } else {
      const { data, error } = await supabase
        .from('promocion_componentes')
        .insert({ promocion_id: promoId, cantidad: c.cantidad, orden })
        .select('id')
        .single()
      if (error || !data) {
        loguear('componente nuevo', error)
        return { error: error?.message ?? 'No se pudo guardar un producto.', id: promoId }
      }
      compId = Number(data.id)
    }

    await supabase.from('promocion_opciones').delete().eq('componente_id', compId)
    const { error } = await supabase
      .from('promocion_opciones')
      .insert(c.variantes.map((variante_id) => ({ componente_id: compId, variante_id })))
    if (error) {
      loguear('opciones', error)
      return { error: error.message, id: promoId }
    }
  }

  avisar()
  return { ok: id ? 'Promoción guardada.' : 'Promoción creada.', id: promoId ?? undefined }
}

/** Prenderla o apagarla, sin entrar a editarla. */
export async function cambiarActiva(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return
  const supabase = await createClient()
  const { error } = await supabase
    .from('promociones')
    .update({ activa: formData.get('activa') === '1' })
    .eq('id', id)
  if (error) loguear('cambiarActiva', error)
  avisar()
}

/**
 * Borrarla. Los pedidos que ya la usaron no se tocan: guardan el nombre y el
 * precio que se cobró, y sólo pierden el enlace a la promoción.
 */
export async function borrarPromocion(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return
  const supabase = await createClient()
  const { error } = await supabase.from('promociones').delete().eq('id', id)
  if (error) loguear('borrar', error)
  avisar()
}
