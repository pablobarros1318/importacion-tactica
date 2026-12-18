'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'

/**
 * El aviso de cookies: una tarjetita abajo a la izquierda, que se cierra y no
 * vuelve a aparecer.
 *
 * Va a la izquierda porque a la derecha está el botón de WhatsApp. En el
 * celular ocupa el ancho pero le deja lugar al botón.
 *
 * Usamos sólo lo necesario para que la tienda funcione (la sesión y el
 * carrito), nada de publicidad ni seguimiento: por eso es un aviso y no un
 * formulario de consentimiento con opciones.
 *
 * En el panel no se muestra: ahí entra sólo el equipo.
 */

const CLAVE = 'it.aviso-cookies'
const oyentes = new Set<() => void>()

/** Cerrado en esta pestaña aunque no se haya podido guardar. */
let cerrado = false

function leer(): boolean {
  try {
    return window.localStorage.getItem(CLAVE) === '1'
  } catch {
    // Con el almacenamiento bloqueado no se puede recordar: no se insiste.
    return true
  }
}

function suscribir(avisar: () => void) {
  oyentes.add(avisar)
  window.addEventListener('storage', avisar)
  return () => {
    oyentes.delete(avisar)
    window.removeEventListener('storage', avisar)
  }
}

function aceptar() {
  try {
    window.localStorage.setItem(CLAVE, '1')
  } catch {
    // Sin permiso para guardar: se cierra igual, hasta la próxima visita.
  }
  cerrado = true
  oyentes.forEach((o) => o())
}

export function AvisoCookies() {
  // En el servidor cuenta como visto: así no parpadea al hidratar.
  const visto = useSyncExternalStore(suscribir, () => cerrado || leer(), () => true)
  const ruta = usePathname()

  if (visto || ruta.startsWith('/panel')) return null

  return (
    <div
      role="region"
      aria-label="Aviso de cookies"
      className="fixed bottom-4 left-3 right-[5.25rem] z-40 sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-sm [body:has([data-carrito])_&]:bottom-28"
    >
      <div className="flex items-start gap-3 rounded-xl border border-arena bg-crema-hueso/95 p-3.5 text-[13px] leading-snug text-tinta-suave shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop-blur">
        <p>
          Usamos cookies para mantener tu sesión y guardar tu carrito. Al seguir navegando, las
          aceptás.
        </p>
        <button
          type="button"
          onClick={aceptar}
          className="shrink-0 rounded-full bg-tinta px-3 py-1.5 text-xs font-medium text-crema-hueso transition hover:bg-tinta/85"
        >
          Entendido
        </button>
      </div>
    </div>
  )
}
