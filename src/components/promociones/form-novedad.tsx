'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  guardarNovedad,
  type EstadoNovedad,
} from '@/app/(panel)/panel/promociones/acciones-novedades'
import { CarruselAnuncios } from '@/components/portal/carrusel-anuncios'
import { Foto } from '@/components/foto'
import { achicarFoto } from '@/lib/achicar-foto'
import { BUCKET, motivoArchivoInvalido, urlDeFoto } from '@/lib/imagenes'
import { aAnuncio, rutaFotoNovedad, type Novedad } from '@/lib/novedades'
import { createClient } from '@/lib/supabase/client'

const inicial: EstadoNovedad = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

/** "2026-12-31T23:59:59-03:00" → "2026-12-31", en hora de Argentina. */
function aDia(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}

type Datos = Pick<
  Novedad,
  | 'tipo'
  | 'tema'
  | 'etiqueta'
  | 'titulo'
  | 'destacado'
  | 'bajada'
  | 'boton_texto'
  | 'boton_href'
  | 'foto'
  | 'foto_movil'
  | 'alt'
  | 'href'
>

/**
 * Alta y edición de una lámina del banner de novedades, con la vista previa
 * al lado tal como sale en la tienda.
 */
export function FormNovedad({ novedad }: { novedad?: Novedad }) {
  const router = useRouter()
  const [estado, accion, pendiente] = useActionState(guardarNovedad, inicial)
  const [d, setD] = useState<Datos>({
    tipo: novedad?.tipo ?? 'texto',
    tema: novedad?.tema ?? 'oscuro',
    etiqueta: novedad?.etiqueta ?? '',
    titulo: novedad?.titulo ?? '',
    destacado: novedad?.destacado ?? '',
    bajada: novedad?.bajada ?? '',
    boton_texto: novedad?.boton_texto ?? '',
    boton_href: novedad?.boton_href ?? '',
    foto: novedad?.foto ?? '',
    foto_movil: novedad?.foto_movil ?? '',
    alt: novedad?.alt ?? '',
    href: novedad?.href ?? '',
  })
  const poner = (k: keyof Datos) => (v: string) => setD((x) => ({ ...x, [k]: v }))
  const entrada = (k: keyof Datos) => ({
    name: k,
    value: d[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => poner(k)(e.target.value),
  })

  // Recién creada: se cierra el formulario y vuelve a la lista, con el aviso.
  useEffect(() => {
    if (!novedad && estado.id && estado.ok)
      router.replace(`/panel/promociones?novedadCreada=${estado.id}#novedades`)
  }, [estado, novedad, router])

  const imagen = d.tipo === 'imagen'
  const lamina = aAnuncio({ ...d, id: novedad?.id ?? 0 })

  return (
    <form action={accion} className="space-y-4">
      {novedad && <input type="hidden" name="id" value={novedad.id} />}
      <input type="hidden" name="foto" value={d.foto ?? ''} />
      <input type="hidden" name="foto_movil" value={d.foto_movil ?? ''} />

      <div className="flex flex-wrap gap-4">
        <fieldset className="flex items-center gap-3 text-sm">
          <legend className="sr-only">Clase de lámina</legend>
          {(
            [
              ['texto', 'Texto con la marca'],
              ['imagen', 'Imagen propia (Canva…)'],
            ] as const
          ).map(([v, t]) => (
            <label key={v} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="tipo"
                value={v}
                checked={d.tipo === v}
                onChange={() => poner('tipo')(v)}
              />
              {t}
            </label>
          ))}
        </fieldset>
        {!imagen && (
          <fieldset className="flex items-center gap-3 text-sm text-stone-600">
            <legend className="sr-only">Fondo</legend>
            Fondo:
            {(
              [
                ['oscuro', 'Oscuro'],
                ['claro', 'Crema'],
              ] as const
            ).map(([v, t]) => (
              <label key={v} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="tema"
                  value={v}
                  checked={d.tema === v}
                  onChange={() => poner('tema')(v)}
                />
                {t}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      {imagen ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SubirFoto
            etiqueta="Imagen del banner"
            ayuda="Bien apaisada: unos 1600 × 500."
            valor={d.foto}
            onCambio={poner('foto')}
          />
          <SubirFoto
            etiqueta="Versión para el celular"
            ayuda="Opcional. Más cuadrada: unos 800 × 600."
            valor={d.foto_movil}
            onCambio={poner('foto_movil')}
          />
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">Qué dice la imagen</span>
            <input
              {...entrada('alt')}
              placeholder="Liquidación de decants 8 ml: 50 unidades a $20.000"
              className={campo}
            />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">
              A dónde lleva al tocarla <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <input {...entrada('href')} placeholder="#promociones" className={campo} />
          </label>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">
              Rótulo de arriba <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <input
              {...entrada('etiqueta')}
              placeholder="Novedad · Liquidación · Hasta agotar stock"
              className={campo}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Título</span>
            <input {...entrada('titulo')} required placeholder="Decants básicos 8 ml" className={campo} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">
              Destacado en dorado <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <input {...entrada('destacado')} placeholder="en liquidación." className={campo} />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">
              Bajada <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <textarea
              {...entrada('bajada')}
              rows={2}
              placeholder="Tapa negra o transparente: **50 unidades a $20.000**."
              className={campo}
            />
            <span className="mt-1 block text-xs text-stone-400">
              Lo que pongas entre **dobles asteriscos** sale en dorado.
            </span>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">
              Texto del botón <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <input {...entrada('boton_texto')} placeholder="Ver la promo" className={campo} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">A dónde lleva el botón</span>
            <input {...entrada('boton_href')} placeholder="#promociones" className={campo} />
            <span className="mt-1 block text-xs text-stone-400">
              #promociones, #productos o un link completo.
            </span>
          </label>
          <SubirFoto
            etiqueta="Foto a la derecha"
            ayuda="Opcional. Mejor PNG o WebP con fondo transparente. Sólo se ve en pantallas anchas."
            valor={d.foto}
            onCambio={poner('foto')}
          />
          {d.foto && (
            <label className="text-sm">
              <span className="mb-1 block font-medium">Qué muestra la foto</span>
              <input {...entrada('alt')} placeholder="Decants de vidrio de 8 ml" className={campo} />
            </label>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Desde <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input type="date" name="desde" defaultValue={aDia(novedad?.desde ?? null)} className={campo} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Hasta <span className="font-normal text-stone-400">(opcional, inclusive)</span>
          </span>
          <input type="date" name="hasta" defaultValue={aDia(novedad?.hasta ?? null)} className={campo} />
        </label>
        <div className="flex items-end gap-4 pb-1.5">
          <label className="flex items-center gap-2 text-sm">
            <input type="hidden" name="activa" value="0" />
            <input
              type="checkbox"
              name="activa"
              value="1"
              defaultChecked={novedad?.activa ?? true}
              className="h-4 w-4"
            />
            Prendida
          </label>
          <label className="flex items-center gap-2 text-sm text-stone-600">
            Orden
            <input
              name="orden"
              type="number"
              defaultValue={novedad?.orden ?? 0}
              className="w-20 rounded-md border border-stone-300 px-2 py-1 text-sm"
            />
          </label>
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-400">
          Vista previa
        </p>
        {lamina ? (
          <div className="marca overflow-hidden rounded-md border border-stone-200 px-4 sm:px-6 lg:px-10">
            <CarruselAnuncios anuncios={[lamina]} compacto />
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-stone-300 px-4 py-8 text-center text-sm text-stone-400">
            {imagen ? 'Subí la imagen para verla.' : 'Escribí el título para verla.'}
          </p>
        )}
      </div>

      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {estado.ok}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : novedad ? 'Guardar cambios' : 'Crear novedad'}
      </button>
    </form>
  )
}

/**
 * Elegir una foto: va directo del navegador al bucket y el formulario se
 * queda con la ruta. Se guarda en la novedad recién al apretar Guardar.
 */
function SubirFoto({
  etiqueta,
  ayuda,
  valor,
  onCambio,
}: {
  etiqueta: string
  ayuda: string
  valor: string | null
  onCambio: (path: string) => void
}) {
  const archivo = useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = urlDeFoto(valor)

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const elegido = e.target.files?.[0]
    if (!elegido) return
    setError(null)
    setSubiendo(true)
    try {
      // Las láminas ocupan todo el ancho: un poco más grandes que un producto.
      const f = await achicarFoto(elegido, 1920)
      const motivo = motivoArchivoInvalido(f)
      if (motivo) {
        setError(motivo)
        return
      }
      const path = rutaFotoNovedad(f.name, Date.now())
      const { error: eSubida } = await createClient()
        .storage.from(BUCKET)
        .upload(path, f, { cacheControl: '31536000', upsert: false })
      if (eSubida) setError(`No se pudo subir: ${eSubida.message}`)
      else onCambio(path)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la foto.')
    } finally {
      setSubiendo(false)
      if (archivo.current) archivo.current.value = ''
    }
  }

  return (
    <div className="text-sm">
      <span className="mb-1 block font-medium">{etiqueta}</span>
      <div className="flex items-center gap-3">
        {url && (
          <Foto
            src={url}
            alt=""
            sizes="80px"
            className="h-14 w-20 rounded border border-stone-200 bg-stone-50 object-contain"
          />
        )}
        <label className="cursor-pointer rounded-md border border-stone-300 px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100">
          {subiendo ? 'Subiendo…' : url ? 'Cambiar' : 'Elegir archivo'}
          <input
            ref={archivo}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={alElegir}
            disabled={subiendo}
            className="sr-only"
          />
        </label>
        {url && !subiendo && (
          <button
            type="button"
            onClick={() => onCambio('')}
            className="text-xs text-stone-400 hover:text-red-700"
          >
            Quitar
          </button>
        )}
      </div>
      <span className="mt-1 block text-xs text-stone-400">{ayuda}</span>
      {error && <span className="mt-1 block text-xs text-red-700">{error}</span>}
    </div>
  )
}
