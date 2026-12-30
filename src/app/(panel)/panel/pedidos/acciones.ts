'use server'

import { revalidatePath } from 'next/cache'
import { stockCambio } from '@/lib/catalogo-publico'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero, aPesos, cantidadesLegibles, fecha as fechaLegible, hoyLocal, numero } from '@/lib/format'
import { leerPorcentaje } from '@/lib/descuento'
import { getOrigen } from '@/lib/url'
import { coberturaEnvio, cubreEnvio, esProveedor } from '@/lib/envios'
import { correoConfigurado } from '@/lib/correo'
import { avisoDe, mandarCorreoPedido } from '@/lib/correo-pedidos'
import { BUCKET_COMPROBANTES, carpetaDelPedido } from '@/lib/comprobantes'
import { leerEnvioPedido, validarEnvioPedido } from '@/lib/datos-cliente'

export type EstadoPed = {
  error?: string
  ok?: string
  /** Se guardó, pero hay algo que conviene saber. */
  aviso?: string
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[pedidos] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

/**
 * Los renglones llegan como campos paralelos: sku, cantidad, precio y paquete.
 *
 * El precio viene vacío salvo en lo que se vende suelto sin lista (insumos, una
 * cantidad suelta de algo por peso). Vacío no se manda: la base lo saca de la
 * escala. Con paquete, la cantidad es cuántos paquetes y el precio es el suyo.
 */
function leerItems(formData: FormData) {
  const skus = formData.getAll('item_sku').map(String)
  const cants = formData.getAll('item_cantidad').map(String)
  const precios = formData.getAll('item_precio').map(String)
  const paquetes = formData.getAll('item_presentacion').map(String)
  return skus
    .map((sku, i) => {
      const precio = String(precios[i] ?? '').trim()
      const cantidad = aNumero(cants[i] ?? '0')
      const presentacion_id = Number(paquetes[i] || 0)
      if (presentacion_id > 0) return { sku, cantidad, presentacion_id, paquetes: cantidad }
      return {
        sku,
        cantidad,
        ...(precio ? { precio_unitario: aPesos(precio) } : {}),
      }
    })
    .filter((x) => x.sku && x.cantidad > 0)
}

/**
 * Las promociones del pedido, como las arma el formulario (`promos`, JSON).
 * Sólo qué promo, cuántas veces y qué se eligió: el precio lo pone la base.
 */
function leerPromos(formData: FormData) {
  try {
    const crudo = JSON.parse(String(formData.get('promos') ?? '[]'))
    return (Array.isArray(crudo) ? crudo : [])
      .map((x: Record<string, unknown>) => ({
        promocion_id: Number(x?.promocion_id),
        veces: Math.floor(Number(x?.veces ?? 0)),
        eleccion: (Array.isArray(x?.eleccion) ? x.eleccion : []).map(
          (e: Record<string, unknown>) => ({
            componente_id: Number(e?.componente_id),
            sku: String(e?.sku ?? ''),
            cantidad: Number(e?.cantidad ?? 0),
          }),
        ),
      }))
      .filter((x) => x.promocion_id > 0)
  } catch {
    return []
  }
}

/**
 * Lo que todavía no está en el catálogo (`manuales`, JSON): nombre, cantidad y
 * precio a mano. Los renglones vacíos se ignoran; uno a medias es un error.
 */
function leerManuales(formData: FormData) {
  let crudo: Record<string, unknown>[] = []
  try {
    const x = JSON.parse(String(formData.get('manuales') ?? '[]'))
    if (Array.isArray(x)) crudo = x
  } catch {
    return { manuales: [], error: 'No se pudieron leer los productos fuera de catálogo.' }
  }
  const manuales = crudo
    .map((x) => ({
      nombre: String(x?.nombre ?? '').trim(),
      cantidad: String(x?.cantidad ?? '').trim(),
      precio: String(x?.precio ?? '').trim(),
    }))
    .filter((x) => x.nombre || x.cantidad || x.precio)
    .map((x) => ({
      manual: true,
      nombre: x.nombre,
      cantidad: aNumero(x.cantidad),
      precio_unitario: aPesos(x.precio),
    }))
  const malo = manuales.find((x) => !x.nombre || !(x.cantidad > 0) || !(x.precio_unitario > 0))
  return {
    manuales,
    error: malo
      ? `Completá nombre, cantidad y precio de ${malo.nombre || 'el producto fuera de catálogo'}.`
      : null,
  }
}

/** Con la base sin actualizar, el renglón a mano se busca como si fuera un SKU. */
function errorDeItems(message: string, hayManuales: boolean): string {
  return hayManuales && message.startsWith('No existe el producto')
    ? 'Falta correr supabase/productos-fuera-de-catalogo.sql en Supabase.'
    : message
}

/** Un precio escrito que no se entiende no puede llegar a la base como NaN. */
function precioInvalido(items: ReturnType<typeof leerItems>) {
  const malo = items.find(
    (x) => 'precio_unitario' in x && !(Number(x.precio_unitario) > 0),
  )
  return malo ? `Revisá el precio de ${malo.sku}: tiene que ser un número mayor a cero.` : null
}

/** Devuelve el problema con la fecha elegida, o null si sirve. */
function fechaInvalida(fecha: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Elegí la fecha del pedido.'
  if (fecha > hoyLocal()) return 'La fecha del pedido no puede ser futura.'
  return null
}

/** PGRST202: la función no existe, o sea que la base quedó atrás de la app. */
function errorDeFecha(error: { code: string; message: string }): string {
  return error.code === 'PGRST202'
    ? 'Para usar otra fecha falta correr supabase/fecha-pedido.sql en Supabase.'
    : error.message
}

function errorDeEntrega(error: { code: string; message: string }): string {
  return error.code === 'PGRST202'
    ? 'Falta correr supabase/acordar-entrega.sql en Supabase.'
    : error.message
}

export async function crearPedido(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()

  const cliente_id = Number(formData.get('cliente_id'))
  const sede_id = Number(formData.get('sede_id'))
  const metodo_entrega = String(formData.get('metodo_entrega') ?? 'retira')
  const detalle_entrega = String(formData.get('detalle_entrega') ?? '').trim()
  const envio = leerEnvioPedido(formData)
  const items = leerItems(formData)
  const promos = leerPromos(formData)
  const { manuales, error: errManuales } = leerManuales(formData)
  const fecha = String(formData.get('fecha') ?? '') || hoyLocal()
  const valores = {
    observaciones: String(formData.get('observaciones') ?? ''),
    detalle_entrega,
    ...envio,
  }

  if (!cliente_id) return { error: 'Elegí el cliente.', valores }
  if (items.length === 0 && promos.length === 0 && manuales.length === 0)
    return { error: 'Cargá al menos un producto o una promoción.', valores }
  const errPrecio = precioInvalido(items)
  if (errPrecio) return { error: errPrecio, valores }
  if (errManuales) return { error: errManuales, valores }
  const errFecha = fechaInvalida(fecha)
  if (errFecha) return { error: errFecha, valores }
  if (metodo_entrega === 'envio') {
    const falta = validarEnvioPedido(envio)
    if (falta) return { error: falta, valores }
  }
  // Lo que cubrimos del envío. En automático lo decide el total que guarda la
  // base, no el de la pantalla: los precios pueden no haber llegado todavía.
  const costoAuto = String(formData.get('costo_envio_auto') ?? '') === '1'
  const costoEscrito = String(formData.get('costo_envio') ?? '').trim()
  const costoManual = costoEscrito === '' ? 0 : aPesos(costoEscrito)
  if (cubreEnvio(metodo_entrega) && !costoAuto && !(costoManual >= 0)) {
    return { error: 'Lo que cubrimos del envío no se entiende. Poné un número.', valores }
  }

  const supabase = await createClient()
  const datos = {
    p_cliente_id: cliente_id,
    p_sede_id: sede_id,
    p_items: [...items, ...promos, ...manuales],
    p_canal: String(formData.get('canal') ?? 'web'),
    p_observaciones: String(formData.get('observaciones') ?? '').trim() || null,
    p_usuario_id: perfil.id,
  }
  const esHoy = fecha === hoyLocal()
  const porCorreo = { ...datos, p_metodo_entrega: 'envio', p_envio: envio }
  const { data, error } =
    metodo_entrega !== 'envio'
      ? await supabase.rpc('fn_crear_pedido_acordado', {
          ...datos,
          p_entrega: metodo_entrega,
          p_detalle: detalle_entrega || null,
          p_fecha: esHoy ? null : fecha,
        })
      : esHoy
        ? await supabase.rpc('fn_crear_pedido_con_envio', porCorreo)
        : await supabase.rpc('fn_crear_pedido_con_fecha', { ...porCorreo, p_fecha: fecha })

  if (error) {
    loguear('crearPedido', error)
    error.message = errorDeItems(error.message, manuales.length > 0)
    return {
      error:
        metodo_entrega !== 'envio'
          ? errorDeEntrega(error)
          : esHoy
            ? error.message
            : errorDeFecha(error),
      valores,
    }
  }

  revalidatePath('/panel/pedidos')
  const { data: fila } = await supabase
    .from('pedidos')
    .select('id, total')
    .eq('numero', data)
    .maybeSingle<{ id: number; total: number }>()

  // El pedido ya está creado: si esto falla no se pierde, se avisa en la ficha.
  let falloEnvio = false
  if (cubreEnvio(metodo_entrega) && fila) {
    const monto = costoAuto ? coberturaEnvio(Number(fila.total)) : costoManual
    if (monto > 0) {
      const { error: errCosto } = await supabase.rpc('fn_costo_envio_pedido', {
        p_pedido_id: fila.id,
        p_monto: monto,
      })
      if (errCosto) {
        loguear('crearPedido, costo del envío', errCosto)
        falloEnvio = true
      }
      revalidatePath('/panel/reportes/gastos')
      revalidatePath('/panel/reportes/resultado')
    }
  }

  redirect(`/panel/pedidos/${fila?.id ?? ''}?nuevo=1${falloEnvio ? '&envio=error' : ''}`)
}

/** Corregir el día del pedido. No toca precios, stock, pagos ni la entrega. */
export async function cambiarFecha(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const fecha = String(formData.get('fecha') ?? '')
  const errFecha = fechaInvalida(fecha)
  if (errFecha) return { error: errFecha }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cambiar_fecha_pedido', {
    p_pedido_id: pedido_id,
    p_fecha: fecha,
  })
  if (error) {
    loguear('cambiarFecha', error)
    return { error: errorDeFecha(error) }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/cuentas', 'layout')
  revalidatePath('/panel')
  return { ok: `Fecha cambiada al ${fechaLegible(fecha)}.` }
}

/** Cambiar entre correo, retiro, moto u otro, o corregir a dónde va. */
export async function cambiarEntrega(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const metodo_entrega = String(formData.get('metodo_entrega') ?? '')
  const esEnvio = metodo_entrega === 'envio'
  const envio = leerEnvioPedido(formData)
  const detalle_entrega = String(formData.get('detalle_entrega') ?? '').trim()
  const valores: Record<string, string> = esEnvio ? { ...envio } : { detalle_entrega }

  if (esEnvio) {
    const falta = validarEnvioPedido(envio)
    if (falta) return { error: falta, valores }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cambiar_entrega_pedido', {
    p_pedido_id: pedido_id,
    p_metodo_entrega: metodo_entrega,
    p_envio: esEnvio ? envio : { detalle: detalle_entrega },
  })
  if (error) {
    loguear('cambiarEntrega', error)
    return { error: errorDeEntrega(error), valores }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  return { ok: 'Entrega guardada.', valores }
}

export async function guardarItems(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const items = leerItems(formData)
  const promos = leerPromos(formData)
  const { manuales, error: errManuales } = leerManuales(formData)
  if (items.length === 0 && promos.length === 0 && manuales.length === 0)
    return { error: 'Cargá al menos un producto o una promoción.' }
  const errPrecio = precioInvalido(items)
  if (errPrecio) return { error: errPrecio }
  if (errManuales) return { error: errManuales }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_guardar_items_pedido', {
    p_pedido_id: pedido_id,
    p_items: [...items, ...promos, ...manuales],
  })

  if (error) {
    loguear('guardarItems', error)
    return { error: errorDeItems(error.message, manuales.length > 0) }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  return { ok: `Guardado. Total: $${Number(data).toLocaleString('es-AR')}` }
}

export async function cambiarEstado(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const estado = String(formData.get('estado') ?? '')
  const motivo = String(formData.get('motivo') ?? '').trim()

  const supabase = await createClient()
  const seguimiento = String(formData.get('seguimiento') ?? '').trim()
  const proveedor_envio = String(formData.get('proveedor_envio') ?? '')
  const valores = { seguimiento, proveedor_envio }

  // El campo sólo viaja en los pedidos por correo. Se guarda antes de cambiar
  // el estado para que el mail de "está en camino" ya lo encuentre.
  if (formData.has('proveedor_envio')) {
    if (esProveedor(proveedor_envio)) {
      const falla = await guardarProveedor(supabase, pedido_id, proveedor_envio)
      if (falla) return { error: falla, valores }
    } else if (estado === 'enviado') {
      return { error: 'Elegí por qué correo sale el pedido.', valores }
    }
  }

  // Al confirmar viaja la sede que se ve al lado del botón. Va primero porque
  // confirmar reserva el stock en la sede que tenga el pedido.
  const sede_id = Number(formData.get('sede_id'))
  let sede = ''
  if (estado === 'confirmado' && sede_id) {
    const { data, error: errSede } = await supabase.rpc('fn_cambiar_sede_pedido', {
      p_pedido_id: pedido_id,
      p_sede_id: sede_id,
    })
    if (errSede) {
      loguear('cambiarEstado, sede', errSede)
      return { error: cantidadesLegibles(errSede.message), valores }
    }
    sede = String(data ?? '')
  }

  const { error } = await supabase.rpc('fn_cambiar_estado_pedido', {
    p_pedido_id: pedido_id,
    p_estado: estado,
    p_motivo: motivo || null,
    p_seguimiento: seguimiento || null,
  })

  if (error) {
    loguear('cambiarEstado', error)
    // La sede sí pudo haber cambiado: que la ficha muestre la que quedó.
    if (sede) {
      revalidatePath(`/panel/pedidos/${pedido_id}`)
      revalidatePath('/panel/pedidos')
    }
    // Al confirmar, lo que frena es el stock y el mensaje trae cantidades crudas.
    return {
      error:
        estado === 'confirmado'
          ? `${sede ? `No se pudo confirmar desde ${sede}. ` : ''}${cantidadesLegibles(error.message)}`
          : error.message,
      valores,
    }
  }

  const armado = await acompanarArmado(supabase, pedido_id, estado, perfil.id)

  stockCambio()
  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/stock')
  revalidatePath('/panel/armado')
  revalidatePath('/panel/cuentas', 'layout')
  const aviso = await avisarPorMail(supabase, pedido_id, 'estado')
  return { ok: `El pedido pasó a ${estado}${sede ? ` y sale de ${sede}` : ''}.${armado}${aviso}` }
}

/** Devuelve el problema, o null si se guardó. */
async function guardarProveedor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedido_id: number,
  proveedor: string,
): Promise<string | null> {
  const { error } = await supabase.rpc('fn_guardar_proveedor_envio', {
    p_pedido_id: pedido_id,
    p_proveedor: proveedor,
  })
  if (!error) return null
  loguear('guardarProveedor', error)
  return errorDeEnvio(error)
}

/** PGRST202: la función no existe, o sea que la base quedó atrás de la app. */
function errorDeEnvio(error: { code: string; message: string }): string {
  return error.code === 'PGRST202'
    ? 'Falta correr supabase/proveedor-envio.sql en Supabase.'
    : error.message
}

/**
 * Corregir por dónde salió un pedido ya despachado, o cargar el número si el
 * correo lo dio más tarde. No toca el estado ni el stock.
 *
 * El primer número destraba el mail de "está en camino", que lo estaba
 * esperando. Una corrección avisa sólo si se marca la casilla.
 */
export async function editarSeguimiento(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const seguimiento = String(formData.get('seguimiento') ?? '').trim()
  const proveedor_envio = String(formData.get('proveedor_envio') ?? '')
  const valores = { seguimiento, proveedor_envio }

  if (!esProveedor(proveedor_envio)) {
    return { error: 'Elegí por qué correo salió el pedido.', valores }
  }

  const supabase = await createClient()
  const { data: antes, error: errAntes } = await supabase
    .from('pedidos')
    .select('seguimiento')
    .eq('id', pedido_id)
    .maybeSingle<{ seguimiento: string | null }>()
  if (errAntes) loguear('editarSeguimiento, anterior', errAntes)
  const esElPrimero = Boolean(antes && !antes.seguimiento?.trim() && seguimiento)

  const { error } = await supabase.rpc('fn_editar_seguimiento', {
    p_pedido_id: pedido_id,
    p_proveedor: proveedor_envio,
    p_seguimiento: seguimiento,
  })
  if (error) {
    loguear('editarSeguimiento', error)
    return { error: errorDeEnvio(error), valores }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  const aviso = esElPrimero
    ? await avisarPorMail(supabase, pedido_id, 'estado')
    : formData.has('avisar')
      ? await avisarPorMail(supabase, pedido_id, 'seguimiento')
      : ''
  return { ok: `Seguimiento guardado.${aviso}`, valores }
}

/**
 * Deja encargado el mail al cliente y devuelve qué decirle a quien hizo el
 * cambio. El mail sale después de responder: no frena la pantalla.
 */
async function avisarPorMail(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedido_id: number,
  tipo: 'estado' | 'seguimiento',
): Promise<string> {
  if (!correoConfigurado()) return ''

  const { data: ped } = await supabase
    .from('pedidos')
    .select('cliente_id, numero, estado, metodo_entrega, seguimiento')
    .eq('id', pedido_id)
    .maybeSingle<{
      cliente_id: number
      numero: string
      estado: string
      metodo_entrega: string
      seguimiento: string | null
    }>()
  // De la mayoría de los estados no se avisa: que la pantalla no diga que sí.
  if (ped && tipo === 'estado' && !avisoDe(ped)) {
    return ped.estado === 'enviado' && ped.metodo_entrega === 'envio'
      ? ' El mail al cliente sale cuando cargues el número de seguimiento.'
      : ''
  }

  const { data: cli, error } = await supabase
    .from('v_clientes')
    .select('email, nombre, nombre_contacto')
    .eq('id', ped?.cliente_id ?? 0)
    .maybeSingle<{ email: string | null; nombre: string | null; nombre_contacto: string | null }>()
  if (error) {
    loguear('avisarPorMail', error)
    return ' No se pudo avisar por mail.'
  }

  const para = cli?.email?.trim()
  if (!para) return ' El cliente no tiene mail cargado: no se le avisa.'

  const origen = await getOrigen()
  after(() =>
    mandarCorreoPedido({
      supabase,
      pedidoId: pedido_id,
      tipo,
      para,
      nombre: cli?.nombre || cli?.nombre_contacto || null,
      origen,
    }),
  )
  return ` Se le avisa por mail a ${para}.`
}

/**
 * Un pago de un pedido: una seña, una parte, o lo que falta.
 *
 * Un pedido se puede pagar en varias veces y con distintos métodos. Queda
 * pagado —y puede salir— recién cuando los pagos cubren el total.
 */
export async function agregarPago(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const metodo = String(formData.get('metodo_pago') ?? '').trim()
  const crudo = String(formData.get('monto') ?? '').trim()
  const monto = crudo === '' ? NaN : aPesos(crudo)
  const saldar = String(formData.get('saldar') ?? '') === '1'
  const valores = { monto: crudo, referencia_pago: String(formData.get('referencia_pago') ?? '') }

  if (!Number.isFinite(monto) || monto < 0 || (monto === 0 && !saldar)) {
    return { error: 'Poné cuánto pagó: un número mayor a cero.', valores }
  }

  // El comprobante es opcional y ya lo subió el navegador: acá llega la ruta.
  const comprobante = String(formData.get('comprobante_path') ?? '')
  if (comprobante && !comprobante.startsWith(carpetaDelPedido(pedido_id))) {
    return { error: 'El comprobante no corresponde a este pedido.', valores }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_agregar_pago_pedido', {
    p_pedido_id: pedido_id,
    p_monto: monto,
    p_metodo: metodo || null,
    p_referencia: valores.referencia_pago.trim() || null,
    p_senia: String(formData.get('es_senia') ?? '') === '1',
    p_descuento_efectivo: String(formData.get('descuento_efectivo') ?? '') === '1',
    p_saldar: saldar,
  })

  if (error) {
    loguear('agregarPago', error)
    // Sin pago, el archivo quedaría suelto en el bucket.
    if (comprobante) await sacarArchivos(supabase, [comprobante])
    return { error: error.message, valores }
  }

  // El pago ya está anotado: si el comprobante falla se avisa, no se deshace.
  let aviso = ''
  if (comprobante) {
    // La función devuelve lo que falta y no el id: es el último de este pedido.
    const { data: pago } = await supabase
      .from('pedido_pagos')
      .select('id')
      .eq('pedido_id', pedido_id)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle<{ id: number }>()
    const falla = await anotarComprobante(supabase, {
      pago_id: Number(pago?.id ?? 0),
      path: comprobante,
      nombre: String(formData.get('comprobante_nombre') ?? ''),
      subido_por: perfil.id,
    })
    if (falla) aviso = ` El comprobante no se guardó (${falla}): adjuntalo desde la lista de pagos.`
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/reportes')
  const falta = Number(data ?? 0)
  return {
    ok:
      falta > 0
        ? `Pago anotado: ${pesosOk(monto)}. Falta ${pesosOk(falta)} para poder entregarlo.${aviso}`
        : `Pago anotado: ${pesosOk(monto)}. El pedido quedó pagado.${aviso}`,
  }
}

/* ------------------------------------------------------ comprobantes -- */
// Los archivos van al bucket privado `comprobantes` y la ruta a
// `pedido_comprobantes` (supabase/comprobantes-pago.sql).

type Supabase = Awaited<ReturnType<typeof createClient>>

async function sacarArchivos(supabase: Supabase, paths: string[]) {
  if (paths.length === 0) return
  const { error } = await supabase.storage.from(BUCKET_COMPROBANTES).remove(paths)
  if (error) loguear('sacar comprobantes', error)
}

/** Devuelve el motivo si falla, y en ese caso saca el archivo del bucket. */
async function anotarComprobante(
  supabase: Supabase,
  fila: { pago_id: number; path: string; nombre: string; subido_por: string },
): Promise<string | null> {
  const { error } = await supabase
    .from('pedido_comprobantes')
    .insert({ ...fila, nombre: fila.nombre.trim() || 'comprobante' })
  if (!error) return null
  loguear('anotarComprobante', error)
  await sacarArchivos(supabase, [fila.path])
  return error.message.includes('pedido_comprobantes')
    ? 'falta correr supabase/comprobantes-pago.sql en Supabase'
    : error.message
}

/** Sumarle un comprobante a un pago que ya estaba anotado. */
export async function registrarComprobante(
  pedido_id: number,
  pago_id: number,
  path: string,
  nombre: string,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  if (!String(path).startsWith(carpetaDelPedido(Number(pedido_id)))) {
    return { error: 'El comprobante no corresponde a este pedido.' }
  }

  const supabase = await createClient()
  const { data: pago } = await supabase
    .from('pedido_pagos')
    .select('id')
    .eq('id', Number(pago_id))
    .eq('pedido_id', Number(pedido_id))
    .maybeSingle()
  if (!pago) {
    await sacarArchivos(supabase, [path])
    return { error: 'No existe ese pago.' }
  }

  const falla = await anotarComprobante(supabase, {
    pago_id: Number(pago_id),
    path,
    nombre: String(nombre ?? ''),
    subido_por: perfil.id,
  })
  if (falla) return { error: `No se guardó el comprobante: ${falla}.` }

  revalidatePath(`/panel/pedidos/${Number(pedido_id)}`)
  return { ok: 'Comprobante guardado.' }
}

/** Primero la fila y después el archivo, para no dejar un link roto. */
export async function borrarComprobante(
  pedido_id: number,
  comprobante_id: number,
): Promise<EstadoPed> {
  await requireAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('pedido_comprobantes')
    .delete()
    .eq('id', Number(comprobante_id))
    .select('path')
    .maybeSingle<{ path: string }>()
  if (error) {
    loguear('borrarComprobante', error)
    return { error: error.message }
  }
  if (data) await sacarArchivos(supabase, [data.path])

  revalidatePath(`/panel/pedidos/${Number(pedido_id)}`)
  return { ok: 'Comprobante borrado.' }
}

/** Quitar un pago mal cargado, o una seña que se devolvió. */
export async function quitarPago(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const pago_id = Number(formData.get('pago_id'))

  const supabase = await createClient()
  // Las filas de comprobantes se van solas con el pago; los archivos no.
  const { data: comprobantes } = await supabase
    .from('pedido_comprobantes')
    .select('path')
    .eq('pago_id', pago_id)
  const { error } = await supabase.rpc('fn_quitar_pago_pedido', { p_pago_id: pago_id })

  if (error) {
    loguear('quitarPago', error)
    return { error: error.message }
  }
  await sacarArchivos(
    supabase,
    ((comprobantes ?? []) as { path: string }[]).map((c) => c.path),
  )

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/reportes')
  revalidatePath('/panel/cuentas', 'layout')
  return { ok: 'Pago quitado.' }
}

/** La nota interna sobre el cobro. Vacía, se borra. No toca ningún monto. */
export async function guardarComentarioPago(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const texto = String(formData.get('comentario') ?? '').trim()
  if (!pedido_id) return { error: 'Falta el pedido.' }

  const supabase = await createClient()
  const tabla = supabase.from('pedido_comentario_pago')
  const { error } = texto
    ? await tabla.upsert({
        pedido_id,
        texto,
        usuario_id: perfil.id,
        updated_at: new Date().toISOString(),
      })
    : await tabla.delete().eq('pedido_id', pedido_id)
  if (error) {
    loguear('guardarComentarioPago', error)
    return {
      error: ['PGRST205', '42P01'].includes(error.code)
        ? 'Para dejar comentarios falta correr supabase/comentario-pago.sql en Supabase.'
        : `No se guardó el comentario: ${error.message}`,
    }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  return { ok: texto ? 'Comentario guardado.' : 'Comentario borrado.' }
}

function pesosOk(n: number) {
  return `$${n.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`
}

/**
 * El descuento en % de un pedido que todavía no se cobró. Vacío lo quita.
 * Lo guarda la base (supabase/descuento-pedido.sql) y el cliente ya lo ve.
 */
export async function ponerDescuento(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const quitar = String(formData.get('quitar') ?? '') === '1'
  const porcentaje = quitar ? null : leerPorcentaje(String(formData.get('porcentaje') ?? ''))
  if (!quitar && porcentaje === null) {
    return { error: 'Poné un porcentaje mayor a 0 y menor a 100.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_descuento_pedido', {
    p_pedido_id: pedido_id,
    p_porcentaje: porcentaje,
  })
  if (error) {
    loguear('ponerDescuento', error)
    return {
      error:
        error.code === 'PGRST202'
          ? 'Falta correr supabase/descuento-pedido.sql en Supabase.'
          : error.message,
    }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/portal/mis-pedidos')
  return {
    ok: `${quitar ? 'Descuento quitado' : 'Descuento aplicado'}. Falta cobrar ${pesosOk(Number(data ?? 0))}.`,
  }
}

/**
 * Dar el pedido a cuenta corriente: sale sin pago y queda debiendo.
 *
 * El monto funciona igual que en el cobro: vacío es el total, y un número
 * escrito a mano manda (el precio especial que se le hace a ese cliente).
 */
export async function darACuenta(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))

  const crudo = String(formData.get('monto_cuenta') ?? '').trim()
  const monto = crudo === '' ? null : aPesos(crudo)
  if (monto !== null && (!Number.isFinite(monto) || monto < 0)) {
    return { error: 'El monto no se entiende. Poné un número.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_dar_a_cuenta', {
    p_pedido_id: pedido_id,
    p_monto: monto,
  })

  if (error) {
    loguear('darACuenta', error)
    return { error: error.message }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/cuentas', 'layout')
  return {
    ok: `Anotado a cuenta: $${Number(data ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}. Ya puede salir sin pago.`,
  }
}

/** Deshacer el "a cuenta" mientras el pedido no salió. */
export async function sacarDeCuenta(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_sacar_de_cuenta', { p_pedido_id: pedido_id })

  if (error) {
    loguear('sacarDeCuenta', error)
    return { error: error.message }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/cuentas', 'layout')
  return { ok: 'Sacado de la cuenta. Vuelve a faltar el cobro.' }
}

/** A cuánto se vendió cada producto, y lo que faltó en el detalle. No mueve lo cobrado ni la lista de precios. */
export async function corregirPrecios(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const { manuales, error: errManuales } = leerManuales(formData)
  if (errManuales) return { error: errManuales }
  let precios: { item_id: number; precio_unitario: number }[]
  let quitar: number[]
  try {
    const crudo = JSON.parse(String(formData.get('precios') ?? '[]')) as Record<string, unknown>[]
    precios = crudo.map((x) => ({
      item_id: Number(x.item_id),
      precio_unitario: Number(x.precio_unitario),
    }))
    quitar = (JSON.parse(String(formData.get('quitar') ?? '[]')) as unknown[]).map(Number)
  } catch {
    return { error: 'No se pudieron leer los precios. Probá de nuevo.' }
  }
  const cambiaRenglones = manuales.length > 0 || quitar.length > 0
  if (precios.length === 0 && !cambiaRenglones) return { error: 'No cambiaste nada.' }
  if (precios.some((x) => !(x.item_id > 0) || !(x.precio_unitario > 0))) {
    return { error: 'Cada precio tiene que ser un número mayor a cero.' }
  }

  const supabase = await createClient()
  const datos = { p_pedido_id: pedido_id, p_precios: precios }
  const { error } = cambiaRenglones
    ? await supabase.rpc('fn_corregir_detalle_pedido', {
        ...datos,
        p_agregar: manuales,
        p_quitar: quitar,
      })
    : await supabase.rpc('fn_corregir_precios_pedido', datos)
  if (error) {
    loguear('corregirPrecios', error)
    return {
      error:
        error.code === 'PGRST202'
          ? `Falta correr supabase/corregir-${cambiaRenglones ? 'detalle' : 'precios'}-pedido.sql en Supabase.`
          : error.message,
    }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/reportes', 'layout')
  revalidatePath('/panel/cuentas', 'layout')
  return { ok: 'Detalle corregido.' }
}

/** Arreglar lo cobrado cuando el pedido ya salió y no se puede anular el pago. */
export async function corregirCobro(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const monto = aPesos(String(formData.get('monto_cobrado') ?? ''))

  if (!Number.isFinite(monto) || monto < 0) {
    return { error: 'Poné cuánto entró en realidad.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_corregir_cobro', {
    p_pedido_id: pedido_id,
    p_monto: monto,
    p_motivo: String(formData.get('motivo') ?? '').trim() || null,
  })

  if (error) {
    loguear('corregirCobro', error)
    return { error: error.message }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/reportes')
  revalidatePath('/panel/cuentas', 'layout')
  return {
    ok: `Corregido: entró $${Number(data ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}.`,
  }
}

type Generadas = { creadas: number; error?: string }

/**
 * Crear las órdenes de armado de lo que le falta al pedido.
 *
 * La función de la base crea órdenes cada vez que se la llama, sin fijarse si
 * ya había: por eso acá primero se mira que no quede ninguna abierta. Sin eso,
 * confirmar desde dos pestañas mandaba a armar todo dos veces.
 */
async function crearOrdenesDeArmado(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedido_id: number,
  usuario_id: string,
): Promise<Generadas> {
  const abiertas = await ordenesAbiertasDe(supabase, pedido_id)
  if (abiertas.error) return { creadas: 0, error: abiertas.error }
  if (abiertas.ids.length > 0) return { creadas: 0 }

  const { data, error } = await supabase.rpc('fn_armados_del_pedido', {
    p_pedido_id: pedido_id,
    p_usuario_id: usuario_id,
  })
  if (error) {
    loguear('crearOrdenesDeArmado', error)
    return { creadas: 0, error: error.message }
  }
  return { creadas: Number(data ?? 0) }
}

async function ordenesAbiertasDe(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedido_id: number,
): Promise<{ ids: number[]; error?: string }> {
  const { data, error } = await supabase
    .from('v_ordenes_armado')
    .select('id')
    .eq('pedido_id', pedido_id)
    .in('estado', ['planificada', 'en_proceso'])
  if (error) {
    loguear('ordenesAbiertasDe', error)
    return { ids: [], error: error.message }
  }
  return { ids: ((data ?? []) as { id: number }[]).map((o) => Number(o.id)) }
}

/**
 * Lo que el cambio de estado arrastra en Armado: al confirmar se crean las
 * órdenes y al cancelar se dan de baja las que quedaron abiertas, para que
 * nadie arme algo que ya no se vende. Devuelve qué contarle a quien lo tocó.
 *
 * El estado ya cambió cuando esto corre: si falla se avisa, no se deshace.
 */
async function acompanarArmado(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedido_id: number,
  estado: string,
  usuario_id: string,
): Promise<string> {
  if (estado === 'confirmado') {
    const { creadas, error } = await crearOrdenesDeArmado(supabase, pedido_id, usuario_id)
    if (error) return ` No se pudo crear la orden de armado: ${error}`
    if (creadas === 0) return ''
    return creadas === 1
      ? ' Se creó 1 orden de armado: cuando esté armada, confirmalo acá mismo.'
      : ` Se crearon ${creadas} órdenes de armado: cuando estén armadas, confirmalo acá mismo.`
  }

  if (estado === 'cancelado') {
    const { ids, error } = await ordenesAbiertasDe(supabase, pedido_id)
    if (error) return ' No se pudo revisar si tenía órdenes de armado abiertas: fijate en Armado.'
    let fallas = 0
    for (const id of ids) {
      const { error: falla } = await supabase.rpc('fn_cancelar_armado', {
        p_orden_id: id,
        p_motivo: 'Se canceló el pedido',
      })
      if (falla) {
        loguear('acompanarArmado', falla)
        fallas++
      }
    }
    if (fallas > 0) return ' Quedaron órdenes de armado sin cancelar: cancelalas desde Armado.'
    if (ids.length === 0) return ''
    return ids.length === 1
      ? ' También se canceló su orden de armado.'
      : ` También se cancelaron sus ${ids.length} órdenes de armado.`
  }

  return ''
}

/**
 * Crear las órdenes a mano. Se crean solas al confirmar; esto queda para los
 * pedidos confirmados de antes, o si una se canceló o se cerró con menos.
 */
export async function generarArmados(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))

  const supabase = await createClient()
  const { creadas, error } = await crearOrdenesDeArmado(supabase, pedido_id, perfil.id)
  if (error) return { error }

  stockCambio()
  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/armado')
  return {
    ok:
      creadas > 0
        ? creadas === 1
          ? 'Se creó 1 orden de armado. Está en Armado.'
          : `Se crearon ${creadas} órdenes de armado. Están en Armado.`
        : 'No hacía falta ninguna orden nueva.',
  }
}

export async function eliminarPedido(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_eliminar_pedido', { p_pedido_id: pedido_id })

  if (error) {
    loguear('eliminarPedido', error)
    return { error: error.message }
  }

  // Sin revalidar ni redirigir, igual que al borrar un producto: revalidar
  // volvería a dibujar esta ficha, que ya no existe. Al listado va el botón.
  return { ok: `${data} eliminado.` }
}

/**
 * De qué sede sale el pedido. Se puede hasta que sale: si ya estaba confirmado,
 * la base pasa la reserva y los armados de una sede a la otra
 * (supabase/cambiar-sede-confirmado.sql).
 *
 * El botón de atajo manda `sede_id` como valor propio del submit, así que hay
 * dos campos con ese nombre en el mismo formulario: el del desplegable y el
 * del botón. `formData.get` devuelve el primero, que es el select. Se toma el
 * último, que es el que se tocó.
 */
export async function cambiarSede(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const valores = formData.getAll('sede_id').map((v) => Number(v)).filter(Boolean)
  const sede_id = valores[valores.length - 1]

  if (!pedido_id || !sede_id) return { error: 'Falta la sede.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_cambiar_sede_pedido', {
    p_pedido_id: pedido_id,
    p_sede_id: sede_id,
  })

  if (error) {
    loguear('cambiarSede', error)
    return { error: cantidadesLegibles(error.message) }
  }

  stockCambio()
  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/stock')
  revalidatePath('/panel/armado')
  revalidatePath('/panel/reportes/gastos')
  return { ok: `El pedido sale de ${data}.` }
}

/** Lo que costó despachar el pedido. Va a Gastos, atado a este pedido. */
export async function guardarCostoEnvio(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  await requireAdmin()
  const pedido_id = Number(formData.get('pedido_id'))
  const crudo = String(formData.get('costo_envio') ?? '').trim()
  const monto = crudo === '' ? 0 : aPesos(crudo)

  if (!Number.isFinite(monto) || monto < 0) {
    return { error: 'El costo del envío no se entiende. Poné un número.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_costo_envio_pedido', {
    p_pedido_id: pedido_id,
    p_monto: monto,
  })

  if (error) {
    loguear('guardarCostoEnvio', error)
    return { error: error.message }
  }

  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/reportes/gastos')
  revalidatePath('/panel/reportes/resultado')
  return {
    ok:
      Number(data) > 0
        ? `Anotado en Gastos: $${Number(data).toLocaleString('es-AR')} de envío.`
        : 'Se borró el gasto del envío.',
  }
}

/**
 * Cerrar desde el pedido una orden de armado que el pedido generó.
 *
 * Llama a la misma función que la pantalla de Armado —no hay dos formas de
 * cerrar una orden— pero además refresca el pedido, que es desde donde se
 * está mirando.
 */
export async function cerrarArmadoDelPedido(
  _prev: EstadoPed,
  formData: FormData,
): Promise<EstadoPed> {
  const perfil = await requireAdmin()
  const orden_id = Number(formData.get('orden_id'))
  const cantidad = aNumero(String(formData.get('cantidad') ?? ''))
  const valores = { cantidad: String(formData.get('cantidad') ?? '') }

  if (!orden_id) return { error: 'Falta la orden.', valores }
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    return { error: 'Poné cuántas unidades salieron.', valores }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cerrar_armado', {
    p_orden_id: orden_id,
    p_cantidad: cantidad,
    p_mermas: [],
    p_usuario_id: perfil.id,
  })

  if (error) {
    loguear('cerrarArmadoDelPedido', error)
    return { error: error.message, valores }
  }

  stockCambio()
  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock')
  revalidatePath('/panel/pedidos')
  return { ok: `Orden cerrada: ${cantidad} unidades armadas y sumadas al stock.` }
}

/**
 * Con qué packs armados sale un renglón: "estas 150 van en 1 pack de 100 y 1
 * de 50". Quedan apartados para este pedido y salen al despacharlo. Lo que no
 * está en packs sale suelto, y guardar sin packs es elegir "todo suelto".
 *
 * Si las sueltas no alcanzan hay que decir qué pack se abre (`abrir_tamanio`):
 * se abre en el momento (supabase/elegir-origen.sql).
 *
 * `sin_armar` son las que van en partes: reservan insumos en vez de lo armado y
 * los gastan cuando sale el pedido (supabase/sin-armar.sql).
 *
 * Si el renglón estaba "a armar", la base lo pasa a que salga del stock y
 * achica o cancela la orden de armado (supabase/packs-cubren-armado.sql).
 */
export async function elegirPacks(_prev: EstadoPed, formData: FormData): Promise<EstadoPed> {
  await requireAdmin()

  const pedido_id = Number(formData.get('pedido_id'))
  const item_id = Number(formData.get('item_id'))
  const tamanios = formData.getAll('pack_tamanio').map(String)
  const cantidades = formData.getAll('pack_cantidad').map((v) => aNumero(v))

  if (!item_id) return { error: 'Falta el renglón.' }
  if (cantidades.some((c) => Number.isFinite(c) && (c < 0 || !Number.isInteger(c)))) {
    return { error: 'Los packs se cuentan enteros.' }
  }

  const packs: Record<string, number> = {}
  tamanios.forEach((t, i) => {
    const n = cantidades[i]
    if (Number.isFinite(n) && n > 0) packs[t] = n
  })

  const sinArmar = aNumero(String(formData.get('sin_armar') || '0'))
  if (!Number.isInteger(sinArmar) || sinArmar < 0) {
    return { error: 'Lo que va sin armar se cuenta entero.' }
  }

  const abrirTamanio = Number(formData.get('abrir_tamanio') || 0)
  const abrirCantidad = Number(formData.get('abrir_cantidad') || 0)
  const abrir = abrirTamanio > 0 && abrirCantidad > 0 ? { [abrirTamanio]: abrirCantidad } : {}

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_elegir_origen_pedido', {
    p_item_id: item_id,
    p_packs: packs,
    p_abrir: abrir,
    // Sin esto sigue andando con la base que todavía no tiene sin-armar.sql.
    ...(formData.has('sin_armar') ? { p_sin_armar: sinArmar } : {}),
  })

  if (error) {
    loguear('elegirPacks', error)
    return {
      error:
        error.code === 'PGRST202'
          ? 'Falta correr supabase/elegir-origen.sql y supabase/sin-armar.sql en Supabase.'
          : cantidadesLegibles(error.message),
    }
  }

  // Sin armar cambia qué queda disponible para vender.
  stockCambio()
  revalidatePath(`/panel/pedidos/${pedido_id}`)
  revalidatePath('/panel/pedidos')
  revalidatePath('/panel/armado')
  revalidatePath('/panel/stock', 'layout')
  revalidatePath('/panel/transferencias')

  // Los packs pueden estar cerrados en el estante y sus unidades reservadas
  // para otro pedido que no eligió packs. Ahí sigue faltando armar: se dice.
  const { data: item, error: errItem } = await supabase
    .from('v_pedido_items')
    .select('cantidad_desde_armado')
    .eq('id', item_id)
    .maybeSingle()
  if (errItem) loguear('elegirPacks/renglón', errItem)
  const enPacks = Object.entries(packs).reduce((a, [t, n]) => a + Number(t) * n, 0)
  const faltan = item ? enPacks - Number(item.cantidad_desde_armado) : 0
  if (faltan > 0) {
    return {
      aviso:
        `Packs guardados, pero ${numero(faltan)} de esas unidades están reservadas ` +
        'para otro pedido: igual hay que armarlas.',
    }
  }
  return { ok: 'Guardado.' }
}
