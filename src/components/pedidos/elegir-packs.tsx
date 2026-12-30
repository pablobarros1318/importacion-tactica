'use client'

import { useActionState, useState } from 'react'
import { elegirPacks, type EstadoPed } from '@/app/(panel)/panel/pedidos/acciones'
import { numero } from '@/lib/format'
import { esGranel } from '@/lib/unidades'
import { aproxPack, redondo, tamanioPack, textoSueltas, type Medida } from '@/lib/packs'

const inicial: EstadoPed = {}

/**
 * Con qué packs armados sale un renglón del pedido.
 *
 * Lo armado está en packs para facilitar la venta: si piden 150 y hay packs
 * de 100 y de 50, se entrega uno de cada uno en vez de contar sueltas. Lo que
 * se elige queda apartado para este pedido —no se ofrece en otro ni en una
 * transferencia— y sale del stock al despachar. El resto va suelto.
 *
 * Elegir es obligatorio: "todo suelto" también se marca. Y si las sueltas no
 * alcanzan hay que decir qué pack se abre; nunca se abre uno solo.
 *
 * Lo que lleva receta también puede ir sin armar (la bolsa de tapas y la
 * bandeja de botellas): usa los insumos y deja quieto lo armado.
 *
 * `disponibles` ya descuenta lo que eligieron otros pedidos y transferencias,
 * pero no lo que eligió este mismo renglón. `sugerido` es el paquete que se
 * vendió: viene escrito, falta guardarlo.
 */
export function ElegirPacks({
  pedidoId,
  itemId,
  cantidad,
  elegidos,
  disponibles,
  elegido = true,
  sueltasLibres = Infinity,
  desdeArmado = 0,
  aArmar = 0,
  pide,
  sinArmar,
  puedeSinArmar = 0,
  armadoLibre = 0,
  insumos = [],
  medida = {},
  sugerido,
}: {
  pedidoId: number
  itemId: number
  cantidad: number
  elegidos: Record<string, number>
  disponibles: Record<string, number>
  /** Si ya se guardó de dónde sale este renglón. */
  elegido?: boolean
  /** Sueltas en el estante que no eligió otro pedido ni transferencia. */
  sueltasLibres?: number
  desdeArmado?: number
  /** Lo que todavía hay que armar: no sale de lo que hay. */
  aArmar?: number
  /** Si hay más de un origen posible y por eso es obligatorio elegir. */
  pide?: boolean
  /** Lo guardado sin armar. Sin definir: la base todavía no lo tiene. */
  sinArmar?: number
  /** Para cuántas alcanzan los insumos, contando los que ya apartó el renglón. */
  puedeSinArmar?: number
  /** Las armadas que puede usar: las libres más las que ya apartó. */
  armadoLibre?: number
  insumos?: { sku: string; cantidad: number }[]
  medida?: Medida
  sugerido?: { tamanio: number; packs: number }
}) {
  const [estado, accion, pendiente] = useActionState(elegirPacks, inicial)

  // Los tamaños que hay en la sede, más los elegidos aunque ya no estén
  const tamanios = [
    ...new Set([...Object.keys(disponibles), ...Object.keys(elegidos)].map(Number)),
  ]
    .filter((t) => t > 0)
    .sort((a, b) => b - a)

  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      tamanios.map((t) => {
        const sinElegir = Object.keys(elegidos).length === 0
        const n =
          sinElegir && sugerido?.tamanio === t
            ? Math.min(sugerido.packs, Number(disponibles[t] ?? 0))
            : Number(elegidos[t] ?? 0)
        return [t, n > 0 ? String(n) : '']
      }),
    ),
  )

  const [abrir, setAbrir] = useState('')

  const [enPartes, setEnPartes] = useState(sinArmar ? String(sinArmar) : '')

  const ofreceSinArmar = sinArmar != null && (puedeSinArmar > 0 || sinArmar > 0)
  if (tamanios.length === 0 && !ofreceSinArmar) return null
  const falta = !elegido && (pide ?? true)

  const enPacks = tamanios.reduce((a, t) => a + t * (Number(valores[t]) || 0), 0)
  const partes = ofreceSinArmar ? Number(enPartes) || 0 : 0
  const cambioPartes = partes !== (sinArmar ?? 0)
  const topePartes = Math.min(Math.floor(puedeSinArmar), Math.floor(cantidad))
  const sueltas = redondo(cantidad - enPacks - partes)
  const pasado =
    (cambioPartes && partes > puedeSinArmar) ||
    tamanios.some((t) => (Number(valores[t]) || 0) > Number(disponibles[t] ?? 0))
  // Los packs elegidos achican primero lo que había que armar.
  // Si cambia lo que va sin armar, el resto se vuelve a repartir desde cero.
  const quedaArmar = cambioPartes
    ? Math.max(0, cantidad - partes - armadoLibre)
    : aArmar - Math.max(0, Math.min(aArmar, enPacks - desdeArmado))
  const faltan = redondo(Math.max(0, sueltas - quedaArmar) - sueltasLibres)
  // Con qué pack se cubren las sueltas que faltan, sin tocar los que salen cerrados.
  const paraAbrir =
    faltan > 0
      ? tamanios
          .map((t) => ({ t, n: Math.ceil(faltan / t) }))
          .filter(({ t, n }) => Number(disponibles[t] ?? 0) - (Number(valores[t]) || 0) >= n)
      : []
  const elegidoAbrir = paraAbrir.find((x) => String(x.t) === abrir)
  const cambiado = cambioPartes || tamanios.some((t) => (Number(valores[t]) || 0) !== Number(elegidos[t] ?? 0))

  return (
    <form action={accion} className="mt-1.5 flex flex-wrap items-end gap-2 text-xs text-stone-500">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input type="hidden" name="item_id" value={itemId} />
      {!falta ? (
        <span className="pb-1">Sale en</span>
      ) : (
        <span className="w-full font-medium text-amber-700">¿De dónde sale? Elegí y guardá.</span>
      )}
      {tamanios.map((t) => (
        <label key={t} className="flex items-center gap-1">
          <input type="hidden" name="pack_tamanio" value={t} />
          <input
            name="pack_cantidad"
            inputMode="numeric"
            value={valores[t] ?? ''}
            placeholder="0"
            onChange={(e) => {
              if (!/^\d*$/.test(e.target.value)) return
              setValores((v) => ({ ...v, [t]: e.target.value }))
              setAbrir('')
            }}
            aria-label={`Packs de ${t}`}
            className={[
              'w-14 rounded border px-1.5 py-0.5 text-right text-xs tabular-nums text-stone-900 outline-none focus:border-stone-900',
              (Number(valores[t]) || 0) > Number(disponibles[t] ?? 0)
                ? 'border-amber-500'
                : 'border-stone-300',
            ].join(' ')}
          />
          <span>
            × {esGranel(medida.unidad) ? tamanioPack(t, medida) : numero(t)}{' '}
            {aproxPack(t, medida) && (
              <span className="text-stone-400">{aproxPack(t, medida)} </span>
            )}
            <span className="text-stone-400">(hay {numero(Number(disponibles[t] ?? 0))})</span>
          </span>
        </label>
      ))}
      {ofreceSinArmar && (
        <label className="flex items-center gap-1">
          <input
            name="sin_armar"
            inputMode="numeric"
            value={enPartes}
            placeholder="0"
            onChange={(e) => {
              if (!/^\d*$/.test(e.target.value)) return
              setEnPartes(e.target.value)
              setAbrir('')
            }}
            aria-label="Unidades sin armar"
            className={[
              'w-16 rounded border px-1.5 py-0.5 text-right text-xs tabular-nums text-stone-900 outline-none focus:border-stone-900',
              cambioPartes && partes > puedeSinArmar ? 'border-amber-500' : 'border-stone-300',
            ].join(' ')}
          />
          <span>
            sin armar{' '}
            <span className="text-stone-400">(insumos para {numero(puedeSinArmar)})</span>
          </span>
        </label>
      )}
      {ofreceSinArmar && topePartes >= cantidad && partes !== cantidad && (
        <button
          type="button"
          disabled={pendiente}
          onClick={() => {
            setValores(Object.fromEntries(tamanios.map((t) => [t, ''])))
            setEnPartes(String(cantidad))
            setAbrir('')
          }}
          className="rounded border border-stone-300 px-2 py-0.5 text-xs text-stone-700 hover:bg-stone-50"
        >
          Todo sin armar
        </button>
      )}
      <span className={['pb-1', sueltas < 0 ? 'text-red-700' : ''].join(' ')}>
        {sueltas < 0
          ? `· elegiste ${numero(enPacks + partes)} y el pedido lleva ${numero(cantidad)}`
          : quedaArmar > 0
            ? `· ${textoSueltas(redondo(Math.max(0, sueltas - quedaArmar)), medida)}, ${numero(Math.min(sueltas, quedaArmar))} a armar`
            : `· ${textoSueltas(sueltas, medida)}`}
        {Number.isFinite(sueltasLibres) && sueltas > 0 && (
          <span className="text-stone-400"> (hay {textoSueltas(sueltasLibres, medida)})</span>
        )}
      </span>
      {partes > 0 && insumos.length > 0 && (
        <span className="w-full text-stone-600">
          Separá {insumos.map((x) => `${numero(redondo(partes * Number(x.cantidad)))} de ${x.sku}`).join(' + ')}
        </span>
      )}
      {faltan > 0 && (
        <div className="w-full text-amber-700">
          {paraAbrir.length > 0 ? (
            <label className="flex flex-wrap items-center gap-1.5">
              No alcanzan las sueltas: ¿qué pack abrís?
              {/* El valor viaja en los ocultos: React limpia los select al enviar. */}
              <input type="hidden" name="abrir_tamanio" value={elegidoAbrir?.t ?? ''} />
              <input type="hidden" name="abrir_cantidad" value={elegidoAbrir?.n ?? ''} />
              <select
                key={String(pendiente)}
                value={elegidoAbrir ? abrir : ''}
                disabled={pendiente}
                onChange={(e) => setAbrir(e.target.value)}
                className="rounded border border-amber-500 bg-white px-1.5 py-0.5 text-xs text-stone-900 outline-none focus:border-stone-900"
              >
                <option value="">Elegir…</option>
                {paraAbrir.map(({ t, n }) => (
                  <option key={t} value={String(t)}>
                    {`${numero(n)} de ${tamanioPack(t, medida)} (quedan ${textoSueltas(redondo(n * t - faltan), medida)})`}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            `Faltan ${textoSueltas(faltan, medida)} y ningún tamaño alcanza solo. Sumá packs acá o abrilos en Armado.`
          )}
        </div>
      )}
      {(cambiado || falta || faltan > 0) && (
        <button
          type="submit"
          disabled={pendiente || sueltas < 0 || pasado || (faltan > 0 && !elegidoAbrir)}
          className="rounded bg-stone-900 px-2 py-0.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {pendiente ? 'Guardando…' : enPacks === 0 && partes === 0 && !elegidoAbrir
              ? quedaArmar > 0
                ? 'Lo armo'
                : 'Sale todo suelto'
              : 'Guardar'}
        </button>
      )}
      {estado.error && (
        <span role="alert" className="w-full text-red-700">
          {estado.error}
        </span>
      )}
      {estado.aviso && !cambiado && (
        <span role="status" className="w-full text-amber-700">
          {estado.aviso}
        </span>
      )}
      {estado.ok && !cambiado && (
        <span role="status" className="pb-1 text-emerald-700">
          {estado.ok}
        </span>
      )}
    </form>
  )
}
