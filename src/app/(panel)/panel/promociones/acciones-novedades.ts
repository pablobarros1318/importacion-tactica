'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { catalogoCambio } from '@/lib/catalogo-publico'
import { BUCKET } from '@/lib/imagenes'
import { createClient } from '@/lib/supabase/server'

export type EstadoNovedad = { error?: string; ok?: string; id?: number }

function loguear(donde: string, e: unknown) {
  const err = e as { message?: string; code?: string }
  console.error(`[novedades] ${donde} —`, err?.code ?? '', err?.message ?? e)
}

/** La tienda y el panel ven el cambio enseguida, sin esperar el minuto del caché. */
function avisar() {
  catalogoCambio()
  revalidatePath('/panel/promociones')
  revalidatePath('/portal')
  revalidatePath('/')
}

const texto = (formData: FormData, campo: string) =>
  String(formData.get(campo) ?? '').trim() || null

/** Sólo las fotos subidas desde acá: nunca se borra algo de otra carpeta. */
const esNuestra = (p: string | null | undefined): p is string => !!p && p.startsWith('novedades/')

/** Saca del bucket las fotos que dejaron de usarse. Si falla, queda un archivo de más. */
async function borrarFotos(supabase: Awaited<ReturnType<typeof createClient>>, paths: (string | null)[]) {
  const sacar = paths.filter(esNuestra)
  if (sacar.length === 0) return
  const { error } = await supabase.storage.from(BUCKET).remove(sacar)
  if (error) loguear('borrar fotos', error)
}

/** Alta o edición de una lámina del banner de novedades. */
export async function guardarNovedad(
  _prev: EstadoNovedad,
  formData: FormData,
): Promise<EstadoNovedad> {
  await requireAdmin()

  const id = Number(formData.get('id') ?? 0) || null
  const tipo = formData.get('tipo') === 'imagen' ? 'imagen' : 'texto'
  const desde = String(formData.get('desde') ?? '').trim()
  const hasta = String(formData.get('hasta') ?? '').trim()

  const fila = {
    tipo,
    tema: formData.get('tema') === 'claro' ? 'claro' : 'oscuro',
    etiqueta: texto(formData, 'etiqueta'),
    titulo: texto(formData, 'titulo'),
    destacado: texto(formData, 'destacado'),
    bajada: texto(formData, 'bajada'),
    boton_texto: texto(formData, 'boton_texto'),
    boton_href: texto(formData, 'boton_href'),
    foto: texto(formData, 'foto'),
    foto_movil: tipo === 'imagen' ? texto(formData, 'foto_movil') : null,
    alt: texto(formData, 'alt'),
    href: tipo === 'imagen' ? texto(formData, 'href') : null,
    // El tilde viaja junto con un "0" oculto: vale si entre los dos hay un "1".
    activa: formData.getAll('activa').includes('1'),
    desde: desde ? `${desde}T00:00:00-03:00` : null,
    hasta: hasta ? `${hasta}T23:59:59-03:00` : null,
    orden: Math.floor(Number(formData.get('orden') ?? 0)) || 0,
  }

  if (tipo === 'texto' && !fila.titulo) return { error: 'Ponele un título.' }
  if (tipo === 'imagen' && !fila.foto) return { error: 'Subí la imagen del banner.' }
  if (tipo === 'imagen' && !fila.alt)
    return { error: 'Escribí qué dice la imagen (para quien no la ve y para Google).' }
  if (!!fila.boton_texto !== !!fila.boton_href)
    return { error: 'El botón necesita las dos cosas: el texto y a dónde lleva.' }
  if (desde && hasta && hasta < desde) return { error: 'La fecha de fin es antes que la de inicio.' }

  const supabase = await createClient()

  if (id) {
    const { data: antes } = await supabase
      .from('novedades')
      .select('foto, foto_movil')
      .eq('id', id)
      .maybeSingle()
    const { error } = await supabase.from('novedades').update(fila).eq('id', id)
    if (error) {
      loguear('guardar', error)
      return { error: error.message }
    }
    // Las fotos que se reemplazaron o se sacaron ya no hacen falta.
    const quedan = new Set([fila.foto, fila.foto_movil])
    await borrarFotos(
      supabase,
      [antes?.foto ?? null, antes?.foto_movil ?? null].filter((p) => !quedan.has(p)),
    )
    avisar()
    return { ok: 'Novedad guardada.', id }
  }

  const { data, error } = await supabase.from('novedades').insert(fila).select('id').single()
  if (error || !data) {
    loguear('crear', error)
    return {
      error: error?.message.includes('novedades')
        ? 'Falta preparar la base: corré supabase/novedades.sql en el editor SQL de Supabase.'
        : (error?.message ?? 'No se pudo crear la novedad.'),
    }
  }
  avisar()
  return { ok: 'Novedad creada.', id: Number(data.id) }
}

/** Prenderla o apagarla, sin entrar a editarla. */
export async function cambiarNovedadActiva(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return
  const supabase = await createClient()
  const { error } = await supabase
    .from('novedades')
    .update({ activa: formData.get('activa') === '1' })
    .eq('id', id)
  if (error) loguear('cambiarActiva', error)
  avisar()
}

/** Borrarla, con sus fotos. Primero la fila: una foto huérfana no se ve, una rota sí. */
export async function borrarNovedad(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = Number(formData.get('id'))
  if (!id) return
  const supabase = await createClient()
  const { data } = await supabase
    .from('novedades')
    .select('foto, foto_movil')
    .eq('id', id)
    .maybeSingle()
  const { error } = await supabase.from('novedades').delete().eq('id', id)
  if (error) {
    loguear('borrar', error)
    return
  }
  await borrarFotos(supabase, [data?.foto ?? null, data?.foto_movil ?? null])
  avisar()
}
