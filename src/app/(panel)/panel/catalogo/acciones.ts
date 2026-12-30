'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { catalogoCambio, stockCambio } from '@/lib/catalogo-publico'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero, aPesos } from '@/lib/format'
import { aSlug, listaAtributos } from '@/lib/catalogo'
import { claveCosto, heredada, precioHeredado, type EscalaPrecio } from '@/lib/arbol-variantes'
import { BUCKET } from '@/lib/imagenes'
import { claveDescripcion, type DestinoDescripcion } from '@/lib/descripciones'

export type EstadoABM = {
  error?: string
  ok?: string
  valores?: Record<string, string>
}

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[catalogo] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

/** Traduce los errores de la base a algo que se pueda leer y accionar. */
function mensajeDeBase(msg: string): string {
  if (msg.includes('productos_sku_base_key')) {
    return 'Ya existe un producto con ese SKU base.'
  }
  if (msg.includes('variantes_sku_key')) {
    return 'Ya existe una variante con ese SKU.'
  }
  if (msg.includes('variantes_codigo_barras_key')) {
    return 'Ese código de barras ya está en otra variante.'
  }
  if (msg.includes('categorias_slug_key')) {
    return 'Ya existe una categoría con ese nombre.'
  }
  return msg
}

/* ------------------------------------------------------------- productos -- */

export async function crearProducto(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const sku_base = String(formData.get('sku_base') ?? '').trim().toUpperCase()
  const nombre = String(formData.get('nombre') ?? '').trim()
  const descripcion_corta = String(formData.get('descripcion_corta') ?? '').trim()
  const atributo_variante = String(formData.get('atributo_variante') ?? '').trim()
  const categoria_id = Number(formData.get('categoria_id')) || null
  const publicado = formData.get('publicado') === 'on'

  const valores = { sku_base, nombre, descripcion_corta, atributo_variante }

  if (!sku_base || !nombre) return { error: 'El SKU base y el nombre son obligatorios.', valores }
  if (!/^[A-Z0-9-]+$/.test(sku_base)) {
    return { error: 'El SKU base sólo puede tener letras, números y guiones.', valores }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('productos')
    .insert({
      sku_base,
      nombre,
      descripcion_corta: descripcion_corta || null,
      atributo_variante: atributo_variante || null,
      categoria_id,
      publicado,
    })
    .select('id')
    .single<{ id: number }>()

  if (error) {
    loguear('crearProducto', error)
    return { error: mensajeDeBase(error.message), valores }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo')
  redirect(`/panel/catalogo/${data.id}?nuevo=1`)
}

export async function actualizarProducto(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return { error: 'Falta el producto.' }

  const nombre = String(formData.get('nombre') ?? '').trim()
  if (!nombre) return { error: 'El nombre es obligatorio.' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('productos')
    .update({
      nombre,
      descripcion_corta: String(formData.get('descripcion_corta') ?? '').trim() || null,
      atributo_variante: String(formData.get('atributo_variante') ?? '').trim() || null,
      categoria_id: Number(formData.get('categoria_id')) || null,
      publicado: formData.get('publicado') === 'on',
    })
    .eq('id', id)

  if (error) {
    loguear('actualizarProducto', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${id}`)
  revalidatePath('/panel/catalogo')
  return { ok: 'Guardado.' }
}

/**
 * Cambia la raíz del SKU del producto y la de todas las variantes que salieron
 * de ella, en una sola transacción (`fn_cambiar_sku_base`). Si algún SKU nuevo
 * ya existe, no cambia nada.
 */
export async function cambiarSkuBase(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const id = Number(formData.get('id'))
  const sku_base = String(formData.get('sku_base') ?? '').trim().toUpperCase()
  if (!id) return { error: 'Falta el producto.' }
  if (!sku_base) return { error: 'Escribí el SKU base nuevo.' }
  if (!/^[A-Z0-9-]+$/.test(sku_base)) {
    return { error: 'El SKU base sólo puede tener letras, números y guiones.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_cambiar_sku_base', {
    p_producto_id: id,
    p_sku_base: sku_base,
  })

  if (error) {
    loguear('cambiarSkuBase', error)
    // PGRST202: la función no existe, la base quedó atrás de la app.
    if (error.code === 'PGRST202') {
      return { error: 'Falta correr supabase/cambiar-sku-base.sql en el editor SQL de Supabase.' }
    }
    return { error: mensajeDeBase(error.message) }
  }

  const cambiadas = (data as { sku_viejo: string; sku_nuevo: string }[] | null) ?? []

  catalogoCambio()
  stockCambio()
  revalidatePath(`/panel/catalogo/${id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  revalidatePath('/')
  return {
    ok:
      cambiadas.length === 0
        ? `SKU base cambiado a ${sku_base}.`
        : `SKU base cambiado a ${sku_base}, con ${cambiadas.length} ${cambiadas.length === 1 ? 'variante' : 'variantes'}.`,
  }
}

/* ------------------------------------------------------------- variantes -- */

export async function crearVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const producto_id = Number(formData.get('producto_id'))
  const sku = String(formData.get('sku') ?? '').trim().toUpperCase()
  const nombre_corto = String(formData.get('nombre_corto') ?? '').trim()
  const clase = String(formData.get('clase') ?? 'simple')
  const peso = String(formData.get('peso_gr') ?? '').trim()
  const codigo_barras = String(formData.get('codigo_barras') ?? '').trim()

  // Los atributos vienen como pares nombre/valor paralelos
  const nombres = formData.getAll('attr_nombre').map(String)
  const valoresAttr = formData.getAll('attr_valor').map(String)
  const atributos: Record<string, string> = {}
  nombres.forEach((n, i) => {
    const v = (valoresAttr[i] ?? '').trim()
    if (n && v) atributos[n] = v
  })

  const valores = { sku, nombre_corto, clase, peso_gr: peso, codigo_barras }

  if (!producto_id) return { error: 'Falta el producto.', valores }
  if (!sku) return { error: 'La variante necesita un SKU.', valores }
  if (!/^[A-Z0-9-]+$/.test(sku)) {
    return { error: 'El SKU sólo puede tener letras, números y guiones.', valores }
  }

  const supabase = await createClient()
  const { data: creada, error } = await supabase.from('variantes').insert({
    producto_id,
    sku,
    nombre_corto: nombre_corto || null,
    atributos,
    es_insumo: clase === 'insumo',
    es_compuesto: clase === 'armado',
    peso_gr: peso ? Number(peso) : null,
    codigo_barras: codigo_barras || null,
  }).select('id').single<{ id: number }>()

  if (error) {
    loguear('crearVariante', error)
    return { error: mensajeDeBase(error.message), valores }
  }

  // Un insumo no lleva precio, y el costo de un armado sale de su receta. El
  // costo va después: al guardarlo se revisa el margen, y ya tiene que haber precio.
  const conPrecio =
    clase !== 'insumo' && (await heredarPrecio(supabase, producto_id, creada.id, atributos))
  const conCosto =
    clase !== 'armado' && (await heredarCosto(supabase, producto_id, creada.id, atributos))
  const tomo = [conPrecio && 'el precio', conCosto && 'el costo'].filter(Boolean)
  const falta = [
    clase !== 'insumo' && !conPrecio && 'precio',
    clase !== 'armado' && !conCosto && 'costo',
  ].filter(Boolean)

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  return {
    ok:
      `Variante agregada${tomo.length ? `, con ${tomo.join(' y ')} de su nivel` : ''}.` +
      (falta.length ? ` Falta ponerle ${falta.join(' y ')}.` : ''),
  }
}

/**
 * Le pone a una variante recién creada el precio de su nivel, si el nivel
 * tiene uno solo. Si algo falla, la variante queda creada y sin precio, que es
 * como quedaba siempre.
 */
async function heredarPrecio(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productoId: number,
  varianteId: number,
  atributos: Record<string, string>,
): Promise<boolean> {
  const [prod, vars] = await Promise.all([
    supabase.from('productos').select('atributo_variante').eq('id', productoId).maybeSingle(),
    supabase
      .from('variantes')
      .select('id, atributos')
      .eq('producto_id', productoId)
      .eq('activo', true)
      .eq('es_insumo', false)
      .neq('id', varianteId),
  ])
  const hermanas = (vars.data ?? []) as { id: number; atributos: Record<string, string> | null }[]
  if (hermanas.length === 0) return false

  const { data: precios } = await supabase
    .from('precios')
    .select('variante_id, cantidad_desde, precio_unitario')
    .in('variante_id', hermanas.map((h) => h.id))
  const escalasDe = (id: number): EscalaPrecio[] =>
    (precios ?? [])
      .filter((p) => Number(p.variante_id) === Number(id))
      .map((p) => ({ desde: Number(p.cantidad_desde), precio: Number(p.precio_unitario) }))

  const escalas = precioHeredado(
    hermanas.map((h) => ({ id: Number(h.id), atributos: h.atributos, escalas: escalasDe(h.id) })),
    listaAtributos(prod.data?.atributo_variante as string | null | undefined),
    atributos,
  )
  if (!escalas) return false

  const { error } = await supabase.rpc('fn_guardar_precios', {
    p_variante_id: varianteId,
    p_escalas: escalas.map((e) => ({ cantidad_desde: e.desde, precio_unitario: e.precio })),
  })
  if (error) loguear('heredarPrecio', error)
  return !error
}

/**
 * Lo mismo con el costo, en la moneda en que lo tiene su nivel. En dólares
 * entra con el dólar de hoy. Las que se miden por peso o volumen no cuentan:
 * la nueva nace por unidad y el número querría decir otra cosa.
 */
async function heredarCosto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productoId: number,
  varianteId: number,
  atributos: Record<string, string>,
): Promise<boolean> {
  const [prod, vars] = await Promise.all([
    supabase.from('productos').select('atributo_variante').eq('id', productoId).maybeSingle(),
    supabase
      .from('variantes')
      .select('id, atributos, unidad, costo_actual, costo_usd')
      .eq('producto_id', productoId)
      .eq('activo', true)
      .eq('es_compuesto', false)
      .neq('id', varianteId),
  ])
  if (vars.error) loguear('heredarCosto (hermanas)', vars.error)
  const hermanas = (
    (vars.data ?? []) as {
      id: number
      atributos: Record<string, string> | null
      unidad: string | null
      costo_actual: number | null
      costo_usd: number | null
    }[]
  )
    .filter((h) => (h.unidad ?? 'unidad') === 'unidad')
    .map((h) => ({
      id: Number(h.id),
      atributos: h.atributos,
      esArmado: false,
      costoUsd: h.costo_usd == null ? null : Number(h.costo_usd),
      costoPesos: Number(h.costo_actual ?? 0),
    }))

  const de = heredada(
    hermanas,
    listaAtributos(prod.data?.atributo_variante as string | null | undefined),
    atributos,
    claveCosto,
  )
  if (!de) return false

  const { error } = await supabase.rpc('fn_fijar_costos_varias', {
    p_variante_ids: [varianteId],
    p_costo: de.costoUsd || de.costoPesos,
    p_moneda: de.costoUsd ? 'USD' : 'ARS',
    p_motivo: 'heredado de su nivel al crearla',
  })
  if (error) loguear('heredarCosto', error)
  return !error
}

/**
 * Marca o desmarca una variante como destacada: completa "Más vendidos" y el
 * carrusel de la portada mientras haya pocas ventas. Lo que más se vende
 * entra solo; esto es el respaldo manual.
 */
export async function destacarVariante(formData: FormData): Promise<void> {
  await requireAdmin()
  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  if (!variante_id) return

  const supabase = await createClient()
  const { error } = await supabase
    .from('variantes')
    .update({ destacado: formData.get('destacar') === '1' })
    .eq('id', variante_id)
  if (error) loguear('destacarVariante', error)

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/portal')
  revalidatePath('/')
}

/**
 * Mostrar u ocultar UNA variante en la tienda (supabase/publicar-por-variante.sql).
 * A diferencia de archivarla, en el panel sigue igual: stock, armado y venta.
 */
export async function publicarVariante(formData: FormData): Promise<void> {
  await requireAdmin()
  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  if (!variante_id) return

  const supabase = await createClient()
  const { error } = await supabase
    .from('variantes')
    .update({ publicada: formData.get('publicar') === '1' })
    .eq('id', variante_id)
  if (error) loguear('publicarVariante', error)

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/portal')
  revalidatePath('/')
}

export async function archivarVariante(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const archivar = formData.get('archivar') === '1'
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_archivar_variante', {
    p_variante_id: id,
    p_archivar: archivar,
  })
  if (error) loguear('archivarVariante', error)

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
}

/**
 * Cambiarle la clase a una variante ya creada: simple ↔ armado ↔ insumo.
 *
 * Sin esto, la clase se elegía al dar de alta y quedaba fija, y como el panel
 * de receta aparece sólo en las variantes de clase "armado", una variante
 * cargada como "simple" no tenía dónde cargarle la receta.
 *
 * Dejar de ser armado borra la receta —lo hace la función en la base, que
 * además conserva el último costo calculado en vez de dejarlo en cero—.
 */
export async function cambiarClaseVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const clase = String(formData.get('clase') ?? '')

  if (!variante_id) return { error: 'Falta la variante.' }
  if (!['simple', 'armado', 'insumo'].includes(clase)) {
    return { error: 'Clase inválida.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cambiar_clase_variante', {
    p_variante_id: variante_id,
    p_clase: clase,
  })

  if (error) {
    loguear('cambiarClaseVariante', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/armado')
  revalidatePath('/panel')
  return { ok: `Ahora es ${clase}.` }
}

/**
 * En qué se mide una variante.
 *
 * Cambiarla en algo que ya tuvo movimientos no reescribe el libro mayor —es
 * inmutable a propósito—, así que lo que hay que arreglar es el stock de hoy:
 * para eso está el factor, que deja un ajuste asentado con su motivo.
 */
export async function cambiarUnidadVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const unidad = String(formData.get('unidad') ?? '')
  const factorCrudo = String(formData.get('factor') ?? '').trim()
  const factor = factorCrudo ? aNumero(factorCrudo) : null

  if (!variante_id) return { error: 'Falta la variante.' }
  if (!['unidad', 'gramo', 'mililitro'].includes(unidad)) {
    return { error: 'Unidad inválida.' }
  }
  if (factorCrudo && (!Number.isFinite(factor as number) || (factor as number) <= 0)) {
    return { error: 'El factor tiene que ser un número mayor a cero.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_cambiar_unidad_variante', {
    p_variante_id: variante_id,
    p_unidad: unidad,
    p_factor: factor,
  })

  if (error) {
    loguear('cambiarUnidadVariante', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/stock')
  revalidatePath('/portal')
  revalidatePath('/')
  return { ok: `Ahora se mide en ${unidad === 'unidad' ? 'unidades' : unidad + 's'}.` }
}

/**
 * Los paquetes en los que se vende un producto a granel.
 *
 * A diferencia de los escalones de precio, acá el precio de cada paquete es
 * fijo y no se deriva de multiplicar nada.
 */
export async function guardarPresentaciones(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const contenidos = formData.getAll('pres_contenido').map(String)
  const precios = formData.getAll('pres_precio').map(String)
  const nombres = formData.getAll('pres_nombre').map(String)

  if (!variante_id) return { error: 'Falta la variante.' }

  const items = contenidos
    .map((c, i) => ({
      contenido: aNumero(c),
      precio: aPesos(precios[i] ?? ''),
      nombre: (nombres[i] ?? '').trim() || null,
    }))
    // Un renglón vacío es alguien que agregó una fila y no la usó: se ignora
    // en vez de rechazarle el formulario entero.
    .filter((x) => Number.isFinite(x.contenido) && x.contenido > 0)

  const repetido = items.find(
    (x, i) => items.findIndex((y) => y.contenido === x.contenido) !== i,
  )
  if (repetido) {
    return { error: `Hay dos paquetes de ${repetido.contenido}. Dejá uno solo.` }
  }
  const sinPrecio = items.find((x) => !Number.isFinite(x.precio) || x.precio < 0)
  if (sinPrecio) {
    return { error: `El paquete de ${sinPrecio.contenido} necesita un precio.` }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_presentaciones', {
    p_variante_id: variante_id,
    p_items: items,
  })

  if (error) {
    loguear('guardarPresentaciones', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/precios')
  revalidatePath('/portal')
  revalidatePath('/')
  return { ok: items.length ? 'Paquetes guardados.' : 'Se quitaron los paquetes.' }
}

/**
 * En qué tamaños de pack se arma un producto armado (decanters de a 50, de a
 * 100…). No toca el precio: sólo habilita registrar el armado en packs y ver
 * cómo está armado lo que hay.
 */
export async function guardarPacksArmado(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const texto = String(formData.get('tamanios') ?? '')

  if (!variante_id) return { error: 'Falta la variante.' }

  const partes = texto
    .split(/[\s,;/]+/)
    .map((x) => x.trim())
    .filter(Boolean)
  const tamanios = partes.map((x) => Number(x.replace(/\./g, '')))
  const malo = partes.find((_, i) => !Number.isInteger(tamanios[i]) || tamanios[i] < 2)
  if (malo !== undefined) {
    return {
      error: `"${malo}" no es un tamaño de pack: tienen que ser números enteros de 2 en adelante.`,
      valores: { tamanios: texto },
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_packs_armado', {
    p_variante_id: variante_id,
    p_tamanios: [...new Set(tamanios)].sort((a, b) => a - b),
  })

  if (error) {
    loguear('guardarPacksArmado', error)
    return { error: mensajeDeBase(error.message), valores: { tamanios: texto } }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/armado')
  return {
    ok: tamanios.length ? 'Packs guardados.' : 'Ahora va sólo suelto.',
  }
}

/* ----------------------------------------------------------------- fotos -- */

/**
 * La foto ya viajó al bucket desde el navegador; acá sólo se registra la ruta.
 * Va en dos pasos para no pasar el archivo dos veces por la red: si subiera
 * por el servidor, iría del navegador al servidor y del servidor a Storage.
 */
export async function registrarImagen(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const producto_id = Number(formData.get('producto_id'))
  const varianteCruda = String(formData.get('variante_id') ?? '')
  const variante_id = varianteCruda ? Number(varianteCruda) : null
  const path = String(formData.get('path') ?? '').trim()
  const alt = String(formData.get('alt') ?? '').trim()

  if (!producto_id || !path) return { error: 'Falta la foto.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_imagen', {
    p_producto_id: producto_id,
    p_variante_id: variante_id,
    p_path: path,
    p_alt: alt || null,
  })

  if (error) {
    loguear('registrarImagen', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/portal')
  return { ok: 'Foto agregada.' }
}

/**
 * Borra la fila y después el archivo. Ese orden importa: si se cayera entre
 * medio, queda un archivo huérfano ocupando lugar —molesto pero inofensivo—.
 * Al revés quedaría una foto rota en la vidriera, que sí se ve.
 */
export async function borrarImagen(formData: FormData): Promise<void> {
  await requireAdmin()

  const id = Number(formData.get('imagen_id'))
  const producto_id = Number(formData.get('producto_id'))
  if (!id) return

  const supabase = await createClient()
  const { data: path, error } = await supabase.rpc('fn_borrar_imagen', { p_id: id })

  if (error) {
    loguear('borrarImagen', error)
    return
  }

  if (typeof path === 'string' && path && !/^https?:\/\//i.test(path)) {
    const { error: eStorage } = await supabase.storage.from(BUCKET).remove([path])
    if (eStorage) loguear('borrarImagen (archivo)', eStorage)
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/portal')
}

/* ------------------------------------------------- fotos de subcategoría -- */
// Las fotos de grupo: "Facetado" o "10 ml" con todos los colores juntos.
// Van a la tabla `imagenes_categoria` (supabase/fotos-categoria.sql).

export async function registrarImagenCategoria(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()
  const categoria_id = Number(formData.get('categoria_id'))
  const path = String(formData.get('path') ?? '').trim()
  const alt = String(formData.get('alt') ?? '').trim()
  if (!categoria_id || !path) return { error: 'Falta la foto.' }

  const supabase = await createClient()
  // La nueva va al final: la portada sólo cambia cuando se pide.
  const { data: ultima } = await supabase
    .from('imagenes_categoria')
    .select('orden')
    .eq('categoria_id', categoria_id)
    .order('orden', { ascending: false })
    .limit(1)
    .maybeSingle<{ orden: number }>()

  const { error } = await supabase.from('imagenes_categoria').insert({
    categoria_id,
    path,
    alt: alt || null,
    orden: (ultima?.orden ?? -1) + 1,
  })
  if (error) {
    loguear('registrarImagenCategoria', error)
    return {
      error: error.message.includes('imagenes_categoria')
        ? 'Falta correr supabase/fotos-categoria.sql en Supabase.'
        : mensajeDeBase(error.message),
    }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo/categorias')
  revalidatePath('/portal')
  revalidatePath('/')
  return { ok: 'Foto agregada.' }
}

export async function borrarImagenCategoria(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('imagen_id'))
  if (!id) return

  const supabase = await createClient()
  // Primero la fila y después el archivo, por lo mismo que en `borrarImagen`.
  const { data, error } = await supabase
    .from('imagenes_categoria')
    .delete()
    .eq('id', id)
    .select('path')
    .maybeSingle<{ path: string }>()
  if (error) {
    loguear('borrarImagenCategoria', error)
    return
  }
  if (data?.path && !/^https?:\/\//i.test(data.path)) {
    const { error: eStorage } = await supabase.storage.from(BUCKET).remove([data.path])
    if (eStorage) loguear('borrarImagenCategoria (archivo)', eStorage)
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo/categorias')
  revalidatePath('/portal')
  revalidatePath('/')
}

export async function portadaImagenCategoria(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('imagen_id'))
  const categoria_id = Number(formData.get('categoria_id'))
  if (!id || !categoria_id) return

  const supabase = await createClient()
  const { data: primera } = await supabase
    .from('imagenes_categoria')
    .select('orden')
    .eq('categoria_id', categoria_id)
    .order('orden')
    .limit(1)
    .maybeSingle<{ orden: number }>()
  const { error } = await supabase
    .from('imagenes_categoria')
    .update({ orden: (primera?.orden ?? 0) - 1 })
    .eq('id', id)
  if (error) loguear('portadaImagenCategoria', error)

  catalogoCambio()
  revalidatePath('/panel/catalogo/categorias')
  revalidatePath('/portal')
  revalidatePath('/')
}

export async function hacerPortada(formData: FormData): Promise<void> {
  await requireAdmin()

  const id = Number(formData.get('imagen_id'))
  const producto_id = Number(formData.get('producto_id'))
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_hacer_portada', { p_id: id })
  if (error) loguear('hacerPortada', error)

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/portal')
}

/* --------------------------------------------------------- descripciones -- */

/**
 * El texto que explica en la tienda una categoría, un valor de atributo de un
 * producto ("10x15cm") o una variante. Vacío lo borra.
 */
export async function guardarDescripcion(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const categoria_id = Number(formData.get('categoria_id')) || null
  const producto_id = Number(formData.get('producto_id')) || null
  const variante_id = Number(formData.get('variante_id')) || null
  const atributo = String(formData.get('atributo') ?? '').trim()
  const valor = String(formData.get('valor') ?? '').trim()
  const texto = String(formData.get('texto') ?? '').trim()

  const destino: DestinoDescripcion | null = categoria_id
    ? { categoria_id }
    : variante_id
      ? { variante_id }
      : producto_id && atributo && valor
        ? { producto_id, atributo, valor }
        : null
  if (!destino) return { error: 'Falta decir de qué es la descripción.' }
  if (texto.length > 1000) return { error: 'Es muy larga: hasta 1000 letras.' }

  const clave = claveDescripcion(destino)
  const supabase = await createClient()
  const { error } = texto
    ? await supabase
        .from('descripciones')
        .upsert({ clave, ...destino, texto, updated_at: new Date().toISOString() })
    : await supabase.from('descripciones').delete().eq('clave', clave)

  if (error) {
    loguear('guardarDescripcion', error)
    // PGRST205: la tabla no existe, la base quedó atrás de la app.
    if (error.code === 'PGRST205') {
      return { error: 'Falta correr supabase/descripciones.sql en el editor SQL de Supabase.' }
    }
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo', 'layout')
  return { ok: texto ? 'Guardada.' : 'Borrada.' }
}

/* ---------------------------------------------------------------- receta -- */

export async function guardarReceta(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const skus = formData.getAll('comp_sku').map(String)
  const cantidades = formData.getAll('comp_cantidad').map(String)
  const mermas = formData.getAll('comp_merma').map(String)

  const items = skus
    .map((sku, i) => ({
      componente_sku: sku,
      // Con `aNumero` y no con `Number`: los campos son de texto para poder
      // escribir "0,85", y `Number("0,85")` es NaN.
      cantidad: aNumero(cantidades[i] || '0') || 0,
      merma_esperada_pct: aNumero(mermas[i] || '0') || 0,
    }))
    .filter((x) => x.componente_sku && x.cantidad > 0)

  if (items.length === 0) {
    return { error: 'La receta necesita al menos un insumo con cantidad.' }
  }
  const repetido = items.find(
    (x, i) => items.findIndex((y) => y.componente_sku === x.componente_sku) !== i,
  )
  if (repetido) {
    return { error: `${repetido.componente_sku} está dos veces. Sumá la cantidad en un solo renglón.` }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_receta', {
    p_compuesto_id: variante_id,
    p_items: items,
  })

  if (error) {
    loguear('guardarReceta', error)
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel')
  return { ok: 'Receta guardada.' }
}

/* --------------------------------------------------------------- precios -- */

/**
 * Los mismos escalones para todas las variantes de un nivel. Van en una sola
 * transacción (`fn_guardar_precios_varias`): se guardan todas o ninguna.
 */
export async function guardarPreciosNivel(
  varianteIds: number[],
  escalas: { desde: string; precio: string }[],
): Promise<EstadoABM> {
  await requireAdmin()

  // Es una acción pública del servidor: lo que llega no se da por bueno.
  if (!Array.isArray(varianteIds) || !Array.isArray(escalas)) return { error: 'Datos inválidos.' }
  const ids = [...new Set(varianteIds.map(Number))]
  if (ids.length === 0 || ids.some((x) => !Number.isInteger(x) || x <= 0)) {
    return { error: 'Elegí al menos una variante.' }
  }

  const filas = escalas.filter((e) => String(e.desde).trim() || String(e.precio).trim())
  if (filas.length === 0) return { error: 'Cargá al menos un escalón con su cantidad y su precio.' }
  const limpias = filas.map((e) => ({
    cantidad_desde: aNumero(e.desde),
    precio_unitario: aPesos(e.precio),
  }))
  // A diferencia de una variante sola, acá un escalón a medio llenar no se
  // descarta en silencio: se borraría de todas a la vez.
  if (limpias.some((x) => !(x.cantidad_desde >= 1) || !(x.precio_unitario > 0))) {
    return { error: 'Hay un escalón incompleto: completalo o quitalo.' }
  }
  if (new Set(limpias.map((x) => x.cantidad_desde)).size !== limpias.length) {
    return { error: 'Hay dos escalones que arrancan en la misma cantidad.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_guardar_precios_varias', {
    p_variante_ids: ids,
    p_escalas: limpias,
  })
  if (error) {
    loguear('guardarPreciosNivel', error)
    if (error.code === 'PGRST202') {
      return { error: 'Falta correr supabase/precios-por-nivel.sql en el editor SQL de Supabase.' }
    }
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo', 'layout')
  revalidatePath('/panel/precios')
  const n = Number(data) || ids.length
  return { ok: `Precio guardado en ${n} ${n === 1 ? 'variante' : 'variantes'}.` }
}

/* ------------------------------------------------------------ categorías -- */

/**
 * Alta y edición de una categoría.
 *
 * Las categorías son un árbol: `padre_id` vacío es una raíz, y con padre es
 * una subcategoría. Los controles que importan —que nadie arme un ciclo, que
 * no se pase del tope de niveles, que dos hermanas no compartan slug— están en
 * la base, porque acá se escribe por PostgREST y una validación en el servidor
 * web se saltea con cualquier cliente. Lo de acá es sólo para dar un mensaje
 * antes de ir y volver.
 */
export async function guardarCategoria(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const id = Number(formData.get('id')) || null
  const nombre = String(formData.get('nombre') ?? '').trim()
  const padre_id = Number(formData.get('padre_id')) || null
  const orden = Number(formData.get('orden')) || 0
  // El formulario manda un campo oculto en "0" y el casillero en "1". Un
  // casillero sin tildar no manda nada, así que sin el oculto no habría forma
  // de distinguir "lo destildó" de "este formulario no trae el campo".
  const agrupa_cantidades = formData.getAll('agrupa_cantidades').includes('1')
  // Sólo viene si la base ya tiene la columna (ver la página de categorías).
  const crudoMinimo = formData.get('minimo_por_variante')
  const minimo_por_variante = crudoMinimo == null ? undefined : Number(crudoMinimo)
  if (
    minimo_por_variante !== undefined &&
    (!Number.isInteger(minimo_por_variante) || minimo_por_variante < 1)
  ) {
    return { error: 'El mínimo por variante tiene que ser un número entero, 1 o más.' }
  }
  // Igual: sólo viene si la base tiene la columna. Vacío es "lo que diga la de arriba".
  const crudoSalto = formData.get('salto_cantidad')
  const salto_cantidad =
    crudoSalto == null ? undefined : String(crudoSalto).trim() === '' ? null : Number(crudoSalto)
  if (salto_cantidad != null && (!Number.isInteger(salto_cantidad) || salto_cantidad < 1)) {
    return { error: 'El salto de cantidades tiene que ser un número entero, 1 o más, o quedar vacío.' }
  }
  const extra = {
    ...(minimo_por_variante === undefined ? {} : { minimo_por_variante }),
    ...(salto_cantidad === undefined ? {} : { salto_cantidad }),
  }

  if (!nombre) return { error: 'Ponele un nombre a la categoría.' }
  if (id && padre_id === id) {
    return { error: 'Una categoría no puede colgar de sí misma.' }
  }

  const supabase = await createClient()
  const { error } = id
    ? await supabase
        .from('categorias')
        .update({ nombre, padre_id, orden, agrupa_cantidades, ...extra })
        .eq('id', id)
    : await supabase
        .from('categorias')
        .insert({ nombre, slug: aSlug(nombre), padre_id, orden, agrupa_cantidades, ...extra })

  if (error) {
    loguear('guardarCategoria', error)
    // El slug es único entre hermanas: dos "Color" bajo el mismo padre chocan.
    if (error.code === '23505') {
      return { error: `Ya hay una categoría "${nombre}" en ese mismo lugar.` }
    }
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/catalogo/categorias')
  revalidatePath('/')
  return { ok: id ? `"${nombre}" actualizada.` : `"${nombre}" creada.` }
}

export async function borrarCategoria(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return { error: 'Falta la categoría.' }

  const supabase = await createClient()
  // Por función y no por delete directo: la base explica por qué no se puede
  // en vez de devolver un error de clave foránea en crudo.
  const { error } = await supabase.rpc('fn_borrar_categoria', { p_id: id })

  if (error) {
    loguear('borrarCategoria', error)
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/catalogo/categorias')
  revalidatePath('/')
  return { ok: 'Categoría borrada.' }
}

/** La capa de más que distingue a un SKU dentro de su producto. */
export async function asignarCategoriaVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const categoria_id = Number(formData.get('categoria_id')) || null
  // Sacar la subcategoría es una decisión, no lo que pasa cuando no llegó
  // nada. El formulario manda este campo sólo cuando la variante ya tenía una:
  // sin él, un campo vacío es "no elegiste", no "borrala".
  const tenia = String(formData.get('tenia') ?? '') === '1'

  if (!variante_id) return { error: 'Falta la variante.' }

  if (categoria_id === null && !tenia) {
    return {
      error:
        'No quedó elegida ninguna subcategoría. Escribí y después tocá la opción en la lista.',
    }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('variantes')
    .update({ categoria_id })
    .eq('id', variante_id)

  if (error) {
    loguear('asignarCategoriaVariante', error)
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/')
  return { ok: categoria_id ? 'Subcategoría guardada.' : 'Se quitó la subcategoría.' }
}

/* ----------------------------------------------------------------- costo -- */

/**
 * El costo de un insumo o un producto simple. Los armados no pasan por acá:
 * su costo lo calcula la base desde la receta, y la función lo rechaza con un
 * mensaje que explica dónde tocar.
 */
export async function fijarCosto(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  const perfil = await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const costo = aNumero(formData.get('costo'))
  const motivo = String(formData.get('motivo') ?? '').trim()
  const moneda = formData.get('moneda') === 'USD' ? 'USD' : 'ARS'
  const valores = { costo: String(formData.get('costo') ?? ''), motivo, moneda }

  if (!variante_id) return { error: 'Falta el producto.', valores }
  if (!Number.isFinite(costo) || costo < 0) {
    return { error: 'Poné un costo válido.', valores }
  }

  const supabase = await createClient()

  // En dólares: la base guarda los dólares y deja el costo en pesos con el
  // dólar de hoy (auditado, y los armados se recalculan).
  if (moneda === 'USD') {
    const { error } = await supabase.rpc('fn_fijar_costo_usd', {
      p_variante_id: variante_id,
      p_usd: costo,
      p_motivo: motivo || null,
    })
    if (error) {
      loguear('fijarCosto (USD)', error)
      return { error: error.message, valores }
    }
  } else {
    const { error } = await supabase.rpc('fn_fijar_costo', {
      p_variante_id: variante_id,
      p_costo: costo,
      p_motivo: motivo || null,
      p_usuario_id: perfil.id,
    })

    if (error) {
      loguear('fijarCosto', error)
      return { error: error.message, valores }
    }

    // En pesos el costo deja de moverse con el dólar. Si la migración del
    // dólar todavía no corrió, esto falla sin consecuencias.
    const { error: e2 } = await supabase.rpc('fn_fijar_costo_usd', {
      p_variante_id: variante_id,
      p_usd: null,
    })
    if (e2) loguear('fijarCosto (pasar a pesos)', e2)
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  return { ok: 'Costo guardado. Los armados que lo usan se recalcularon.' }
}

/**
 * El mismo costo en varias variantes: todas o ninguna. Lo usa el árbol de
 * costos al ponerlo en un nivel. Los armados los rechaza la base.
 */
export async function guardarCostosNivel(
  varianteIds: number[],
  costo: string,
  moneda: 'USD' | 'ARS',
  motivo: string,
): Promise<EstadoABM> {
  await requireAdmin()

  // Es una acción pública del servidor: lo que llega no se da por bueno.
  if (!Array.isArray(varianteIds)) return { error: 'Datos inválidos.' }
  const ids = [...new Set(varianteIds.map(Number))]
  if (ids.length === 0 || ids.some((x) => !Number.isInteger(x) || x <= 0)) {
    return { error: 'Elegí al menos una variante.' }
  }
  if (moneda !== 'USD' && moneda !== 'ARS') return { error: 'Elegí la moneda.' }
  const monto = aNumero(costo)
  if (!Number.isFinite(monto) || monto < 0) return { error: 'Poné un costo válido.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_fijar_costos_varias', {
    p_variante_ids: ids,
    p_costo: monto,
    p_moneda: moneda,
    p_motivo: String(motivo ?? '').trim() || null,
  })
  if (error) {
    loguear('guardarCostosNivel', error)
    if (error.code === 'PGRST202') {
      return { error: 'Falta correr supabase/costos-por-nivel.sql en el editor SQL de Supabase.' }
    }
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath('/panel/catalogo', 'layout')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  const n = Number(data) || ids.length
  return { ok: `Costo guardado en ${n} ${n === 1 ? 'variante' : 'variantes'}. Los precios no se tocaron.` }
}

/* -------------------------------------------------------------- eliminar -- */

export async function eliminarVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()
  const variante_id = Number(formData.get('variante_id'))
  if (!variante_id) return { error: 'Falta la variante.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_eliminar_variante', {
    p_variante_id: variante_id,
  })

  if (error) {
    loguear('eliminarVariante', error)
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath('/panel', 'layout')
  return { ok: 'Variante eliminada.' }
}

export async function eliminarProducto(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()
  const producto_id = Number(formData.get('producto_id'))
  if (!producto_id) return { error: 'Falta el producto.' }

  const supabase = await createClient()
  const { data: nombre, error } = await supabase.rpc('fn_eliminar_producto', {
    p_producto_id: producto_id,
  })

  if (error) {
    loguear('eliminarProducto', error)
    return { error: error.message }
  }

  // Acá no se revalida ni se redirige desde el servidor, a propósito. Revalidar
  // volvería a renderizar esta misma ficha —la del producto que ya no existe—,
  // que responde 404 y desmonta el botón antes de que pueda navegar. Y redirigir
  // desde la acción sirve el listado desde la caché del router, con el producto
  // borrado todavía adentro. La vuelta al catálogo y el refresco los hace el
  // botón, en ese orden. El catálogo de la tienda sí se renueva, pero por
  // detrás: `catalogoCambio` también volvería a renderizar esta ficha.
  stockCambio()
  return { ok: `"${nombre}" eliminado.` }
}

/**
 * Cambia el nombre corto de una variante ya creada.
 *
 * Hasta acá el formulario de variantes sólo daba de alta, así que un nombre mal
 * escrito quedaba fijo: borrar y recrear no es opción apenas la variante tuvo
 * un movimiento de stock.
 */
export async function renombrarVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const nombre_corto = String(formData.get('nombre_corto') ?? '').trim()

  if (!variante_id) return { error: 'Falta la variante.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_renombrar_variante', {
    p_variante_id: variante_id,
    p_nombre_corto: nombre_corto || null,
  })

  if (error) {
    loguear('renombrarVariante', error)
    return { error: error.message }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  return { ok: `Listo: ${data} ahora se llama "${nombre_corto || data}".` }
}

/**
 * Completa o corrige los valores de atributo de una variante ya creada.
 *
 * Hace falta sobre todo cuando al producto se le suma un atributo nuevo
 * (por ejemplo "color de tapa"): las variantes viejas no lo tienen cargado y
 * borrarlas para recrearlas no es opción si ya tuvieron movimientos.
 *
 * Sólo toca los atributos que llegan en el formulario; los demás que tuviera
 * la variante se conservan. Un valor vacío quita ese atributo.
 *
 * También guarda el SKU, que el formulario resugiere a partir de los
 * atributos. Cambiarlo no rompe nada: todo en la base apunta a la variante
 * por su id, y los pedidos ya hechos guardan una copia del SKU de ese momento.
 */
export async function editarAtributosVariante(
  _prev: EstadoABM,
  formData: FormData,
): Promise<EstadoABM> {
  await requireAdmin()

  const variante_id = Number(formData.get('variante_id'))
  const producto_id = Number(formData.get('producto_id'))
  const sku = String(formData.get('sku') ?? '').trim().toUpperCase()
  if (!variante_id) return { error: 'Falta la variante.' }
  if (!sku) return { error: 'La variante necesita un SKU.' }
  if (!/^[A-Z0-9-]+$/.test(sku)) {
    return { error: 'El SKU sólo puede tener letras, números y guiones.' }
  }

  const nombres = formData.getAll('attr_nombre').map(String)
  const valores = formData.getAll('attr_valor').map(String)

  const supabase = await createClient()
  const { data: actual, error: errLeer } = await supabase
    .from('variantes')
    .select('atributos')
    .eq('id', variante_id)
    .maybeSingle()

  if (errLeer || !actual) {
    if (errLeer) loguear('editarAtributosVariante', errLeer)
    return { error: 'No se encontró la variante.' }
  }

  const atributos: Record<string, string> = { ...((actual.atributos as Record<string, string>) ?? {}) }
  nombres.forEach((n, i) => {
    if (!n) return
    const v = (valores[i] ?? '').trim()
    if (v) atributos[n] = v
    else delete atributos[n]
  })

  const { error } = await supabase
    .from('variantes')
    .update({ atributos, sku })
    .eq('id', variante_id)

  if (error) {
    loguear('editarAtributosVariante', error)
    return { error: mensajeDeBase(error.message) }
  }

  catalogoCambio()
  revalidatePath(`/panel/catalogo/${producto_id}`)
  revalidatePath('/panel/catalogo')
  revalidatePath('/')
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  return { ok: 'Atributos guardados.' }
}
