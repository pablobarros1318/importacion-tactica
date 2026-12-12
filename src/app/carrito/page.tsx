import { redirect } from 'next/navigation'
import { getPerfil } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { CabeceraPublica } from '@/components/portal/cabecera-publica'
import { Carrito } from '@/components/portal/carrito'
import { PieTienda, WhatsAppFlotante } from '@/components/portal/portada'
import { normalizarCategorias } from '@/lib/categorias'
import { agruparFotosCategoria, type Categoria, type Producto } from '@/lib/vidriera'

export const metadata = { title: 'Carrito · Importación Táctica' }

/** El carrito de quien todavía no entró. Con sesión, es el del portal. */
export default async function CarritoPublico() {
  const perfil = await getPerfil()
  if (perfil) redirect(perfil.rol === 'admin' ? '/panel' : '/portal/carrito')

  const supabase = await createClient()
  const [catRes, rubrosRes, fotosCatRes] = await Promise.all([
    supabase.from('v_vidriera').select('*'),
    supabase
      .from('v_categorias_publicas')
      .select('id, padre_id, slug, nombre, nivel, orden, productos')
      .order('orden'),
    supabase.from('imagenes_categoria').select('categoria_id, path').order('orden'),
  ])
  // Sin catálogo no se puede decir "tu carrito está vacío": sería mentira.
  if (catRes.error) throw new Error(`[carrito] ${catRes.error.message}`)

  return (
    <div className="marca min-h-dvh">
      <CabeceraPublica />
      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <h1 className="titulo text-3xl text-tinta">Tu carrito</h1>
          <Carrito
            productos={(catRes.data ?? []) as Producto[]}
            categorias={normalizarCategorias((rubrosRes.data ?? []) as Categoria[])}
            fotosCategoria={agruparFotosCategoria(fotosCatRes.data)}
            publico
          />
        </div>
      </main>
      <WhatsAppFlotante />
      <PieTienda />
    </div>
  )
}
