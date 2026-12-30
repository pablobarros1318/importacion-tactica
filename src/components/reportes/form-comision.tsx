'use client'

import { useActionState, useState } from 'react'
import {
  anotarComision,
  guardarComision,
  type EstadoCajas,
} from '@/app/(panel)/panel/reportes/mes/acciones'
import { CampoDecimal } from '@/components/campo-decimal'

const inicial: EstadoCajas = {}

const boton =
  'rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60'

function Aviso({ estado }: { estado: EstadoCajas }) {
  if (estado.error) {
    return (
      <p role="alert" className="w-full text-sm text-red-700">
        {estado.error}
      </p>
    )
  }
  return estado.ok ? (
    <p role="status" className="w-full text-sm text-emerald-700">
      {estado.ok}
    </p>
  ) : null
}

export function FormComision({
  porcentaje,
  desde,
}: {
  porcentaje: number
  /** 'YYYY-MM' */
  desde: string
}) {
  const [estado, accion, pendiente] = useActionState(guardarComision, inicial)
  const [pct, setPct] = useState(porcentaje > 0 ? String(porcentaje).replace('.', ',') : '')
  const [mes, setMes] = useState(desde)
  const campo = 'rounded-md border border-stone-300 px-2.5 py-1.5 text-sm'

  return (
    <form action={accion} className="flex flex-wrap items-end gap-3">
      <label className="text-sm">
        <span className="mb-1 block text-stone-500">Porcentaje</span>
        <span className="flex items-center gap-1">
          <CampoDecimal
            name="porcentaje"
            value={pct}
            onChange={setPct}
            required
            placeholder="5"
            aria-label="Porcentaje de comisión"
            className={`${campo} w-20 text-right tabular-nums`}
          />
          %
        </span>
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-stone-500">Desde el mes</span>
        <input
          type="month"
          name="desde"
          required
          value={mes}
          onChange={(e) => setMes(e.target.value)}
          className={campo}
        />
      </label>
      <button type="submit" disabled={pendiente} className={boton}>
        {pendiente ? 'Guardando…' : 'Guardar'}
      </button>
      <Aviso estado={estado} />
    </form>
  )
}

export function BotonAnotarComision({ mes, texto }: { mes: string; texto: string }) {
  const [estado, accion, pendiente] = useActionState(anotarComision, inicial)
  return (
    <form action={accion} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="mes" value={mes} />
      <button type="submit" disabled={pendiente} className={boton}>
        {pendiente ? 'Anotando…' : texto}
      </button>
      <Aviso estado={estado} />
    </form>
  )
}
