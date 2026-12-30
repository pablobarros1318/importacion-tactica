import Link from 'next/link'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { pesos, hoyLocal, sumarMeses } from '@/lib/format'
import {
  SolapasReportes,
  Encabezado,
  Metrica,
  Vacio,
  FiltroFechas,
} from '@/components/reportes/marco'

export const metadata = { title: 'Resultado' }

type Fila = {
  periodo: string
  cobrado: number
  /** Parte de lo vendido que se dio a cuenta corriente: no entró a la caja. */
  vendido_a_cuenta: number
  /** Pagos de cuentas corrientes que entraron en el período: suman a la caja. */
  a_cuenta: number
  costo_vendido: number
  bruto: number
  gastos_operativos: number
  gastos_mercaderia: number
  gastos_total: number
  resultado: number
  caja: number
}

type CajaMes = {
  caja: string
  ventas: number
  fiado: number
  costo: number
  gastos: { en_costo: boolean; total: number }[]
}

/** Lo que es de Lumau y del 3D, para sacarlo de las cuentas del negocio. */
function sumarOtras(cajas: CajaMes[]) {
  const t = { ventas: 0, fiado: 0, costo: 0, operativos: 0, mercaderia: 0 }
  for (const c of cajas) {
    if (c.caja === 'general') continue
    t.ventas += Number(c.ventas)
    t.fiado += Number(c.fiado)
    t.costo += Number(c.costo)
    for (const g of c.gastos) t[g.en_costo ? 'mercaderia' : 'operativos'] += Number(g.total)
  }
  return t
}

function mesLargo(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(a, m - 1, d)))
}

/**
 * El cuadro de resultados.
 *
 * Dos números que la gente confunde todo el tiempo, y que acá viven separados
 * porque responden preguntas distintas:
 *
 *   RESULTADO — ¿el negocio gana plata? Lo cobrado menos lo que costó la
 *               mercadería que salió menos los gastos del negocio. No se mueve
 *               por cuándo pagaste el embarque.
 *   CAJA      — ¿cuánta plata te quedó? Lo cobrado menos todo lo que saliste a
 *               pagar. El mes que llega un embarque se hunde, y el mes que lo
 *               vendés sube. Es así y está bien: es caja, no resultado.
 *
 * La cuenta corriente sigue la misma lógica: lo que se da a cuenta es venta
 * (resultado) el día que sale, pero entra a la caja el día que lo pagan. La
 * caja viene calculada de la base para no repetir esa regla acá.
 */
export default async function Resultado({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string }>
}) {
  await requireAdmin()
  const sp = await searchParams

  const hoy = hoyLocal()
  const esISO = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v)
  const desde = esISO(sp.desde) ? sp.desde! : sumarMeses(hoy, -11)
  const hasta = esISO(sp.hasta) ? sp.hasta! : hoy

  const supabase = await createClient()
  const [{ data, error }, otrasRes] = await Promise.all([
    supabase.rpc('fn_reporte_resultado', {
      p_desde: desde,
      p_hasta: hasta,
      p_granularidad: 'mes',
    }),
    // Falla sola si todavía no se corrió supabase/reporte-mensual.sql: ahí
    // sigue mostrando todo junto, y lo dice.
    supabase.rpc('fn_cajas_por_mes', { p_desde: desde, p_hasta: hasta }),
  ])
  const separado = !otrasRes.error
  const otras = new Map(
    ((otrasRes.data ?? []) as { periodo: string; cajas: CajaMes[] }[]).map((m) => [
      String(m.periodo).slice(0, 7),
      sumarOtras(m.cajas),
    ]),
  )

  if (error) console.error('[resultado]', error.message)

  // La base trae el negocio entero; acá se le saca lo de Lumau y el 3D.
  const filas = ((data ?? []) as Fila[]).map((f) => {
    const o = otras.get(String(f.periodo).slice(0, 7)) ?? sumarOtras([])
    const gastosOtras = o.operativos + o.mercaderia
    return {
      periodo: f.periodo,
      cobrado: Number(f.cobrado) - o.ventas,
      vendido_a_cuenta: Number(f.vendido_a_cuenta ?? 0) - o.fiado,
      a_cuenta: Number(f.a_cuenta ?? 0),
      costo_vendido: Number(f.costo_vendido) - o.costo,
      bruto: Number(f.bruto) - (o.ventas - o.costo),
      gastos_operativos: Number(f.gastos_operativos) - o.operativos,
      gastos_mercaderia: Number(f.gastos_mercaderia) - o.mercaderia,
      gastos_total: Number(f.gastos_total) - gastosOtras,
      resultado: Number(f.resultado) - (o.ventas - o.costo - o.operativos),
      caja: Number(f.caja) - (o.ventas - o.fiado - gastosOtras),
    }
  })

  const suma = (k: keyof Fila) =>
    filas.reduce((a, f) => a + (f[k] as number), 0)

  const cobrado = suma('cobrado')
  const costo = suma('costo_vendido')
  const operativos = suma('gastos_operativos')
  const resultado = cobrado - costo - operativos
  const caja = suma('caja')
  const fiado = suma('vendido_a_cuenta')
  const pagosCuenta = suma('a_cuenta')
  const margenPct = cobrado > 0 ? Math.round((resultado / cobrado) * 1000) / 10 : null

  return (
    <div className="space-y-6">
      <SolapasReportes actual="/panel/reportes/resultado" />

      <Encabezado
        titulo="Resultado"
        bajada="Lo que entró, lo que costó la mercadería que salió y lo que se gastó en hacerla salir. Mes por mes."
      />

      <p className="text-sm text-stone-600">
        {separado ? (
          <>
            Es sólo <strong className="font-medium">Importación Táctica</strong>: Lumau y el 3D
            están en{' '}
            <Link href="/panel/reportes/mes" className="underline underline-offset-4">
              Mes
            </Link>
            . Los pagos de cuentas corrientes entran todos acá, porque no dicen de qué
            producto son.
          </>
        ) : (
          'Incluye Lumau y el 3D: para separarlos falta correr supabase/reporte-mensual.sql en Supabase.'
        )}
      </p>

      <FiltroFechas
        desde={desde}
        hasta={hasta}
        hoy={hoy}
        reset="/panel/reportes/resultado"
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metrica
          valor={pesos(cobrado)}
          etiqueta={fiado > 0 ? `Vendido · ${pesos(fiado)} a cuenta` : 'Entró (lo cobrado)'}
        />
        <Metrica valor={pesos(costo + operativos)} etiqueta="Costó (mercadería vendida + gastos)" tenue />
        <Metrica
          valor={pesos(resultado)}
          etiqueta={margenPct != null ? `Resultado · ${margenPct}% de lo que entró` : 'Resultado'}
          tono={resultado >= 0 ? 'bueno' : 'malo'}
        />
        <Metrica
          valor={pesos(caja)}
          etiqueta={
            fiado > 0 || pagosCuenta > 0
              ? `Caja: lo que entró (con ${pesos(pagosCuenta)} de pagos a cuenta) menos todo lo pagado`
              : 'Caja: lo cobrado menos todo lo pagado'
          }
          tono={caja >= 0 ? 'bueno' : 'malo'}
        />
      </div>

      {/* Esta explicación no es decorativa: sin ella, el mes que se paga un
          embarque parece una catástrofe y el siguiente parece un milagro. */}
      <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
        <p>
          <strong className="font-medium text-stone-900">Resultado</strong> y{' '}
          <strong className="font-medium text-stone-900">caja</strong> no son lo
          mismo y casi nunca dan igual.
        </p>
        <p className="mt-1">
          El resultado cuenta la mercadería <em>cuando la vendés</em>, al costo
          que tenía ese día. La caja la cuenta <em>cuando la pagás</em>. Por eso
          el mes que llega un embarque la caja se va abajo aunque el negocio
          esté ganando, y el mes que lo vendés vuelve a subir.
        </p>
        <p className="mt-1">
          Con la <strong className="font-medium text-stone-900">cuenta corriente</strong>{' '}
          pasa lo mismo: lo que se da a cuenta es venta el día que sale, pero a
          la caja entra recién cuando el cliente lo paga. Esos pagos son la
          columna <em>A cuenta</em>.
        </p>
      </div>

      {filas.length === 0 ? (
        <Vacio>
          No hay ventas ni gastos en ese período.{' '}
          <Link href="/panel/reportes/gastos" className="underline underline-offset-4">
            Anotá un gasto
          </Link>{' '}
          para empezar.
        </Vacio>
      ) : (
        <section className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full min-w-[58rem] text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs text-stone-500">
                <th className="px-4 py-2 font-normal">Mes</th>
                <th className="px-2 py-2 text-right font-normal">Cobrado</th>
                <th className="px-2 py-2 text-right font-normal">A cuenta</th>
                <th className="px-2 py-2 text-right font-normal">Costo de lo vendido</th>
                <th className="px-2 py-2 text-right font-normal">Bruto</th>
                <th className="px-2 py-2 text-right font-normal">Gastos</th>
                <th className="px-2 py-2 text-right font-normal">Resultado</th>
                <th className="px-4 py-2 text-right font-normal">Caja</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filas.map((f) => (
                <tr key={f.periodo} data-mes={f.periodo}>
                  <td className="px-4 py-2 whitespace-nowrap">{mesLargo(f.periodo)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {pesos(f.cobrado)}
                    {f.vendido_a_cuenta > 0 && (
                      <span
                        className="block text-xs text-stone-400"
                        title="Vendido a cuenta corriente: cuenta para el resultado, entra a la caja cuando lo pagan"
                      >
                        {pesos(f.vendido_a_cuenta)} fiado
                      </span>
                    )}
                  </td>
                  <td
                    className="px-2 py-2 text-right tabular-nums text-indigo-700"
                    title="Pagos de cuentas corrientes que entraron este mes: suman a la caja"
                  >
                    {f.a_cuenta > 0 ? `+${pesos(f.a_cuenta)}` : <span className="text-stone-300">—</span>}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                    {pesos(f.costo_vendido)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-stone-600">
                    {pesos(f.bruto)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                    {pesos(f.gastos_operativos)}
                    {f.gastos_mercaderia > 0 && (
                      <span
                        className="ml-1 text-xs text-stone-400"
                        title="Mercadería comprada: sale de la caja, no del resultado"
                      >
                        +{pesos(f.gastos_mercaderia)} merc.
                      </span>
                    )}
                  </td>
                  <td
                    className={`px-2 py-2 text-right tabular-nums font-medium ${
                      f.resultado >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {pesos(f.resultado)}
                  </td>
                  <td
                    className={`px-4 py-2 text-right tabular-nums ${
                      f.caja >= 0 ? 'text-stone-700' : 'text-red-700'
                    }`}
                  >
                    {pesos(f.caja)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="text-xs text-stone-500">
        Las ventas son las entregadas y por lo que realmente se cobró, igual que
        en el reporte de Ventas. El costo es el que cada producto tenía el día
        que salió, no el de hoy.
      </p>
    </div>
  )
}
