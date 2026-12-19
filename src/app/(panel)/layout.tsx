import Link from 'next/link'
import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { asegurarDolarDelDia } from '@/lib/dolar'
import { requireAdmin, getSedes } from '@/lib/auth'
import { getSedeActiva } from '@/lib/sede'
import { salir } from '@/app/(auth)/actions'
import { NavPanel } from '@/components/nav-panel'
import { SedeSwitcher } from '@/components/sede-switcher'
import { Campanita } from '@/components/campanita'
import { DolarEncabezado } from '@/components/dolar-encabezado'

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [perfil, sedes, sedeActiva] = await Promise.all([
    requireAdmin(),
    getSedes(),
    getSedeActiva(),
  ])

  // Una vez por día, el primer ingreso al panel trae el dólar oficial y la
  // base revisa los márgenes (si alguno cae, aviso a la campanita). Corre
  // después de mandar la página para no demorarla. El cliente se crea acá
  // porque dentro de after() ya no se pueden leer las cookies.
  const supabase = await createClient()
  after(() => asegurarDolarDelDia(supabase))

  return (
    <div className="min-h-dvh bg-stone-50">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        {/* En el celular no entra todo en una fila: la sede y el dólar bajan a
            un segundo renglón. Si no, el encabezado era más ancho que la
            pantalla y la página entera se corría de costado. */}
        <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1 sm:flex-nowrap sm:px-6">
          <Link href="/panel" className="min-w-0 truncate font-semibold tracking-tight">
            Importación Táctica
          </Link>

          {/* El dólar va debajo de la sede: se ve en todo el panel y se pone
              rojo si se movió mucho contra el día anterior. */}
          <div className="order-last flex w-full items-center justify-between gap-2 pb-1 empty:hidden sm:order-none sm:ml-auto sm:w-auto sm:flex-col sm:items-end sm:justify-center sm:gap-0.5 sm:pb-0">
            <SedeSwitcher sedes={sedes} activa={sedeActiva?.id ?? null} />
            <DolarEncabezado />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:ml-0 sm:gap-4">
            <Campanita />
            {/* En el celular se esconde el nombre, pero nunca el botón de
                salir: el panel se usa desde el teléfono. */}
            <div className="flex items-center gap-3">
              <span className="hidden text-sm text-stone-500 sm:inline">
                {perfil.nombre}
              </span>
              <form action={salir}>
                <button
                  type="submit"
                  className="rounded-md px-2.5 py-1.5 text-sm text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
                >
                  Salir
                </button>
              </form>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8">
        <aside className="lg:w-48 lg:shrink-0">
          <NavPanel />
        </aside>
        <main className="min-w-0 flex-1 pb-16">{children}</main>
      </div>
    </div>
  )
}
