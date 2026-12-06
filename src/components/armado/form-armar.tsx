'use client'

import { useActionState, useState } from 'react'
import {
  registrarArmado,
  planificarArmado,
  type EstadoArmado,
} from '@/app/(panel)/panel/armado/acciones'
import { numero } from '@/lib/format'
import { ComboBusqueda } from '@/components/combo-busqueda'

const inicial: EstadoArmado = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type Insumo = {
  componente_id: number
  sku: string
  producto: string
  por_unidad: number
  merma_esperada_pct: number
  hay: number
  alcanza_para: number
}

export type Embarque = { id: number; codigo: string; etiqueta: string }

export type Armable = {
  variante_id: number
  sku: string
  producto: string
  armable: number
  libres: number
  insumos: Insumo[]
  /** Tamaños de pack en los que se arma. Vacío: sólo suelta. */
  packs: number[]
}

export function FormArmar({
  sedeId,
  sedeNombre,
  armables,
  embarques = [],
}: {
  sedeId: number
  sedeNombre: string
  armables: Armable[]
  embarques?: Embarque[]
}) {
  const [modo, setModo] = useState<'armar' | 'planificar'>('armar')
  const [varianteId, setVarianteId] = useState<number | ''>(
    armables.length === 1 ? armables[0].variante_id : '',
  )
  const [cantidad, setCantidad] = useState('')
  // 0 es suelta; si no, el tamaño del pack. La cantidad escrita es de packs.
  const [pack, setPack] = useState(0)
  // Un tamaño que no está entre los de siempre, escrito en el momento
  const [otro, setOtro] = useState(false)
  const [otroTam, setOtroTam] = useState('')

  const [estadoArmar, accionArmar, armando] = useActionState(registrarArmado, inicial)
  const [estadoPlan, accionPlan, planificando] = useActionState(planificarArmado, inicial)

  const elegido = armables.find((a) => a.variante_id === varianteId)
  const packsDelElegido = elegido?.packs ?? []
  const tamOtro = Number(otroTam) || 0
  const tamPack = otro
    ? Number.isInteger(tamOtro) && tamOtro >= 2
      ? tamOtro
      : 0
    : packsDelElegido.includes(pack)
      ? pack
      : 0
  const elegir = (t: number) => {
    setOtro(false)
    setPack(t)
  }
  const escrita = Number(cantidad.replace(',', '.')) || 0
  // Todo lo que sigue (techo, consumo de insumos) va en unidades
  const n = tamPack ? escrita * tamPack : escrita
  const estado = modo === 'armar' ? estadoArmar : estadoPlan
  const pendiente = modo === 'armar' ? armando : planificando

  // El techo lo pone el insumo que primero se queda corto
  const techo = elegido?.armable ?? 0
  const pasado = n > techo

  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 py-3">
        <h2 className="font-medium">Armar en {sedeNombre}</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Registrá lo que ya armaste, con la rotura si la hubo. El stock de
          insumos se descuenta solo.
        </p>
      </div>

      {armables.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-stone-400">
          No hay nada armable en esta sede: falta cargar recetas o insumos.
        </p>
      ) : (
        <form
          action={modo === 'armar' ? accionArmar : accionPlan}
          className="space-y-4 px-4 py-4"
        >
          <input type="hidden" name="sede_id" value={sedeId} />

          <div className="flex gap-1">
            {(
              [
                ['armar', 'Ya lo armé'],
                ['planificar', 'Anotarlo para después'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setModo(v)}
                className={[
                  'rounded-md px-3 py-1.5 text-sm transition',
                  modo === v ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
                ].join(' ')}
              >
                {l}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block font-medium">¿Qué?</span>
              <ComboBusqueda
                name="variante_id"
                etiqueta="Buscar el producto a armar por nombre o SKU"
                placeholder="Escribí para buscar…"
                requerido
                valorInicial={String(varianteId || '')}
                alElegir={(v) => {
                  setVarianteId(Number(v) || '')
                  elegir(0)
                }}
                opciones={armables.map((a) => ({
                  valor: String(a.variante_id),
                  etiqueta: a.producto,
                  detalle: `${a.sku} · se pueden armar ${numero(a.armable)}`,
                }))}
              />
            </label>

            <label className="text-sm">
              <span className="mb-1 block font-medium">
                {tamPack ? `¿Cuántos packs de ${numero(tamPack)}?` : '¿Cuántas?'}
              </span>
              <input
                type="text"
                inputMode="decimal"
                name="cantidad"
                min="1"
                
                required
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className={campo}
              />
              {elegido && (
                <span
                  className={[
                    'mt-1 block text-xs',
                    pasado ? 'text-amber-700' : 'text-stone-500',
                  ].join(' ')}
                >
                  {tamPack > 0 && escrita > 0 && `${numero(n)} unidades · `}
                  {pasado
                    ? `Con los insumos que hay alcanza para ${numero(techo)}` +
                      (tamPack ? ` (${numero(Math.floor(techo / tamPack))} packs).` : '.')
                    : `Hasta ${numero(techo)} con los insumos de esta sede` +
                      (tamPack ? ` (${numero(Math.floor(techo / tamPack))} packs).` : '.')}
                </span>
              )}
            </label>
          </div>

          <input type="hidden" name="pack" value={tamPack || ''} />
          {elegido && (
            <div className="text-sm">
              <span className="mb-1 block font-medium">
                ¿Cómo {modo === 'armar' ? 'quedó' : 'va'} armado?
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {[0, ...packsDelElegido].map((t) => {
                  const activo = !otro && tamPack === t
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => elegir(t)}
                      aria-pressed={activo}
                      className={[
                        'rounded-md border px-3 py-1.5 text-sm transition',
                        activo
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 text-stone-600 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      {t ? `Packs de ${numero(t)}` : 'Sueltas'}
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
                    aria-label="Unidades por pack"
                    className="w-16 rounded border border-stone-300 px-1.5 py-0.5 text-sm tabular-nums outline-none focus:border-stone-900"
                  />
                  <span className="text-stone-500">u.</span>
                </span>
              </div>
              {otro && otroTam !== '' && tamPack === 0 && (
                <span className="mt-1 block text-xs text-amber-700">
                  Un pack trae por lo menos 2 unidades.
                </span>
              )}
              {otro && modo === 'armar' && tamPack > 0 && !packsDelElegido.includes(tamPack) && (
                <span className="mt-1 block text-xs text-stone-500">
                  Queda guardado como opción para la próxima vez.
                </span>
              )}
            </div>
          )}

          {elegido && modo === 'armar' && (
            <div className="rounded-md bg-stone-50 px-3 py-3">
              <p className="text-sm font-medium">¿Se rompió algo?</p>
              <p className="mt-0.5 text-xs text-stone-500">
                Sólo lo que se rompió <em>de más</em>: el consumo normal de la
                receta ya se descuenta solo. Dejalo en cero si salió todo bien.
              </p>
              <div className="mt-3 space-y-2">
                {elegido.insumos.map((i) => (
                  <div key={i.componente_id} className="flex flex-wrap items-center gap-3">
                    <input type="hidden" name="merma_id" value={i.componente_id} />
                    <span className="min-w-0 flex-1 text-sm">
                      {i.producto}
                      <span className="ml-2 text-xs text-stone-400">{i.sku}</span>
                      <span className="ml-2 text-xs text-stone-500">
                        {numero(i.por_unidad)} por unidad · hay {numero(i.hay)}
                      </span>
                    </span>
                    {n > 0 && (
                      <span className="text-xs tabular-nums text-stone-500">
                        usa {numero(n * i.por_unidad)}
                      </span>
                    )}
                    <input
                      type="text"
                      inputMode="decimal"
                      name="merma_cantidad"
                      min="0"
                      
                      defaultValue="0"
                      aria-label={`Rotas de ${i.sku}`}
                      className="w-24 rounded-md border border-stone-300 px-2 py-1 text-sm tabular-nums outline-none focus:border-stone-900"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {embarques.length > 0 && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium">
                ¿De qué embarque son los insumos?
              </span>
              <select name="importacion_id" defaultValue="" className={campo}>
                <option value="">
                  El último recibido ({embarques[0].etiqueta})
                </option>
                {embarques.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.etiqueta}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-stone-500">
                Sirve para saber cuánto se rompe según cómo viajó. La rotura del
                viaje casi nunca se ve al abrir la caja: aparece acá.
              </span>
            </label>
          )}

          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Nota <span className="font-normal text-stone-400">(opcional)</span>
            </span>
            <input
              name="notas"
              placeholder="para el pedido de Martín, tanda del sábado…"
              defaultValue={estado.valores?.notas ?? ''}
              className={campo}
            />
          </label>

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
            disabled={pendiente || (otro && tamPack === 0)}
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {pendiente
              ? 'Guardando…'
              : modo === 'armar'
                ? 'Registrar armado'
                : 'Anotar la orden'}
          </button>
        </form>
      )}
    </section>
  )
}
