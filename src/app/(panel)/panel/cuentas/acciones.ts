'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero } from '@/lib/format'

export type EstadoCta = {
  error?: string
  ok?: string
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[cuentas] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

function refrescar(clienteId: number) {
  revalidatePath('/panel/cuentas')
  revalidatePath(`/panel/cuentas/${clienteId}`)
  revalidatePath('/panel/clientes')
  revalidatePath('/panel/pedidos')
}

/** Abrir o cerrar la cuenta corriente de un cliente. */
export async function habilitarCuenta(
  _prev: EstadoCta,
  formData: FormData,
): Promise<EstadoCta> {
  await requireAdmin()
  const cliente_id = Number(formData.get('cliente_id'))
  const habilitada = String(formData.get('habilitada') ?? '') === '1'
  if (!cliente_id) return { error: 'Elegí el cliente.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cuenta_corriente_cliente', {
    p_cliente_id: cliente_id,
    p_habilitada: habilitada,
  })
  if (error) {
    loguear('habilitarCuenta', error)
    return { error: error.message }
  }

  refrescar(cliente_id)
  return {
    ok: habilitada
      ? 'Cuenta corriente abierta. Ya podés darle pedidos a cuenta.'
      : 'Cuenta cerrada: no se le pueden dar pedidos nuevos a cuenta. Lo que debe sigue anotado.',
  }
}

/** Un pago a cuenta: va al cliente y se imputa a lo más viejo primero. */
export async function registrarPagoCuenta(
  _prev: EstadoCta,
  formData: FormData,
): Promise<EstadoCta> {
  await requireAdmin()
  const cliente_id = Number(formData.get('cliente_id'))
  const monto = aNumero(String(formData.get('monto') ?? ''))
  const fecha = String(formData.get('fecha') ?? '').trim()

  if (!cliente_id) return { error: 'Falta el cliente.' }
  if (!Number.isFinite(monto) || monto <= 0) {
    return { error: 'Poné cuánto pagó: un número mayor a cero.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_registrar_pago_cuenta', {
    p_cliente_id: cliente_id,
    p_monto: monto,
    p_metodo: String(formData.get('metodo') ?? '').trim() || null,
    p_referencia: String(formData.get('referencia') ?? '').trim() || null,
    p_fecha: fecha || null,
    p_notas: String(formData.get('notas') ?? '').trim() || null,
  })
  if (error) {
    loguear('registrarPagoCuenta', error)
    return { error: error.message }
  }

  refrescar(cliente_id)
  return {
    ok: `Pago anotado: $${monto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}.`,
  }
}

export async function borrarPagoCuenta(formData: FormData): Promise<void> {
  await requireAdmin()
  const pago_id = Number(formData.get('pago_id'))
  const cliente_id = Number(formData.get('cliente_id'))
  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_borrar_pago_cuenta', { p_pago_id: pago_id })
  if (error) loguear('borrarPagoCuenta', error)
  refrescar(cliente_id)
}
