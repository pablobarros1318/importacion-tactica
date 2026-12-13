import { WHATSAPP } from '@/lib/contacto'
import { urlDeFoto } from '@/lib/imagenes'
import { linkWhatsApp } from '@/lib/format'
import { precioSegunGrupo } from '@/lib/grupos-precio'
import type { Producto } from '@/lib/vidriera'
import { Destello, Monograma, Wordmark } from '@/components/marca'
import { CarruselDestacados } from '@/components/portal/carrusel-destacados'

/**
 * Las piezas de la portada que no dependen del carrito: el banner (con los
 * beneficios como pie), el aviso para compras grandes y el pie.
 *
 * Las usan las dos vidrieras —la abierta y la del cliente con cuenta— para que
 * se vean igual. Lo único que cambia entre una y otra es el título del banner
 * y lo que dice el pie al final.
 */

/** Una tarjeta del carrusel de la portada. */
export type Destacado = {
  /** Única entre las tarjetas del carrusel. */
  clave: string
  /** A dónde lleva: `#variante-<id>` abre la ficha justo en esa variante. */
  ancla: string
  nombre: string
  foto: string
  /** Lo que sale cada uno pidiendo el mínimo, el mismo número que la tarjeta. */
  precio: number
  /** "Más vendido" si salió del ranking; "Destacado" si todavía no hay. */
  etiqueta: string
}

/** Cuántas tarjetas pasan por el carrusel de la portada. */
const EN_CARRUSEL = 6

/** El precio de arranque de una variante: el del mínimo, o el del paquete más chico. */
function arranque(v: Producto): number {
  return (v.presentaciones ?? []).length > 0
    ? Number(v.presentaciones?.[0]?.precio ?? 0)
    : precioSegunGrupo(v, Number(v.minimo_compra ?? 1))
}

/**
 * Las tarjetas del carrusel de la portada.
 *
 * Primero las VARIANTES más vendidas (`v_mas_vendidos`, que ya viene
 * completada con las marcadas a mano como destacadas en el panel), en su
 * orden, cada una con su foto puntual: el 10 ml negro, no "Linea Básicos".
 *
 * Si la lista viene vacía —la vista todavía no existe, o no hay ventas ni
 * marcadas— se cae a un producto por tarjeta, los que tienen foto y stock,
 * para que la portada nunca quede sin nada que mostrar.
 */
export function destacadosDePortada(
  productos: Producto[],
  masVendidos: number[] = [],
): Destacado[] {
  const ranking = masVendidos
    .map((id) => productos.find((p) => Number(p.variante_id) === id))
    .filter((v): v is Producto => !!v && !!urlDeFoto(v.foto))

  if (ranking.length > 0) {
    return ranking.slice(0, EN_CARRUSEL).map((v) => ({
      clave: `v${v.variante_id}`,
      ancla: `#variante-${v.variante_id}`,
      nombre: v.nombre_corto ?? v.producto,
      foto: urlDeFoto(v.foto) ?? '',
      precio: arranque(v),
      etiqueta: 'Más vendido',
    }))
  }

  const ids = [
    ...new Set(
      [...productos]
        .filter((p) => urlDeFoto(p.foto))
        .sort((a, b) => Number(b.hay_stock) - Number(a.hay_stock))
        .map((p) => Number(p.producto_id)),
    ),
  ]
  return ids.slice(0, EN_CARRUSEL).map((id) => {
    const variantes = productos.filter((v) => Number(v.producto_id) === id)
    const portada =
      variantes.find((v) => v.hay_stock && urlDeFoto(v.foto)) ??
      variantes.find((v) => urlDeFoto(v.foto)) ??
      variantes[0]
    return {
      clave: `p${id}`,
      ancla: `#producto-${id}`,
      nombre: portada.producto,
      foto: urlDeFoto(portada.foto) ?? '',
      // "desde": el más barato de sus variantes.
      precio: Math.min(...variantes.map(arranque)),
      etiqueta: 'Destacado',
    }
  })
}

/** El retraso de una pieza de la entrada animada (ver `.entra` en globals.css). */
const retraso = (ms: number) => ({ '--d': `${ms}ms` }) as React.CSSProperties

export function Banner({
  destacados,
  titulo,
  bajada,
}: {
  destacados: Destacado[]
  titulo: string
  bajada: string
}) {
  const palabras = titulo.split(' ')
  return (
    // De borde a borde, como el banner de las tiendas: los márgenes negativos
    // le devuelven el relleno que `main` le pone al resto de la página, y el
    // margen de arriba lo pega al encabezado.
    <section data-portada className="relative -mx-4 -mt-8 overflow-hidden bg-tinta text-crema-hueso sm:-mx-6 sm:-mt-10 lg:-mx-10">
      {/* El brillo dorado de fondo: da profundidad sin otra foto que cargar. */}
      <div
        aria-hidden
        className="brilla pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-oro/20 blur-3xl"
      />
      <div
        aria-hidden
        className="brilla pointer-events-none absolute -bottom-32 right-10 h-72 w-72 rounded-full bg-oro-claro/10 blur-3xl"
        style={retraso(400)}
      />

      <div className="relative grid items-center gap-10 px-4 pt-6 pb-12 sm:px-6 sm:pt-8 sm:pb-16 md:grid-cols-[1.2fr_1fr] lg:px-10 lg:pt-12 lg:pb-24 xl:gap-20">
        <div>
          <p className="entra flex items-center gap-2 text-[11px] uppercase tracking-[0.24em] text-oro-claro">
            <Destello size={10} className="text-oro" />
            Hacemos que tu marca brille
          </p>
          <h1
            aria-label={titulo}
            className="titulo mt-4 text-4xl leading-[1.05] sm:text-5xl lg:text-6xl xl:text-7xl"
          >
            {/* Palabra por palabra, como si se fuera escribiendo. */}
            {palabras.map((p, i) => (
              <span key={i} aria-hidden>
                <span className="entra inline-block" style={retraso(150 + i * 90)}>
                  {p}
                </span>{' '}
              </span>
            ))}
          </h1>
          <p
            className="entra mt-5 max-w-lg text-sm leading-relaxed text-crema/75 sm:text-base"
            style={retraso(250 + palabras.length * 90)}
          >
            {bajada}
          </p>
          <a
            href="#productos"
            className="entra mt-8 inline-flex items-center gap-2 rounded-full bg-oro px-7 py-3.5 text-sm font-medium text-tinta transition hover:bg-oro-claro"
            style={retraso(400 + palabras.length * 90)}
          >
            Catálogo completo
            <span aria-hidden>→</span>
          </a>
        </div>

        {destacados.length > 0 ? (
          <div className="entra-costado" style={retraso(300)}>
            <CarruselDestacados items={destacados} />
          </div>
        ) : (
          <div className="entra-costado hidden justify-center md:flex" style={retraso(300)}>
            <Monograma className="h-56 w-56 opacity-90" />
          </div>
        )}
      </div>

      {/* Los beneficios son el pie del banner, no una tira aparte: así la
          portada termina en un solo corte y el menú de líneas, que aparece
          al pasarla, no se mezcla con sus letras. */}
      <Beneficios desde={600 + palabras.length * 90} />
    </section>
  )
}

const CAMION =
  'M3 6h11v10H3zM14 9h4l3 3v4h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z'

/**
 * La franja de arriba de todo, como el aviso de envío de las tiendas. El envío
 * es lo que más hay que contar: la mayoría de los clientes no está cerca.
 */
export function BarraEnvios() {
  return (
    <div className="bg-tinta px-4 py-2 text-center text-xs text-crema-hueso sm:text-sm">
      <span className="inline-flex items-center gap-2">
        <svg
          viewBox="0 0 24 24"
          width={16}
          height={16}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-oro"
          aria-hidden
        >
          <path d={CAMION} />
        </svg>
        <span>
          <strong className="font-medium text-oro-claro">Envíos a todo el país</strong>
          <span className="hidden sm:inline"> · Armá tu pedido y te lo despachamos a donde estés</span>
        </span>
      </span>
    </div>
  )
}

const BENEFICIOS = [
  {
    titulo: 'Envíos a todo el país',
    texto: 'Te lo despachamos por correo a donde estés',
    icono: CAMION,
  },
  {
    titulo: 'Precio por cantidad',
    texto: 'Cuanto más llevás, menos te sale cada uno',
    icono: 'M7 7h.01M3 11.6V4a1 1 0 0 1 1-1h7.6a1 1 0 0 1 .7.3l8.4 8.4a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0l-8.4-8.4a1 1 0 0 1-.3-.7Z',
  },
  {
    titulo: 'Te atendemos por WhatsApp',
    texto: 'Consultas, pago y envío, todo por chat',
    icono: 'M3.5 20.5l1.3-3.9A8.5 8.5 0 1 1 8 19.6l-4.5.9Z',
  },
  {
    titulo: '¿No hay? Se encarga',
    texto: 'Lo pedís igual y te avisamos cuando llega',
    icono: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  },
]

function Beneficios({ desde = 0 }: { desde?: number }) {
  return (
    <ul className="relative grid grid-cols-2 border-t border-crema/10 bg-black/20 px-2 sm:px-4 lg:grid-cols-4 lg:px-8">
      {BENEFICIOS.map((b, i) => (
        <li
          key={b.titulo}
          className="entra flex items-start gap-3 px-2 py-4 sm:px-3 sm:py-5"
          style={retraso(desde + i * 100)}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-oro/40 bg-oro/10 text-oro-claro">
            <svg
              viewBox="0 0 24 24"
              width={20}
              height={20}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d={b.icono} />
            </svg>
          </span>
          <span>
            <span className="block text-sm font-medium text-crema-hueso">{b.titulo}</span>
            <span className="mt-0.5 block text-xs leading-snug text-crema/60">{b.texto}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * El botón de WhatsApp que acompaña todo el recorrido, abajo a la derecha.
 *
 * Cuando el carrito está abierto, su barra ocupa el pie de la pantalla y
 * taparía el botón de pedir: ahí el botón sube. Se resuelve con `:has()` en
 * CSS para no tener que pasarle el estado del carrito desde otra rama.
 */
export function WhatsAppFlotante() {
  const link = linkWhatsApp(WHATSAPP, 'Hola! Tengo una consulta.')
  if (!link) return null

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escribinos por WhatsApp"
      title="Escribinos por WhatsApp"
      className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25d366] text-white shadow-[0_8px_24px_rgba(0,0,0,0.25)] transition hover:scale-105 [body:has([data-carrito])_&]:bottom-28"
    >
      <svg
        viewBox="0 0 24 24"
        width={28}
        height={28}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3.5 20.5l1.3-3.9A8.5 8.5 0 1 1 8 19.6l-4.5.9Z" />
        <path d="M9 8.5c0 3.6 2.9 6.5 6.5 6.5l1-1.6-2-1-1 .8a4.2 4.2 0 0 1-2.2-2.2l.8-1-1-2L9 8.5Z" />
      </svg>
    </a>
  )
}

const PASOS = [
  'Armá el carrito con lo que necesitás',
  'Confirmás el pedido desde la web',
  'Te escribimos para coordinar pago y entrega',
]

export function PieTienda({ children }: { children?: React.ReactNode }) {
  const whatsapp = linkWhatsApp(WHATSAPP)

  return (
    <footer className="mt-16 bg-tinta text-crema/80">
      <div className="grid gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:px-10 lg:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <Monograma size={44} />
            <Wordmark size="sm" className="text-crema-hueso" />
          </div>
          <p className="mt-4 max-w-xs text-sm leading-relaxed">
            Frascos atomizadores, decants e insumos para que tu marca salga a la
            calle prolija.
          </p>
        </div>

        <div>
          <h2 className="text-[11px] font-medium uppercase tracking-[0.18em] text-oro-claro">
            Cómo comprar
          </h2>
          <ol className="mt-3 space-y-2 text-sm">
            {PASOS.map((p, i) => (
              <li key={p} className="flex gap-2">
                <span className="text-oro tabular-nums">{i + 1}.</span>
                {p}
              </li>
            ))}
          </ol>
        </div>

        <div>
          <h2 className="text-[11px] font-medium uppercase tracking-[0.18em] text-oro-claro">
            Envíos
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>Enviamos a todo el país</li>
            <li>Coordinamos el despacho por WhatsApp</li>
            {whatsapp && (
              <li>
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-oro underline-offset-4 hover:text-crema-hueso"
                >
                  Escribinos por WhatsApp
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-crema/10">
        <div className="flex flex-col items-center gap-2 px-4 py-5 text-center text-xs text-crema/60 sm:flex-row sm:justify-between sm:px-6 sm:text-left lg:px-10">
          <span>© {new Date().getFullYear()} Importación Táctica</span>
          {children}
        </div>
      </div>
    </footer>
  )
}
