'use client'

import { useState } from 'react'
import { PROVINCIAS, type TipoEnvio } from '@/lib/datos-cliente'

export type ValoresCliente = {
  nombre?: string
  apellido?: string
  tipo_envio?: string
  direccion?: string
  ciudad?: string
  provincia?: string
  codigo_postal?: string
}

/** Nombre y apellido, por separado. Los dos obligatorios. */
export function CamposNombre({
  valores,
  clase,
  claseEtiqueta = 'mb-1 block text-sm font-medium',
}: {
  valores: ValoresCliente
  clase: string
  claseEtiqueta?: string
}) {
  return (
    <>
      <label className="block text-sm">
        <span className={claseEtiqueta}>Nombre</span>
        <input
          name="nombre"
          required
          autoComplete="given-name"
          defaultValue={valores.nombre ?? ''}
          className={clase}
        />
      </label>
      <label className="block text-sm">
        <span className={claseEtiqueta}>Apellido</span>
        <input
          name="apellido"
          required
          autoComplete="family-name"
          defaultValue={valores.apellido ?? ''}
          className={clase}
        />
      </label>
    </>
  )
}

/**
 * Adónde va el envío. A domicilio pide la dirección; a sucursal, la dirección
 * pasa a ser opcional (sirve para anotar qué sucursal). Provincia, ciudad y
 * código postal van siempre.
 */
export function CamposEnvio({
  valores,
  clase,
  claseEtiqueta = 'mb-1 block text-sm font-medium',
  compacto = false,
}: {
  valores: ValoresCliente
  clase: string
  claseEtiqueta?: string
  /** Para cajas angostas: dos columnas en vez de tres. */
  compacto?: boolean
}) {
  const inicial: TipoEnvio | '' =
    valores.tipo_envio === 'domicilio' || valores.tipo_envio === 'sucursal' ? valores.tipo_envio : ''
  const [tipo, setTipo] = useState<TipoEnvio | ''>(inicial)
  const provincia = valores.provincia ?? ''
  const provinciaRara = provincia && !(PROVINCIAS as readonly string[]).includes(provincia)

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className={claseEtiqueta}>Envío</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(['domicilio', 'sucursal'] as const).map((t) => (
            <label key={t} className="inline-flex items-center gap-2">
              <input
                type="radio"
                name="tipo_envio"
                value={t}
                required
                checked={tipo === t}
                onChange={() => setTipo(t)}
              />
              {t === 'domicilio' ? 'A domicilio' : 'A sucursal del correo'}
            </label>
          ))}
        </div>
      </fieldset>

      <div className={compacto ? 'grid grid-cols-2 gap-3' : 'grid gap-3 sm:grid-cols-3'}>
        <label className={compacto ? 'col-span-2 block text-sm' : 'block text-sm'}>
          <span className={claseEtiqueta}>Provincia</span>
          <select name="provincia" required defaultValue={provincia} className={clase}>
            <option value="" disabled>
              Elegí…
            </option>
            {provinciaRara && <option value={provincia}>{provincia}</option>}
            {PROVINCIAS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          <span className={claseEtiqueta}>Ciudad</span>
          <input
            name="ciudad"
            required
            autoComplete="address-level2"
            defaultValue={valores.ciudad ?? ''}
            className={clase}
          />
        </label>

        <label className="block text-sm">
          <span className={claseEtiqueta}>Código postal</span>
          <input
            name="codigo_postal"
            required
            autoComplete="postal-code"
            defaultValue={valores.codigo_postal ?? ''}
            className={clase}
          />
        </label>

        <label className="col-span-full block text-sm">
          <span className={claseEtiqueta}>
            {tipo === 'sucursal' ? (
              <>
                Sucursal del correo <span className="font-normal text-stone-400">(opcional)</span>
              </>
            ) : (
              'Dirección (calle, número, piso)'
            )}
          </span>
          <input
            name="direccion"
            required={tipo !== 'sucursal'}
            autoComplete={tipo === 'sucursal' ? 'off' : 'street-address'}
            placeholder={tipo === 'sucursal' ? 'Ej: Correo Argentino, sucursal centro' : undefined}
            defaultValue={valores.direccion ?? ''}
            className={clase}
          />
        </label>
      </div>
    </div>
  )
}
