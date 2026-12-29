import type { createClient } from '@/lib/supabase/server'
import { correoConfigurado, enviarCorreo } from '@/lib/correo'
import { WHATSAPP } from '@/lib/contacto'
import { infoEnvio } from '@/lib/envios'
import { linkWhatsApp, numero, pesos, pesosExactos } from '@/lib/format'
import { cantidad, esGranel, porUnidad, precioPorUnidad } from '@/lib/unidades'

/**
 * Los mails de un pedido. Son dos, para no gastar envíos: cuando se confirma y
 * cuando sale. Sólo para el servidor.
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
  /** 'gramo' o 'mililitro' si va por peso o volumen. */
  unidad?: string | null
}

type Aviso = { asunto: string; titulo: string; texto: string }

/**
 * Qué se le cuenta al cliente en cada estado. Null: de ése no se avisa.
 *
 * Por correo, el segundo mail es el de "en camino" y espera a tener el número
 * de seguimiento. Lo que no va por correo no tiene número: ahí avisa "listo".
 */
export function avisoDe(
  p: Pick<PedidoCorreo, 'numero' | 'estado' | 'metodo_entrega' | 'seguimiento'>,
): Aviso | null {
  const envio = p.metodo_entrega === 'envio'
  switch (p.estado) {
    case 'confirmado':
      return {
        asunto: `Confirmamos tu pedido ${p.numero}`,
        titulo: 'Tu pedido está confirmado',
        texto: envio
          ? 'Ya apartamos tus productos. Te avisamos cuando lo despachemos, con el número de seguimiento.'
          : 'Ya apartamos tus productos. Te avisamos cuando esté listo.',
      }
    case 'listo':
      if (envio) return null
      return {
        asunto: `Tu pedido ${p.numero} está listo`,
        titulo: 'Tu pedido está listo',
        texto: 'Ya está preparado. Te escribimos por WhatsApp para acordar la entrega.',
      }
    case 'enviado':
      if (!envio || !p.seguimiento?.trim()) return null
      return {
        asunto: `Tu pedido ${p.numero} está en camino`,
        titulo: 'Tu pedido está en camino',
        texto: 'Ya lo despachamos.',
      }
    default:
      return null
  }
}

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
/** "50 × $ 120", o "250 g × $ 0,84 por g" si va por peso. */
const detalle = (i: ItemCorreo) =>
  esGranel(i.unidad)
    ? `${cantidad(Number(i.cantidad), i.unidad)} × ${precioPorUnidad(Number(i.precio_unitario), i.unidad)} ${porUnidad(i.unidad)}`
    : `${cuantos(Number(i.cantidad))} × ${precio(Number(i.precio_unitario))}`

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
  // Los renglones suman el total sin descuento: sin esta línea no cerraría.
  const descuento = Math.round((Number(pedido.total) - total) * 100) / 100
  const enlace = origen ? `${origen}/portal/mis-pedidos` : null
  const whatsapp = linkWhatsApp(WHATSAPP, `Hola! Tengo una consulta por el pedido ${pedido.numero}.`)
  const hola = nombre ? `Hola, ${nombre}.` : 'Hola.'

  const datos: [string, string][] = [
    [
      'Entrega',
      pedido.metodo_entrega === 'envio'
        ? `Envío por correo${pedido.direccion_envio ? ` · ${pedido.direccion_envio}` : ''}`
        : 'A acordar por WhatsApp',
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
              <span style="color:#6b6f76;font-size:12px;">${detalle(i)}</span>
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
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-top:1px solid #e6dbc9;">${filas}${
            descuento > 0
              ? `
            <tr>
              <td style="padding:14px 0 0;font-size:14px;">Descuento</td>
              <td align="right" style="padding:14px 0 0;font-size:14px;white-space:nowrap;">−${pesos(descuento)}</td>
            </tr>`
              : ''
          }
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
        `- ${i.producto}: ${detalle(i)} = ${pesos(Number(i.subtotal))}`,
    ),
    '',
    ...(descuento > 0 ? [`Descuento: −${pesos(descuento)}`] : []),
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
 * precios que de verdad quedaron. Lee las vistas internas: sólo desde el panel.
 */
export async function mandarCorreoPedido({
  supabase,
  pedidoId,
  tipo,
  para,
  nombre,
  origen,
}: {
  supabase: Supabase
  pedidoId: number
  tipo: 'estado' | 'seguimiento'
  para: string
  nombre: string | null
  origen: string | null
}): Promise<void> {
  if (!correoConfigurado()) return

  try {
    const { data, error } = await supabase
      .from('v_pedidos')
      .select('*')
      .eq('id', pedidoId)
      .maybeSingle<PedidoCorreo>()
    if (error) throw error
    if (!data) throw new Error('no se encontró el pedido')

    const aviso = tipo === 'seguimiento' ? SEGUIMIENTO(data) : avisoDe(data)
    if (!aviso) return

    // No está en v_pedidos. Si falla, el mail sale igual, sin el correo.
    if (data.estado === 'enviado') {
      const prov = await supabase
        .from('pedidos')
        .select('proveedor_envio')
        .eq('id', data.id)
        .maybeSingle<{ proveedor_envio: string | null }>()
      if (prov.error) console.error('[correo] proveedor —', prov.error.message)
      data.proveedor_envio = prov.data?.proveedor_envio ?? null
    }

    const items = await supabase
      .from('v_pedido_items')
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
    console.error(`[correo] pedido #${pedidoId} (${tipo}) —`, (e as Error)?.message ?? e)
  }
}
