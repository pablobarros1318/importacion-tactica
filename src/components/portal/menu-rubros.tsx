'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { caminoHasta, hijasDe } from '@/lib/categorias'
import type { Categoria, Ficha } from '@/lib/vidriera'

/** El "rubro" de los más vendidos: no es una categoría de la base. */
export const MAS_VENDIDOS = -1

/** El de las promociones (`supabase/promociones.sql`): tampoco es de la base. */
export const RUBRO_PROMOS = -2

/** Si el rubro es una lista armada aparte y no una categoría. */
const esLista = (rubro: number | null) => rubro !== null && rubro < 0

/** Una categoría que es una línea por nombre: "Linea Color", "Línea Gold". */
const esLinea = (c: Categoria) => /^l[ií]nea\b/i.test(c.nombre.trim())

/**
 * Las líneas de la tienda. Una raíz se abre en sus hijas sólo si son líneas
 * (Decants › Linea Básicos, Linea Color…). Si no, va entera: Cajas es una
 * sola, y Tubo o Porta Decants quedan adentro, como burbujas del menú. Las
 * usan el menú y la sección "Nuestras líneas" de la landing.
 */
export function lineasDe<T extends Categoria>(categorias: T[]): T[] {
  return hijasDe(categorias, null).flatMap((raiz) => {
    const lineas = hijasDe(categorias, raiz.id).filter(esLinea)
    return lineas.length > 0 ? lineas : [raiz]
  })
}

/**
 * El menú de la tienda que asoma debajo del encabezado.
 *
 * Mientras la portada está a la vista no hace falta: el banner ya invita a
 * entrar al catálogo. Apenas la portada queda atrás, el cliente está metido
 * en la tienda y lo útil es poder saltar de línea sin volver a subir. Es la
 * única forma de elegir línea y subcategoría: no hay mosaicos ni columna.
 *
 * Arranca con "Más vendidos" y sigue por líneas, como las tiendas. Las líneas
 * son las hijas de cada categoría raíz (Decants › Linea Básicos, Linea Color…):
 * la raíz sola diría poco. Una raíz sin hijas (Cajas, Extractores) va tal cual.
 *
 * Debajo, como burbujas flotantes, las subcategorías de la línea elegida
 * (Tapa Transparentes, Tapa Negra…). Reemplazan a la vieja columna lateral,
 * que repetía las mismas líneas y le comía ancho a la grilla. Muestran un
 * nivel por vez: las hijas de lo elegido, o sus hermanas si ya no tiene hijas.
 *
 * El encabezado vive en el layout y el rubro elegido vive en el catálogo, así
 * que el menú se dibuja desde el catálogo dentro de un hueco que deja el
 * layout (`#menu-anclado`). Ese hueco está en posición absoluta debajo del
 * encabezado: aparecer y desaparecer no empuja la página.
 */
export function MenuRubros({
  categorias,
  fichas,
  hayMasVendidos,
  hayPromos = false,
  rubro,
  elegir,
}: {
  categorias: Categoria[]
  /** Para no ofrecer burbujas que llevan a una grilla vacía. */
  fichas: Ficha[]
  hayMasVendidos: boolean
  hayPromos?: boolean
  rubro: number | null
  elegir: (v: number | null) => void
}) {
  const [hueco, setHueco] = useState<HTMLElement | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setHueco(document.getElementById('menu-anclado'))

    // Aparece cuando el final de la portada pasa por debajo del encabezado.
    //
    // Los dos nodos se buscan en cada medición y no una vez al montar: si la
    // portada se vuelve a dibujar (una recarga en caliente, un cambio de
    // página que conserva el catálogo), la referencia vieja queda suelta del
    // documento, mide 0 y el menú creería que la portada ya pasó.
    const medir = () => {
      const ancla = document.getElementById('menu-anclado')
      const portada = document.querySelector<HTMLElement>('[data-portada]')
      if (!ancla || !portada) return setVisible(false)
      setVisible(portada.getBoundingClientRect().bottom <= ancla.getBoundingClientRect().top)
    }
    medir()
    window.addEventListener('scroll', medir, { passive: true })
    window.addEventListener('resize', medir)
    return () => {
      window.removeEventListener('scroll', medir)
      window.removeEventListener('resize', medir)
    }
  }, [])

  // El encabezado entero se oscurece mientras el menú está a la vista: así la
  // banda de arriba (envíos, logo, menú) se lee como una sola pieza y contrasta
  // con la tienda. El layout reacciona al atributo con `group-data-[oscuro]`.
  useEffect(() => {
    const cabecera = hueco?.closest('[data-cabecera]')
    if (!cabecera) return
    cabecera.toggleAttribute('data-oscuro', visible)
    return () => cabecera.removeAttribute('data-oscuro')
  }, [hueco, visible])

  if (!hueco) return null

  const lineas = lineasDe(categorias)

  const items: { id: number | null; nombre: string; destacado?: boolean }[] = [
    ...(hayPromos ? [{ id: RUBRO_PROMOS, nombre: 'Promociones', destacado: true }] : []),
    ...(hayMasVendidos ? [{ id: MAS_VENDIDOS, nombre: 'Más vendidos', destacado: true }] : []),
    ...lineas.map((c) => ({ id: c.id, nombre: c.nombre })),
    { id: null, nombre: 'Ver todo' },
  ]

  // Una línea queda marcada también cuando se entró más abajo (Linea Color ›
  // Mate): el menú dice en qué línea estás, no la hoja exacta.
  const camino = esLista(rubro) ? [] : caminoHasta(categorias, rubro).map((c) => c.id)
  const esActiva = (id: number | null) =>
    id === null || esLista(id) ? rubro === id : camino.includes(id)

  // Las burbujas: sólo dentro de una línea (no en "Más vendidos", "Promociones"
  // ni en "Ver todo").
  const linea = lineas.find((l) => camino.includes(l.id)) ?? null
  const propias = rubro !== null && !esLista(rubro) ? hijasDe(categorias, rubro) : []
  const padre = caminoHasta(categorias, rubro).at(-2)?.id ?? null
  const nivel = !linea
    ? []
    : propias.length > 0
      ? propias
      : rubro === linea.id
        ? []
        : hijasDe(categorias, padre)
  const burbujas = nivel.filter((c) => fichas.some((f) => f.rama.includes(c.id)))
  // "Todo" vuelve un nivel arriba de las burbujas: a la línea, o al padre.
  const arriba = propias.length > 0 ? rubro : padre

  const ir = (v: number | null) => {
    elegir(v)
    requestAnimationFrame(() =>
      document.getElementById('grilla')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )
  }

  return createPortal(
    <nav
      aria-label="Líneas de productos"
      aria-hidden={!visible}
      inert={!visible}
      className={[
        'relative border-b border-white/10 bg-tinta/95 backdrop-blur transition duration-300',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0',
      ].join(' ')}
    >
      <ul className="flex gap-1 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] sm:justify-center-safe sm:gap-2 sm:px-6 lg:px-10">
        {items.map((it) => {
          const activa = esActiva(it.id)
          return (
            <li key={it.id ?? 'todo'} className="shrink-0">
              <button
                type="button"
                onClick={() => ir(it.id)}
                aria-pressed={activa}
                className={[
                  // Mayúsculas espaciadas y un subrayado para la elegida: el
                  // menú de una tienda, no una fila de botones.
                  'relative flex items-center gap-1.5 px-3 py-3 text-[11px] font-medium uppercase tracking-[0.14em] whitespace-nowrap transition sm:text-xs',
                  "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:transition after:content-['']",
                  activa ? 'after:bg-oro' : 'after:bg-transparent',
                  it.destacado
                    ? 'text-oro-claro'
                    : activa
                      ? 'text-crema-hueso'
                      : 'text-crema/65 hover:text-crema-hueso',
                ].join(' ')}
              >
                {it.id === RUBRO_PROMOS && (
                  // Una etiqueta de precio.
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden>
                    <path d="M3 12.6V4a1 1 0 0 1 1-1h8.6a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.6 8.6a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7Z" />
                    <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
                  </svg>
                )}
                {it.id === MAS_VENDIDOS && (
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="currentColor" aria-hidden>
                    <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
                  </svg>
                )}
                {it.nombre}
              </button>
            </li>
          )
        })}
      </ul>

      {burbujas.length > 0 && (
        // Flotan: el fondo de esta fila es transparente, así la grilla se ve
        // por detrás y sólo las burbujas tapan algo.
        <div className="pointer-events-none absolute inset-x-0 top-full flex gap-2 overflow-x-auto overflow-y-hidden px-4 py-2 [scrollbar-width:none] sm:justify-center-safe sm:px-6 lg:px-10">
          {[{ id: arriba, nombre: 'Todo' }, ...burbujas].map((c) => {
            const elegida = rubro === c.id
            return (
              <button
                key={c.id ?? 'todo'}
                type="button"
                onClick={() => ir(c.id)}
                aria-pressed={elegida}
                className={[
                  'pointer-events-auto shrink-0 rounded-full border px-3.5 py-1.5 text-xs whitespace-nowrap shadow-[0_4px_14px_rgba(35,38,44,0.12)] transition',
                  elegida
                    ? 'border-tinta bg-tinta text-crema-hueso'
                    : 'border-arena bg-crema-hueso/95 text-tinta-suave backdrop-blur hover:border-oro hover:text-tinta',
                ].join(' ')}
              >
                {c.nombre}
              </button>
            )
          })}
        </div>
      )}
    </nav>,
    hueco,
  )
}
