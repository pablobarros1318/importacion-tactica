'use client'

import { CampoDecimal } from '@/components/campo-decimal'
import { useActionState, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  autoguardarItems,
  guardarItems,
  type EstadoImp,
} from '@/app/(panel)/panel/importaciones/acciones'
import { pesos, aNumero, dolares } from '@/lib/format'
import { ComboBusqueda } from '@/components/combo-busqueda'

const inicial: EstadoImp = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900'

export type OpcionSku = { sku: string; nombre: string }
export type Renglon = { sku: string; cantidad: string; costo: string }

/**
 * Cada renglón lleva un id propio y estable. Con el índice como `key`, quitar
 * un renglón del medio dejaba al buscador de producto con el valor del
 * renglón que estaba antes en ese lugar: se veía y se enviaba otro producto.
 */
type Fila = Renglon & { uid: number }

let proximoUid = 1
const conUid = (r: Renglon): Fila => ({ ...r, uid: proximoUid++ })
const vacia = (): Fila => conUid({ sku: '', cantidad: '', costo: '' })

const completa = (r: Renglon) => r.sku.trim() !== '' && aNumero(r.cantidad) > 0
const enBlanco = (r: Renglon) => !r.sku.trim() && !r.cantidad.trim() && !r.costo.trim()

/** Lo que viaja a la base, normalizado para poder comparar si cambió algo. */
const paraGuardar = (filas: Renglon[]) =>
  filas
    .filter(completa)
    .map((r) => ({ sku: r.sku.trim().toUpperCase(), cantidad: r.cantidad, costo: r.costo }))
const firma = (filas: Renglon[]) =>
  JSON.stringify(
    paraGuardar(filas)
      .map((r) => [r.sku, aNumero(r.cantidad), aNumero(r.costo) || 0])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  )

const claveBorrador = (id: number) => `importacion-renglones-${id}`

/**
 * Al volver a la ficha: lo guardado en la base manda, y del borrador local se
 * recupera lo que la base todavía no tiene —renglones a medio cargar (sin
 * producto o sin cantidad) o que no llegaron a guardarse—.
 */
function recuperar(guardados: Renglon[], borrador: Renglon[]): Fila[] {
  const enBase = new Set(guardados.map((r) => r.sku.trim().toUpperCase()))
  const pendientes = borrador.filter(
    (r) => !enBlanco(r) && (!completa(r) || !enBase.has(r.sku.trim().toUpperCase())),
  )
  const filas = [...guardados, ...pendientes].map(conUid)
  return filas.length ? filas : [vacia()]
}

type Autoguardado =
  | { estado: 'quieto' }
  | { estado: 'guardando' }
  | { estado: 'guardado'; hora: string }
  | { estado: 'error'; mensaje: string }

export function EditorItems({
  importacionId,
  opciones,
  items,
  moneda,
  tipoCambio,
}: {
  importacionId: number
  opciones: OpcionSku[]
  items: Renglon[]
  /** En qué se cargan los costos de este embarque. */
  moneda: 'USD' | 'ARS'
  /** El dólar de hoy, para estimar en pesos (en pesos, 1). */
  tipoCambio: number
}) {
  const enUsd = moneda === 'USD'
  const router = useRouter()
  const [estado, accion, pendiente] = useActionState(guardarItems, inicial)
  const [filas, setFilas] = useState<Fila[]>(() =>
    items.length ? items.map(conUid) : [vacia()],
  )
  // El borrador local se lee recién en el navegador, después de montar.
  const [restaurado, setRestaurado] = useState(false)
  const [auto, setAuto] = useState<Autoguardado>({ estado: 'quieto' })

  const filasRef = useRef(filas)
  filasRef.current = filas
  // Lo último que quedó en la base, para no guardar dos veces lo mismo.
  const ultimaFirma = useRef(firma(items))
  const enVuelo = useRef(false)
  const otraVez = useRef(false)

  const guardarAhora = useCallback(async () => {
    if (enVuelo.current) {
      otraVez.current = true
      return
    }
    const actuales = filasRef.current
    const f = firma(actuales)
    if (f === ultimaFirma.current || paraGuardar(actuales).length === 0) return

    enVuelo.current = true
    setAuto({ estado: 'guardando' })
    try {
      const r = await autoguardarItems(importacionId, paraGuardar(actuales))
      if (r.error) {
        setAuto({ estado: 'error', mensaje: r.error })
      } else {
        ultimaFirma.current = f
        setAuto({
          estado: 'guardado',
          hora: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        })
      }
    } catch {
      setAuto({
        estado: 'error',
        mensaje: 'No se pudo guardar (¿sin conexión?). Queda guardado en este navegador.',
      })
    } finally {
      enVuelo.current = false
      if (otraVez.current) {
        otraVez.current = false
        void guardarAhora()
      }
    }
  }, [importacionId])

  // Al montar: recuperar lo que había quedado a medio cargar en este navegador.
  useEffect(() => {
    try {
      const crudo = window.localStorage.getItem(claveBorrador(importacionId))
      if (crudo) {
        const borrador = JSON.parse(crudo) as Renglon[]
        if (Array.isArray(borrador) && borrador.length) setFilas(recuperar(items, borrador))
      }
    } catch {
      // Un borrador ilegible no puede trabar la carga.
    }
    setRestaurado(true)
    // Sólo al montar: después, la pantalla manda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cada cambio: al borrador local enseguida, y a la base un momento después
  // de que se deja de escribir.
  useEffect(() => {
    if (!restaurado) return
    try {
      const datos: Renglon[] = filas
        .filter((r) => !enBlanco(r))
        .map(({ sku, cantidad, costo }) => ({ sku, cantidad, costo }))
      if (datos.length) {
        window.localStorage.setItem(claveBorrador(importacionId), JSON.stringify(datos))
      } else {
        window.localStorage.removeItem(claveBorrador(importacionId))
      }
    } catch {
      // Sin localStorage (modo privado lleno, etc.) queda el autoguardado.
    }
    const t = setTimeout(() => void guardarAhora(), 1500)
    return () => clearTimeout(t)
  }, [filas, restaurado, importacionId, guardarAhora])

  // Si se va de la ficha (a Catálogo, por ejemplo) antes de que pase el
  // momento de espera, se guarda igual al salir.
  useEffect(() => () => void guardarAhora(), [guardarAhora])

  // Cerrar la pestaña con cambios sin subir: que el navegador avise.
  useEffect(() => {
    const alSalir = (e: BeforeUnloadEvent) => {
      if (enVuelo.current || firma(filasRef.current) !== ultimaFirma.current) {
        void guardarAhora()
        e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', alSalir)
    return () => window.removeEventListener('beforeunload', alSalir)
  }, [guardarAhora])

  // Al guardar con el botón, eso ya es lo que quedó en la base.
  useEffect(() => {
    if (estado.ok) ultimaFirma.current = firma(filasRef.current)
  }, [estado])

  // Producto nuevo creado en otra pestaña: al volver a ésta se trae la lista
  // de productos actualizada, sin perder lo cargado.
  const esperandoCatalogo = useRef(false)
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible' && esperandoCatalogo.current) {
        esperandoCatalogo.current = false
        router.refresh()
      }
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [router])

  const cambiar = (uid: number, k: keyof Renglon, v: string) =>
    setFilas((f) => f.map((x) => (x.uid === uid ? { ...x, [k]: v } : x)))

  const unidades = filas.reduce((a, f) => a + (Number(f.cantidad) || 0), 0)
  // En la moneda del embarque; en pesos se estima con el dólar de hoy.
  const mercaderia = filas.reduce(
    (a, f) => a + (Number(f.cantidad) || 0) * (aNumero(f.costo) || 0),
    0,
  )

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="importacion_id" value={importacionId} />

      {filas.map((f, i) => (
        <div key={f.uid} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">
            {i === 0 && <span className="mb-1 block text-xs text-stone-500">Producto</span>}
            <ComboBusqueda
              name="item_sku"
              etiqueta="Buscar el producto por nombre o SKU"
              requerido
              valorInicial={f.sku}
              alElegir={(v) => cambiar(f.uid, 'sku', v)}
              opciones={opciones.map((o) => ({
                valor: o.sku,
                etiqueta: o.nombre,
                detalle: o.sku,
              }))}
            />
          </label>

          <label className="w-28 text-sm">
            {i === 0 && <span className="mb-1 block text-xs text-stone-500">Unidades</span>}
            <input
              type="text"
              inputMode="decimal"
              name="item_cantidad"
              min="1"
              required
              value={f.cantidad}
              onChange={(e) => cambiar(f.uid, 'cantidad', e.target.value)}
              className={campo}
            />
          </label>

          <label className="w-32 text-sm">
            {i === 0 && (
              <span className="mb-1 block text-xs text-stone-500">
                Costo unitario {enUsd ? 'en US$' : 'en $'}
              </span>
            )}
            <CampoDecimal
              name="item_costo"
              value={f.costo}
              onChange={(v) => cambiar(f.uid, 'costo', v)}
              className={campo}
            />
          </label>

          <span className="mb-2 w-28 text-xs tabular-nums text-stone-500">
            {Number(f.cantidad) > 0 && aNumero(f.costo) > 0
              ? enUsd
                ? `${dolares(aNumero(f.cantidad) * aNumero(f.costo))}${tipoCambio > 1 ? ` ≈ ${pesos(aNumero(f.cantidad) * aNumero(f.costo) * tipoCambio)}` : ''}`
                : pesos(aNumero(f.cantidad) * aNumero(f.costo))
              : ''}
          </span>

          <button
            type="button"
            onClick={() =>
              setFilas((x) => (x.length === 1 ? x : x.filter((y) => y.uid !== f.uid)))
            }
            disabled={filas.length === 1}
            aria-label="Quitar renglón"
            className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-30"
          >
            ✕
          </button>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setFilas((f) => [...f, vacia()])}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Agregar producto
        </button>
        <a
          href="/panel/catalogo/nuevo"
          target="_blank"
          rel="noopener"
          onClick={() => {
            esperandoCatalogo.current = true
          }}
          className="text-sm text-stone-500 underline underline-offset-4 hover:text-stone-900"
        >
          ¿No está? Crealo en Catálogo ↗
        </a>
        {unidades > 0 && (
          <span className="text-xs text-stone-500">
            {unidades.toLocaleString('es-AR')} unidades · mercadería{' '}
            {enUsd ? (
              <>
                {dolares(mercaderia)}
                {tipoCambio > 1 && ` ≈ ${pesos(mercaderia * tipoCambio)} con el dólar de hoy`}
              </>
            ) : (
              pesos(mercaderia)
            )}
          </span>
        )}
      </div>

      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {estado.ok}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar renglones'}
        </button>
        <span aria-live="polite" className="text-xs">
          {auto.estado === 'guardando' && (
            <span className="text-stone-500">Guardando automáticamente…</span>
          )}
          {auto.estado === 'guardado' && (
            <span className="text-stone-500">
              Guardado automáticamente a las {auto.hora}. Los renglones a medio
              cargar quedan en este navegador.
            </span>
          )}
          {auto.estado === 'error' && (
            <span className="text-amber-700">
              No se pudo guardar automáticamente: {auto.mensaje}
            </span>
          )}
        </span>
      </div>
    </form>
  )
}
