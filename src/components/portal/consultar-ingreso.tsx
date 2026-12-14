import { WHATSAPP } from '@/lib/contacto'
import { linkWhatsApp } from '@/lib/format'

/**
 * Lo que va en lugar de "Agregar" cuando no hay stock: lo que falta no se
 * puede pedir, pero sí preguntar cuándo entra. Abre WhatsApp con el mensaje
 * ya escrito, nombrando el producto y su código para que no haya que
 * adivinar cuál es.
 */
export function ConsultarIngreso({
  nombre,
  sku,
  className = '',
}: {
  nombre: string
  sku: string
  className?: string
}) {
  const link = linkWhatsApp(
    WHATSAPP,
    `Hola! Quería saber cuándo les ingresa ${nombre} (${sku}).`,
  )
  if (!link) return null

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className={[
        'inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#25d366] px-3 py-2 text-sm font-medium text-[#128c4a] transition hover:bg-[#25d366] hover:text-white',
        className,
      ].join(' ')}
    >
      <svg
        viewBox="0 0 24 24"
        width={16}
        height={16}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="shrink-0"
      >
        <path d="M3.5 20.5l1.3-3.9A8.5 8.5 0 1 1 8 19.6l-4.5.9Z" />
        <path d="M9 8.5c0 3.6 2.9 6.5 6.5 6.5l1-1.6-2-1-1 .8a4.2 4.2 0 0 1-2.2-2.2l.8-1-1-2L9 8.5Z" />
      </svg>
      Consultar ingreso
    </a>
  )
}
