'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { elegirContrasena, type EstadoFormulario } from '../../actions'
import { CampoContrasena } from '@/components/campo-contrasena'

const inicial: EstadoFormulario = {}

/**
 * Se llega desde el enlace del mail, ya con sesión: /auth/callback canjeó el
 * código antes de traer a la persona acá. Si guarda bien, entra directo.
 */
export default function NuevaContrasenaPage() {
  const [estado, accion, pendiente] = useActionState(elegirContrasena, inicial)

  return (
    <form action={accion} className="space-y-5">
      <div className="space-y-1.5">
        <h1 className="titulo text-2xl text-tinta">Elegí tu contraseña nueva</h1>
        <p className="text-sm text-tinta-suave">Después de guardarla, entrás directo.</p>
      </div>

      <CampoContrasena
        id="password"
        label="Contraseña nueva"
        autoComplete="new-password"
        minLength={8}
        ayuda="Al menos 8 caracteres."
      />

      <CampoContrasena
        id="repetida"
        name="repetida"
        label="Repetila"
        autoComplete="new-password"
        minLength={8}
      />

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
        {pendiente ? 'Guardando…' : 'Guardar y entrar'}
      </button>

      <p className="text-sm text-tinta-suave">
        ¿El enlace no funciona?{' '}
        <Link href="/recuperar" className="font-medium text-tinta underline decoration-oro underline-offset-4">
          Pedí uno nuevo
        </Link>
      </p>
    </form>
  )
}
