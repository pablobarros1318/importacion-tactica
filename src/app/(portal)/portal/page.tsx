import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { CatalogoCarrito } from '@/components/portal/catalogo-carrito'
import { leerCatalogoOVacio } from '@/lib/catalogo-publico'
import { ANUNCIOS, NOVEDADES } from '@/lib/anuncios'
import { CarruselAnuncios } from '@/components/portal/carrusel-anuncios'
import {
  Banner,
} from '@/components/portal/portada'

export const metadata = { title: 'Catálogo · Importación Táctica' }

export default async function PortalCatalogo() {
  await requireCliente()
  const supabase = await createClient()

  const [{ productos, categorias, masVendidos, fotosCategoria, promociones }] = await Promise.all([
    leerCatalogoOVacio(),
    // Crea o engancha la ficha de cliente en el primer ingreso
    supabase.rpc('fn_asegurar_cliente'),
  ])

  return (
    <div className="space-y-7 sm:space-y-9">
      <Banner
        titulo="Todo para|tu marca,|**en un solo pedido.**"
        bajada="Envases, decants e insumos. Los precios bajan por cantidad: cuanto más llevás, menos te sale cada uno."
      />

      {productos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
          Todavía no hay productos publicados.
        </p>
      ) : (
        <CatalogoCarrito
          productos={productos}
          categorias={categorias}
          masVendidos={masVendidos}
          fotosCategoria={fotosCategoria}
          promociones={promociones}
          entreSecciones={<CarruselAnuncios key="anuncios" anuncios={ANUNCIOS} />}
          novedades={<CarruselAnuncios key="novedades" anuncios={NOVEDADES} compacto etiqueta="Novedades" />}
        />
      )}
    </div>
  )
}
