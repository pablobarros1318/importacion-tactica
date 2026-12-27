'use client'

import { useEffect, useRef, useState } from 'react'
import { Monograma } from '@/components/marca'
import { retrasoDe, useRevelar } from '@/components/portal/revelar'
import { VerPrecio, useSinPrecios } from '@/components/portal/sin-precios'
import { ponerPromo, usePromosGuardadas } from '@/components/portal/use-cesta'
import { pesos, numero } from '@/lib/format'
import { urlDeFoto } from '@/lib/imagenes'
import {
  eleccionInicial,
  eleccionValida,
  fotoDePromo,
  resumenPromo,
  type ComponenteVisto,
  type EleccionPromo,
  type PromoVista,
} from '@/lib/promociones'

/**
 * Las tarjetas de promoción en grilla, con las mismas columnas que la de
 * productos: es lo que se ve al elegir "Promociones" en el menú.
 */
export function GrillaPromociones({ vistas }: { vistas: PromoVista[] }) {
  const [abierta, setAbierta] = useState<PromoVista | null>(null)
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4 xl:grid-cols-5">
        {vistas.map((v, i) => (
          <TarjetaPromo key={v.promo.id} vista={v} orden={i} elegir={() => setAbierta(v)} />
        ))}
      </div>
      {abierta && <ElegirPromo vista={abierta} cerrar={() => setAbierta(null)} />}
    </>
  )
}

/**
 * La tarjeta de una promoción. Sigue el molde de la de productos —foto
 * cuadrada, rótulo chico, nombre y precio, botón al pie— para que una fila de
 * promos no desentone con el resto de la tienda. Lo que la distingue es el
 * cartel rojo y el precio en rojo.
 */
export function TarjetaPromo({
  vista,
  orden = 0,
  elegir,
}: {
  vista: PromoVista
  orden?: number
  elegir: () => void
}) {
  const [ref, visto] = useRevelar<HTMLElement>()
  const sinPrecios = useSinPrecios()
  const enCarrito = usePromosGuardadas()[String(vista.promo.id)]
  const foto = urlDeFoto(fotoDePromo(vista))
  const { promo } = vista

  return (
    <article
      ref={ref}
      data-visible={visto || undefined}
      data-promo={promo.id}
      style={retrasoDe((orden % 5) * 90)}
      className="revelar group flex flex-col"
    >
      <button
        type="button"
        onClick={elegir}
        disabled={!vista.hayStock}
        aria-label={`Elegir ${promo.nombre}`}
        className={[
          'borde-oro relative block aspect-square overflow-hidden rounded-lg bg-white text-left transition duration-300 group-hover:-translate-y-1',
          enCarrito
            ? 'ring-2 ring-oro'
            : 'ring-1 ring-arena group-hover:shadow-[0_12px_30px_rgba(35,38,44,0.12)]',
        ].join(' ')}
      >
        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={foto}
            alt=""
            loading="lazy"
            className={[
              'h-full w-full object-contain transition duration-700 group-hover:scale-105',
              vista.hayStock ? '' : 'grayscale-[40%]',
            ].join(' ')}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-crema-suave">
            <Monograma size={56} className="opacity-25" />
          </span>
        )}

        <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
          <span className="rounded-full bg-red-700 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-crema-hueso">
            {promo.etiqueta || 'Promo'}
          </span>
          {!vista.hayStock && (
            <span className="rounded-full bg-tinta/80 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-crema-hueso backdrop-blur">
              Sin stock
            </span>
          )}
        </span>

        {enCarrito && (
          <span className="absolute right-2 top-2 rounded-full bg-tinta px-2.5 py-0.5 text-[11px] font-medium text-crema-hueso tabular-nums">
            ×{numero(enCarrito.veces)}
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-2 px-1 pt-3">
        <p className="truncate text-[10px] uppercase tracking-[0.16em] text-tinta-suave/70">
          {promo.hasta
            ? `Promo · hasta el ${new Date(promo.hasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}`
            : 'Promoción'}
        </p>

        <div className="flex items-start justify-between gap-2">
          <h3 className="titulo min-w-0 flex-1 text-[15px] leading-snug text-tinta sm:text-base">
            <button
              type="button"
              onClick={elegir}
              disabled={!vista.hayStock}
              className="text-left hover:underline hover:decoration-oro hover:underline-offset-4"
            >
              {promo.nombre}
            </button>
          </h3>
          <div className="shrink-0 text-right">
            {vista.lista && (
              <p className="text-[11px] tabular-nums text-tinta-suave line-through">
                <span className="sr-only">Precio de lista </span>
                {pesos(vista.lista)}
              </p>
            )}
            {!sinPrecios && (
              <p className="text-base font-semibold leading-snug tabular-nums text-red-700 sm:text-lg">
                {pesos(promo.precio)}
              </p>
            )}
          </div>
        </div>

        {sinPrecios && (
          <p>
            <VerPrecio />
          </p>
        )}

        <p className="text-[11px] leading-snug text-tinta-suave">{resumenPromo(vista)}</p>

        <div className="mt-auto pt-1">
          {!vista.hayStock ? (
            <p className="w-full rounded-full border border-arena px-3 py-2 text-center text-sm text-tinta-suave">
              Sin stock
            </p>
          ) : (
            <button
              type="button"
              onClick={elegir}
              className={[
                'w-full rounded-full px-3 py-2 text-sm font-medium transition',
                enCarrito
                  ? 'border border-tinta text-tinta hover:bg-tinta hover:text-crema-hueso'
                  : 'bg-tinta text-crema-hueso hover:bg-tinta/90',
              ].join(' ')}
            >
              {enCarrito ? 'Cambiar' : 'Elegir y agregar'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

/**
 * La ventana para armar la promo: cuántas veces, y de lo "a elegir" cuánto de
 * cada opción. "Agregar" se habilita recién cuando cada componente suma justo
 * lo que trae.
 */
export function ElegirPromo({ vista, cerrar }: { vista: PromoVista; cerrar: () => void }) {
  const guardada = usePromosGuardadas()[String(vista.promo.id)]
  const [e, setE] = useState<EleccionPromo>(() =>
    guardada && eleccionValida(vista, guardada) ? guardada : eleccionInicial(vista),
  )
  const caja = useRef<HTMLDivElement>(null)
  const sinPrecios = useSinPrecios()

  useEffect(() => {
    caja.current?.focus()
    const tecla = (ev: KeyboardEvent) => ev.key === 'Escape' && cerrar()
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [cerrar])

  const valida = eleccionValida(vista, e)

  // Al cambiar las veces se escala lo elegido: con 2 promos de 50, lo que era
  // 30 + 20 pasa a 60 + 40. Si no da justo, se arranca de nuevo.
  const cambiarVeces = (veces: number) => {
    if (veces < 1) return
    const escalada: EleccionPromo = { veces, eleccion: {} }
    for (const [comp, skus] of Object.entries(e.eleccion)) {
      escalada.eleccion[comp] = Object.fromEntries(
        Object.entries(skus).map(([sku, n]) => [sku, (n / e.veces) * veces]),
      )
    }
    setE(eleccionValida(vista, escalada) ? escalada : eleccionInicial(vista, veces))
  }

  const poner = (comp: number, sku: string, n: number) =>
    setE((x) => ({
      ...x,
      eleccion: {
        ...x.eleccion,
        [String(comp)]: { ...(x.eleccion[String(comp)] ?? {}), [sku]: Math.max(0, n) },
      },
    }))

  const todoEn = (comp: ComponenteVisto, sku: string) =>
    setE((x) => ({
      ...x,
      eleccion: { ...x.eleccion, [String(comp.id)]: { [sku]: comp.cantidad * x.veces } },
    }))

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-tinta/50 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={cerrar}
    >
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby="elegir-promo-titulo"
        tabIndex={-1}
        onClick={(ev) => ev.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-crema-hueso p-5 shadow-2xl outline-none sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-red-700">
              {vista.promo.etiqueta || 'Promo'}
            </p>
            <h2 id="elegir-promo-titulo" className="titulo mt-1 text-2xl leading-tight text-tinta">
              {vista.promo.nombre}
            </h2>
            {vista.promo.descripcion && (
              <p className="mt-1 text-sm text-tinta-suave">{vista.promo.descripcion}</p>
            )}
          </div>
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar"
            className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl text-tinta-suave transition hover:bg-crema hover:text-tinta"
          >
            ×
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-arena bg-white px-3 py-2">
          <span className="text-sm text-tinta">¿Cuántas promos?</span>
          <Paso valor={e.veces} cambiar={cambiarVeces} min={1} etiqueta="promos" />
        </div>

        <div className="mt-4 space-y-4">
          {vista.componentes.map((c) => (
            <Componente
              key={c.id}
              c={c}
              veces={e.veces}
              elegidos={e.eleccion[String(c.id)] ?? {}}
              poner={(sku, n) => poner(c.id, sku, n)}
              todoEn={(sku) => todoEn(c, sku)}
            />
          ))}
        </div>

        <div className="mt-5 flex items-center gap-3 border-t border-arena pt-4">
          <p className="min-w-0 flex-1">
            {sinPrecios ? (
              <VerPrecio />
            ) : (
              <>
                <span className="block text-xs text-tinta-suave">Total</span>
                <span className="text-xl font-semibold tabular-nums text-tinta">
                  {pesos(vista.promo.precio * e.veces)}
                </span>
              </>
            )}
          </p>
          {guardada && (
            <button
              type="button"
              onClick={() => {
                ponerPromo(vista.promo.id, null)
                cerrar()
              }}
              className="text-xs text-tinta-suave underline decoration-arena underline-offset-4 hover:text-red-700"
            >
              Quitar
            </button>
          )}
          <button
            type="button"
            disabled={!valida}
            onClick={() => {
              ponerPromo(vista.promo.id, e)
              cerrar()
            }}
            className="rounded-full bg-tinta px-5 py-2.5 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90 disabled:opacity-50"
          >
            {guardada ? 'Guardar' : 'Agregar al carrito'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Componente({
  c,
  veces,
  elegidos,
  poner,
  todoEn,
}: {
  c: ComponenteVisto
  veces: number
  elegidos: Record<string, number>
  poner: (sku: string, n: number) => void
  todoEn: (sku: string) => void
}) {
  const total = c.cantidad * veces
  const suma = Object.values(elegidos).reduce((a, n) => a + (n > 0 ? n : 0), 0)
  const falta = total - suma
  // De a cuánto suben los botones: con 50 por elegir, de a 5.
  const paso = Math.max(1, Math.round(total / 10))

  if (c.opciones.length === 1) {
    const o = c.opciones[0]
    return (
      <div className="flex items-center gap-3">
        <Foto p={o} />
        <p className="min-w-0 flex-1 text-sm text-tinta">
          <strong className="tabular-nums">{numero(total)}</strong> × {o.nombre_corto ?? o.producto}
        </p>
      </div>
    )
  }

  return (
    <fieldset className="rounded-lg border border-arena bg-white p-3">
      <legend className="px-1 text-sm font-medium text-tinta">
        {numero(total)} a elegir
      </legend>
      <p
        role="status"
        className={[
          'mb-2 text-xs',
          falta === 0 ? 'text-oro-oscuro' : falta > 0 ? 'text-tinta-suave' : 'text-red-700',
        ].join(' ')}
      >
        {falta === 0
          ? 'Listo, completo.'
          : falta > 0
            ? `Faltan ${numero(falta)} por elegir.`
            : `Te pasaste por ${numero(-falta)}.`}
      </p>
      <ul className="space-y-2">
        {c.opciones.map((o) => {
          const n = elegidos[o.sku] ?? 0
          return (
            <li key={o.sku} className="flex items-center gap-3">
              <Foto p={o} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-tinta">{o.nombre_corto ?? o.producto}</p>
                {!o.hay_stock ? (
                  <p className="text-[11px] text-red-700">Sin stock</p>
                ) : (
                  n !== total && (
                    <button
                      type="button"
                      onClick={() => todoEn(o.sku)}
                      className="text-[11px] text-tinta-suave underline decoration-arena underline-offset-2 hover:text-tinta"
                    >
                      Todo de este
                    </button>
                  )
                )}
              </div>
              {o.hay_stock && (
                <Paso
                  valor={n}
                  min={0}
                  paso={paso}
                  cambiar={(v) => poner(o.sku, v)}
                  etiqueta={o.nombre_corto ?? o.producto}
                />
              )}
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

function Foto({ p }: { p: { foto: string | null } }) {
  const url = urlDeFoto(p.foto)
  return (
    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-arena bg-white">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-contain" />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          <Monograma size={20} className="opacity-25" />
        </span>
      )}
    </span>
  )
}

/** Menos, el número (se puede escribir) y más. */
function Paso({
  valor,
  cambiar,
  min,
  paso = 1,
  etiqueta,
}: {
  valor: number
  cambiar: (n: number) => void
  min: number
  paso?: number
  etiqueta: string
}) {
  const boton =
    'flex h-8 w-8 items-center justify-center rounded-full border border-arena text-tinta transition hover:border-tinta disabled:opacity-40'
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => cambiar(Math.max(min, valor - paso))}
        disabled={valor <= min}
        aria-label={`Menos ${etiqueta}`}
        className={boton}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        value={valor}
        onChange={(ev) => {
          const n = Math.floor(Number(ev.target.value))
          cambiar(Number.isFinite(n) ? Math.max(min, n) : min)
        }}
        aria-label={`Cantidad de ${etiqueta}`}
        className="w-14 rounded-md border border-arena bg-white py-1 text-center text-sm tabular-nums text-tinta outline-none focus:border-oro [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => cambiar(valor + paso)}
        aria-label={`Más ${etiqueta}`}
        className={boton}
      >
        +
      </button>
    </div>
  )
}
