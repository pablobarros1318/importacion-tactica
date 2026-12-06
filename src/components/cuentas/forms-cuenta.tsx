'use client'

import { useActionState, useState } from 'react'
import {
  habilitarCuenta,
  registrarPagoCuenta,
  type EstadoCta,
} from '@/app/(panel)/panel/cuentas/acciones'
import { pesos, aNumero } from '@/lib/format'
import { CampoDecimal } from '@/components/campo-decimal'

const inicial: EstadoCta = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900'

function Mensajes({ res }: { res: EstadoCta }) {
  return (
    <>
      {res.error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="w-full text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </>
  )
}

/** Abrirle la cuenta a un cliente que todavía no la tiene. */
export function FormAbrirCuenta({
  clientes,
}: {
  clientes: { id: number; nombre: string }[]
}) {
  const [res, accion, pendiente] = useActionState(habilitarCuenta, inicial)

  if (clientes.length === 0) {
    return <p className="text-sm text-stone-500">Todos los clientes ya tienen cuenta.</p>
  }

  return (
    <form action={accion} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="habilitada" value="1" />
      <label className="text-sm">
        <span className="mb-1 block text-xs text-stone-500">Cliente</span>
        <select name="cliente_id" required defaultValue="" className={`${campo} w-64`}>
          <option value="" disabled>
            Elegí un cliente…
          </option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pendiente}
        className="mb-0.5 rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Abriendo…' : 'Abrir cuenta corriente'}
      </button>
      <Mensajes res={res} />
    </form>
  )
}

/** Cerrar (o volver a abrir) la cuenta. Cerrarla no borra lo que debe. */
export function BotonHabilitar({
  clienteId,
  habilitada,
}: {
  clienteId: number
  habilitada: boolean
}) {
  const [res, accion, pendiente] = useActionState(habilitarCuenta, inicial)
  return (
    <form action={accion} className="space-y-1">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <input type="hidden" name="habilitada" value={habilitada ? '' : '1'} />
      <button
        type="submit"
        disabled={pendiente}
        className="text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900 disabled:opacity-60"
      >
        {habilitada ? 'Cerrar la cuenta' : 'Volver a abrir la cuenta'}
      </button>
      <Mensajes res={res} />
    </form>
  )
}

/** Un pago a cuenta. Se imputa solo a los pedidos más viejos primero. */
export function FormPagoCuenta({
  clienteId,
  saldo,
  hoy,
}: {
  clienteId: number
  saldo: number
  /** 'YYYY-MM-DD' en Argentina, para el valor por defecto de la fecha. */
  hoy: string
}) {
  const [res, accion, pendiente] = useActionState(registrarPagoCuenta, inicial)
  const [monto, setMonto] = useState('')
  const escrito = aNumero(monto)
  const valido = Number.isFinite(escrito) && escrito > 0

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">¿Cuánto pagó?</span>
          <CampoDecimal
            name="monto"
            value={monto}
            onChange={setMonto}
            placeholder={saldo > 0 ? String(Math.round(saldo)) : '0'}
            aria-label="Monto del pago"
            className={`${campo} w-36 tabular-nums`}
          />
        </label>
        <label className="w-40 text-sm">
          <span className="mb-1 block text-xs text-stone-500">¿Cómo pagó?</span>
          <select name="metodo" defaultValue="transferencia" className={campo}>
            <option value="transferencia">Transferencia</option>
            <option value="efectivo">Efectivo</option>
            <option value="mercadopago">Mercado Pago</option>
            <option value="otro">Otro</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">Fecha</span>
          <input type="date" name="fecha" defaultValue={hoy} max={hoy} className={`${campo} w-40`} />
        </label>
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">
            Referencia <span className="text-stone-400">(opcional)</span>
          </span>
          <input name="referencia" placeholder="número de operación…" className={campo} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-stone-500">
          Nota <span className="text-stone-400">(opcional)</span>
        </span>
        <input name="notas" className={campo} />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente || !valido}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Anotando…' : valido ? `Anotar pago de ${pesos(escrito)}` : 'Anotar pago'}
        </button>
        {valido && saldo > 0 && (
          <span className="text-sm text-stone-500">
            {escrito >= saldo
              ? escrito > saldo
                ? `Queda a favor ${pesos(escrito - saldo)}.`
                : 'Queda en cero.'
              : `Queda debiendo ${pesos(saldo - escrito)}.`}
          </span>
        )}
      </div>
      <Mensajes res={res} />
    </form>
  )
}
