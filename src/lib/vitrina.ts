/**
 * Los envases que desfilan en la vitrina de la portada.
 *
 * Tienen que ser PNG o WEBP con FONDO TRANSPARENTE: la portada es oscura y una
 * foto con fondo blanco se vería como un recuadro. (Por eso no se usan las
 * fotos del catálogo, que van sobre blanco.) Se copian a `public/vitrina/` y
 * se agregan acá; recortados al ras del envase, sin aire alrededor.
 *
 * `alto` es el tamaño relativo entre envases, de 0 a 1: el más alto va en 1 y
 * los demás en proporción, para que un 2 ml no se vea igual que un 10 ml. Si
 * se omite, va en 1.
 *
 * Desfilan en este orden. Con menos de ocho, la vitrina repite la lista para
 * que nunca se vea un hueco al dar la vuelta.
 */

export type EnvaseVitrina = {
  src: string
  alto?: number
}

export const VITRINA: EnvaseVitrina[] = [
  // Intercalados por familia y color, para que no se vean dos parecidos
  // seguidos. Los negros, separados: sobre el fondo oscuro se lucen menos.
  { src: '/vitrina/color-dorado.webp', alto: 1 },
  { src: '/vitrina/facetados-azul.webp', alto: 0.7 },
  { src: '/vitrina/degrade-ocre.webp', alto: 0.86 },
  { src: '/vitrina/color-rosa.webp', alto: 1 },
  { src: '/vitrina/facetados-violeta.webp', alto: 0.7 },
  { src: '/vitrina/mate-blanco.webp', alto: 0.8 },
  { src: '/vitrina/color-azul.webp', alto: 1 },
  { src: '/vitrina/facetados-dorado.webp', alto: 0.7 },
  { src: '/vitrina/degrade-azul.webp', alto: 0.86 },
  { src: '/vitrina/color-transparente.webp', alto: 1 },
  { src: '/vitrina/facetados-rosa.webp', alto: 0.7 },
  { src: '/vitrina/mate-negro.webp', alto: 0.8 },
  { src: '/vitrina/color-violeta.webp', alto: 1 },
  { src: '/vitrina/facetados-transparente.webp', alto: 0.7 },
  { src: '/vitrina/color-negro.webp', alto: 1 },
  { src: '/vitrina/facetados-negro.webp', alto: 0.7 },
]
