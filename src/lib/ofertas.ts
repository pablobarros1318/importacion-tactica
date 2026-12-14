/**
 * Las ofertas, combos y promociones de la tienda.
 *
 * Cada renglón es un SKU de los que ya se venden. Si hay al menos uno, la
 * tienda suma la fila "Ofertas y combos" (entre las líneas y las novedades) y
 * el menú de arriba un rubro "Ofertas". La tarjeta del producto lleva su
 * etiqueta en todo el catálogo, no sólo en esa fila.
 *
 * El PRECIO lo pone la base, como siempre: para hacer una oferta se baja el
 * precio del producto en el panel y se lo agrega acá. Un combo es un producto
 * armado (con su receta) que se carga en el panel como cualquier otro y se
 * anota acá para que se destaque.
 *
 * - `etiqueta`: lo que dice el cartelito rojo sobre la foto. "Oferta",
 *   "Combo", "2x1", "−20%"… Sin etiqueta, dice "Oferta".
 * - `antes`: el precio por unidad de antes, para mostrarlo tachado al lado
 *   del de ahora. Sólo se muestra si es MÁS ALTO que el precio actual: si la
 *   oferta termina y el precio vuelve a subir, el tachado desaparece solo.
 *
 * El orden de la lista es el orden de la fila. Para sacar una oferta se borra
 * (o se comenta) su renglón. Un SKU que no existe o no está publicado se
 * ignora sin romper nada.
 */

export type Oferta = {
  sku: string
  etiqueta?: string
  antes?: number
}

export const OFERTAS: Oferta[] = [
  // { sku: 'DEC-10-NEG', etiqueta: 'Oferta', antes: 950 },
  // { sku: 'KIT-INICIO', etiqueta: 'Combo' },
]
