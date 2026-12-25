'use client'

import { pesos } from '@/lib/format'
import { normalizarCP } from '@/lib/correo-argentino-cp'
import { letraDeProvincia, tarifaPorPeso, type PrecioAproximado } from '@/lib/tarifas-correo'
import type { Envio } from '@/lib/peso-envio'

/**
 * Si el cliente ve el costo aproximado del envío en el carrito. Apagado hasta
 * que estén cargados el peso y las medidas de todos los productos (Panel →
 * Envíos). Para volver a mostrarlo, poner `true`.
 */
export const MOSTRAR_ESTIMACION: boolean = false

export type DestinoEnvio = {
  tipo: 'domicilio' | 'sucursal' | ''
  provincia: string
  cp: string
}

const cm = (m: readonly number[]) => m.join('×')

/**
 * Cuánto saldría el envío por Correo Argentino, aproximado: sale de una tabla
 * de precios de MiCorreo (lib/tarifas-correo) y de las cajas en que va lo del
 * carrito (lib/peso-envio). No suma al total: el envío se cobra aparte.
 */
export function EstimacionEnvio({
  envio,
  destino,
}: {
  envio: Envio
  destino: DestinoEnvio
}) {
  const caja = 'space-y-1.5 rounded-lg border border-arena bg-white px-3 py-2.5 text-sm'

  const sinCalculo = (
    <div className={caja}>
      <p className="font-medium text-tinta">Costo del envío</p>
      <p className="text-xs text-tinta-suave">
        Para este pedido no podemos calcularlo acá. Te lo pasamos cuando te escribamos.
      </p>
    </div>
  )
  if (!envio.ok) return sinCalculo

  const letra = letraDeProvincia(destino.provincia)
  const cp = normalizarCP(destino.cp)

  if (!letra || !cp) {
    return (
      <div className={caja}>
        <p className="font-medium text-tinta">Costo del envío</p>
        <p className="text-xs text-tinta-suave">
          Completá la provincia y el código postal y te mostramos cuánto sale, aproximado.
        </p>
      </div>
    )
  }

  const tipos =
    destino.tipo === 'domicilio'
      ? (['D'] as const)
      : destino.tipo === 'sucursal'
        ? (['S'] as const)
        : (['D', 'S'] as const)

  // Cada caja se cotiza sola y se suman: el Correo cobra por paquete.
  const filas = tipos.flatMap((tipo) => {
    let suma: PrecioAproximado = { clasico: 0, expreso: 0 }
    for (const c of envio.cajas) {
      const t = tarifaPorPeso({ provincia: letra, cpDestino: cp, pesoKg: c.pesoKg, tipo })
      if (!t) return []
      suma = { clasico: suma.clasico + t.clasico, expreso: suma.expreso + t.expreso }
    }
    return [{ tipo, ...suma }]
  })
  if (filas.length === 0) return sinCalculo

  const { cajas } = envio
  const kg = cajas.reduce((s, c) => s + c.gramos, 0) / 1000
  // "una caja de 22×17×20 cm", "3 cajas de 30×20×20 cm y una de 15×15×10 cm"
  const cuantas = new Map<string, number>()
  for (const c of cajas) cuantas.set(cm(c.medidas), (cuantas.get(cm(c.medidas)) ?? 0) + 1)
  const queCajas = [...cuantas]
    .map(([m, n]) => (n === 1 ? `una caja de ${m} cm` : `${n} cajas de ${m} cm`))
    .join(' y ')

  return (
    <div className={caja}>
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-tinta">Costo del envío</span>
        <span className="rounded-full bg-oro-claro/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-oro-oscuro">
          Aproximado
        </span>
      </p>
      <ul className="space-y-1">
        {filas.map((f) => (
          <li key={f.tipo} className="space-y-0.5">
            {tipos.length > 1 && (
              <p className="text-xs font-medium text-tinta-suave">
                {f.tipo === 'D' ? 'A domicilio' : 'A sucursal del correo'}
              </p>
            )}
            <p className="flex justify-between gap-3">
              <span className="text-tinta-suave">Clásico · 2 a 5 días hábiles</span>
              <span className="tabular-nums text-tinta">{pesos(f.clasico)}</span>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-tinta-suave">Expreso · 1 a 3 días hábiles</span>
              <span className="tabular-nums text-tinta">{pesos(f.expreso)}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-tinta-suave">
        Es un aproximado por Correo Argentino: {queCajas}, unos{' '}
        {kg.toLocaleString('es-AR', { maximumFractionDigits: 1 })} kg con embalaje. El
        costo final te lo confirmamos al despachar, y se paga aparte del pedido.
      </p>
    </div>
  )
}
