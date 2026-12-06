export type PackArmado = { tamanio: number; packs: number }

/** {"100": 1, "50": 2} → [{tamanio: 100, packs: 1}, {tamanio: 50, packs: 2}] */
export function packsDeJson(j: Record<string, number | string> | null | undefined): PackArmado[] {
  return Object.entries(j ?? {})
    .map(([t, n]) => ({ tamanio: Number(t), packs: Number(n) }))
    .filter((p) => p.tamanio > 0 && p.packs > 0)
    .sort((a, b) => b.tamanio - a.tamanio)
}
