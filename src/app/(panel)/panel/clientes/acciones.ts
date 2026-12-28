'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { validarDatosCliente } from '@/lib/datos-cliente'

export type EstadoCli = {
  error?: string
  ok?: string
  valores?: Record<string, string>
}

export async function guardarCliente(
  _prev: EstadoCli,
  formData: FormData,
): Promise<EstadoCli> {
  await requireAdmin()

  const id = Number(formData.get('id')) || null
  const campos = [
    'nombre', 'apellido', 'razon_social', 'cuit_dni', 'email',
    'telefono', 'whatsapp', 'instagram', 'direccion', 'sucursal_correo', 'ciudad',
    'provincia', 'codigo_postal', 'sede_preferida_id', 'notas_internas',
  ]
  const datos = Object.fromEntries(
    campos.map((k) => [k, String(formData.get(k) ?? '').trim()]),
  )

  const falta = validarDatosCliente(datos)
  if (falta) return { error: falta, valores: datos }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_cliente', { p_id: id, p_datos: datos })

  if (error) {
    console.error('[clientes] guardarCliente —', error.message)
    return { error: error.message, valores: datos }
  }

  revalidatePath('/panel/clientes')
  revalidatePath('/panel/pedidos')
  return { ok: id ? 'Cliente actualizado.' : `${datos.nombre} ${datos.apellido} agregado.` }
}

export type EstadoJuntar = { error?: string; ok?: string }

/** Junta una ficha cargada a mano con la de quien se registró en la web. */
export async function juntarClientes(
  _prev: EstadoJuntar,
  formData: FormData,
): Promise<EstadoJuntar> {
  await requireAdmin()
  const manual = Number(formData.get('manual_id'))
  const web = Number(formData.get('web_id'))
  if (!manual || !web) return { error: 'Falta elegir las fichas.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_panel_fusionar', { p_manual: manual, p_web: web })
  if (error) {
    console.error('[clientes] juntarClientes —', error.message)
    return { error: error.message }
  }

  revalidatePath('/panel/clientes')
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/cuentas')
  return { ok: `Listo: ${data}` }
}

export type EstadoAgenda = {
  error?: string
  ok?: string
  /** El .xlsx en base64, listo para bajar. Solo viene si hubo clientes nuevos. */
  archivo?: string
  nombreArchivo?: string
  /** Cambia en cada descarga, para que el cliente no baje dos veces el mismo. */
  marca?: number
}

/**
 * Baja el Excel de contactos con los clientes que todavía no se agendaron y
 * los marca como agendados, todo en un paso (lo hace la base).
 */
export async function exportarAgenda(_prev: EstadoAgenda): Promise<EstadoAgenda> {
  await requireAdmin()
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('fn_exportar_clientes_agenda')
  if (error) {
    console.error('[clientes] exportarAgenda —', error.message)
    return { error: error.message }
  }

  const filas = (data ?? []) as { id: number; nombre: string; celular: string }[]
  if (filas.length === 0) {
    return { ok: 'No hay clientes nuevos para agendar.' }
  }

  const { crearXlsx } = await import('@/lib/xlsx')
  const xlsx = crearXlsx(
    [['Nombre', 'Celular'], ...filas.map((f) => [f.nombre, f.celular])],
    { hoja: 'Clientes', anchos: [36, 20] },
  )
  const hoy = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
  })

  revalidatePath('/panel/clientes')
  return {
    ok: `${filas.length} ${filas.length === 1 ? 'cliente marcado' : 'clientes marcados'} como agendados.`,
    archivo: xlsx.toString('base64'),
    nombreArchivo: `clientes-para-agendar-${hoy}.xlsx`,
    marca: Date.now(),
  }
}

export async function marcarAgendado(formData: FormData) {
  await requireAdmin()
  const id = Number(formData.get('cliente_id'))
  const agendado = formData.get('agendado') === '1'
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_agendar_cliente', {
    p_cliente_id: id,
    p_agendado: agendado,
  })
  if (error) console.error('[clientes] marcarAgendado —', error.message)

  revalidatePath('/panel/clientes')
}
