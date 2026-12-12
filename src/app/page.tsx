import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPerfil } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import {
  CatalogoCarrito,
  type Producto,
  type Categoria,
} from '@/components/portal/catalogo-carrito'
import { ordenarPor } from '@/lib/orden'
import { normalizarCategorias } from '@/lib/categorias'
import { agruparFotosCategoria } from '@/lib/vidriera'
import { CabeceraPublica } from '@/components/portal/cabecera-publica'
import {
  Banner,
  WhatsAppFlotante,
  PieTienda,
  destacadosDePortada,
} from '@/components/portal/portada'

export const metadata: Metadata = {
  title: 'Importación Táctica — Envases, decants e insumos',
  description:
    'Frascos atomizadores, decants y accesorios para tu marca. Precios por cantidad, ' +
    'envíos a todo el país.',
  openGraph: {
    title: 'Importación Táctica',
    description: 'Tu marca empieza por un buen envase.',
    type: 'website',
  },
}


export default async function Portada() {
  const perfil = await getPerfil()
  if (perfil) redirect(perfil.rol === 'admin' ? '/panel' : '/portal')

  const supabase = await createClient()
  const [catRes, rubrosRes, masRes, fotosCatRes] = await Promise.all([
    supabase.from('v_vidriera').select('*').order('producto'),
    supabase.from('v_categorias_publicas')
      .select('id, padre_id, slug, nombre, nivel, orden, productos')
      .order('orden'),
    // Si la vista todavía no existe, falla sola y el menú sale sin "Más vendidos".
    supabase.from('v_mas_vendidos').select('variante_id').order('puesto'),
    // Las fotos de grupo de cada subcategoría (supabase/fotos-categoria.sql).
    supabase.from('imagenes_categoria').select('categoria_id, path').order('orden'),
  ])

  if (catRes.error) console.error('[portada]', catRes.error.message)

  const productos = ordenarPor(
    (catRes.data ?? []) as Producto[],
    (p) => p.categoria_orden,
    (p) => p.producto,
    (p) => p.sku,
  )

  const masVendidos = (masRes.data ?? []).map((x) => Number(x.variante_id))
  const fotosCategoria = agruparFotosCategoria(fotosCatRes.data)

  return (
    <div className="marca min-h-dvh">
      <CabeceraPublica />

      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
        <div className="space-y-10">
          <Banner
            destacados={destacadosDePortada(productos, masVendidos)}
            titulo="Tu marca empieza por un buen envase"
            bajada="Frascos, decants e insumos para trabajar prolijo. Los precios bajan por cantidad: cuanto más llevás, menos te sale cada uno."
          />

          {productos.length === 0 ? (
            <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
              Estamos cargando el catálogo. Volvé en un rato.
            </p>
          ) : (
            <CatalogoCarrito
              productos={productos}
              categorias={normalizarCategorias((rubrosRes.data ?? []) as Categoria[])}
              masVendidos={masVendidos}
              fotosCategoria={fotosCategoria}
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
