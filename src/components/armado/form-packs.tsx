'use client'

import { useActionState, useState } from 'react'
import { moverPacks, type EstadoArmado } from '@/app/(panel)/panel/armado/acciones'
import { numero } from '@/lib/format'
import { ComboBusqueda } from '@/components/combo-busqueda'
import { ChipsEmpaque } from '@/components/stock/chips-empaque'
import { esGranel, simbolo } from '@/lib/unidades'
import {
  aproxPack,
  redondo,
  tamanioPack,
  textoSueltas,
  type Medida,
  type PackArmado,
} from '@/lib/packs'

const inicial: EstadoArmado = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type Empacable = {
  variante_id: number
  sku: string
  producto: string
  /** Todo lo que hay cerrado, también lo comprometido. */
  packs: PackArmado[]
  /** De ésos, los que no están elegidos para un pedido ni una transferencia. */
  packsLibres: PackArmado[]
  sueltas: number
  /** Las sueltas que no están reservadas por un pedido. */
  sueltasLibres: number
  /** Tamaños anotados en la ficha. */
  tamanios: number[]
  medida: Medida
}

const nPacks = (n: number) => `${numero(n)} ${n === 1 ? 'pack' : 'packs'}`
const cuantos = (packs: PackArmado[], t: number) =>
  packs.find((p) => p.tamanio === t)?.packs ?? 0

/**
 * Cerrar (o abrir) packs de un producto simple. Se escribe lo que se acaba de
 * hacer —"48 más"— y no el total: la suma con lo que ya había la hace la base.
 */
export function FormPacks({ sedeId, empacables }: { sedeId: number; empacables: Empacable[] }) {
  const [modo, setModo] = useState<'cerrar' | 'abrir'>('cerrar')
  const [varianteId, setVarianteId] = useState(0)
  const [tam, setTam] = useState(0)
  // Un tamaño que no está entre los de siempre, escrito en el momento
  const [otro, setOtro] = useState(false)
  const [otroTam, setOtroTam] = useState('')
  const [cantidad, setCantidad] = useState('')

  const [estado, accion, pendiente] = useActionState(
    async (previo: EstadoArmado, formData: FormData) => {
      const r = await moverPacks(previo, formData)
      // Si quedara escrito, otro toque al botón los sumaría de nuevo
      if (r.ok) setCantidad('')
      return r
    },
    inicial,
  )

  if (empacables.length === 0) return null

  const elegido = empacables.find((e) => e.variante_id === varianteId)
  const medida = elegido?.medida ?? {}
  const granel = esGranel(medida.unidad)
  const cerrando = modo === 'cerrar'

  const opcionesDe = (e: Empacable | undefined, m: 'cerrar' | 'abrir') =>
    [
      ...new Set([
        ...(m === 'cerrar' ? (e?.tamanios ?? []) : []),
        ...(e?.packs ?? []).map((p) => p.tamanio),
      ]),
    ].sort((a, b) => a - b)
  const opciones = opcionesDe(elegido, modo)
  // Con un solo tamaño posible no hay nada que elegir
  const unico = (e: Empacable | undefined, m: 'cerrar' | 'abrir') => {
    const o = opcionesDe(e, m)
    return o.length === 1 ? o[0] : 0
  }
  const elegirTam = (t: number) => {
    setTam(t)
    setOtro(false)
    setOtroTam('')
  }

  const escrito = Number(otroTam) || 0
  const tamPack = otro ? (escrito >= 2 ? escrito : 0) : opciones.includes(tam) ? tam : 0
  const n = Number(cantidad) || 0

  const hay = elegido ? cuantos(elegido.packs, tamPack) : 0
  const sueltas = elegido?.sueltas ?? 0
  const tope = !elegido || !tamPack
    ? 0
    : cerrando
      ? Math.floor(sueltas / tamPack)
      : cuantos(elegido.packsLibres, tamPack)
  const pasado = n > tope
  const quedan = cerrando ? hay + n : hay - n
  const sueltasDespues = redondo(sueltas + (cerrando ? -1 : 1) * n * tamPack)
  const tocaReservadas =
    !!elegido && cerrando && !pasado && n > 0 && n * tamPack > elegido.sueltasLibres

  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 py-3">
        <h2 className="font-medium">Packs de productos simples</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Poné sólo los packs que hiciste ahora: se suman a los que ya había. El stock no
          cambia, sólo cómo está agrupado.
        </p>
      </div>

      <form action={accion} className="space-y-4 px-4 py-4">
        <input type="hidden" name="sede_id" value={sedeId} />
        <input type="hidden" name="modo" value={modo} />
        <input type="hidden" name="tamanio" value={tamPack || ''} />

        <div className="flex gap-1">
          {(
            [
              ['cerrar', 'Cerré packs'],
              ['abrir', 'Abrí packs'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              aria-pressed={modo === v}
              onClick={() => {
                setModo(v)
                if (otro || !opcionesDe(elegido, v).includes(tam)) elegirTam(unico(elegido, v))
              }}
              className={[
                'rounded-md px-3 py-1.5 text-sm transition',
                modo === v ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
              ].join(' ')}
            >
              {l}
            </button>
          ))}
        </div>

        <div className="text-sm">
          <span className="mb-1 block font-medium">¿Qué?</span>
          <ComboBusqueda
            name="variante_id"
            etiqueta="Buscar el producto simple por nombre o SKU"
            placeholder="Escribí para buscar…"
            requerido
            alElegir={(v) => {
              const id = Number(v) || 0
              setVarianteId(id)
              setCantidad('')
              elegirTam(unico(empacables.find((e) => e.variante_id === id), modo))
            }}
            opciones={empacables.map((e) => ({
              valor: String(e.variante_id),
              etiqueta: e.producto,
              detalle: `${e.sku} · ${textoSueltas(e.sueltas, e.medida)}`,
            }))}
          />
          {elegido && (
            <p className="mt-1 text-xs text-stone-500">
              Ahora hay{' '}
              <ChipsEmpaque packs={elegido.packs} sueltas={elegido.sueltas} medida={medida} />
            </p>
          )}
        </div>

        {elegido && !cerrando && opciones.length === 0 && (
          <p className="text-sm text-stone-500">No tiene packs cerrados para abrir.</p>
        )}

        {elegido && (cerrando || opciones.length > 0) && (
          <>
            <div className="text-sm">
              <span className="mb-1 block font-medium">¿De qué tamaño?</span>
              <div className="flex flex-wrap items-center gap-1">
                {opciones.map((t) => {
                  const activo = !otro && tamPack === t
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => elegirTam(t)}
                      aria-pressed={activo}
                      title={aproxPack(t, medida) ?? undefined}
                      className={[
                        'rounded-md border px-3 py-1.5 text-sm transition',
                        activo
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 text-stone-600 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      Packs de {granel ? tamanioPack(t, medida) : numero(t)}
                    </button>
                  )
                })}
                {cerrando && (
                  <span
                    className={[
                      'flex items-center gap-1.5 rounded-md border px-2 py-1 transition',
                      otro ? 'border-stone-900' : 'border-stone-300',
                    ].join(' ')}
                  >
                    <span className={otro ? 'text-stone-900' : 'text-stone-600'}>
                      {opciones.length ? 'Otro pack de' : 'Packs de'}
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
                      aria-label={granel ? 'Cantidad por pack' : 'Unidades por pack'}
                      className="w-16 rounded border border-stone-300 px-1.5 py-0.5 text-sm tabular-nums outline-none focus:border-stone-900"
                    />
                    <span className="text-stone-500">{simbolo(medida.unidad)}</span>
                  </span>
                )}
              </div>
              {otro && otroTam !== '' && tamPack === 0 && (
                <span className="mt-1 block text-xs text-amber-700">
                  Un pack trae por lo menos {granel ? tamanioPack(2, medida) : '2 unidades'}.
                </span>
              )}
            </div>

            {tamPack > 0 && (
              <div className="text-sm">
                <label className="block sm:max-w-xs">
                  <span className="mb-1 block font-medium">
                    ¿Cuántos packs {cerrando ? 'hiciste ahora' : 'abriste'}?
                  </span>
                  <input
                    name="cantidad"
                    inputMode="numeric"
                    autoComplete="off"
                    required
                    value={cantidad}
                    onChange={(e) =>
                      /^\d*$/.test(e.target.value) && setCantidad(e.target.value)
                    }
                    className={campo}
                  />
                </label>
                {pasado ? (
                  <p className="mt-1 text-xs text-amber-700">
                    {cerrando
                      ? `Hay ${textoSueltas(sueltas, medida)}: alcanza para ${nPacks(tope)}. Si hay más, cargalas primero en Stock.`
                      : `Se pueden abrir ${nPacks(tope)}` +
                        (hay > tope
                          ? `: los otros ${numero(hay - tope)} están apartados para un pedido o una transferencia.`
                          : '.')}
                  </p>
                ) : n > 0 ? (
                  <p className="mt-1 text-xs tabular-nums text-stone-600">
                    Había {numero(hay)} {cerrando ? '+' : '−'} {numero(n)} ={' '}
                    <strong className="font-semibold text-stone-900">
                      {nPacks(quedan)} de {tamanioPack(tamPack, medida)}
                    </strong>{' '}
                    · quedan {textoSueltas(sueltasDespues, medida)}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-stone-500">
                    Ya hay {numero(hay)}. {cerrando ? 'Alcanza para' : 'Se pueden abrir'}{' '}
                    {numero(tope)}
                    {cerrando ? ' más.' : '.'}
                  </p>
                )}
                {tocaReservadas && (
                  <p className="mt-1 text-xs text-amber-700">
                    Parte de esas sueltas están reservadas: después elegí los packs en el
                    pedido.
                  </p>
                )}
              </div>
            )}
          </>
        )}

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
          disabled={pendiente || !tamPack || n < 1 || pasado}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : cerrando ? 'Sumar packs' : 'Abrir packs'}
        </button>
      </form>
    </section>
  )
}
