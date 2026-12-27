'use client'

import { useActionState, useState } from 'react'
import {
  crearTransferencia,
  transferir,
  type EstadoTrf,
} from '@/app/(panel)/panel/transferencias/acciones'
import { aNumero, numero } from '@/lib/format'
import { cantidad, esGranel } from '@/lib/unidades'
import { aproxPack, redondo, tamanioPack, type Medida } from '@/lib/packs'
import { ComboBusqueda } from '@/components/combo-busqueda'

const inicial: EstadoTrf = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900'

export type Sede = { id: number; nombre: string }
export type Disponible = { sku: string; nombre: string; sede_id: number; disponible: number }
/** Packs armados libres —no comprometidos con pedidos ni otras transferencias—. */
export type PackLibre = { sku: string; sede_id: number; tamanio: number; libres: number }

type Fila = {
  sku: string
  cantidad: string
  /** Por tamaño de pack, cuántos van. Sólo si el producto tiene packs. */
  packs: Record<number, string>
  /** Con packs, lo que va suelto aparte. */
  sueltas: string
}

const filaVacia = (sku = '', cantidad = ''): Fila => ({ sku, cantidad, packs: {}, sueltas: '' })
const entero = (v: string) => (/^\d*$/.test(v) ? v : null)

export function FormTransferencia({
  sedes,
  origenPorDefecto,
  disponibles,
  packsLibres = [],
  medidas = {},
  skuInicial,
  cantidadInicial,
}: {
  sedes: Sede[]
  origenPorDefecto: number
  disponibles: Disponible[]
  packsLibres?: PackLibre[]
  /** Por SKU, lo que no se cuenta de a uno. */
  medidas?: Record<string, Medida>
  /** Viene de la sugerencia del inicio: llega con el renglón ya elegido. */
  skuInicial?: string
  cantidadInicial?: number
}) {
  const [estado, accion, pendiente] = useActionState(crearTransferencia, inicial)
  const [origen, setOrigen] = useState(origenPorDefecto)
  const [filas, setFilas] = useState<Fila[]>([
    filaVacia(skuInicial ?? '', cantidadInicial ? String(cantidadInicial) : ''),
  ])

  const destino = sedes.find((s) => s.id !== origen)?.id ?? 0
  const delOrigen = disponibles.filter(
    (d) => Number(d.sede_id) === Number(origen) && Number(d.disponible) > 0,
  )

  const cambiar = (i: number, cambio: Partial<Fila>) =>
    setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...cambio } : x)))

  const hayDe = (sku: string) =>
    Number(delOrigen.find((d) => d.sku === sku)?.disponible ?? 0)

  // Los packs libres de un producto en el origen, del más grande al más chico
  const packsDe = (sku: string) =>
    packsLibres
      .filter((p) => p.sku === sku && Number(p.sede_id) === Number(origen) && Number(p.libres) > 0)
      .map((p) => ({ tamanio: Number(p.tamanio), libres: Number(p.libres) }))
      .sort((a, b) => b.tamanio - a.tamanio)

  // Con packs, la cantidad del renglón es la suma: packs × tamaño + sueltas
  const unidadesDe = (f: Fila) => {
    const tam = packsDe(f.sku)
    if (tam.length === 0) return Number(f.cantidad.replace(',', '.')) || 0
    return redondo(
      tam.reduce((a, t) => a + t.tamanio * (Number(f.packs[t.tamanio]) || 0), 0) +
        (aNumero(f.sueltas) || 0),
    )
  }
  const packsJson = (f: Fila) => {
    const tam = packsDe(f.sku)
    const o: Record<string, number> = {}
    for (const t of tam) {
      const n = Number(f.packs[t.tamanio]) || 0
      if (n > 0) o[t.tamanio] = n
    }
    return Object.keys(o).length ? JSON.stringify(o) : ''
  }

  return (
    <form action={accion} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Desde</span>
          <select
            name="sede_origen_id"
            value={origen}
            onChange={(e) => {
              setOrigen(Number(e.target.value))
              setFilas([filaVacia()])
            }}
            className={campo}
          >
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">Hacia</span>
          <select name="sede_destino_id" defaultValue={destino} key={destino} className={campo}>
            {sedes
              .filter((s) => s.id !== origen)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Nota <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input name="notas" placeholder="lo llevo el sábado" className={campo} />
        </label>
      </div>

      <div className="space-y-2">
        {filas.map((f, i) => {
          const tam = packsDe(f.sku)
          const unidades = unidadesDe(f)
          const medida = medidas[f.sku] ?? {}
          const granel = esGranel(medida.unidad)
          return (
            <div key={i} className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">
                  {i === 0 && <span className="mb-1 block text-xs text-stone-500">Producto</span>}
                  <ComboBusqueda
                    name="item_sku"
                    etiqueta="Buscar el producto por nombre o SKU"
                    requerido
                    valorInicial={f.sku}
                    alElegir={(v) => cambiar(i, { sku: v, packs: {}, sueltas: '' })}
                    opciones={delOrigen.map((d) => ({
                      valor: d.sku,
                      etiqueta: d.nombre,
                      detalle: `${d.sku} · hay ${
                        medidas[d.sku]
                          ? cantidad(Number(d.disponible), medidas[d.sku].unidad)
                          : numero(Number(d.disponible))
                      }`,
                    }))}
                  />
                </label>

                {/* La cantidad viaja siempre en unidades. Con packs se calcula. */}
                <input type="hidden" name="item_packs" value={packsJson(f)} />
                {tam.length > 0 && (
                  <input type="hidden" name="item_cantidad" value={unidades ? String(unidades).replace('.', ',') : ''} />
                )}

                <label className="w-32 text-sm">
                  {i === 0 && <span className="mb-1 block text-xs text-stone-500">Cuántas</span>}
                  {tam.length > 0 ? (
                    <span className="block rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-sm tabular-nums">
                      {granel ? cantidad(unidades, medida.unidad) : numero(unidades)}
                    </span>
                  ) : (
                    <input
                      type="text"
                      inputMode="decimal"
                      name="item_cantidad"
                      required
                      value={f.cantidad}
                      onChange={(e) => cambiar(i, { cantidad: e.target.value })}
                      className={campo}
                    />
                  )}
                  {f.sku && unidades > hayDe(f.sku) && (
                    <span className="mt-1 block text-xs text-amber-700">
                      hay {numero(hayDe(f.sku))}
                    </span>
                  )}
                </label>

                <button
                  type="button"
                  onClick={() => setFilas((x) => (x.length === 1 ? x : x.filter((_, j) => j !== i)))}
                  disabled={filas.length === 1}
                  aria-label="Quitar renglón"
                  className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-30"
                >
                  ✕
                </button>
              </div>

              {/* Lo armado viaja como está armado: se eligen los packs */}
              {tam.length > 0 && (
                <div className="flex flex-wrap items-end gap-3 rounded-md bg-stone-50 px-3 py-2">
                  {tam.map((t) => {
                    const n = Number(f.packs[t.tamanio]) || 0
                    return (
                      <label key={t.tamanio} className="text-xs text-stone-500">
                        <span className="mb-1 block">
                          Packs de {granel ? tamanioPack(t.tamanio, medida) : numero(t.tamanio)}{' '}
                          {aproxPack(t.tamanio, medida)}{' '}
                          <span className="text-stone-400">(hay {numero(t.libres)})</span>
                        </span>
                        <input
                          inputMode="numeric"
                          value={f.packs[t.tamanio] ?? ''}
                          placeholder="0"
                          onChange={(e) => {
                            const v = entero(e.target.value)
                            if (v !== null) cambiar(i, { packs: { ...f.packs, [t.tamanio]: v } })
                          }}
                          className={[
                            'w-20 rounded-md border px-2 py-1 text-sm tabular-nums text-stone-900 outline-none focus:border-stone-900',
                            n > t.libres ? 'border-amber-500' : 'border-stone-300',
                          ].join(' ')}
                        />
                      </label>
                    )
                  })}
                  <label className="text-xs text-stone-500">
                    <span className="mb-1 block">{granel ? 'Suelto' : 'Sueltas'}</span>
                    <input
                      inputMode={granel ? 'decimal' : 'numeric'}
                      value={f.sueltas}
                      placeholder="0"
                      onChange={(e) => {
                        const v = granel
                          ? /^[\d.,]*$/.test(e.target.value)
                            ? e.target.value
                            : null
                          : entero(e.target.value)
                        if (v !== null) cambiar(i, { sueltas: v })
                      }}
                      className="w-20 rounded-md border border-stone-300 px-2 py-1 text-sm tabular-nums text-stone-900 outline-none focus:border-stone-900"
                    />
                  </label>
                  {tam.some((t) => (Number(f.packs[t.tamanio]) || 0) > t.libres) && (
                    <span className="pb-1.5 text-xs text-amber-700">
                      Elegiste más packs de los que hay libres.
                    </span>
                  )}
                </div>
              )}
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => setFilas((f) => [...f, filaVacia()])}
          className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          + Agregar producto
        </button>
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

      <button
        type="submit"
        disabled={pendiente || delOrigen.length === 0}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Anotando…' : 'Dejarla preparada'}
      </button>
      {delOrigen.length === 0 && (
        <p className="text-xs text-stone-500">
          No hay stock disponible en esa sede para mandar.
        </p>
      )}
    </form>
  )
}

export type ItemEnViaje = { sku: string; producto: string; cantidad: number }

/**
 * El único botón del flujo: la caja viajó.
 *
 * Antes eran dos —despachar y después recibir—, con la mercadería flotando
 * entre medio y una pantalla para anotar renglón por renglón lo que llegó.
 * Acá la lleva la misma persona que la preparó: cuando la descarga, el stock
 * sale de una sede y entra en la otra en el mismo momento.
 *
 * Pide confirmar una sola vez, y no por trámite: es el paso que mueve stock de
 * verdad, y hasta acá no se movió nada.
 */
export function BotonTransferir({
  id,
  numero: numeroTrf,
  destino,
  unidades,
}: {
  id: number
  numero: string
  destino: string
  unidades: number
}) {
  const [estado, accion, pendiente] = useActionState(transferir, inicial)
  const [seguro, setSeguro] = useState(false)

  if (!seguro) {
    return (
      <button
        type="button"
        onClick={() => setSeguro(true)}
        data-transferir={numeroTrf}
        className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800"
      >
        Ya la llevé
      </button>
    )
  }

  return (
    <form action={accion} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="transferencia_id" value={id} />
      <span className="text-xs text-stone-600">
        {numero(unidades)} unidades pasan a {destino}.
      </span>
      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Moviendo…' : 'Sí, mover el stock'}
      </button>
      <button
        type="button"
        onClick={() => setSeguro(false)}
        className="px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
      >
        Todavía no
      </button>
      {estado.error && (
        <p role="alert" className="w-full text-xs text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  )
}
