import Link from 'next/link'
import { getPerfil } from '@/lib/auth'
import { Monograma, Wordmark } from '@/components/marca'
import { HORARIOS, MEDIOS_DE_PAGO, WHATSAPP } from '@/lib/contacto'
import { linkWhatsApp } from '@/lib/format'
import { CabeceraPublica } from '@/components/portal/cabecera-publica'
import { PieTienda, WhatsAppFlotante } from '@/components/portal/portada'

export const metadata = {
  title: 'Preguntas frecuentes · Importación Táctica',
  alternates: { canonical: '/preguntas-frecuentes' },
}

/**
 * Las preguntas que más se repiten. Para sumar una, agregarla a la lista: cada
 * una se abre y se cierra sola, sin JavaScript.
 */
const PREGUNTAS: { pregunta: string; respuesta: React.ReactNode }[] = [
  {
    pregunta: '¿Cómo hago un pedido?',
    respuesta:
      'Armá el carrito con lo que necesitás y confirmá el pedido desde la web. Después te escribimos por WhatsApp para coordinar el pago y la entrega.',
  },
  {
    pregunta: '¿Qué medios de pago aceptan?',
    respuesta: `Por ahora: ${MEDIOS_DE_PAGO.join(' y ').toLowerCase()}.`,
  },
  {
    pregunta: '¿Hacen envíos?',
    respuesta: 'Sí, enviamos a todo el país. El despacho lo coordinamos por WhatsApp una vez confirmado el pedido.',
  },
  {
    pregunta: '¿En qué horario atienden?',
    respuesta: (
      <ul className="space-y-1">
        {HORARIOS.map((h) => (
          <li key={h.dias}>
            <span className="text-tinta">{h.dias}:</span> {h.horas}
          </li>
        ))}
      </ul>
    ),
  },
]

export default async function PreguntasFrecuentes() {
  const perfil = await getPerfil()
  const whatsapp = linkWhatsApp(WHATSAPP, 'Hola! Tengo una consulta.')

  return (
    <div className="marca min-h-dvh">
      {/* Con sesión no se ofrece "Entrar / Crear cuenta": el logo lleva de vuelta a su tienda. */}
      {perfil ? (
        <header className="border-b border-arena bg-crema/90">
          <div className="flex h-16 items-center px-4 sm:px-6 lg:px-10">
            <Link
              href={perfil.rol === 'admin' ? '/panel' : '/portal'}
              className="flex items-center gap-2.5"
            >
              <Monograma className="h-12 w-12" />
              <Wordmark size="sm" className="hidden text-[15px]! text-tinta sm:inline" />
            </Link>
          </div>
        </header>
      ) : (
        <CabeceraPublica />
      )}
      <main className="px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
        <div className="mx-auto max-w-3xl">
          <h1 className="titulo text-3xl text-tinta sm:text-4xl">Preguntas frecuentes</h1>

          <div className="mt-8 divide-y divide-arena border-y border-arena">
            {PREGUNTAS.map((p) => (
              <details key={p.pregunta} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base text-tinta">
                  {p.pregunta}
                  <span
                    aria-hidden
                    className="text-xl leading-none text-oro-oscuro transition group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <div className="mt-3 text-sm leading-relaxed text-tinta-suave">{p.respuesta}</div>
              </details>
            ))}
          </div>

          {whatsapp && (
            <p className="mt-8 text-sm text-tinta-suave">
              ¿No encontrás lo que buscás?{' '}
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="text-tinta underline decoration-oro underline-offset-4"
              >
                Escribinos por WhatsApp
              </a>
            </p>
          )}
        </div>
      </main>
      <WhatsAppFlotante />
      <PieTienda />
    </div>
  )
}
