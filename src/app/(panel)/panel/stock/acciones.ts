'use server'

import { revalidatePath } from 'next/cache'
import { stockCambio } from '@/lib/catalogo-publico'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero } from '@/lib/format'
import { cantidad as conUnidad, esGranel } from '@/lib/unidades'

export type EstadoStock = {
  error?: string
  ok?: string
  /** Para no perder lo tipeado cuando el guardado falla. */
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[stock] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

const numeroDe = (v: FormDataEntryValue | null) => {
  // `aNumero` entiende "250,5" y también "1.250,5": el reemplazo simple
  // de coma por punto se comía el separador de miles.
  const n = aNumero(v)
  return Number.isFinite(n) ? n : null
}

/** Conteo de inventario: "conté y hay 47". */
export async function ajustarStock(
  _prev: EstadoStock,
  formData: FormData,
): Promise<EstadoStock> {
  const perfil = await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const contado = numeroDe(formData.get('contado'))
  const motivo = String(formData.get('motivo') ?? '').trim()
  const valores = { contado: String(formData.get('contado') ?? ''), motivo }

  if (!sede_id || !variante_id) return { error: 'Falta la sede o el producto.', valores }
  if (contado === null || contado < 0) {
    return { error: 'Poné la cantidad que contaste.', valores }
  }
  if (!motivo) {
    return { error: 'Escribí un motivo: sin eso el ajuste no se puede auditar después.', valores }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_ajustar_stock', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_contado: contado,
    p_motivo: motivo,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('ajustarStock', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/stock')
  revalidatePath(`/panel/stock/${variante_id}`)

  const delta = Number(data ?? 0)
  return {
    ok:
      delta === 0
        ? 'Contado: no había diferencia.'
        : delta > 0
          ? `Listo: aparecieron ${delta} unidades.`
          : `Listo: faltaban ${Math.abs(delta)} unidades.`,
  }
}

/**
 * Sumar stock que entró.
 *
 * Antes esto llamaba a `fn_cargar_stock`, que FIJA el número en vez de sumarlo:
 * con 10 en la sede y 30 escritos quedaban 30. Es lo que hace "Contar", que ya
 * existe aparte. Acá se agrega, que es lo que dice el botón.
 */
export async function agregarStock(
  _prev: EstadoStock,
  formData: FormData,
): Promise<EstadoStock> {
  const perfil = await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const sku = String(formData.get('sku') ?? '').trim().toUpperCase()
  const escrita = numeroDe(formData.get('cantidad'))
  // Si entra en packs, lo escrito es cantidad de packs y el
  // stock se sigue llevando en unidades. `pack` vacío es suelta.
  const pack = Number(formData.get('pack')) || 0
  const cantidad = escrita === null ? null : pack > 0 ? escrita * pack : escrita
  const costo = numeroDe(formData.get('costo'))
  const minimo = numeroDe(formData.get('minimo'))
  const ubicacion = String(formData.get('ubicacion') ?? '').trim()
  const motivo = String(formData.get('motivo') ?? '').trim()
  const valores = {
    sku,
    cantidad: String(formData.get('cantidad') ?? ''),
    costo: String(formData.get('costo') ?? ''),
    minimo: String(formData.get('minimo') ?? ''),
    ubicacion,
    motivo,
  }

  if (!sku) return { error: 'Elegí el producto.', valores }
  if (cantidad === null || escrita === null || cantidad <= 0) {
    return {
      error: pack
        ? 'Poné cuántos packs entraron: tiene que ser más que cero.'
        : 'Poné cuántas unidades entraron: tiene que ser más que cero.',
      valores,
    }
  }
  if (pack && (!Number.isInteger(pack) || pack < 2)) {
    return { error: 'El tamaño del pack tiene que ser un número entero de 2 en adelante.', valores }
  }
  if (pack && !Number.isInteger(escrita)) {
    return { error: 'Los packs se cuentan enteros.', valores }
  }

  const supabase = await createClient()
  // Devuelve el total que quedó, que es lo que hay que mostrar: así se ve de
  // una que la suma se hizo como se esperaba.
  const { data, error } = await supabase.rpc('fn_agregar_stock', {
    p_sede_id: sede_id,
    p_sku: sku,
    p_cantidad: cantidad,
    p_costo: costo,
    p_minimo: minimo,
    p_ubicacion: ubicacion || null,
    p_motivo: motivo || null,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('agregarStock', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/stock')
  revalidatePath('/panel')
  const total = Number(data ?? 0)
  const { data: variante } = await supabase
    .from('variantes')
    .select('id, unidad')
    .eq('sku', sku)
    .maybeSingle()
  const granel = esGranel(variante?.unidad)
  const cuanto = (n: number) => (granel ? conUnidad(n, variante?.unidad) : String(n))
  const enPacks = `${escrita} ${escrita === 1 ? 'pack' : 'packs'} de ${cuanto(pack)}`

  // Las unidades ya entraron como sueltas; ahora se marcan cerradas en packs.
  // Si falla, el stock igual quedó bien: sólo falta decir cómo está armado.
  if (pack) {
    const { error: errPacks } = variante
      ? await supabase.rpc('fn_ajustar_packs', {
          p_sede_id: sede_id,
          p_variante_id: variante.id,
          p_packs: { [pack]: escrita },
          p_absoluto: false,
        })
      : { error: { message: 'no se encontró el producto' } }
    revalidatePath('/panel/armado')
    if (errPacks) {
      loguear('agregarStock/packs', errPacks)
      return {
        error:
          `${sku}: entraron ${cuanto(cantidad)}${granel ? '' : ' unidades'}, pero no se pudieron marcar como ` +
          `${enPacks} (${errPacks.message}). Quedaron como sueltas: corregilo ` +
          'desde la pantalla de Armado.',
      }
    }
  }

  return {
    ok:
      `${sku}: entraron ${cuanto(cantidad)}` +
      (pack ? ` en ${enPacks}` : '') +
      `. Ahora hay ${cuanto(total)} en total.`,
  }
}

/** Mínimo y ubicación. No mueven stock. */
export async function guardarParametros(
  _prev: EstadoStock,
  formData: FormData,
): Promise<EstadoStock> {
  await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const minimo = numeroDe(formData.get('minimo'))
  const ubicacion = String(formData.get('ubicacion') ?? '').trim()

  if (!sede_id || !variante_id) return { error: 'Falta la sede o el producto.' }
  if (minimo !== null && minimo < 0) return { error: 'El mínimo no puede ser negativo.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_parametros_stock', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_minimo: minimo,
    p_ubicacion: ubicacion || null,
  })

  if (error) {
    loguear('guardarParametros', error)
    return { error: error.message }
  }

  revalidatePath('/panel/stock')
  revalidatePath(`/panel/stock/${variante_id}`)
  return { ok: 'Guardado.' }
}
