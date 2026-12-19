import Link from 'next/link'
import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { salir } from '@/app/(auth)/actions'
import { Monograma, Wordmark } from '@/components/marca'
import { BotonCarrito } from '@/components/portal/boton-carrito'
import { BarraEnvios, PieTienda, WhatsAppFlotante } from '@/components/portal/portada'

// En el celular los rótulos van cortos: con "Mis pedidos" y "Mis datos"
// completos, la barra se parte en dos renglones y el encabezado queda torcido.
const NAV = [
  { href: '/portal', corto: 'Catálogo', largo: 'Catálogo' },
  { href: '/portal/mis-pedidos', corto: 'Pedidos', largo: 'Mis pedidos' },
  { href: '/portal/mis-datos', corto: 'Datos', largo: 'Mis datos' },
]

// Sólo para quien tiene (o tuvo, y le queda algo) cuenta corriente.
const CUENTA = { href: '/portal/mi-cuenta', corto: 'Cuenta', largo: 'Mi cuenta' }

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const perfil = await requireCliente()
  const supabase = await createClient()
  const { data: cuenta } = await supabase.from('v_mi_cuenta').select('saldo').maybeSingle()
  const nav = cuenta ? [NAV[0], NAV[1], CUENTA, NAV[2]] : NAV

  return (
    <div className="marca min-h-dvh">
      {/* La franja de envíos y el encabezado se anclan juntos al hacer scroll.
          Cuando asoma el menú de líneas, el catálogo marca este bloque con
          `data-oscuro` y todo pasa a oscuro, para separarse de la tienda. */}
      <div data-cabecera className="group/cab sticky top-0 z-30">
        <BarraEnvios />
        <header className="border-b border-arena bg-crema/90 backdrop-blur transition-colors duration-300 group-data-[oscuro]/cab:border-white/10 group-data-[oscuro]/cab:bg-tinta/95">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
            <Link href="/portal" className="flex items-center gap-2.5">
              <Monograma className="h-12 w-12 transition-[width,height] duration-300 group-data-[oscuro]/cab:h-[38px] group-data-[oscuro]/cab:w-[38px]" />
              <span className="hidden flex-col leading-none sm:flex">
                <Wordmark
                  size="sm"
                  className="text-[15px]! text-tinta transition-[font-size,color] duration-300 group-data-[oscuro]/cab:text-[11px]! group-data-[oscuro]/cab:text-crema-hueso"
                />
                <span className="mt-1 text-[11px] uppercase tracking-[0.14em] text-tinta-suave transition-[font-size,color] duration-300 group-data-[oscuro]/cab:text-[10px] group-data-[oscuro]/cab:text-crema/60">
                  Decants y accesorios
                </span>
              </span>
            </Link>

            <nav className="ml-auto flex min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-1">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  // En el celular al catálogo se va con el logo: así entra el carrito.
                  className={`${n.href === '/portal' ? 'hidden sm:block ' : ''}rounded-full px-2 py-1.5 text-sm whitespace-nowrap text-tinta-suave transition hover:bg-crema-hueso hover:text-tinta group-data-[oscuro]/cab:text-crema/75 group-data-[oscuro]/cab:hover:bg-white/10 group-data-[oscuro]/cab:hover:text-crema-hueso sm:px-3`}
                >
                  <span className="sm:hidden">{n.corto}</span>
                  <span className="hidden sm:inline">{n.largo}</span>
                </Link>
              ))}
              <form action={salir}>
                <button
                  type="submit"
                  className="rounded-full px-2 py-1.5 text-sm whitespace-nowrap text-tinta-suave transition hover:bg-crema-hueso hover:text-tinta group-data-[oscuro]/cab:text-crema/75 group-data-[oscuro]/cab:hover:bg-white/10 group-data-[oscuro]/cab:hover:text-crema-hueso sm:px-3"
                >
                  Salir
                </button>
              </form>
            </nav>
            <BotonCarrito href="/portal/carrito" />
          </div>
        </header>
        {/* Acá asoma el menú de categorías al pasar la portada (lo pone el catálogo). */}
        <div id="menu-anclado" className="absolute inset-x-0 top-full" />
      </div>

      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">{children}</main>

      <WhatsAppFlotante />

      <PieTienda>
        <span>Hola, {perfil.nombre}. Cualquier duda, escribinos y te respondemos.</span>
      </PieTienda>
    </div>
  )
}
