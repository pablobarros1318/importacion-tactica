import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin, getSedes } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getSedeActiva } from '@/lib/sede'
import { numero, pesos, fecha, fechaHora } from '@/lib/format'
import {
  FormPedido,
  type Vendible,
  type Renglon,
  type RenglonPromo,
} from '@/components/pedidos/form-pedido'
import { ofertasVigentesPorSku } from '@/lib/ofertas-panel'
import { saltosPorSku } from '@/lib/saltos-panel'
import { textoPorcentaje } from '@/lib/descuento'
import { granelPorSku, paquetesPorSku, type Paquete } from '@/lib/unidades-panel'
import { cantidad as conUnidad, esGranel, porUnidad, precioPorUnidad, SUELTO } from '@/lib/unidades'
import { leerPromocionesPanel } from '@/lib/promociones-panel'
import {
  AccionesPedido,
  FormPago,
  FormComentarioPago,
  FormCorregirCobro,
  FormDarACuenta,
  FormDescuento,
  BotonSacarDeCuenta,
  BotonArmados,
  FormEntrega,
  FormFecha,
  FormSede,
  FormSeguimiento,
  FormCostoEnvio,
  CerrarArmadoPedido,
  ListaPagos,
  type OrdenAbierta,
  type PagoPedido,
} from '@/components/pedidos/acciones-pedido'
import { BotonEliminarPedido } from '@/components/pedidos/boton-eliminar-pedido'
import { FormPrecios } from '@/components/pedidos/form-precios'
import { DatosEnvio } from '@/components/pedidos/datos-envio'
import { ElegirPacks } from '@/components/pedidos/elegir-packs'
import { packsDeJson, type Medida } from '@/lib/packs'
import { ChipsEmpaque } from '@/components/stock/chips-empaque'
import { ordenarPor } from '@/lib/orden'
import { correoConfigurado } from '@/lib/correo'
import type { DomicilioGuardado } from '@/components/clientes/campos-cliente'
import { coberturaEnvio, conSeguimiento, cubreEnvio, infoEnvio, type Entrega } from '@/lib/envios'
import { insumosParaVender } from '@/lib/insumos-a-vender'
import { COLUMNAS_PARA_VENDER } from '@/lib/para-vender'

type Pedido = {
  id: number
  numero: string
  estado: string
  estado_pago: string
  canal: string
  metodo_entrega: string
  direccion_envio: string | null
  total: number
  metodo_pago: string | null
  referencia_pago: string | null
  pagado_at: string | null
  requiere_armado: boolean
  stock_reservado: boolean
  observaciones: string | null
  motivo_cancelacion: string | null
  /** El día del pedido en Argentina, 'YYYY-MM-DD'. */
  fecha: string
  entregado_at: string | null
  cliente_id: number
  cliente: string
  whatsapp: string | null
  link_whatsapp: string | null
  sede_id: number
  sede: string
  unidades: number
  a_armar: number
  desde_armado: number
  descuento_pago: number
  total_cobrado: number
  seguimiento: string | null
  enviado_at: string | null
}

type Item = {
  id: number
  /** Null: se escribió a mano, no está en el catálogo. */
  variante_id: number | null
  sku: string
  producto: string
  cantidad: number
  cantidad_desde_armado: number
  cantidad_a_armar: number
  precio_unitario: number
  subtotal: number
  situacion: string
  /** Si salió de una promoción (supabase/promociones-pedidos.sql). */
  promocion_id?: number | null
  promocion_nombre?: string | null
  promocion_veces?: number | null
  promocion_componente_id?: number | null
  /** Si se vendió por paquete: cuántos y de cuánto. */
  paquetes?: number | null
  presentacion_id?: number | null
  contenido_paquete?: number | null
}

/** "Liquidación 8 ml × 2": de qué promo salió un renglón, para leerlo. */
const deLaPromo = (i: Item) =>
  i.promocion_id
    ? `${i.promocion_nombre ?? 'Promoción'}${Number(i.promocion_veces ?? 1) > 1 ? ` × ${i.promocion_veces}` : ''}`
    : null

type Accion = { clave: string; titulo: string; texto: string; link: string; orden: number }

type Gestion = {
  pedido_id: number
  costo_envio: number | null
  ordenes_abiertas: number
  ordenes_totales: number
  gasto_envio_id: number | null
}

const COLOR: Record<string, string> = {
  pendiente: 'bg-stone-100 text-stone-600',
  confirmado: 'bg-indigo-50 text-indigo-700',
  armando: 'bg-amber-50 text-amber-700',
  listo: 'bg-emerald-50 text-emerald-700',
  enviado: 'bg-emerald-50 text-emerald-700',
  entregado: 'bg-stone-100 text-stone-500',
  cancelado: 'bg-stone-100 text-stone-400',
}

export default async function DetallePedido({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ nuevo?: string; envio?: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const { nuevo, envio: avisoEnvio } = await searchParams
  const pedidoId = Number(id)
  if (!pedidoId) notFound()

  const supabase = await createClient()
  const [pedRes, itemsRes, waRes, descRes, gesRes, ordRes, sedes, sedeActiva, granel] =
    await Promise.all([
      supabase.from('v_pedidos').select('*').eq('id', pedidoId).maybeSingle(),
      supabase.from('v_pedido_items').select('*').eq('pedido_id', pedidoId),
      supabase
        .from('v_acciones_whatsapp')
        .select('clave, titulo, texto, link, orden')
        .eq('pedido_id', pedidoId),
      supabase.rpc('fn_descuento_efectivo'),
      supabase
        .from('v_pedido_gestion')
        .select('*')
        .eq('pedido_id', pedidoId)
        .maybeSingle(),
      supabase
        .from('v_ordenes_armado')
        .select('id, numero, producto, sku, cantidad_planificada, estado')
        .eq('pedido_id', pedidoId)
        .in('estado', ['planificada', 'en_proceso'])
        .order('id'),
      getSedes(),
      getSedeActiva(),
      granelPorSku(supabase),
    ])

  const p = pedRes.data as Pedido | null
  if (!p) notFound()

  // Cuenta corriente: si este pedido está a cuenta, y si el cliente tiene
  // cuenta (con su saldo). Va aparte de v_pedidos para no tocar esa vista.
  const [ctaPedRes, ctaCliRes, pagosRes, provRes, domRes, acuerdoRes, compRes, regRes, comentRes, prevRes] = await Promise.all([
    supabase
      .from('v_cuenta_pedidos')
      .select('monto, pendiente, a_cuenta_at')
      .eq('pedido_id', pedidoId)
      .maybeSingle(),
    supabase
      .from('v_cuentas_corrientes')
      .select('habilitada, saldo')
      .eq('cliente_id', p.cliente_id)
      .maybeSingle(),
    supabase
      .from('pedido_pagos')
      .select('id, monto, descuento, metodo, referencia, es_senia, created_at')
      .eq('pedido_id', pedidoId)
      .order('id'),
    // Aparte de v_pedidos por lo mismo (supabase/proveedor-envio.sql).
    supabase
      .from('pedidos')
      .select(
        'proveedor_envio, tipo_envio, domicilio_envio, sucursal_envio, ciudad_envio, provincia_envio, codigo_postal_envio',
      )
      .eq('id', pedidoId)
      .maybeSingle<
        Record<
          | 'proveedor_envio'
          | 'tipo_envio'
          | 'domicilio_envio'
          | 'sucursal_envio'
          | 'ciudad_envio'
          | 'provincia_envio'
          | 'codigo_postal_envio',
          string | null
        >
      >(),
    // Lo que el cliente tiene en su ficha: el mail y el teléfono, para cargar el
    // envío en el correo, y el domicilio, para proponerlo si pasa a correo.
    supabase
      .from('v_clientes')
      .select('email, telefono, direccion, sucursal_correo, ciudad, provincia, codigo_postal')
      .eq('id', p.cliente_id)
      .maybeSingle<DomicilioGuardado & { email: string | null; telefono: string | null }>(),
    // Aparte: la columna existe recién después de supabase/acordar-entrega.sql.
    supabase
      .from('pedidos')
      .select('entrega_acordada')
      .eq('id', pedidoId)
      .maybeSingle<{ entrega_acordada: 'retira' | 'moto' | 'otro' | null }>(),
    // Aparte: la tabla existe recién después de supabase/comprobantes-pago.sql.
    supabase
      .from('pedido_comprobantes')
      .select('id, pago_id, nombre, pedido_pagos!inner(pedido_id)')
      .eq('pedido_pagos.pedido_id', pedidoId)
      .order('id'),
    // Existe recién después de supabase/regalo-primeros-100.sql.
    supabase.rpc('fn_panel_regalos'),
    // Existe recién después de supabase/comentario-pago.sql.
    supabase
      .from('pedido_comentario_pago')
      .select('texto')
      .eq('pedido_id', pedidoId)
      .maybeSingle<{ texto: string }>(),
    // Aparte: la columna existe recién después de supabase/descuento-pedido.sql.
    supabase
      .from('pedido_pagos')
      .select('id, porcentaje')
      .eq('pedido_id', pedidoId)
      .not('porcentaje', 'is', null)
      .maybeSingle<{ id: number; porcentaje: number }>(),
  ])
  if (provRes.error) console.error('[pedido] proveedor', provRes.error.message)
  const proveedorEnvio = provRes.data?.proveedor_envio ?? null
  const dir = provRes.data
  // Los pedidos viejos no tienen el envío desglosado: ahí se propone la ficha.
  const envioActual = dir?.tipo_envio
    ? {
        tipo_envio: dir.tipo_envio,
        direccion_envio: dir.domicilio_envio ?? dir.sucursal_envio ?? '',
        ciudad_envio: dir.ciudad_envio ?? '',
        provincia_envio: dir.provincia_envio ?? '',
        codigo_postal_envio: dir.codigo_postal_envio ?? '',
      }
    : undefined
  const envio = infoEnvio(proveedorEnvio, p.seguimiento)
  if (pagosRes.error) console.error('[pedido] pagos', pagosRes.error.message)
  if (compRes.error) console.error('[pedido] comprobantes', compRes.error.message)
  if (regRes.error) console.error('[pedido] regalo', regRes.error.message)
  if (comentRes.error) console.error('[pedido] comentario del pago', comentRes.error.message)
  if (prevRes.error) console.error('[pedido] descuento', prevRes.error.message)
  // El descuento puesto antes de cobrar se guarda como un movimiento de $ 0.
  const descPrevio = prevRes.data
  const comentarioPago = comentRes.data?.texto ?? ''
  const regalo = ((regRes.data ?? []) as { pedido_id: number; asignado: boolean }[]).find(
    (x) => Number(x.pedido_id) === pedidoId,
  )
  const comprobantes = (compRes.data ?? []) as { id: number; pago_id: number; nombre: string }[]
  const movimientos: PagoPedido[] = (
    (pagosRes.data ?? []) as Omit<PagoPedido, 'comprobantes'>[]
  ).map((x) => ({
    ...x,
    comprobantes: comprobantes
      .filter((c) => Number(c.pago_id) === Number(x.id))
      .map((c) => ({ id: Number(c.id), nombre: c.nombre })),
  }))
  // El descuento previo resta, pero no es un pago: no va en la lista.
  const pagos = movimientos.filter((x) => Number(x.id) !== Number(descPrevio?.id))
  const montoPrevio = Number(
    movimientos.find((x) => Number(x.id) === Number(descPrevio?.id))?.descuento ?? 0,
  )
  // Lo que entró por el pedido y lo que falta. Un pedido queda pagado recién
  // cuando los pagos (más sus descuentos) cubren el total.
  const yaPagado = pagos.reduce((a, x) => a + Number(x.monto), 0)
  const yaDescontado = movimientos.reduce((a, x) => a + Number(x.descuento), 0)
  const ctaPedido = ctaPedRes.data as
    | { monto: number; pendiente: number; a_cuenta_at: string }
    | null
  const ctaCliente = ctaCliRes.data as { habilitada: boolean; saldo: number } | null
  const aCuenta = ctaPedido != null
  const puedeACuenta = Boolean(ctaCliente?.habilitada)

  const items = (itemsRes.data ?? []) as Item[]
  // Lo escrito a mano no está en el catálogo: se cuenta por unidad.
  const unidadDe = (i: Item) => (i.variante_id == null ? undefined : granel[i.sku])
  /** "10 g" si va por peso; el número solo si se cuenta. */
  const cuanto = (n: number, u: string | undefined) => (esGranel(u) ? conUnidad(n, u) : numero(n))
  const acciones = ((waRes.data ?? []) as Accion[])
    .sort((a, b) => a.orden - b.orden)
    .map((a) => {
      const texto = conSeguimiento(a, proveedorEnvio, p.seguimiento)
      // El enlace ya viene armado con el texto viejo: se le cambia sólo eso.
      return texto === a.texto
        ? a
        : { ...a, texto, link: `${a.link.split('?')[0]}?text=${encodeURIComponent(texto)}` }
    })

  const gestion = (gesRes.data ?? null) as Gestion | null
  // La cuenta viene de la vista y no del largo de esta lista: la lista trae
  // sólo las abiertas, y para avisar que ya está todo armado hay que saber si
  // alguna vez hubo algo que armar.
  const ordenesTotales = Number(gestion?.ordenes_totales ?? 0)
  const ordenesAbiertas: OrdenAbierta[] = (
    (ordRes.data ?? []) as (OrdenAbierta & { estado: string })[]
  ).map((o) => ({
    id: Number(o.id),
    numero: o.numero,
    producto: o.producto,
    sku: o.sku,
    cantidad_planificada: Number(o.cantidad_planificada),
  }))
  const costoEnvio = gestion?.costo_envio == null ? null : Number(gestion.costo_envio)
  const esEnvio = p.metodo_entrega === 'envio'
  if (acuerdoRes.error) console.error('[pedido] entrega', acuerdoRes.error.message)
  const entrega: Entrega | null = esEnvio ? 'envio' : (acuerdoRes.data?.entrega_acordada ?? null)
  // Las ventas de Mercado Libre no pasan por acá: ahí no hay nada que definir.
  const faltaDefinir =
    !entrega &&
    !acuerdoRes.error &&
    p.canal !== 'mercadolibre' &&
    !['entregado', 'cancelado'].includes(p.estado)
  const textoEntrega =
    entrega === 'envio'
      ? 'envío por correo'
      : entrega === 'moto'
        ? 'moto/cadete'
        : entrega === 'otro'
          ? 'otra entrega'
          : entrega === 'retira'
            ? `retira en ${p.sede}`
            : 'acordar entrega'
  // El WhatsApp es el que siempre se usa; el otro teléfono, sólo si es distinto.
  const digitos = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '')
  const telFicha = domRes.data?.telefono?.trim() || null
  const telefono = p.whatsapp?.trim() || telFicha
  const otroTelefono = digitos(telFicha) !== digitos(telefono) ? telFicha : null
  // A dónde va sale del pedido y no de la ficha, que pudo cambiar después. Los
  // pedidos viejos no lo tienen desglosado: va el texto entero en un renglón.
  const destino =
    esEnvio && envioActual
      ? [
          {
            etiqueta: envioActual.tipo_envio === 'sucursal' ? 'Sucursal' : 'Dirección',
            valor: envioActual.direccion_envio,
            falta: envioActual.tipo_envio === 'sucursal' ? 'A sucursal, sin indicar cuál' : undefined,
          },
          { etiqueta: 'Ciudad', valor: envioActual.ciudad_envio },
          { etiqueta: 'Provincia', valor: envioActual.provincia_envio },
          { etiqueta: 'Código postal', valor: envioActual.codigo_postal_envio },
        ]
      : [{ etiqueta: esEnvio ? 'Dirección' : 'Entrega', valor: p.direccion_envio }]
  // Mercado Libre no recibe pedidos (sólo las ventas de Mercado Libre salen de
  // ahí). Se deja la sede actual para que el selector la muestre igual.
  const opcionesSede = sedes
    .filter(
      (s) =>
        s.recibe_pedidos !== false ||
        p.canal === 'mercadolibre' ||
        Number(s.id) === Number(p.sede_id),
    )
    .map((s) => ({ id: Number(s.id), nombre: s.nombre }))

  // Se confirma desde donde está parado el admin, no desde donde entró el
  // pedido: los de la web nacen todos en la central.
  const sedeParaConfirmar =
    p.canal !== 'mercadolibre' &&
    sedeActiva &&
    opcionesSede.some((s) => s.id === Number(sedeActiva.id))
      ? Number(sedeActiva.id)
      : Number(p.sede_id)

  const editable = p.estado === 'pendiente'
  const pagado = p.estado_pago === 'pagado'
  // Para el flujo, un pedido a cuenta es como uno pagado: puede salir.
  const resuelto = pagado || aCuenta
  const saldo = Math.max(Math.round((Number(p.total) - yaPagado - yaDescontado) * 100) / 100, 0)
  const haySenia = pagos.some((x) => x.es_senia)
  const aArmar = Number(p.a_armar)
  const descuentoEfectivo = Number(descRes.data ?? 0.1)
  const descuento = Number(p.descuento_pago ?? 0)
  const porcentajeDescuento = textoPorcentaje(Number(p.total), descuento)
  // Se cobró algo distinto de lo que suman los renglones: por el descuento de
  // efectivo, por una atención, o porque se cobró de más.
  const ajustado = (resuelto || descuento > 0) && Number(p.total_cobrado) !== Number(p.total)

  // Con qué packs armados sale cada renglón. Se elige con el pedido ya
  // confirmado y hasta que sale; después queda a la vista cómo salió.
  const packsRes = !editable
    ? await supabase.rpc('fn_packs_del_pedido', { p_pedido_id: pedidoId })
    : { data: [], error: null }
  if (packsRes.error) console.error('[pedido] packs', packsRes.error.message)
  const packsDe = new Map(
    ((packsRes.data ?? []) as {
      item_id: number
      variante_id: number
      sku: string
      cantidad: number
      elegidos: Record<string, number>
      disponibles: Record<string, number>
      /** Vienen recién después de supabase/elegir-origen.sql. */
      elegido?: boolean
      sueltas_libres?: number
      /** Y éstos, después de supabase/sin-armar.sql. */
      pide?: boolean
      sin_armar?: number
      puede_sin_armar?: number
      armado_libre?: number
      insumos?: { sku: string; cantidad: number }[]
    }[]).map((x) => [Number(x.item_id), x]),
  )
  // Lo que va por peso se muestra en gramos, con las piezas aproximadas
  const idsConPacks = [...new Set([...packsDe.values()].map((x) => Number(x.variante_id)))]
  const medidasRes = idsConPacks.length
    ? await supabase.from('variantes').select('id, unidad, peso_gr').in('id', idsConPacks)
    : { data: [], error: null }
  if (medidasRes.error) console.error('[pedido] unidades', medidasRes.error.message)
  const medidaDe = new Map<number, Medida>(
    ((medidasRes.data ?? []) as { id: number; unidad: string; peso_gr: number | null }[]).map(
      (v) => [Number(v.id), { unidad: v.unidad, pesoGr: v.peso_gr }],
    ),
  )
  const sePuedenElegirPacks = p.estado !== 'cancelado' && p.entregado_at == null
  // Con packs en la sede hay que decir de dónde sale, aunque sea "todo suelto".
  // La base frena igual (supabase/elegir-origen.sql); acá se avisa antes.
  const faltaOrigen =
    sePuedenElegirPacks && p.canal !== 'mercadolibre'
      ? [
          ...new Set(
            [...packsDe.values()]
              .filter(
                (x) =>
                  x.elegido === false &&
                  (x.pide ?? Object.keys(x.disponibles ?? {}).length > 0),
              )
              .map((x) => x.sku),
          ),
        ]
      : []
  const sinArmarDe = (i: Item) => Number(packsDe.get(Number(i.id))?.sin_armar ?? 0)

  const [vendRes, insumos, promociones, ofertas, saltos, paquetes] = editable
    ? await Promise.all([
        supabase.from('v_para_vender').select(COLUMNAS_PARA_VENDER).eq('sede_id', p.sede_id).order('producto'),
        insumosParaVender(supabase, Number(p.sede_id)),
        leerPromocionesPanel(supabase),
        ofertasVigentesPorSku(supabase),
        saltosPorSku(supabase),
        paquetesPorSku(supabase),
      ])
    : [{ data: [] }, [] as Vendible[], null, {}, {}, {} as Record<string, Paquete[]>]

  const vendibles: Vendible[] = [
    ...ordenarPor((vendRes.data ?? []) as Vendible[], (v) => v.producto, (v) => v.sku),
    ...ordenarPor(insumos, (v) => v.producto, (v) => v.sku),
  ]
  // Lo que se quedó sin stock ni insumos no viene en la lista de vendibles, y el
  // renglón salía en blanco: no se veía qué había pedido el cliente. Se agrega
  // con los precios de la vidriera.
  const enLista = new Set(vendibles.map((v) => v.sku))
  const sinLista = editable ? items.filter((i) => !i.promocion_id && i.variante_id != null && !enLista.has(i.sku)) : []
  if (sinLista.length > 0) {
    const { data } = await supabase
      .from('v_vidriera')
      .select('sku, escalas, precio_desde, minimo_compra, grupo_precio')
      .in('sku', sinLista.map((i) => i.sku))
    const deVidriera = new Map(
      (
        (data ?? []) as (Pick<Vendible, 'sku' | 'escalas' | 'minimo_compra' | 'grupo_precio'> & {
          precio_desde: number | null
        })[]
      ).map((x) => [x.sku, x]),
    )
    for (const i of sinLista) {
      const x = deVidriera.get(i.sku)
      vendibles.push({
        sku: i.sku,
        producto: i.producto,
        listas: 0,
        se_pueden_armar: 0,
        vendible: 0,
        situacion: 'sin_stock',
        precio_unidad: x?.precio_desde ?? Number(i.precio_unitario),
        escalas: x?.escalas ?? null,
        minimo_compra: Number(x?.minimo_compra ?? 1),
        grupo_precio: x?.grupo_precio ?? null,
      })
    }
  }
  const esInsumo = new Set(insumos.map((v) => v.sku))

  // Un insumo vuelve con el precio que se le escribió: si se mandara vacío al
  // guardar, la base buscaría una lista que no tiene.
  const renglones: Renglon[] = items
    .filter((i) => !i.promocion_id && i.variante_id != null)
    .map((i) => {
      const suyos = esInsumo.has(i.sku) ? [] : (paquetes[i.sku] ?? [])
      const paquete = suyos.find((x) => x.id === Number(i.presentacion_id))
      if (paquete) {
        return { sku: i.sku, cantidad: String(Number(i.paquetes)), presentacion: String(paquete.id) }
      }
      return {
        sku: i.sku,
        cantidad: String(Number(i.cantidad)),
        ...(esInsumo.has(i.sku) || suyos.length > 0
          ? { precio: String(Number(i.precio_unitario)).replace('.', ',') }
          : {}),
        ...(suyos.length > 0 ? { presentacion: SUELTO } : {}),
      }
    })

  const manualesIniciales = items
    .filter((i) => !i.promocion_id && i.variante_id == null)
    .map((i) => ({
      nombre: i.producto,
      cantidad: String(Number(i.cantidad)).replace('.', ','),
      precio: String(Number(i.precio_unitario)).replace('.', ','),
    }))

  // Las promos vuelven como se cargaron: cuál, cuántas veces y qué se eligió.
  const promosIniciales: RenglonPromo[] = []
  for (const i of items) {
    if (!i.promocion_id) continue
    let r = promosIniciales.find((x) => x.promocion_id === String(i.promocion_id))
    if (!r) {
      r = { promocion_id: String(i.promocion_id), veces: String(i.promocion_veces ?? 1), eleccion: {} }
      promosIniciales.push(r)
    }
    const comp = String(i.promocion_componente_id ?? 0)
    r.eleccion[comp] = { ...(r.eleccion[comp] ?? {}), [i.sku]: String(Number(i.cantidad)) }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link
          href="/panel/pedidos"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver a pedidos
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{p.numero}</h1>
          <span className={`rounded-full px-2 py-0.5 text-xs ${COLOR[p.estado]}`}>{p.estado}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              pagado
                ? 'bg-emerald-50 text-emerald-700'
                : aCuenta
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'bg-amber-50 text-amber-700'
            }`}
          >
            {pagado
              ? 'pagado'
              : aCuenta
                ? Number(ctaPedido?.pendiente) > 0
                  ? 'a cuenta · debe'
                  : 'a cuenta · saldado'
                : yaPagado > 0
                  ? haySenia
                    ? 'señado'
                    : 'pago parcial'
                  : 'falta cobrar'}
          </span>
          {regalo && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                regalo.asignado
                  ? 'bg-pink-100 text-pink-800'
                  : 'border border-dashed border-pink-300 text-pink-700'
              }`}
            >
              {regalo.asignado ? '🎁 gana regalo' : 'regalo si se confirma'}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-stone-500">
          {p.cliente} · {p.sede} · {p.canal} ·{' '}
          {textoEntrega} ·{' '}
          {fecha(p.fecha)}
        </p>
        {faltaDefinir && (
          <p className="mt-1 text-sm text-amber-700">
            El cliente eligió acordar la entrega: falta definir si retira, va en moto u otra.
          </p>
        )}
        <div className="flex flex-wrap items-start gap-x-4">
          <FormFecha key={p.fecha} pedidoId={pedidoId} fecha={p.fecha} />
          {p.estado !== 'cancelado' && (
            <FormEntrega
              // Al guardar cambia la clave y el formulario se cierra solo.
              key={JSON.stringify([entrega, p.direccion_envio, envioActual])}
              pedidoId={pedidoId}
              entrega={entrega}
              detalle={p.direccion_envio}
              sede={p.sede}
              envio={envioActual}
              guardado={domRes.data}
              yaEnviado={esEnvio && p.estado === 'enviado'}
            />
          )}
        </div>
        {p.observaciones && (
          <p className="mt-1 text-sm text-stone-600">{p.observaciones}</p>
        )}
        {p.motivo_cancelacion && (
          <p className="mt-1 text-sm text-stone-600">
            Cancelado: {p.motivo_cancelacion}
          </p>
        )}
      </div>

      <DatosEnvio
        titulo={esEnvio ? 'Datos para el envío' : 'Datos del cliente'}
        datos={[
          { etiqueta: 'Nombre', valor: p.cliente },
          { etiqueta: 'Teléfono', valor: telefono, falta: 'Sin teléfono cargado' },
          { etiqueta: 'Otro teléfono', valor: otroTelefono },
          { etiqueta: 'Mail', valor: domRes.data?.email, falta: 'Sin mail cargado' },
          ...destino,
        ]}
      />

      {nuevo && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Pedido creado. Todavía no reserva stock: se reserva cuando lo confirmes.
        </p>
      )}

      {avisoEnvio === 'error' && costoEnvio == null && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          El pedido se creó, pero no se pudo anotar el envío que cubrimos. Anotalo acá abajo.
        </p>
      )}

      {/* Mientras está pendiente, abajo van los renglones para editar. Acá
          arriba, qué pidió, para leerlo antes de confirmar. */}
      {editable && (
        <section className="rounded-lg border border-stone-200 bg-white px-4 py-3">
          <h2 className="font-medium">Qué pidió</h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {items.map((i, k) => (
              <li key={k} className="flex items-baseline gap-3 py-1.5">
                <span className="min-w-14 shrink-0 text-right font-medium tabular-nums">
                  {unidadDe(i)
                    ? conUnidad(Number(i.cantidad), unidadDe(i))
                    : Number(i.cantidad).toLocaleString('es-AR', { maximumFractionDigits: 3 })}
                </span>
                <span className="min-w-0 flex-1">
                  {i.producto}
                  <span className="ml-2 text-xs text-stone-400">{i.sku}</span>
                  {deLaPromo(i) && (
                    <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-700">
                      promo {deLaPromo(i)}
                    </span>
                  )}
                </span>
                <span className="tabular-nums text-stone-600">{pesos(Number(i.subtotal))}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-stone-100 pt-2 text-right text-sm font-medium tabular-nums">
            {ajustado && descuento > 0 && (
              <span className="mr-3 font-normal text-emerald-700">
                {pesos(Number(p.total))} − {pesos(descuento)}
                {porcentajeDescuento && ` (${porcentajeDescuento})`}
              </span>
            )}
            Total {pesos(Number(ajustado ? p.total_cobrado : p.total))}
          </p>
        </section>
      )}

      {(aArmar > 0 || ordenesAbiertas.length > 0) && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4">
          <h2 className="font-medium text-amber-900">
            {ordenesAbiertas.length > 0
              ? `Hay ${numero(ordenesAbiertas.length)} ${
                  ordenesAbiertas.length === 1 ? 'orden de armado abierta' : 'órdenes de armado abiertas'
                }`
              : `Faltan armar ${numero(aArmar)} unidades`}
          </h2>

          {/* Las órdenes se crean solas al confirmar. El botón queda para
              cuando no hay ninguna abierta y todavía falta armar: pedidos de
              antes, una orden cancelada o una que se cerró con menos. */}
          {ordenesAbiertas.length > 0 ? (
            <>
              <p className="mt-0.5 mb-3 text-xs text-amber-800">
                Se crean solas al confirmar el pedido y también figuran en
                Armado. Cuando termines de armar, tocá «Ya lo armé» acá mismo:
                suma al stock y sale de esa lista.
              </p>
              <div className="space-y-2">
                {ordenesAbiertas.map((o) => (
                  <div
                    key={o.id}
                    data-orden={o.numero}
                    className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-white px-3 py-2"
                  >
                    <span className="text-sm font-medium">{o.producto}</span>
                    <span className="text-xs text-stone-400">{o.sku}</span>
                    <span className="text-sm text-stone-600">
                      {granel[o.sku]
                        ? conUnidad(o.cantidad_planificada, granel[o.sku])
                        : `${numero(o.cantidad_planificada)} unidades`}{' '}
                      · {o.numero}
                    </span>
                    <div className="ml-auto">
                      <CerrarArmadoPedido orden={o} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mt-0.5 mb-3 text-xs text-amber-800">
                Los insumos ya están reservados para este pedido, pero no hay
                ninguna orden de armado abierta. Generala y aparece en Armado.
              </p>
              <BotonArmados pedidoId={pedidoId} />
            </>
          )}
        </section>
      )}

      {ordenesTotales > 0 &&
        ordenesAbiertas.length === 0 &&
        aArmar === 0 &&
        !items.some((i) => sinArmarDe(i) > 0) &&
        ['confirmado', 'armando'].includes(p.estado) && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            Ya está todo armado. Cuando esté empaquetado, marcalo listo.
          </p>
        )}

      <section className="space-y-4 rounded-lg border border-stone-200 bg-white px-4 py-4">
        <AccionesPedido
          // Si cambia de sede arriba, la propuesta para confirmar lo sigue.
          key={Number(sedeActiva?.id ?? 0)}
          sedes={opcionesSede}
          sedeInicial={sedeParaConfirmar}
          sedeActual={Number(p.sede_id)}
          pedidoId={pedidoId}
          estado={p.estado}
          pagado={resuelto}
          aArmar={aArmar}
          esEnvio={esEnvio}
          seguimiento={p.seguimiento}
          proveedorEnvio={proveedorEnvio}
          saldo={saldo}
          pagoParcial={yaPagado}
          faltaOrigen={faltaOrigen}
        />

        {/* De qué sede sale. Mientras está pendiente se elige al lado del
            botón de confirmar; después se corrige acá, hasta que sale. */}
        {!editable && p.estado !== 'cancelado' && p.entregado_at == null && (
          <div className="border-t border-stone-100 pt-3">
            <FormSede
              pedidoId={pedidoId}
              sedeId={Number(p.sede_id)}
              sedes={opcionesSede}
              sedeActiva={sedeActiva ? Number(sedeActiva.id) : null}
              retira={entrega === 'retira'}
            />
          </div>
        )}
      </section>

      {/* Lo que cubrimos del envío. Sólo por correo o moto. En uno
          cancelado se ve si quedó anotado: es un gasto que hay que borrar. */}
      {cubreEnvio(entrega) && (p.estado !== 'cancelado' || costoEnvio != null) && (
        <section className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-4">
          <h2 className="mb-2 font-medium">Envío que cubrimos nosotros</h2>
          {p.estado === 'cancelado' && (
            <p className="mb-2 text-sm text-amber-800">
              El pedido está cancelado y este gasto sigue anotado. Si no se pagó, ponelo en 0.
            </p>
          )}
          <FormCostoEnvio
            pedidoId={pedidoId}
            costoEnvio={costoEnvio}
            sugerido={p.estado === 'cancelado' ? 0 : coberturaEnvio(Number(p.total))}
          />
        </section>
      )}

      {!resuelto && p.estado !== 'cancelado' && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Cobro</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {puedeACuenta
                ? 'Cobralo (de una o en partes, con seña si querés) o dáselo a cuenta corriente: sin el pago completo o la cuenta, el pedido no se entrega.'
                : 'Se puede pagar en partes y con distintos métodos, o dejar una seña. Hasta que no esté pago completo, el pedido no se entrega.'}
            </p>
          </div>
          {pagos.length > 0 && (
            <div className="border-b border-stone-100 px-4 py-3">
              <h3 className="mb-1 text-xs font-medium text-stone-500">Pagos anotados</h3>
              <ListaPagos pedidoId={pedidoId} pagos={pagos} puedeQuitar />
            </div>
          )}
          <div className="border-b border-stone-100 px-4 py-4">
            <FormDescuento
              // Al guardar arranca de nuevo con el que quedó.
              key={descPrevio?.porcentaje ?? 'sin'}
              pedidoId={pedidoId}
              total={Number(p.total)}
              porcentaje={descPrevio ? Number(descPrevio.porcentaje) : null}
            />
          </div>
          <div className="px-4 py-4">
            <FormPago
              pedidoId={pedidoId}
              total={Number(p.total)}
              saldo={saldo}
              pagado={yaPagado}
              estado={p.estado}
              descuentoEfectivo={descuentoEfectivo}
              descuentoPrevio={montoPrevio}
            />
          </div>
          {puedeACuenta && (
            <div className="border-t border-stone-100 px-4 py-4">
              <h3 className="mb-2 text-sm font-medium">O dáselo a cuenta corriente</h3>
              <FormDarACuenta
                pedidoId={pedidoId}
                total={saldo}
                conDescuento={montoPrevio > 0}
                saldo={Number(ctaCliente?.saldo ?? 0)}
                pagado={yaPagado}
              />
            </div>
          )}
        </section>
      )}

      {aCuenta && ctaPedido && (
        <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          <p>
            A cuenta corriente por {pesos(Number(ctaPedido.monto))}
            {ctaPedido.a_cuenta_at && ` · ${fechaHora(ctaPedido.a_cuenta_at)}`}
            <span className="mt-0.5 block text-xs text-indigo-800">
              {Number(ctaPedido.pendiente) > 0
                ? Number(ctaPedido.pendiente) < Number(ctaPedido.monto)
                  ? `Pagó una parte: de este pedido falta ${pesos(Number(ctaPedido.pendiente))}.`
                  : `De este pedido no pagó nada todavía.`
                : 'Ya quedó cubierto con los pagos a cuenta.'}{' '}
              <Link
                href={`/panel/cuentas/${p.cliente_id}`}
                className="underline underline-offset-4"
              >
                Ver la cuenta de {p.cliente}
              </Link>
            </span>
            {yaPagado > 0 && (
              <span className="mt-0.5 block text-xs text-indigo-800">
                Antes de darlo a cuenta pagó {pesos(yaPagado)} en el pedido: eso no
                se debe.
              </span>
            )}
          </p>
          {pagos.length > 0 && (
            <ListaPagos
              pedidoId={pedidoId}
              pagos={pagos}
              puedeQuitar={p.entregado_at == null}
            />
          )}
          <div className="flex flex-wrap items-center gap-4">
            <FormCorregirCobro
              pedidoId={pedidoId}
              // Si cambia el monto, el formulario arranca de nuevo con el actual.
              key={Number(ctaPedido.monto)}
              cobrado={Number(ctaPedido.monto)}
              aCuenta
              descontable={{ total: Number(p.total), falta: Number(p.total) - yaPagado - (yaDescontado - montoPrevio) }}
            />
            {p.entregado_at == null && <BotonSacarDeCuenta pedidoId={pedidoId} />}
          </div>
        </div>
      )}

      {pagado && (
        <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <p>
            Cobrado {pesos(Number(p.total_cobrado))}
            {pagos.length <= 1 && p.metodo_pago && ` por ${p.metodo_pago}`}
            {pagos.length <= 1 && p.referencia_pago && ` (${p.referencia_pago})`}
            {pagos.length > 1 && ` en ${pagos.length} pagos`}
            {p.pagado_at && ` · ${fechaHora(p.pagado_at)}`}
            {descuento > 0 && (
              <span className="mt-0.5 block text-xs text-emerald-800">
                {pesos(Number(p.total))} menos {pesos(descuento)}
                {p.metodo_pago === 'efectivo' && montoPrevio === 0
                  ? ' de descuento por efectivo.'
                  : ' respecto de lo que sumaban los productos.'}
              </span>
            )}
          </p>
          {/* Con un solo pago ya entregado la lista repite lo de arriba, salvo
              que sea una transferencia: ahí está el comprobante. */}
          {(pagos.length > 1 ||
            p.entregado_at == null ||
            pagos.some((x) => x.metodo === 'transferencia' || x.comprobantes.length > 0)) && (
            <ListaPagos
              pedidoId={pedidoId}
              pagos={pagos}
              puedeQuitar={p.entregado_at == null}
            />
          )}
          <FormCorregirCobro
            key={Number(p.total_cobrado)}
            pedidoId={pedidoId}
            cobrado={Number(p.total_cobrado)}
          />
        </div>
      )}

      {/* Pagos de un pedido cancelado: la seña quedó anotada. Se puede quitar
          si se devolvió. */}
      {p.estado === 'cancelado' && pagos.length > 0 && (
        <div className="space-y-1 rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm">
          <p>
            Tenía {pesos(yaPagado)} pagados. Si se devolvieron, quitá los pagos.
          </p>
          <ListaPagos pedidoId={pedidoId} pagos={pagos} puedeQuitar />
        </div>
      )}

      {/* La key lo vuelve a armar, ya cerrado, cuando se guarda otro texto. */}
      <FormComentarioPago key={comentarioPago} pedidoId={pedidoId} comentario={comentarioPago} />

      {(p.seguimiento || (esEnvio && p.estado === 'enviado')) && (
        <div className="space-y-2 rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm">
          <p>
            Seguimiento del envío:{' '}
            <strong className="font-medium tabular-nums">{p.seguimiento ?? 'sin número'}</strong>
            {envio.nombre && ` · ${envio.nombre}`}
            {envio.enlace && (
              <>
                {' · '}
                <a
                  href={envio.enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4"
                >
                  página de seguimiento
                </a>
              </>
            )}
            {p.enviado_at && (
              <span className="text-stone-500"> · salió el {fechaHora(p.enviado_at)}</span>
            )}
          </p>
          {esEnvio && p.estado === 'enviado' && (
            <FormSeguimiento
              pedidoId={pedidoId}
              seguimiento={p.seguimiento}
              proveedorEnvio={proveedorEnvio}
              conMail={correoConfigurado()}
            />
          )}
        </div>
      )}

      <section id="productos" className="scroll-mt-20 rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">{editable ? 'Cambiar los productos' : 'Productos'}</h2>
          {p.stock_reservado && (
            <p className="mt-0.5 text-xs text-stone-500">
              El stock ya está reservado para este pedido: nadie más lo puede vender.
            </p>
          )}
        </div>

        <div className="px-4 py-4">
          {editable ? (
            <FormPedido
              pedidoId={pedidoId}
              vendibles={vendibles}
              sedeId={Number(p.sede_id)}
              sedeNombre={p.sede}
              items={renglones}
              ofertas={ofertas}
              saltos={saltos}
              granel={granel}
              paquetes={paquetes}
              promociones={promociones ?? []}
              promosIniciales={promosIniciales}
              manualesIniciales={manualesIniciales}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                    <th className="py-2 font-normal">Producto</th>
                    <th className="px-2 py-2 text-right font-normal">Cantidad</th>
                    <th className="px-2 py-2 font-normal">Situación</th>
                    <th className="px-2 py-2 text-right font-normal">Precio</th>
                    <th className="px-2 py-2 text-right font-normal">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {items.map((i, k) => (
                    <tr key={k}>
                      <td className="py-2">
                        {i.producto}
                        <span className="ml-2 text-xs text-stone-400">{i.sku}</span>
                        {deLaPromo(i) && (
                          <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-700">
                            promo {deLaPromo(i)}
                          </span>
                        )}
                        {(() => {
                          const pk = packsDe.get(Number(i.id))
                          if (!pk) return null
                          if (sePuedenElegirPacks) {
                            return (
                              <ElegirPacks
                                pedidoId={pedidoId}
                                itemId={Number(pk.item_id)}
                                cantidad={Number(pk.cantidad)}
                                elegidos={pk.elegidos ?? {}}
                                disponibles={pk.disponibles ?? {}}
                                elegido={pk.elegido}
                                sueltasLibres={
                                  pk.sueltas_libres == null ? undefined : Number(pk.sueltas_libres)
                                }
                                desdeArmado={Number(i.cantidad_desde_armado)}
                                aArmar={Number(i.cantidad_a_armar)}
                                pide={pk.pide}
                                sinArmar={pk.sin_armar == null ? undefined : Number(pk.sin_armar)}
                                puedeSinArmar={Number(pk.puede_sin_armar ?? 0)}
                                armadoLibre={Number(pk.armado_libre ?? 0)}
                                insumos={pk.insumos}
                                medida={medidaDe.get(Number(pk.variante_id))}
                                sugerido={
                                  i.paquetes && i.contenido_paquete
                                    ? {
                                        tamanio: Number(i.contenido_paquete),
                                        packs: Number(i.paquetes),
                                      }
                                    : undefined
                                }
                              />
                            )
                          }
                          const elegidos = packsDeJson(pk.elegidos)
                          const sinArmar = sinArmarDe(i)
                          if (elegidos.length === 0 && sinArmar === 0) return null
                          const enPacks = elegidos.reduce((a, x) => a + x.tamanio * x.packs, 0)
                          return (
                            <div className="text-xs text-stone-500">
                              {p.entregado_at ? 'Salió en ' : 'Iba en '}
                              <ChipsEmpaque
                                packs={elegidos}
                                sueltas={Number(pk.cantidad) - enPacks - sinArmar}
                                medida={medidaDe.get(Number(pk.variante_id))}
                              />
                              {sinArmar > 0 && ` ${numero(sinArmar)} sin armar`}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                        {cuanto(Number(i.cantidad), unidadDe(i))}
                      </td>
                      <td className="px-2 py-2 text-xs">
                        {i.variante_id == null ? (
                          <span className="text-stone-500">fuera de catálogo</span>
                        ) : sinArmarDe(i) > 0 && !p.entregado_at && p.stock_reservado ? (
                          <span className={Number(i.cantidad_a_armar) > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                            {[
                              `${numero(sinArmarDe(i))} sin armar`,
                              Number(i.cantidad_desde_armado) > 0 &&
                                `${numero(Number(i.cantidad_desde_armado))} del stock`,
                              Number(i.cantidad_a_armar) > 0 &&
                                `${numero(Number(i.cantidad_a_armar))} a armar`,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        ) : i.situacion === 'listo' ? (
                          <span className="text-emerald-700">sale del stock</span>
                        ) : i.situacion === 'hay_que_armar' ? (
                          <span className="text-amber-700">
                            hay que armar {cuanto(Number(i.cantidad_a_armar), unidadDe(i))}
                          </span>
                        ) : (
                          <span className="text-amber-700">
                            {cuanto(Number(i.cantidad_desde_armado), unidadDe(i))} listas,{' '}
                            {cuanto(Number(i.cantidad_a_armar), unidadDe(i))} a armar
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                        {precioPorUnidad(Number(i.precio_unitario), unidadDe(i))}
                        {unidadDe(i) && <span className="text-xs"> {porUnidad(unidadDe(i))}</span>}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {pesos(Number(i.subtotal))}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={4} className="py-2 text-right font-medium">
                      {ajustado ? 'Suman los productos' : 'Total'}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">
                      {pesos(Number(p.total))}
                    </td>
                  </tr>
                  {/* Se cobró otra cosa: puede ser el descuento por efectivo, una
                      atención a un cliente o un adicional. La fila del medio sólo
                      aparece cuando se cobró de menos. */}
                  {ajustado && (
                    <>
                      {descuento > 0 && (
                        <tr>
                          <td colSpan={4} className="py-2 text-right text-emerald-700">
                            {p.metodo_pago === 'efectivo' && montoPrevio === 0
                              ? 'Descuento por pago en efectivo'
                              : 'Descuento'}
                            {porcentajeDescuento && ` (${porcentajeDescuento})`}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-emerald-700">
                            −{pesos(descuento)}
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td colSpan={4} className="py-2 text-right font-medium">
                          {aCuenta ? 'Total a cuenta' : pagado ? 'Total cobrado' : 'Total a cobrar'}
                        </td>
                        <td className="px-2 py-2 text-right font-semibold tabular-nums">
                          {pesos(Number(p.total_cobrado))}
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {p.estado !== 'cancelado' && items.length > 0 && (
            <div className="mt-4 border-t border-stone-100 pt-3">
              <FormPrecios
                // Al guardar cambia la clave y el formulario se cierra solo.
                key={items.map((i) => `${i.id}:${i.precio_unitario}`).join()}
                pedidoId={pedidoId}
                items={items.map((i) => ({
                  id: Number(i.id),
                  sku: i.sku,
                  producto: i.producto,
                  cantidad: Number(i.cantidad),
                  unidad: unidadDe(i),
                  precio: Number(i.precio_unitario),
                  subtotal: Number(i.subtotal),
                  promo: Boolean(i.promocion_id),
                  manual: i.variante_id == null && !i.promocion_id,
                }))}
                cobrado={
                  aCuenta && ctaPedido
                    ? Number(ctaPedido.monto) + yaPagado
                    : pagado
                      ? Number(p.total_cobrado)
                      : null
                }
                aCuenta={aCuenta}
                pendiente={editable}
              />
            </div>
          )}
        </div>
      </section>

      {acciones.length > 0 && (
        <section className="rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Escribirle a {p.cliente}</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Abre WhatsApp con el mensaje escrito. No se manda solo: lo revisás
              y lo enviás vos.
            </p>
          </div>
          <div className="divide-y divide-stone-100">
            {acciones.map((a) => (
              <div key={a.clave} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{a.titulo}</p>
                  <p className="mt-0.5 text-xs whitespace-pre-line text-stone-500 [overflow-wrap:anywhere]">
                    {a.texto}
                  </p>
                </div>
                <a
                  href={a.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Abrir WhatsApp
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {!p.whatsapp && (
        <p className="text-xs text-stone-500">
          {p.cliente} no tiene WhatsApp cargado.{' '}
          <Link href="/panel/clientes" className="underline underline-offset-4">
            Agregalo en Clientes
          </Link>{' '}
          y aparecen los botones.
        </p>
      )}

      {(editable || p.estado === 'cancelado') && !p.stock_reservado && pagos.length === 0 && (
        <BotonEliminarPedido id={pedidoId} numero={p.numero} />
      )}
    </div>
  )
}
