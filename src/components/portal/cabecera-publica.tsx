import Link from 'next/link'
import { Monograma, Wordmark } from '@/components/marca'
import { BotonCarrito } from '@/components/portal/boton-carrito'
import { BarraEnvios } from '@/components/portal/portada'

/** El encabezado de la tienda para quien no entró: la portada y su carrito. */
export function CabeceraPublica() {
  return (
    <div data-cabecera className="group/cab sticky top-0 z-30">
      <BarraEnvios />
      <header className="border-b border-arena bg-crema/90 backdrop-blur transition-colors duration-300 group-data-[oscuro]/cab:border-white/10 group-data-[oscuro]/cab:bg-tinta/95">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5">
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

          <nav className="ml-auto flex items-center gap-2">
            <Link
              href="/login"
              className="rounded-full px-3 py-1.5 text-sm whitespace-nowrap text-tinta-suave transition hover:bg-crema-hueso hover:text-tinta group-data-[oscuro]/cab:text-crema/75 group-data-[oscuro]/cab:hover:bg-white/10 group-data-[oscuro]/cab:hover:text-crema-hueso"
            >
              Entrar
            </Link>
            <Link
              href="/registro"
              className="rounded-full bg-tinta px-4 py-1.5 text-sm whitespace-nowrap text-crema-hueso transition hover:bg-tinta/90 group-data-[oscuro]/cab:bg-oro group-data-[oscuro]/cab:text-tinta group-data-[oscuro]/cab:hover:bg-oro-claro"
            >
              Crear cuenta
            </Link>
            <BotonCarrito href="/carrito" />
          </nav>
        </div>
      </header>
      {/* Acá asoma el menú de categorías al pasar la portada (lo pone el catálogo). */}
      <div id="menu-anclado" className="absolute inset-x-0 top-full" />
    </div>
  )
}
