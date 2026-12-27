'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { hacerPedido, type EstadoPortal } from '@/app/(portal)/portal/acciones'
import { CamposEnvioPedido, type DomicilioGuardado } from '@/components/clientes/campos-cliente'
import { Destello, Monograma } from '@/components/marca'
import { ContadorCantidad } from '@/components/portal/contador-cantidad'
import {
  EstimacionEnvio,
  MOSTRAR_ESTIMACION,
  type DestinoEnvio,
} from '@/components/portal/estimacion-envio'
import { ponerPromo, useCesta, type LineaPromo } from '@/components/portal/use-cesta'
import { SinPrecios, useSinPrecios } from '@/components/portal/sin-precios'
import { CartelOferta, PrecioTachado } from '@/components/portal/precio-oferta'
import { ElegirPromo } from '@/components/portal/promociones'
import { vaciarCarrito } from '@/lib/carrito'
import { pesos } from '@/lib/format'
import { armarEnvio, type Renglon } from '@/lib/peso-envio'
import { conQuienSuma } from '@/lib/grupos-precio'
import { urlDeFoto } from '@/lib/imagenes'
import { cantidad as enUnidad, esGranel, precioPorUnidad } from '@/lib/unidades'
import { fichas, type Categoria, type FotosCategoria, type Producto } from '@/lib/vidriera'
import { fotoDePromo, paraLaBase, type Promocion, type PromoVista } from '@/lib/promociones'

const inicial: EstadoPortal = {}

/** Lo que el cliente tiene puesto como destino, leído del formulario. */
function leerDestino(form: HTMLFormElement | null): DestinoEnvio {
  const f = form ? new FormData(form) : null
  const tipo = String(f?.get('tipo_envio') ?? '')
  return {
    tipo: tipo === 'domicilio' || tipo === 'sucursal' ? tipo : '',
    provincia: String(f?.get('provincia_envio') ?? ''),
    cp: String(f?.get('codigo_postal_envio') ?? ''),
  }
}
const campo =
  'w-full rounded-lg border border-arena bg-white px-3 py-2 text-sm outline-none focus:border-oro'

/**
 * La página del carrito: revisar, ajustar cantidades y confirmar.
 *
 * Al confirmar viajan sólo los SKU y las cantidades; los precios los pone la
 * base. El carrito se vacía recién cuando el pedido quedó hecho.
 */
export function Carrito({
  productos,
  categorias,
  fotosCategoria = {},
  domicilioGuardado = null,
  publico = false,
  promociones = [],
  medidas = {},
}: {
  productos: Producto[]
  categorias: Categoria[]
  /** Las fotos de grupo, para la variante que no tiene una propia. */
  fotosCategoria?: FotosCategoria
  /** Lo que el cliente tiene en "Mis datos", para proponerlo en el envío. */
  domicilioGuardado?: DomicilioGuardado | null
  /** Sin cuenta se puede revisar, pero para confirmar hay que entrar. */
  publico?: boolean
  /** Las promociones vigentes: las del carrito se muestran y se revisan. */
  promociones?: Promocion[]
  /** Largo, ancho y alto de una pieza (cm) por SKU, para estimar el envío. */
  medidas?: Record<string, [number, number, number]>
}) {
  const router = useRouter()
  const { cesta, lineas, lineasPromo, renglones, total, resumenCantidad, cortos } = useCesta(
    productos,
    categorias,
    promociones,
  )
  const [cambiando, setCambiando] = useState<PromoVista | null>(null)
  const [estado, accion, pendiente] = useActionState(hacerPedido, inicial)
  const [entrega, setEntrega] = useState<'retiro' | 'envio'>('envio')
  const formRef = useRef<HTMLFormElement>(null)
  const [destino, setDestino] = useState<DestinoEnvio>({ tipo: '', provincia: '', cp: '' })
  // Los campos del envío arrancan con lo de "Mis datos": se leen al aparecer.
  useEffect(() => {
    if (entrega === 'envio') setDestino(leerDestino(formRef.current))
  }, [entrega])

  // En qué cajas va el pedido y cuánto pesan, para estimar el envío.
  const envio = useMemo(() => {
    const renglones: Renglon[] = lineas.map((l) => ({
      v: l.p,
      cantidad: l.cantidad,
      medidas: medidas[l.p.sku] ?? null,
    }))
    for (const l of lineasPromo) {
      const porSku = new Map(
        l.vista.componentes.flatMap((c) => c.opciones.map((o) => [o.sku, o] as const)),
      )
      for (const skus of Object.values(l.eleccion.eleccion)) {
        for (const [sku, n] of Object.entries(skus)) {
          const o = porSku.get(sku)
          // Sin la variante no se sabe qué es: armarEnvio lo da por incompleto.
          renglones.push({
            v: o ?? { unidad: 'unidad', peso_gr: null },
            cantidad: n,
            medidas: medidas[sku] ?? null,
          })
        }
      }
    }
    return armarEnvio(renglones)
  }, [lineas, lineasPromo, medidas])
  // Sin foto propia se muestra la del grupo, igual que en el catálogo.
  const fotoDeGrupo = useMemo(
    () =>
      new Map(
        fichas(productos, fotosCategoria).flatMap((f) =>
          f.variantes.map((v) => [v.sku, f.fotosGrupo[0]] as const),
        ),
      ),
    [productos, fotosCategoria],
  )
  const catalogo = publico ? '/' : '/portal'

  useEffect(() => {
    if (!estado.pedido) return
    vaciarCarrito()
    router.replace(`/portal/mis-pedidos?nuevo=${encodeURIComponent(estado.pedido)}`)
  }, [estado.pedido, router])

  if (estado.pedido) {
    return (
      <p role="status" className="py-16 text-center text-sm text-tinta-suave">
        Recibimos tu pedido <strong className="text-tinta">{estado.pedido}</strong>. Un segundo…
      </p>
    )
  }

  if (renglones === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-arena px-6 py-16 text-center">
        <p className="titulo text-xl text-tinta">Tu carrito está vacío</p>
        <p className="mt-1 text-sm text-tinta-suave">
          Lo que agregues del catálogo aparece acá.
        </p>
        <Link
          href={catalogo}
          className="mt-5 inline-block rounded-full bg-tinta px-5 py-2.5 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90"
        >
          Ver el catálogo
        </Link>
      </div>
    )
  }

  // "Con 20 más te queda a…" vale para todo el grupo: se dice una sola vez, en
  // su primer renglón, y no en cada color.
  const avisados = new Set<string>()

  return (
    <SinPrecios value={publico}>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      {/* -------------------------------------------------------- productos - */}
      <section aria-label="Productos del carrito" className="space-y-4">
        {lineasPromo.length > 0 && (
          <ul
            aria-label="Promociones"
            className="divide-y divide-arena overflow-hidden rounded-2xl border border-oro-claro bg-crema-hueso"
          >
            {lineasPromo.map((l) => (
              <RenglonPromo key={l.vista.promo.id} l={l} cambiar={() => setCambiando(l.vista)} />
            ))}
          </ul>
        )}
        {cambiando && <ElegirPromo vista={cambiando} cerrar={() => setCambiando(null)} />}

        {lineas.length > 0 && (
          <ul className="divide-y divide-arena overflow-hidden rounded-2xl border border-arena bg-crema-hueso">
            {lineas.map((l) => {
              const foto = urlDeFoto(l.p.foto) ?? urlDeFoto(fotoDeGrupo.get(l.p.sku))
              const nombre = l.p.nombre_corto ?? l.p.producto
              const grupo = conQuienSuma(l.p)
              const cerca =
                l.pres || avisados.has(grupo) ? null : cesta.proximo(l.p)
              if (!l.pres) avisados.add(grupo)

              return (
                <li key={l.p.sku} data-sku={l.p.sku} className="flex gap-3 p-3 sm:gap-4 sm:p-4">
                  <Link
                    href={`${catalogo}#variante-${l.p.variante_id}`}
                    aria-label={`Ver ${nombre}`}
                    className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-arena bg-crema-suave"
                  >
                    {foto ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={foto} alt="" className="h-full w-full bg-white object-contain" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center">
                        <Monograma size={32} className="opacity-25" />
                      </span>
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-tinta">{nombre}</p>
                        <p className="mt-0.5 text-xs text-tinta-suave">
                          {l.visto && <PrecioTachado visto={l.visto} unidad={l.p.unidad} />}
                          {l.pres
                            ? `Paquete de ${enUnidad(Number(l.pres.contenido), l.p.unidad)}${
                                publico ? '' : ` · ${pesos(l.precio)}`
                              }`
                            : publico
                              ? null
                              : `${precioPorUnidad(l.precio, l.p.unidad)}${
                                esGranel(l.p.unidad) ? '' : ' c/u'
                              }`}
                        </p>
                        {l.visto?.enOferta && l.p.oferta && (
                          <p className="mt-1">
                            <CartelOferta oferta={l.p.oferta} />
                          </p>
                        )}
                      </div>
                      {!publico && (
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-tinta">
                          {pesos(l.subtotal)}
                        </p>
                      )}
                    </div>

                    <div className="mt-2 flex items-center gap-3">
                      <div className="w-40">
                        <ContadorCantidad p={l.p} cesta={cesta} etiqueta={nombre} />
                      </div>
                      <button
                        type="button"
                        onClick={() => cesta.poner(l.p.sku, 0)}
                        aria-label={`Quitar ${nombre}`}
                        className="text-xs text-tinta-suave underline decoration-arena underline-offset-4 transition hover:text-red-700"
                      >
                        Quitar
                      </button>
                    </div>

                    {cerca && (
                      <p className="mt-2 text-xs text-oro-oscuro">
                        Con {enUnidad(cerca.faltan, l.p.unidad)} más
                        {l.p.oferta
                          ? ' de esta promoción'
                          : l.p.agrupa_cantidades && l.p.hermanas_de_grupo > 1
                            ? ' de esta línea'
                            : ''}{' '}
                        te queda a {precioPorUnidad(cerca.precio, l.p.unidad)}.
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <Link
          href={catalogo}
          className="inline-block text-sm text-tinta-suave underline decoration-arena underline-offset-4 transition hover:text-tinta hover:decoration-oro"
        >
          ← Seguir comprando
        </Link>
      </section>

      {/* ---------------------------------------------------------- resumen - */}
      <section
        aria-label="Resumen del pedido"
        className="space-y-4 rounded-2xl border border-oro-claro bg-crema-hueso p-4 sm:p-5"
      >
        <div>
          <p className="text-sm text-tinta-suave">{resumenCantidad}</p>
          {!publico && (
            <p className="flex items-baseline justify-between gap-3">
              <span className="titulo text-xl text-tinta">Total</span>
              <span data-total className="text-2xl font-semibold tabular-nums text-tinta">
                {pesos(total)}
              </span>
            </p>
          )}
          <p className="mt-1 text-xs text-tinta-suave">El envío se coordina aparte.</p>
        </div>

        {cortos.length > 0 && (
          <ul
            role="alert"
            className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {cortos.map((c) => (
              <li key={c}>{c}.</li>
            ))}
          </ul>
        )}

        {publico ? (
          <div className="space-y-3 border-t border-arena pt-4">
            <p className="text-sm text-tinta-suave">
              Para ver los precios y confirmar el pedido necesitás una cuenta. Es un minuto, y
              el carrito te espera acá.
            </p>
            <Link
              href="/registro"
              className="block rounded-lg bg-tinta px-4 py-3 text-center text-sm font-medium text-crema-hueso transition hover:bg-tinta/90"
            >
              Crear cuenta y continuar
            </Link>
            <Link
              href="/login?volver=/portal/carrito"
              className="block rounded-lg border border-tinta px-4 py-3 text-center text-sm font-medium text-tinta transition hover:bg-tinta hover:text-crema-hueso"
            >
              Ya tengo cuenta
            </Link>
          </div>
        ) : (
          <form
            ref={formRef}
            action={accion}
            onChange={(e) => setDestino(leerDestino(e.currentTarget))}
            className="space-y-3 border-t border-arena pt-4"
          >
            <input
              type="hidden"
              name="carrito"
              value={JSON.stringify([
                ...lineas.map((l) =>
                  l.pres
                    ? { sku: l.p.sku, presentacion_id: l.pres.id, paquetes: l.paquetes }
                    : { sku: l.p.sku, cantidad: l.cantidad },
                ),
                // De la promo viaja qué se eligió, no el precio.
                ...lineasPromo.map((l) => paraLaBase(l.vista.promo.id, l.eleccion)),
              ])}
            />

            <label className="block text-sm">
              <span className="mb-1 block font-medium">¿Cómo lo recibís?</span>
              <select
                name="metodo_entrega"
                value={entrega}
                onChange={(e) => setEntrega(e.target.value as 'retiro' | 'envio')}
                className={campo}
              >
                {/* El envío va primero y elegido: es lo que usa casi todo el
                    mundo. Lo demás (retiro, moto) se acuerda y lo define el panel. */}
                <option value="envio">Envío por correo</option>
                <option value="retiro">Acordar entrega</option>
              </select>
            </label>

            {/* No se pregunta de qué sede sale: eso lo decide quien prepara el
                pedido, mirando dónde hay stock. */}
            {entrega === 'retiro' ? (
              <p className="text-sm text-tinta-suave">
                Te escribimos por WhatsApp para acordar cómo y cuándo lo recibís.
              </p>
            ) : (
              <>
                <CamposEnvioPedido
                  valores={estado.valores?.tipo_envio ? estado.valores : undefined}
                  guardado={domicilioGuardado}
                  clase={campo}
                  compacto
                />
                {MOSTRAR_ESTIMACION && <EstimacionEnvio envio={envio} destino={destino} />}
              </>
            )}

            <label className="block text-sm">
              <span className="mb-1 block font-medium">
                ¿Algo que tengamos que saber?{' '}
                <span className="font-normal text-tinta-suave">(opcional)</span>
              </span>
              <input
                name="observaciones"
                placeholder="Lo necesito para el viernes…"
                defaultValue={estado.valores?.observaciones ?? ''}
                className={campo}
              />
            </label>

            {estado.error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {estado.error}
              </p>
            )}

            <button
              type="submit"
              disabled={pendiente || cortos.length > 0}
              className="w-full rounded-lg bg-tinta px-4 py-3 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90 disabled:opacity-60"
            >
              {pendiente ? 'Enviando…' : 'Confirmar el pedido'}
            </button>

            <p className="flex items-start gap-1.5 text-xs text-tinta-suave">
              <Destello size={9} className="mt-1 shrink-0 text-oro" />
              No se paga ahora: te escribimos para coordinar el pago y la entrega.
            </p>
          </form>
        )}
      </section>
    </div>
    </SinPrecios>
  )
}

/** Un renglón de promoción: qué trae, cuántas veces, y cambiar o quitar. */
function RenglonPromo({ l, cambiar }: { l: LineaPromo; cambiar: () => void }) {
  const { promo } = l.vista
  const sinPrecios = useSinPrecios()
  const foto = urlDeFoto(fotoDePromo(l.vista))
  const nombreDe = new Map(
    l.vista.componentes.flatMap((c) => c.opciones.map((o) => [o.sku, o.nombre_corto ?? o.producto])),
  )
  const detalle = Object.values(l.eleccion.eleccion)
    .flatMap((skus) => Object.entries(skus))
    .filter(([, n]) => n > 0)
    .map(([sku, n]) => `${n.toLocaleString('es-AR')} × ${nombreDe.get(sku) ?? sku}`)

  return (
    <li data-promo={promo.id} className="flex gap-3 p-3 sm:gap-4 sm:p-4">
      <span className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-arena bg-white">
        {foto ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={foto} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="flex h-full w-full items-center justify-center">
            <Monograma size={32} className="opacity-25" />
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
              {promo.etiqueta || 'Promo'}
            </p>
            <p className="text-sm font-medium text-tinta">
              {promo.nombre}
              {l.eleccion.veces > 1 && (
                <span className="font-normal text-tinta-suave"> × {l.eleccion.veces}</span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-tinta-suave">{detalle.join(' · ')}</p>
          </div>
          {!sinPrecios && (
            <p className="shrink-0 text-sm font-semibold tabular-nums text-tinta">
              {pesos(l.subtotal)}
            </p>
          )}
        </div>
        <div className="mt-2 flex items-center gap-4">
          <button
            type="button"
            onClick={cambiar}
            className="text-xs text-tinta underline decoration-oro underline-offset-4 hover:text-tinta-suave"
          >
            Cambiar
          </button>
          <button
            type="button"
            onClick={() => ponerPromo(promo.id, null)}
            aria-label={`Quitar ${promo.nombre}`}
            className="text-xs text-tinta-suave underline decoration-arena underline-offset-4 transition hover:text-red-700"
          >
            Quitar
          </button>
        </div>
      </div>
    </li>
  )
}
