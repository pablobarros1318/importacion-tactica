/**
 * Los datos del cliente para cargar el envío en el correo, uno por renglón.
 * Un clic en el valor lo selecciona entero, para copiarlo.
 */
export function DatosEnvio({
  titulo,
  datos,
}: {
  titulo: string
  datos: { etiqueta: string; valor: string | null | undefined; falta?: string }[]
}) {
  // Lo que está vacío no se muestra, salvo que haga falta avisar que no está.
  const filas = datos
    .map((d) => ({ ...d, valor: d.valor?.trim() }))
    .filter((d) => d.valor || d.falta)

  return (
    <section className="rounded-lg border border-stone-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-medium">{titulo}</h2>
        <p className="text-xs text-stone-500">Un clic selecciona el dato para copiarlo</p>
      </div>
      <dl className="mt-2 divide-y divide-stone-100">
        {filas.map((d) => (
          <div key={d.etiqueta} className="flex items-baseline gap-3 py-1.5">
            <dt className="w-28 shrink-0 text-sm text-stone-500">{d.etiqueta}</dt>
            <dd className="min-w-0 flex-1">
              {d.valor ? (
                <span className="cursor-pointer select-all break-words font-medium text-stone-900">
                  {d.valor}
                </span>
              ) : (
                <span className="text-sm text-amber-700">{d.falta}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
