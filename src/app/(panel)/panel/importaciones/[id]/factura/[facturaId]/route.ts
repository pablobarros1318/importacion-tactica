import { NextResponse, type NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { BUCKET_FACTURAS } from '@/lib/facturas'

/**
 * Abre una factura. El bucket es privado: en vez de una dirección fija, cada
 * clic pide a Storage un link firmado que vence en un minuto y redirige ahí.
 * Así el link de la lista nunca caduca, aunque la ficha quede abierta horas.
 * Con `?descargar=1` el navegador la baja en vez de mostrarla.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; facturaId: string }> },
) {
  await requireAdmin()
  const { id, facturaId } = await params

  const supabase = await createClient()
  const { data: factura } = await supabase
    .from('importacion_facturas')
    .select('path, nombre')
    .eq('id', Number(facturaId))
    .eq('importacion_id', Number(id))
    .maybeSingle<{ path: string; nombre: string }>()

  if (!factura) {
    return new NextResponse('No existe esa factura.', { status: 404 })
  }

  const descargar = request.nextUrl.searchParams.has('descargar')
  const { data, error } = await supabase.storage
    .from(BUCKET_FACTURAS)
    .createSignedUrl(factura.path, 60, descargar ? { download: factura.nombre } : undefined)

  if (error || !data?.signedUrl) {
    console.error('[importaciones] abrir factura —', error?.message)
    return new NextResponse('No se pudo abrir la factura.', { status: 502 })
  }

  return NextResponse.redirect(data.signedUrl)
}
