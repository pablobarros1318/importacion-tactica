/**
 * El carrito, guardado en el navegador.
 *
 * Lo miran varias pantallas a la vez: el catálogo, la página del carrito y el
 * numerito del encabezado, que está en todas. Por eso vive acá y no en el
 * estado de una de ellas: cualquiera lo cambia y las demás se enteran, incluso
 * si la tienda está abierta en otra pestaña.
 *
 * Va en `localStorage` y no en la base a propósito: un carrito a medio armar no
 * es información nuestra que valga la pena guardar, y así no hay nada que
 * limpiar después. De paso sobrevive a crear la cuenta, que es justo el momento
 * en que la gente abandona si tiene que armarlo de nuevo. Se vacía recién
 * cuando el pedido quedó hecho.
 */

const CLAVE = 'it.carrito'

/**
 * Lo que hay en el carrito, por SKU: cuántos paquetes y de cuál presentación.
 * Para lo que se cuenta de a uno, `presentacionId` va en nulo y `paquetes` es
 * simplemente la cantidad.
 */
export type RenglonCarrito = { paquetes: number; presentacionId: number | null }
export type CarritoGuardado = Record<string, RenglonCarrito>

/** Siempre el mismo objeto: React compara por identidad. */
const VACIO: CarritoGuardado = {}

/** La copia en memoria. Null es "todavía no se leyó del navegador". */
let actual: CarritoGuardado | null = null
const oyentes = new Set<() => void>()

/** Puede fallar: en modo privado o con el almacenamiento bloqueado, tira. */
function almacen(): Storage | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch {
    return null
  }
}

function interpretar(crudo: string | null): CarritoGuardado {
  if (!crudo) return VACIO
  try {
    const datos = JSON.parse(crudo) as unknown
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return VACIO

    const salida: CarritoGuardado = {}
    for (const [sku, valor] of Object.entries(datos as Record<string, unknown>)) {
      // Los carritos guardados antes de que existieran las presentaciones eran
      // un número suelto. Se aceptan igual en vez de tirarlos.
      const r =
        typeof valor === 'number'
          ? { paquetes: valor, presentacionId: null }
          : (valor as RenglonCarrito | null)
      const paquetes = Number(r?.paquetes)
      if (!sku || !Number.isFinite(paquetes) || paquetes <= 0) continue
      const pres = Number(r?.presentacionId)
      salida[sku] = {
        paquetes,
        presentacionId: Number.isFinite(pres) && pres > 0 ? pres : null,
      }
    }
    return Object.keys(salida).length ? salida : VACIO
  } catch {
    return VACIO
  }
}

export function leerCarrito(): CarritoGuardado {
  if (actual === null) {
    let crudo: string | null = null
    try {
      crudo = almacen()?.getItem(CLAVE) ?? null
    } catch {
      // Sin permiso para leer: se arranca vacío.
    }
    actual = interpretar(crudo)
  }
  return actual
}

/** En el servidor no hay carrito: se dibuja vacío y se completa al hidratar. */
export function carritoDelServidor(): CarritoGuardado {
  return VACIO
}

export function cambiarCarrito(cambio: (c: CarritoGuardado) => CarritoGuardado): void {
  const nuevo = cambio(leerCarrito())
  if (nuevo === actual) return
  actual = nuevo
  try {
    const a = almacen()
    if (Object.keys(nuevo).length === 0) a?.removeItem(CLAVE)
    else a?.setItem(CLAVE, JSON.stringify(nuevo))
  } catch {
    // Si no se puede guardar, no pasa nada grave: el carrito sigue en memoria.
  }
  oyentes.forEach((avisar) => avisar())
}

export function vaciarCarrito(): void {
  cambiarCarrito(() => VACIO)
}

/** Para `useSyncExternalStore`: avisa con cada cambio, de acá o de otra pestaña. */
export function suscribirCarrito(avisar: () => void): () => void {
  const deOtraPestania = (e: StorageEvent) => {
    // `key` nula es que se borró todo el almacenamiento.
    if (e.key !== null && e.key !== CLAVE) return
    actual = null
    avisar()
  }
  oyentes.add(avisar)
  window.addEventListener('storage', deOtraPestania)
  return () => {
    oyentes.delete(avisar)
    window.removeEventListener('storage', deOtraPestania)
  }
}
