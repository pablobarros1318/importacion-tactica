import { WHATSAPP } from '@/lib/contacto'
import { linkWhatsApp } from '@/lib/format'
import { Destello, Monograma, Wordmark } from '@/components/marca'
import { VITRINA } from '@/lib/vitrina'
import { VitrinaEnvases } from '@/components/portal/vitrina-envases'

/**
 * Las piezas de la portada que no dependen del carrito: el banner (con los
 * beneficios como pie), el aviso para compras grandes y el pie.
 *
 * Las usan las dos vidrieras —la abierta y la del cliente con cuenta— para que
 * se vean igual. Lo único que cambia entre una y otra es el título del banner
 * y lo que dice el pie al final.
 */

/** El retraso de una pieza de la entrada animada (ver `.entra` en globals.css). */
const retraso = (ms: number) => ({ '--d': `${ms}ms` }) as React.CSSProperties

export function Banner({
  titulo,
  bajada,
}: {
  /**
   * Lo que va entre **dobles asteriscos** baja de línea, grande y en dorado.
   * Una barra `|` marca dónde cortar el renglón en el resto del título.
   */
  titulo: string
  bajada: string
}) {
  // El título en tramos: los pares son texto común y los impares, el
  // destacado. Cada palabra entra por separado, como si se fuera escribiendo.
  const tramos = titulo.split(/\*\*(.+?)\*\*/g)
  const limpio = tramos.join('').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim()
  let n = 0
  const palabra = (p: string, destacada: boolean) => {
    const i = n++
    return (
      <span key={i} aria-hidden>
        <span
          className={[
            'entra inline-block',
            destacada
              ? 'bg-gradient-to-r from-oro via-oro-claro to-oro bg-clip-text pb-2 pr-1 italic text-transparent'
              : '',
          ].join(' ')}
          style={retraso(150 + i * 90)}
        >
          {p}
        </span>{' '}
      </span>
    )
  }
  const lineas = tramos.flatMap((t, k) =>
    k % 2 === 1
      ? [
          // En un solo renglón: partido, el destacado pierde fuerza.
          <span
            key={k}
            className="block whitespace-nowrap text-[2.6rem] leading-[1.05] sm:text-6xl lg:text-7xl"
          >
            {t.trim().split(/\s+/).map((p) => palabra(p, true))}
          </span>,
        ]
      : // El resto, cortado donde dice `|`. En pantallas anchas cada renglón
        // va entero; en el celular puede partirse si no entra.
        t
          .split('|')
          .filter((r) => r.trim())
          .map((r, j) => (
            <span key={`${k}-${j}`} className="block md:whitespace-nowrap">
              {r.trim().split(/\s+/).map((p) => palabra(p, false))}
            </span>
          )),
  )
  const despues = 250 + n * 90

  return (
    // De borde a borde, como el banner de las tiendas: los márgenes negativos
    // le devuelven el relleno que `main` le pone al resto de la página, y el
    // margen de arriba lo pega al encabezado. El marco dorado doble es el de
    // los posteos; el fondo (degradé, grano y filetes) está en globals.css.
    <section
      data-portada
      className="fondo-portada relative -mx-4 -mt-8 overflow-hidden text-crema-hueso sm:-mx-6 sm:-mt-10 lg:-mx-10"
    >
      {/* El marco dorado doble. */}
      <div aria-hidden className="pointer-events-none absolute inset-3 border border-oro/30 sm:inset-5" />
      <div aria-hidden className="pointer-events-none absolute inset-[18px] border border-oro/10 sm:inset-[26px]" />
      <div className="relative grid items-center gap-10 px-8 pb-10 pt-12 sm:px-10 sm:pt-16 md:grid-cols-[1fr_1.2fr] md:gap-16 lg:gap-24 lg:pb-14 lg:pl-14 lg:pr-10 xl:gap-32 xl:pl-20 2xl:gap-40">
        <div>
          <p className="entra flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.28em] text-oro-claro sm:text-base">
            <Destello size={16} className="shrink-0 text-oro" />
            Hacemos que tu marca brille
          </p>
          <h1 aria-label={limpio} className="titulo mt-5 text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
            {lineas}
          </h1>

          <div className="entra mt-5 max-w-md" style={retraso(despues)}>
            <div className="filete">
              <Destello size={12} />
            </div>
          </div>

          <p
            className="entra mt-5 max-w-lg text-base leading-relaxed text-crema/75 sm:text-lg"
            style={retraso(despues + 120)}
          >
            {bajada}
          </p>
          <a
            href="#productos"
            className="entra mt-8 inline-flex items-center gap-2 rounded-full bg-oro px-7 py-3.5 text-sm font-medium text-tinta transition hover:bg-oro-claro"
            style={retraso(despues + 250)}
          >
            VER CATÁLOGO COMPLETO
            <span aria-hidden>→</span>
          </a>
        </div>

        {/* La vitrina: envases desfilando despacio. Es ambientación, no un
            menú: la invitación a entrar es el botón de la izquierda. */}
        <div className="entra-costado" style={retraso(300)}>
          <VitrinaEnvases envases={VITRINA} />
        </div>
      </div>

      {/* Los beneficios son el pie del banner, no una tira aparte: así la
          portada termina en un solo corte y el menú de líneas, que aparece
          al pasarla, no se mezcla con sus letras. */}
      <Beneficios desde={despues + 400} />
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
    titulo: 'Stock disponible',
    texto: 'Listo para potenciar tu marca desde hoy',
    icono: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  },
  {
    titulo: 'Te atendemos por whatsapp',
    texto: 'Atención personalizada para llevar tu marca al siguiente nivel',
    icono: 'M3.5 20.5l1.3-3.9A8.5 8.5 0 1 1 8 19.6l-4.5.9Z',
  },
]

function Beneficios({ desde = 0 }: { desde?: number }) {
  return (
    <ul className="relative mx-3 mb-3 grid grid-cols-2 border-t border-oro/20 bg-black/20 px-2 sm:mx-5 sm:mb-5 sm:px-4 lg:grid-cols-4 lg:px-8">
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
