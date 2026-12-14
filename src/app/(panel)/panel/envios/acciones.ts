'use server'

import { requireAdmin } from '@/lib/auth'
import { aNumero } from '@/lib/format'
import {
  cotizarEnvio,
  normalizarCP,
  LIMITES,
  type Cotizacion,
} from '@/lib/correo-argentino'

export type EstadoCotizacion = {
  error?: string
  cotizaciones?: Cotizacion[]
  validoHasta?: string | null
  /** Lo que se cotizó, para mostrarlo arriba del resultado. */
  resumen?: string
  valores?: Record<string, string>
}

export async function cotizar(
  _prev: EstadoCotizacion,
  formData: FormData,
): Promise<EstadoCotizacion> {
  await requireAdmin()

  const campos = ['cp_origen', 'cp_destino', 'peso_kg', 'alto', 'ancho', 'largo']
  const valores = Object.fromEntries(
    campos.map((k) => [k, String(formData.get(k) ?? '').trim()]),
  )
  const falla = (error: string) => ({ error, valores })

  const cpOrigen = normalizarCP(valores.cp_origen)
  const cpDestino = normalizarCP(valores.cp_destino)
  if (!cpOrigen) return falla('El CP de origen no se entiende. Poné los 4 números, ej. 1842.')
  if (!cpDestino) return falla('El CP de destino no se entiende. Poné los 4 números, ej. 5000.')

  const pesoKg = aNumero(valores.peso_kg)
  const pesoGramos = Math.round(pesoKg * 1000)
  if (!Number.isFinite(pesoKg) || pesoGramos < 1) return falla('Poné cuánto pesa el paquete.')
  if (pesoGramos > LIMITES.pesoGramos) {
    return falla(`El Correo acepta hasta ${LIMITES.pesoGramos / 1000} kg por paquete.`)
  }

  const medidas = { alto: 0, ancho: 0, largo: 0 }
  for (const k of ['alto', 'ancho', 'largo'] as const) {
    const n = aNumero(valores[k])
    if (!Number.isFinite(n) || n <= 0) return falla(`Poné el ${k} del paquete en centímetros.`)
    if (n > LIMITES.ladoCm) return falla(`Ningún lado puede pasar de ${LIMITES.ladoCm} cm.`)
    // El Correo las toma en centímetros enteros: se redondea para arriba acá
    // también, así la suma de lados se controla igual que la controla él.
    medidas[k] = Math.ceil(n)
  }
  if (medidas.alto + medidas.ancho + medidas.largo > LIMITES.sumaLadosCm) {
    return falla(`Alto + ancho + largo no puede pasar de ${LIMITES.sumaLadosCm} cm.`)
  }

  const r = await cotizarEnvio({
    cpOrigen,
    cpDestino,
    paquete: { pesoGramos, ...medidas },
  })
  if (!r.ok) return falla(r.error)

  return {
    cotizaciones: r.cotizaciones,
    validoHasta: r.validoHasta,
    resumen: `${cpOrigen} → ${cpDestino} · ${pesoKg.toLocaleString('es-AR')} kg · ${medidas.alto}×${medidas.ancho}×${medidas.largo} cm`,
    valores,
  }
}
