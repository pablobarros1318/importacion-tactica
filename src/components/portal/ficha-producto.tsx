'use client'

import { useState } from 'react'
import { pesos, numero } from '@/lib/format'
import { urlDeFoto } from '@/lib/imagenes'
import { conQuienSuma } from '@/lib/grupos-precio'
import {
  cantidad as enUnidad,
  cantidadLarga,
  esGranel,
  precioPorUnidad,
  textoEquivalencia,
} from '@/lib/unidades'
import {
  bloques,
  comoCadaUno,
  etiquetaCorta,
  type Cesta,
  type Escala,
  type Ficha,
  type Producto,
} from '@/lib/vidriera'
import { valorAtributo, valoresDe } from '@/lib/arbol-variantes'
import { Monograma } from '@/components/marca'
import { ContadorCantidad } from '@/components/portal/contador-cantidad'
import { CartelOferta, PrecioTachado } from '@/components/portal/precio-oferta'
import { VerPrecio, useSinPrecios } from '@/components/portal/sin-precios'
import { ConsultarIngreso } from '@/components/portal/consultar-ingreso'

/**
 * Un producto por dentro: todos sus colores, con su casillero cada uno.
 *
 * Es la pantalla que faltaba. La grilla mostraba un SKU por tarjeta, así que
 * pedir cinco colores de la misma línea era buscar cinco tarjetas sueltas entre
 * veintidós, sin ver nunca cuánto sumaban entre todas — que es justamente lo
 * que decide el precio.
 *
 * Acá se ve el total del grupo, cuánto falta para el escalón siguiente y qué
 * variantes cuentan juntas. Los bloques son los mismos que usa la base para
 * cobrar: si en la ficha hay dos bloques, es porque las cantidades de uno no le
 * bajan el precio al otro, y eso se dice con todas las letras en vez de dejar
 * que el cliente lo descubra en el total.
 */
export function FichaProducto({
  ficha,
  cesta,
  volver,
  inicial = null,
}: {
  ficha: Ficha
  cesta: Cesta
  volver: () => void
  /** El SKU con el que se abre, si se llegó a una variante en particular. */
  inicial?: string | null
}) {
  const [activa, setActiva] = useState<string>(
    ficha.variantes.some((x) => x.sku === inicial) ? (inicial as string) : ficha.portada.sku,
  )
  const v = ficha.variantes.find((x) => x.sku === activa) ?? ficha.portada
  const sinPrecios = useSinPrecios()
  const grupos = bloques(ficha)

  // La jerarquía del producto: se elige nivel por nivel (tamaño) y abajo queda
  // sólo lo que cuelga de ahí (sus colores). Dónde se está parado lo dice la
  // variante que se mira, así la foto, el precio y la lista no se contradicen.
  const selectores = ficha.niveles.slice(0, -1)
  const ultimo = ficha.niveles[ficha.niveles.length - 1]
  const hastaNivel = (n: number) =>
    ficha.variantes.filter((x) =>
      selectores
        .slice(0, n)
        .every((a) => valorAtributo(x.atributos, a) === valorAtributo(v.atributos, a)),
    )
  const aLaVista = hastaNivel(selectores.length)
  // La capacidad se elige siempre en recuadros, también cuando es lo único que
  // cambia (los Básicos de tapa negra).
  const ultimoEsCapacidad = esCapacidad(ultimo)
  const enRecuadros = ultimo && ultimoEsCapacidad ? [...selectores, ultimo] : selectores
  /** "Azul" si alcanza para distinguirla acá; si no, el nombre de siempre. */
  const etiqueta = (x: Producto) => {
    const valor = ultimo ? valorAtributo(x.atributos, ultimo) : ''
    const repetido = aLaVista.some((y) => y !== x && valorAtributo(y.atributos, ultimo ?? '') === valor)
    return valor && !repetido ? valor : etiquetaCorta(x, ficha.nombre)
  }

  // Las fotos de grupo (todos los colores juntos) van primero: es lo que se ve
  // al entrar. Al elegir una variante pasa a su foto puntual. Si se llegó a
  // una variante en particular, se abre directo en ella.
  //
  // Si el nombre de una foto dice un solo tamaño ("color 5ml"), es de ése y con
  // otro tamaño elegido no va. Las que no dicen ninguno, o dicen varios, valen
  // para todos.
  const capacidad = enRecuadros.find(esCapacidad)
  const fotosGrupo = ficha.fotosGrupo
    .filter((path) => {
      if (!capacidad) return true
      const nombra = valoresDe(ficha.variantes, capacidad).filter((x) =>
        nombraMedida(ficha.nombresFotos[path] ?? '', x),
      )
      return nombra.length !== 1 || nombra[0] === valorAtributo(v.atributos, capacidad)
    })
    .map(urlDeFoto)
    .filter((u): u is string => !!u)
  const [elegida, setFotoGrupo] = useState<string | null>(inicial ? null : (fotosGrupo[0] ?? null))
  // Al cambiar de tamaño, la portada pasa a la de ese tamaño.
  const fotoGrupo = elegida && !fotosGrupo.includes(elegida) ? (fotosGrupo[0] ?? null) : elegida
  const elegir = (sku: string) => {
    setActiva(sku)
    setFotoGrupo(null)
  }
  /** Pararse en una opción de un nivel: la usan los recuadros y el selector de abajo. */
  const elegirOpcion = (a: string, x: string, suyas: Producto[]) => {
    // Es la variante misma: se muestra su foto.
    if (!selectores.includes(a)) return elegir(suyas[0].sku)
    if (valorAtributo(v.atributos, a) === x) return
    // Si se puede, el mismo color en el otro tamaño.
    const mismo = suyas.find(
      (y) =>
        y.hay_stock &&
        !!ultimo &&
        valorAtributo(y.atributos, ultimo) === valorAtributo(v.atributos, ultimo),
    )
    setActiva((mismo ?? suyas.find((y) => y.hay_stock) ?? suyas[0]).sku)
  }
  // Sin foto propia (ni vieja del producto), la variante se muestra con la de
  // grupo de su subcategoría antes que con un cuadro vacío.
  const foto = fotoGrupo ?? urlDeFoto(v.foto) ?? fotosGrupo[0] ?? null
  const enPaquetes = (v.presentaciones ?? []).length > 0
  const pres = cesta.presentacionDe(v)
  const minimo = cesta.minimoDe(v)
  const visto = cesta.visible(v)

  return (
    // El SKU que se está mirando queda anotado en el nodo: es lo que cambian
    // las miniaturas, y sin esto no hay forma de comprobar desde afuera que
    // cambió —la foto y el precio pueden coincidir entre dos variantes—.
    <div data-mirando={v.sku} className="space-y-8">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={volver}
          className="text-sm text-tinta-suave underline decoration-arena underline-offset-4 transition hover:text-tinta hover:decoration-oro"
        >
          ← Volver al catálogo
        </button>
        {ficha.ruta && (
          <span className="text-xs text-tinta-suave/70">{ficha.ruta}</span>
        )}
      </div>

      {/* ------------------------------------------------------- la cabecera - */}
      <div className="grid gap-6 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div>
          <div className="aspect-square overflow-hidden rounded-xl border border-arena bg-crema-suave">
            {foto ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={foto}
                alt={v.nombre_corto ?? ficha.nombre}
                className="h-full w-full bg-white object-contain"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Monograma size={72} className="opacity-25" />
              </div>
            )}
          </div>

          {/* Con más de una foto de portada se pasan con los puntos de abajo. Al elegir una variante desaparecen. */}
          {fotoGrupo && fotosGrupo.length > 1 && (
            <div className="mt-1 flex justify-center">
              {fotosGrupo.map((u, i) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setFotoGrupo(u)}
                  aria-pressed={fotoGrupo === u}
                  aria-label={`Foto ${i + 1} de ${fotosGrupo.length}`}
                  className="p-2"
                >
                  <span
                    className={[
                      'block h-2 w-2 rounded-full transition',
                      fotoGrupo === u ? 'bg-tinta' : 'bg-tinta/30',
                    ].join(' ')}
                  />
                </button>
              ))}
            </div>
          )}

          {/* Las miniaturas son el "pasar de una variante a otra": se toca una
              y cambia la foto, el precio y los escalones, sin recargar nada y
              sin perder de vista los casilleros de abajo. Sólo variantes: la
              foto de portada acá se leía como un color más. Si lo que cambia
              es la capacidad, se elige en los recuadros y no se repite. */}
          {aLaVista.length > 1 && !ultimoEsCapacidad && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {aLaVista.map((x) => {
                const mini = urlDeFoto(x.foto)
                const puestas = cesta.carrito[x.sku]?.paquetes ?? 0
                const corta = etiqueta(x)
                const marco = [
                  'relative block overflow-hidden rounded-lg border transition',
                  x.sku === activa && !fotoGrupo
                    ? 'border-oro ring-1 ring-oro'
                    : 'border-arena hover:border-oro-claro',
                  x.hay_stock ? '' : 'opacity-60',
                ].join(' ')

                return (
                  <li key={x.sku}>
                    {/* Sin foto, un cuadrado de 56 px con el nombre adentro
                        muestra dos letras y media. La pastilla de texto dice
                        lo mismo y se lee, que es todo lo que hace falta para
                        elegir. */}
                    <button
                      type="button"
                      data-mini={x.sku}
                      onClick={() => elegir(x.sku)}
                      aria-pressed={x.sku === activa}
                      title={x.nombre_corto ?? x.sku}
                      className={
                        mini
                          ? `${marco} h-14 w-14 bg-crema-suave`
                          : `${marco} px-3 py-1.5 text-xs ${
                              x.sku === activa
                                ? 'bg-oro-palido text-oro-oscuro'
                                : 'bg-crema-hueso text-tinta-suave'
                            }`
                      }
                    >
                      {mini ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={mini}
                          alt={corta}
                          loading="lazy"
                          className="h-full w-full bg-white object-contain"
                        />
                      ) : (
                        <span>
                          {corta}
                          {puestas > 0 && (
                            <span className="ml-1.5 rounded-full bg-tinta px-1.5 text-[10px] text-crema-hueso tabular-nums">
                              {numero(puestas)}
                            </span>
                          )}
                        </span>
                      )}
                      {mini && puestas > 0 && (
                        <span className="absolute inset-x-0 bottom-0 bg-tinta/85 text-center text-[10px] font-medium text-crema-hueso tabular-nums">
                          {numero(puestas)}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <h2 className="titulo text-2xl text-tinta">{ficha.nombre}</h2>
            <p className="mt-0.5 text-sm text-tinta-suave">
              {[...selectores.map((a) => valorAtributo(v.atributos, a)), etiqueta(v)]
                .filter(Boolean)
                .join(' · ')}
              <span className="ml-2 text-[11px] uppercase tracking-wider text-tinta-suave/70">
                {v.sku}
              </span>
            </p>
          </div>

          {/* Lo general arriba; lo de la opción elegida, abajo de los recuadros. */}
          {[v.descripciones?.categoria, ficha.descripcion].map(
            (t, i) =>
              t && (
                <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-tinta-suave">
                  {t}
                </p>
              ),
          )}

          {enRecuadros.map((a, i) => {
            const opciones = hastaNivel(i)
            const valores = valoresDe(opciones, a)
            return (
              <div key={a} role="group" aria-label={a} className="py-1">
                <p className="mb-2 text-xs font-medium text-tinta-suave first-letter:uppercase">{a}</p>
                <div className="flex flex-wrap gap-2.5">
                  {valores.map((x) => {
                    const suyas = opciones.filter((y) => valorAtributo(y.atributos, a) === x)
                    return (
                      <Recuadro
                        key={x}
                        valor={x}
                        suyas={suyas}
                        cesta={cesta}
                        activo={valorAtributo(v.atributos, a) === x}
                        elegir={() => elegirOpcion(a, x, suyas)}
                      />
                    )
                  })}
                </div>
              </div>
            )
          })}

          {(v.descripciones?.puntuales ?? []).length > 0 && (
            <div data-descripcion aria-live="polite" className="space-y-1.5 border-l-2 border-oro pl-3">
              {v.descripciones?.puntuales.map((t, i) => (
                <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-tinta">
                  {t}
                </p>
              ))}
            </div>
          )}

          <div>
            {v.oferta && (
              <p className="mb-1.5">
                <CartelOferta oferta={v.oferta} />
              </p>
            )}
            {sinPrecios ? (
              <p className="mb-1">
                <VerPrecio className="text-base" />
              </p>
            ) : (
            <p className="text-2xl font-semibold tabular-nums text-tinta">
              {!enPaquetes && <PrecioTachado visto={visto} unidad={v.unidad} />}
              {enPaquetes
                ? pesos(Number(pres?.precio ?? 0))
                : /* Con el carrito vacío se muestra el precio del mínimo, que
                     es lo que va a pagar quien pida lo menos posible. Mostrar
                     el de una unidad sería anunciar un precio que nadie puede
                     conseguir. */
                  precioPorUnidad(visto.precio, v.unidad)}
              {!enPaquetes && (
                <span className="ml-1 text-sm font-normal text-tinta-suave">
                  {esGranel(v.unidad) ? `el ${v.unidad === 'gramo' ? 'gramo' : 'ml'}` : 'c/u'}
                </span>
              )}
            </p>
            )}
            {!enPaquetes && minimo > 1 && (
              <p className="text-xs text-tinta-suave">
                se vende desde {cantidadLarga(minimo, v.unidad)}
              </p>
            )}
            {textoEquivalencia(minimo, v.peso_gr, v.unidad) && (
              <p className="text-xs text-tinta-suave/80">
                {textoEquivalencia(minimo, v.peso_gr, v.unidad)}
              </p>
            )}
          </div>

          <Escalones p={v} cesta={cesta} />

          <p
            className={[
              'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium',
              v.hay_stock ? 'bg-oro-palido text-oro-oscuro' : 'bg-crema-suave text-tinta-suave',
            ].join(' ')}
          >
            {v.hay_stock ? 'hay stock' : 'sin stock'}
          </p>
        </div>
      </div>

      {/* ------------------------------------------------- elegir cantidades - */}
      <div className="space-y-5">
        <h3 className="titulo text-lg text-tinta">
          {ficha.variantes.length > 1
            ? `Elegí cuántos de ${comoCadaUno(ficha)}`
            : 'Cuántos llevás'}
        </h3>

        {/* Los mismos niveles de los recuadros, en chico: para cargar cantidades
            de varios tamaños sin tener que volver a subir. */}
        {selectores.map((a, i) => {
          const opciones = hastaNivel(i)
          const valores = valoresDe(opciones, a)
          if (valores.length < 2) return null
          return (
            <div key={a} role="group" aria-label={`${a}, junto a las cantidades`} className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs text-tinta-suave first-letter:uppercase">{a}</span>
              {valores.map((x) => {
                const suyas = opciones.filter((y) => valorAtributo(y.atributos, a) === x)
                const activo = valorAtributo(v.atributos, a) === x
                const puestas = suyas.filter((y) => (cesta.carrito[y.sku]?.paquetes ?? 0) > 0).length
                return (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => elegirOpcion(a, x, suyas)}
                    className={[
                      'rounded-lg border px-3 py-1 text-sm tabular-nums transition',
                      activo
                        ? 'border-oro bg-oro-palido/60 font-medium text-tinta ring-1 ring-oro'
                        : 'border-arena bg-crema-hueso text-tinta-suave hover:border-oro-claro hover:text-tinta',
                    ].join(' ')}
                  >
                    {x || 'Otros'}
                    {puestas > 0 && (
                      <span
                        title={`${numero(puestas)} en el carrito`}
                        className="ml-1.5 rounded-full bg-tinta px-1.5 text-[10px] text-crema-hueso"
                      >
                        {numero(puestas)}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}

        {grupos.map((g) => {
          const primera = g.variantes[0]
          const total = cesta.delGrupo(primera)
          const enVista = g.variantes.filter((x) => aLaVista.includes(x))
          if (enVista.length === 0) return null
          // Con el precio de lo que se está mirando: cada tamaño tiene el suyo.
          const guia = enVista.includes(v) ? v : enVista[0]
          // Si algunas están en promoción y otras no, cuentan aparte para el
          // precio: el aviso baja a cada renglón.
          const juntas = new Set(g.variantes.map(conQuienSuma)).size === 1
          // En promoción suman entre sí aunque su línea no sume.
          const suman = juntas && (g.agrupa || !!primera.oferta)
          const cerca = suman ? cesta.proximo(guia) : null
          const minGrupo = Math.max(...g.variantes.map((x) => cesta.minimoDe(x)))
          const falta = g.agrupa && total > 0 && total < minGrupo ? minGrupo - total : 0

          return (
            <section
              key={g.clave}
              data-grupo={g.clave}
              className="overflow-hidden rounded-xl border border-arena"
            >
              <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-arena bg-crema-suave px-3 py-2">
                <h4 className="text-sm font-medium text-tinta">
                  {[g.nombre, ...selectores.map((a) => valorAtributo(v.atributos, a))]
                    .filter(Boolean)
                    .join(' · ')}
                </h4>
                {g.agrupa && g.variantes.length > 1 ? (
                  <span className="text-xs text-tinta-suave">
                    las cantidades se suman entre sí
                    {selectores.length > 0 && `, también cambiando de ${selectores.join(' o de ').toLowerCase()}`} ·
                    al menos{' '}
                    {numero(Math.min(...g.variantes.map((x) => cesta.minimoVariante(x))))} de
                    cada una
                    {!juntas && ' · para el precio, las que están en promoción cuentan aparte'}
                  </span>
                ) : (
                  !g.agrupa &&
                  !suman && (
                    <span className="text-xs text-tinta-suave">
                      cada uno cuenta por separado
                    </span>
                  )
                )}
                {g.agrupa && total > 0 && (
                  <span className="ml-auto text-xs tabular-nums text-tinta">
                    {enUnidad(total, primera.unidad)} en total
                  </span>
                )}
              </header>

              {(cerca || falta > 0) && (
                <p
                  role="status"
                  className={[
                    'px-3 py-1.5 text-xs',
                    falta > 0
                      ? 'bg-red-50 text-red-800'
                      : 'bg-oro-palido/60 text-oro-oscuro',
                  ].join(' ')}
                >
                  {falta > 0
                    ? `Faltan ${enUnidad(falta, primera.unidad)} para el mínimo` +
                      (g.variantes.length > 1
                        ? ': las podés repartir entre estas variantes.'
                        : '.')
                    : `Con ${enUnidad(cerca!.faltan, primera.unidad)} más te queda a ${precioPorUnidad(
                        cerca!.precio,
                        primera.unidad,
                      )}` +
                      (g.variantes.length > 1
                        ? ', y las podés repartir entre estas variantes.'
                        : '.')}
                </p>
              )}

              <ul className="divide-y divide-arena">
                {enVista.map((x) => (
                  <Renglon
                    key={x.sku}
                    p={x}
                    nombre={etiqueta(x)}
                    // De qué es: la línea y, si se eligió arriba, el tamaño.
                    descripcion={[ficha.nombre, ...selectores.map((a) => valorAtributo(x.atributos, a))]
                      .filter(Boolean)
                      .join(' · ')}
                    cesta={cesta}
                    // Cuando el bloque no suma, el aviso del escalón no puede
                    // ir en el encabezado —cada color tiene el suyo—, así que
                    // baja al renglón.
                    solo={!suman}
                    activa={x.sku === activa}
                    mirar={() => elegir(x.sku)}
                  />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** Si un texto nombra una medida: "color 5ml" nombra "5 ml", pero no "15 ml". */
function nombraMedida(texto: string, medida: string): boolean {
  const junto = (t: string) => t.toLowerCase().replace(/\s+/g, '')
  const m = junto(medida)
  if (!m) return false
  const t = junto(texto)
  for (let i = t.indexOf(m); i >= 0; i = t.indexOf(m, i + 1)) {
    if (!/[\d.,]/.test(t[i - 1] ?? '')) return true
  }
  return false
}

const esCapacidad = (atributo: string | undefined) => atributo?.trim().toLowerCase() === 'capacidad'

/**
 * Una opción de un nivel —10x15cm, 5 ml, Facetado— para elegir de un vistazo:
 * el valor y desde cuánto sale.
 */
function Recuadro({
  valor,
  suyas,
  cesta,
  activo,
  elegir,
}: {
  valor: string
  /** Las variantes que cuelgan de esta opción. */
  suyas: Producto[]
  cesta: Cesta
  activo: boolean
  elegir: () => void
}) {
  const sinPrecios = useSinPrecios()
  const hay = suyas.some((y) => y.hay_stock)
  // Cuántas de acá ya están en el carrito, para no perderlas al cambiar.
  const puestas = suyas.filter((y) => (cesta.carrito[y.sku]?.paquetes ?? 0) > 0).length
  // El mismo precio que se ve al elegirla: el de lo que ya suma el grupo o, con
  // el carrito vacío, el del mínimo.
  const precios = suyas
    .filter((y) => (y.presentaciones ?? []).length === 0)
    .map((y) => cesta.visible(y).precio)
  const barato = Math.min(...precios)

  return (
    <button
      type="button"
      data-nivel={valor}
      aria-pressed={activo}
      onClick={elegir}
      className={[
        'relative flex min-w-24 flex-col items-center gap-1 rounded-xl border px-3 py-2.5 transition',
        activo
          ? 'border-oro bg-oro-palido/60 ring-1 ring-oro'
          : 'border-arena bg-crema-hueso hover:border-oro-claro',
      ].join(' ')}
    >
      <span className={`text-base font-semibold tabular-nums ${hay ? 'text-tinta' : 'text-tinta-suave'}`}>
        {valor || 'Otros'}
      </span>
      {precios.length > 0 && !sinPrecios && (
        <span className="text-[11px] tabular-nums text-tinta-suave">
          {Math.max(...precios) > barato && 'desde '}
          {precioPorUnidad(barato, suyas[0].unidad)}
        </span>
      )}
      {!hay && <span className="text-[11px] text-tinta-suave">sin stock</span>}
      {puestas > 0 && (
        <span
          title={`${numero(puestas)} en el carrito`}
          className="absolute -right-1.5 -top-1.5 rounded-full bg-tinta px-1.5 text-[11px] font-medium text-crema-hueso tabular-nums"
        >
          {numero(puestas)}
        </span>
      )}
    </button>
  )
}

/** Los escalones de precio, marcando el que se está pagando. */
function Escalones({ p, cesta }: { p: Producto; cesta: Cesta }) {
  const sinPrecios = useSinPrecios()
  if (sinPrecios || (p.presentaciones ?? []).length > 0) return null
  const { enOferta } = cesta.visible(p)
  // Los de lista se marcan sólo si son los que se están pagando.
  const paraLista = enOferta ? 0 : p.oferta ? cesta.delGrupo(p) : cesta.cuentaPara(p)

  return (
    <div className="space-y-1.5">
      {p.oferta && (
        <div>
          <p className="mb-1 text-xs font-medium text-red-700">Precios en promoción</p>
          <Tramos
            escalas={p.oferta.escalas}
            unidad={p.unidad}
            enGrupo={enOferta ? cesta.cuentaPara(p) : 0}
          />
          <p className="mt-1 text-[11px] text-tinta-suave">
            Suma con los productos de esta promoción; no cuenta para el escalón de precio de los
            demás.
          </p>
        </div>
      )}
      {(p.escalas ?? []).length > 1 && (
        <div>
          {p.oferta && <p className="mb-1 text-xs text-tinta-suave">Precios de lista</p>}
          <Tramos escalas={p.escalas ?? []} unidad={p.unidad} enGrupo={paraLista} />
        </div>
      )}
    </div>
  )
}

function Tramos({
  escalas,
  unidad,
  enGrupo,
}: {
  escalas: Escala[]
  unidad: Producto['unidad']
  enGrupo: number
}) {
  const granel = esGranel(unidad)
  return (
    <ul className="flex flex-wrap gap-1.5">
      {escalas.map((e) => {
        // Se marca contra lo que suma el GRUPO, no este renglón: si no, con 30
        // dorados y 20 plateados se resaltaría el escalón de 10 mientras la
        // base cobra el de 50.
        const activa =
          enGrupo >= Number(e.desde) && (e.hasta === null || enGrupo <= Number(e.hasta))
        return (
          <li
            key={String(e.desde)}
            className={[
              'rounded border px-2 py-0.5 text-xs tabular-nums transition',
              activa
                ? 'border-oro bg-oro-palido text-oro-oscuro'
                : 'border-arena text-tinta-suave',
            ].join(' ')}
          >
            {granel ? enUnidad(Number(e.desde), unidad) : numero(Number(e.desde))}+{' '}
            {precioPorUnidad(Number(e.precio), unidad)}
          </li>
        )
      })}
    </ul>
  )
}

/** Un color con su casillero. */
function Renglon({
  p,
  nombre,
  descripcion,
  cesta,
  solo,
  activa,
  mirar,
}: {
  p: Producto
  /** Lo que la distingue de las otras de la lista: el color. */
  nombre: string
  /** De qué producto y línea es, para que el renglón se entienda solo. */
  descripcion: string
  cesta: Cesta
  /** Si esta variante llega sola al escalón, sin sumar con sus hermanas. */
  solo: boolean
  activa: boolean
  mirar: () => void
}) {
  const sinPrecios = useSinPrecios()
  const enCarrito = cesta.carrito[p.sku]?.paquetes ?? 0
  const paquetes = p.presentaciones ?? []
  const enPaquetes = paquetes.length > 0
  const pres = cesta.presentacionDe(p)
  const foto = urlDeFoto(p.foto)
  const visto = cesta.visible(p)
  const precio = enPaquetes ? Number(pres?.precio ?? 0) : visto.precio
  const subtotal = precio * enCarrito
  const cerca = enPaquetes ? null : cesta.proximo(p)

  return (
    <li
      data-sku={p.sku}
      className={[
        'flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 transition',
        activa ? 'bg-oro-palido/30' : '',
        p.hay_stock ? '' : 'opacity-75',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={mirar}
        aria-label={`Ver ${p.nombre_corto ?? p.sku}`}
        className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-arena bg-crema-suave"
      >
        {foto ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={foto}
            alt=""
            loading="lazy"
            className="h-full w-full bg-white object-contain"
          />
        ) : (
          <Monograma size={22} className="mx-auto opacity-25" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={mirar}
          className="block text-left text-sm font-medium text-tinta hover:underline hover:decoration-oro hover:underline-offset-4"
        >
          {nombre}
        </button>
        {/* Sin el SKU: es un código interno, al cliente no le dice nada. */}
        <p className="text-xs text-tinta-suave">
          {descripcion !== nombre && descripcion}
          {!p.hay_stock && (
            <span className="ml-2 whitespace-nowrap rounded-full bg-crema-suave px-2 text-[11px]">
              sin stock
            </span>
          )}
        </p>
        {solo && cerca && (
          <p className="mt-0.5 text-[11px] text-oro-oscuro">
            con {enUnidad(cerca.faltan, p.unidad)} más te queda a{' '}
            {precioPorUnidad(cerca.precio, p.unidad)}
          </p>
        )}
      </div>

      {!sinPrecios && (
        <p className="w-24 text-right text-sm tabular-nums text-tinta">
          {!enPaquetes && <PrecioTachado visto={visto} unidad={p.unidad} />}
          {enPaquetes ? pesos(precio) : precioPorUnidad(precio, p.unidad)}
        </p>
      )}

      <div className="w-36">
        {enPaquetes && paquetes.length > 1 && p.hay_stock && (
          <div className="mb-1 flex flex-wrap gap-1">
            {paquetes.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={pres?.id === x.id}
                onClick={() => cesta.poner(p.sku, enCarrito || 1, x.id)}
                className={[
                  'rounded border px-1.5 py-0.5 text-[10px] tabular-nums transition',
                  pres?.id === x.id
                    ? 'border-oro bg-oro-palido text-oro-oscuro'
                    : 'border-arena text-tinta-suave hover:border-oro-claro',
                ].join(' ')}
              >
                {enUnidad(Number(x.contenido), p.unidad)}
              </button>
            ))}
          </div>
        )}

        {!p.hay_stock ? (
          // Sin stock no se pide: se pregunta cuándo entra.
          <ConsultarIngreso
            nombre={p.nombre_corto ?? `${p.producto} ${nombre}`}
            sku={p.sku}
            className="rounded-lg px-2 py-1.5 text-xs"
          />
        ) : enCarrito === 0 ? (
          <button
            type="button"
            onClick={() => cesta.poner(p.sku, enPaquetes ? 1 : cesta.minimoVariante(p), pres?.id ?? null)}
            className="w-full rounded-lg border border-tinta px-3 py-1.5 text-sm font-medium text-tinta transition hover:bg-tinta hover:text-crema-hueso"
          >
            Agregar
            {!enPaquetes && cesta.minimoVariante(p) > 1 && (
              <span className="ml-1 font-normal opacity-70">
                {enUnidad(cesta.minimoVariante(p), p.unidad)}
              </span>
            )}
          </button>
        ) : (
          <ContadorCantidad p={p} cesta={cesta} etiqueta={p.nombre_corto ?? p.sku} />
        )}
      </div>

      {!sinPrecios && (
        <p className="w-24 text-right text-sm tabular-nums text-tinta-suave">
          {enCarrito > 0 ? pesos(subtotal) : ''}
        </p>
      )}
    </li>
  )
}
