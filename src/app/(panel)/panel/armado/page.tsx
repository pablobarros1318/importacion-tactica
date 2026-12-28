import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getSedeActiva } from '@/lib/sede'
import { numero, pesos, fecha, haceCuanto, pesosCosto } from '@/lib/format'
import { FormArmar, type Armable, type Insumo, type Embarque } from '@/components/armado/form-armar'
import { FormDesarmar, type Desarmable } from '@/components/armado/form-desarmar'
import { CerrarOrden } from '@/components/armado/cerrar-orden'
import { EmpaqueArmado } from '@/components/armado/empaque-armado'
import { FormPacks, type Empacable } from '@/components/armado/form-packs'
import {
  llevaPacks,
  packsDeJson,
  repartirEmpaque,
  type Medida,
  type PackArmado,
} from '@/lib/packs'
import { cantidad as conUnidad, esGranel } from '@/lib/unidades'
import { ChipsEmpaque } from '@/components/stock/chips-empaque'
import { ordenarPor } from '@/lib/orden'
import { BuscadorEnVivo } from '@/components/buscador-en-vivo'
import { caminoHasta, hijasDe, normalizarCategorias, ramaDe } from '@/lib/categorias'
import { paraBuscar } from '@/lib/buscar'

export const metadata = { title: 'Armado' }

type Disponibilidad = {
  sede_id: number
  variante_id: number
  sku: string
  producto: string
  nombre_corto: string | null
  es_compuesto: boolean
  armado_fisico: number
  reservado: number
  armado_disponible: number
  armable: number
  vendible: number
  insumo_limitante: string | null
}

type Orden = {
  id: number
  numero: string
  estado: 'planificada' | 'en_proceso' | 'completada' | 'cancelada'
  fecha: string
  fecha_cierre: string | null
  created_at: string
  sede: string
  sede_id: number
  variante_id: number
  sku: string
  producto: string
  cantidad_planificada: number
  cantidad_armada: number
  costo_unitario: number | null
  rotas: number
  pct_merma: number | null
  notas: string | null
  armado_por: string | null
  pedido: string | null
}

type FilaQueArmar = {
  variante_id: number
  sku: string
  producto: string
  libres: number
  minimo: number
  se_puede_armar: number
  falta_para_el_minimo: number
  sugerido: number
  insumo_limitante: string | null
}

const COLOR_ESTADO: Record<string, string> = {
  planificada: 'bg-amber-50 text-amber-700',
  en_proceso: 'bg-indigo-50 text-indigo-700',
  completada: 'bg-emerald-50 text-emerald-700',
  cancelada: 'bg-stone-100 text-stone-500',
}

export default async function Armado({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin()
  const sp = await searchParams
  const leer = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '')
  const q = leer('q')
  const clase = leer('clase')
  const cat = Number(leer('cat')) || null
  // La capacidad recién con una categoría elegida: sin eso se mezclan los ml de
  // las jeringas y los decants con los cm de las bolsas.
  const cap = cat ? leer('cap') : ''
  const sede = await getSedeActiva()

  if (!sede) {
    return (
      <p className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-400">
        No hay sedes cargadas.
      </p>
    )
  }

  const supabase = await createClient()
  const [dispRes, ordenesRes, queArmarRes, embarquesRes, packsRes, tamaniosRes, libresRes, trfRes, categoriasRes] = await Promise.all([
    supabase.from('v_disponibilidad').select('*').eq('sede_id', sede.id).order('sku'),
    supabase
      .from('v_ordenes_armado')
      .select('*')
      .order('id', { ascending: false })
      .limit(40),
    supabase.from('v_que_armar').select('*').eq('sede_id', sede.id).order('sku'),
    supabase
      .from('v_importaciones')
      .select('id, codigo, transporte_texto, fecha_arribo')
      .eq('estado', 'recibida')
      .order('id', { ascending: false })
      .limit(10),
    // Cómo está armado lo que hay: cuántas unidades están cerradas en packs
    supabase.from('v_packs_armados').select('variante_id, packs, sueltas').eq('sede_id', sede.id),
    // En qué tamaños se arma cada uno, aunque hoy no haya nada armado
    supabase
      .from('variantes')
      .select('id, packs_armado, es_compuesto, es_insumo, unidad, peso_gr, atributos, productos(categoria_id)')
      .eq('es_insumo', false)
      .eq('activo', true),
    // Los packs que no están elegidos para un pedido ni una transferencia
    supabase.from('v_packs_libres').select('sku, tamanio, libres').eq('sede_id', sede.id),
    supabase
      .from('v_transferencias')
      .select('id')
      .eq('estado', 'preparada')
      .eq('origen', sede.nombre),
    supabase.from('categorias').select('id, nombre, slug, padre_id, orden').eq('activo', true),
  ])

  // De los packs apartados, cuáles son de transferencias: el resto es de pedidos
  const trfIds = ((trfRes.data ?? []) as { id: number }[]).map((t) => Number(t.id))
  const trfItemsRes = trfIds.length
    ? await supabase
        .from('v_transferencia_items')
        .select('sku, packs')
        .in('transferencia_id', trfIds)
    : { data: [], error: null }

  const errApartados = libresRes.error ?? trfRes.error ?? trfItemsRes.error
  if (errApartados) console.error('[armado] packs apartados', errApartados.message)

  const libresDe = new Map<string, Map<number, number>>()
  for (const l of (libresRes.data ?? []) as { sku: string; tamanio: number; libres: number }[]) {
    const m = libresDe.get(l.sku) ?? new Map<number, number>()
    m.set(Number(l.tamanio), Number(l.libres))
    libresDe.set(l.sku, m)
  }
  const enTrfDe = new Map<string, Map<number, number>>()
  for (const i of (trfItemsRes.data ?? []) as {
    sku: string
    packs: Record<string, number> | null
  }[]) {
    const m = enTrfDe.get(i.sku) ?? new Map<number, number>()
    for (const p of packsDeJson(i.packs)) m.set(p.tamanio, (m.get(p.tamanio) ?? 0) + p.packs)
    enTrfDe.set(i.sku, m)
  }

  if (packsRes.error) console.error('[armado] packs', packsRes.error.message)
  const packsDe = new Map(
    ((packsRes.data ?? []) as { variante_id: number; packs: PackArmado[]; sueltas: number }[]).map(
      (p) => [
        Number(p.variante_id),
        {
          packs: (p.packs ?? []).map((x) => ({ tamanio: Number(x.tamanio), packs: Number(x.packs) })),
          sueltas: Number(p.sueltas),
        },
      ],
    ),
  )
  const conPacks = (
    (tamaniosRes.data ?? []) as {
      id: number
      packs_armado: number[] | null
      es_compuesto: boolean
      es_insumo: boolean
      unidad: string | null
      peso_gr: number | null
    }[]
  ).filter(llevaPacks)
  const medidaDe = new Map<number, Medida>(
    conPacks.map((v) => [Number(v.id), { unidad: v.unidad, pesoGr: v.peso_gr }]),
  )
  const tamaniosDe = new Map(
    conPacks.map((v) => [
      Number(v.id),
      (v.packs_armado ?? []).map(Number),
    ]),
  )

  if (dispRes.error) console.error('[armado]', dispRes.error.message)

  const disp = ordenarPor((dispRes.data ?? []) as Disponibilidad[], (d) => d.sku)
  const ordenes = (ordenesRes.data ?? []) as Orden[]
  const queArmar = ordenarPor((queArmarRes.data ?? []) as FilaQueArmar[], (q) => q.sku)

  const embarques: Embarque[] = (
    (embarquesRes.data ?? []) as {
      id: number
      codigo: string
      transporte_texto: string | null
      fecha_arribo: string | null
    }[]
  ).map((e) => ({
    id: Number(e.id),
    codigo: e.codigo,
    etiqueta:
      e.codigo +
      (e.transporte_texto ? ` · ${e.transporte_texto}` : '') +
      (e.fecha_arribo ? ` · ${fecha(e.fecha_arribo)}` : ''),
  }))

  const compuestos = disp.filter((d) => d.es_compuesto)

  // Una consulta por producto armado: son pocos (menos de 50 SKUs) y así el
  // formulario puede mostrar la receta con el stock real de cada insumo.
  const recetas = await Promise.all(
    compuestos.map(async (c) => {
      const { data } = await supabase.rpc('fn_receta_para_armar', {
        p_sede_id: sede.id,
        p_variante_id: c.variante_id,
      })
      return [Number(c.variante_id), (data ?? []) as Insumo[]] as const
    }),
  )
  const recetaDe = new Map(recetas)

  const armables: Armable[] = compuestos
    .filter((c) => (recetaDe.get(Number(c.variante_id)) ?? []).length > 0)
    .map((c) => ({
      variante_id: Number(c.variante_id),
      sku: c.sku,
      producto: c.nombre_corto ?? c.producto,
      armable: Number(c.armable),
      libres: Number(c.armado_disponible),
      packs: tamaniosDe.get(Number(c.variante_id)) ?? [],
      insumos: (recetaDe.get(Number(c.variante_id)) ?? []).map((i) => ({
        ...i,
        componente_id: Number(i.componente_id),
        por_unidad: Number(i.por_unidad),
        hay: Number(i.hay),
        alcanza_para: Number(i.alcanza_para),
        merma_esperada_pct: Number(i.merma_esperada_pct),
      })),
    }))

  const desarmables: Desarmable[] = compuestos
    .filter((c) => Number(c.armado_disponible) > 0)
    .map((c) => ({
      variante_id: Number(c.variante_id),
      sku: c.sku,
      producto: c.nombre_corto ?? c.producto,
      libres: Number(c.armado_disponible),
    }))

  const pendientes = ordenes.filter(
    (o) => o.estado === 'planificada' || o.estado === 'en_proceso',
  )
  const hechas = ordenes.filter((o) => o.estado === 'completada' || o.estado === 'cancelada')

  const totalLibres = compuestos.reduce((a, c) => a + Number(c.armado_disponible), 0)
  const totalArmable = compuestos.reduce((a, c) => a + Number(c.armable), 0)

  // La tabla es "qué dejé armado", así que muestra lo que está armado. Un
  // producto en cero no es una respuesta a esa pregunta: es ruido entre medio
  // de las que sí. Cuenta lo físico y no lo libre, para que lo que está
  // comprometido con un pedido siga a la vista —está armado, aunque no se
  // pueda vender de nuevo—. Lo que hay que ir a armar tiene su propio lugar:
  // el panel de "conviene armar" y el desplegable del formulario.
  const conArmadas = compuestos.filter((c) => Number(c.armado_fisico) > 0)
  const escondidos = compuestos.length - conArmadas.length
  // Los simples no se arman, pero lo que hay se puede cerrar en packs. Se eligen
  // en el formulario; la tabla muestra los que ya tienen alguno cerrado y,
  // buscando o filtrando, también los que tienen stock y todavía ninguno.
  const simplesConStock = disp.filter(
    (d) =>
      !d.es_compuesto && Number(d.armado_fisico) > 0 && tamaniosDe.has(Number(d.variante_id)),
  )
  const simples = simplesConStock.filter(
    (d) => (packsDe.get(Number(d.variante_id))?.packs.length ?? 0) > 0,
  )

  // ---------------------------------------------------------------- filtros -
  // Una sola barra para las dos tablas, la de armados y la de simples. Igual que
  // en el catálogo: la categoría es la del producto, y las capacidades que se
  // ofrecen son las de lo que queda con los otros filtros puestos.
  if (tamaniosRes.error) console.error('[armado] variantes', tamaniosRes.error.message)
  if (categoriasRes.error) console.error('[armado] categorías', categoriasRes.error.message)
  const categorias = normalizarCategorias(
    (categoriasRes.data ?? []) as {
      id: number
      nombre: string
      slug: string
      padre_id: number | null
      orden: number
    }[],
  )
  type ConCategoria = { categoria_id: number | null }
  const datosDe = new Map(
    (
      (tamaniosRes.data ?? []) as {
        id: number
        atributos: Record<string, string> | null
        productos: ConCategoria | ConCategoria[] | null
      }[]
    ).map((v) => {
      const prod = Array.isArray(v.productos) ? v.productos[0] : v.productos
      // "Capacidad" y "capacidad" son el mismo atributo
      const capacidad = Object.entries(v.atributos ?? {}).find(
        ([k]) => k.trim().toLowerCase() === 'capacidad',
      )?.[1]
      return [
        Number(v.id),
        {
          categoria: prod?.categoria_id == null ? null : Number(prod.categoria_id),
          capacidad: String(capacidad ?? '').trim(),
        },
      ]
    }),
  )
  const catDe = (d: Disponibilidad) => datosDe.get(Number(d.variante_id))?.categoria ?? null
  const capDe = (d: Disponibilidad) => datosDe.get(Number(d.variante_id))?.capacidad ?? ''

  const enTablas = [...conArmadas, ...simplesConStock]
  const deLaClase = enTablas.filter(
    (d) => !clase || (clase === 'armado' ? d.es_compuesto : !d.es_compuesto),
  )
  const busqueda = paraBuscar(q)
  const dentroDeCat = cat ? new Set(ramaDe(categorias, cat)) : null
  const antesDeCapacidad = deLaClase.filter((d) => {
    if (dentroDeCat) {
      const c = catDe(d)
      if (c == null || !dentroDeCat.has(c)) return false
    }
    return (
      !busqueda ||
      [d.sku, d.producto, d.nombre_corto].some((t) => paraBuscar(t).includes(busqueda))
    )
  })
  const filtradas = antesDeCapacidad.filter((d) => !cap || capDe(d) === cap)
  const armadasVisibles = filtradas.filter((d) => d.es_compuesto)
  const hayFiltros = !!(q || clase || cat || cap)
  const simplesVisibles = hayFiltros ? filtradas.filter((d) => !d.es_compuesto) : simples

  const capacidades = [...new Set([...antesDeCapacidad.map(capDe), cap].filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'es', { numeric: true }),
  )
  // La cascada de categorías, sólo con las que tienen algo en las tablas
  const usadas = new Set(
    deLaClase.flatMap((d) => caminoHasta(categorias, catDe(d)).map((c) => c.id)),
  )
  const camino = caminoHasta(categorias, cat)
  const nivelesCategoria = [null, ...camino.map((c) => c.id)]
    .map((padre, i) => ({
      padre,
      elegido: camino[i]?.id ?? null,
      opciones: hijasDe(categorias, padre).filter((c) => usadas.has(c.id)),
    }))
    .filter((n) => n.opciones.length > 0)

  const actuales = { clase, cat: cat ? String(cat) : '', cap }
  const filtro = (cambios: Record<string, string>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ q, ...actuales, ...cambios })) if (v) p.set(k, v)
    const s = p.toString()
    return `/panel/armado${s ? `?${s}` : ''}`
  }
  const chip = (activo: boolean) =>
    [
      'rounded-full border px-2.5 py-0.5 text-xs transition',
      activo
        ? 'border-stone-900 bg-stone-900 text-white'
        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400',
    ].join(' ')

  const empaqueDe = (c: Disponibilidad) =>
    packsDe.get(Number(c.variante_id)) ?? { packs: [], sueltas: Number(c.armado_fisico) }
  // Si no se pudo leer qué está apartado, no se inventa: todos los packs quedan
  // como libres y se ve sólo el número.
  const repartir = (c: Disponibilidad) => {
    const { packs } = empaqueDe(c)
    return repartirEmpaque({
      packs,
      packsLibres: errApartados
        ? new Map(packs.map((p) => [p.tamanio, p.packs]))
        : (libresDe.get(c.sku) ?? new Map()),
      enTransferencias: enTrfDe.get(c.sku) ?? new Map(),
      fisico: Number(c.armado_fisico),
      reservado: Number(c.reservado),
    })
  }

  const empacables: Empacable[] = simplesConStock.map((c) => {
    const vid = Number(c.variante_id)
    const { packs, sueltas } = empaqueDe(c)
    return {
      variante_id: vid,
      sku: c.sku,
      producto: c.nombre_corto ?? c.producto,
      packs,
      packsLibres: errApartados
        ? packs
        : packs.map((p) => ({
            tamanio: p.tamanio,
            packs: Math.max(libresDe.get(c.sku)?.get(p.tamanio) ?? 0, 0),
          })),
      sueltas,
      sueltasLibres: repartir(c).libre.sueltas,
      tamanios: tamaniosDe.get(vid) ?? [],
      medida: medidaDe.get(vid) ?? {},
    }
  })

  // De qué pedidos son las reservas que todavía no tienen packs elegidos. Sólo
  // se busca si hay algún aviso para mostrar.
  const conAviso = [...conArmadas, ...simples].filter((c) => repartir(c).sinElegir > 0)
  const sinPacksDe = new Map<number, { id: number; numero: string; unidades: number }[]>()
  if (conAviso.length > 0) {
    const { data: peds, error: errPeds } = await supabase
      .from('v_pedidos')
      .select('id, numero')
      .eq('sede_id', sede.id)
      .eq('stock_reservado', true)
      .order('id')
    const reservados = (peds ?? []) as { id: number; numero: string }[]
    const { data: rens, error: errRens } = reservados.length
      ? await supabase
          .from('v_pedido_items')
          .select('id, pedido_id, variante_id, cantidad_desde_armado')
          .in('pedido_id', reservados.map((p) => p.id))
          .in('variante_id', conAviso.map((c) => c.variante_id))
          .gt('cantidad_desde_armado', 0)
      : { data: [], error: null }
    const renglones = (rens ?? []) as {
      id: number
      pedido_id: number
      variante_id: number
      cantidad_desde_armado: number
    }[]

    const enPacksDe = new Map<number, number>()
    await Promise.all(
      [...new Set(renglones.map((r) => Number(r.pedido_id)))].map(async (id) => {
        const { data, error } = await supabase.rpc('fn_packs_del_pedido', { p_pedido_id: id })
        if (error) console.error('[armado] packs del pedido', error.message)
        for (const x of (data ?? []) as { item_id: number; elegidos: Record<string, number> }[]) {
          enPacksDe.set(
            Number(x.item_id),
            packsDeJson(x.elegidos).reduce((a, p) => a + p.tamanio * p.packs, 0),
          )
        }
      }),
    )
    if (errPeds ?? errRens) {
      console.error('[armado] pedidos sin packs', (errPeds ?? errRens)?.message)
    }

    for (const p of reservados) {
      for (const r of renglones.filter((x) => Number(x.pedido_id) === Number(p.id))) {
        const unidades = Number(r.cantidad_desde_armado) - (enPacksDe.get(Number(r.id)) ?? 0)
        if (unidades <= 0) continue
        const vid = Number(r.variante_id)
        const lista = sinPacksDe.get(vid) ?? []
        const ya = lista.find((x) => x.id === Number(p.id))
        if (ya) ya.unidades += unidades
        else lista.push({ id: Number(p.id), numero: p.numero, unidades })
        sinPacksDe.set(vid, lista)
      }
    }
  }

  // Un renglón de las tablas de armados y de simples: qué hay libre, qué está
  // comprometido y en qué packs. Los simples no llevan receta ni insumos.
  const filaDe = (c: Disponibilidad) => {
    const vid = Number(c.variante_id)
    const tam = tamaniosDe.get(vid) ?? []
    const emp = empaqueDe(c)
    const { libre, comprometido, sinElegir } = repartir(c)
    const medida = medidaDe.get(vid) ?? {}
    const cuanto = (n: number) => (esGranel(medida.unidad) ? conUnidad(n, medida.unidad) : numero(n))
    const nadaLibre = libre.packs.length === 0 && libre.sueltas === 0
    return (
    <tr key={c.variante_id}>
      <td className="px-4 py-2">
        <Link
          href={`/panel/stock/${c.variante_id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {c.nombre_corto ?? c.producto}
        </Link>
        <span className="ml-2 text-xs text-stone-400">{c.sku}</span>
        {(() => {
          // Un armado que nunca se cerró en packs no necesita
          // decir "todas sueltas": es lo de siempre. Pero igual
          // se tiene que poder cerrar en packs, aunque la ficha
          // no tenga tamaños: se escriben en el momento.
          const sinPacks = tam.length === 0 && emp.packs.length === 0
          return (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-stone-500">
                {sinPacks ? (
                  'Cerrar en packs'
                ) : nadaLibre ? (
                  'Todo comprometido'
                ) : (
                  <ChipsEmpaque packs={libre.packs} sueltas={libre.sueltas} medida={medida} />
                )}
              </summary>
              <div className="mt-2">
                <p className="mb-1 text-xs text-stone-500">
                  Para corregir: poné cuántos packs hay en total
                  {Number(c.reservado) > 0 && ', también los comprometidos'}.
                </p>
                <EmpaqueArmado
                  key={JSON.stringify(emp.packs)}
                  sedeId={Number(sede.id)}
                  varianteId={vid}
                  fisico={Number(c.armado_fisico)}
                  tamanios={tam}
                  packs={emp.packs}
                  medida={medida}
                />
              </div>
            </details>
          )
        })()}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        <span
          className={
            Number(c.armado_disponible) > 0 ? 'font-medium' : 'text-stone-400'
          }
        >
          {cuanto(Number(c.armado_disponible))}
        </span>
      </td>
      <td className="px-2 py-2 text-right tabular-nums text-stone-500">
        {Number(c.reservado) > 0 ? cuanto(Number(c.reservado)) : '—'}
        {comprometido.packs.length > 0 && (
          <div>
            <ChipsEmpaque
              packs={comprometido.packs}
              sueltas={comprometido.sueltas}
              medida={medida}
            />
          </div>
        )}
        {sinElegir > 0 && (
          <div className="mt-1 space-y-0.5 text-xs text-amber-700">
            <p>
              {esGranel(medida.unidad)
                ? `${cuanto(sinElegir)} reservados están`
                : `${numero(sinElegir)} ${
                    sinElegir === 1 ? 'unidad reservada está' : 'unidades reservadas están'
                  }`}{' '}
              en packs cerrados: elegí los packs en el pedido o abrí uno.
            </p>
            {(sinPacksDe.get(vid) ?? []).map((p) => (
              <p key={p.id}>
                <Link
                  href={`/panel/pedidos/${p.id}`}
                  className="font-medium underline underline-offset-2"
                >
                  {p.numero}
                </Link>{' '}
                · {cuanto(p.unidades)} sin pack
              </p>
            ))}
          </div>
        )}
      </td>
      {c.es_compuesto && (
        <>
          <td className="px-2 py-2 text-right tabular-nums text-stone-600">
            {numero(Number(c.armable))}
          </td>
          <td className="px-4 py-2 text-xs text-stone-500">
            {c.insumo_limitante ?? '—'}
          </td>
        </>
      )}
    </tr>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Armado · {sede.nombre}</h1>
        <p className="mt-1 text-sm text-stone-500">
          Qué hay listo para salir sin tocar nada, y qué se podría armar con los
          insumos que están en la sede.
        </p>
      </div>

      {/* Armar va primero: es a lo que se entra a esta pantalla. Antes estaba
          abajo de la tabla entera y había que bajar toda la lista para llegar. */}
      <FormArmar
        sedeId={Number(sede.id)}
        sedeNombre={sede.nombre}
        armables={armables}
        embarques={embarques}
      />

      <FormPacks sedeId={Number(sede.id)} empacables={empacables} />

      {queArmar.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-medium text-amber-900">Conviene armar</p>
          <p className="mt-0.5 text-xs text-amber-800">
            Están por debajo del mínimo que fijaste y hay insumos para cubrirlo.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {queArmar.map((q) => (
              <li key={q.variante_id}>
                <strong className="font-medium">{numero(Number(q.sugerido))}</strong> de{' '}
                {q.producto}{' '}
                <span className="text-xs text-amber-700">
                  ({q.sku} · hay {numero(Number(q.libres))}, mínimo{' '}
                  {numero(Number(q.minimo))})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Los filtros rápidos: valen para las dos tablas que siguen */}
      {enTablas.length > 0 && (
        <section
          aria-label="Filtros"
          className="space-y-3 rounded-lg border border-stone-200 bg-white px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <BuscadorEnVivo
              valorInicial={q}
              placeholder="Buscar por nombre o SKU…"
              conservar={actuales}
            />
            <div className="flex gap-1">
              {[
                { v: '', l: 'Todo' },
                { v: 'armado', l: 'Armados' },
                { v: 'simple', l: 'Simples' },
              ].map((x) => (
                <Link
                  key={x.v}
                  href={filtro({ clase: x.v, cat: '', cap: '' })}
                  scroll={false}
                  className={[
                    'rounded-md px-2.5 py-1.5 text-sm',
                    clase === x.v ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
                  ].join(' ')}
                >
                  {x.l}
                </Link>
              ))}
            </div>
          </div>
          {nivelesCategoria.map((n, i) => (
            <div key={n.padre ?? 'raiz'} className="flex flex-wrap items-center gap-1.5">
              <span className="w-28 shrink-0 text-xs text-stone-500">
                {i === 0 ? 'Categoría' : 'Subcategoría'}
              </span>
              <Link
                href={filtro({ cat: n.padre ? String(n.padre) : '', cap: '' })}
                scroll={false}
                className={chip(n.elegido === null)}
              >
                Todas
              </Link>
              {n.opciones.map((c) => (
                <Link
                  key={c.id}
                  href={filtro({ cat: String(c.id), cap: '' })}
                  scroll={false}
                  className={chip(n.elegido === c.id)}
                >
                  {c.nombre}
                </Link>
              ))}
            </div>
          ))}
          {cat && (capacidades.length > 1 || cap) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-28 shrink-0 text-xs text-stone-500">Capacidad</span>
              <Link href={filtro({ cap: '' })} scroll={false} className={chip(!cap)}>
                Todas
              </Link>
              {capacidades.map((v) => (
                <Link key={v} href={filtro({ cap: v })} scroll={false} className={chip(cap === v)}>
                  {v}
                </Link>
              ))}
            </div>
          )}
          {hayFiltros && (
            <p className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
              {filtradas.length === 0
                ? 'Nada de lo que hay en esta sede coincide con los filtros.'
                : `${numero(filtradas.length)} de ${numero(enTablas.length)} productos`}
              {/* Lo escrito en el buscador queda: se borra desde el casillero */}
              {(clase || cat || cap) && (
                <Link
                  href={filtro({ clase: '', cat: '', cap: '' })}
                  scroll={false}
                  className="underline underline-offset-2 hover:text-stone-900"
                >
                  Quitar filtros
                </Link>
              )}
            </p>
          )}
        </section>
      )}

      {/* ¿Qué dejé armado? — el panel de tranquilidad. Filtrando, una tabla sin
          coincidencias no se muestra. */}
      {(!hayFiltros || armadasVisibles.length > 0) && (
      <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
        <div className="flex flex-wrap items-baseline gap-3 border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">¿Qué dejé armado?</h2>
          <p className="text-xs text-stone-500">
            {hayFiltros && 'En toda la sede: '}
            {numero(totalLibres)} unidades listas · {numero(totalArmable)} más se
            podrían armar
            {escondidos > 0 && (
              <>
                {' '}· {numero(escondidos)}{' '}
                {escondidos === 1 ? 'producto está' : 'productos están'} en cero y no
                {escondidos === 1 ? ' figura' : ' figuran'} acá
              </>
            )}
          </p>
        </div>

        {conArmadas.length === 0 ? (
          <p className="py-8 text-center text-sm text-stone-400">
            {compuestos.length === 0
              ? 'Todavía no hay productos armados en el catálogo.'
              : 'No hay nada armado en esta sede. Lo que se puede armar está en el formulario de arriba.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col />
                <col className="w-24" />
                <col className="w-44" />
                <col className="w-28" />
                <col className="w-40" />
              </colgroup>
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Producto</th>
                  <th className="px-2 py-2 text-right font-normal">Listas</th>
                  <th className="px-2 py-2 text-right font-normal">Comprometidas</th>
                  <th className="px-2 py-2 text-right font-normal">Se pueden armar</th>
                  <th className="px-4 py-2 font-normal">Se corta con</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {armadasVisibles.map((c) => filaDe(c))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {simplesVisibles.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">
              {hayFiltros ? 'Productos simples' : 'Simples cerrados en packs'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Para sumar packs usá el formulario de arriba. Si el número está mal, tocá los
              packs y corregí el total.
              {!hayFiltros && ' Los que todavía no tienen packs aparecen al buscar o filtrar.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col />
                <col className="w-24" />
                <col className="w-44" />
              </colgroup>
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Producto</th>
                  <th className="px-2 py-2 text-right font-normal">Listas</th>
                  <th className="px-2 py-2 text-right font-normal">Comprometidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {simplesVisibles.map((c) => filaDe(c))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {pendientes.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3">
            <h2 className="font-medium">Órdenes anotadas</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Todavía no movieron stock. Se cierran cuando el armado está hecho.
            </p>
          </div>
          <div className="divide-y divide-stone-100">
            {pendientes.map((o) => (
              <div key={o.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{o.producto}</span>
                  <span className="text-xs text-stone-400">{o.sku}</span>
                  <span className="text-sm text-stone-600">
                    {numero(Number(o.cantidad_planificada))} unidades
                  </span>
                  <span className="text-xs text-stone-500">
                    {o.numero} · {o.sede} · {haceCuanto(o.created_at)}
                  </span>
                  {o.pedido && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
                      {o.pedido}
                    </span>
                  )}
                  <div className="ml-auto">
                    <CerrarOrden
                      ordenId={Number(o.id)}
                      numero={o.numero}
                      planificada={Number(o.cantidad_planificada)}
                      insumos={recetaDe.get(Number(o.variante_id)) ?? []}
                    />
                  </div>
                </div>
                {o.notas && <p className="mt-1 text-xs text-stone-500">{o.notas}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <FormDesarmar sedeId={Number(sede.id)} desarmables={desarmables} />

      <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3">
          <h2 className="font-medium">Últimos armados</h2>
        </div>
        {hechas.length === 0 ? (
          <p className="py-8 text-center text-sm text-stone-400">
            Todavía no registraste ningún armado.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                  <th className="px-4 py-2 font-normal">Orden</th>
                  <th className="px-2 py-2 font-normal">Producto</th>
                  <th className="px-2 py-2 text-right font-normal">Armadas</th>
                  <th className="px-2 py-2 text-right font-normal">Rotas</th>
                  <th className="px-2 py-2 text-right font-normal">Costo unitario</th>
                  <th className="px-4 py-2 font-normal">Cuándo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {hechas.map((o) => (
                  <tr key={o.id} className={o.estado === 'cancelada' ? 'text-stone-400' : undefined}>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {o.numero}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-xs ${COLOR_ESTADO[o.estado]}`}
                      >
                        {o.estado}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      {o.producto}
                      <span className="ml-2 text-xs text-stone-400">{o.sede}</span>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {numero(Number(o.cantidad_armada))}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {Number(o.rotas) > 0 ? (
                        <span className="text-amber-700">
                          {numero(Number(o.rotas))}
                          {o.pct_merma != null && (
                            <span className="ml-1 text-xs">({Number(o.pct_merma)}%)</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                      {o.costo_unitario ? pesosCosto(Number(o.costo_unitario)) : '—'}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-stone-500">
                      {fecha(o.fecha_cierre ?? o.fecha)}
                      {o.armado_por && (
                        <span className="ml-2 text-xs text-stone-400">{o.armado_por}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
