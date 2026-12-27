import { NextResponse, type NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { BUCKET_COMPROBANTES } from '@/lib/comprobantes'

/**
 * Abre el comprobante de un pago. El bucket es privado: cada clic pide un link
 * firmado que vence en un minuto y redirige ahí, como con las facturas.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; comprobanteId: string }> },
) {
  await requireAdmin()
  const { id, comprobanteId } = await params

  const supabase = await createClient()
  const { data: comprobante } = await supabase
    .from('pedido_comprobantes')
    .select('path, pedido_pagos!inner(pedido_id)')
    .eq('id', Number(comprobanteId))
    .eq('pedido_pagos.pedido_id', Number(id))
    .maybeSingle<{ path: string }>()

  if (!comprobante) {
    return new NextResponse('No existe ese comprobante.', { status: 404 })
  }

  const { data, error } = await supabase.storage
    .from(BUCKET_COMPROBANTES)
    .createSignedUrl(comprobante.path, 60)

  if (error || !data?.signedUrl) {
    console.error('[pedidos] abrir comprobante —', error?.message)
    return new NextResponse('No se pudo abrir el comprobante.', { status: 502 })
  }

  return NextResponse.redirect(data.signedUrl)
}
