/**
 * Lo que se ve mientras llega la pestaña nueva. Sin esto, al tocar "Mis
 * pedidos" la pantalla anterior quedaba quieta hasta tener la nueva completa
 * y parecía que el clic no había hecho nada. El encabezado no se toca: es del
 * layout y sigue en pantalla.
 */
export default function Cargando() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse space-y-6">
      <span className="sr-only">Cargando…</span>
      <div className="h-8 w-48 rounded-lg bg-arena/60" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-40 rounded-xl bg-arena/40" />
        ))}
      </div>
    </div>
  )
}
