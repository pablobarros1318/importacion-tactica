import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import {
  CatalogoCarrito,
  type Producto,
  type Categoria,
} from '@/components/portal/catalogo-carrito'
import { ordenarPor } from '@/lib/orden'
import { normalizarCategorias } from '@/lib/categorias'
import {
  Banner,
  Beneficios,
  fotosDePortada,
} from '@/components/portal/portada'

export const metadata = { title: 'Catálogo · Importación Táctica' }

export default async function PortalCatalogo() {
  await requireCliente()
  const supabase = await createClient()

  // Crea o engancha la ficha de cliente en el primer ingreso
  await supabase.rpc('fn_asegurar_cliente')

  // La misma vista que la portada abierta: una sola fuente de verdad, y de paso
  // la cantidad exacta de stock tampoco viaja al navegador del cliente.
  const [catRes, rubrosRes, misDatos, miFicha] = await Promise.all([
    supabase.from('v_vidriera').select('*').order('producto'),
    supabase.from('v_categorias_publicas')
      .select('id, padre_id, slug, nombre, nivel, orden, productos')
      .order('orden'),
    supabase
      .from('v_mis_datos')
      .select('direccion, ciudad, provincia, codigo_postal')
      .maybeSingle<{
        direccion: string | null
        ciudad: string | null
        provincia: string | null
        codigo_postal: string | null
      }>(),
    supabase
      .from('v_mi_ficha')
      .select('sucursal_correo')
      .maybeSingle<{ sucursal_correo: string | null }>(),
  ])

  if (catRes.error) console.error('[portal]', catRes.error.message)
  const productos = ordenarPor(
    (catRes.data ?? []) as Producto[],
    (p) => p.categoria_orden,
    (p) => p.producto,
    (p) => p.sku,
  )

  return (
    <div className="space-y-10">
      <Banner
        fotos={fotosDePortada(productos)}
        titulo="Todo para tu marca, en un solo pedido"
        bajada="Envases, decants e insumos. Los precios bajan por cantidad: cuanto más llevás, menos te sale cada uno."
        secundario={{ href: '/portal/mis-pedidos', texto: 'Mis pedidos' }}
      />
      <Beneficios />

      {productos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
          Todavía no hay productos publicados.
        </p>
      ) : (
        <CatalogoCarrito
          productos={productos}
          categorias={normalizarCategorias((rubrosRes.data ?? []) as Categoria[])}
          domicilioGuardado={
            misDatos.data ? { ...misDatos.data, ...(miFicha.data ?? {}) } : null
          }
        />
      )}
    </div>
  )
}
