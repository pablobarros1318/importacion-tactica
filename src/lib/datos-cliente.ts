/**
 * Datos del cliente y del envío de un pedido.
 *
 * El cliente tiene que tener nombre y apellido (por separado), provincia,
 * ciudad y código postal. La dirección y la sucursal del correo son
 * opcionales: sirven para proponerlas en cada pedido.
 *
 * El envío se decide en cada pedido: a domicilio o a sucursal del correo.
 * Provincia, ciudad y código postal van siempre; la dirección es obligatoria
 * sólo a domicilio, y la sucursal es opcional. Las mismas
 * reglas viven en la base (fn_validar_datos_cliente y fn_validar_envio_pedido);
 * acá están para avisar antes de viajar.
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

/** Lo que el registro y los formularios de cliente mandan. */
export const CAMPOS_CLIENTE = [
  'nombre', 'apellido', 'direccion', 'sucursal_correo', 'ciudad', 'provincia', 'codigo_postal',
] as const

/** Devuelve el primer problema, o null si está todo. */
export function validarDatosCliente(d: Record<string, string | undefined>): string | null {
  if (!d.nombre?.trim()) return 'Falta el nombre.'
  if (!d.apellido?.trim()) return 'Falta el apellido.'
  if (!d.provincia?.trim()) return 'Falta la provincia.'
  if (!d.ciudad?.trim()) return 'Falta la ciudad.'
  if (!d.codigo_postal?.trim()) return 'Falta el código postal.'
  return null
}

// ---------------------------------------------------------------------------
// El envío de un pedido
// ---------------------------------------------------------------------------

export type EnvioPedido = {
  tipo_envio: string
  direccion_envio: string
  ciudad_envio: string
  provincia_envio: string
  codigo_postal_envio: string
}

export function leerEnvioPedido(formData: FormData): EnvioPedido {
  const t = (k: string) => String(formData.get(k) ?? '').trim()
  return {
    tipo_envio: t('tipo_envio'),
    direccion_envio: t('direccion_envio'),
    ciudad_envio: t('ciudad_envio'),
    provincia_envio: t('provincia_envio'),
    codigo_postal_envio: t('codigo_postal_envio'),
  }
}

export function validarEnvioPedido(e: EnvioPedido): string | null {
  if (e.tipo_envio !== 'domicilio' && e.tipo_envio !== 'sucursal') {
    return 'Elegí si el envío es a domicilio o a sucursal.'
  }
  if (!e.provincia_envio) return 'Para el envío falta la provincia.'
  if (!e.ciudad_envio) return 'Para el envío falta la ciudad.'
  if (!e.codigo_postal_envio) return 'Para el envío falta el código postal.'
  if (e.tipo_envio === 'domicilio' && !e.direccion_envio) {
    return 'Para el envío a domicilio falta la dirección.'
  }
  return null
}
