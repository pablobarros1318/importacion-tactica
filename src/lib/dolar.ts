import { createClient } from '@/lib/supabase/server'
import { hoyLocal } from '@/lib/format'

/**
 * El dólar blue del día.
 *
 * El costo de lo importado se guarda en dólares (`variantes.costo_usd`) y se
 * pasa a pesos con la cotización del día. La cotización se busca sola una vez
 * por día en dolarapi.com (blue, venta) y se guarda en `cotizaciones_dolar`;
 * al guardarla, la base revisa los márgenes y avisa por la campanita si algún
 * producto quedó abajo del mínimo. Los precios nunca se tocan.
 *
 * Si un día la API no contesta, se sigue usando el último dólar guardado. Si
 * ese día se cargó uno a mano desde Precios, el automático no lo pisa.
 */

export type Dolar = {
  venta: number
  fecha: string
  fuente: string
  actualizado_en: string
}

const API = 'https://dolarapi.com/v1/dolares/blue'
// Antes se traía el oficial con fuente 'dolarapi'. Si el día de hoy quedó
// guardado así, se reemplaza por el blue (una carga manual nunca se toca).
const FUENTE = 'dolarapi_blue'

// Una vez por día y por proceso: así navegar el panel no consulta la base ni
// la API en cada página.
let diaChequeado: string | null = null
let enCurso: Promise<void> | null = null

type Supabase = Awaited<ReturnType<typeof createClient>>

async function traerDeLaApi(): Promise<{ venta: number; compra: number | null } | null> {
  try {
    const r = await fetch(API, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!r.ok) return null
    const j = (await r.json()) as { venta?: number; compra?: number }
    const venta = Number(j.venta)
    if (!Number.isFinite(venta) || venta <= 0) return null
    const compra = Number(j.compra)
    return { venta, compra: Number.isFinite(compra) && compra > 0 ? compra : null }
  } catch (e) {
    console.error('[dolar] no se pudo traer la cotización —', (e as Error)?.message ?? e)
    return null
  }
}

async function chequear(supabase: Supabase, hoy: string) {
  const { data, error } = await supabase
    .from('cotizaciones_dolar')
    .select('fecha, fuente')
    .eq('fecha', hoy)
    .maybeSingle()

  if (error) {
    // La tabla todavía no existe (falta correr costo-en-dolares.sql): no
    // insistir en cada página.
    console.error('[dolar]', error.message)
    diaChequeado = hoy
    return
  }
  if (data && data.fuente !== 'dolarapi') {
    diaChequeado = hoy
    return
  }

  const cot = await traerDeLaApi()
  if (!cot) return // se reintenta en la próxima página

  const { error: e2 } = await supabase.rpc('fn_guardar_cotizacion', {
    p_fecha: hoy,
    p_venta: cot.venta,
    p_compra: cot.compra,
    p_fuente: FUENTE,
  })
  if (e2) console.error('[dolar] guardar —', e2.message)
  else diaChequeado = hoy
}

/** Se asegura de que esté el dólar de hoy. Barato si ya se chequeó. */
export async function asegurarDolarDelDia(supabase?: Supabase): Promise<void> {
  const hoy = hoyLocal()
  if (diaChequeado === hoy) return
  if (!enCurso) {
    const cliente = supabase ?? (await createClient())
    enCurso = chequear(cliente, hoy).finally(() => {
      enCurso = null
    })
  }
  await enCurso
}

/** El dólar vigente (el último cargado), buscando el de hoy si falta. */
export async function obtenerDolar(): Promise<Dolar | null> {
  const supabase = await createClient()
  await asegurarDolarDelDia(supabase)
  const { data } = await supabase
    .from('cotizaciones_dolar')
    .select('venta, fecha, fuente, actualizado_en')
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  return {
    venta: Number(data.venta),
    fecha: String(data.fecha),
    fuente: String(data.fuente),
    actualizado_en: String(data.actualizado_en),
  }
}

/** El margen mínimo para avisar (sobre el costo, en %). */
export async function obtenerMargenMinimo(): Promise<number> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('config_costos')
    .select('margen_minimo_pct')
    .eq('id', 1)
    .maybeSingle()
  return data ? Number(data.margen_minimo_pct) : 100
}

/** Costo en dólares, por variante, con el equivalente de hoy. */
export type CostoDolar = {
  variante_id: number
  sku: string
  costo_entrada: number | null
  costo_usd: number | null
  dolar_entrada: number | null
  parte_usd: number
  parte_ars: number
  costo_hoy: number | null
}

export async function costosEnDolares(): Promise<Map<number, CostoDolar>> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('v_costo_dolar')
    .select('variante_id, sku, costo_entrada, costo_usd, dolar_entrada, parte_usd, parte_ars, costo_hoy')
  if (error) console.error('[dolar] v_costo_dolar —', error.message)
  return new Map(
    ((data ?? []) as CostoDolar[]).map((c) => [
      Number(c.variante_id),
      {
        variante_id: Number(c.variante_id),
        sku: c.sku,
        costo_entrada: c.costo_entrada == null ? null : Number(c.costo_entrada),
        costo_usd: c.costo_usd == null ? null : Number(c.costo_usd),
        dolar_entrada: c.dolar_entrada == null ? null : Number(c.dolar_entrada),
        parte_usd: Number(c.parte_usd) || 0,
        parte_ars: Number(c.parte_ars) || 0,
        costo_hoy: c.costo_hoy == null ? null : Number(c.costo_hoy),
      },
    ]),
  )
}
