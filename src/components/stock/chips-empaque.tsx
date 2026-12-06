import { numero } from '@/lib/format'
import type { PackArmado } from '@/lib/packs'

/**
 * Cómo está armado lo que hay, en chips: "10 × 50u", "2 × 100u", "30 sueltas".
 *
 * Un renglón de texto con puntos se lee mal de reojo; un chip por tamaño se
 * escanea solo. Sin 'use client': se renderiza en el servidor.
 */
export function ChipsEmpaque({ packs, sueltas }: { packs: PackArmado[]; sueltas: number }) {
  const conPacks = packs.filter((p) => p.packs > 0).sort((a, b) => b.tamanio - a.tamanio)

  return (
    <span className="mt-1 inline-flex flex-wrap gap-1 align-middle">
      {conPacks.map((p) => (
        <span
          key={p.tamanio}
          title={`${numero(p.packs)} ${p.packs === 1 ? 'pack' : 'packs'} de ${numero(p.tamanio)} unidades = ${numero(p.packs * p.tamanio)}`}
          className="inline-flex items-baseline gap-0.5 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-xs tabular-nums text-stone-700"
        >
          <span className="font-semibold">{numero(p.packs)}</span>
          <span className="text-stone-400">×</span>
          <span>{numero(p.tamanio)}u</span>
        </span>
      ))}
      {(sueltas > 0 || conPacks.length === 0) && (
        <span className="inline-flex items-baseline rounded-md border border-dashed border-stone-200 px-1.5 py-0.5 text-xs tabular-nums text-stone-500">
          {numero(sueltas)} {sueltas === 1 ? 'suelta' : 'sueltas'}
        </span>
      )}
    </span>
  )
}
