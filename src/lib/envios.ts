/**
 * Por dónde salen los pedidos. Lo usan el panel, el mail y el WhatsApp.
 *
 * Para sumar un proveedor: agregarlo acá y en el `check` de la base
 * (supabase/proveedor-envio.sql). `seguimiento` es la página donde el cliente
 * pega su número; null si no tiene, o si todavía no la cargamos.
 */
export const PROVEEDORES_ENVIO = [
  {
    valor: 'correo_argentino',
    nombre: 'Correo Argentino',
    // La de paquetería e-commerce. Desde ahí mismo se puede pasar a los otros
    // tipos de envío del correo.
    seguimiento: 'https://www.correoargentino.com.ar/formularios/e-commerce',
  },
  {
    valor: 'via_cargo',
    nombre: 'Vía Cargo',
    seguimiento: 'https://viacargo.com.ar/seguimiento-de-envio/',
  },
  { valor: 'otro', nombre: 'Otro', seguimiento: null },
] as const

/**
 * Cómo se entrega un pedido, visto desde el panel. El cliente sólo elige entre
 * correo y "Acordar entrega"; qué se acordó lo define quien prepara. Lo que no
 * es correo se guarda como retiro más este valor (supabase/acordar-entrega.sql).
 */
export type Entrega = 'envio' | 'retira' | 'moto' | 'otro'

export const opcionesEntrega = (sede: string): { valor: Entrega; nombre: string }[] => [
  { valor: 'retira', nombre: `Retira en ${sede}` },
  { valor: 'moto', nombre: 'Envía moto/cadete' },
  { valor: 'envio', nombre: 'Envío por correo' },
  { valor: 'otro', nombre: 'Otro' },
]

/** En cuáles pagamos una parte del envío. */
export const cubreEnvio = (e: string | null | undefined): boolean => e === 'envio' || e === 'moto'

/**
 * Cuánto del envío pagamos nosotros según lo que suman los productos, de mayor
 * a menor. Es un tope: si el envío sale menos, se cubre lo que salió.
 * La franja de la portada y el autocompletado de los pedidos salen de acá.
 */
export const COBERTURA_ENVIO = [
  { desde: 150000, hasta: 15000 },
  { desde: 100000, hasta: 10000 },
  { desde: 50000, hasta: 6000 },
] as const

/** Lo que cubrimos del envío para ese total de productos; 0 si no llega. */
export const coberturaEnvio = (total: number): number =>
  COBERTURA_ENVIO.find((t) => total >= t.desde)?.hasta ?? 0

export type InfoEnvio = {
  /** Null en "Otro": "va por Otro" no le dice nada al cliente. */
  nombre: string | null
  /** Sólo si hay número: sin él, la página no sirve de nada. */
  enlace: string | null
}

export const esProveedor = (v: string) => PROVEEDORES_ENVIO.some((p) => p.valor === v)

export function infoEnvio(
  proveedor: string | null | undefined,
  numero: string | null | undefined,
): InfoEnvio {
  const p = PROVEEDORES_ENVIO.find((x) => x.valor === proveedor)
  return {
    nombre: p && p.valor !== 'otro' ? p.nombre : null,
    enlace: numero?.trim() ? (p?.seguimiento ?? null) : null,
  }
}

/**
 * Suma al mensaje de WhatsApp por dónde va el pedido y dónde seguirlo.
 *
 * El texto lo arma la base con las plantillas de Mensajes. Esto va justo debajo
 * del renglón que tiene el número. Si la plantilla no lo lleva, al final, y
 * sólo en el mensaje de "salió": en los demás no viene al caso.
 */
export function conSeguimiento(
  mensaje: { clave: string; texto: string },
  proveedor: string | null | undefined,
  numero: string | null | undefined,
): string {
  const { nombre, enlace } = infoEnvio(proveedor, numero)
  const extra = [
    nombre ? `Va por ${nombre}.` : null,
    enlace ? `Podés seguirlo acá: ${enlace}` : null,
  ].filter((x): x is string => x !== null)
  if (extra.length === 0) return mensaje.texto

  const codigo = numero?.trim()
  const renglones = mensaje.texto.split('\n')
  const i = codigo ? renglones.findIndex((r) => r.includes(codigo)) : -1
  if (i >= 0) renglones.splice(i + 1, 0, ...extra)
  else if (mensaje.clave === 'pedido_enviado') renglones.push(...extra)
  return renglones.join('\n')
}
