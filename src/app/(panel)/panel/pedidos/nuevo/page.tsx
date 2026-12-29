import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getSedeActiva } from '@/lib/sede'
import { FormPedido, type OpcionCliente, type Vendible } from '@/components/pedidos/form-pedido'
import { ordenarPor } from '@/lib/orden'
import { insumosParaVender } from '@/lib/insumos-a-vender'
import { COLUMNAS_LISTA, leerPreciosParaVender } from '@/lib/para-vender'
import { ofertasVigentesPorSku } from '@/lib/ofertas-panel'
import { saltosPorSku } from '@/lib/saltos-panel'
import { granelPorSku, paquetesPorSku } from '@/lib/unidades-panel'
import { leerPromocionesPanel } from '@/lib/promociones-panel'

export const metadata = { title: 'Nuevo pedido' }

/** Lo que se completa en el navegador cuando llegan los precios. */
const SIN_PRECIO = { precio_unidad: null, escalas: null, minimo_compra: 1, grupo_precio: null }

export default async function NuevoPedido() {
  await requireAdmin()
  const sede = await getSedeActiva()

  // Mercado Libre sólo guarda el stock que se le manda: de ahí no sale ningún
  // pedido. Las ventas de Mercado Libre se cargan en su sección.
  if (sede && sede.recibe_pedidos === false) {
    return (
      <div className="max-w-4xl space-y-6">
        <div>
          <Link
            href="/panel/pedidos"
            className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
          >
            ← Volver a pedidos
          </Link>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">Nuevo pedido</h1>
        </div>
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">
          {sede.nombre} no recibe pedidos: es sólo para mandarle stock. Cambiá
          de sede arriba para cargar el pedido. Las ventas de Mercado Libre se
          cargan en{' '}
          <Link href="/panel/mercadolibre" className="underline underline-offset-4">
            Mercado Libre
          </Link>
          .
        </p>
      </div>
    )
  }

  const supabase = await createClient()

  // Sin `await` a propósito: el formulario aparece con la lista y los precios
  // llegan después, mientras se elige el cliente.
  const precios = leerPreciosParaVender(supabase, Number(sede?.id ?? 0))

  const [cliRes, vendRes, insumos, ofertas, promos, saltos, granel, paquetes] = await Promise.all([
    supabase
      .from('v_clientes')
      .select('id, nombre_contacto, whatsapp, direccion, sucursal_correo, ciudad, provincia, codigo_postal')
      .eq('activo', true)
      .order('nombre_contacto'),
    supabase.from('v_para_vender').select(COLUMNAS_LISTA).eq('sede_id', sede?.id ?? 0).order('producto'),
    insumosParaVender(supabase, Number(sede?.id ?? 0)),
    ofertasVigentesPorSku(supabase),
    leerPromocionesPanel(supabase),
    saltosPorSku(supabase),
    granelPorSku(supabase),
    paquetesPorSku(supabase),
  ])

  const clientes: OpcionCliente[] = (
    (cliRes.data ?? []) as {
      id: number
      nombre_contacto: string
      whatsapp: string | null
      direccion: string | null
      sucursal_correo: string | null
      ciudad: string | null
      provincia: string | null
      codigo_postal: string | null
    }[]
  ).map((c) => ({
    id: Number(c.id),
    nombre: c.nombre_contacto,
    whatsapp: c.whatsapp,
    direccion: c.direccion,
    sucursal_correo: c.sucursal_correo,
    ciudad: c.ciudad,
    provincia: c.provincia,
    codigo_postal: c.codigo_postal,
  }))

  // Los insumos van al final: se venden sueltos de vez en cuando, no son lo
  // que se busca primero.
  const vendibles = [
    ...ordenarPor(
      ((vendRes.data ?? []) as Omit<Vendible, keyof typeof SIN_PRECIO>[]).map(
        (v): Vendible => ({ ...v, ...SIN_PRECIO }),
      ),
      (v) => v.producto,
      (v) => v.sku,
    ),
    ...ordenarPor(insumos, (v) => v.producto, (v) => v.sku),
  ]
  const promociones = promos ?? []

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link
          href="/panel/pedidos"
          className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline"
        >
          ← Volver a pedidos
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Nuevo pedido</h1>
        <p className="mt-1 text-sm text-stone-500">
          Sale de {sede?.nombre}. Se muestra cuánto hay listo de cada cosa y
          cuánto habría que armar.
        </p>
      </div>

      {clientes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">
          Primero cargá un cliente en{' '}
          <Link href="/panel/clientes" className="underline underline-offset-4">
            Clientes
          </Link>
          .
        </p>
      ) : (
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-4">
          <FormPedido
            clientes={clientes}
            vendibles={vendibles}
            precios={precios}
            sedeId={Number(sede?.id ?? 0)}
            sedeNombre={sede?.nombre ?? ''}
            ofertas={ofertas}
            saltos={saltos}
            granel={granel}
            paquetes={paquetes}
            promociones={promociones}
          />
        </div>
      )}
    </div>
  )
}
