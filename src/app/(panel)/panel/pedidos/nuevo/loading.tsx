import { Girador } from '@/components/girador'

/**
 * El `loading` del panel no alcanza para venir desde Pedidos: las dos páginas
 * están dentro de la misma sección, y la lista quedaba quieta hasta tener el
 * formulario completo.
 */
export default function CargandoPedido() {
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Nuevo pedido</h1>
      <div
        role="status"
        className="flex items-center justify-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-20 text-sm text-stone-600"
      >
        <Girador className="h-5 w-5" />
        Preparando el pedido…
      </div>
    </div>
  )
}
