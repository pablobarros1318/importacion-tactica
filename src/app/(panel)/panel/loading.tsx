/**
 * Lo que se ve mientras llega la sección nueva del panel. Sin esto, al cambiar
 * de sección la pantalla anterior quedaba quieta hasta tener la nueva completa
 * y parecía que el clic no había hecho nada. El encabezado y el menú son del
 * layout y siguen en pantalla.
 */
export default function Cargando() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse space-y-4">
      <span className="sr-only">Cargando…</span>
      <div className="h-7 w-56 rounded-md bg-stone-200" />
      <div className="h-10 w-full rounded-md bg-stone-200/70" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-12 w-full rounded-md bg-stone-200/50" />
      ))}
    </div>
  )
}
