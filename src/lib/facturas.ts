/**
 * Las facturas de cada embarque viven en el bucket PRIVADO `facturas` de
 * Supabase Storage (supabase/facturas-importacion.sql), una carpeta por
 * embarque. En la base se guarda la ruta; para abrirlas el panel pide un link
 * firmado de corta duración, así nunca hay una dirección pública dando vueltas.
 */

export const BUCKET_FACTURAS = 'facturas'

export const TIPOS_DE_FACTURA: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/heic': 'HEIC',
  'application/vnd.ms-excel': 'Excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
}

export const ACEPTA_FACTURAS =
  '.pdf,.jpg,.jpeg,.png,.webp,.heic,.xls,.xlsx,' + Object.keys(TIPOS_DE_FACTURA).join(',')

/** Tope: 15 MB, el mismo que tiene el bucket. */
export const MAX_BYTES_FACTURA = 15 * 1024 * 1024

export function motivoFacturaInvalida(archivo: File): string | null {
  if (!TIPOS_DE_FACTURA[archivo.type]) {
    return 'Tiene que ser un PDF, una imagen (JPG, PNG, WebP) o un Excel.'
  }
  if (archivo.size > MAX_BYTES_FACTURA) {
    const mb = (archivo.size / 1024 / 1024).toFixed(1)
    return `Pesa ${mb} MB y el máximo son 15 MB.`
  }
  return null
}

/**
 * `importacion-12/factura-final-lzx9k2.pdf`. El nombre original va adelante
 * para que el bucket se entienda sin mirar la base, y el sufijo de tiempo
 * evita que dos archivos con el mismo nombre se pisen.
 */
export function rutaParaFactura(importacionId: number, nombreOriginal: string, ahora: number): string {
  return `importacion-${importacionId}/${nombreUnico(nombreOriginal, ahora, 'factura')}`
}

/** `Factura Final.pdf` → `factura-final-lzx9k2.pdf`. */
export function nombreUnico(nombreOriginal: string, ahora: number, porDefecto: string): string {
  const partes = nombreOriginal.split('.')
  const ext = partes.length > 1 ? partes.pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : ''
  const base =
    partes
      .join('.')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || porDefecto
  return `${base}-${ahora.toString(36)}${ext ? `.${ext}` : ''}`
}

export function tamanoLegible(bytes: number | null | undefined): string {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
