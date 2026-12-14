'use client'

import { useEffect, useRef } from 'react'
import type { EnvaseVitrina } from '@/lib/vitrina'

/** Lo que tarda un envase en pasar de un lugar al siguiente. */
const PASO_MS = 4200
/** Cuántos lugares a cada lado del centro se ven. */
const LADOS = 2
/**
 * La separación entre envases, en anchos de envase. Con 250, los de las puntas
 * quedan a la misma distancia del centro que con el paso fijo de 185.
 */
const SEPARACION = 200
/** Con menos que esto, al dar la vuelta se vería un hueco: se repite la lista. */
const MINIMO = 8

/**
 * La vitrina de la portada: envases que desfilan despacio de derecha a
 * izquierda. El del centro es el principal, el más grande; los de los costados
 * se achican y se apagan a medida que se alejan, dos de cada lado.
 *
 * No es un carrusel para tocar: es ambientación, como una vidriera girando.
 * Por eso no tiene flechas ni enlaces y queda oculta para los lectores de
 * pantalla.
 *
 * El movimiento es continuo pero con respiración: cada envase frena un
 * instante al llegar a un lugar y arranca suave hacia el siguiente. Las
 * posiciones se escriben directo en el estilo, cuadro a cuadro, sin pasar por
 * React: así no se vuelve a dibujar nada sesenta veces por segundo. Con
 * "reducir movimiento" queda quieta, con un envase al centro.
 */
export function VitrinaEnvases({ envases }: { envases: EnvaseVitrina[] }) {
  const piezas = useRef<(HTMLDivElement | null)[]>([])

  const lista: EnvaseVitrina[] = []
  if (envases.length > 0) {
    while (lista.length < MINIMO) lista.push(...envases)
  }
  const n = lista.length

  useEffect(() => {
    if (n === 0) return

    const ubicar = (t: number) => {
      piezas.current.forEach((el, i) => {
        if (!el) return
        // Dónde queda cada uno respecto del centro: 0 es el principal,
        // negativos a la izquierda. Da la vuelta por el lado de atrás.
        let o = (((i - t) % n) + n) % n
        if (o > n / 2) o -= n
        const d = Math.abs(o)
        // El principal, un poco más grande que su tamaño y a pleno; los de los
        // costados bien apagados, para que el centro se note.
        const escala = Math.max(0.45, 1.08 - d * 0.28)
        const opacidad =
          d <= 1
            ? 1 - 0.55 * d
            : d <= LADOS
              ? 0.45 - 0.25 * (d - 1)
              : Math.max(0, 0.2 * (LADOS + 0.6 - d) / 0.6)
        // La distancia al centro crece al mismo ritmo que se achican: entre dos
        // vecinos el hueco es proporcional a su tamaño, como en perspectiva. Con
        // un paso fijo, los chicos de las puntas quedaban más sueltos que los
        // grandes del medio, y el que se iba parecía despegarse del resto.
        const x = Math.sign(o) * SEPARACION * (d - 0.13 * d * d)
        el.style.transform = `translateX(-50%) translateX(${x}%) scale(${escala})`
        el.style.opacity = String(opacidad)
        el.style.zIndex = String(100 - Math.round(d * 10))
        // Los de atrás, un poco fuera de foco: da profundidad.
        el.style.filter =
          d > 0.3
            ? `brightness(${(1 - Math.min(d, 2) * 0.18).toFixed(2)}) blur(${((d - 0.3) * 0.9).toFixed(2)}px)`
            : 'none'
      })
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ubicar(0)
      return
    }

    let raf = 0
    const inicio = performance.now()
    const cuadro = (ahora: number) => {
      const e = (ahora - inicio) / PASO_MS
      const k = Math.floor(e)
      const f = e - k
      // Velocidad cero al llegar a cada lugar y máxima a mitad de camino.
      ubicar(k + f - Math.sin(2 * Math.PI * f) / (2 * Math.PI))
      raf = requestAnimationFrame(cuadro)
    }
    raf = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(raf)
  }, [n])

  if (n === 0) return null

  return (
    <div aria-hidden className="relative mx-auto h-72 w-full select-none sm:h-96 lg:h-[28rem]">
      {/* La luz dorada que recorta al principal contra el fondo. */}
      <div className="pointer-events-none absolute bottom-[10%] left-1/2 h-3/4 w-1/3 -translate-x-1/2 rounded-full bg-oro/25 blur-3xl" />
      {/* El piso: una línea de luz donde se apoyan. */}
      <div className="pointer-events-none absolute bottom-[14%] left-1/2 h-px w-full -translate-x-1/2 bg-gradient-to-r from-transparent via-oro-claro/40 to-transparent" />

      {lista.map((e, i) => (
        <div
          key={i}
          ref={(el) => {
            piezas.current[i] = el
          }}
          className="absolute bottom-[14%] left-1/2 flex h-[78%] w-[16%] origin-bottom items-end justify-center opacity-0 will-change-transform"
        >
          <div className="relative w-full" style={{ height: `${(e.alto ?? 1) * 100}%` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={e.src}
              alt=""
              draggable={false}
              className="h-full w-full object-contain object-bottom drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]"
            />
            {/* El reflejo sobre el piso. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={e.src}
              alt=""
              draggable={false}
              className="absolute left-0 top-full h-full w-full -scale-y-100 object-contain object-bottom opacity-20 [mask-image:linear-gradient(to_top,black,transparent_35%)]"
            />
          </div>
        </div>
      ))}
    </div>
  )
}
