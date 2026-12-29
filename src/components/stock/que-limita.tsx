import Link from 'next/link'
import { numero } from '@/lib/format'
import { limiteDeSede, type InsumoReceta, type StockInsumo } from '@/lib/limitantes'
import { cantidad } from '@/lib/unidades'

/**
 * Qué frena el armado, sede por sede: hay botellas pero no tapas.
 *
 * Va por sede y no sumado porque se arma en un lugar: las tapas de una no
 * sirven para las botellas de la otra hasta que alguien las lleve.
 */
export function QueLimita({
  receta,
  stock,
  sedes,
}: {
  receta: InsumoReceta[]
  stock: StockInsumo[]
  sedes: { id: number; nombre: string }[]
}) {
  const limites = sedes.map((s) => ({ sede: s, limite: limiteDeSede(receta, stock, s.id) }))

  return (
    <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 py-3">
        <h2 className="font-medium">Qué limita el armado</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Según la receta y lo que hay libre de cada insumo, sin contar lo reservado.
        </p>
      </div>

      {receta.length === 0 ? (
        <p className="px-4 py-6 text-sm text-stone-500">
          Este producto se arma, pero no tiene insumos obligatorios en la receta.
        </p>
      ) : (
        <>
          <ul className="space-y-1 border-b border-stone-100 px-4 py-3 text-sm">
            {limites.map(({ sede, limite }) => {
              if (!limite) return null
              const { armable, limitan, siguiente } = limite
              return (
                <li key={sede.id}>
                  <span className="text-stone-500">{sede.nombre}:</span>{' '}
                  {armable > 0 ? `se pueden armar ${numero(armable)}` : 'no se puede armar ninguna'}
                  {'. '}
                  {armable > 0 ? 'Limita ' : 'Falta '}
                  <strong className="font-medium text-amber-800">
                    {limitan.map((x) => x.nombre).join(', ')}
                  </strong>
                  .
                  {siguiente != null && (
                    <span className="text-stone-500">
                      {' '}
                      Reponiendo eso, el resto alcanza para {numero(siguiente)}.
                    </span>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Insumo</th>
                  <th className="px-2 py-2 text-right font-normal">Lleva</th>
                  {sedes.map((s) => (
                    <th key={s.id} className="px-4 py-2 text-right font-normal">
                      Libre en {s.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {receta.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 align-top">
                      <Link
                        href={`/panel/stock/${r.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {r.nombre}
                      </Link>
                      <span className="block text-xs text-stone-400">{r.sku}</span>
                    </td>
                    <td className="px-2 py-2 align-top text-right tabular-nums text-stone-500">
                      {cantidad(r.lleva, r.unidad)}
                    </td>
                    {limites.map(({ sede, limite }) => {
                      const x = limite?.insumos.get(r.id)
                      if (!x) return <td key={sede.id} />
                      const corta = limite!.limitan.some((l) => l.id === r.id)
                      return (
                        <td
                          key={sede.id}
                          className={[
                            'px-4 py-2 align-top text-right tabular-nums',
                            corta ? 'bg-amber-50 text-amber-900' : '',
                          ].join(' ')}
                        >
                          {cantidad(x.libre, r.unidad)}
                          <span className="block text-xs text-stone-500">
                            alcanza para {numero(x.alcanza)}
                            {x.reservado > 0 && ` · ${cantidad(x.reservado, r.unidad)} reservadas`}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
