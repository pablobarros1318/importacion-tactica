import Link from 'next/link'
import { requireCliente } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { salir } from '@/app/(auth)/actions'
import { Monograma, Wordmark } from '@/components/marca'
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
      <BarraEnvios />
      <header className="sticky top-0 z-30 border-b border-arena bg-crema/90 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
          <Link href="/portal" className="flex items-center gap-2.5">
            <Monograma size={38} />
            <span className="hidden flex-col leading-none sm:flex">
              <Wordmark size="sm" className="text-tinta" />
              <span className="mt-1 text-[10px] tracking-wide text-tinta-suave">
                Decants y accesorios
              </span>
            </span>
          </Link>

          <nav className="ml-auto flex items-center gap-0.5 sm:gap-1">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="rounded-full px-2.5 py-1.5 text-sm whitespace-nowrap text-tinta-suave transition hover:bg-crema-hueso hover:text-tinta sm:px-3"
              >
                <span className="sm:hidden">{n.corto}</span>
                <span className="hidden sm:inline">{n.largo}</span>
              </Link>
            ))}
            <form action={salir}>
              <button
                type="submit"
                className="rounded-full px-2.5 py-1.5 text-sm whitespace-nowrap text-tinta-suave transition hover:bg-crema-hueso hover:text-tinta sm:px-3"
              >
                Salir
              </button>
            </form>
          </nav>
        </div>
      </header>

      <main className="px-4 py-8 sm:px-6 sm:py-10 lg:px-10">{children}</main>

      <WhatsAppFlotante />

      <PieTienda>
        <span>Hola, {perfil.nombre}. Cualquier duda, escribinos y te respondemos.</span>
      </PieTienda>
    </div>
  )
}
