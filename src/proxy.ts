import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { clasificarHost } from '@/lib/sitio'

/**
 * En Next 16 esto se llama `proxy` (antes `middleware`). Corre antes de cada
 * navegación: ordena por qué dominio entró cada uno, refresca la sesión de
 * Supabase y saca a la calle a quien no esté logueado.
 */

export default async function proxy(request: NextRequest) {
  const destino = clasificarHost(request.headers.get('x-forwarded-host') ?? request.headers.get('host'))

  // www → dominio oficial. 301 para que Google junte todo en uno.
  if (destino.tipo === 'alias') {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${destino.host}`)
    return NextResponse.redirect(url, 301)
  }

  // Un dominio que apunta a la VPS pero no es de la tienda (calamarmdq.digital).
  // 410 = "acá no hay nada y no va a volver": Google lo saca del índice más
  // rápido que con un 404, y sin redirigir no lo asocia con la tienda.
  if (destino.tipo === 'ajeno') {
    return new NextResponse('Este sitio no existe.', {
      status: 410,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    })
  }

  // robots.txt y sitemap.xml pasan por acá sólo para el chequeo de dominio de
  // arriba: tienen que verse sin login.
  const { pathname } = request.nextUrl
  if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return NextResponse.next()

  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Todo menos los estáticos y las imágenes: no tiene sentido validar la
     * sesión para servir un favicon.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
