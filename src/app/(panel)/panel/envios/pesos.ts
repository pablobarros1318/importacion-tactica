'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { catalogoCambio } from '@/lib/catalogo-publico'
import { aNumero } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

export type EstadoPesos = { error?: string; ok?: string }

const CAMPOS = [
  { campo: 'peso_gr', nombre: 'peso', max: 50000, ejemplo: 'los gramos, ej. 250' },
  { campo: 'largo_cm', nombre: 'largo', max: 200, ejemplo: 'los cm, ej. 7,5' },
  { campo: 'ancho_cm', nombre: 'ancho', max: 200, ejemplo: 'los cm, ej. 7,5' },
  { campo: 'alto_cm', nombre: 'alto', max: 200, ejemplo: 'los cm, ej. 7,5' },
] as const

type Campo = (typeof CAMPOS)[number]['campo']

/**
 * Guarda peso y medidas por pieza de las variantes de la lista. Cada casillero
 * viaja como `<campo>_<id>`, con lo que tenía antes en `antes_<campo>_<id>`:
 * sólo se escriben las variantes que cambiaron.
 */
export async function guardarPesos(
  _prev: EstadoPesos,
  formData: FormData,
): Promise<EstadoPesos> {
  await requireAdmin()

  const cambios = new Map<number, Partial<Record<Campo, number | null>>>()
  for (const [k, v] of formData.entries()) {
    const m = /^(peso_gr|largo_cm|ancho_cm|alto_cm)_(\d+)$/.exec(k)
    if (!m) continue
    const def = CAMPOS.find((c) => c.campo === m[1])!
    const id = Number(m[2])
    const texto = String(v).trim()
    if (texto === String(formData.get(`antes_${k}`) ?? '').trim()) continue

    let valor: number | null = null
    if (texto !== '') {
      const n = aNumero(texto)
      if (!Number.isFinite(n) || n <= 0 || n > def.max) {
        return { error: `Hay un ${def.nombre} que no se entiende: "${texto}". Poné ${def.ejemplo}.` }
      }
      valor = Math.round(n * 10) / 10
    }
    cambios.set(id, { ...cambios.get(id), [def.campo]: valor })
  }
  if (cambios.size === 0) return { ok: 'No había cambios.' }

  const supabase = await createClient()
  for (const [id, valores] of cambios) {
    const { error } = await supabase.from('variantes').update(valores).eq('id', id)
    if (error) {
      console.error('[envios] guardarPesos —', error.code ?? '', error.message)
      return {
        error: error.message.includes('largo_cm')
          ? 'Faltan las columnas de medidas en la base: hay que correr supabase/medidas-envio.sql.'
          : `No se pudo guardar: ${error.message}`,
      }
    }
  }

  catalogoCambio()
  revalidatePath('/panel/envios')
  revalidatePath('/portal/carrito')
  return {
    ok: cambios.size === 1 ? 'Se guardó 1 variante.' : `Se guardaron ${cambios.size} variantes.`,
  }
}
