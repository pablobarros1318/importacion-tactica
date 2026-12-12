import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Carrito } from '@/components/portal/carrito'
import { normalizarCategorias } from '@/lib/categorias'
import { agruparFotosCategoria, type Categoria, type Producto } from '@/lib/vidriera'

export const metadata = { title: 'Carrito · Importación Táctica' }

export default async function PortalCarrito() {
  await requireCliente()
  const supabase = await createClient()

  // Se puede llegar directo desde el login, sin pasar por el catálogo.
  await supabase.rpc('fn_asegurar_cliente')

  const [catRes, rubrosRes, misDatos, miFicha, fotosCatRes] = await Promise.all([
    supabase.from('v_vidriera').select('*'),
    supabase
      .from('v_categorias_publicas')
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
    supabase.from('imagenes_categoria').select('categoria_id, path').order('orden'),
  ])
  // Sin catálogo no se puede decir "tu carrito está vacío": sería mentira.
  if (catRes.error) throw new Error(`[carrito] ${catRes.error.message}`)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="titulo text-3xl text-tinta">Tu carrito</h1>
      <Carrito
        productos={(catRes.data ?? []) as Producto[]}
        categorias={normalizarCategorias((rubrosRes.data ?? []) as Categoria[])}
        fotosCategoria={agruparFotosCategoria(fotosCatRes.data)}
        domicilioGuardado={misDatos.data ? { ...misDatos.data, ...(miFicha.data ?? {}) } : null}
      />
    </div>
  )
}
