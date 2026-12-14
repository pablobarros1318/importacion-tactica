'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireCliente } from '@/lib/auth'
import { getOrigen } from '@/lib/url'
import { mandarCorreoPedido } from '@/lib/correo-pedidos'
import { leerEnvioPedido, validarDatosCliente, validarEnvioPedido } from '@/lib/datos-cliente'

export type EstadoPortal = {
  error?: string
  ok?: string
  /** El número del pedido recién hecho: la pantalla vacía el carrito y va a verlo. */
  pedido?: string
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[portal] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

/**
 * El pedido del cliente.
 *
 * El carrito viaja como JSON desde el navegador, pero **sólo los SKU, las
 * cantidades y qué paquete se eligió**: los precios los pone la base. Que el
 * carrito viva en el navegador es cómodo, pero nada de lo que venga de ahí
 * decide plata — de la presentación viaja el identificador, no el precio.
 */
export async function hacerPedido(
  _prev: EstadoPortal,
  formData: FormData,
): Promise<EstadoPortal> {
  const perfil = await requireCliente()

  type Renglon = {
    sku: string
    cantidad?: number
    presentacion_id?: number
    paquetes?: number
  }
  /** Una promoción: qué promo, cuántas veces y qué se eligió. Sin precio. */
  type RenglonPromo = {
    promocion_id: number
    veces: number
    eleccion: { componente_id: number; sku: string; cantidad: number }[]
  }
  let items: Renglon[] = []
  let promos: RenglonPromo[] = []
  try {
    const crudo = JSON.parse(String(formData.get('carrito') ?? '[]'))
    const lista: Record<string, unknown>[] = Array.isArray(crudo) ? crudo : []
    promos = lista
      .filter((x) => x && 'promocion_id' in x)
      .map(
        (x): RenglonPromo => ({
          promocion_id: Number(x.promocion_id),
          veces: Math.floor(Number(x.veces ?? 0)),
          eleccion: (Array.isArray(x.eleccion) ? x.eleccion : []).map(
            (e: Record<string, unknown>) => ({
              componente_id: Number(e?.componente_id),
              sku: String(e?.sku ?? ''),
              cantidad: Number(e?.cantidad ?? 0),
            }),
          ),
        }),
      )
      .filter((x) => x.promocion_id > 0 && x.veces > 0)
    items = lista
      .filter((x) => x && !('promocion_id' in x))
      .map((x): Renglon => {
        const sku = String(x?.sku ?? '')
        const pres = Number(x?.presentacion_id ?? 0)
        // Un renglón de paquete no lleva cantidad: la calcula la base a partir
        // del contenido de la presentación, que es dato suyo y no del navegador.
        if (pres > 0) {
          return { sku, presentacion_id: pres, paquetes: Math.floor(Number(x?.paquetes ?? 0)) }
        }
        return { sku, cantidad: Number(x?.cantidad ?? 0) }
      })
      .filter((x) =>
        x.sku && (x.presentacion_id ? (x.paquetes ?? 0) > 0 : (x.cantidad ?? 0) > 0),
      )
  } catch {
    return { error: 'No pudimos leer el carrito. Probá de nuevo.' }
  }

  if (items.length === 0 && promos.length === 0) return { error: 'El carrito está vacío.' }

  const entrega = String(formData.get('metodo_entrega') ?? 'retiro')
  const envio = leerEnvioPedido(formData)
  const observaciones = String(formData.get('observaciones') ?? '')
  const valores = { ...envio, observaciones }

  if (entrega === 'envio') {
    const falta = validarEnvioPedido(envio)
    if (falta) return { error: falta, valores }
  }

  const supabase = await createClient()

  // Lo que no tiene stock no se pide: en la tienda se consulta por WhatsApp.
  // La tienda ya no deja ponerlo en el carrito, pero el carrito viene del
  // navegador y puede ser de antes de quedarse sin stock.
  const { data: stock, error: errStock } = await supabase
    .from('v_vidriera')
    .select('sku, nombre_corto, producto, hay_stock')
    .in('sku', [
      ...items.map((i) => i.sku),
      ...promos.flatMap((p) => p.eleccion.filter((e) => e.cantidad > 0).map((e) => e.sku)),
    ])
  if (errStock) {
    loguear('hacerPedido:stock', errStock)
    return { error: 'No pudimos revisar el stock. Probá de nuevo.', valores }
  }
  const sinStock = (stock ?? []).filter((x) => !x.hay_stock)
  if (sinStock.length > 0) {
    const nombres = sinStock.map((x) => x.nombre_corto ?? x.producto ?? x.sku).join(', ')
    return {
      error: `Se quedó sin stock: ${nombres}. Sacalo del carrito para confirmar el pedido.`,
      valores,
    }
  }

  // El cliente ya no elige sede: el pedido nace en la central y quien lo
  // prepara decide de dónde sale el stock (lo resuelve la base).
  const { data, error } = await supabase.rpc('fn_crear_mi_pedido_con_envio', {
    p_items: [...items, ...promos],
    p_metodo_entrega: entrega,
    p_envio: entrega === 'envio' ? envio : null,
    p_observaciones: observaciones.trim() || null,
  })

  if (error) {
    loguear('hacerPedido', error)
    return { error: error.message, valores }
  }

  const pedido = String(data)
  const origen = await getOrigen()
  after(() =>
    mandarCorreoPedido({
      supabase,
      vista: 'cliente',
      pedido: { numero: pedido },
      tipo: 'recibido',
      para: perfil.email,
      nombre: perfil.nombre,
      origen,
    }),
  )

  revalidatePath('/portal/mis-pedidos')
  return { pedido }
}

export async function cancelarMiPedido(formData: FormData): Promise<void> {
  const perfil = await requireCliente()
  const id = Number(formData.get('pedido_id'))
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cancelar_mi_pedido', {
    p_pedido_id: id,
    p_motivo: null,
  })
  if (error) loguear('cancelarMiPedido', error)
  else {
    const origen = await getOrigen()
    after(() =>
      mandarCorreoPedido({
        supabase,
        vista: 'cliente',
        pedido: { id },
        tipo: 'estado',
        para: perfil.email,
        nombre: perfil.nombre,
        origen,
      }),
    )
  }

  revalidatePath('/portal/mis-pedidos')
}

export async function guardarMisDatos(
  _prev: EstadoPortal,
  formData: FormData,
): Promise<EstadoPortal> {
  await requireCliente()

  const campos = [
    'nombre', 'apellido', 'telefono', 'whatsapp', 'instagram',
    'direccion', 'sucursal_correo', 'ciudad', 'provincia', 'codigo_postal', 'sede_preferida_id',
  ]
  const datos = Object.fromEntries(
    campos.map((k) => [k, String(formData.get(k) ?? '').trim()]),
  )

  const falta = validarDatosCliente(datos)
  if (falta) return { error: falta, valores: datos }

  const supabase = await createClient()

  // Primero lo obligatorio (nombre, apellido, provincia, ciudad, CP) y la
  // sucursal: valida en la base y, si algo falta, corta antes de tocar lo demás.
  const ficha = await supabase.rpc('fn_guardar_mi_ficha', { p_datos: datos })
  if (ficha.error) {
    loguear('guardarMisDatos (ficha)', ficha.error)
    return { error: ficha.error.message, valores: datos }
  }

  const { error } = await supabase.rpc('fn_guardar_mis_datos', {
    p_datos: { ...datos, nombre_contacto: `${datos.nombre} ${datos.apellido}` },
  })

  if (error) {
    loguear('guardarMisDatos', error)
    return { error: error.message, valores: datos }
  }

  revalidatePath('/portal/mis-datos')
  return { ok: 'Listo, guardamos tus datos.' }
}
