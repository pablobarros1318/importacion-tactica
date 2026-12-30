'use client'

import { useActionState, useState } from 'react'
import {
  cambiarEntrega,
  cambiarEstado,
  cambiarFecha,
  agregarPago,
  quitarPago,
  corregirCobro,
  guardarComentarioPago,
  generarArmados,
  cambiarSede,
  guardarCostoEnvio,
  cerrarArmadoDelPedido,
  darACuenta,
  ponerDescuento,
  editarSeguimiento,
  sacarDeCuenta,
  type EstadoPed,
} from '@/app/(panel)/panel/pedidos/acciones'
import { pesos, fechaHora, hoyLocal, aPesos } from '@/lib/format'
import { conPorcentaje, leerPorcentaje } from '@/lib/descuento'
import { PROVEEDORES_ENVIO, opcionesEntrega, type Entrega } from '@/lib/envios'
import {
  CampoAcuerdo,
  CamposEnvioPedido,
  type DomicilioGuardado,
  type ValoresEnvio,
} from '@/components/clientes/campos-cliente'
import { CampoDecimal } from '@/components/campo-decimal'
import {
  ComprobantesPago,
  ElegirComprobante,
  subirComprobante,
  type Comprobante,
} from '@/components/pedidos/comprobantes'

const inicial: EstadoPed = {}

type Paso = { estado: string; label: string; principal?: boolean }

/**
 * Qué se puede hacer desde cada estado, y qué significa hacerlo.
 *
 * El método de entrega cambia el final del flujo, no un detalle de redacción:
 * un pedido por correo TERMINA en "enviado" —ahí sale la mercadería y ahí se
 * descuenta el stock—, y uno que se retira termina en "entregado". Ofrecer los
 * dos botones en los dos casos era pedirle a quien despacha que adivine cuál
 * de los dos cierra la venta.
 */
function pasosDe(estado: string, esEnvio: boolean): Paso[] {
  switch (estado) {
    case 'pendiente':
      return [
        { estado: 'confirmado', label: 'Confirmar el pedido', principal: true },
        { estado: 'cancelado', label: 'Cancelar' },
      ]
    case 'confirmado':
      return [
        { estado: 'listo', label: 'Marcar listo', principal: true },
        { estado: 'armando', label: 'Marcar en armado' },
        { estado: 'cancelado', label: 'Cancelar' },
      ]
    case 'armando':
      return [
        { estado: 'listo', label: 'Marcar listo', principal: true },
        { estado: 'cancelado', label: 'Cancelar' },
      ]
    case 'listo':
      return [
        esEnvio
          ? { estado: 'enviado', label: 'Despachar por correo', principal: true }
          : { estado: 'entregado', label: 'Entregar al cliente', principal: true },
        { estado: 'cancelado', label: 'Cancelar' },
      ]
    case 'enviado':
      // Para un envío, acá se terminó: la mercadería salió y la venta ya está
      // contada. Para un retiro que alguien marcó enviado por error, todavía
      // falta el paso que descuenta.
      return esEnvio ? [] : [{ estado: 'entregado', label: 'Entregar al cliente', principal: true }]
    case 'cancelado':
      return [{ estado: 'pendiente', label: 'Retomar' }]
    default:
      return []
  }
}

/** Qué va a pasar si se toca el botón principal. Se lee antes de tocarlo. */
function queHace(estado: string, esEnvio: boolean, aArmar: number): string | null {
  switch (estado) {
    case 'pendiente':
      return aArmar > 0
        ? 'Confirmar aparta el stock para este pedido y reserva los insumos de lo que falte armar: nadie más los puede vender. La orden de armado se crea sola. Todavía no descuenta nada del stock físico y el pedido deja de poder editarse.'
        : 'Confirmar aparta el stock para este pedido: deja de estar disponible para otras ventas. Si falta armar algo, la orden de armado se crea sola. Todavía no descuenta nada, y a partir de acá el pedido ya no se puede editar.'
    case 'confirmado':
      return 'El stock ya está apartado. "Listo" quiere decir que está empaquetado y esperando; no mueve stock ni plata.'
    case 'armando':
      return 'Hay órdenes de armado abiertas. Cuando estén cerradas, marcalo listo.'
    case 'listo':
      return esEnvio
        ? 'Despachar descuenta el stock físico, cierra la venta y la suma a los reportes. Para un pedido por correo es el último paso: después no se puede tocar más.'
        : 'Entregar descuenta el stock físico, cierra la venta y la suma a los reportes. Después no se puede tocar más.'
    case 'enviado':
      return esEnvio
        ? 'El pedido salió por correo: el stock ya se descontó y la venta está contada. No queda nada más por hacer.'
        : null
    default:
      return null
  }
}

export function AccionesPedido({
  pedidoId,
  estado,
  pagado,
  aArmar,
  esEnvio,
  seguimiento,
  proveedorEnvio = null,
  saldo = 0,
  pagoParcial = 0,
  sedes,
  sedeInicial,
  sedeActual,
  faltaOrigen = [],
}: {
  pedidoId: number
  estado: string
  pagado: boolean
  aArmar: number
  esEnvio: boolean
  seguimiento: string | null
  /** Por qué correo sale (ver src/lib/envios.ts). */
  proveedorEnvio?: string | null
  /** Lo que falta pagar. */
  saldo?: number
  /** Lo que ya entró (seña o pagos parciales). */
  pagoParcial?: number
  sedes: { id: number; nombre: string }[]
  /** La que se propone al confirmar: donde está parado el admin. */
  sedeInicial: number
  /** La que tiene el pedido ahora. */
  sedeActual: number
  /** Productos en los que falta elegir de qué packs salen: sin eso no avanza. */
  faltaOrigen?: string[]
}) {
  const [res, accion, pendiente] = useActionState(cambiarEstado, inicial)
  const [sede, setSede] = useState(sedeInicial)
  const nombreDe = (id: number) => sedes.find((s) => s.id === id)?.nombre ?? '—'
  const opciones = pasosDe(estado, esEnvio)
  const explica = queHace(estado, esEnvio, aArmar)

  if (opciones.length === 0 && !explica) return null

  // El número de seguimiento sólo tiene sentido en los pedidos con envío, y
  // recién cuando están por salir. Es opcional: un cadete no tiene código.
  const pideSeguimiento = esEnvio && ['listo', 'enviado', 'armando'].includes(estado)

  return (
    <div className="space-y-3">
      {explica && (
        <p className="text-sm text-stone-600">{explica}</p>
      )}

      {opciones.length > 0 && (
        <form action={accion} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="pedido_id" value={pedidoId} />

          {estado === 'pendiente' && (
            <div className="w-full text-sm">
              <label className="block w-full sm:w-56">
                <span className="mb-1 block text-xs text-stone-500">¿De qué sede sale?</span>
                {/* El valor viaja en el campo oculto: React limpia los select
                    al enviar el formulario y volvería a mostrar la primera. */}
                <input type="hidden" name="sede_id" value={sede} />
                <select
                  key={String(pendiente)}
                  value={String(sede)}
                  disabled={pendiente}
                  onChange={(e) => setSede(Number(e.target.value))}
                  className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm font-medium outline-none focus:border-stone-900"
                >
                  {sedes.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </label>
              {sede !== sedeActual && (
                <span className="mt-1 block text-xs text-amber-700">
                  Está cargado en {nombreDe(sedeActual)}: al confirmar pasa a {nombreDe(sede)}.
                </span>
              )}
            </div>
          )}

          {pideSeguimiento && (
            <label className="mr-1 w-full self-start text-sm sm:w-52">
              <span className="mb-1 block text-xs text-stone-500">¿Por dónde sale?</span>
              <SelectProveedor
                // Si volvió con error, se rehace con lo que estaba elegido.
                key={res.valores?.proveedor_envio ?? 'inicial'}
                valor={res.valores?.proveedor_envio ?? proveedorEnvio ?? ''}
              />
            </label>
          )}

          {pideSeguimiento && (
            <label className="mr-1 w-full text-sm sm:w-72">
              <span className="mb-1 block text-xs text-stone-500">
                Número de seguimiento{' '}
                <span className="text-stone-400">(opcional)</span>
              </span>
              <input
                name="seguimiento"
                defaultValue={res.valores?.seguimiento ?? seguimiento ?? ''}
                placeholder="el código del correo o la app"
                className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
              />
              <span className="mt-1 block text-xs text-stone-500">
                Queda guardado y sale en el mail y en el WhatsApp que le avisan que salió. Sin el
                número, el mail espera a que lo cargues.
              </span>
            </label>
          )}
          {opciones.map((o) => (
            <button
              key={o.estado}
              type="submit"
              name="estado"
              value={o.estado}
              disabled={
                pendiente ||
                (faltaOrigen.length > 0 && ['listo', 'enviado', 'entregado'].includes(o.estado))
              }
              className={[
                'rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60',
                o.principal
                  ? 'bg-stone-900 text-white hover:bg-stone-800'
                  : 'border border-stone-300 hover:bg-stone-50',
              ].join(' ')}
            >
              {o.estado === 'confirmado' ? `Confirmar desde ${nombreDe(sede)}` : o.label}
            </button>
          ))}

          {res.error && (
            <p
              role="alert"
              className="w-full rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {res.error}
            </p>
          )}
          {res.ok && (
            <p role="status" className="w-full text-sm text-emerald-700">
              {res.ok}
            </p>
          )}
        </form>
      )}

      {faltaOrigen.length > 0 && (
        <p className="text-xs text-amber-700">
          Falta elegir de dónde sale: {faltaOrigen.join(', ')}.{' '}
          <a href="#productos" className="font-medium underline underline-offset-4">
            Elegir abajo, en Productos
          </a>
        </p>
      )}
      {!pagado && ['confirmado', 'armando', 'listo'].includes(estado) && (
        <p className="text-xs text-amber-700">
          {pagoParcial > 0
            ? `Pagó ${pesos(pagoParcial)} y falta ${pesos(saldo)}. Hasta completar el pago el pedido no sale.`
            : 'Falta registrar el pago. Sin eso el pedido no sale.'}
        </p>
      )}
      {aArmar > 0 && (
        <p className="text-xs text-amber-700">
          Quedan {aArmar} unidades por armar. Hasta que estén, no sale.
        </p>
      )}
    </div>
  )
}

const PORCENTAJE_MALO =
  'Ese descuento no se puede: tiene que ser mayor a 0, menor a 100, y no pasar lo que falta pagar.'

/** "1234,5": sin separador de miles, para que `aNumero` no lo lea como decimal. */
function paraCampo(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',')
}

/**
 * Un descuento en % sobre el total, antes de cobrar.
 *
 * Queda en el pedido: el cliente ya ve en "Mis pedidos" cuánto tiene que pagar,
 * y tanto el cobro como la cuenta corriente parten de ese monto.
 */
export function FormDescuento({
  pedidoId,
  total,
  porcentaje,
}: {
  pedidoId: number
  total: number
  /** El que ya tiene; null si no tiene. */
  porcentaje: number | null
}) {
  const [res, accion, pendiente] = useActionState(ponerDescuento, inicial)
  const [texto, setTexto] = useState(porcentaje === null ? '' : paraCampo(porcentaje))
  const pct = leerPorcentaje(texto)
  const queda = pct === null ? null : conPorcentaje(total, total, pct)

  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Descuento</span>
        <CampoDecimal
          name="porcentaje"
          value={texto}
          onChange={setTexto}
          placeholder="0"
          aria-label="Porcentaje de descuento sobre el total"
          className="w-20 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
        />
        <span>% sobre el total</span>
        <button
          type="submit"
          disabled={pendiente || pct === null || pct === porcentaje}
          className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : porcentaje === null ? 'Aplicar' : 'Cambiar'}
        </button>
        {porcentaje !== null && (
          <button
            type="submit"
            // Un submit propio: el campo viaja igual, así que se avisa aparte.
            name="quitar"
            value="1"
            disabled={pendiente}
            className="px-2 py-1.5 text-sm text-stone-500 underline underline-offset-4 hover:text-stone-900 disabled:opacity-60"
          >
            Quitar
          </button>
        )}
        {queda !== null && (
          <span className="tabular-nums text-stone-600">
            {pesos(total)} − {pesos(total - queda)} = <strong>{pesos(queda)}</strong>
          </span>
        )}
      </div>
      <p className="text-xs text-stone-500">
        Apenas lo aplicás, el cliente ve en «Mis pedidos» cuánto tiene que pagar.
      </p>
      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

/**
 * El cobro, en una o varias veces.
 *
 * Cada envío anota UN pago: una seña, una parte por transferencia, el resto
 * en efectivo. El monto arranca en lo que falta; si se escribe menos, el pago
 * es parcial y el pedido sigue sin poder salir hasta completar.
 *
 * Dos ajustes posibles, los dos explícitos:
 *   · el % del efectivo, sólo sobre lo que se paga en efectivo;
 *   · "dar por pagado": lo que falte queda como descuento (una atención, un
 *     redondeo, la comisión de alguien). Es el viejo "cobré otro monto".
 */
export function FormPago({
  pedidoId,
  total,
  saldo,
  pagado,
  estado,
  descuentoEfectivo,
  descuentoPrevio = 0,
}: {
  pedidoId: number
  total: number
  /** Lo que falta pagar, ya descontados los pagos y descuentos anteriores. */
  saldo: number
  /** Lo que ya entró por este pedido. */
  pagado: number
  estado: string
  /** Proporción, no porcentaje: 0,10 es el 10%. Sale de la base. */
  descuentoEfectivo: number
  /** Lo que ya se le descontó al pedido antes de cobrar. */
  descuentoPrevio?: number
}) {
  const [metodo, setMetodo] = useState('transferencia')
  const [conDescuento, setConDescuento] = useState(false)
  const [saldar, setSaldar] = useState(false)
  const [senia, setSenia] = useState(pagado === 0 && estado === 'pendiente')
  const [tocado, setTocado] = useState(false)
  const [monto, setMonto] = useState('')
  // Va en el estado y no en el input: el formulario se limpia al enviarlo, y
  // si el pago falla no hay que volver a buscar el archivo.
  const [comprobante, setComprobante] = useState<File | null>(null)

  const [res, accion, pendiente] = useActionState(async (prev: EstadoPed, fd: FormData) => {
    // Primero el archivo: si no se puede subir, se avisa antes de anotar nada.
    if (comprobante && fd.get('metodo_pago') === 'transferencia') {
      const s = await subirComprobante(pedidoId, comprobante)
      if ('error' in s) return { error: `${s.error} El pago no se anotó.` }
      fd.set('comprobante_path', s.path)
      fd.set('comprobante_nombre', comprobante.name)
    }
    const r = await agregarPago(prev, fd)
    if (r.ok) {
      setComprobante(null)
      // El próximo pago arranca de nuevo en lo que falte.
      setTocado(false)
      setMonto('')
      setConDescuento(false)
      setSaldar(false)
      setSenia(false)
    }
    return r
  }, inicial)

  const enEfectivo = metodo === 'efectivo'
  const d = descuentoEfectivo > 0 && descuentoEfectivo < 1 ? descuentoEfectivo : 0
  const sugerido = enEfectivo && conDescuento ? Math.round(saldo * (1 - d) * 100) / 100 : saldo
  const textoMonto = tocado ? monto : paraCampo(sugerido)
  const escrito = aPesos(textoMonto)
  const valido = Number.isFinite(escrito) && escrito >= 0

  // Lo mismo que calcula la base, para mostrarlo antes de tocar el botón.
  let descEfectivo = 0
  if (valido && enEfectivo && conDescuento && d > 0) {
    descEfectivo = Math.round(((escrito * d) / (1 - d)) * 100) / 100
    if (escrito + descEfectivo >= saldo - 0.05) descEfectivo = Math.max(saldo - escrito, 0)
  }
  const descuento = !valido ? 0 : saldar ? Math.max(saldo - escrito, 0) : descEfectivo
  // "Dar por pagado" sólo tiene sentido si con lo escrito no alcanza.
  const ofrecerSaldar = saldar || (valido && escrito + descEfectivo < saldo)
  const cubre = valido ? escrito + descuento : 0
  const falta = Math.max(Math.round((saldo - cubre) * 100) / 100, 0)
  const parcial = valido && falta > 0
  const esSenia = parcial && senia

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input
        type="hidden"
        name="descuento_efectivo"
        value={enEfectivo && conDescuento && !saldar ? '1' : ''}
      />
      <input type="hidden" name="saldar" value={saldar ? '1' : ''} />
      <input type="hidden" name="es_senia" value={esSenia ? '1' : ''} />

      <p className="text-sm">
        {pagado > 0 ? (
          <>
            De <span className="tabular-nums">{pesos(total - descuentoPrevio)}</span> ya pagó{' '}
            <span className="tabular-nums">{pesos(pagado)}</span>. Falta{' '}
            <strong className="font-medium tabular-nums">{pesos(saldo)}</strong>.
          </>
        ) : (
          <>
            {descuentoPrevio > 0 ? 'Con el descuento, el pedido queda en' : 'El pedido suma'}{' '}
            <strong className="font-medium tabular-nums">{pesos(total - descuentoPrevio)}</strong>
            <span className="text-stone-500"> · el descuento por cantidad ya está adentro.</span>
          </>
        )}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="w-36 text-sm">
          <span className="mb-1 block text-xs text-stone-500">¿Cuánto pagó?</span>
          <CampoDecimal
            name="monto"
            value={textoMonto}
            onChange={(v) => {
              setTocado(true)
              setMonto(v)
            }}
            aria-label="Monto del pago"
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
          />
        </label>
        <label className="w-40 text-sm">
          <span className="mb-1 block text-xs text-stone-500">¿Cómo?</span>
          <select
            name="metodo_pago"
            value={metodo}
            onChange={(e) => {
              setMetodo(e.target.value)
              if (e.target.value !== 'efectivo') setConDescuento(false)
            }}
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          >
            <option value="transferencia">Transferencia</option>
            <option value="efectivo">Efectivo</option>
            <option value="mercadopago">Mercado Pago</option>
            <option value="otro">Otro</option>
          </select>
        </label>
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">
            Referencia <span className="text-stone-400">(opcional)</span>
          </span>
          <input
            name="referencia_pago"
            placeholder="número de operación, CBU…"
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
      </div>

      {metodo === 'transferencia' && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
          <span>
            Comprobante <span className="text-stone-400">(opcional)</span>
          </span>
          <ElegirComprobante
            texto={comprobante ? 'Cambiar' : 'Elegir archivo'}
            deshabilitado={pendiente}
            alElegir={setComprobante}
            className="rounded-md border border-stone-300 px-2.5 py-1 text-stone-700 hover:border-stone-900"
          />
          {comprobante ? (
            <>
              <span className="min-w-0 break-all text-stone-900">{comprobante.name}</span>
              <button
                type="button"
                disabled={pendiente}
                onClick={() => setComprobante(null)}
                className="underline underline-offset-4 hover:text-red-700"
              >
                Sacar
              </button>
            </>
          ) : (
            <span className="text-stone-400">PDF o imagen · hasta 10 MB</span>
          )}
        </div>
      )}

      <div className="space-y-2 rounded-md bg-stone-50 px-3 py-2.5">
        {enEfectivo && d > 0 && (
          <label className={`flex items-center gap-2 text-sm ${saldar ? 'opacity-40' : ''}`}>
            <input
              type="checkbox"
              checked={conDescuento}
              disabled={saldar}
              onChange={(e) => setConDescuento(e.target.checked)}
              className="size-4 rounded border-stone-300"
            />
            <span>
              Hacerle el {Math.round(d * 100)}% por pagar en efectivo
              {conDescuento && !saldar && descuento > 0 && (
                <span className="text-emerald-700"> · −{pesos(descuento)}</span>
              )}
            </span>
          </label>
        )}

        {ofrecerSaldar && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={saldar}
              onChange={(e) => setSaldar(e.target.checked)}
              className="size-4 rounded border-stone-300"
            />
            <span>
              Dar el pedido por pagado con esto
              {saldar && descuento > 0 && (
                <span className="text-emerald-700">
                  {' '}
                  · los {pesos(descuento)} que faltan quedan de descuento
                </span>
              )}
            </span>
          </label>
        )}

        {parcial && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={senia}
              onChange={(e) => setSenia(e.target.checked)}
              className="size-4 rounded border-stone-300"
            />
            <span>Es una seña</span>
          </label>
        )}

        {parcial ? (
          <p className="text-xs text-amber-700">
            Es un pago parcial: después falta {pesos(falta)}. Hasta completar el pago el
            pedido no se entrega.
          </p>
        ) : valido && escrito > saldo ? (
          <p className="text-xs text-stone-500">
            Paga {pesos(escrito - saldo)} más de lo que falta: queda anotado como cobrado de más.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente || !valido || cubre <= 0}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente
            ? 'Registrando…'
            : !valido
              ? 'Poné el monto'
              : esSenia
                ? `Anotar seña de ${pesos(escrito)}`
                : parcial
                  ? `Anotar pago de ${pesos(escrito)}`
                  : `Cobré ${pesos(escrito)}`}
        </button>
      </div>

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

export type PagoPedido = {
  id: number
  monto: number
  descuento: number
  metodo: string | null
  referencia: string | null
  es_senia: boolean
  created_at: string
  comprobantes: Comprobante[]
}

const NOMBRE_METODO: Record<string, string> = {
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
  mercadopago: 'Mercado Pago',
  mercadolibre: 'Mercado Libre',
  otro: 'Otro',
}

/** Los pagos de un pedido, uno por renglón. */
export function ListaPagos({
  pedidoId,
  pagos,
  puedeQuitar,
}: {
  pedidoId: number
  pagos: PagoPedido[]
  /** Hasta que la mercadería sale. */
  puedeQuitar: boolean
}) {
  if (pagos.length === 0) return null
  return (
    <ul className="divide-y divide-stone-100 text-sm">
      {pagos.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
          <span className="tabular-nums font-medium">{pesos(Number(x.monto))}</span>
          <span>{x.metodo ? (NOMBRE_METODO[x.metodo] ?? x.metodo) : 'sin método'}</span>
          {x.es_senia && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">seña</span>
          )}
          {Number(x.descuento) > 0 && (
            <span className="text-xs text-emerald-700">
              + {pesos(Number(x.descuento))} de descuento
            </span>
          )}
          {x.referencia && <span className="text-xs text-stone-500">{x.referencia}</span>}
          <span className="text-xs text-stone-400">{fechaHora(x.created_at)}</span>
          {(x.metodo === 'transferencia' || x.comprobantes.length > 0) && (
            <ComprobantesPago pedidoId={pedidoId} pagoId={x.id} comprobantes={x.comprobantes} />
          )}
          {puedeQuitar && (
            <span className="ml-auto">
              <BotonQuitarPago pedidoId={pedidoId} pagoId={x.id} />
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function BotonQuitarPago({ pedidoId, pagoId }: { pedidoId: number; pagoId: number }) {
  const [res, accion, pendiente] = useActionState(quitarPago, inicial)
  return (
    <form
      action={accion}
      className="inline"
      onSubmit={(e) => {
        if (!confirm('¿Quitar este pago? Si el pedido estaba pagado, vuelve a faltar.')) {
          e.preventDefault()
        }
      }}
    >
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input type="hidden" name="pago_id" value={pagoId} />
      <button
        type="submit"
        disabled={pendiente}
        className="text-xs text-stone-500 underline underline-offset-4 hover:text-red-700 disabled:opacity-60"
      >
        {pendiente ? 'Quitando…' : 'Quitar'}
      </button>
      {res.error && (
        <span role="alert" className="ml-2 text-xs text-red-700">
          {res.error}
        </span>
      )}
    </form>
  )
}

/**
 * Dárselo a cuenta corriente: el cliente se lleva la mercadería y paga después.
 *
 * Es la alternativa al cobro, no un agregado: o se cobra, o queda debiendo.
 * El "otro monto" es el mismo del cobro —el precio especial que se le hace a
 * este cliente— y lo que se escribe es lo que queda debiendo.
 */
export function FormDarACuenta({
  pedidoId,
  total,
  saldo,
  pagado = 0,
  conDescuento = false,
}: {
  pedidoId: number
  /** Lo que iría a la cuenta: el total del pedido menos lo que ya pagó en él. */
  total: number
  /** Lo que ya debe el cliente antes de este pedido. */
  saldo: number
  /** Lo que ya pagó en este pedido (una seña): no va a la cuenta. */
  pagado?: number
  /** El pedido ya tiene un descuento, y `total` lo trae restado. */
  conDescuento?: boolean
}) {
  const [res, accion, pendiente] = useActionState(darACuenta, inicial)
  const [otroMonto, setOtroMonto] = useState(false)
  const [monto, setMonto] = useState('')

  const escrito = aPesos(monto)
  const manual = otroMonto && monto.trim() !== '' && Number.isFinite(escrito)
  const aCuenta = manual ? escrito : total

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="pedido_id" value={pedidoId} />

      <p className="text-sm text-stone-600">
        Se lo lleva y lo paga después. El pedido puede salir sin pago y el
        monto se suma a lo que debe
        {pagado > 0 && (
          <>
            {' '}
            (los {pesos(pagado)} que ya pagó en el pedido no se cuentan)
          </>
        )}
        {saldo > 0 ? (
          <>
            {' '}
            (hoy debe <strong className="font-medium tabular-nums">{pesos(saldo)}</strong>).
          </>
        ) : (
          ' (hoy no debe nada).'
        )}
      </p>

      {/* Con descuento se manda el monto escrito: así va a la cuenta justo lo que
          se ve acá. */}
      {conDescuento && !otroMonto && (
        <input type="hidden" name="monto_cuenta" value={paraCampo(total)} />
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={otroMonto}
          onChange={(e) => setOtroMonto(e.target.checked)}
          className="size-4 rounded border-stone-300"
        />
        <span>Le cobro otro monto</span>
      </label>

      {otroMonto && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          <CampoDecimal
            name="monto_cuenta"
            value={monto}
            onChange={setMonto}
            placeholder={String(Math.round(total))}
            aria-label="Monto a cuenta"
            className="w-36 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
          />
          <span className="text-xs text-stone-500">
            Queda debiendo esto; la diferencia con el total se anota como descuento.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente || (otroMonto && !manual)}
          className="rounded-md border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-60"
        >
          {pendiente ? 'Anotando…' : `Dar a cuenta ${pesos(aCuenta)}`}
        </button>
        {aCuenta !== total && (
          <span className="text-sm text-stone-500">
            <span className="tabular-nums line-through">{pesos(total)}</span>{' '}
            <strong className="tabular-nums text-stone-900">{pesos(aCuenta)}</strong>
          </span>
        )}
      </div>

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

/** Deshacer el "a cuenta" mientras la mercadería no salió. */
export function BotonSacarDeCuenta({ pedidoId }: { pedidoId: number }) {
  const [res, accion, pendiente] = useActionState(sacarDeCuenta, inicial)
  return (
    <form action={accion} className="inline">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <button
        type="submit"
        disabled={pendiente}
        className="text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900 disabled:opacity-60"
      >
        {pendiente ? 'Sacando…' : 'Sacarlo de la cuenta'}
      </button>
      {res.error && (
        <span role="alert" className="ml-2 text-xs text-red-700">
          {res.error}
        </span>
      )}
    </form>
  )
}

/**
 * Arreglar lo cobrado después, sin tocar el pedido.
 *
 * Anular el pago no sirve una vez que el pedido salió —está bloqueado a
 * propósito—, pero equivocarse en el monto pasa, y si no se puede corregir el
 * reporte queda mal para siempre.
 */
export function FormCorregirCobro({
  pedidoId,
  cobrado,
  aCuenta = false,
  descontable,
}: {
  pedidoId: number
  cobrado: number
  /** En un pedido a cuenta lo que se corrige es lo que debe, no lo que entró. */
  aCuenta?: boolean
  /** Para ofrecer el descuento en %: el total del pedido y lo que debería sin descuento. */
  descontable?: { total: number; falta: number }
}) {
  const [res, accion, pendiente] = useActionState(corregirCobro, inicial)
  const [abierto, setAbierto] = useState(false)
  const [monto, setMonto] = useState(() => paraCampo(cobrado))
  const [porcentaje, setPorcentaje] = useState('')
  const pct = leerPorcentaje(porcentaje)
  const pctMalo =
    porcentaje.trim() !== '' &&
    (pct === null || !descontable || conPorcentaje(descontable.total, descontable.falta, pct) < 0)

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
      >
        {aCuenta ? 'Corregir el monto' : 'Corregir lo cobrado'}
      </button>
    )
  }

  return (
    <form action={accion} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      {descontable && (
        <label className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">Descuento % sobre el total</span>
          <CampoDecimal
            value={porcentaje}
            onChange={(v) => {
              setPorcentaje(v)
              const p = leerPorcentaje(v)
              const queda =
                p === null ? -1 : conPorcentaje(descontable.total, descontable.falta, p)
              setMonto(paraCampo(queda >= 0 ? queda : cobrado))
            }}
            placeholder="0"
            aria-label="Porcentaje de descuento sobre el total"
            className="w-20 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
          />
        </label>
      )}
      <label className="text-sm">
        <span className="mb-1 block text-xs text-stone-500">
          {aCuenta ? 'Lo que debe por este pedido' : 'Entró en realidad'}
        </span>
        <CampoDecimal
          name="monto_cobrado"
          value={monto}
          onChange={(v) => {
            setMonto(v)
            setPorcentaje('')
          }}
          required
          aria-label="Monto cobrado corregido"
          className="w-36 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-stone-900"
        />
      </label>
      <label className="min-w-0 flex-1 text-sm">
        <span className="mb-1 block text-xs text-stone-500">
          Por qué <span className="text-stone-400">(opcional)</span>
        </span>
        <input
          name="motivo"
          placeholder="me había equivocado al cargarlo"
          className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
        />
      </label>
      <button
        type="submit"
        disabled={pendiente || pctMalo}
        className="mb-0.5 rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : 'Guardar'}
      </button>
      <button
        type="button"
        onClick={() => setAbierto(false)}
        className="mb-0.5 px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
      >
        Cancelar
      </button>

      {pctMalo && <p className="w-full text-xs text-red-700">{PORCENTAJE_MALO}</p>}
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
    </form>
  )
}

/**
 * Nota interna sobre el cobro: un descuento, una diferencia por el envío.
 * Una solapa cerrada; si hay algo escrito, se lee sin abrirla.
 */
export function FormComentarioPago({
  pedidoId,
  comentario,
}: {
  pedidoId: number
  comentario: string
}) {
  const [res, accion, pendiente] = useActionState(guardarComentarioPago, inicial)
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState(comentario)

  return (
    <section className="rounded-lg border border-stone-200 bg-white text-sm">
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="font-medium">Comentarios del pago</span>
        <span className="text-xs text-stone-500 underline underline-offset-4">
          {abierto ? 'Cerrar' : comentario ? 'Editar' : 'Agregar'}
        </span>
      </button>

      {!abierto && comentario && (
        <p className="whitespace-pre-wrap break-words px-4 pb-3 text-stone-600">{comentario}</p>
      )}

      {abierto && (
        <form action={accion} className="space-y-2 px-4 pb-4">
          <input type="hidden" name="pedido_id" value={pedidoId} />
          <textarea
            name="comentario"
            rows={3}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Comentarios del pago"
            placeholder="Le hicimos un descuento de $5.000 / pagó $2.000 de diferencia por el envío"
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pendiente || texto.trim() === comentario}
              className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
            >
              {pendiente ? 'Guardando…' : 'Guardar'}
            </button>
            <span className="text-xs text-stone-500">
              Sólo se ve en el panel. No cambia lo cobrado.
            </span>
          </div>
          {res.error && (
            <p role="alert" className="text-sm text-red-700">
              {res.error}
            </p>
          )}
        </form>
      )}
    </section>
  )
}

export function BotonArmados({ pedidoId }: { pedidoId: number }) {
  const [res, accion, pendiente] = useActionState(generarArmados, inicial)
  return (
    <form action={accion} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
      >
        {pendiente ? 'Generando…' : 'Generar las órdenes de armado'}
      </button>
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
    </form>
  )
}

/**
 * De qué sede sale el pedido.
 *
 * El cliente no lo elige: no puede saber dónde hay stock. Lo decide quien
 * prepara, y por eso el desplegable vive acá y no en el carrito. Sólo se puede
 * mover mientras el pedido no haya reservado stock: después habría que
 * devolverlo en una sede y tomarlo en otra, y en la otra puede no haber.
 */
export function FormSede({
  pedidoId,
  sedeId,
  sedes,
  sedeActiva,
  retira,
}: {
  pedidoId: number
  sedeId: number
  sedes: { id: number; nombre: string }[]
  /** La sede en la que está parado el admin ahora mismo. */
  sedeActiva: number | null
  /** El cliente lo pasa a buscar: hay que avisarle si cambia. */
  retira: boolean
}) {
  const [res, accion, pendiente] = useActionState(cambiarSede, inicial)
  const mia = sedes.find((s) => s.id === sedeActiva)

  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-stone-500">
            ¿De qué sede sale el stock?
          </span>
          <select
            // Se rehace al terminar: así muestra siempre la sede que quedó.
            key={`${sedeId}-${pendiente}`}
            name="sede_id"
            defaultValue={String(sedeId)}
            className="w-56 rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          >
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
                {s.id === sedeActiva ? ' · donde estás' : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pendiente}
          className="mb-0.5 rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
        >
          {pendiente ? 'Cambiando…' : 'Cambiar la sede'}
        </button>
      </div>

      <p className="text-xs text-stone-500">
        Al cambiarla, el stock apartado y los armados pendientes pasan a la otra sede. Si allá no
        alcanza, no cambia nada. Los packs elegidos hay que elegirlos de nuevo.
        {retira && ' El cliente lo retira: avisale si cambia el lugar.'}
      </p>

      {/* Si quien lo está mirando está parado en otra sede, lo más probable es
          que salga de la suya: se le deja el atajo. */}
      {mia && mia.id !== sedeId && (
        <button
          type="submit"
          name="sede_id"
          value={mia.id}
          disabled={pendiente}
          className="text-xs text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          Pasarlo a {mia.nombre}, que es donde estás
        </button>
      )}

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

/**
 * Lo que pagamos nosotros del envío.
 *
 * Va solo a Gastos, en "Envíos a clientes", atado a este pedido: corregirlo
 * pisa el mismo gasto en vez de sumar uno nuevo. Si todavía no se anotó, se
 * propone lo que corresponde por los productos, pero no se guarda solo.
 */
export function FormCostoEnvio({
  pedidoId,
  costoEnvio,
  sugerido,
}: {
  pedidoId: number
  costoEnvio: number | null
  /** Lo que cubrimos según el total de los productos; 0 si no llega. */
  sugerido: number
}) {
  const [res, accion, pendiente] = useActionState(guardarCostoEnvio, inicial)
  // null = sin tocar: muestra lo anotado o, si no hay, lo sugerido.
  const [escrito, setEscrito] = useState<string | null>(null)
  const base = costoEnvio ?? sugerido
  const valor = escrito ?? (base > 0 ? paraCampo(base) : '')

  return (
    <form action={accion} className="space-y-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5">
          <span className="text-stone-500">$</span>
          <CampoDecimal
            name="costo_envio"
            value={valor}
            onChange={setEscrito}
            placeholder="0"
            aria-label="Envío que cubrimos nosotros"
            className="w-32 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-base font-medium tabular-nums outline-none focus:border-stone-900"
          />
        </span>
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : costoEnvio == null ? 'Anotar' : 'Guardar'}
        </button>
        {costoEnvio != null ? (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
            anotado {pesos(costoEnvio)}
          </span>
        ) : (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
            {sugerido > 0 ? 'sugerido, sin anotar' : 'sin anotar'}
          </span>
        )}
        {costoEnvio != null && sugerido !== costoEnvio && (
          <button
            type="button"
            onClick={() => setEscrito(String(sugerido))}
            className="text-xs text-stone-600 underline underline-offset-4 hover:text-stone-900"
          >
            Por los productos corresponden {pesos(sugerido)}: usar ese
          </button>
        )}
      </div>
      <p className="text-xs text-stone-600">
        Va a Gastos como &ldquo;Envíos a clientes&rdquo;. Si el envío salió menos,
        poné lo que salió.{costoEnvio != null && ' Vacío o en 0 se borra.'}
      </p>

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

export type OrdenAbierta = {
  id: number
  numero: string
  producto: string
  sku: string
  cantidad_planificada: number
}

/**
 * Cerrar desde el pedido la orden de armado que el pedido mismo generó.
 *
 * Antes había que acordarse de ir a Armado, encontrarla entre todas y cerrarla
 * ahí. El que arma está mirando el pedido, no la lista de órdenes.
 *
 * La rotura no se pregunta acá a propósito: si hubo insumos rotos, eso se
 * carga en Armado, que es donde está el detalle de la receta. Acá se responde
 * la pregunta simple —cuántas salieron— que es la que se tiene en la mano.
 */
export function CerrarArmadoPedido({ orden }: { orden: OrdenAbierta }) {
  const [res, accion, pendiente] = useActionState(cerrarArmadoDelPedido, inicial)
  const [abierto, setAbierto] = useState(false)

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        data-cerrar={orden.numero}
        className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800"
      >
        Ya lo armé
      </button>
    )
  }

  return (
    <form action={accion} className="w-full space-y-2 rounded-md bg-white px-3 py-3">
      <input type="hidden" name="orden_id" value={orden.id} />

      <div className="flex flex-wrap items-end gap-3">
        <label className="w-36 text-sm">
          <span className="mb-1 block text-xs text-stone-500">¿Cuántas salieron?</span>
          <input
            type="number"
            name="cantidad"
            min="1"
            step="1"
            required
            autoFocus
            defaultValue={res.valores?.cantidad ?? String(orden.cantidad_planificada)}
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          disabled={pendiente}
          className="mb-0.5 rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Cerrando…' : `Cerrar ${orden.numero}`}
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="mb-0.5 px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
        >
          Volver
        </button>
      </div>

      <p className="text-xs text-stone-500">
        Esto suma las unidades al stock, cierra la orden {orden.numero} y la saca
        de la lista de Armado. Si hubo insumos rotos, cerrala desde Armado para
        poder anotarlos.
      </p>

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}

function SelectProveedor({ valor, requerido = false }: { valor: string; requerido?: boolean }) {
  return (
    <select
      name="proveedor_envio"
      defaultValue={valor}
      required={requerido}
      className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
    >
      <option value="">Elegí…</option>
      {PROVEEDORES_ENVIO.map((p) => (
        <option key={p.valor} value={p.valor}>
          {p.nombre}
        </option>
      ))}
    </select>
  )
}

/**
 * Corregir el seguimiento de un pedido que ya salió, o cargarlo si el correo
 * dio el número después.
 */
export function FormSeguimiento({
  pedidoId,
  seguimiento,
  proveedorEnvio,
  conMail,
}: {
  pedidoId: number
  seguimiento: string | null
  proveedorEnvio: string | null
  /** Si los mails están configurados: sin eso, ofrecer avisar sería mentir. */
  conMail: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const [res, accion, pendiente] = useActionState(editarSeguimiento, inicial)

  // Guardado bien, se cierra y queda el aviso.
  const [ultimo, setUltimo] = useState(res)
  if (res !== ultimo) {
    setUltimo(res)
    if (res.ok) setAbierto(false)
  }

  if (!abierto) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="text-xs text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          {seguimiento ? 'Editar seguimiento' : 'Cargar seguimiento'}
        </button>
        {res.ok && (
          <p role="status" className="text-xs text-emerald-700">
            {res.ok}
          </p>
        )}
      </div>
    )
  }

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <div className="flex flex-wrap gap-2">
        <label className="w-full text-sm sm:w-52">
          <span className="mb-1 block text-xs text-stone-500">¿Por dónde salió?</span>
          <SelectProveedor
            key={res.valores?.proveedor_envio ?? 'inicial'}
            valor={res.valores?.proveedor_envio ?? proveedorEnvio ?? ''}
            requerido
          />
        </label>
        <label className="w-full text-sm sm:w-72">
          <span className="mb-1 block text-xs text-stone-500">Número de seguimiento</span>
          <input
            name="seguimiento"
            defaultValue={res.valores?.seguimiento ?? seguimiento ?? ''}
            className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
      </div>

      {/* El primer número avisa solo; una corrección, sólo si se pide. */}
      {conMail && seguimiento && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="avisar" />
          Mandarle al cliente un mail con la corrección
        </label>
      )}

      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          disabled={pendiente}
          className="rounded-md px-3 py-1.5 text-sm text-stone-500 hover:bg-stone-100"
        >
          Cerrar
        </button>
      </div>
    </form>
  )
}

/** El día del pedido, para los que se cargan después. Cerrado hasta que hace falta. */
export function FormFecha({ pedidoId, fecha }: { pedidoId: number; fecha: string }) {
  const [res, accion, pendiente] = useActionState(cambiarFecha, inicial)
  const [abierto, setAbierto] = useState(false)
  const [valor, setValor] = useState(fecha)

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-1 text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
      >
        Cambiar la fecha
      </button>
    )
  }

  return (
    <form action={accion} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input
        type="date"
        name="fecha"
        required
        max={hoyLocal()}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        aria-label="Fecha del pedido"
        className="rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900"
      />
      <button
        type="submit"
        disabled={pendiente || valor === fecha}
        className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : 'Guardar'}
      </button>
      <button
        type="button"
        onClick={() => {
          setValor(fecha)
          setAbierto(false)
        }}
        className="px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
      >
        Cancelar
      </button>
      {res.error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {res.error}
        </p>
      )}
    </form>
  )
}

/** Correo, retiro, moto u otro, y a dónde. Cerrado hasta que hace falta. */
export function FormEntrega({
  pedidoId,
  entrega,
  detalle,
  sede,
  envio,
  guardado,
  yaEnviado,
}: {
  pedidoId: number
  /** Null: el cliente eligió acordar y todavía no se definió. */
  entrega: Entrega | null
  /** A dónde va la moto, o cómo se entrega si es "otro". */
  detalle: string | null
  sede: string
  /** A dónde va hoy, si es por correo. */
  envio?: ValoresEnvio
  /** El domicilio de la ficha del cliente, para proponerlo. */
  guardado: DomicilioGuardado | null
  /** Ya salió por correo: se corrige el destino, pero no pasa a otra forma. */
  yaEnviado: boolean
}) {
  const [res, accion, pendiente] = useActionState(cambiarEntrega, inicial)
  const [abierto, setAbierto] = useState(false)
  const [elegido, setElegido] = useState<string>(entrega ?? '')

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-1 text-xs text-stone-500 underline underline-offset-4 hover:text-stone-900"
      >
        {entrega ? 'Cambiar la entrega' : 'Definir la entrega'}
      </button>
    )
  }

  const campo =
    'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900'
  return (
    <form
      action={accion}
      className="mt-2 w-full space-y-3 rounded-lg border border-stone-200 bg-white px-4 py-3"
    >
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <label className="block text-sm sm:w-56">
        <span className="mb-1 block font-medium">Entrega</span>
        <select
          name="metodo_entrega"
          value={elegido}
          onChange={(e) => setElegido(e.target.value)}
          className={campo}
        >
          {!entrega && <option value="">Elegí…</option>}
          {opcionesEntrega(sede)
            .filter((o) => !yaEnviado || o.valor === 'envio')
            .map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.nombre}
              </option>
            ))}
        </select>
      </label>
      {elegido === 'envio' && (
        <CamposEnvioPedido
          valores={res.valores?.tipo_envio !== undefined ? res.valores : envio}
          guardado={guardado}
          clase={campo}
        />
      )}
      {(elegido === 'moto' || elegido === 'otro') && (
        <CampoAcuerdo
          entrega={elegido}
          valor={
            res.valores?.detalle_entrega ??
            (elegido === entrega
              ? (detalle ?? '')
              : elegido === 'moto'
                ? (guardado?.direccion ?? '')
                : '')
          }
          clase={campo}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pendiente || !elegido || (elegido === 'retira' && entrega === 'retira')}
          className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : 'Guardar la entrega'}
        </button>
        <button
          type="button"
          onClick={() => {
            setElegido(entrega ?? '')
            setAbierto(false)
          }}
          className="px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900"
        >
          Cancelar
        </button>
      </div>
      {res.error && (
        <p role="alert" className="text-sm text-red-700">
          {res.error}
        </p>
      )}
      {res.ok && (
        <p role="status" className="text-sm text-emerald-700">
          {res.ok}
        </p>
      )}
    </form>
  )
}
