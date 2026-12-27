import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPerfil } from '@/lib/auth'
import { CatalogoCarrito } from '@/components/portal/catalogo-carrito'
import { leerCatalogoOVacio } from '@/lib/catalogo-publico'
import { ocultarPrecios } from '@/lib/ocultar-precios'
import { ANUNCIOS } from '@/lib/anuncios'
import { CarruselAnuncios } from '@/components/portal/carrusel-anuncios'
import { CabeceraPublica } from '@/components/portal/cabecera-publica'
import {
  Banner,
  WhatsAppFlotante,
  PieTienda,
} from '@/components/portal/portada'

export const metadata: Metadata = {
  title: 'Importación Táctica — Envases, decants e insumos',
  description:
    'Frascos atomizadores, decants y accesorios para tu marca. Precios por cantidad, ' +
    'envíos a todo el país.',
  alternates: { canonical: '/' },
  openGraph: {
    url: '/',
    title: 'Importación Táctica',
    description: 'Tu marca empieza por un buen envase.',
    type: 'website',
  },
}


export default async function Portada() {
  const perfil = await getPerfil()
  if (perfil) redirect(perfil.rol === 'admin' ? '/panel' : '/portal')

  const { productos, categorias, masVendidos, fotosCategoria, promociones, novedades } = ocultarPrecios(
    await leerCatalogoOVacio(),
  )

  return (
    <div className="marca min-h-dvh">
      <CabeceraPublica />

      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
        <div className="space-y-7 sm:space-y-9">
          <Banner
            titulo="Tu marca|empieza por un|**buen envase.**"
            bajada="Insumos para decants. Diferentes modelos para tu emprendimiento."
          />

          {productos.length === 0 ? (
            <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
              Estamos cargando el catálogo. Volvé en un rato.
            </p>
          ) : (
            <CatalogoCarrito
              productos={productos}
              categorias={categorias}
              masVendidos={masVendidos}
              fotosCategoria={fotosCategoria}
              promociones={promociones}
              entreSecciones={<CarruselAnuncios key="anuncios" anuncios={ANUNCIOS} />}
              novedades={<CarruselAnuncios key="novedades" anuncios={novedades} compacto etiqueta="Novedades" />}
              publico
            />
          )}
        </div>
      </main>

      <WhatsAppFlotante />

      <PieTienda>
        <span>
          ¿Ya tenés cuenta?{' '}
          <Link href="/login" className="underline decoration-oro underline-offset-4 hover:text-crema-hueso">
            Entrá para pedir
          </Link>
        </span>
      </PieTienda>
    </div>
  )
}
