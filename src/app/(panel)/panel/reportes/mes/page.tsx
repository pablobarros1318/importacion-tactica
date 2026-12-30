import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, numero, hoyLocal, sumarDias, sumarMeses } from '@/lib/format'
import { conSangria, normalizarCategorias, type NodoCategoria } from '@/lib/categorias'
import { esCaja, nombreCaja, type Caja } from '@/lib/cajas'
import { SolapasReportes, Encabezado, Vacio } from '@/components/reportes/marco'
import { FormCajas } from '@/components/reportes/form-cajas'
import { BotonAnotarComision, FormComision } from '@/components/reportes/form-comision'

export const metadata = { title: 'Reporte del mes' }

type GastoCaja = {
  categoria: string
  /** La cuota de la impresora: se resta al final, aparte de los gastos comunes. */
  extraordinario: boolean
  /** Mercadería, flete y aduana: ya están en el costo de lo vendido. */
  en_costo: boolean
  comision: boolean
  total: number
}

type FilaCaja = {
  caja: Caja
  pedidos: number
  ventas: number
  costo: number
  sin_costo: number
  gastos: GastoCaja[]
}

type Comision = {
  porcentaje: number
  desde: string | null
  /** El porcentaje de este mes: el que se usó si ya está anotada. */
  pct_mes: number
  base: number
  calculada: number
  anotada: number | null
}

function cuentas(f: FilaCaja, com?: Comision | null) {
  const suma = (g: GastoCaja[]) => g.reduce((a, x) => a + Number(x.total), 0)
  const comunes = f.gastos.filter((g) => !g.en_costo && !g.extraordinario && !g.comision)
  const extra = f.gastos.filter((g) => !g.en_costo && g.extraordinario)
  const bruta = Number(f.ventas) - Number(f.costo)
  const antes = bruta - suma(comunes)
  // Lo anotado en Gastos manda; mientras no esté, se descuenta lo que daría.
  const enGastos = suma(f.gastos.filter((g) => g.comision))
  const comision =
    enGastos > 0 ? enGastos : f.caja === 'general' ? Number(com?.calculada ?? 0) : 0
  return {
    comunes,
    extra,
    bruta,
    antes,
    comision,
    comisionEnGastos: enGastos > 0,
    neta: antes - suma(extra) - comision,
    enCosto: suma(f.gastos.filter((g) => g.en_costo)),
  }
}

function mesLargo(iso: string): string {
  const [a, m] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(a, m - 1, 1)))
}

/**
 * El mes cerrado en una hoja, con las tres cajas por separado.
 *
 * Lumau y el 3D no se suman a la ganancia del negocio: cada uno vive de lo que
 * vende y paga lo suyo. La cuota de la impresora se resta al final del 3D para
 * que se vea si el mes la cubrió.
 */
export default async function ReporteMes({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>
}) {
  await requireAdmin()
  const { m } = await searchParams

  const actual = hoyLocal().slice(0, 7)
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m <= actual ? m : actual
  const primero = `${mes}-01`
  const anterior = sumarMeses(primero, -1)
  const siguiente = sumarMeses(primero, 1)
  const ultimo = mes === actual ? hoyLocal() : sumarDias(siguiente, -1)

  const supabase = await createClient()
  const [res, previo, catRes, cajasRes, comRes, comPrevRes] = await Promise.all([
    supabase.rpc('fn_reporte_mes', { p_mes: primero }),
    supabase.rpc('fn_reporte_mes', { p_mes: anterior }),
    supabase.from('categorias').select('id, padre_id, nombre, slug, orden'),
    supabase.from('v_categoria_caja').select('categoria_id, caja'),
    supabase.rpc('fn_comision_mes', { p_mes: primero }),
    supabase.rpc('fn_comision_mes', { p_mes: anterior }),
  ])

  const error = res.error ?? previo.error ?? catRes.error ?? cajasRes.error ?? comRes.error ?? comPrevRes.error
  if (error) console.error('[reporte del mes]', error.message)

  const filas = (res.data ?? []) as FilaCaja[]
  const com = (comRes.data ?? null) as Comision | null
  const comPrevia = (comPrevRes.data ?? null) as Comision | null
  const netaPrevia = new Map(
    ((previo.data ?? []) as FilaCaja[]).map((f) => [f.caja, cuentas(f, comPrevia).neta]),
  )
  const asignadas = new Map(
    (cajasRes.data ?? []).map((c) => [Number(c.categoria_id), String(c.caja)]),
  )
  const separado = [...asignadas.values()].some((c) => esCaja(c) && c !== 'general')
  const categorias = conSangria(
    normalizarCategorias((catRes.data ?? []) as NodoCategoria[]),
  ).map(({ cat, etiqueta }) => ({
    id: cat.id,
    etiqueta,
    raiz: cat.padre_id == null,
    caja: asignadas.get(cat.id) ?? '',
  }))

  const flecha =
    'rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm hover:bg-stone-50'

  return (
    <div className="space-y-6">
      <SolapasReportes actual="/panel/reportes/mes" />

      <Encabezado
        titulo="Reporte del mes"
        bajada="Lo que se vendió, menos lo que costó y menos los gastos. Lumau y el 3D van aparte: cada uno paga lo suyo con su propia caja."
      >
        <nav aria-label="Elegir el mes" className="flex items-center gap-2">
          <Link href={`/panel/reportes/mes?m=${anterior.slice(0, 7)}`} className={flecha} aria-label="Mes anterior">
            ←
          </Link>
          <span className="min-w-36 text-center font-medium first-letter:uppercase">
            {mesLargo(primero)}
          </span>
          {mes < actual && (
            <Link href={`/panel/reportes/mes?m=${siguiente.slice(0, 7)}`} className={flecha} aria-label="Mes siguiente">
              →
            </Link>
          )}
        </nav>
      </Encabezado>

      {error ? (
        <Vacio>
          No se pudo armar el reporte. Si es la primera vez, falta correr
          supabase/reporte-mensual.sql en Supabase.
        </Vacio>
      ) : (
        <>
          {!separado && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Todavía no elegiste qué categorías son de Lumau y cuáles de 3D: por
              ahora todas las ventas están sumadas en Importación Táctica. Se elige abajo de todo.
            </p>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-3">
            {filas.map((f) => (
              <TarjetaCaja
                key={f.caja}
                fila={f}
                com={com}
                previa={netaPrevia.get(f.caja) ?? 0}
                mesPrevio={mesLargo(anterior)}
              />
            ))}
          </div>

          <p className="text-xs text-stone-500">
            {mes === actual && 'El mes sigue abierto: los números van a cambiar. '}
            Cada venta cuenta en el mes en que salió el pedido, por lo que se cobró
            (o quedó a cuenta).{' '}
            <Link
              href={`/panel/reportes/gastos?desde=${primero}&hasta=${ultimo}`}
              className="underline underline-offset-4 hover:text-stone-900"
            >
              Ver y cargar los gastos de este mes
            </Link>
            .
          </p>

          {com && filas.length > 0 && (
            <SeccionComision
              com={com}
              enGastos={cuentas(filas[0], com).comisionEnGastos}
              mes={mes}
              cerrado={mes < actual}
              actual={actual}
            />
          )}

          <details className="rounded-lg border border-stone-200 bg-white px-4 py-3" open={!separado}>
            <summary className="cursor-pointer font-medium">
              Qué productos van a cada caja
            </summary>
            <p className="mt-1 mb-3 text-sm text-stone-500">
              Alcanza con elegir la categoría de arriba: las de adentro la siguen. El
              cambio vale también para los meses anteriores.
            </p>
            <FormCajas categorias={categorias} />
          </details>
        </>
      )}
    </div>
  )
}

function Renglon({
  etiqueta,
  monto,
  resta = false,
  fuerte = false,
}: {
  etiqueta: string
  monto: number
  resta?: boolean
  fuerte?: boolean
}) {
  return (
    <div
      className={[
        'flex justify-between gap-3 py-1.5',
        fuerte ? 'border-t border-stone-200 font-medium' : 'text-stone-600',
      ].join(' ')}
    >
      <dt>{etiqueta}</dt>
      <dd className="whitespace-nowrap tabular-nums">
        {resta && monto !== 0 ? `− ${pesos(monto)}` : pesos(monto)}
      </dd>
    </div>
  )
}

/** La comisión: cuánto es, cuánto da este mes y si ya pasó a Gastos. */
function SeccionComision({
  com,
  enGastos,
  mes,
  cerrado,
  actual,
}: {
  com: Comision
  enGastos: boolean
  mes: string
  cerrado: boolean
  actual: string
}) {
  const pct = `${Number(com.pct_mes).toLocaleString('es-AR')}%`
  const calculada = Number(com.calculada)
  const anotada = com.anotada == null ? null : Number(com.anotada)
  const nombreMes = mesLargo(`${mes}-01`)

  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-white px-4 py-4">
      <div>
        <h2 className="font-medium">Comisión de la vendedora</h2>
        <p className="mt-1 text-sm text-stone-500">
          Un porcentaje de la ganancia neta de Importación Táctica, después de todos sus
          gastos. Lumau y el 3D no comisionan.
        </p>
      </div>

      <FormComision
        porcentaje={Number(com.porcentaje)}
        desde={com.desde ? com.desde.slice(0, 7) : actual}
      />

      {Number(com.pct_mes) > 0 && (
        <div className="space-y-2 border-t border-stone-100 pt-3 text-sm">
          {anotada != null ? (
            <p>
              La comisión de {nombreMes} ya está en Gastos: <strong>{pesos(anotada)}</strong>.
              {Math.abs(anotada - calculada) > 0.01 &&
                ` Con los números de ahora, al ${pct} daría ${pesos(calculada)}.`}
            </p>
          ) : enGastos ? (
            <p>La comisión de {nombreMes} se cargó a mano en Gastos: vale ese monto.</p>
          ) : calculada > 0 ? (
            <p>
              {nombreMes}: {pct} de {pesos(com.base)} = <strong>{pesos(calculada)}</strong>.
              {!cerrado && ' Es lo que va hasta hoy; se anota cuando termina el mes.'}
            </p>
          ) : (
            <p>{nombreMes} no dejó ganancia: no hay comisión.</p>
          )}
          {cerrado && calculada > 0 && anotada == null && !enGastos && (
            <BotonAnotarComision mes={mes} texto={`Anotar ${pesos(calculada)} como gasto`} />
          )}
          {cerrado && calculada > 0 && anotada != null && Math.abs(anotada - calculada) > 0.01 && (
            <BotonAnotarComision mes={mes} texto={`Corregir a ${pesos(calculada)}`} />
          )}
        </div>
      )}
    </section>
  )
}

function TarjetaCaja({
  fila,
  com,
  previa,
  mesPrevio,
}: {
  fila: FilaCaja
  com: Comision | null
  previa: number
  mesPrevio: string
}) {
  const c = cuentas(fila, com)

  return (
    <section className="rounded-lg border border-stone-200 bg-white px-4 py-4">
      <h2 className="font-medium">{nombreCaja(fila.caja)}</h2>
      <p
        className={[
          'mt-1 text-2xl font-semibold tabular-nums',
          c.neta >= 0 ? 'text-emerald-700' : 'text-red-700',
        ].join(' ')}
      >
        {pesos(c.neta)}
      </p>
      <p className="text-xs text-stone-500">
        Ganancia neta · {mesPrevio}: {pesos(previa)}
      </p>

      <dl className="mt-3 text-sm">
        <Renglon
          etiqueta={`Ventas (${numero(fila.pedidos)} ${Number(fila.pedidos) === 1 ? 'pedido' : 'pedidos'})`}
          monto={Number(fila.ventas)}
        />
        <Renglon etiqueta="Costo de lo vendido" monto={Number(fila.costo)} resta />
        <Renglon etiqueta="Ganancia bruta" monto={c.bruta} fuerte />
        {c.comunes.map((g) => (
          <Renglon key={g.categoria} etiqueta={g.categoria} monto={Number(g.total)} resta />
        ))}
        {c.comunes.length === 0 && (
          <p className="py-1.5 text-stone-400">Sin gastos anotados.</p>
        )}
        {c.extra.length > 0 && (
          <>
            <Renglon etiqueta="Antes de lo extraordinario" monto={c.antes} fuerte />
            {c.extra.map((g) => (
              <Renglon key={g.categoria} etiqueta={g.categoria} monto={Number(g.total)} resta />
            ))}
          </>
        )}
        {c.comision > 0 && (
          <>
            <Renglon etiqueta="Antes de la comisión" monto={c.neta + c.comision} fuerte />
            <Renglon
              etiqueta={
                c.comisionEnGastos ? 'Comisión vendedora' : 'Comisión vendedora (sin anotar)'
              }
              monto={c.comision}
              resta
            />
          </>
        )}
        <Renglon etiqueta="Ganancia neta" monto={c.neta} fuerte />
      </dl>

      {c.enCosto > 0 && (
        <p className="mt-2 text-xs text-stone-500">
          Además se pagaron {pesos(c.enCosto)} de mercadería, insumos, flete o aduana. No
          se restan acá porque ya están en el costo de cada producto.
        </p>
      )}
      {Number(fila.sin_costo) > 0 && (
        <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
          {Number(fila.sin_costo) === 1
            ? 'Se vendió 1 producto sin costo cargado'
            : `Se vendieron ${numero(fila.sin_costo)} productos sin costo cargado`}
          : la ganancia real es menor.
        </p>
      )}
    </section>
  )
}
