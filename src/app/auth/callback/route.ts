import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getOrigen } from '@/lib/url'

/**
 * Vuelta del mail de confirmación. Supabase manda un `code` que hay que
 * canjear por la sesión.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  // No usar `request.nextUrl.origin`: detrás de Nginx es la dirección interna
  // (https://localhost:3000) y el mail de confirmación terminaba ahí.
  // getOrigen() la arma con el Host y X-Forwarded-Proto que manda el proxy.
  const origin = (await getOrigen()) ?? request.nextUrl.origin
  const code = searchParams.get('code')
  // Sólo rutas propias: "//otro.com" o "@otro.com" pegados al origen
  // mandarían a la persona a otro sitio con la sesión recién abierta.
  const pedido = searchParams.get('next') ?? '/'
  const destino = /^\/(?![/\\])/.test(pedido) ? pedido : '/'
  const esRecuperacion = destino.startsWith('/recuperar')

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${destino}`)
    }
    console.error(
      '[auth] callback falló —',
      JSON.stringify({ status: error.status, code: error.code, message: error.message }),
    )
  } else {
    console.error('[auth] callback sin code —', searchParams.toString())
  }

  return NextResponse.redirect(
    esRecuperacion
      ? `${origin}/recuperar?motivo=link_vencido`
      : `${origin}/login?motivo=link_vencido`,
  )
}
