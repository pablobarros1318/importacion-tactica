'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { pesos, numero } from '@/lib/format'
import { urlDeFoto } from '@/lib/imagenes'
import { conQuienSuma, precioSolo, type PrecioVisto } from '@/lib/grupos-precio'
import {
  bloques,
  comoElegir,
  fichas,
  type Cesta,
  type Ficha,
  type FotosCategoria,
} from '@/lib/vidriera'
import {
  cantidad as enUnidad,
  cantidadLarga,
  esGranel,
  precioPorUnidad,
  type Unidad,
} from '@/lib/unidades'
import { valoresDe } from '@/lib/arbol-variantes'
import { Foto, MEDIDA_TARJETA } from '@/components/foto'
import { Monograma } from '@/components/marca'
import { useCesta } from '@/components/portal/use-cesta'
import { FichaProducto } from '@/components/portal/ficha-producto'
import { ContadorCantidad } from '@/components/portal/contador-cantidad'
import { CartelOferta, PrecioTachado } from '@/components/portal/precio-oferta'
import { SinPrecios, VerPrecio, useSinPrecios } from '@/components/portal/sin-precios'
import { ConsultarIngreso } from '@/components/portal/consultar-ingreso'
import { MAS_VENDIDOS, MenuRubros, RUBRO_PROMOS, lineasDe } from '@/components/portal/menu-rubros'
import { Revelar, retrasoDe, useRevelar } from '@/components/portal/revelar'
import { verPromocion, type Promocion } from '@/lib/promociones'
import { ElegirPromo, GrillaPromociones, TarjetaPromo } from '@/components/portal/promociones'
import type { PromoVista } from '@/lib/promociones'


// Los tipos viven en un módulo neutro —los usa la página, que corre en el
// servidor— y se reexportan acá para no tener que tocar las dos pantallas que
// ya los importaban de este archivo.
export type { Producto, Categoria, Escala, Presentacion } from '@/lib/vidriera'
import type { Producto, Categoria } from '@/lib/vidriera'
import { paraBuscar } from '@/lib/buscar'

type Orden = 'destacados' | 'precio-asc' | 'precio-desc' | 'nombre'

/**
 * Lo que sale pedir el mínimo de cada variante. La tarjeta muestra ese número
 * —no el del escalón más barato— porque es el que alguien va a pagar si entra
 * y pide lo menos posible: anunciar el de 200 unidades sería un precio que casi
 * nadie consigue, y enterarse adentro es peor que no verlo. Ordenar por precio
 * usa el mismo, para que el orden coincida con lo que se lee.
 */
function arranques(ficha: Ficha, minimoDe: (p: Producto) => number): number[] {
  return ficha.variantes.map((x) => arranque(x, minimoDe).precio)
}

function arranque(x: Producto, minimoDe: (p: Producto) => number): PrecioVisto {
  const paquete = (x.presentaciones ?? [])[0]
  if (!paquete) return precioSolo(x, minimoDe(x))
  const precio = Number(paquete.precio ?? 0)
  return { precio, lista: precio, enOferta: false }
}

/**
 * La vidriera: elegir productos y sumarlos al carrito.
 *
 * El carrito vive en el navegador (ver `useCesta`) y se revisa y confirma en su
 * propia página.
 *
 * La grilla muestra un PRODUCTO por tarjeta y los colores quedan adentro. Antes
 * era un SKU por tarjeta, y con veintidós colores de la misma línea la pantalla
 * se volvía una pared: había que buscar cinco tarjetas sueltas para armar un
 * pedido de cinco colores, sin ver nunca cuánto sumaban entre todas. Los
 * productos de una sola variante siguen resolviéndose desde la tarjeta, sin
 * hacer entrar a ningún lado por nada.
 *
 * Los filtros son del navegador. Con menos de cincuenta productos, el catálogo
 * entero ya vino en la primera carga: filtrar contra el servidor agregaría una
 * espera a cada tecla sin ganar nada.
 */
export function CatalogoCarrito({
  productos,
  categorias,
  publico = false,
  masVendidos = [],
  fotosCategoria = {},
  entreSecciones,
  novedades,
  promociones = [],
}: {
  productos: Producto[]
  categorias: Categoria[]
  /** Las VARIANTES más vendidas, de la primera a la última (`v_mas_vendidos`). */
  masVendidos?: number[]
  /** Las fotos de grupo de cada subcategoría (`imagenes_categoria`). */
  fotosCategoria?: FotosCategoria
  /** La vidriera abierta, sin cuenta: su carrito es otro (`/carrito`). */
  publico?: boolean
  /** Lo que va entre los más vendidos y las líneas (el carrusel de anuncios). */
  entreSecciones?: ReactNode
  /** El banner de novedades: sólo sale pegado a las promociones. */
  novedades?: ReactNode
  /** Las promociones vigentes (`v_promociones_publicas`). */
  promociones?: Promocion[]
}) {
  const { cesta, renglones, total, resumenCantidad, cortos } = useCesta(
    productos,
    categorias,
    promociones,
  )
  /** La promo que se está armando desde la fila de arriba. */
  const [eligiendo, setEligiendo] = useState<PromoVista | null>(null)
  // Las promociones que se pueden armar con lo que hay publicado.
  const promos = useMemo(
    () => promociones.map((p) => verPromocion(p, productos)).filter((v) => v.armable),
    [promociones, productos],
  )
  // Los productos con escalones promocionales prendidos, en sus tarjetas. Sin
  // las fotos de grupo: mostrarían toda la subcategoría y no lo que está en promo.
  const enOferta = useMemo(() => fichas(productos.filter((p) => p.oferta)), [productos])
  const hayPromos = promos.length > 0 || enOferta.length > 0
  const { minimoDe } = cesta
  // La categoría elegida. `null` es "todo", `MAS_VENDIDOS` es la lista de
  // los más vendidos y `RUBRO_PROMOS` las promociones. Guardamos la hoja: el camino hasta ella se reconstruye solo.
  const [rubro, setRubro] = useState<number | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [soloStock, setSoloStock] = useState(false)
  /** El producto que se está mirando por dentro, o null si estamos en la grilla. */
  const [mirando, setMirando] = useState<string | null>(null)
  /** La variante con la que se abre la ficha, si se llegó a una en particular. */
  const [abrirEn, setAbrirEn] = useState<string | null>(null)
  const [orden, setOrden] = useState<Orden>('destacados')

  // -------------------------------------------------------------- la grilla -
  // El mejor puesto entre las variantes de una tarjeta: una tarjeta entra en
  // "Más vendidos" si alguna de sus variantes está en el ranking.
  const puestoEnRanking = (f: Ficha) =>
    Math.min(
      ...f.variantes.map((v) => {
        const i = masVendidos.indexOf(Number(v.variante_id))
        return i < 0 ? Infinity : i
      }),
    )

  const texto = paraBuscar(busqueda)
  const visibles = useMemo(() => {
    const filtradas = productos
      .filter((p) => !soloStock || p.hay_stock)
      .filter(
        (p) =>
          !texto ||
          paraBuscar(p.nombre_corto).includes(texto) ||
          paraBuscar(p.producto).includes(texto) ||
          paraBuscar(p.sku).includes(texto),
      )

    return (
      fichas(filtradas, fotosCategoria)
        // Un producto aparece bajo toda su rama: uno cuyo SKU está en "5 ml" se
        // encuentra también entrando por Color, por Linea Color o por Decants.
        .filter((f) =>
          rubro === MAS_VENDIDOS
            ? puestoEnRanking(f) < Infinity
            : rubro === null || f.rama.includes(rubro),
        )
        // Lo que no hay va al final: sigue estando —para que se vea que existe—
        // pero no le come el lugar a lo que sí se puede pedir hoy. En los más
        // vendidos, dentro de eso, manda el puesto.
        .sort(
          (a, b) =>
            Number(b.hayStock) - Number(a.hayStock) ||
            (rubro === MAS_VENDIDOS ? puestoEnRanking(a) - puestoEnRanking(b) : 0),
        )
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- puestoEnRanking sólo lee masVendidos
  }, [productos, rubro, texto, soloStock, masVendidos, fotosCategoria])

  // El orden elegido se aplica arriba del de siempre: lo que no hay sigue yendo
  // al final, ordenado por precio entre sí.
  const ordenadas =
    orden === 'destacados'
      ? visibles
      : [...visibles].sort(
          (a, b) =>
            Number(b.hayStock) - Number(a.hayStock) ||
            (orden === 'nombre'
              ? a.nombre.localeCompare(b.nombre, 'es')
              : (Math.min(...arranques(a, minimoDe)) - Math.min(...arranques(b, minimoDe))) *
                (orden === 'precio-desc' ? -1 : 1)),
        )

  const todas = useMemo(() => fichas(productos, fotosCategoria), [productos, fotosCategoria])

  const ficha = useMemo(
    () => (mirando == null ? null : todas.find((f) => f.clave === mirando) ?? null),
    [mirando, todas],
  )

  // Las otras tarjetas con las que suma para el precio: las de su línea o, si
  // está en oferta, las de la misma oferta. Sólo si el grupo suma (`agrupa_cantidades`): si
  // cada una cuenta sola, ofrecer "combinarlos" sería prometer un precio que
  // la base no va a cobrar. Las que tienen stock primero.
  const combinables = useMemo(() => {
    if (!ficha) return []
    const grupos = new Set(
      ficha.variantes.filter((v) => v.oferta || v.agrupa_cantidades).map(conQuienSuma),
    )
    if (grupos.size === 0) return []
    return todas
      .filter(
        (f) =>
          f.clave !== ficha.clave &&
          f.variantes.some(
            (v) => (v.oferta || v.agrupa_cantidades) && grupos.has(conQuienSuma(v)),
          ),
      )
      .sort((a, b) => Number(b.hayStock) - Number(a.hayStock))
  }, [ficha, todas])

  // La primera fila de la tienda: las VARIANTES más vendidas, en su orden y
  // cada una en su tarjeta —el 10 ml negro, no la línea entera—, haya stock
  // o no (sin stock, la tarjeta lo avisa y ofrece consultar). Cada tarjeta es
  // de una sola variante, con su propia foto: la de grupo mostraría todos los
  // colores y no el que se vende.
  const destacadas = useMemo(
    () =>
      masVendidos
        .map((id) => productos.find((p) => Number(p.variante_id) === id))
        .filter((v): v is Producto => !!v)
        .slice(0, 12)
        .map((v) => ({ ...fichas([v])[0], clave: `v${v.variante_id}` })),
    [productos, masVendidos],
  )

  // Las líneas para la sección de la landing: cada una con su foto y cuántas
  // tarjetas tiene. La foto es la de grupo de la línea si la hay; si no, la
  // de su primer producto que tenga una. Las que no tienen nada publicado no
  // aparecen: llevarían a una grilla vacía.
  const lineasTienda = useMemo(
    () =>
      lineasDe(categorias)
        .map((l) => {
          const suyas = todas.filter((f) => f.rama.includes(l.id))
          const conFoto = [...suyas].sort((a, b) => Number(b.hayStock) - Number(a.hayStock))
          const foto =
            fotosCategoria[l.id]?.[0]?.path ??
            conFoto.find((f) => f.fotosGrupo.length > 0)?.fotosGrupo[0] ??
            conFoto.find((f) => f.portada.foto)?.portada.foto ??
            null
          return { id: l.id, nombre: l.nombre, cuantas: suyas.length, foto: urlDeFoto(foto) }
        })
        .filter((l) => l.cuantas > 0),
    [categorias, todas, fotosCategoria],
  )

  /** Abre la ficha del producto, ya parada en esta variante. */
  const abrirVariante = (sku: string) => {
    const pieza = todas.find((t) => t.variantes.some((x) => x.sku === sku))
    if (!pieza) return
    setAbrirEn(sku)
    setMirando(pieza.clave)
    irALaTienda()
  }

  const tarjetasEnOferta = (desde = 0) =>
    enOferta.map((f, i) => (
      <Tarjeta
        key={`oferta-${f.clave}`}
        ficha={f}
        cesta={cesta}
        orden={desde + i}
        entrar={() => abrirVariante(f.portada.sku)}
      />
    ))

  /** Baja hasta la tienda: la fila de más vendidos y los anuncios quedan arriba. */
  const irALaTienda = (id = 'grilla') =>
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )

  // La portada enlaza a un producto con `#producto-<id>`: se abre su ficha y
  // se baja hasta ella. El ancla se borra después, así el mismo enlace vuelve
  // a funcionar si se toca otra vez (el navegador sólo avisa cuando cambia).
  useEffect(() => {
    const abrir = () => {
      const m = /^#(producto|variante)-(\d+)$/.exec(window.location.hash)
      if (!m) return
      const id = Number(m[2])
      history.replaceState(null, '', window.location.pathname + window.location.search)
      // A una variante: la tarjeta donde está, abierta en ella. A un producto:
      // su primera tarjeta con stock, abierta en la portada.
      const variante = m[1] === 'variante' ? productos.find((p) => Number(p.variante_id) === id) : null
      const piezas = variante
        ? todas.filter((f) => f.variantes.some((v) => v.sku === variante.sku))
        : todas.filter((f) => f.id === id)
      const elegida = piezas.find((f) => f.hayStock) ?? piezas[0]
      if (!elegida) return
      setAbrirEn(variante?.sku ?? null)
      setMirando(elegida.clave)
      requestAnimationFrame(() =>
        document.getElementById('grilla')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      )
    }
    abrir()
    window.addEventListener('hashchange', abrir)
    return () => window.removeEventListener('hashchange', abrir)
  }, [todas, productos])

  const titulo =
    rubro === null
      ? 'Todos los productos'
      : rubro === MAS_VENDIDOS
        ? 'Más vendidos'
        : rubro === RUBRO_PROMOS
          ? 'Promociones'
          : (categorias.find((c) => c.id === rubro)?.nombre ?? 'Productos')

  return (
    <SinPrecios value={publico}>
    <div className="space-y-7 sm:space-y-9">
      {/* La primera fila, lo primero que se ve al pasar la portada. Si hay
          promociones, son ellas, con el banner de novedades pegado abajo (lo
          que las anuncia). Si no hay, los más vendidos, como siempre. */}
      {hayPromos ? (
        <>
          <CarruselFila
            id="promociones"
            antetitulo="Ofertas y combos"
            titulo="Promociones"
            bajada="Precios especiales, mientras duren"
            verTodos={() => {
              setRubro(RUBRO_PROMOS)
              setMirando(null)
              irALaTienda('productos')
            }}
            items={[
              ...promos.map((v, i) => (
                <TarjetaPromo key={v.promo.id} vista={v} orden={i} elegir={() => setEligiendo(v)} />
              )),
              ...tarjetasEnOferta(promos.length),
            ]}
          />
          {eligiendo && <ElegirPromo vista={eligiendo} cerrar={() => setEligiendo(null)} />}
          {novedades}
        </>
      ) : (
        destacadas.length > 0 && (
          <CarruselFila
            id="destacados"
            antetitulo="Los favoritos"
            titulo="Más vendidos"
            bajada="Lo que más se llevan nuestros clientes"
            verTodos={() => {
              setRubro(MAS_VENDIDOS)
              setMirando(null)
              irALaTienda('productos')
            }}
            items={destacadas.map((f, i) => (
              <Tarjeta
                key={f.clave}
                ficha={f}
                cesta={cesta}
                orden={i}
                entrar={() => abrirVariante(f.variantes[0].sku)}
              />
            ))}
          />
        )
      )}

      {/* El manifiesto va siempre acá. Con promociones queda pegado a
          novedades, pero uno es claro y el otro oscuro: no se pisan. */}
      {entreSecciones}

      {/* Las líneas: la puerta al catálogo para quien sabe qué busca. */}
      {lineasTienda.length > 1 && (
        <SeccionLineas
          lineas={lineasTienda}
          elegir={(id) => {
            setRubro(id)
            setMirando(null)
            irALaTienda()
          }}
        />
      )}

      <div id="productos" className="scroll-mt-48 space-y-8">
        <MenuRubros
          categorias={categorias}
          fichas={todas}
          hayMasVendidos={masVendidos.length > 0}
          hayPromos={hayPromos}
          rubro={rubro}
          elegir={(v) => {
            setRubro(v)
            setMirando(null)
          }}
        />

        {/* Sin columna lateral: las líneas están en el menú de arriba, las
            subcategorías en las burbujas que cuelgan de él, y la grilla usa el
            ancho entero. */}
        <div>
          <div id="grilla" className="scroll-mt-48">
            {rubro === RUBRO_PROMOS && !ficha ? (
              // Las promociones no son productos: van con sus propias tarjetas
              // y sin buscador ni orden.
              <>
                <div className="mb-5 border-b border-arena pb-3">
                  <h2 className="titulo text-2xl text-tinta">Promociones</h2>
                  <p className="text-xs text-tinta-suave">
                    Precios especiales, mientras duren
                  </p>
                </div>
                {!hayPromos && (
                  <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
                    Hoy no hay promociones. Volvé pronto.
                  </p>
                )}
                {promos.length > 0 && <GrillaPromociones vistas={promos} />}
                {enOferta.length > 0 && (
                  <div
                    className={`grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4 xl:grid-cols-5 ${
                      promos.length > 0 ? 'mt-8' : ''
                    }`}
                  >
                    {tarjetasEnOferta()}
                  </div>
                )}
              </>
            ) : ficha ? (
              <>
                <FichaProducto
                  // La clave reinicia la ficha cuando se llega a otra variante.
                  key={`${ficha.clave}:${abrirEn ?? ''}`}
                  ficha={ficha}
                  cesta={cesta}
                  inicial={abrirEn}
                  volver={() => {
                    setMirando(null)
                    setAbrirEn(null)
                  }}
                />

                {combinables.length > 0 && (
                  <section data-combinables className="mt-12 border-t border-arena pt-8">
                    <h3 className="titulo text-xl text-tinta">También podés combinarlos con</h3>
                    <p className="mt-1 text-sm text-tinta-suave">
                      {ficha.variantes.some((v) => v.oferta)
                        ? 'Las cantidades suman juntas para llegar al mejor precio.'
                        : 'Son de la misma línea: las cantidades suman juntas para el mínimo y para el escalón de precio.'}
                    </p>
                    <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4 xl:grid-cols-5">
                      {combinables.map((f, i) => (
                        <Tarjeta
                          key={f.clave}
                          ficha={f}
                          cesta={cesta}
                          orden={i}
                                      entrar={() => {
                            setAbrirEn(null)
                            setMirando(f.clave)
                            irALaTienda()
                          }}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            ) : (
              <>
                {/* La barra de la grilla: qué se está mirando y cuánto hay a la
                    izquierda; buscar, disponibilidad y orden a la derecha. */}
                <div className="mb-5 flex flex-wrap items-end gap-3 border-b border-arena pb-3">
                  <div className="mr-auto">
                    <h2 className="titulo text-2xl text-tinta">{titulo}</h2>
                    <p className="text-xs text-tinta-suave">
                      {numero(ordenadas.length)} {ordenadas.length === 1 ? 'producto' : 'productos'}
                      {texto && ` con "${busqueda.trim()}"`}
                    </p>
                  </div>
                  <label className="relative w-full sm:w-64">
                    <span className="sr-only">Buscar en el catálogo</span>
                    <svg
                      viewBox="0 0 24 24"
                      width={16}
                      height={16}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      aria-hidden
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-suave/70"
                    >
                      <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5" />
                    </svg>
                    <input
                      type="search"
                      value={busqueda}
                      onChange={(e) => {
                        setBusqueda(e.target.value)
                        setMirando(null)
                      }}
                      placeholder="Buscar: 10 ml, dorada…"
                      className="w-full rounded-full border border-arena bg-crema-hueso py-1.5 pl-9 pr-4 text-sm text-tinta outline-none placeholder:text-tinta-suave/60 focus:border-oro"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setSoloStock((x) => !x)}
                    aria-pressed={soloStock}
                    title="Lo que no hay ahora no se puede pedir: se puede consultar por WhatsApp cuándo entra."
                    className={[
                      'rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition',
                      soloStock
                        ? 'border-tinta bg-tinta text-crema-hueso'
                        : 'border-arena bg-crema-hueso text-tinta-suave hover:text-tinta',
                    ].join(' ')}
                  >
                    Sólo con stock
                  </button>
                  <label className="flex items-center gap-2 text-sm text-tinta-suave">
                    <span className="hidden sm:inline">Ordenar</span>
                    <select
                      value={orden}
                      onChange={(e) => setOrden(e.target.value as Orden)}
                      className="rounded-full border border-arena bg-crema-hueso px-3 py-1.5 text-sm text-tinta outline-none focus:border-oro"
                    >
                      <option value="destacados">Destacados</option>
                      {!publico && (
                        <>
                          <option value="precio-asc">Menor precio</option>
                          <option value="precio-desc">Mayor precio</option>
                        </>
                      )}
                      <option value="nombre">A — Z</option>
                    </select>
                  </label>
                </div>

                {ordenadas.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-arena px-6 py-16 text-center text-sm text-tinta-suave">
                    {texto
                      ? `No encontramos nada con "${busqueda.trim()}".`
                      : 'Todavía no hay nada publicado en este rubro.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4 xl:grid-cols-5">
                    {ordenadas.map((f, i) => (
                      <Tarjeta
                        key={f.clave}
                        ficha={f}
                        cesta={cesta}
                        orden={i}
                                  entrar={() => {
                          setAbrirEn(null)
                          setMirando(f.clave)
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* El resumen al pie mientras se elige. Revisar y confirmar se hace en la
            página del carrito. */}
        {renglones > 0 && (
          <section
            data-carrito
            className="sticky bottom-3 z-20 rounded-xl border border-oro-claro bg-crema-hueso px-4 py-3 shadow-[0_8px_30px_rgba(35,38,44,0.14)]"
          >
            <div className="flex items-center gap-3">
              <p className="titulo min-w-0 flex-1 text-lg text-tinta">
                {resumenCantidad}
                {!publico && (
                  <>
                    {' '}
                    · <span className="tabular-nums">{pesos(total)}</span>
                  </>
                )}
              </p>
              <Link
                href={publico ? '/carrito' : '/portal/carrito'}
                className="shrink-0 rounded-lg bg-tinta px-5 py-2.5 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90"
              >
                Ver carrito
              </Link>
            </div>
            {cortos.length > 0 && (
              <p role="status" className="mt-1.5 text-xs text-red-700">
                {cortos.join(' · ')}.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
    </SinPrecios>
  )
}

/** Cada cuánto corre una tarjeta la fila de los más vendidos. */
const PASO_MS = 3500
/** Cuánto tiene que estar todo quieto (sin tocar ni mover la página) para que corra. */
const QUIETO_MS = 4000

/**
 * Una fila de tarjetas que corre sola: los más vendidos (la primera de la
 * tienda). De a 2 en el celular, 3 en la tablet y 4 en la compu,
 * corriendo de a una tarjeta. Al llegar al final vuelve al principio.
 *
 * Es un contenedor con scroll horizontal y no un `translateX`: así se desliza
 * con el dedo sin código extra y el ancho de cada tarjeta lo decide el CSS
 * según la pantalla. Se queda quieta mientras alguien la toca o tiene el mouse
 * encima (puede estar por apretar "Agregar"), y cuando el sistema pide menos
 * movimiento.
 */
function CarruselFila({
  id,
  antetitulo,
  titulo,
  bajada,
  items,
  verTodos,
}: {
  id?: string
  antetitulo: string
  titulo: string
  bajada: string
  items: ReactNode[]
  verTodos: () => void
}) {
  const pista = useRef<HTMLDivElement>(null)
  const [quieto, setQuieto] = useState(false)

  const correr = (dir: 1 | -1) => {
    const el = pista.current
    const primera = el?.firstElementChild as HTMLElement | null
    if (!el || !primera) return
    const paso = primera.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0')
    const alFinal = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    const alPrincipio = el.scrollLeft <= 4
    if (dir === 1 && alFinal) el.scrollTo({ left: 0, behavior: 'smooth' })
    else if (dir === -1 && alPrincipio) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' })
    else el.scrollBy({ left: dir * paso, behavior: 'smooth' })
  }

  // Cuándo fue lo último que hizo la persona: tocar la fila o mover la página.
  // En el celular, si la fila se corre sola justo mientras se desliza la
  // página (o mientras sigue de largo por la inercia del dedo), el navegador
  // le pasa el gesto a la fila y el scroll vertical se traba. Por eso no se
  // mueve hasta que todo lleve un rato quieto.
  const ultimoGesto = useRef(0)
  const tocando = useRef(false)

  useEffect(() => {
    if (quieto || items.length < 2) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const marcar = () => (ultimoGesto.current = Date.now())
    window.addEventListener('scroll', marcar, { passive: true })
    window.addEventListener('touchmove', marcar, { passive: true })
    const t = window.setInterval(() => {
      // Con la pestaña de fondo no tiene sentido moverla.
      if (document.hidden || tocando.current) return
      if (Date.now() - ultimoGesto.current < QUIETO_MS) return
      correr(1)
    }, PASO_MS)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('scroll', marcar)
      window.removeEventListener('touchmove', marcar)
    }
  }, [quieto, items.length])

  return (
    <section
      id={id}
      aria-label={titulo}
      aria-roledescription="carrusel"
      className={id ? 'scroll-mt-48' : undefined}
      onMouseEnter={() => setQuieto(true)}
      onMouseLeave={() => setQuieto(false)}
      onFocus={() => setQuieto(true)}
      onBlur={() => setQuieto(false)}
      onTouchStart={() => {
        tocando.current = true
        ultimoGesto.current = Date.now()
      }}
      onTouchEnd={() => {
        tocando.current = false
        ultimoGesto.current = Date.now()
      }}
      onTouchCancel={() => {
        tocando.current = false
        ultimoGesto.current = Date.now()
      }}
    >
      <Revelar className="mb-4 flex items-end gap-3 border-b border-arena pb-2.5">
        <div className="mr-auto">
          <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-oro-oscuro">
            {antetitulo}
          </p>
          <h2 className="titulo mt-1 text-3xl text-tinta sm:text-4xl">{titulo}</h2>
          <p className="mt-1 text-xs text-tinta-suave">{bajada}</p>
        </div>
        <button
          type="button"
          onClick={verTodos}
          className="text-sm text-tinta-suave underline decoration-oro underline-offset-4 hover:text-tinta"
        >
          Ver todos
        </button>
        <div className="flex gap-1.5">
          {([-1, 1] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => correr(dir)}
              aria-label={dir === 1 ? 'Siguientes' : 'Anteriores'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-arena bg-crema-hueso text-tinta transition hover:border-tinta"
            >
              <span aria-hidden>{dir === 1 ? '›' : '‹'}</span>
            </button>
          ))}
        </div>
      </Revelar>

      <div
        ref={pista}
        // overflow-y-hidden: un scroll de costado vuelve al contenedor
        // desplazable también en vertical, y las tarjetas (que suben al
        // aparecer y al tocarlas) quedaban unos píxeles más altas que la fila.
        // En el celular, el dedo hacia arriba movía la fila —un rebote— en vez
        // de la página. El pt deja lugar a la tarjeta que se eleva.
        // overscroll-x-contain: al llegar al borde de la fila, el empujón no
        // pasa a la página (que si no se corre de costado).
        className="flex snap-x snap-mandatory gap-x-3 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-2 pt-1.5 [scrollbar-width:none] sm:gap-x-5 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((it, i) => (
          <div
            key={i}
            className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-2.5rem)/3)] lg:w-[calc((100%-3.75rem)/4)]"
          >
            {it}
          </div>
        ))}
      </div>
    </section>
  )
}

type Linea = { id: number; nombre: string; cuantas: number; foto: string | null }

/**
 * "Nuestras líneas": una tarjeta por línea, con su foto. Tocarla baja al
 * catálogo con esa línea ya elegida, igual que el menú de arriba. Es lo que
 * separa los anuncios del catálogo completo y la forma más corta de llegar a
 * lo que uno ya sabe que busca.
 */
function SeccionLineas({ lineas, elegir }: { lineas: Linea[]; elegir: (id: number) => void }) {
  return (
    <section aria-labelledby="lineas-titulo">
      <Revelar className="mb-4 border-b border-arena pb-2.5">
        <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-oro-oscuro">
          Elegí por línea
        </p>
        <h2 id="lineas-titulo" className="titulo mt-1 text-3xl text-tinta sm:text-4xl">
          Nuestras líneas
        </h2>
        <p className="mt-1 text-xs text-tinta-suave">Cada una con sus colores, tamaños y precios por cantidad</p>
      </Revelar>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {lineas.map((l, i) => (
          <TarjetaLinea key={l.id} linea={l} orden={i} elegir={() => elegir(l.id)} />
        ))}
      </ul>
    </section>
  )
}

/**
 * "Linea Color" → "Color". Sólo para esta sección, que ya se titula "Nuestras
 * líneas"; en el menú y en las tarjetas del catálogo el nombre va completo.
 */
const sinLinea = (nombre: string) => nombre.trim().replace(/^l[ií]nea\s+/i, '')

function TarjetaLinea({
  linea,
  orden,
  elegir,
}: {
  linea: Linea
  orden: number
  elegir: () => void
}) {
  const [ref, vista] = useRevelar<HTMLLIElement>()
  return (
    <li
      ref={ref}
      data-visible={vista || undefined}
      style={retrasoDe((orden % 4) * 90)}
      className="revelar"
    >
      <button
        type="button"
        onClick={elegir}
        className="borde-oro group relative flex w-full flex-col overflow-hidden rounded-lg bg-crema-hueso text-left ring-1 ring-arena transition duration-300 hover:-translate-y-1 hover:shadow-[0_12px_30px_rgba(35,38,44,0.12)] hover:ring-oro"
      >
        <span className="relative block aspect-square overflow-hidden bg-white">
          {linea.foto ? (
            <Foto
              src={linea.foto}
              alt=""
              sizes="(min-width: 1024px) 320px, (min-width: 640px) 33vw, 50vw"
              className="h-full w-full object-contain transition duration-700 group-hover:scale-105"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-crema-suave">
              <Monograma size={56} className="opacity-25" />
            </span>
          )}
        </span>
        <span className="flex items-end gap-2 border-t border-arena px-3 py-3 sm:px-4">
          <span className="min-w-0 flex-1">
            <span className="titulo block truncate text-base leading-snug text-tinta sm:text-lg">
              {sinLinea(linea.nombre)}
            </span>
            <span className="block text-[11px] text-tinta-suave">
              {numero(linea.cuantas)} {linea.cuantas === 1 ? 'producto' : 'productos'}
            </span>
          </span>
          <span
            aria-hidden
            className="mb-0.5 text-oro-oscuro transition group-hover:translate-x-1"
          >
            →
          </span>
        </span>
      </button>
    </li>
  )
}

/**
 * La tarjeta de un producto.
 *
 * Con una sola variante resuelve ahí mismo: entrar a una ficha para elegir
 * entre una opción sería un paso de más. Con varias es una puerta, y muestra lo
 * que hace falta para decidir si abrirla: desde cuánto sale, cuánto baja por
 * cantidad y cuántas opciones hay.
 */
function Tarjeta({
  ficha,
  cesta,
  entrar,
  orden = 0,
}: {
  ficha: Ficha
  cesta: Cesta
  entrar: () => void
  /** Su lugar en la grilla: escalona la entrada de las que asoman juntas. */
  orden?: number
}) {
  const [ref, vista] = useRevelar<HTMLElement>()
  const sinPrecios = useSinPrecios()
  // La foto entra con un fundido cuando termina de bajar; mientras tanto, el
  // reflejo que barre el recuadro dice que algo está por llegar.
  const [cargada, setCargada] = useState(false)
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    // Si ya estaba en la caché, `load` pudo haber pasado antes de hidratar.
    if (img.current?.complete) setCargada(true)
  }, [])

  const una = ficha.variantes.length === 1 ? ficha.variantes[0] : null
  const p = una ?? ficha.portada
  // La tapa es la foto de grupo de la subcategoría (todos los colores juntos)
  // si la hay; si no, la de la variante. La de una variante sola —el PNG de
  // la botellita— queda para el hover y para la ficha.
  const grupo = ficha.fotosGrupo.map(urlDeFoto).filter((u): u is string => !!u)
  const foto = grupo[0] ?? urlDeFoto(p.foto)
  // La segunda foto aparece al pasar el mouse: otra del grupo o del mismo SKU
  // si la hay, y si no la de otra variante. Es lo que hace que la grilla se
  // sienta viva.
  const otra =
    [
      ...grupo.slice(1),
      urlDeFoto(p.foto),
      ...(p.fotos ?? []).map(urlDeFoto),
      ...ficha.variantes.filter((x) => x.sku !== p.sku).map((x) => urlDeFoto(x.foto)),
    ].find((u) => u && u !== foto) ?? null
  const enPaquetes = (p.presentaciones ?? []).length > 0
  const pres = cesta.presentacionDe(p)
  const minimo = cesta.minimoDe(p)
  const enCarrito = cesta.carrito[p.sku]?.paquetes ?? 0

  // Lo que hay en el carrito de TODO el producto, no sólo de la portada: si
  // alguien puso doce azules, la tarjeta tiene que decirlo aunque la foto sea
  // la del dorado.
  const puestas = ficha.variantes.reduce(
    (a, x) => a + (cesta.carrito[x.sku]?.paquetes ?? 0),
    0,
  )

  const precios = arranques(ficha, cesta.minimoDe)
  const barato = Math.min(...precios)
  const caro = Math.max(...precios)

  const unidad: Unidad = p.unidad
  // El precio por unidad que muestra la tarjeta (el de lo que ya hay en el
  // carrito, si hay; si no, el de arranque).
  const visto =
    una && !enPaquetes
      ? cesta.visible(una)
      : (ficha.variantes
          .map((x) => arranque(x, cesta.minimoDe))
          .find((x) => x.precio === barato) ?? { precio: barato, lista: barato, enOferta: false })
  const precioVisible = visto.precio
  const oferta = ficha.variantes.find((x) => x.oferta)?.oferta ?? null
  const cerca = una && !enPaquetes ? cesta.proximo(una) : null

  // El mejor escalón que ofrece el producto. Es lo único que dice por qué
  // conviene entrar: sin esto la grilla sería una lista de precios de a uno y
  // el descuento por cantidad —que es de lo que vive el negocio— quedaría
  // escondido dos clicks adentro. Se compara contra el precio de arranque, que
  // Se mide variante por variante contra su propio arranque: comparar el
  // escalón de la más barata con el arranque de la más cara inventaría un
  // ahorro que nadie consigue. Lo que va en paquetes queda afuera, porque su
  // precio es por paquete y sus escalones —si los tiene— por unidad.
  const sueltas = ficha.variantes.filter((x) => (x.presentaciones ?? []).length === 0)
  const mejor = sueltas
    .flatMap((x) => [...(x.escalas ?? []), ...(x.oferta?.escalas ?? [])])
    .filter((e) => Number(e.precio) < caro)
    .sort((a, b) => Number(a.precio) - Number(b.precio))[0]
  const ahorro = Math.max(
    0,
    ...sueltas.map((x) => {
      const desde = precioSolo(x, cesta.minimoDe(x)).lista
      const tope = Math.min(
        ...[...(x.escalas ?? []), ...(x.oferta?.escalas ?? [])].map((e) => Number(e.precio)),
      )
      return desde > 0 && Number.isFinite(tope) ? Math.round((1 - tope / desde) * 100) : 0
    }),
  )

  // Lo primero que se elige adentro (los tamaños de Pastel), para saberlo sin
  // entrar. Con un solo nivel sólo si es la capacidad: los colores ya se ven.
  const primero = ficha.niveles[0]
  const adentro =
    primero && (ficha.niveles.length > 1 || primero.toLowerCase() === 'capacidad')
      ? valoresDe(ficha.variantes, primero).filter(Boolean).join(' · ')
      : ''
  // El mínimo que se lee bajo el precio. Con una variante, el suyo; con
  // varias, el más bajo entre las que se venden sueltas (las de paquete
  // tienen su propio tamaño y no un mínimo).
  const minimosSueltos = ficha.variantes
    .filter((x) => (x.presentaciones ?? []).length === 0)
    .map((x) => cesta.minimoDe(x))
  const minimoTarjeta = una
    ? enPaquetes
      ? 0
      : minimo
    : minimosSueltos.length > 0
      ? Math.min(...minimosSueltos)
      : 0

  // La línea, si el producto es de una (Decants › Linea Color → "Linea
  // Color"). Si no, la categoría principal: una caja dice "Cajas", no "Tubo".
  const ruta = p.categoria_ruta ?? []
  const linea =
    (/^l[ií]nea\b/i.test(ruta[1]?.nombre ?? '') ? ruta[1]?.nombre : ruta[0]?.nombre) ??
    p.categoria

  return (
    <article
      data-producto={ficha.nombre}
      // Los SKU que hay adentro. La tarjeta ya no los muestra —el cliente
      // busca "Linea Color", no "DEC-5-PLA"— pero desde afuera sigue siendo la
      // única forma de decir "esta tarjeta y no otra".
      data-skus={ficha.variantes.map((x) => x.sku).join(' ')}
      ref={ref}
      data-visible={vista || undefined}
      // En una fila entran de a cinco como mucho: más retraso que eso ya se
      // sentiría lento.
      style={retrasoDe((orden % 5) * 90)}
      className="revelar group flex flex-col"
    >
      <button
        type="button"
        onClick={entrar}
        aria-label={`Ver ${ficha.nombre}`}
        className={[
          'borde-oro relative block aspect-square overflow-hidden rounded-lg text-left transition duration-300 group-hover:-translate-y-1',
          foto && !cargada ? 'cargando-foto' : 'bg-crema-hueso',
          puestas > 0
            ? 'ring-2 ring-oro'
            : 'ring-1 ring-arena group-hover:shadow-[0_12px_30px_rgba(35,38,44,0.12)]',
        ].join(' ')}
      >
        {foto ? (
          <>
            <Foto
              ref={img}
              src={foto}
              alt={ficha.nombre}
              sizes={MEDIDA_TARJETA}
              onLoad={() => setCargada(true)}
              onError={() => setCargada(true)}
              className={[
                'h-full w-full bg-white object-contain transition duration-700',
                cargada ? 'scale-100 opacity-100' : 'scale-105 opacity-0',
                otra ? 'group-hover:opacity-0' : '',
                ficha.hayStock ? '' : 'grayscale-[40%]',
              ].join(' ')}
            />
            {/* Se ve al pasar el mouse. En el celular no hay mouse: escondida, ni se baja. */}
            {otra && (
              <Foto
                src={otra}
                alt=""
                sizes={MEDIDA_TARJETA}
                className="hidden [@media(hover:hover)]:block absolute inset-0 h-full w-full bg-white object-contain opacity-0 transition duration-500 group-hover:opacity-100"
              />
            )}
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-crema-suave">
            <Monograma size={56} className="opacity-25" />
          </div>
        )}

        <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
          {!ficha.hayStock && (
            <span className="rounded-full bg-tinta/80 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-crema-hueso backdrop-blur">
              Sin stock
            </span>
          )}
          {oferta && <CartelOferta oferta={oferta} />}
          {ahorro >= 5 && (
            <span className="rounded-full bg-oro px-2.5 py-0.5 text-[11px] font-semibold text-tinta">
              hasta −{ahorro}%
            </span>
          )}
        </span>

        {puestas > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-tinta px-2.5 py-0.5 text-[11px] font-medium text-crema-hueso tabular-nums">
            {enPaquetes ? `×${numero(puestas)}` : enUnidad(puestas, unidad)}
          </span>
        )}

        {/* Lo que se ve al pasar el mouse en las tiendas: la invitación a
            entrar, sobre la foto. En el celular no hay hover y la foto entera
            ya es el botón. */}
        {!una && (
          <span className="absolute inset-x-2 bottom-2 hidden translate-y-2 rounded-full bg-crema-hueso/95 py-2 text-center text-xs font-medium text-tinta opacity-0 shadow transition group-hover:translate-y-0 group-hover:opacity-100 sm:block">
            Ver {numero(ficha.variantes.length)} opciones
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-2 px-1 pt-3">
        {/* Arriba, siempre la LÍNEA (Linea Color, Linea Básicos…): es como el
            cliente busca. La subcategoría puntual ya se ve en la foto y en
            el nombre. */}
        <p className="truncate text-[10px] uppercase tracking-[0.16em] text-tinta-suave/70">
          {linea}
        </p>

        {/* El nombre a la izquierda; el precio y el mínimo a la derecha. */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="titulo min-w-0 flex-1 text-[15px] leading-snug text-tinta sm:text-base">
            <button
              type="button"
              onClick={entrar}
              className="text-left hover:underline hover:decoration-oro hover:underline-offset-4"
            >
              {una ? (una.nombre_corto ?? ficha.nombre) : ficha.nombre}
            </button>
          </h3>

          <div className="shrink-0 text-right">
            {!sinPrecios && (
            <p className="text-base font-semibold leading-snug tabular-nums text-tinta sm:text-lg">
              {/* "desde" sólo cuando los colores no valen todos lo mismo: si
                  valen igual, decirlo insinúa una variación que no existe. */}
              {!una && caro > barato && (
                <span className="mr-1 text-[11px] font-normal text-tinta-suave">desde</span>
              )}
              <PrecioTachado visto={visto} unidad={unidad} />
              {enPaquetes && una
                ? pesos(Number(pres?.precio ?? 0))
                : precioPorUnidad(precioVisible, unidad)}
              {!(enPaquetes && una) && (
                <span className="ml-1 text-[11px] font-normal text-tinta-suave">
                  {esGranel(unidad) ? `el ${unidad === 'gramo' ? 'gramo' : 'ml'}` : 'c/u'}
                </span>
              )}
            </p>
            )}
            {enPaquetes && una && (
              <p className="text-[11px] text-tinta-suave">
                paquete de {enUnidad(Number(pres?.contenido ?? 0), unidad)}
              </p>
            )}
            {minimoTarjeta > 1 && (
              <p className="text-[11px] text-tinta-suave">
                mín. {cantidadLarga(minimoTarjeta, unidad)}
              </p>
            )}
          </div>
        </div>

        {sinPrecios && (
          <p>
            <VerPrecio />
          </p>
        )}

        {adentro && <p className="text-xs tabular-nums text-tinta-suave">{adentro}</p>}

        <div>
          {/* El precio por mayor, destacado: es de lo que vive el negocio y
              tiene que leerse de un vistazo, no como letra chica. */}
          {mejor && !cerca && (
            <p className="mt-1.5 flex flex-wrap items-baseline justify-center gap-x-1.5 rounded-md border border-oro-claro/70 bg-oro-palido/50 px-2 py-1 text-oro-oscuro">
              <span className="text-[9px] font-semibold uppercase tracking-[0.14em]">Por mayor</span>
              <span className="text-base font-bold tabular-nums">
                {precioPorUnidad(mejor.precio, unidad)}
              </span>
              <span className="text-center text-[11px]">
                llevando{' '}
                <strong className="font-semibold tabular-nums">
                  {esGranel(unidad) ? enUnidad(Number(mejor.desde), unidad) : numero(mejor.desde)}
                </strong>{' '}
                o más
                {!una && bloques(ficha).length > 1 && ' (por subcategoría)'}
              </span>
            </p>
          )}
        </div>

        {cerca && una && (
          <p className="rounded-lg border border-oro-claro bg-oro-palido/50 px-2 py-1 text-[11px] leading-snug text-oro-oscuro">
            Con {enUnidad(cerca.faltan, unidad)} más te queda a{' '}
            {precioPorUnidad(cerca.precio, unidad)}
          </p>
        )}

        <div className="mt-auto pt-1">
          {!una ? (
            <button
              type="button"
              onClick={entrar}
              className="w-full rounded-full border border-tinta px-3 py-2 text-sm font-medium text-tinta transition hover:bg-tinta hover:text-crema-hueso"
            >
              {puestas > 0 ? 'Ver y ajustar' : comoElegir(ficha)}
            </button>
          ) : !una.hay_stock ? (
            // Sin stock no se pide: se pregunta cuándo entra.
            <ConsultarIngreso nombre={una.nombre_corto ?? ficha.nombre} sku={una.sku} />
          ) : enCarrito === 0 ? (
            <button
              type="button"
              onClick={() => cesta.poner(p.sku, enPaquetes ? 1 : cesta.minimoVariante(p), pres?.id ?? null)}
              className="w-full rounded-full bg-tinta px-3 py-2 text-sm font-medium text-crema-hueso transition hover:bg-tinta/90"
            >
              Agregar
              {!enPaquetes && cesta.minimoVariante(p) > 1 && (
                <span className="ml-1 font-normal opacity-70">
                  {enUnidad(cesta.minimoVariante(p), unidad)}
                </span>
              )}
            </button>
          ) : (
            <ContadorCantidad p={una} cesta={cesta} />
          )}

          {una && enCarrito > 0 && !sinPrecios && (
            <p className="mt-1.5 text-[11px] tabular-nums text-tinta-suave">
              {enPaquetes
                ? `${enUnidad(enCarrito * Number(pres?.contenido ?? 0), unidad)} · ${pesos(
                    enCarrito * Number(pres?.precio ?? 0),
                  )}`
                : `subtotal ${pesos(cesta.precioDe(una) * enCarrito)}`}
            </p>
          )}
        </div>
      </div>
    </article>
  )
}
