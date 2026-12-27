import { nombreUnico } from '@/lib/facturas'

/**
 * Los comprobantes de transferencia viven en el bucket PRIVADO `comprobantes`
 * (supabase/comprobantes-pago.sql), una carpeta por pedido. Igual que las
 * facturas: en la base va la ruta y se abren con un link firmado.
 */
export const BUCKET_COMPROBANTES = 'comprobantes'

const TIPOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']

export const ACEPTA_COMPROBANTES = '.pdf,.jpg,.jpeg,.png,.webp,.heic,' + TIPOS.join(',')

export function motivoComprobanteInvalido(archivo: File): string | null {
  if (!TIPOS.includes(archivo.type)) return 'Tiene que ser un PDF o una imagen (JPG, PNG, WebP).'
  // El mismo tope que tiene el bucket.
  if (archivo.size > 10 * 1024 * 1024) {
    return `Pesa ${(archivo.size / 1024 / 1024).toFixed(1)} MB y el máximo son 10 MB.`
  }
  return null
}

export const carpetaDelPedido = (pedidoId: number) => `pedido-${pedidoId}/`

export function rutaParaComprobante(pedidoId: number, nombre: string, ahora: number): string {
  return carpetaDelPedido(pedidoId) + nombreUnico(nombre, ahora, 'comprobante')
}
