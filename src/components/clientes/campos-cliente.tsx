'use client'

import { useState } from 'react'
import { PROVINCIAS, type TipoEnvio } from '@/lib/datos-cliente'

export type ValoresCliente = {
  nombre?: string
  apellido?: string
  direccion?: string
  ciudad?: string
  provincia?: string
  codigo_postal?: string
  sucursal_correo?: string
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

function SelectProvincia({
  name,
  valor,
  requerido,
  clase,
}: {
  name: string
  valor: string
  requerido: boolean
  clase: string
}) {
  const rara = valor && !(PROVINCIAS as readonly string[]).includes(valor)
  return (
    <select name={name} required={requerido} defaultValue={valor} className={clase}>
      <option value="">{requerido ? 'Elegí…' : '—'}</option>
      {rara && <option value={valor}>{valor}</option>}
      {PROVINCIAS.map((p) => (
        <option key={p} value={p}>
          {p}
        </option>
      ))}
    </select>
  )
}

const opcional = <span className="font-normal text-stone-400">(opcional)</span>

/**
 * Dónde vive el cliente. Provincia, ciudad y código postal son obligatorios;
 * la dirección y la sucursal del correo son opcionales y sólo sirven para
 * proponerlas en cada pedido.
 */
export function CamposDomicilio({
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
  return (
    <div className={compacto ? 'grid grid-cols-2 gap-3' : 'grid gap-3 sm:grid-cols-3'}>
      <label className={compacto ? 'col-span-2 block text-sm' : 'block text-sm'}>
        <span className={claseEtiqueta}>Provincia</span>
        <SelectProvincia name="provincia" valor={valores.provincia ?? ''} requerido clase={clase} />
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
        <span className={claseEtiqueta}>Dirección {opcional}</span>
        <input
          name="direccion"
          autoComplete="street-address"
          placeholder="Calle, número, piso"
          defaultValue={valores.direccion ?? ''}
          className={clase}
        />
      </label>

      <label className="col-span-full block text-sm">
        <span className={claseEtiqueta}>Sucursal del correo {opcional}</span>
        <input
          name="sucursal_correo"
          autoComplete="off"
          placeholder="Ej: Correo Argentino, sucursal centro"
          defaultValue={valores.sucursal_correo ?? ''}
          className={clase}
        />
      </label>
    </div>
  )
}

/** A dónde va la moto, o cómo se entrega si es "otro". Opcional. */
export function CampoAcuerdo({
  entrega,
  valor,
  clase,
}: {
  entrega: 'moto' | 'otro'
  valor: string
  clase: string
}) {
  const moto = entrega === 'moto'
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">
        {moto ? '¿A dónde va?' : '¿Cómo se entrega?'} {opcional}
      </span>
      <input
        // Al cambiar de opción el campo cambia de sentido: se rehace.
        key={entrega}
        name="detalle_entrega"
        autoComplete="off"
        placeholder={moto ? 'Dirección, piso, referencia' : 'Ej: se lo alcanzo el jueves'}
        defaultValue={valor}
        className={clase}
      />
    </label>
  )
}

export type DomicilioGuardado = {
  [K in 'direccion' | 'sucursal_correo' | 'ciudad' | 'provincia' | 'codigo_postal']?: string | null
}

export type ValoresEnvio = {
  tipo_envio?: string
  direccion_envio?: string
  ciudad_envio?: string
  provincia_envio?: string
  codigo_postal_envio?: string
}

/**
 * El envío de un pedido: a domicilio o a sucursal del correo. Provincia,
 * ciudad y código postal van siempre; la dirección es obligatoria sólo a
 * domicilio, y a sucursal el campo es la sucursal (opcional). Se propone lo
 * que el cliente tiene cargado en su perfil.
 */
export function CamposEnvioPedido({
  valores,
  guardado,
  clase,
  claseEtiqueta = 'mb-1 block text-sm font-medium',
  compacto = false,
}: {
  /** Lo que se mandó y volvió con error. Manda sobre `guardado`. */
  valores?: ValoresEnvio
  /** Lo que el cliente tiene cargado en su perfil. */
  guardado?: DomicilioGuardado | null
  clase: string
  claseEtiqueta?: string
  compacto?: boolean
}) {
  const inicial: TipoEnvio | '' =
    valores?.tipo_envio === 'domicilio' || valores?.tipo_envio === 'sucursal'
      ? valores.tipo_envio
      : ''
  const [tipo, setTipo] = useState<TipoEnvio | ''>(inicial)
  const sucursal = tipo === 'sucursal'
  const v = (k: keyof ValoresEnvio, g: keyof DomicilioGuardado) =>
    valores?.[k] ?? guardado?.[g] ?? ''

  // Lo que volvió con error vale sólo para el tipo con que se mandó; si
  // después cambia de tipo, se propone lo del perfil para el tipo nuevo.
  const destino =
    valores && valores.tipo_envio === tipo
      ? valores.direccion_envio ?? ''
      : (sucursal ? guardado?.sucursal_correo : guardado?.direccion) ?? ''

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className={claseEtiqueta}>¿A dónde va?</legend>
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
          <SelectProvincia
            name="provincia_envio"
            valor={v('provincia_envio', 'provincia')}
            requerido
            clase={clase}
          />
        </label>

        <label className="block text-sm">
          <span className={claseEtiqueta}>Ciudad</span>
          <input
            name="ciudad_envio"
            required
            autoComplete="address-level2"
            defaultValue={v('ciudad_envio', 'ciudad')}
            className={clase}
          />
        </label>

        <label className="block text-sm">
          <span className={claseEtiqueta}>Código postal</span>
          <input
            name="codigo_postal_envio"
            required
            autoComplete="postal-code"
            defaultValue={v('codigo_postal_envio', 'codigo_postal')}
            className={clase}
          />
        </label>

        {tipo && (
          <label className="col-span-full block text-sm">
            <span className={claseEtiqueta}>
              {sucursal ? <>Sucursal del correo {opcional}</> : 'Dirección (calle, número, piso)'}
            </span>
            <input
              // Al cambiar de tipo el campo cambia de sentido: rehacerlo evita
              // que quede la calle como si fuera la sucursal.
              key={tipo}
              name="direccion_envio"
              required={!sucursal}
              autoComplete={sucursal ? 'off' : 'street-address'}
              placeholder={sucursal ? 'Ej: Correo Argentino, sucursal centro' : undefined}
              defaultValue={destino}
              className={clase}
            />
          </label>
        )}
      </div>
    </div>
  )
}
