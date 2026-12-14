'use client'

import { useEffect, useRef } from 'react'
import { WHATSAPP } from '@/lib/contacto'
import { linkWhatsApp } from '@/lib/format'

/**
 * El botón de WhatsApp que acompaña todo el recorrido, abajo a la derecha.
 *
 * Cuando el pie entra en pantalla el botón no se le mete encima: sube lo mismo
 * que el pie asoma, así queda apoyado justo arriba y no tapa nada.
 *
 * Cuando el carrito está abierto, su barra ocupa el pie de la pantalla y
 * taparía el botón de pedir: ahí el botón sube. Se resuelve con `:has()` en
 * CSS para no tener que pasarle el estado del carrito desde otra rama.
 */
export function WhatsAppFlotante() {
  const link = linkWhatsApp(WHATSAPP, 'Hola! Tengo una consulta.')
  const ref = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const boton = ref.current
    if (!boton) return
    let cuadro = 0
    const ubicar = () => {
      cuadro = 0
      const pie = document.querySelector<HTMLElement>('[data-pie]')
      const asoma = pie ? Math.max(0, window.innerHeight - pie.getBoundingClientRect().top) : 0
      boton.style.transform = asoma > 0 ? `translateY(-${asoma}px)` : ''
    }
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(ubicar)
    }
    ubicar()
    window.addEventListener('scroll', pedir, { passive: true })
    window.addEventListener('resize', pedir)
    return () => {
      window.removeEventListener('scroll', pedir)
      window.removeEventListener('resize', pedir)
      if (cuadro) cancelAnimationFrame(cuadro)
    }
  }, [])

  if (!link) return null

  return (
    <a
      ref={ref}
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escribinos por WhatsApp"
      title="Escribinos por WhatsApp"
      className="fixed bottom-5 right-5 z-40 [body:has([data-carrito])_&]:bottom-28"
    >
      {/* El hover agranda el círculo de adentro: el `transform` del enlace
          queda libre para correrlo arriba del pie. */}
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25d366] text-white shadow-[0_8px_24px_rgba(0,0,0,0.25)] transition hover:scale-105">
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
      </span>
    </a>
  )
}
