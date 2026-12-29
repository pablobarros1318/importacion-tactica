'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import { crearPedido, guardarItems, type EstadoPed } from '@/app/(panel)/panel/pedidos/acciones'
import { pesos, numero, aNumero, hoyLocal, aPesos } from '@/lib/format'
import { contar, precioEnPedido, type ConPrecio } from '@/lib/grupos-precio'
import type { OfertaDeProducto } from '@/lib/ofertas'
import { coberturaEnvio, cubreEnvio, opcionesEntrega } from '@/lib/envios'
import { cantidad as conUnidad, esGranel, porUnidad, precioPorUnidad, simbolo, SUELTO } from '@/lib/unidades'
import { CampoDecimal } from '@/components/campo-decimal'
import { ComboBusqueda } from '@/components/combo-busqueda'
import { CampoAcuerdo, CamposEnvioPedido } from '@/components/clientes/campos-cliente'
import type { PromoPanel } from '@/lib/promociones-panel'
import type { Paquete } from '@/lib/unidades-panel'

const inicial: EstadoPed = {}
const campo =
  'w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900'

export type OpcionCliente = {
  id: number
  nombre: string
  whatsapp: string | null
  direccion: string | null
  sucursal_correo: string | null
  ciudad: string | null
  provincia: string | null
  codigo_postal: string | null
}
export type Escala = { desde: number; hasta: number | null; precio: number }
export type Vendible = {
  sku: string
  producto: string
  listas: number
  se_pueden_armar: number
  vendible: number
  situacion: string
  precio_unidad: number | null
  escalas: Escala[] | null
  minimo_compra: number
  /** La subcategoría que agrupa las cantidades para el escalón de precio. */
  grupo_precio: string | null
  /** La oferta vigente en la que está: se aplica sola. */
  oferta?: OfertaDeProducto | null
  /**
   * Un insumo vendido suelto: no tiene lista de precios, el precio se escribe
   * en el renglón. Sólo pasa en el panel, cuando a alguien le falta algo.
   */
  insumo?: boolean
  /** Lo que nos cuesta, para no venderlo por debajo sin darse cuenta. */
  costo?: number | null
}
/** La parte de `Vendible` que puede llegar después que la lista. */
export type PrecioVendible = Pick<
  Vendible,
  'sku' | 'precio_unidad' | 'escalas' | 'minimo_compra' | 'grupo_precio'
>
/**
 * `precio` sólo lo llevan los insumos y las cantidades sueltas: el resto sale de
 * la lista. `presentacion` es el id del paquete, o `SUELTO`; sin elegir es el
 * más chico. Con un paquete, `cantidad` es cuántos paquetes van.
 */
export type Renglon = { sku: string; cantidad: string; precio?: string; presentacion?: string }

/**
 * Una promoción en el pedido: cuál, cuántas veces, y de lo "a elegir" cuánto
 * de cada SKU (componente → sku → cantidad, por el total). El precio lo pone
 * la base: es el del paquete.
 */
export type RenglonPromo = {
  promocion_id: string
  veces: string
  eleccion: Record<string, Record<string, string>>
}

/** Algo que todavía no está en el catálogo: se escribe todo a mano. */
export type RenglonManual = { nombre: string; cantidad: string; precio: string }

/** Lo mismo que lee el servidor; vacío o inválido → 0. */
function aPrecio(t: string | undefined): number {
  const n = aPesos(t)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Lo que hace falta de un vendible para ponerle precio con `precioEnPedido`.
 *
 * Es la misma cuenta que hace la base: el escalón lo decide lo que suman
 * juntas las variantes de la misma subcategoría, y cada una cobra el precio de
 * su propia lista en ese escalón. Si esta pantalla lo calculara por renglón,
 * mostraría un total y la base guardaría otro. Lo que está en oferta tiene sus
 * propios escalones (ver `contar`).
 */
function conPrecio(v: Vendible): ConPrecio {
  return {
    sku: v.sku,
    escalas: v.escalas,
    precio_desde: v.precio_unidad,
    grupo_precio: v.grupo_precio,
    oferta: v.oferta,
  }
}

/**
 * Alta de pedido y edición de sus renglones.
 *
 * El precio no se tipea: sale de la escala por cantidad del catálogo. Lo que sí
 * se muestra es cuánto hay listo y cuánto habría que armar, que es lo que
 * define si el pedido sale hoy o mañana.
 *
 * La excepción son los insumos sueltos (`insumo: true`): no tienen lista, así
 * que el renglón pide el precio. Lo que va por peso se vende en paquetes con
 * precio propio: se elige cuál y cuántos, o una cantidad suelta con su precio.
 */
export function FormPedido({
  pedidoId,
  clientes,
  vendibles: lista,
  precios,
  sedeId,
  sedeNombre,
  items = [],
  ofertas,
  saltos,
  granel,
  paquetes,
  promociones = [],
  promosIniciales = [],
  manualesIniciales = [],
}: {
  pedidoId?: number
  clientes?: OpcionCliente[]
  vendibles: Vendible[]
  /**
   * Los precios, si vienen aparte de la lista (null = no se pudieron leer).
   * Sin esto, `vendibles` ya los trae.
   */
  precios?: Promise<PrecioVendible[] | null>
  sedeId: number
  sedeNombre: string
  items?: Renglon[]
  /** SKU → su oferta vigente. */
  ofertas?: Record<string, OfertaDeProducto>
  /** SKU → de a cuánto se pide en la tienda. Acá sólo se avisa. */
  saltos?: Record<string, number>
  /** SKU → 'gramo' o 'mililitro', sólo los que no se cuentan por unidad. */
  granel?: Record<string, string>
  /** SKU → los paquetes en los que se vende, de menor a mayor. */
  paquetes?: Record<string, Paquete[]>
  /** Todas las promociones (prendidas o no): desde el panel se puede cargar cualquiera. */
  promociones?: PromoPanel[]
  /** Las promos que el pedido ya tiene. */
  promosIniciales?: RenglonPromo[]
  /** Lo que el pedido ya tiene fuera de catálogo. */
  manualesIniciales?: RenglonManual[]
}) {
  const esNuevo = !pedidoId
  const [estado, accion, pendiente] = useActionState(
    esNuevo ? crearPedido : guardarItems,
    inicial,
  )
  // undefined = todavía no llegaron. No se usa `use()`: suspendería el
  // formulario entero, y la idea es poder empezar a cargarlo.
  const [llegados, setLlegados] = useState<PrecioVendible[] | null | undefined>(undefined)
  useEffect(() => {
    if (!precios) return
    let vigente = true
    precios.then(
      (p) => vigente && setLlegados(p),
      () => vigente && setLlegados(null),
    )
    return () => {
      vigente = false
    }
  }, [precios])
  const precioPorSku = useMemo(
    () => new Map((llegados ?? []).map((p) => [p.sku, p])),
    [llegados],
  )
  const vendibles = useMemo(
    () => lista.map((v) => ({ ...v, ...precioPorSku.get(v.sku), oferta: ofertas?.[v.sku] })),
    [lista, precioPorSku, ofertas],
  )
  /** Un producto de lista cuyo precio no está en pantalla (todavía, o falló). */
  const faltaPrecio = (v: Vendible | undefined) =>
    !!precios && !!v && !v.insumo && !precioPorSku.has(v.sku)
  const [filas, setFilas] = useState<Renglon[]>(
    items.length
      ? items
      : promosIniciales.length || manualesIniciales.length
        ? []
        : [{ sku: '', cantidad: '' }],
  )
  const [promos, setPromos] = useState<RenglonPromo[]>(promosIniciales)
  const [manuales, setManuales] = useState<RenglonManual[]>(manualesIniciales)
  const cambiarManual = (i: number, k: keyof RenglonManual, v: string) =>
    setManuales((x) => x.map((y, j) => (j === i ? { ...y, [k]: v } : y)))
  const subtotalManual = (r: RenglonManual) => (aNumero(r.cantidad) || 0) * aPrecio(r.precio)
  /** Hay algo más que renglones del catálogo: uno vacío no traba. */
  const hayOtros = promos.length > 0 || manuales.length > 0
  const promoDe = (id: string) => promociones.find((x) => String(x.id) === id)
  /** Lo que se manda: sólo las promos elegidas, con números. */
  const promosParaLaBase = promos
    .filter((r) => r.promocion_id)
    .map((r) => ({
      promocion_id: Number(r.promocion_id),
      veces: Math.floor(Number(r.veces) || 0),
      eleccion: Object.entries(r.eleccion).flatMap(([comp, skus]) =>
        Object.entries(skus)
          .map(([sku, n]) => ({ componente_id: Number(comp), sku, cantidad: aNumero(n) }))
          .filter((x) => x.cantidad > 0),
      ),
    }))
  const totalPromos = promos.reduce(
    (a, r) => a + (promoDe(r.promocion_id)?.precio ?? 0) * (Math.floor(Number(r.veces) || 0)),
    0,
  )
  const cambiarPromo = (i: number, r: RenglonPromo) =>
    setPromos((x) => x.map((y, j) => (j === i ? r : y)))
  /** Al elegir una promo, cada componente arranca todo en su primera opción. */
  const elegirPromo = (i: number, id: string) => {
    const pr = promoDe(id)
    const eleccion: RenglonPromo['eleccion'] = {}
    for (const c of pr?.componentes ?? []) {
      if (c.opciones[0]) eleccion[String(c.id)] = { [c.opciones[0].sku]: String(c.cantidad) }
    }
    cambiarPromo(i, { promocion_id: id, veces: '1', eleccion })
  }
  const [entrega, setEntrega] = useState('retira')
  const [clienteId, setClienteId] = useState('')
  const [fecha, setFecha] = useState(hoyLocal)
  // null = automático. Un texto, aunque esté vacío, es lo que se escribió.
  const [envioManual, setEnvioManual] = useState<string | null>(null)

  // El domicilio del cliente se completa solo, pero queda editable: puede
  // querer que se lo manden al trabajo esta vez.
  const clienteElegido = clientes?.find((c) => String(c.id) === clienteId) ?? null

  const cambiar = (i: number, k: keyof Renglon, v: string) =>
    setFilas((f) => f.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const datoDe = (sku: string) => vendibles.find((v) => v.sku === sku)

  const paquetesDe = (sku: string) => (datoDe(sku)?.insumo ? [] : (paquetes?.[sku] ?? []))
  /** El paquete del renglón; null si no va en paquetes o es una cantidad suelta. */
  const paqueteDe = (f: Renglon) => {
    const suyos = paquetesDe(f.sku)
    if (f.presentacion === SUELTO) return null
    return suyos.find((x) => String(x.id) === f.presentacion) ?? suyos[0] ?? null
  }
  /** Lo escrito en Cantidad: "250,5" vale. */
  const escrito = (f: Renglon) => aNumero(f.cantidad) || 0
  /** Sin lista que valga: el precio se escribe en el renglón. */
  const pidePrecio = (f: Renglon) =>
    !!datoDe(f.sku)?.insumo || (paquetesDe(f.sku).length > 0 && !paqueteDe(f))

  /** Lo que suma cada línea, y cada oferta, entre todos los renglones cargados. */
  const cuenta = contar(
    filas
      // Los paquetes tienen precio propio: no empujan el escalón de nadie.
      .filter((f) => f.sku && paquetesDe(f.sku).length === 0)
      .map((f) => ({ sku: f.sku, cantidad: escrito(f) })),
    vendibles.map(conPrecio),
  )

  /** El precio de lista y el de la oferta, si se está aplicando. */
  const vistoDe = (d: Vendible | undefined) =>
    d && !d.insumo && !faltaPrecio(d) ? precioEnPedido(conPrecio(d), cuenta) : null

  /** Lo que vale cada uno de los que se cuentan en Cantidad: un paquete, un gramo, una unidad. */
  const precioFila = (f: Renglon) =>
    pidePrecio(f)
      ? aPrecio(f.precio)
      : (paqueteDe(f)?.precio ?? vistoDe(datoDe(f.sku))?.precio ?? 0)

  const total =
    filas.reduce((a, f) => a + escrito(f) * precioFila(f), 0) +
    totalPromos +
    manuales.reduce((a, r) => a + subtotalManual(r), 0)
  const totalIncompleto = filas.some(
    (f) => escrito(f) > 0 && paquetesDe(f.sku).length === 0 && faltaPrecio(datoDe(f.sku)),
  )
  const cubierto = totalIncompleto ? 0 : coberturaEnvio(total)
  const hayEscritos = filas.some(pidePrecio)

  return (
    <form action={accion} className="space-y-4">
      {pedidoId && <input type="hidden" name="pedido_id" value={pedidoId} />}
      <input type="hidden" name="sede_id" value={sedeId} />
      <input type="hidden" name="promos" value={JSON.stringify(promosParaLaBase)} />
      <input type="hidden" name="manuales" value={JSON.stringify(manuales)} />

      {esNuevo && clientes && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Cliente</span>
            <ComboBusqueda
              name="cliente_id"
              etiqueta="Buscar el cliente por nombre"
              requerido
              valorInicial={String(clienteId ?? '')}
              alElegir={setClienteId}
              opciones={clientes.map((c) => ({
                valor: String(c.id),
                etiqueta: c.nombre,
              }))}
            />
          </label>

          <label className="text-sm">
            <span className="mb-1 block font-medium">¿Por dónde pidió?</span>
            <select name="canal" defaultValue="whatsapp" className={campo}>
              <option value="whatsapp">WhatsApp</option>
              <option value="instagram">Instagram</option>
              <option value="web">Web</option>
              <option value="mercadolibre">Mercado Libre</option>
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-1 block font-medium">Entrega</span>
            <select
              name="metodo_entrega"
              value={entrega}
              onChange={(e) => setEntrega(e.target.value)}
              className={campo}
            >
              {opcionesEntrega(sedeNombre).map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nombre}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-1 block font-medium">Fecha del pedido</span>
            <input
              type="date"
              name="fecha"
              required
              max={hoyLocal()}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className={campo}
            />
          </label>

          {(entrega === 'moto' || entrega === 'otro') && (
            <div className="sm:col-span-2">
              <CampoAcuerdo
                key={clienteId || 'sin-cliente'}
                entrega={entrega}
                valor={
                  estado.valores?.detalle_entrega ||
                  (entrega === 'moto' ? (clienteElegido?.direccion ?? '') : '')
                }
                clase={campo}
              />
            </div>
          )}

          {entrega === 'envio' && (
            <div className="sm:col-span-2">
              <CamposEnvioPedido
                // La `key` rehace los campos cuando cambia el cliente elegido;
                // sin eso quedarían los datos del cliente anterior.
                key={clienteId || 'sin-cliente'}
                valores={estado.valores?.tipo_envio ? estado.valores : undefined}
                guardado={clienteElegido}
                clase={campo}
              />
              {clienteElegido && (
                <span className="mt-1 block text-xs text-stone-500">
                  Se propone lo que tiene cargado en Clientes. Cambialo si esta vez va a otro lado.
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        {filas.map((f, i) => {
          const d = datoDe(f.sku)
          const unidad = granel?.[f.sku]
          const cuanto = (x: number) => (esGranel(unidad) ? conUnidad(x, unidad) : numero(x))
          const suyos = paquetesDe(f.sku)
          const paquete = paqueteDe(f)
          const conPrecioEscrito = pidePrecio(f)
          // `n` va siempre en la unidad del stock: 2 paquetes de 100 g son 200.
          const n = escrito(f) * (paquete?.contenido ?? 1)
          const hayQueArmar = d && !d.insumo ? Math.max(n - Number(d.listas), 0) : 0
          // Lo que se puede cubrir hoy: lo armado más lo que dan los insumos.
          const alcanza = d ? Number(d.listas) + Number(d.se_pueden_armar) : 0
          const precio = precioFila(f)
          const visto = suyos.length ? null : vistoDe(d)
          const faltaStock = d?.insumo ? n > Number(d.vendible) : false
          const bajoCosto = d?.insumo && d.costo != null && precio > 0 && precio < d.costo
          // El mínimo se avisa pero no traba: desde el panel se puede vender
          // menos, que es como se arreglan las excepciones por WhatsApp. En el
          // portal sí es una regla.
          const minimo = d ? Math.max(1, Math.floor(Number(d.minimo_compra ?? 1))) : 1
          const bajoMinimo = suyos.length === 0 && n > 0 && n < minimo
          const salto = d && !d.insumo && suyos.length === 0 ? (saltos?.[d.sku] ?? 1) : 1
          const fueraDeSalto = n > 0 && n % salto !== 0
          return (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-sm">
                {i === 0 && <span className="mb-1 block text-xs text-stone-500">Producto</span>}
                <ComboBusqueda
                  name="item_sku"
                  etiqueta="Buscar el producto por nombre o SKU"
                  // Con promociones o algo a mano, un renglón vacío no traba: se ignora.
                  requerido={!hayOtros || f.cantidad !== ''}
                  valorInicial={f.sku}
                  alElegir={(v) =>
                    setFilas((x) =>
                      // Otro producto: ni el paquete ni el precio escrito le sirven.
                      x.map((y, j) =>
                        j === i && y.sku !== v ? { sku: v, cantidad: y.cantidad } : y,
                      ),
                    )
                  }
                  opciones={vendibles.map((v) => ({
                    valor: v.sku,
                    etiqueta: v.producto,
                    detalle: v.insumo
                      ? `${v.sku} · insumo suelto · ${
                          granel?.[v.sku]
                            ? conUnidad(Number(v.vendible), granel[v.sku])
                            : numero(Number(v.vendible))
                        } libres`
                      : `${v.sku} · ${
                          granel?.[v.sku]
                            ? `${conUnidad(Number(v.listas), granel[v.sku])} en stock`
                            : `${numero(Number(v.listas))} listas`
                        }${
                          Number(v.se_pueden_armar) > 0
                            ? `, ${numero(Number(v.se_pueden_armar))} a armar`
                            : ''
                        }`,
                  }))}
                />
              </label>

              <label className="w-28 text-sm">
                {i === 0 && <span className="mb-1 block text-xs text-stone-500">Cantidad</span>}
                <input
                  type="text"
                  inputMode="decimal"
                  name="item_cantidad"
                  min="1"
                  required={!hayOtros || f.sku !== ''}
                  value={f.cantidad}
                  onChange={(e) => cambiar(i, 'cantidad', e.target.value)}
                  className={campo}
                />
              </label>
              {esGranel(unidad) && (
                <span className="mb-2 text-sm text-stone-500">
                  {paquete ? (escrito(f) === 1 ? 'paquete' : 'paquetes') : simbolo(unidad)}
                </span>
              )}
              <input type="hidden" name="item_presentacion" value={paquete?.id ?? ''} />

              {/* Va en todos los renglones, vacío si el precio es de lista: los campos
                  viajan como listas paralelas y tienen que quedar alineados. */}
              {d && conPrecioEscrito ? (
                <label className="w-28 text-sm">
                  {i === 0 && (
                    <span className="mb-1 block text-xs text-stone-500">Precio {porUnidad(unidad)}</span>
                  )}
                  <input
                    type="text"
                    inputMode="decimal"
                    name="item_precio"
                    required
                    placeholder={`$ ${porUnidad(unidad)}`}
                    aria-label={`Precio ${porUnidad(unidad)} de ${d.producto}`}
                    value={f.precio ?? ''}
                    onChange={(e) => cambiar(i, 'precio', e.target.value)}
                    className={campo}
                  />
                </label>
              ) : (
                <input type="hidden" name="item_precio" value="" />
              )}

              <span className="mb-2 w-56 text-xs">
                {d && n > 0 && (
                  <>
                    {suyos.length === 0 && faltaPrecio(d) && (
                      <span className="text-stone-400">
                        {llegados === undefined
                          ? 'calculando precio…'
                          : 'no se pudo mostrar el precio; se guarda el de lista'}
                      </span>
                    )}
                    {precio > 0 && (
                      <>
                        <span className="tabular-nums text-stone-600">
                          {pesos(escrito(f) * precio)}
                        </span>
                        {paquete ? (
                          <span className="ml-1 text-stone-400">({cuanto(n)} en total)</span>
                        ) : (
                          <span className="ml-1 text-stone-400">
                            ({visto?.enOferta && <s className="mr-1">{precioPorUnidad(visto.lista, unidad)}</s>}
                            {precioPorUnidad(precio, unidad)} {porUnidad(unidad)})
                          </span>
                        )}
                        {visto?.enOferta && (
                          <span className="ml-1 font-medium text-red-700">promo</span>
                        )}
                      </>
                    )}
                    {d.insumo && d.costo != null && (
                      <span className={`ml-2 ${bajoCosto ? 'text-amber-700' : 'text-stone-400'}`}>
                        {bajoCosto ? 'por debajo del costo' : 'costo'} {precioPorUnidad(d.costo, unidad)}
                      </span>
                    )}
                    {bajoMinimo && (
                      <span className="ml-2 text-amber-700">
                        el mínimo es {cuanto(minimo)}
                      </span>
                    )}
                    {fueraDeSalto && (
                      <span className="ml-2 text-amber-700">
                        va de a {cuanto(salto)}: hay que desarmar
                      </span>
                    )}
                    {d.insumo ? (
                      faltaStock ? (
                        <span className="ml-2 text-amber-700">
                          hay {cuanto(Number(d.vendible))} libres
                        </span>
                      ) : (
                        <span className="ml-2 text-emerald-700">sale del stock</span>
                      )
                    ) : n > alcanza ? (
                      <span className="ml-2 text-red-700">
                        {alcanza > 0
                          ? `no alcanza: hay para ${cuanto(alcanza)}`
                          : 'no hay stock ni insumos'}
                      </span>
                    ) : hayQueArmar > 0 ? (
                      <span className="ml-2 text-amber-700">
                        {cuanto(hayQueArmar)} hay que armar
                      </span>
                    ) : (
                      <span className="ml-2 text-emerald-700">sale del stock</span>
                    )}
                  </>
                )}
              </span>

              <button
                type="button"
                onClick={() =>
                  setFilas((x) =>
                    x.length === 1 && !hayOtros ? x : x.filter((_, j) => j !== i),
                  )
                }
                disabled={filas.length === 1 && !hayOtros}
                aria-label="Quitar renglón"
                className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-30"
              >
                ✕
              </button>

              {suyos.length > 0 && (
                <div
                  role="group"
                  aria-label={`En qué paquete va ${d?.producto ?? f.sku}`}
                  className="flex basis-full flex-wrap gap-1.5"
                >
                  {[
                    ...suyos.map((x) => ({
                      valor: String(x.id),
                      texto: `${conUnidad(x.contenido, unidad)} · ${pesos(x.precio)}`,
                      activo: paquete?.id === x.id,
                    })),
                    { valor: SUELTO, texto: 'Otra cantidad', activo: !paquete },
                  ].map((x) => (
                    <button
                      key={x.valor}
                      type="button"
                      aria-pressed={x.activo}
                      onClick={() => cambiar(i, 'presentacion', x.valor)}
                      className={[
                        'rounded-full border px-2.5 py-1 text-xs tabular-nums',
                        x.activo
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-50',
                      ].join(' ')}
                    >
                      {x.texto}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        {manuales.map((r, i) => (
          <div
            key={`manual-${i}`}
            className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-stone-300 px-3 py-2"
          >
            <label className="min-w-0 flex-1 text-sm">
              <span className="mb-1 block text-xs text-stone-500">Producto fuera de catálogo</span>
              <input
                required
                value={r.nombre}
                onChange={(e) => cambiarManual(i, 'nombre', e.target.value)}
                placeholder="Nombre del producto, como lo va a leer el cliente"
                className={campo}
              />
            </label>
            <label className="w-24 text-sm">
              <span className="mb-1 block text-xs text-stone-500">Cantidad</span>
              <CampoDecimal
                required
                value={r.cantidad}
                onChange={(v) => cambiarManual(i, 'cantidad', v)}
                className={campo}
              />
            </label>
            <label className="w-28 text-sm">
              <span className="mb-1 block text-xs text-stone-500">Precio c/u</span>
              <CampoDecimal
                required
                placeholder="$ c/u"
                value={r.precio}
                onChange={(v) => cambiarManual(i, 'precio', v)}
                className={campo}
              />
            </label>
            <span className="mb-2 w-32 text-xs">
              {subtotalManual(r) > 0 && (
                <span className="tabular-nums text-stone-600">{pesos(subtotalManual(r))}</span>
              )}
              <span className="block text-stone-400">no mueve stock</span>
            </span>
            <button
              type="button"
              onClick={() => setManuales((x) => x.filter((_, j) => j !== i))}
              aria-label="Quitar producto fuera de catálogo"
              className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100"
            >
              ✕
            </button>
          </div>
        ))}

        {promos.map((r, i) => (
          <FilaPromo
            key={i}
            r={r}
            promociones={promociones}
            promo={promoDe(r.promocion_id)}
            elegir={(id) => elegirPromo(i, id)}
            cambiar={(x) => cambiarPromo(i, x)}
            quitar={() => setPromos((x) => x.filter((_, j) => j !== i))}
          />
        ))}

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setFilas((f) => [...f, { sku: '', cantidad: '', precio: '' }])}
            className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
          >
            + Agregar producto
          </button>
          <button
            type="button"
            onClick={() => {
              setManuales((x) => [...x, { nombre: '', cantidad: '', precio: '' }])
              // El renglón vacío del arranque sobra si sólo se carga a mano.
              setFilas((f) => f.filter((x) => x.sku || x.cantidad))
            }}
            className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
          >
            + Agregar uno fuera de catálogo
          </button>
          {promociones.length > 0 && (
            <button
              type="button"
              onClick={() => setPromos((x) => [...x, { promocion_id: '', veces: '1', eleccion: {} }])}
              className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
            >
              + Agregar promoción
            </button>
          )}
          {totalIncompleto && (
            <span className="text-sm text-stone-500">
              {llegados === undefined ? 'Calculando el total…' : 'El total se ve al guardar'}
            </span>
          )}
          {total > 0 && !totalIncompleto && (
            <span className="text-sm">
              Total <strong className="tabular-nums">{pesos(total)}</strong>
              <span className="ml-2 text-xs text-stone-500">
                {hayEscritos || manuales.length > 0
                  ? 'con el precio del catálogo y los que escribiste'
                  : 'con el precio por cantidad del catálogo'}
              </span>
            </span>
          )}
        </div>
      </div>

      {esNuevo && cubreEnvio(entrega) && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
          <input type="hidden" name="costo_envio_auto" value={envioManual === null ? '1' : ''} />
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium">Envío que cubrimos nosotros</span>
            <span className="flex items-center gap-1.5">
              <span className="text-stone-500">$</span>
              <CampoDecimal
                name="costo_envio"
                value={envioManual ?? (cubierto > 0 ? String(cubierto) : '')}
                onChange={setEnvioManual}
                placeholder="0"
                aria-label="Envío que cubrimos nosotros"
                className="w-32 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-base font-medium tabular-nums outline-none focus:border-stone-900"
              />
            </span>
            {envioManual === null ? (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">
                automático
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setEnvioManual(null)}
                className="text-xs text-stone-600 underline underline-offset-4 hover:text-stone-900"
              >
                Volver al automático
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-stone-600">
            {envioManual === null && totalIncompleto
              ? 'Se calcula con el total al guardar. '
              : envioManual === null && cubierto === 0
                ? 'Con estos productos no llega a la cobertura. '
                : ''}
            Se anota en Gastos. Podés cambiarlo o borrarlo; si el envío salió menos, poné lo que salió.
          </p>
        </div>
      )}

      {esNuevo && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium">
            Observaciones <span className="font-normal text-stone-400">(opcional)</span>
          </span>
          <input
            name="observaciones"
            placeholder="Lo pasa a buscar el jueves…"
            defaultValue={estado.valores?.observaciones ?? ''}
            className={campo}
          />
        </label>
      )}

      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {estado.error}
        </p>
      )}
      {estado.ok && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {estado.ok}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
      >
        {pendiente ? 'Guardando…' : esNuevo ? 'Crear pedido' : 'Guardar renglones'}
      </button>

      <p className="text-xs text-stone-500">
        {esNuevo
          ? 'El pedido arranca pendiente: todavía no reserva stock. Se reserva cuando lo confirmás.'
          : 'Mientras el pedido esté pendiente se pueden cambiar los renglones.'}
      </p>
    </form>
  )
}

/**
 * Una promoción del pedido: cuál, cuántas veces y, de lo "a elegir", cuánto de
 * cada opción. Avisa si un componente no suma lo que trae; la base lo rechaza
 * igual al guardar.
 */
function FilaPromo({
  r,
  promociones,
  promo,
  elegir,
  cambiar,
  quitar,
}: {
  r: RenglonPromo
  promociones: PromoPanel[]
  promo: PromoPanel | undefined
  elegir: (id: string) => void
  cambiar: (r: RenglonPromo) => void
  quitar: () => void
}) {
  const veces = Math.floor(Number(r.veces) || 0)
  return (
    <div className="space-y-2 rounded-md border border-red-200 bg-red-50/40 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block text-xs text-stone-500">Promoción</span>
          <select
            required
            value={r.promocion_id}
            onChange={(e) => elegir(e.target.value)}
            className={campo}
          >
            <option value="">Elegí una promoción…</option>
            {promociones.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.nombre} · {pesos(p.precio)}
                {p.vigente ? '' : ' (apagada)'}
              </option>
            ))}
          </select>
        </label>
        <label className="w-24 text-sm">
          <span className="mb-1 block text-xs text-stone-500">Veces</span>
          <input
            type="number"
            min={1}
            step={1}
            required
            value={r.veces}
            onChange={(e) => {
              // Lo elegido se escala con las veces: 30 + 20 por 2 es 60 + 40.
              const nueva = Math.floor(Number(e.target.value) || 0)
              const vieja = Math.floor(Number(r.veces) || 0)
              const eleccion =
                nueva > 0 && vieja > 0
                  ? Object.fromEntries(
                      Object.entries(r.eleccion).map(([c, skus]) => [
                        c,
                        Object.fromEntries(
                          Object.entries(skus).map(([sku, n]) => [
                            sku,
                            String(((aNumero(n) || 0) / vieja) * nueva),
                          ]),
                        ),
                      ]),
                    )
                  : r.eleccion
              cambiar({ ...r, veces: e.target.value, eleccion })
            }}
            className={campo}
          />
        </label>
        <span className="mb-2 w-32 text-right text-sm tabular-nums">
          {promo && veces > 0 ? pesos(promo.precio * veces) : ''}
        </span>
        <button
          type="button"
          onClick={quitar}
          aria-label="Quitar promoción"
          className="mb-0.5 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100"
        >
          ✕
        </button>
      </div>

      {promo &&
        promo.componentes.map((c) => {
          const total = c.cantidad * veces
          const elegidos = r.eleccion[String(c.id)] ?? {}
          const suma = Object.values(elegidos).reduce((a, n) => a + (aNumero(n) || 0), 0)
          if (c.opciones.length === 1) {
            return (
              <p key={c.id} className="text-xs text-stone-600">
                {numero(total)} × {c.opciones[0].nombre}{' '}
                <span className="text-stone-400">{c.opciones[0].sku}</span>
              </p>
            )
          }
          return (
            <div key={c.id} className="text-xs">
              <p className={suma === total ? 'text-stone-600' : 'text-amber-700'}>
                {numero(total)} a elegir · {suma === total ? 'completo' : `van ${numero(suma)}`}
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                {c.opciones.map((o) => (
                  <label key={o.sku} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={elegidos[o.sku] ?? ''}
                      placeholder="0"
                      onChange={(e) =>
                        cambiar({
                          ...r,
                          eleccion: {
                            ...r.eleccion,
                            [String(c.id)]: { ...elegidos, [o.sku]: e.target.value },
                          },
                        })
                      }
                      aria-label={`Cantidad de ${o.nombre}`}
                      className="w-16 rounded-md border border-stone-300 px-2 py-1 text-right text-xs"
                    />
                    <span>{o.nombre}</span>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
    </div>
  )
}
