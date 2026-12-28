'use server'

import { revalidatePath } from 'next/cache'
import { stockCambio } from '@/lib/catalogo-publico'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero } from '@/lib/format'

export type EstadoArmado = {
  error?: string
  ok?: string
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[armado] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

const numeroDe = (v: FormDataEntryValue | null) => {
  // `aNumero` entiende "250,5" y también "1.250,5": el reemplazo simple
  // de coma por punto se comía el separador de miles.
  const n = aNumero(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Las roturas llegan como pares de campos paralelos: para cada insumo, su id y
 * lo que se rompió. Se arma el objeto {id: cantidad} que espera la base,
 * salteando los ceros.
 */
function leerMermas(formData: FormData): Record<string, number> {
  const ids = formData.getAll('merma_id').map(String)
  const cants = formData.getAll('merma_cantidad').map((v) => numeroDe(v) ?? 0)
  const out: Record<string, number> = {}
  ids.forEach((id, i) => {
    const c = cants[i] ?? 0
    if (c > 0) out[id] = c
  })
  return out
}

/**
 * Si se armó en packs, la cantidad del formulario es de packs: acá se pasa a
 * unidades, que es en lo que se lleva el stock. `pack` vacío es suelta.
 */
function leerCantidad(formData: FormData) {
  const escrita = numeroDe(formData.get('cantidad'))
  const pack = Number(formData.get('pack')) || 0
  if (escrita === null) return { escrita, pack, unidades: null }
  return { escrita, pack, unidades: pack > 0 ? escrita * pack : escrita }
}

const enPacks = (packs: number, pack: number) =>
  `${packs} ${packs === 1 ? 'pack' : 'packs'} de ${pack}`

/** El caso normal: ya armé, lo registro. */
export async function registrarArmado(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  const perfil = await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const { escrita, pack, unidades: cantidad } = leerCantidad(formData)
  const notas = String(formData.get('notas') ?? '').trim()
  const mermas = leerMermas(formData)
  const valores = { cantidad: String(formData.get('cantidad') ?? ''), notas }

  if (!variante_id) return { error: 'Elegí qué armaste.', valores }
  if (cantidad === null || escrita === null || cantidad <= 0) {
    return { error: pack ? 'Poné cuántos packs armaste.' : 'Poné cuántas unidades armaste.', valores }
  }
  if (pack && !Number.isInteger(escrita)) {
    return { error: 'Los packs se cuentan enteros.', valores }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_armar', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_cantidad: cantidad,
    p_mermas: mermas,
    p_notas: notas || null,
    p_usuario_id: perfil.id,
    // Si no se elige, la base atribuye la rotura al último embarque recibido
    // que trajo esos insumos.
    p_importacion_id: Number(formData.get('importacion_id')) || null,
  })

  if (error) {
    loguear('registrarArmado', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock')

  // Las unidades ya entraron como sueltas; ahora se marcan cerradas en packs.
  // Si esto fallara, el armado igual quedó bien registrado: sólo falta decir
  // cómo está armado, y eso se corrige desde la tabla.
  if (pack) {
    const { error: errPacks } = await supabase.rpc('fn_ajustar_packs', {
      p_sede_id: sede_id,
      p_variante_id: variante_id,
      p_packs: { [pack]: escrita },
      p_absoluto: false,
    })
    if (errPacks) {
      loguear('registrarArmado/packs', errPacks)
      return {
        error:
          `Orden ${data}: ${cantidad} unidades armadas, pero no se pudieron marcar ` +
          `como ${enPacks(escrita, pack)} (${errPacks.message}). Quedaron como sueltas: ` +
          'corregilo desde "¿Qué dejé armado?".',
      }
    }
  }

  const rotas = Object.values(mermas).reduce((a, b) => a + b, 0)
  return {
    ok:
      `Orden ${data}: ${cantidad} unidades armadas` +
      (pack ? ` en ${enPacks(escrita, pack)}` : '') +
      (rotas > 0 ? `, ${rotas} insumos rotos anotados.` : '.'),
  }
}

/** Decir cómo está armado lo que hay: cuántos packs cerrados de cada tamaño. */
export async function ajustarPacks(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const tamanios = formData.getAll('pack_tamanio').map((v) => Number(v))
  const cantidades = formData.getAll('pack_cantidad').map((v) => numeroDe(v) ?? 0)

  if (!sede_id || !variante_id) return { error: 'Falta el producto.' }
  if (cantidades.some((c) => c < 0 || !Number.isInteger(c))) {
    return { error: 'Los packs se cuentan enteros.' }
  }

  const packs: Record<string, number> = {}
  tamanios.forEach((t, i) => {
    if (t > 0 && cantidades[i] > 0) packs[t] = cantidades[i]
  })

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_ajustar_packs', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_packs: packs,
    p_absoluto: true,
  })

  if (error) {
    loguear('ajustarPacks', error)
    return { error: error.message }
  }

  revalidatePath('/panel/armado')
  return { ok: 'Listo.' }
}

/**
 * Sumar packs recién cerrados a los que ya había, o descontar los que se
 * abrieron. Llega la diferencia y no el total: suma la base, sobre lo que haya
 * en ese momento.
 */
export async function moverPacks(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const tamanio = Number(formData.get('tamanio'))
  const cantidad = Number(formData.get('cantidad'))
  const abrir = formData.get('modo') === 'abrir'

  if (!sede_id || !variante_id) return { error: 'Elegí el producto.' }
  if (!Number.isInteger(tamanio) || tamanio < 2) return { error: 'Elegí el tamaño del pack.' }
  if (!Number.isInteger(cantidad) || cantidad < 1) return { error: 'Poné cuántos packs.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_ajustar_packs', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_packs: { [tamanio]: abrir ? -cantidad : cantidad },
    p_absoluto: false,
  })

  if (error) {
    loguear('moverPacks', error)
    return { error: error.message }
  }

  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock')
  const uno = cantidad === 1
  return {
    ok:
      `Listo: ${enPacks(cantidad, tamanio)} ` +
      (abrir ? (uno ? 'abierto.' : 'abiertos.') : uno ? 'sumado.' : 'sumados.'),
  }
}

/** Dejar anotado algo para armar después. */
export async function planificarArmado(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  const perfil = await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const { escrita, pack, unidades: cantidad } = leerCantidad(formData)
  const notas = String(formData.get('notas') ?? '').trim()
  const valores = { cantidad: String(formData.get('cantidad') ?? ''), notas }

  if (!variante_id) return { error: 'Elegí qué hay que armar.', valores }
  if (cantidad === null || escrita === null || cantidad <= 0) {
    return { error: 'Poné la cantidad.', valores }
  }
  if (pack && !Number.isInteger(escrita)) {
    return { error: 'Los packs se cuentan enteros.', valores }
  }

  // La orden se guarda en unidades; que iba en packs queda dicho en la nota,
  // que es lo que lee quien la arma.
  const nota = [pack ? `en ${enPacks(escrita, pack)}` : '', notas].filter(Boolean).join(' · ')

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_planificar_armado', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_cantidad: cantidad,
    p_notas: nota || null,
    p_usuario_id: perfil.id,
    p_importacion_id: Number(formData.get('importacion_id')) || null,
  })

  if (error) {
    loguear('planificarArmado', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/armado')
  return { ok: `Orden ${data} anotada para armar.` }
}

/** Cerrar una orden que estaba planificada. */
export async function cerrarArmado(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  const perfil = await requireAdmin()

  const orden_id = Number(formData.get('orden_id'))
  const cantidad = numeroDe(formData.get('cantidad'))
  const mermas = leerMermas(formData)
  const valores = { cantidad: String(formData.get('cantidad') ?? '') }

  if (!orden_id) return { error: 'Falta la orden.', valores }
  if (cantidad === null || cantidad <= 0) {
    return { error: 'Poné cuántas unidades salieron.', valores }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cerrar_armado', {
    p_orden_id: orden_id,
    p_cantidad: cantidad,
    p_mermas: mermas,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('cerrarArmado', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock')
  return { ok: `Orden cerrada: ${cantidad} unidades armadas.` }
}

/** Cancelar una orden planificada. Va como acción suelta desde el listado. */
export async function cancelarArmado(formData: FormData): Promise<void> {
  await requireAdmin()
  const orden_id = Number(formData.get('orden_id'))
  if (!orden_id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cancelar_armado', {
    p_orden_id: orden_id,
    p_motivo: String(formData.get('motivo') ?? '').trim() || null,
  })
  if (error) loguear('cancelarArmado', error)

  stockCambio()
  revalidatePath('/panel/armado')
}

/** Volver un armado a sus insumos. */
export async function desarmar(
  _prev: EstadoArmado,
  formData: FormData,
): Promise<EstadoArmado> {
  const perfil = await requireAdmin()

  const sede_id = Number(formData.get('sede_id'))
  const variante_id = Number(formData.get('variante_id'))
  const cantidad = numeroDe(formData.get('cantidad'))
  const valores = { cantidad: String(formData.get('cantidad') ?? '') }

  if (!variante_id) return { error: 'Elegí qué desarmar.', valores }
  if (cantidad === null || cantidad <= 0) return { error: 'Poné la cantidad.', valores }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_desarmar_stock', {
    p_sede_id: sede_id,
    p_variante_id: variante_id,
    p_cantidad: cantidad,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('desarmar', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock')
  return { ok: `${cantidad} unidades desarmadas: los insumos volvieron al stock.` }
}
