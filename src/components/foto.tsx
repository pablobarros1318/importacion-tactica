'use client'

import Image, { type ImageProps } from 'next/image'
import { useState, type Ref } from 'react'
import { sePuedeAchicar } from '@/lib/imagenes'

/** Cuánto ocupa una tarjeta en las grillas de la tienda (2, 3, 4 y 5 columnas). */
export const MEDIDA_TARJETA =
  '(min-width: 1280px) 256px, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw'

/**
 * Una foto del bucket, en el tamaño en que se va a ver y no en el original.
 *
 * `sizes` dice cuánto ocupa en pantalla: de eso depende cuál se baja. El marco
 * y el recorte los ponen las clases, como en un <img> común.
 *
 * Si la versión chica falla, se muestra la original antes que un hueco.
 */
export function Foto({
  src,
  sizes,
  alt,
  onError,
  ...resto
}: Omit<ImageProps, 'src' | 'sizes' | 'width' | 'height' | 'fill' | 'unoptimized'> & {
  src: string
  sizes: string
  ref?: Ref<HTMLImageElement>
}) {
  const [fallo, setFallo] = useState<string | null>(null)
  const original = fallo === src || !sePuedeAchicar(src)

  return (
    <Image
      {...resto}
      src={src}
      alt={alt}
      sizes={sizes}
      width={1200}
      height={1200}
      unoptimized={original}
      onError={(e) => {
        if (original) onError?.(e)
        else setFallo(src)
      }}
    />
  )
}
