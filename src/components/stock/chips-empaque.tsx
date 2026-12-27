import { numero } from '@/lib/format'
import { esGranel } from '@/lib/unidades'
import { aproxPack, tamanioPack, textoSueltas, type Medida, type PackArmado } from '@/lib/packs'

/**
 * Cómo está armado lo que hay, en chips: "10 × 50u", "2 × 100u", "30 sueltas".
 * Por peso: "3 × 100 g ≈ 500 unidades".
 *
 * Un renglón de texto con puntos se lee mal de reojo; un chip por tamaño se
 * escanea solo. Sin 'use client': se renderiza en el servidor.
 */
export function ChipsEmpaque({
  packs,
  sueltas,
  medida = {},
}: {
  packs: PackArmado[]
  sueltas: number
  medida?: Medida
}) {
  const conPacks = packs.filter((p) => p.packs > 0).sort((a, b) => b.tamanio - a.tamanio)

  return (
    <span className="mt-1 inline-flex flex-wrap gap-1 align-middle">
      {conPacks.map((p) => (
        <span
          key={p.tamanio}
          title={`${numero(p.packs)} ${p.packs === 1 ? 'pack' : 'packs'} de ${tamanioPack(p.tamanio, medida)} = ${tamanioPack(p.packs * p.tamanio, medida)}`}
          className="inline-flex items-baseline gap-0.5 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-xs tabular-nums text-stone-700"
        >
          <span className="font-semibold">{numero(p.packs)}</span>
          <span className="text-stone-400">×</span>
          <span>
            {esGranel(medida.unidad) ? tamanioPack(p.tamanio, medida) : `${numero(p.tamanio)}u`}
          </span>
          {aproxPack(p.tamanio, medida) && (
            <span className="ml-1 text-stone-400">{aproxPack(p.tamanio, medida)}</span>
          )}
        </span>
      ))}
      {(sueltas > 0 || conPacks.length === 0) && (
        <span className="inline-flex items-baseline rounded-md border border-dashed border-stone-200 px-1.5 py-0.5 text-xs tabular-nums text-stone-500">
          {textoSueltas(sueltas, medida)}
        </span>
      )}
    </span>
  )
}
