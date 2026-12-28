'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  cambiarCarrito,
  cambiarPromos,
  carritoDelServidor,
  leerCarrito,
  leerPromos,
  promosDelServidor,
  suscribirCarrito,
  suscribirPromos,
} from '@/lib/carrito'
import {
  eleccionValida,
  verPromocion,
  type EleccionPromo,
  type Promocion,
  type PromoVista,
} from '@/lib/promociones'
import { numero } from '@/lib/format'
import {
  cantidadQueCuenta,
  contar,
  faltaParaElMinimo,
  grupoDe,
  minimoDeVariante,
  precioEnPedido,
  precioSolo,
  proximoEnPedido,
  subirASalto,
} from '@/lib/grupos-precio'
import { cantidadLarga, esGranel, normalizar } from '@/lib/unidades'
import type { Categoria, Cesta, Presentacion, Producto } from '@/lib/vidriera'

/** Lo que hay guardado en el carrito, al día. Vacío hasta que hidrata. */
export function useCarritoGuardado() {
  return useSyncExternalStore(suscribirCarrito, leerCarrito, carritoDelServidor)
}

/** Las promociones del carrito, al día. Vacías hasta que hidrata. */
export function usePromosGuardadas() {
  return useSyncExternalStore(suscribirPromos, leerPromos, promosDelServidor)
}

/** Un renglón de promoción del carrito, con su precio. */
export type LineaPromo = {
  vista: PromoVista
  eleccion: EleccionPromo
  subtotal: number
}

/** Poner, cambiar o sacar (null) una promoción del carrito. */
export function ponerPromo(id: number, e: EleccionPromo | null) {
  cambiarPromos((c) => {
    const resto = { ...c }
    if (!e || e.veces < 1) delete resto[String(id)]
    else resto[String(id)] = e
    return resto
  })
}

/**
 * El carrito con precios: lo usan el catálogo y la página del carrito, así los
 * dos muestran el mismo número con la misma cuenta.
 *
 * Los precios que salen de acá son informativos: el que vale es el que calcula
 * la base al crear el pedido.
 */
export function useCesta(
  productos: Producto[],
  categorias: Categoria[],
  /**
   * Las promociones vigentes. Sin pasarlas, las del carrito no se revisan (y
   * tampoco se cuentan): sólo las pantallas que las conocen las muestran.
   */
  promociones?: Promocion[],
) {
  const carrito = useCarritoGuardado()
  const promosGuardadas = usePromosGuardadas()
  // Lo que el usuario tiene tecleado en cada casillero, sin interpretar. Sin
  // esto, escribir "250," se reformatea a "250" y la coma desaparece justo
  // antes de los decimales.
  const [crudos, setCrudos] = useState<Record<string, string>>({})

  // Lo que se guardó hace días puede ya no estar publicado, o haberse quedado
  // sin stock: lo que falta no se pide. Se saca: si no, el numerito del
  // encabezado contaría algo que el carrito no muestra, o el pedido llevaría
  // algo que no se puede entregar.
  useEffect(() => {
    if (productos.length === 0) return
    const hay = new Set(productos.filter((p) => p.hay_stock).map((p) => p.sku))
    if (Object.keys(carrito).every((sku) => hay.has(sku))) return
    cambiarCarrito((c) => Object.fromEntries(Object.entries(c).filter(([sku]) => hay.has(sku))))
  }, [carrito, productos])

  // Las promociones, cruzadas con la vidriera.
  const vistas = useMemo(
    () => new Map((promociones ?? []).map((p) => [String(p.id), verPromocion(p, productos)])),
    [promociones, productos],
  )

  // Una promo que se apagó, o cuya elección ya no cierra (algo se quedó sin
  // stock, cambió lo que trae), sale del carrito: la base la rechazaría.
  useEffect(() => {
    if (!promociones || productos.length === 0) return
    const malas = Object.entries(promosGuardadas)
      .filter(([id, e]) => {
        const v = vistas.get(id)
        return !v || !eleccionValida(v, e)
      })
      .map(([id]) => id)
    if (malas.length === 0) return
    cambiarPromos((c) => Object.fromEntries(Object.entries(c).filter(([id]) => !malas.includes(id))))
  }, [promosGuardadas, vistas, promociones, productos])

  const lineasPromo: LineaPromo[] = useMemo(
    () =>
      Object.entries(promosGuardadas)
        .map(([id, e]) => {
          const vista = vistas.get(id)
          return vista ? { vista, eleccion: e, subtotal: vista.promo.precio * e.veces } : null
        })
        .filter((x): x is LineaPromo => x !== null),
    [promosGuardadas, vistas],
  )

  /**
   * Un renglón del carrito son SIEMPRE paquetes: para lo que se cuenta de a
   * uno, el "paquete" es la unidad y la presentación va en nulo. Así hay una
   * sola forma de contar en vez de dos caminos paralelos.
   */
  const poner = (sku: string, paquetes: number, presentacionId?: number | null) =>
    cambiarCarrito((c) => {
      // Sin stock no entra al carrito, venga de donde venga el pedido.
      const sinStock = productos.find((x) => x.sku === sku)?.hay_stock === false
      const n = sinStock ? 0 : Math.max(0, Math.floor(paquetes))
      const pres = presentacionId !== undefined ? presentacionId : (c[sku]?.presentacionId ?? null)
      if (!n) {
        const resto = { ...c }
        delete resto[sku]
        return resto
      }
      return { ...c, [sku]: { paquetes: n, presentacionId: pres } }
    })

  const escribir = (sku: string, texto: string | null) =>
    setCrudos((c) => {
      if (texto === null) {
        const r = { ...c }
        delete r[sku]
        return r
      }
      return { ...c, [sku]: texto }
    })

  /** El paquete elegido de un producto, o el más chico si todavía no eligió. */
  const presentacionDe = (p: Producto): Presentacion | null => {
    const lista = p.presentaciones ?? []
    if (lista.length === 0) return null
    const elegido = carrito[p.sku]?.presentacionId
    return lista.find((x) => x.id === elegido) ?? lista[0]
  }

  // El mínimo sale del escalón de precio más bajo: si el producto se vende de a
  // 50, no tiene sentido dejar cargar 3 y que el pedido se caiga al confirmarlo.
  // Y si va de a saltos, el mínimo es el primer salto que lo alcanza.
  const saltoDe = (p: Producto) => p.salto_cantidad ?? 1
  const minimoDe = (p: Producto) =>
    subirASalto(
      Math.max(esGranel(p.unidad) ? 0.001 : 1, normalizar(Number(p.minimo_compra ?? 1), p.unidad)),
      saltoDe(p),
    )

  // Dentro de una línea se combinan, pero de cada variante van al menos 10.
  const minimoVariante = (p: Producto) =>
    subirASalto(minimoDeVariante(p, minimoDe(p)), saltoDe(p))

  /** Los renglones que participan del escalón: los paquetes tienen precio propio. */
  const sueltos = useMemo(
    () =>
      Object.entries(carrito)
        .filter(([sku]) => {
          const p = productos.find((x) => x.sku === sku)
          return p != null && (p.presentaciones ?? []).length === 0
        })
        .map(([sku, r]) => ({ sku, cantidad: r.paquetes })),
    [carrito, productos],
  )

  /**
   * Cuántas unidades hay de cada grupo en el carrito.
   *
   * El escalón no lo decide el renglón sino el grupo entero: 3 de un color y 5
   * de otro son 8 del mismo decant de 5 ml. Quién va con quién lo dice la base
   * en `grupo_precio`, que ya viene resuelto en cada renglón de la vidriera.
   *
   * Lo que está en oferta se cuenta aparte: ver `contar`.
   */
  const cuenta = useMemo(
    () => contar(sueltos, productos),
    [sueltos, productos],
  )

  const delGrupo = (p: Producto) => cuenta.linea.get(grupoDe(p)) ?? 0
  const cuentaPara = (p: Producto) => cantidadQueCuenta(p, cuenta)
  const precioDe = (p: Producto) => precioEnPedido(p, cuenta).precio
  const visible = (p: Producto) =>
    cuentaPara(p) > 0 ? precioEnPedido(p, cuenta) : precioSolo(p, minimoDe(p))
  // "Con 5 más" no sirve si va de a 10: se dice lo que de verdad puede sumar.
  const proximo = (p: Producto) => {
    const x = proximoEnPedido(p, cuenta)
    return x && { ...x, faltan: subirASalto(x.faltan, saltoDe(p)) }
  }

  const cesta: Cesta = {
    carrito,
    crudos,
    escribir,
    poner,
    delGrupo,
    precioDe,
    visible,
    cuentaPara,
    proximo,
    presentacionDe,
    saltoDe,
    minimoDe,
    minimoVariante,
  }

  const lineas = useMemo(
    () =>
      Object.entries(carrito)
        .map(([sku, r]) => {
          const p = productos.find((x) => x.sku === sku)
          if (!p) return null

          const lista = p.presentaciones ?? []
          if (lista.length > 0) {
            const pres = lista.find((x) => x.id === r.presentacionId) ?? lista[0]
            // El precio del paquete es fijo: no sale de multiplicar nada.
            return {
              p,
              pres,
              paquetes: r.paquetes,
              cantidad: r.paquetes * Number(pres.contenido),
              precio: Number(pres.precio),
              visto: null,
              subtotal: r.paquetes * Number(pres.precio),
            }
          }

          // Se calcula acá adentro y no con `precioDe` para que la dependencia
          // de `cuenta` quede a la vista: si no, el memo se quedaría con
          // precios viejos cuando cambia otro renglón del mismo grupo.
          const visto = precioEnPedido(p, cuenta)
          const precio = visto.precio
          return {
            p,
            pres: null,
            paquetes: r.paquetes,
            cantidad: r.paquetes,
            precio,
            visto,
            subtotal: precio * r.paquetes,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [carrito, productos, cuenta],
  )

  const total =
    lineas.reduce((a, l) => a + l.subtotal, 0) + lineasPromo.reduce((a, l) => a + l.subtotal, 0)
  const renglones = lineas.length + lineasPromo.length

  // Sumar cantidades sólo tiene sentido si todas están en la misma unidad:
  // "500" mezclando gramos con frascos no significa nada. Cuando el carrito
  // mezcla, se cuentan renglones en vez de piezas.
  const unidadComun =
    lineas.length > 0 &&
    lineasPromo.length === 0 &&
    lineas.every((l) => l.p.unidad === lineas[0].p.unidad) &&
    lineas.every((l) => !l.pres)
      ? lineas[0].p.unidad
      : null
  const sumaCantidades = lineas.reduce((a, l) => a + l.cantidad, 0)
  const resumenCantidad = unidadComun
    ? cantidadLarga(sumaCantidades, unidadComun)
    : `${numero(renglones)} ${renglones === 1 ? 'producto' : 'productos'}`

  // Lo que no llega al mínimo. Se cuenta por GRUPO: con 3 azules y 5 negros
  // faltan 42 para 50, no 47 de cada color. La base lo rechaza igual, pero
  // avisar antes evita que el cliente arme todo y se entere al confirmarlo.
  const cortos = useMemo(() => {
    const nombre = (sku: string) => {
      const p = productos.find((x) => x.sku === sku)
      if (!p) return sku
      if ((p.hermanas_de_grupo ?? 1) <= 1) return p.nombre_corto ?? p.producto
      // El grupo es la línea entera (`cat:<id>`), no la subcategoría de la
      // variante: el aviso nombra lo que de verdad suma junto.
      const linea = /^cat:(\d+)$/.exec(grupoDe(p))?.[1]
      return categorias.find((c) => c.id === Number(linea))?.nombre ?? p.categoria
    }
    const delGrupoCorto = faltaParaElMinimo(sueltos, productos).map(
      (f) =>
        `${nombre(f.nombreSku)}: faltan ${numero(f.falta)} para el mínimo de ${numero(f.minimo)}`,
    )
    // Y cada variante por separado: sumar 50 en la línea no alcanza si una
    // de ellas va con menos de lo que pide su línea.
    const porVariante = sueltos.flatMap(({ sku, cantidad }) => {
      const p = productos.find((x) => x.sku === sku)
      if (!p || cantidad <= 0) return []
      const m = minimoDeVariante(p, Math.max(1, Number(p.minimo_compra ?? 1)))
      return cantidad < m
        ? [`${p.nombre_corto ?? p.sku}: van al menos ${numero(m)} de cada una`]
        : []
    })
    // Lo que no cae en un salto: un carrito de antes de que se configurara.
    const fueraDeSalto = sueltos.flatMap(({ sku, cantidad }) => {
      const p = productos.find((x) => x.sku === sku)
      const s = p?.salto_cantidad ?? 1
      if (!p || cantidad <= 0 || cantidad % s === 0) return []
      const abajo = Math.floor(cantidad / s) * s
      return [
        `${p.nombre_corto ?? p.sku}: se pide de a ${numero(s)}. Poné ${
          abajo > 0 ? `${numero(abajo)} o ` : ''
        }${numero(abajo + s)}`,
      ]
    })
    return [...delGrupoCorto, ...porVariante, ...fueraDeSalto]
  }, [sueltos, productos, categorias])

  return { cesta, lineas, lineasPromo, renglones, total, resumenCantidad, cortos }
}
