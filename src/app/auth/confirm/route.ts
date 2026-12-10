import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { getOrigen } from '@/lib/url'

/**
 * Destino de los enlaces de los mails (confirmar cuenta, recuperar contraseña).
 *
 * Las plantillas de Supabase apuntan acá con `token_hash` en vez de usar
 * {{ .ConfirmationURL }}. Con el flujo de /auth/callback (PKCE), el enlace sólo
 * andaba en el mismo navegador donde se pidió: abrirlo desde la app de Gmail o
 * desde el celular daba "enlace vencido" al instante. El token_hash se valida
 * solo, desde cualquier navegador, y deja la sesión abierta en ese.
 *
 * Plantillas:
 *   Confirm signup:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email
 *   Reset password:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/recuperar/nueva
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  // Detrás de Nginx, request.nextUrl.origin es la dirección interna.
  const origin = (await getOrigen()) ?? request.nextUrl.origin

  const tokenHash = searchParams.get('token_hash')
  const tipo = searchParams.get('type') as EmailOtpType | null

  // Sólo rutas propias, para no mandar a nadie a otro sitio con sesión abierta.
  const pedido = searchParams.get('next') ?? '/'
  const destino = /^\/(?![/\\])/.test(pedido) ? pedido : '/'

  if (tokenHash && tipo) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type: tipo, token_hash: tokenHash })
    if (!error) {
      return NextResponse.redirect(`${origin}${destino}`)
    }
    console.error(
      '[auth] confirm falló —',
      JSON.stringify({ tipo, status: error.status, code: error.code, message: error.message }),
    )
  } else {
    console.error('[auth] confirm sin token_hash o type —', searchParams.toString())
  }

  return NextResponse.redirect(
    tipo === 'recovery'
      ? `${origin}/recuperar?motivo=link_vencido`
      : `${origin}/login?motivo=link_vencido`,
  )
}
