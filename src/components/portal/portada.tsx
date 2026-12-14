import { WHATSAPP } from '@/lib/contacto'
import { linkWhatsApp } from '@/lib/format'
import { Destello, Monograma, Wordmark } from '@/components/marca'
import { VITRINA } from '@/lib/vitrina'
import { VitrinaEnvases } from '@/components/portal/vitrina-envases'

/**
 * Las piezas de la portada que no dependen del carrito: el banner (con el
 * paso a paso del pedido como pie), el aviso para compras grandes y el pie.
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

      {/* El paso a paso es el pie del banner, no una tira aparte: así la
          portada termina en un solo corte y el menú de líneas, que aparece
          al pasarla, no se mezcla con sus letras. */}
      <PasosPedido desde={despues + 400} />
    </section>
  )
}

const CAMION =
  'M3 6h11v10H3zM14 9h4l3 3v4h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z'

/** Lo que va pasando en la franja de arriba, en orden. */
const AVISOS_ENVIO = [
  'Envíos a todo el país',
  'Desde $50.000, te cubrimos hasta $6.000',
  'Desde $100.000, te cubrimos hasta $10.000',
  'Despachamos el día hábil siguiente a la acreditación del pago',
]

/**
 * La franja de arriba de todo, como el aviso de envío de las tiendas: un texto
 * que corre sin parar. El envío es lo que más hay que contar, porque la
 * mayoría de los clientes no está cerca. Al pasar el mouse se frena, para
 * poder leerlo.
 */
export function BarraEnvios() {
  const tira = (copia: boolean) => (
    <span aria-hidden={copia || undefined} className="flex shrink-0 items-center">
      {AVISOS_ENVIO.map((t, i) => (
        <span key={t} className="flex items-center">
          {i === 0 ? (
            <svg
              viewBox="0 0 24 24"
              width={16}
              height={16}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="mx-4 shrink-0 text-oro"
              aria-hidden
            >
              <path d={CAMION} />
            </svg>
          ) : (
            <span aria-hidden className="mx-4 text-oro">
              ✦
            </span>
          )}
          <span className={i === 0 ? 'font-medium text-oro-claro' : undefined}>{t}</span>
        </span>
      ))}
    </span>
  )

  return (
    <div className="overflow-hidden bg-tinta py-2 text-xs text-crema-hueso sm:text-sm">
      {/* Cuatro tandas: así la tira es más ancha que cualquier pantalla y,
          al correr la mitad, nunca queda un hueco. */}
      <div className="cinta flex w-max whitespace-nowrap">
        {tira(false)}
        {tira(true)}
        {tira(true)}
        {tira(true)}
      </div>
    </div>
  )
}

/**
 * El paso a paso de un pedido, de que lo armás a que sale. Es lo que más
 * preguntan, así que va en el pie del banner y no escondido al final.
 */
const PASOS_PEDIDO = [
  {
    titulo: 'Realizás tu pedido',
    texto: 'Reservamos tu solicitud y verificamos el stock',
    icono: 'M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  },
  {
    titulo: 'Acreditamos tu pago',
    texto: 'Por transferencia o en efectivo. Ahí tu pedido queda confirmado',
    icono: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11ZM3 9.5h18M7 15h4',
  },
  {
    titulo: 'Preparamos y despachamos',
    texto: 'Sale el día hábil siguiente a la acreditación',
    icono: 'M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8M7.5 5.5l9 5',
  },
  {
    titulo: 'Llega a todo el país',
    texto: 'Por Correo Argentino, a la sucursal que elijas',
    icono: CAMION,
  },
]

function PasosPedido({ desde = 0 }: { desde?: number }) {
  return (
    <div className="relative mx-3 mb-3 border-t border-oro/20 bg-black/20 px-4 pb-4 pt-5 sm:mx-5 sm:mb-5 sm:px-6 lg:px-10">
      <p
        className="entra flex items-center justify-center gap-3 text-[11px] font-medium uppercase tracking-[0.24em] text-oro-claro"
        style={retraso(desde)}
      >
        <span aria-hidden className="h-px w-8 bg-oro/40 sm:w-14" />
        Así gestionamos tu pedido
        <span aria-hidden className="h-px w-8 bg-oro/40 sm:w-14" />
      </p>

      <ol className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 lg:grid-cols-4 lg:gap-x-8">
        {PASOS_PEDIDO.map((p, i) => (
          <li
            key={p.titulo}
            className="entra relative flex flex-col items-center text-center"
            style={retraso(desde + 100 + i * 120)}
          >
            <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-oro/40 bg-oro/10 text-oro-claro">
              <svg
                viewBox="0 0 24 24"
                width={22}
                height={22}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d={p.icono} />
              </svg>
              <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-oro text-[10px] font-semibold text-tinta tabular-nums">
                {i + 1}
              </span>
            </span>
            {/* La flecha al paso siguiente, sólo cuando van los cuatro en fila. */}
            {i < PASOS_PEDIDO.length - 1 && (
              <span
                aria-hidden
                className="absolute left-[calc(50%+2.25rem)] right-[calc(-50%+2.25rem)] top-6 hidden items-center lg:flex"
              >
                <span className="h-px flex-1 bg-oro/30" />
                <span className="-ml-1 text-xs leading-none text-oro/60">›</span>
              </span>
            )}
            <span className="mt-3 block text-sm font-medium text-crema-hueso">{p.titulo}</span>
            <span className="mt-0.5 block max-w-[15rem] text-xs leading-snug text-crema/60">{p.texto}</span>
          </li>
        ))}
      </ol>

    </div>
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
