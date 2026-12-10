'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useActionState } from 'react'
import { pedirRecuperacion, type EstadoFormulario } from '../actions'

const inicial: EstadoFormulario = {}

function Formulario() {
  const motivo = useSearchParams().get('motivo')
  const [estado, accion, pendiente] = useActionState(pedirRecuperacion, inicial)

  if (estado.ok) {
    return (
      <div className="space-y-4">
        <h1 className="titulo text-2xl text-tinta">Revisá tu mail</h1>
        <p className="text-sm leading-relaxed text-tinta-suave">{estado.ok}</p>
        <p className="text-sm text-tinta-suave">
          Si no aparece en unos minutos, mirá en la carpeta de spam.
        </p>
        <Link
          href="/login"
          className="inline-block font-medium text-tinta underline decoration-oro underline-offset-4"
        >
          Volver a entrar
        </Link>
      </div>
    )
  }

  return (
    <form action={accion} className="space-y-5">
      <div className="space-y-1.5">
        <h1 className="titulo text-2xl text-tinta">¿Olvidaste tu contraseña?</h1>
        <p className="text-sm text-tinta-suave">
          Escribí tu mail y te mandamos un enlace para elegir una nueva.
        </p>
      </div>

      {motivo === 'link_vencido' && (
        <p className="rounded-lg border border-oro-claro bg-oro-palido/60 px-3 py-2 text-sm text-oro-oscuro">
          Ese enlace venció, ya se usó o se abrió en otro navegador. Pedí uno nuevo.
        </p>
      )}

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          Mail
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={estado.valores?.email ?? ''}
          className="w-full rounded-lg border border-arena bg-white px-3 py-2.5 text-sm text-tinta outline-none focus:border-oro focus:ring-1 focus:ring-oro"
        />
      </div>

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
        disabled={pendiente}
        className="w-full rounded-lg bg-tinta px-3 py-3 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90 disabled:opacity-60"
      >
        {pendiente ? 'Enviando…' : 'Mandarme el enlace'}
      </button>

      <p className="text-sm text-tinta-suave">
        ¿Te acordaste?{' '}
        <Link href="/login" className="font-medium text-tinta underline decoration-oro underline-offset-4">
          Volver a entrar
        </Link>
      </p>
    </form>
  )
}

export default function RecuperarPage() {
  return (
    <Suspense fallback={null}>
      <Formulario />
    </Suspense>
  )
}
