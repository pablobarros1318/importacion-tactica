import { numero } from '@/lib/format'

export type PackArmado = { tamanio: number; packs: number }

/**
 * "2 × 100 · 1 × 50 · 30 sueltas": cómo está armado lo que hay.
 *
 * Vive acá y no en el componente porque la usa la página, que corre en el
 * servidor: una función exportada desde un archivo 'use client' no se puede
 * llamar del lado del servidor.
 */
export function resumenEmpaque(packs: PackArmado[], sueltas: number) {
  const partes = packs
    .filter((p) => p.packs > 0)
    .map((p) => `${numero(p.packs)} × ${numero(p.tamanio)}`)
  if (sueltas > 0 || partes.length === 0) {
    partes.push(`${numero(sueltas)} ${sueltas === 1 ? 'suelta' : 'sueltas'}`)
  }
  return partes.join(' · ')
}
