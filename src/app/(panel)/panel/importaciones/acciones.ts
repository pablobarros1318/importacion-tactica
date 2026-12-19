'use server'

import { revalidatePath } from 'next/cache'
import { stockCambio } from '@/lib/catalogo-publico'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero } from '@/lib/format'
import { obtenerDolar } from '@/lib/dolar'
import { BUCKET_FACTURAS } from '@/lib/facturas'

export type EstadoImp = {
  error?: string
  ok?: string
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[importaciones] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

// Acá se escribe la plata con coma, y a veces con punto de miles: "1.234,56".
// `aNumero` desarma las dos formas; un `replace(',', '.')` pelado convertía eso
// en "1.234.56" y devolvía NaN.
const num = (v: FormDataEntryValue | null) => {
  const n = aNumero(v)
  return Number.isFinite(n) ? n : 0
}
const txt = (v: FormDataEntryValue | null) => String(v ?? '').trim()

// Los números que la base recibe adentro del jsonb y castea a numeric no
// pueden viajar como los escribió una persona: "1.250,75" hace explotar el
// cast con "invalid input syntax for type numeric". Vacío sigue viajando
// vacío, que es como la base entiende "no me lo dijeron".
const numTexto = (v: FormDataEntryValue | null) => {
  const s = txt(v)
  if (s === '') return ''
  const n = aNumero(s)
  return Number.isFinite(n) ? String(n) : ''
}

/** Alta y edición de la cabecera del embarque. */
export async function guardarImportacion(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  const perfil = await requireAdmin()

  const id = Number(formData.get('id')) || null
  const codigo = txt(formData.get('codigo')).toUpperCase()
  const valores = Object.fromEntries(
    ['codigo', 'transporte', 'moneda_origen', 'fecha_embarque', 'fecha_arribo', 'notas'].map(
      (k) => [k, String(formData.get(k) ?? '')],
    ),
  )

  if (!codigo) return { error: 'Poné un código para identificar el embarque.', valores }

  // Los costos se cargan en dólares (lo normal) o en pesos. El tipo de cambio
  // ya no se escribe a mano: mientras el embarque viaja se guarda el dólar
  // blue de hoy como estimación, y al recibirlo se fija el de ese día
  // (fn_fijar_cambio_importacion). En pesos es 1.
  const moneda = formData.get('moneda_origen') === 'ARS' ? 'ARS' : 'USD'
  const dolar = moneda === 'USD' ? await obtenerDolar() : null

  const datos = {
    codigo,
    transporte: txt(formData.get('transporte')),
    moneda_origen: moneda,
    // Sin dólar cargado viaja vacío y la base lo toma como 1; se corrige solo
    // al recibir.
    tipo_cambio: moneda === 'ARS' ? '1' : dolar ? numTexto(String(dolar.venta)) : '',
    fecha_pedido: txt(formData.get('fecha_pedido')),
    fecha_embarque: txt(formData.get('fecha_embarque')),
    fecha_arribo: txt(formData.get('fecha_arribo')),
    sede_recepcion_id: txt(formData.get('sede_recepcion_id')),
    notas: txt(formData.get('notas')),
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_guardar_importacion', {
    p_id: id,
    p_datos: datos,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('guardarImportacion', error)
    return {
      error: error.message.includes('importaciones_codigo_key')
        ? 'Ya existe un embarque con ese código.'
        : error.message,
      valores,
    }
  }

  revalidatePath('/panel/importaciones')
  if (!id) redirect(`/panel/importaciones/${data}?nuevo=1`)

  revalidatePath(`/panel/importaciones/${id}`)
  return { ok: 'Guardado.' }
}

/** Los renglones: qué se pidió y a cuánto. */
export async function guardarItems(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  await requireAdmin()

  const imp_id = Number(formData.get('importacion_id'))
  const skus = formData.getAll('item_sku').map(String)
  const cants = formData.getAll('item_cantidad').map(String)
  const costos = formData.getAll('item_costo').map(String)

  const items = skus
    .map((sku, i) => ({
      sku: sku.trim().toUpperCase(),
      cantidad_pedida: num(cants[i]),
      costo_unitario_origen: num(costos[i]) || 0,
    }))
    .filter((x) => x.sku && x.cantidad_pedida > 0)

  if (items.length === 0) {
    return { error: 'Cargá al menos un producto con su cantidad.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_items_importacion', {
    p_imp_id: imp_id,
    p_items: items,
  })

  if (error) {
    loguear('guardarItems', error)
    return { error: error.message }
  }

  revalidatePath(`/panel/importaciones/${imp_id}`)
  return { ok: `${items.length} ${items.length === 1 ? 'renglón' : 'renglones'} guardados.` }
}

/**
 * Autoguardado de los renglones mientras se cargan. Lo llama el editor solo,
 * unos segundos después de cada cambio, con los renglones completos (producto
 * y cantidad). No revalida la página a propósito: una recarga en medio de la
 * carga le movería el foco a quien está escribiendo. La próxima vez que se
 * abra la ficha —o al guardar el encabezado— la base ya tiene todo.
 */
export async function autoguardarItems(
  importacionId: number,
  renglones: { sku: string; cantidad: string; costo: string }[],
): Promise<EstadoImp> {
  await requireAdmin()

  const imp_id = Number(importacionId)
  if (!imp_id) return { error: 'Falta el embarque.' }

  const items = renglones
    .map((r) => ({
      sku: String(r.sku ?? '').trim().toUpperCase(),
      cantidad_pedida: num(r.cantidad),
      costo_unitario_origen: num(r.costo) || 0,
    }))
    .filter((x) => x.sku && x.cantidad_pedida > 0)

  if (items.length === 0) return {}

  const repetido = items.find((x, i) => items.findIndex((y) => y.sku === x.sku) !== i)
  if (repetido) {
    return { error: `${repetido.sku} está cargado dos veces: dejalo en un solo renglón.` }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_items_importacion', {
    p_imp_id: imp_id,
    p_items: items,
  })

  if (error) {
    loguear('autoguardarItems', error)
    return { error: error.message }
  }
  return { ok: 'guardado' }
}

/**
 * Corregir el costo de origen de un embarque ya recibido. Sólo cambia costos:
 * cantidades y stock quedan como se recibieron. Si el embarque es el último
 * que trajo cada producto, su costo actual (y el de los armados) se actualiza.
 */
export async function corregirCostos(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  const perfil = await requireAdmin()

  const imp_id = Number(formData.get('importacion_id'))
  const skus = formData.getAll('costo_sku').map(String)
  const costos = formData.getAll('costo_valor').map(String)
  if (!imp_id) return { error: 'Falta el embarque.' }

  const items: { sku: string; costo_unitario_origen: number }[] = []
  for (let i = 0; i < skus.length; i++) {
    const n = aNumero(costos[i])
    if (!Number.isFinite(n) || n < 0) {
      return { error: `Poné un costo válido para ${skus[i]}.` }
    }
    items.push({ sku: skus[i], costo_unitario_origen: n })
  }
  if (items.length === 0) return { error: 'No hay costos para corregir.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_corregir_costos_importacion', {
    p_imp_id: imp_id,
    p_items: items,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('corregirCostos', error)
    return {
      error: error.message.includes('fn_corregir_costos_importacion')
        ? 'Falta correr supabase/corregir-costos-importacion.sql en Supabase.'
        : error.message,
    }
  }

  const n = Number(data) || 0
  revalidatePath('/panel/importaciones')
  revalidatePath(`/panel/importaciones/${imp_id}`)
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  revalidatePath('/panel/catalogo', 'layout')
  return {
    ok:
      n === 0
        ? 'No había cambios.'
        : `${n} ${n === 1 ? 'costo corregido' : 'costos corregidos'}. Los productos que entraron por este embarque y los armados que los usan quedaron con el costo nuevo.`,
  }
}

/** Recepción: lo que llegó y lo que se vio roto al abrir. */
export async function registrarRecepcion(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  const perfil = await requireAdmin()

  const imp_id = Number(formData.get('importacion_id'))
  const skus = formData.getAll('rec_sku').map(String)
  const recibidas = formData.getAll('rec_cantidad').map(String)
  const rotasPorItem = formData.getAll('rec_rotas').map(String)

  const recibido = skus.map((sku, i) => ({
    sku,
    recibidas: Number(recibidas[i] ?? 0),
    rotas: Number(rotasPorItem[i] ?? 0),
  }))

  if (recibido.every((r) => r.recibidas === 0)) {
    return { error: 'Cargá cuántas unidades llegaron.' }
  }

  const supabase = await createClient()

  // El costo en dólares es el del día que entra: se fija el dólar blue de
  // hoy en el embarque justo antes de aplicar la recepción.
  const { error: eCambio } = await supabase.rpc('fn_fijar_cambio_importacion', {
    p_imp_id: imp_id,
  })
  if (eCambio) {
    loguear('registrarRecepcion (dólar)', eCambio)
    return { error: eCambio.message }
  }

  const { error } = await supabase.rpc('fn_registrar_recepcion', {
    p_imp_id: imp_id,
    p_recibido: recibido,
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('registrarRecepcion', error)
    return { error: error.message }
  }

  stockCambio()
  revalidatePath('/panel/importaciones')
  revalidatePath(`/panel/importaciones/${imp_id}`)
  revalidatePath('/panel/stock')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/armado')

  // Al recibir, el formulario de recepción deja de existir —el embarque pasa a
  // estado recibida—, así que el mensaje de éxito no tendría dónde mostrarse.
  // Se pasa por la URL y la ficha lo levanta.
  const totalRotas = recibido.reduce((a, r) => a + r.rotas, 0)
  redirect(`/panel/importaciones/${imp_id}?recibida=${totalRotas}`)
}

export async function eliminarImportacion(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  await requireAdmin()
  const imp_id = Number(formData.get('importacion_id'))
  if (!imp_id) return { error: 'Falta la importación.' }

  const supabase = await createClient()
  // Las filas de facturas se van solas con el embarque (on delete cascade),
  // pero los archivos no: se anotan antes para borrarlos después.
  const { data: facturas } = await supabase
    .from('importacion_facturas')
    .select('path')
    .eq('importacion_id', imp_id)

  const { data, error } = await supabase.rpc('fn_eliminar_importacion', {
    p_imp_id: imp_id,
  })

  if (error) {
    loguear('eliminarImportacion', error)
    return { error: error.message }
  }

  const paths = ((facturas ?? []) as { path: string }[]).map((f) => f.path)
  if (paths.length) {
    const { error: eStorage } = await supabase.storage.from(BUCKET_FACTURAS).remove(paths)
    if (eStorage) loguear('eliminarImportacion (facturas)', eStorage)
  }
  stockCambio()
  return { ok: `${data} eliminada.` }
}

/* ---------------------------------------------------------- facturas -- */
// El archivo ya lo subió el navegador al bucket privado `facturas`; acá se
// registra en el historial del embarque (supabase/facturas-importacion.sql).

export async function registrarFactura(
  _prev: EstadoImp,
  formData: FormData,
): Promise<EstadoImp> {
  const perfil = await requireAdmin()

  const importacion_id = Number(formData.get('importacion_id'))
  const path = txt(formData.get('path'))
  const nombre = txt(formData.get('nombre'))
  if (!importacion_id || !path) return { error: 'Falta el archivo.' }
  // La ruta la arma el navegador: que no pueda colgarle a este embarque un
  // archivo de otra carpeta.
  if (!path.startsWith(`importacion-${importacion_id}/`)) {
    return { error: 'El archivo no corresponde a este embarque.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('importacion_facturas').insert({
    importacion_id,
    path,
    nombre: nombre || path.split('/').pop(),
    descripcion: txt(formData.get('descripcion')) || null,
    tipo: txt(formData.get('tipo')) || null,
    tamano: Number(formData.get('tamano')) || null,
    subida_por: perfil.id,
  })

  if (error) {
    loguear('registrarFactura', error)
    // Sin fila, el archivo quedaría huérfano en el bucket.
    await supabase.storage.from(BUCKET_FACTURAS).remove([path])
    return {
      error: error.message.includes('importacion_facturas')
        ? 'Falta correr supabase/facturas-importacion.sql en Supabase.'
        : error.message,
    }
  }

  revalidatePath(`/panel/importaciones/${importacion_id}`)
  return { ok: 'Factura guardada.' }
}

/**
 * Primero la fila y después el archivo: si se cortara entre medio queda un
 * archivo huérfano, que no se ve; al revés quedaría un link roto en la lista.
 */
export async function borrarFactura(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('factura_id'))
  const importacion_id = Number(formData.get('importacion_id'))
  if (!id) return

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('importacion_facturas')
    .delete()
    .eq('id', id)
    .select('path')
    .maybeSingle<{ path: string }>()
  if (error) {
    loguear('borrarFactura', error)
    return
  }
  if (data?.path) {
    const { error: eStorage } = await supabase.storage.from(BUCKET_FACTURAS).remove([data.path])
    if (eStorage) loguear('borrarFactura (archivo)', eStorage)
  }

  revalidatePath(`/panel/importaciones/${importacion_id}`)
}
