'use client'

import { useState, useTransition } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  ACEPTA_COMPROBANTES,
  BUCKET_COMPROBANTES,
  motivoComprobanteInvalido,
  rutaParaComprobante,
} from '@/lib/comprobantes'
import { borrarComprobante, registrarComprobante } from '@/app/(panel)/panel/pedidos/acciones'

export type Comprobante = { id: number; nombre: string }

/**
 * Sube el archivo directo del navegador al bucket, como las facturas y las
 * fotos. Después hay que registrarlo en el pago.
 */
export async function subirComprobante(
  pedidoId: number,
  archivo: File,
): Promise<{ path: string } | { error: string }> {
  const motivo = motivoComprobanteInvalido(archivo)
  if (motivo) return { error: `${archivo.name}: ${motivo}` }
  try {
    const path = rutaParaComprobante(pedidoId, archivo.name, Date.now())
    const { error } = await createClient()
      .storage.from(BUCKET_COMPROBANTES)
      .upload(path, archivo, { contentType: archivo.type, upsert: false })
    if (!error) return { path }
    return {
      error: error.message.includes('Bucket not found')
        ? 'Para adjuntar comprobantes falta correr supabase/comprobantes-pago.sql en Supabase.'
        : `No se pudo subir ${archivo.name}: ${error.message}`,
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo subir el comprobante.' }
  }
}

/** El botón de elegir archivo. No lleva `name`: el archivo no va en el formulario. */
export function ElegirComprobante({
  texto,
  className,
  deshabilitado,
  alElegir,
}: {
  texto: string
  className: string
  deshabilitado?: boolean
  alElegir: (archivo: File) => void
}) {
  return (
    <label className={`cursor-pointer focus-within:ring-1 focus-within:ring-stone-900 ${className}`}>
      <input
        type="file"
        accept={ACEPTA_COMPROBANTES}
        disabled={deshabilitado}
        onChange={(e) => {
          const archivo = e.target.files?.[0]
          // Vaciarlo deja volver a elegir el mismo archivo
          e.target.value = ''
          if (archivo) alElegir(archivo)
        }}
        className="sr-only"
      />
      {texto}
    </label>
  )
}

/** Los comprobantes de un pago ya anotado: verlos, sumar otro o borrarlos. */
export function ComprobantesPago({
  pedidoId,
  pagoId,
  comprobantes,
}: {
  pedidoId: number
  pagoId: number
  comprobantes: Comprobante[]
}) {
  const [pendiente, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const subir = (archivo: File) =>
    empezar(async () => {
      setError(null)
      const s = await subirComprobante(pedidoId, archivo)
      const r = 'error' in s ? s : await registrarComprobante(pedidoId, pagoId, s.path, archivo.name)
      if (r.error) setError(r.error)
    })

  const borrar = (c: Comprobante) => {
    if (!confirm(`¿Borrar el comprobante ${c.nombre}? El pago queda igual.`)) return
    empezar(async () => {
      setError(null)
      const r = await borrarComprobante(pedidoId, c.id)
      if (r.error) setError(r.error)
    })
  }

  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {comprobantes.map((c) => (
        <span key={c.id} className="inline-flex items-center gap-1">
          <a
            href={`/panel/pedidos/${pedidoId}/comprobante/${c.id}`}
            target="_blank"
            rel="noopener"
            title={c.nombre}
            className="max-w-48 truncate font-medium underline underline-offset-4"
          >
            {c.nombre}
          </a>
          <button
            type="button"
            disabled={pendiente}
            onClick={() => borrar(c)}
            aria-label={`Borrar el comprobante ${c.nombre}`}
            className="px-1 text-stone-400 hover:text-red-700 disabled:opacity-60"
          >
            ×
          </button>
        </span>
      ))}
      <ElegirComprobante
        texto={
          pendiente ? 'Un momento…' : comprobantes.length ? 'Sumar otro' : 'Adjuntar comprobante'
        }
        deshabilitado={pendiente}
        alElegir={subir}
        className="text-stone-500 underline underline-offset-4 hover:text-stone-900"
      />
      {error && (
        <span role="alert" className="text-red-700">
          {error}
        </span>
      )}
    </span>
  )
}
