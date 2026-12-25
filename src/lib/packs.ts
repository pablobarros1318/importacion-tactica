export type PackArmado = { tamanio: number; packs: number }

/**
 * Qué se puede cerrar en packs: los armados y los simples que se cuentan por
 * unidad. La misma regla está en la base (supabase/packs-en-simples.sql).
 */
export function llevaPacks(v: {
  es_compuesto: boolean
  es_insumo: boolean
  unidad: string | null
}): boolean {
  return !v.es_insumo && (v.es_compuesto || (v.unidad ?? 'unidad') === 'unidad')
}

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
  const sueltas = params.fisico - comprometidas - unidades(libres)

  return {
    libre: { packs: libres.filter((p) => p.packs > 0), sueltas: Math.max(sueltas, 0) },
    comprometido: {
      packs: comprometidos.filter((p) => p.packs > 0),
      sueltas: comprometidas - enPacks,
    },
    sinElegir: Math.max(-sueltas, 0),
  }
}
