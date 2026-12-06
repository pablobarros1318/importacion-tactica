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

/** {"100": 1, "50": 2} → [{tamanio: 100, packs: 1}, {tamanio: 50, packs: 2}] */
export function packsDeJson(j: Record<string, number | string> | null | undefined): PackArmado[] {
  return Object.entries(j ?? {})
    .map(([t, n]) => ({ tamanio: Number(t), packs: Number(n) }))
    .filter((p) => p.tamanio > 0 && p.packs > 0)
    .sort((a, b) => b.tamanio - a.tamanio)
}
