import type { Anuncio } from '@/lib/anuncios'
import type { CatalogoPublico } from '@/lib/catalogo-publico'

/**
 * El catálogo para quien no tiene cuenta: el mismo, sin un solo precio.
 *
 * Se sacan acá, en el servidor, y no sólo de la pantalla: lo que recibe un
 * componente de cliente viaja entero en la página, y escondido con CSS se
 * leería igual mirando el código fuente.
 *
 * Los mínimos de compra, los paquetes y el stock quedan: sin ellos no se podría
 * armar el carrito, que espera a que la persona se registre.
 */
export function ocultarPrecios(c: CatalogoPublico): CatalogoPublico {
  return {
    ...c,
    productos: c.productos.map((p) => ({
      ...p,
      precio_desde: null,
      escalas: null,
      presentaciones:
        p.presentaciones?.map((x) => ({ ...x, precio: 0, nombre: sinMonto(x.nombre) })) ?? null,
      oferta: p.oferta
        ? {
            ...p.oferta,
            nombre: sinMonto(p.oferta.nombre) ?? '',
            etiqueta: sinMonto(p.oferta.etiqueta),
            escalas: [],
          }
        : p.oferta,
      descripcion_corta: sinMonto(p.descripcion_corta),
      descripciones: p.descripciones && {
        categoria: sinMonto(p.descripciones.categoria),
        puntuales: p.descripciones.puntuales.filter((t) => !tieneMonto(t)),
      },
    })),
    promociones: c.promociones.map((p) => ({
      ...p,
      precio: 0,
      nombre: sinMonto(p.nombre) ?? 'Promoción',
      descripcion: sinMonto(p.descripcion),
      etiqueta: sinMonto(p.etiqueta),
    })),
    novedades: c.novedades.map(anuncioSinMontos).filter((a): a is Anuncio => a !== null),
  }
}

/** Los textos se escriben a mano en el panel y a veces dicen "a $20.000". */
const tieneMonto = (t: string) => /\$\s*\d/.test(t)

function sinMonto(t: string | null | undefined): string | null {
  return t && !tieneMonto(t) ? t : null
}

/** La lámina sin los textos que dicen un precio; si es el título, no sale. */
function anuncioSinMontos(a: Anuncio): Anuncio | null {
  if (a.tipo === 'imagen') return tieneMonto(a.alt) ? null : a
  if (tieneMonto(a.titulo)) return null
  return {
    ...a,
    etiqueta: sinMonto(a.etiqueta) ?? undefined,
    destacado: sinMonto(a.destacado) ?? undefined,
    bajada: sinMonto(a.bajada) ?? undefined,
    subpie: sinMonto(a.subpie) ?? undefined,
    pie: a.pie?.filter((t) => !tieneMonto(t)),
    fotoAlt: sinMonto(a.fotoAlt) ?? undefined,
    boton: a.boton && !tieneMonto(a.boton.texto) ? a.boton : undefined,
  }
}
