import type { createClient } from '@/lib/supabase/server'
import { correoConfigurado, enviarCorreo } from '@/lib/correo'
import { WHATSAPP } from '@/lib/contacto'
import { infoEnvio } from '@/lib/envios'
import { linkWhatsApp, numero, pesos, pesosExactos } from '@/lib/format'

/**
 * Los mails de un pedido: el detalle cuando se hace y un aviso en cada cambio
 * de estado. Sólo para el servidor.
 *
 * Se mandan con `after()`, cuando la respuesta ya salió. Un mail que falla
 * queda en los logs (`[correo]`) y nada más: el pedido ya está hecho, y
 * mostrarle un error a alguien lo haría pedir dos veces.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>

export type PedidoCorreo = {
  id: number
  numero: string
  estado: string
  metodo_entrega: string
  direccion_envio: string | null
  total: number
  total_cobrado: number | null
  seguimiento: string | null
  /** Por qué correo salió. Sólo se lee si el pedido ya está en camino. */
  proveedor_envio?: string | null
  observaciones: string | null
  motivo_cancelacion: string | null
}

export type ItemCorreo = {
  sku: string
  producto: string
  cantidad: number
  precio_unitario: number
  subtotal: number
}

type Aviso = { asunto: string; titulo: string; texto: string }

/** Qué se le cuenta al cliente en cada estado. Null: de ése no se avisa. */
export function avisoDe(p: PedidoCorreo): Aviso | null {
  const envio = p.metodo_entrega === 'envio'
  switch (p.estado) {
    case 'pendiente':
      return {
        asunto: `Retomamos tu pedido ${p.numero}`,
        titulo: 'Retomamos tu pedido',
        texto: 'Tu pedido volvió a estar activo. Te avisamos cuando lo confirmemos.',
      }
    case 'confirmado':
      return {
        asunto: `Confirmamos tu pedido ${p.numero}`,
        titulo: 'Tu pedido está confirmado',
        texto: 'Ya apartamos tus productos. Te avisamos cuando esté listo.',
      }
    case 'armando':
      return {
        asunto: `Estamos armando tu pedido ${p.numero}`,
        titulo: 'Estamos armando tu pedido',
        texto: 'Ya nos pusimos a prepararlo. Te avisamos cuando esté listo.',
      }
    case 'listo':
      return {
        asunto: `Tu pedido ${p.numero} está listo`,
        titulo: 'Tu pedido está listo',
        texto: envio
          ? 'Ya está empaquetado. Te avisamos cuando lo despachemos.'
          : 'Ya lo podés retirar. Te escribimos por WhatsApp para decirte dónde y cuándo.',
      }
    case 'enviado':
      return {
        asunto: `Tu pedido ${p.numero} está en camino`,
        titulo: 'Tu pedido está en camino',
        texto: 'Ya lo despachamos.',
      }
    case 'entregado':
      return {
        asunto: `Entregamos tu pedido ${p.numero}`,
        titulo: 'Tu pedido fue entregado',
        texto: '¡Gracias por tu compra! Si algo no está bien, escribinos por WhatsApp.',
      }
    case 'cancelado':
      return {
        asunto: `Se canceló tu pedido ${p.numero}`,
        titulo: 'Tu pedido fue cancelado',
        texto: 'Si fue un error o querés retomarlo, escribinos por WhatsApp.',
      }
    default:
      return null
  }
}

const RECIBIDO = (p: PedidoCorreo): Aviso => ({
  asunto: `Recibimos tu pedido ${p.numero}`,
  titulo: 'Recibimos tu pedido',
  texto: 'Este es el detalle. Te vamos a escribir para coordinar el pago y la entrega.',
})

const SEGUIMIENTO = (p: PedidoCorreo): Aviso => ({
  asunto: `Seguimiento de tu pedido ${p.numero}`,
  titulo: 'Actualizamos el seguimiento de tu pedido',
  texto: 'Estos son los datos de tu envío.',
})

/** Todo lo que no escribimos nosotros pasa por acá antes de ir al HTML. */
function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Los pesos redondos sin decimales; el gramo a $ 0,84, con. */
const precio = (n: number) => (Number.isInteger(n) ? pesos(n) : pesosExactos(n))
const cuantos = (n: number) =>
  Number.isInteger(n) ? numero(n) : n.toLocaleString('es-AR', { maximumFractionDigits: 3 })

/**
 * Tablas y estilos en línea: es lo único que Gmail y Outlook respetan. Va
 * también en texto plano, que es lo que leen algunos relojes y los filtros de
 * spam.
 */
export function armarCorreo({
  aviso,
  pedido,
  items,
  nombre,
  origen,
}: {
  aviso: Aviso
  pedido: PedidoCorreo
  items: ItemCorreo[]
  nombre: string | null
  origen: string | null
}): { asunto: string; html: string; texto: string } {
  const total = Number(pedido.total_cobrado ?? pedido.total)
  const enlace = origen ? `${origen}/portal/mis-pedidos` : null
  const whatsapp = linkWhatsApp(WHATSAPP, `Hola! Tengo una consulta por el pedido ${pedido.numero}.`)
  const hola = nombre ? `Hola, ${nombre}.` : 'Hola.'

  const datos: [string, string][] = [
    [
      'Entrega',
      pedido.metodo_entrega === 'envio'
        ? `Envío por correo${pedido.direccion_envio ? ` · ${pedido.direccion_envio}` : ''}`
        : 'Lo pasás a buscar',
    ],
  ]
  const envio =
    pedido.estado === 'enviado'
      ? infoEnvio(pedido.proveedor_envio, pedido.seguimiento)
      : { nombre: null, enlace: null }
  if (pedido.estado === 'enviado' && pedido.seguimiento) {
    datos.unshift(['Número de seguimiento', pedido.seguimiento])
  }
  if (envio.nombre) datos.unshift(['Va por', envio.nombre])
  if (pedido.estado === 'cancelado' && pedido.motivo_cancelacion) {
    datos.unshift(['Motivo', pedido.motivo_cancelacion])
  }
  if (pedido.observaciones) datos.push(['Tu nota', pedido.observaciones])

  const celda = 'padding:10px 0;border-bottom:1px solid #e6dbc9;font-size:14px;vertical-align:top;'
  const filas = items
    .map(
      (i) => `
          <tr>
            <td style="${celda}">${esc(i.producto)}<br>
              <span style="color:#6b6f76;font-size:12px;">${cuantos(Number(i.cantidad))} × ${precio(Number(i.precio_unitario))}</span>
            </td>
            <td align="right" style="${celda}white-space:nowrap;">${pesos(Number(i.subtotal))}</td>
          </tr>`,
    )
    .join('')

  const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(aviso.asunto)}</title></head>
<body style="margin:0;background:#f6efe4;font-family:Helvetica,Arial,sans-serif;color:#23262c;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe4;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdfa;border:1px solid #e6dbc9;border-radius:12px;">
        <tr><td style="padding:18px 24px;background:#23262c;border-radius:12px 12px 0 0;color:#fffdfa;font-family:Georgia,serif;font-size:18px;">Importación Táctica</td></tr>
        <tr><td style="padding:24px;">
          <h1 style="margin:0 0 4px;font-family:Georgia,serif;font-size:22px;font-weight:normal;">${esc(aviso.titulo)}</h1>
          <p style="margin:0 0 16px;font-size:13px;color:#6b6f76;">Pedido ${esc(pedido.numero)}</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.5;">${esc(hola)} ${esc(aviso.texto)}</p>
          ${datos
            .map(
              ([k, v]) =>
                `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;"><span style="color:#6b6f76;">${esc(k)}:</span> ${esc(v)}</p>`,
            )
            .join('\n          ')}
          ${
            envio.enlace
              ? `<p style="margin:16px 0 4px;"><a href="${esc(envio.enlace)}" style="display:inline-block;background:#c9a227;color:#23262c;text-decoration:none;font-size:14px;font-weight:bold;padding:12px 20px;border-radius:8px;">Seguir mi envío</a></p>
          <p style="margin:0;font-size:12px;color:#6b6f76;">Se abre la página de ${esc(envio.nombre)}: pegá ahí tu número de seguimiento.</p>`
              : ''
          }
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-top:1px solid #e6dbc9;">${filas}
            <tr>
              <td style="padding:14px 0 0;font-size:16px;font-weight:bold;">Total</td>
              <td align="right" style="padding:14px 0 0;font-size:16px;font-weight:bold;white-space:nowrap;">${pesos(total)}</td>
            </tr>
          </table>
          ${
            enlace
              ? `<p style="margin:28px 0 0;"><a href="${esc(enlace)}" style="display:inline-block;background:#23262c;color:#fffdfa;text-decoration:none;font-size:14px;padding:12px 20px;border-radius:8px;">Ver mis pedidos</a></p>`
              : ''
          }
          <p style="margin:28px 0 0;padding-top:16px;border-top:1px solid #e6dbc9;font-size:12px;line-height:1.5;color:#6b6f76;">Este es un mail automático, no lo respondas. Si tenés alguna duda, ${
            whatsapp
              ? `<a href="${esc(whatsapp)}" style="color:#23262c;">escribinos por WhatsApp</a>`
              : 'escribinos por WhatsApp'
          }.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const texto = [
    aviso.titulo,
    `Pedido ${pedido.numero}`,
    '',
    `${hola} ${aviso.texto}`,
    '',
    ...datos.map(([k, v]) => `${k}: ${v}`),
    ...(envio.enlace ? [`Seguí tu envío con ese número en: ${envio.enlace}`] : []),
    '',
    ...items.map(
      (i) =>
        `- ${i.producto}: ${cuantos(Number(i.cantidad))} × ${precio(Number(i.precio_unitario))} = ${pesos(Number(i.subtotal))}`,
    ),
    '',
    `Total: ${pesos(total)}`,
    ...(enlace ? ['', `Ver mis pedidos: ${enlace}`] : []),
    '',
    `Este es un mail automático, no lo respondas. Si tenés alguna duda, escribinos por WhatsApp${
      whatsapp ? `: ${whatsapp}` : '.'
    }`,
  ].join('\n')

  return { asunto: aviso.asunto, html, texto }
}

/**
 * Manda el mail de un pedido. Nunca tira: lo que falla se anota.
 *
 * Los datos se leen de la base y no del formulario, así el detalle dice los
 * precios que de verdad quedaron. `vista` es desde dónde se mira: el cliente
 * sólo puede leer las suyas (`v_mis_…`) y el panel, las internas.
 */
export async function mandarCorreoPedido({
  supabase,
  vista,
  pedido: cual,
  tipo,
  para,
  nombre,
  origen,
}: {
  supabase: Supabase
  vista: 'cliente' | 'panel'
  pedido: { id: number } | { numero: string }
  tipo: 'recibido' | 'estado' | 'seguimiento'
  para: string
  nombre: string | null
  origen: string | null
}): Promise<void> {
  if (!correoConfigurado()) return
  const etiqueta = 'id' in cual ? `#${cual.id}` : cual.numero

  try {
    const pedidos = supabase.from(vista === 'cliente' ? 'v_mis_pedidos' : 'v_pedidos').select('*')
    const { data, error } = await ('id' in cual
      ? pedidos.eq('id', cual.id)
      : pedidos.eq('numero', cual.numero)
    ).maybeSingle<PedidoCorreo>()
    if (error) throw error
    if (!data) throw new Error('no se encontró el pedido')

    const aviso =
      tipo === 'recibido'
        ? RECIBIDO(data)
        : tipo === 'seguimiento'
          ? SEGUIMIENTO(data)
          : avisoDe(data)
    if (!aviso) return

    // No está en v_pedidos. Si falla, el mail sale igual, sin el correo.
    if (data.estado === 'enviado' && vista === 'panel') {
      const prov = await supabase
        .from('pedidos')
        .select('proveedor_envio')
        .eq('id', data.id)
        .maybeSingle<{ proveedor_envio: string | null }>()
      if (prov.error) console.error('[correo] proveedor —', prov.error.message)
      data.proveedor_envio = prov.data?.proveedor_envio ?? null
    }

    const items = await supabase
      .from(vista === 'cliente' ? 'v_mis_pedido_items' : 'v_pedido_items')
      // Con `*` y no con la lista: `promocion_nombre` existe recién después de
      // supabase/promociones-pedidos.sql, y sin él el mail no tiene que fallar.
      .select('*')
      .eq('pedido_id', data.id)
    if (items.error) throw items.error

    await enviarCorreo({
      para,
      ...armarCorreo({
        aviso,
        pedido: data,
        // Lo que salió de una promo lo dice al lado del nombre.
        items: ((items.data ?? []) as (ItemCorreo & { promocion_nombre?: string | null })[]).map(
          (i) => (i.promocion_nombre ? { ...i, producto: `${i.producto} (promo ${i.promocion_nombre})` } : i),
        ),
        nombre,
        origen,
      }),
    })
  } catch (e) {
    console.error(`[correo] pedido ${etiqueta} (${tipo}) —`, (e as Error)?.message ?? e)
  }
}
