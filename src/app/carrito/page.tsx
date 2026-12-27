import { redirect } from 'next/navigation'
import { getPerfil } from '@/lib/auth'
import { CabeceraPublica } from '@/components/portal/cabecera-publica'
import { Carrito } from '@/components/portal/carrito'
import { PieTienda, WhatsAppFlotante } from '@/components/portal/portada'
import { leerCatalogo } from '@/lib/catalogo-publico'
import { ocultarPrecios } from '@/lib/ocultar-precios'

export const metadata = { title: 'Carrito · Importación Táctica' }

/** El carrito de quien todavía no entró. Con sesión, es el del portal. */
export default async function CarritoPublico() {
  const perfil = await getPerfil()
  if (perfil) redirect(perfil.rol === 'admin' ? '/panel' : '/portal/carrito')

  // Si falla, que falle: con el catálogo vacío diría "tu carrito está vacío".
  const { productos, categorias, fotosCategoria, promociones } = ocultarPrecios(await leerCatalogo())

  return (
    <div className="marca min-h-dvh">
      <CabeceraPublica />
      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <h1 className="titulo text-3xl text-tinta">Tu carrito</h1>
          <Carrito
            productos={productos}
            categorias={categorias}
            fotosCategoria={fotosCategoria}
            promociones={promociones}
            publico
          />
        </div>
      </main>
      <WhatsAppFlotante />
      <PieTienda />
    </div>
  )
}
