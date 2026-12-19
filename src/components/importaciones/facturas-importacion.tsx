'use client'

import { useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  ACEPTA_FACTURAS,
  BUCKET_FACTURAS,
  TIPOS_DE_FACTURA,
  motivoFacturaInvalida,
  rutaParaFactura,
  tamanoLegible,
} from '@/lib/facturas'
import { borrarFactura, registrarFactura } from '@/app/(panel)/panel/importaciones/acciones'

export type Factura = {
  id: number
  nombre: string
  descripcion: string | null
  tipo: string | null
  tamano: number | null
  /** Ya formateada en el servidor, para no depender de la zona del navegador. */
  subida: string
  quien: string | null
}

const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900'

/**
 * El historial de facturas del embarque. Se pueden subir en cualquier momento,
 * también después de recibirlo: la factura definitiva o la del despachante
 * suelen llegar tarde.
 *
 * Como las fotos del catálogo, el archivo va directo del navegador al bucket y
 * después se registra en la base; así no viaja dos veces.
 */
export function FacturasImportacion({
  importacionId,
  facturas,
}: {
  importacionId: number
  facturas: Factura[]
}) {
  const entrada = useRef<HTMLInputElement>(null)
  const [descripcion, setDescripcion] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [borrando, setBorrando] = useState<number | null>(null)

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    if (archivos.length === 0) return

    setError(null)
    setOk(null)
    setSubiendo(true)
    let subidas = 0

    try {
      const supabase = createClient()

      for (const archivo of archivos) {
        const motivo = motivoFacturaInvalida(archivo)
        if (motivo) {
          setError(`${archivo.name}: ${motivo}`)
          continue
        }

        const path = rutaParaFactura(
          importacionId,
          archivo.name,
          Date.now() + Math.floor(performance.now()),
        )
        const { error: eSubida } = await supabase.storage
          .from(BUCKET_FACTURAS)
          .upload(path, archivo, { contentType: archivo.type, upsert: false })

        if (eSubida) {
          setError(
            eSubida.message.includes('Bucket not found')
              ? 'No existe el bucket "facturas". Corré supabase/facturas-importacion.sql en Supabase.'
              : `No se pudo subir ${archivo.name}: ${eSubida.message}`,
          )
          continue
        }

        const datos = new FormData()
        datos.set('importacion_id', String(importacionId))
        datos.set('path', path)
        datos.set('nombre', archivo.name)
        datos.set('descripcion', descripcion)
        datos.set('tipo', archivo.type)
        datos.set('tamano', String(archivo.size))

        const r = await registrarFactura({}, datos)
        if (r.error) setError(r.error)
        else subidas++
      }

      if (subidas > 0) {
        setOk(subidas === 1 ? 'Factura guardada.' : `${subidas} facturas guardadas.`)
        setDescripcion('')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la factura.')
    } finally {
      setSubiendo(false)
      if (entrada.current) entrada.current.value = ''
    }
  }

  const href = (id: number) => `/panel/importaciones/${importacionId}/factura/${id}`

  return (
    <div className="space-y-4">
      {facturas.length === 0 ? (
        <p className="text-sm text-stone-500">
          Todavía no tiene facturas. Podés subir la proforma, la definitiva, la
          del flete o la del despachante: quedan todas guardadas.
        </p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {facturas.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <div className="min-w-0">
                <a
                  href={href(f.id)}
                  target="_blank"
                  rel="noopener"
                  className="break-all text-sm font-medium underline-offset-4 hover:underline"
                >
                  {f.nombre}
                </a>
                {f.descripcion && (
                  <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-600">
                    {f.descripcion}
                  </span>
                )}
                <p className="text-xs text-stone-500">
                  {f.subida}
                  {f.quien && ` · ${f.quien}`}
                  {f.tipo && TIPOS_DE_FACTURA[f.tipo] && ` · ${TIPOS_DE_FACTURA[f.tipo]}`}
                  {f.tamano ? ` · ${tamanoLegible(f.tamano)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <a
                  href={`${href(f.id)}?descargar=1`}
                  className="text-stone-600 underline-offset-4 hover:text-stone-900 hover:underline"
                >
                  Descargar
                </a>
                {borrando === f.id ? (
                  <form action={borrarFactura} className="flex items-center gap-2">
                    <input type="hidden" name="factura_id" value={f.id} />
                    <input type="hidden" name="importacion_id" value={importacionId} />
                    <span className="text-stone-500">¿Borrarla?</span>
                    <button type="submit" className="font-medium text-red-700 hover:underline">
                      Sí, borrar
                    </button>
                    <button
                      type="button"
                      onClick={() => setBorrando(null)}
                      className="text-stone-500 hover:text-stone-900"
                    >
                      No
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBorrando(f.id)}
                    className="text-stone-400 hover:text-red-700"
                  >
                    Borrar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="block w-full max-w-xs text-xs text-stone-500">
          Qué es (opcional)
          <input
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Proforma, factura final, flete…"
            maxLength={80}
            list="tipos-factura"
            className={`${campo} mt-1`}
          />
          <datalist id="tipos-factura">
            <option value="Proforma" />
            <option value="Factura final" />
            <option value="Flete" />
            <option value="Despachante" />
            <option value="Impuestos" />
          </datalist>
        </label>
        <label className="inline-flex cursor-pointer items-center rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:border-stone-900">
          <input
            ref={entrada}
            type="file"
            accept={ACEPTA_FACTURAS}
            multiple
            onChange={(e) => void alElegir(e)}
            disabled={subiendo}
            className="sr-only"
          />
          {subiendo ? 'Subiendo…' : 'Subir factura'}
        </label>
        <span className="text-[11px] text-stone-400">PDF, imagen o Excel · hasta 15 MB</span>
      </div>

      {ok && (
        <p role="status" className="text-xs text-emerald-700">
          {ok}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
