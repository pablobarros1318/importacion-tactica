/**
 * Lo que todo cliente tiene que tener para poder mandarle algo: nombre y
 * apellido por separado, y adónde va el envío. La misma regla vive en la base
 * (fn_validar_datos_cliente); acá está para avisar antes de viajar.
 */

export type TipoEnvio = 'domicilio' | 'sucursal'

export const PROVINCIAS = [
  'Buenos Aires',
  'Ciudad Autónoma de Buenos Aires',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
] as const

export const CAMPOS_ENVIO = [
  'nombre', 'apellido', 'tipo_envio', 'direccion', 'ciudad', 'provincia', 'codigo_postal',
] as const

/** Devuelve el primer problema, o null si está todo. */
export function validarDatosCliente(d: Record<string, string>): string | null {
  if (!d.nombre?.trim()) return 'Falta el nombre.'
  if (!d.apellido?.trim()) return 'Falta el apellido.'
  if (d.tipo_envio !== 'domicilio' && d.tipo_envio !== 'sucursal') {
    return 'Elegí si el envío es a domicilio o a sucursal.'
  }
  if (!d.provincia?.trim()) return 'Falta la provincia.'
  if (!d.ciudad?.trim()) return 'Falta la ciudad.'
  if (!d.codigo_postal?.trim()) return 'Falta el código postal.'
  if (d.tipo_envio === 'domicilio' && !d.direccion?.trim()) {
    return 'Para el envío a domicilio falta la dirección.'
  }
  return null
}
