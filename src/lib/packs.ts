import { numero } from '@/lib/format'
import { esGranel, simbolo, textoEquivalencia } from '@/lib/unidades'

export type PackArmado = { tamanio: number; packs: number }

/**
 * Qué se puede cerrar en packs: todo menos los insumos. En lo que va por peso
 * el tamaño del pack son gramos enteros. La misma regla está en la base
 * (supabase/packs-por-peso.sql).
 */
export function llevaPacks(v: { es_insumo: boolean }): boolean {
  return !v.es_insumo
}

/** En qué se mide lo que va en el pack, y cuánto pesa una pieza si va por peso. */
export type Medida = { unidad?: string | null; pesoGr?: number | null }

/** "100 g", "50 u." */
export const tamanioPack = (t: number, m: Medida = {}) => `${numero(t)} ${simbolo(m.unidad)}`

/** "≈ 500 unidades", si va en gramos y se sabe cuánto pesa una pieza. */
export const aproxPack = (t: number, m: Medida = {}) =>
  textoEquivalencia(t, m.pesoGr, m.unidad)

/** Lo que no está en packs: "30 sueltas", "12,5 g sueltos". */
export const textoSueltas = (n: number, m: Medida = {}) =>
  esGranel(m.unidad)
    ? `${tamanioPack(n, m)} sueltos`
    : `${numero(n)} ${n === 1 ? 'suelta' : 'sueltas'}`

/** Restar gramos con decimales deja colas como 0,30000000000000004. */
export const redondo = (n: number) => Math.round(n * 1000) / 1000

/** {"100": 1, "50": 2} → [{tamanio: 100, packs: 1}, {tamanio: 50, packs: 2}] */
export function packsDeJson(j: Record<string, number | string> | null | undefined): PackArmado[] {
  return Object.entries(j ?? {})
    .map(([t, n]) => ({ tamanio: Number(t), packs: Number(n) }))
    .filter((p) => p.tamanio > 0 && p.packs > 0)
    .sort((a, b) => b.tamanio - a.tamanio)
}

export type Empaque = { packs: PackArmado[]; sueltas: number }

/**
 * Separa lo armado en lo libre y lo comprometido con pedidos, pack por pack.
 *
 * `packsLibres` (v_packs_libres) descuenta lo elegido en pedidos y también en
 * transferencias preparadas. Éstas no reservan stock, así que sus packs se
 * devuelven a lo libre: si no, los chips no sumarían lo que dice "Listas".
 *
 * `sinElegir` son unidades comprometidas que por fuerza están en alguno de los
 * packs libres, porque en el pedido todavía no se eligió con cuáles sale.
 */
export function repartirEmpaque(params: {
  packs: PackArmado[]
  packsLibres: Map<number, number>
  enTransferencias: Map<number, number>
  fisico: number
  reservado: number
}): { libre: Empaque; comprometido: Empaque; sinElegir: number } {
  const unidades = (ps: PackArmado[]) => ps.reduce((a, p) => a + p.tamanio * p.packs, 0)
  const comprometidos = params.packs.map(({ tamanio, packs }) => {
    const n =
      packs - (params.packsLibres.get(tamanio) ?? 0) - (params.enTransferencias.get(tamanio) ?? 0)
    return { tamanio, packs: Math.min(Math.max(n, 0), packs) }
  })
  const libres = params.packs.map((p, i) => ({
    tamanio: p.tamanio,
    packs: p.packs - comprometidos[i].packs,
  }))
  const enPacks = unidades(comprometidos)
  const comprometidas = Math.max(params.reservado, enPacks)
  const sueltas = redondo(params.fisico - comprometidas - unidades(libres))

  return {
    libre: { packs: libres.filter((p) => p.packs > 0), sueltas: Math.max(sueltas, 0) },
    comprometido: {
      packs: comprometidos.filter((p) => p.packs > 0),
      sueltas: redondo(comprometidas - enPacks),
    },
    sinElegir: Math.max(-sueltas, 0),
  }
}
