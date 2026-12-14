import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Carrito } from '@/components/portal/carrito'
import { leerCatalogo } from '@/lib/catalogo-publico'

export const metadata = { title: 'Carrito · Importación Táctica' }

export default async function PortalCarrito() {
  await requireCliente()
  const supabase = await createClient()

  const misDatos = async () => {
    // Se puede llegar directo desde el login, sin pasar por el catálogo: la
    // ficha tiene que existir antes de leerla.
    await supabase.rpc('fn_asegurar_cliente')
    const [datos, ficha] = await Promise.all([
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
    return datos.data ? { ...datos.data, ...(ficha.data ?? {}) } : null
  }

  // Si el catálogo falla, que falle: vacío diría "tu carrito está vacío".
  const [{ productos, categorias, fotosCategoria, promociones }, domicilioGuardado] = await Promise.all([
    leerCatalogo(),
    misDatos(),
  ])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="titulo text-3xl text-tinta">Tu carrito</h1>
      <Carrito
        productos={productos}
        categorias={categorias}
        fotosCategoria={fotosCategoria}
        promociones={promociones}
        domicilioGuardado={domicilioGuardado}
      />
    </div>
  )
}
