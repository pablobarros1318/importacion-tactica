import { requireAdmin } from '@/lib/auth'
import { correoArgentinoConfigurado, cpOrigenPorDefecto } from '@/lib/correo-argentino'
import { CalculadoraEnvio } from '@/components/envios/calculadora-envio'
import { PesosVariantes, type VariantePeso } from '@/components/envios/pesos-variantes'
import { FECHA_TARIFAS } from '@/lib/tarifas-correo'
import { createClient } from '@/lib/supabase/server'
import { cargarDatosFiltro } from '@/lib/filtro-productos'

export const metadata = { title: 'Envíos' }

/** Cuánto sale mandar un paquete por Correo Argentino (API de MiCorreo). */
export default async function Envios() {
  await requireAdmin()
  const configurado = correoArgentinoConfigurado()

  const supabase = await createClient()
  // Las medidas existen desde supabase/medidas-envio.sql: si todavía no se
  // corrió, se lee sin ellas y se avisa.
  const columnas = 'id, sku, nombre_corto, unidad, peso_gr, productos(nombre)'
  // Sólo lo que se vende: lo que está en la tienda (v_vidriera) es lo único que
  // puede llegar a un carrito. Los insumos quedan afuera siempre.
  const [conMedidas, enTienda, datosFiltro] = await Promise.all([
    supabase
      .from('variantes')
      .select(`${columnas}, largo_cm, ancho_cm, alto_cm`)
      .eq('activo', true)
      .eq('es_insumo', false)
      .order('sku'),
    supabase.from('v_vidriera').select('variante_id'),
    cargarDatosFiltro(supabase),
  ])
  if (enTienda.error) console.error('[envios] v_vidriera —', enTienda.error.message)
  const vendibles = enTienda.error
    ? null
    : new Set((enTienda.data ?? []).map((v) => Number(v.variante_id)))
  const sinMedidas = Boolean(conMedidas.error)
  let filas: unknown[] = conMedidas.data ?? []
  if (conMedidas.error) {
    console.error('[envios] variantes con medidas —', conMedidas.error.message)
    const r = await supabase
      .from('variantes')
      .select(columnas)
      .eq('activo', true)
      .eq('es_insumo', false)
      .order('sku')
    if (r.error) console.error('[envios] variantes —', r.error.message)
    filas = r.data ?? []
  }
  const num = (x: unknown) => (x == null ? null : Number(x))
  const variantes: VariantePeso[] = (
    filas as {
      id: number
      sku: string
      nombre_corto: string | null
      unidad: VariantePeso['unidad'] | null
      peso_gr: number | null
      largo_cm?: number | null
      ancho_cm?: number | null
      alto_cm?: number | null
      productos: { nombre: string } | null
    }[]
  )
    .filter((v) => !vendibles || vendibles.has(Number(v.id)))
    .map((v) => ({
      id: v.id,
      sku: v.sku,
      nombre: v.nombre_corto ?? v.productos?.nombre ?? v.sku,
      unidad: v.unidad ?? 'unidad',
      peso_gr: num(v.peso_gr),
      largo_cm: num(v.largo_cm),
      ancho_cm: num(v.ancho_cm),
      alto_cm: num(v.alto_cm),
    }))

  // La tabla de precios aproximados se carga a mano: pasado un mes, es probable
  // que el Correo ya haya aumentado y el estimado quede por debajo.
  const diasTabla = Math.floor(
    (Date.now() - Date.parse(`${FECHA_TARIFAS}T00:00:00-03:00`)) / 86_400_000,
  )
  const tablaVieja = !configurado && diasTabla > 30
  const fechaTabla = FECHA_TARIFAS.split('-').reverse().join('/')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-medium">Calculadora de envíos</h1>
        <p className="text-sm text-stone-500">
          Precio y plazo de Correo Argentino a domicilio y a sucursal, según MiCorreo.
          El Correo cotiza desde la sucursal de la cuenta de MiCorreo.
        </p>
      </div>

      <CalculadoraEnvio cpOrigen={cpOrigenPorDefecto()} aproximado={!configurado} />

      <PesosVariantes variantes={variantes} datosFiltro={datosFiltro} sinMedidas={sinMedidas} />

      {/* Los avisos van al final, lejos de la calculadora: así una captura del
          resultado para mandarle al cliente no los muestra. */}
      {tablaVieja && (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="font-medium">
            La tabla de precios del Correo tiene {diasTabla} días (es del {fechaTabla}).
          </p>
          <p>
            Si el Correo aumentó, los estimados de la calculadora y del carrito quedan por
            debajo de lo que cobra. Hay que volver a cotizar en MiCorreo y cargar los
            precios nuevos: se le puede pedir a Claude, con la sesión de MiCorreo abierta
            en Chrome (ver CORREO-ARGENTINO.md).
          </p>
        </div>
      )}

      {!configurado && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Todavía no está conectada la API de MiCorreo: los precios salen de una tabla
          cargada a mano desde la web de MiCorreo (del {fechaTabla}), así que son
          aproximados. Cuando el Correo mande las credenciales, se cotiza directo con él.
        </p>
      )}
    </div>
  )
}
