/** Helpers del catálogo que usan tanto el servidor como el navegador. */

/**
 * Un producto puede distinguir sus variantes por más de un atributo:
 * 'capacidad, color de tapa' → ['capacidad', 'color de tapa'].
 */
export function listaAtributos(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
}

/** 'Decants Premium' → 'decants-premium' */
export function aSlug(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const paraSku = (v: string) =>
  v
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '')

/**
 * En qué orden van los atributos adentro del SKU, mirando los que ya existen.
 *
 * El orden de los atributos del producto es la jerarquía de la tienda y se
 * puede cambiar cuando sea; los códigos no tienen que cambiar con él. Se busca
 * una variante cuyo SKU tenga todos sus valores y se copia esa posición. Si no
 * hay ninguna, queda el orden del producto.
 */
export function ordenEnSku(
  skuBase: string,
  atributos: string[],
  ejemplos: { sku: string; atributos: Record<string, string> | null }[],
): string[] {
  for (const e of ejemplos) {
    if (!e.sku.startsWith(`${skuBase}-`)) continue
    const partes = e.sku.slice(skuBase.length + 1).split('-')
    const lugar = new Map(atributos.map((a) => [a, partes.indexOf(paraSku(e.atributos?.[a] ?? ''))]))
    if ([...lugar.values()].some((i) => i < 0) || new Set(lugar.values()).size < atributos.length) continue
    return [...atributos].sort((a, b) => lugar.get(a)! - lugar.get(b)!)
  }
  return atributos
}

/** Sugiere el SKU de una variante: 'JER' + '5 ml' → 'JER-5ML' */
export function sugerirSku(skuBase: string, valores: string[]): string {
  const partes = valores.map(paraSku).filter(Boolean)
  return [skuBase.toUpperCase(), ...partes].join('-')
}

/**
 * El SKU de una variante con otra raíz: 'JER-5ML' de 'JER' a 'JRG' → 'JRG-5ML'.
 * Devuelve null si el SKU no sale de esa raíz (se cargó a mano distinto): ése
 * queda como está. Es la misma regla que aplica `fn_cambiar_sku_base`.
 */
export function skuConNuevaBase(sku: string, baseVieja: string, baseNueva: string): string | null {
  if (sku === baseVieja) return baseNueva
  if (sku.startsWith(`${baseVieja}-`)) return baseNueva + sku.slice(baseVieja.length)
  return null
}

export const CLASES = [
  {
    valor: 'simple',
    label: 'Simple',
    ayuda: 'Se compra armado y se vende tal cual.',
  },
  {
    valor: 'armado',
    label: 'Armado',
    ayuda: 'Se arma con insumos y se vende (decant). Necesita receta.',
  },
  {
    valor: 'insumo',
    label: 'Insumo',
    ayuda: 'Sólo entra en recetas. No se vende suelto ni lo ve el cliente.',
  },
] as const
