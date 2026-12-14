import { requireAdmin } from '@/lib/auth'
import { correoArgentinoConfigurado, cpOrigenPorDefecto } from '@/lib/correo-argentino'
import { CalculadoraEnvio } from '@/components/envios/calculadora-envio'

export const metadata = { title: 'Envíos' }

/** Cuánto sale mandar un paquete por Correo Argentino (API de MiCorreo). */
export default async function Envios() {
  await requireAdmin()
  const configurado = correoArgentinoConfigurado()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-medium">Calculadora de envíos</h1>
        <p className="text-sm text-stone-500">
          Precio y plazo de Correo Argentino a domicilio y a sucursal, según MiCorreo.
          El Correo cotiza desde la sucursal de la cuenta de MiCorreo.
        </p>
      </div>

      {!configurado && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Falta conectar MiCorreo. Cargá <code>MICORREO_USUARIO</code>,{' '}
          <code>MICORREO_CLAVE</code> y <code>MICORREO_CUSTOMER_ID</code> en{' '}
          <code>.env.local</code> (las credenciales las da Correo Argentino).
        </p>
      )}

      <CalculadoraEnvio cpOrigen={cpOrigenPorDefecto()} />
    </div>
  )
}
