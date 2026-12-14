/**
 * El banner de la landing, entre los más vendidos y la tienda. Con una sola
 * lámina es un banner fijo; si se agregan más, pasa a ser un carrusel que las
 * va rotando en este orden.
 *
 * Hay dos clases de lámina:
 *
 * - `texto`: un diseño armado acá mismo, con la tipografía y los colores de la
 *   marca. Para manifiestos, promociones o novedades sin foto. En `bajada`,
 *   lo que va entre **dobles asteriscos** sale en dorado.
 *
 * - `imagen`: un diseño propio (de Canva, Photoshop…). Se copia el archivo a
 *   `public/anuncios/` y se pone acá su ruta, por ejemplo
 *   `/anuncios/promo-diciembre.jpg`. Conviene que sea apaisada (unos 1600×600);
 *   para el celular se puede dar otra más cuadrada en `imagenMovil`.
 *
 * Para sacar una lámina, se borra (o se comenta) su bloque.
 */

export type Anuncio =
  | {
      tipo: 'texto'
      /** Única entre las láminas. */
      id: string
      /** Fondo crema (como el posteo) u oscuro (como la portada). */
      tema: 'claro' | 'oscuro'
      /** El rótulo chico de arriba: "Novedad", "Promoción"… */
      etiqueta?: string
      /** La primera línea del título. */
      titulo: string
      /** La segunda línea, grande y en dorado. */
      destacado?: string
      bajada?: string
      /** Las palabras espaciadas del pie, separadas por puntitos. */
      pie?: string[]
      /** La línea dorada debajo del pie. */
      subpie?: string
      boton?: { texto: string; href: string }
      /** El dibujo de la derecha. */
      ilustracion?: 'frascos' | 'monograma'
      /**
       * Una foto para la derecha en lugar del dibujo, desde `public/` (por
       * ejemplo `/anuncios/decants.webp`). Mejor con fondo transparente: así
       * se apoya sobre el fondo de la lámina.
       */
      foto?: string
      /** Lo que muestra la foto, para quien no la ve. */
      fotoAlt?: string
    }
  | {
      tipo: 'imagen'
      id: string
      src: string
      /** Otra versión para pantallas angostas (opcional). */
      srcMovil?: string
      /** Lo que dice la imagen, para quien no la ve. */
      alt: string
      /** A dónde lleva al tocarla (opcional): `#productos`, un link… */
      href?: string
    }

export const ANUNCIOS: Anuncio[] = [
  {
    tipo: 'texto',
    id: 'manifiesto',
    tema: 'claro',
    titulo: 'No vendemos',
    destacado: 'perfumes.',
    bajada: 'Vendemos la presentación que hace que un perfume se vea **increíble.**',
    pie: ['Decants', 'Atomizadores', 'Accesorios'],
    subpie: 'Para emprendedores',
    foto: '/anuncios/decants.webp',
    fotoAlt: 'Atomizadores, Decants de vidrio de distintos tamaños',
  },
]

/**
 * Las novedades: el banner bajo, de la mitad de alto que la portada, que va
 * entre las ofertas y el catálogo completo. Mismas láminas que arriba, pero
 * en versión compacta: de una lámina de texto se usan la etiqueta, el título,
 * el destacado, la bajada, el botón y la foto (el pie no entra). Una lámina de
 * imagen conviene que sea bien apaisada: unos 1600×500, y 800×600 para el
 * celular en `srcMovil`.
 *
 * Con la lista vacía, el banner no aparece.
 */
export const NOVEDADES: Anuncio[] = [
  {
    tipo: 'texto',
    id: 'liquidacion-8ml',
    tema: 'oscuro',
    etiqueta: 'Liquidación · Hasta agotar stock',
    titulo: 'Decants básicos 8 ml',
    destacado: 'en liquidación.',
    bajada:
      'Tapa negra o transparente, por discontinuación: **50 unidades a $20.000** o **100 a $35.000.**',
    boton: { texto: 'Ver la promo', href: '#promociones' },
  },
  {
    tipo: 'texto',
    id: 'por-mayor',
    tema: 'oscuro',
    etiqueta: 'Precios por cantidad',
    titulo: 'Cuanto más llevás,',
    destacado: 'menos pagás.',
    bajada: 'Los precios bajan por escalones, y en muchas líneas **los colores suman juntos.**',
    boton: { texto: 'Ver catálogo', href: '#productos' },
  },
]
