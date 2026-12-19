'use client'

import { useMemo, useState } from 'react'
import { TablaSedes, type FilaSedes, type SedeColumna } from '@/components/stock/tabla-sedes'

const MAX_RESULTADOS = 10

/** Sin acentos y en minúscula: "monte" encuentra "Mónte". */
const normalizar = (t: string) =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

/**
 * Consulta rápida del inicio: se escribe un producto y aparece cuánto hay en
 * cada sede. A diferencia del tablero que había antes, no muestra nada hasta
 * que se busca, y sí muestra lo que está en cero: si se pregunta por un
 * producto, "no hay en ningún lado" también es una respuesta.
 */
export function BuscadorStock({
  filas,
  sedes,
}: {
  filas: FilaSedes[]
  sedes: SedeColumna[]
}) {
  const [texto, setTexto] = useState('')

  const indice = useMemo(
    () => filas.map((f) => ({ fila: f, heno: normalizar(`${f.nombre} ${f.sku}`) })),
    [filas],
  )

  const q = normalizar(texto)
  const encontrados = useMemo(() => {
    if (!q) return []
    // Todas las palabras tienen que estar: "jer 10" encuentra "Jeringa · JER-10ML".
    const partes = q.split(/\s+/).filter(Boolean)
    return indice.filter((x) => partes.every((p) => x.heno.includes(p))).map((x) => x.fila)
  }, [indice, q])

  return (
    <div className="space-y-3">
      <input
        type="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Buscá un producto por nombre o SKU…"
        aria-label="Buscar disponibilidad de un producto"
        autoComplete="off"
        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 focus:ring-1 focus:ring-stone-900"
      />

      {q && (
        <>
          <TablaSedes
            filas={encontrados.slice(0, MAX_RESULTADOS)}
            sedes={sedes}
            titulo="Total"
            vacio={`No hay ningún producto que coincida con “${texto.trim()}”.`}
          />
          {encontrados.length > MAX_RESULTADOS && (
            <p className="text-xs text-stone-500">
              Se muestran {MAX_RESULTADOS} de {encontrados.length}. Escribí algo más
              para achicar la búsqueda.
            </p>
          )}
        </>
      )}
    </div>
  )
}
