'use client'

import { useActionState, useState } from 'react'
import { agregarStock, type EstadoStock } from '@/app/(panel)/panel/stock/acciones'
import { ComboBusqueda } from '@/components/combo-busqueda'
import { aNumero, numero } from '@/lib/format'
import { cantidad as conUnidad, esGranel, simbolo } from '@/lib/unidades'
import { aproxPack, redondo, tamanioPack, type Medida } from '@/lib/packs'

const inicial: EstadoStock = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type OpcionSku = {
  sku: string
  nombre: string
  tiene_stock: boolean
  /** Cuánto hay hoy en esta sede. Sirve para mostrar en qué queda la suma. */
  cantidad?: number
  /**
   * Tamaños de pack de la ficha. Viene en todo lo que no es insumo
   * (aunque esté vacío): es lo que dice que se puede cargar en packs.
   */
  packs?: number[]
  medida?: Medida
}

/**
 * Agregar stock a mano.
 *
 * SUMA lo que se escribe a lo que ya hay. Fijar el número contado es otra cosa
 * y está en "Contar", en el renglón de cada producto: mezclarlas fue el bug que
 * dejaba 30 donde tenían que quedar 40.
 */
export function FormCarga({
  sedeId,
  sedeNombre,
  opciones,
  abiertoInicial = false,
}: {
  sedeId: number
  sedeNombre: string
  opciones: OpcionSku[]
  abiertoInicial?: boolean
}) {
  const [abierto, setAbierto] = useState(abiertoInicial)
  const [estado, accion, pendiente] = useActionState(agregarStock, inicial)
  const [sku, setSku] = useState(estado.valores?.sku ?? '')
  const [cantidad, setCantidad] = useState(estado.valores?.cantidad ?? '')
  // 0 es suelta; si no, el tamaño del pack. La cantidad escrita es de packs.
  const [pack, setPack] = useState(0)
  // Un tamaño que no está en la ficha, escrito en el momento
  const [otro, setOtro] = useState(false)
  const [otroTam, setOtroTam] = useState('')

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50"
      >
        Agregar stock a mano
      </button>
    )
  }

  const elegido = opciones.find((o) => o.sku === sku) ?? null
  const enPacks = elegido?.packs !== undefined
  const packsDelElegido = elegido?.packs ?? []
  const tamOtro = Number(otroTam) || 0
  const tamPack = !enPacks
    ? 0
    : otro
      ? Number.isInteger(tamOtro) && tamOtro >= 2
        ? tamOtro
        : 0
      : packsDelElegido.includes(pack)
        ? pack
        : 0
  const medida = elegido?.medida ?? {}
  const granel = esGranel(medida.unidad)
  const cuanto = (n: number) => (granel ? conUnidad(n, medida.unidad) : String(n))
  const elegirPack = (t: number) => {
    setOtro(false)
    setPack(t)
  }
  const hay = Number(elegido?.cantidad ?? 0)
  const escrita = aNumero(String(cantidad))
  const suma = tamPack ? escrita * tamPack : escrita
  const queda = Number.isFinite(suma) && suma > 0 ? redondo(hay + suma) : null

  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <div>
          <h2 className="font-medium">Agregar stock en {sedeNombre}</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Suma a lo que ya hay. Si querés fijar el número que contaste, usá
            “Recontado” en el renglón del producto.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="rounded-md px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
        >
          Cerrar
        </button>
      </div>

      <form action={accion} className="grid gap-3 px-4 py-4 sm:grid-cols-2">
        <input type="hidden" name="sede_id" value={sedeId} />

        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Producto</span>
          <ComboBusqueda
            name="sku"
            etiqueta="Buscar el producto por nombre o SKU"
            placeholder="Escribí para buscar: jeringa, DEC-5…"
            requerido
            valorInicial={sku}
            alElegir={(v) => {
              setSku(v)
              elegirPack(0)
              setOtroTam('')
            }}
            opciones={opciones.map((o) => ({
              valor: o.sku,
              etiqueta: o.nombre,
              detalle: o.tiene_stock
                ? `${o.sku} · hay ${o.cantidad ?? 0}`
                : o.sku,
            }))}
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">
            {tamPack
              ? `Packs de ${granel ? tamanioPack(tamPack, medida) : numero(tamPack)} que entraron`
              : granel
                ? `Cuánto entró, en ${simbolo(medida.unidad)}`
                : 'Unidades que entraron'}
          </span>
          <input
            type="text"
            inputMode="decimal"
            name="cantidad"
            required
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            className={campo}
          />
          {elegido && (
            <span className="mt-1 block text-xs text-stone-500">
              {tamPack > 0 &&
                suma > 0 &&
                (granel
                  ? `${cuanto(suma)}${aproxPack(suma, medida) ? ` ${aproxPack(suma, medida)}` : ''} · `
                  : `${numero(suma)} unidades · `)}
              Hoy hay {cuanto(hay)}
              {queda != null && (
                <>
                  {' '}
                  · quedan{' '}
                  <strong className="font-medium text-stone-900 tabular-nums">
                    {cuanto(queda)}
                  </strong>
                </>
              )}
            </span>
          )}
        </label>

        <input type="hidden" name="pack" value={tamPack || ''} />
        {enPacks && (
          <div className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">¿Suelto o en packs?</span>
            <div className="flex flex-wrap items-center gap-1">
              {[0, ...packsDelElegido].map((t) => {
                const activo = !otro && tamPack === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => elegirPack(t)}
                    aria-pressed={activo}
                    className={[
                      'rounded-md border px-3 py-1.5 text-sm transition',
                      activo
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-300 text-stone-600 hover:bg-stone-100',
                    ].join(' ')}
                  >
                    {t
                      ? `Packs de ${granel ? tamanioPack(t, medida) : numero(t)}`
                      : granel
                        ? 'Suelto'
                        : 'Sueltas'}
                    {t > 0 && aproxPack(t, medida) && (
                      <span className="ml-1 text-xs opacity-70">{aproxPack(t, medida)}</span>
                    )}
                  </button>
                )
              })}
              <span
                className={[
                  'flex items-center gap-1.5 rounded-md border px-2 py-1 transition',
                  otro ? 'border-stone-900' : 'border-stone-300',
                ].join(' ')}
              >
                <span className={otro ? 'text-stone-900' : 'text-stone-600'}>
                  {packsDelElegido.length ? 'Otro pack de' : 'Packs de'}
                </span>
                <input
                  inputMode="numeric"
                  value={otroTam}
                  onFocus={() => setOtro(true)}
                  onChange={(e) => {
                    if (!/^\d*$/.test(e.target.value)) return
                    setOtroTam(e.target.value)
                    setOtro(true)
                  }}
                  placeholder="50"
                  aria-label={`${granel ? 'Cantidad' : 'Unidades'} por pack`}
                  className="w-16 rounded border border-stone-300 px-1.5 py-0.5 text-sm tabular-nums outline-none focus:border-stone-900"
                />
                <span className="text-stone-500">{simbolo(medida.unidad)}</span>
              </span>
            </div>
            {otro && otroTam !== '' && tamPack === 0 && (
              <span className="mt-1 block text-xs text-amber-700">
                Un pack trae por lo menos {granel ? tamanioPack(2, medida) : '2 unidades'}.
              </span>
            )}
            {otro && tamPack > 0 && !packsDelElegido.includes(tamPack) && (
              <span className="mt-1 block text-xs text-stone-500">
                Queda guardado como opción para la próxima vez.
              </span>
            )}
          </div>
        )}

        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Motivo <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            name="motivo"
            placeholder="llegó el pedido de septiembre"
            defaultValue={estado.valores?.motivo ?? ''}
            className={campo}
          />
          <span className="mt-1 block text-xs text-stone-500">
            Queda en el historial del producto.
          </span>
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Costo unitario <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            type="number"
            name="costo"
            min="0"
            step="0.01"
            defaultValue={estado.valores?.costo ?? ''}
            className={campo}
          />
          <span className="mt-1 block text-xs text-stone-500">
            Sirve para el margen. Si no lo ponés, entra sin costo.
          </span>
        </label>

        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Mínimo <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            type="text"
            inputMode="decimal"
            name="minimo"
            defaultValue={estado.valores?.minimo ?? ''}
            className={campo}
          />
        </label>

        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">
            Ubicación <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            name="ubicacion"
            placeholder="Estante A, caja 3"
            defaultValue={estado.valores?.ubicacion ?? ''}
            className={campo}
          />
        </label>

        {estado.error && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2"
          >
            {estado.error}
          </p>
        )}
        {estado.ok && (
          <p
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 sm:col-span-2"
          >
            {estado.ok}
          </p>
        )}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={pendiente || (otro && tamPack === 0)}
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {pendiente ? 'Agregando…' : 'Agregar'}
          </button>
        </div>
      </form>
    </section>
  )
}
