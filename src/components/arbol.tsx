'use client'

import { createContext, useContext, useId, useState, type ReactNode } from 'react'

/**
 * Un árbol que se pliega, como el explorador de archivos de un editor: una
 * flechita por rama, una línea de sangría por nivel y "expandir / contraer
 * todo". Lo usan las variantes de un producto y los precios por nivel.
 */

type Estado = {
  /** Lo que se tocó a mano; lo demás sigue lo de `todo` o su valor inicial. */
  tocadas: Record<string, boolean>
  todo: boolean | null
}

const Contexto = createContext<{
  estado: Estado
  poner: (clave: string, abierta: boolean) => void
} | null>(null)

export function Arbol({ children, titulo }: { children: ReactNode; titulo?: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ tocadas: {}, todo: null })
  const poner = (clave: string, abierta: boolean) =>
    setEstado((e) => ({ ...e, tocadas: { ...e.tocadas, [clave]: abierta } }))
  const boton = 'text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline'

  return (
    <Contexto.Provider value={{ estado, poner }}>
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-1.5">
        {titulo}
        <span className="ml-auto flex gap-3">
          <button type="button" className={boton} onClick={() => setEstado({ tocadas: {}, todo: true })}>
            Expandir todo
          </button>
          <button type="button" className={boton} onClick={() => setEstado({ tocadas: {}, todo: false })}>
            Contraer todo
          </button>
        </span>
      </div>
      <div className="px-2 py-2 text-sm">{children}</div>
    </Contexto.Provider>
  )
}

export function RamaArbol({
  clave,
  titulo,
  detalle,
  acciones,
  debajo,
  inicial = false,
  esHoja = false,
  children,
}: {
  /** Única adentro del árbol: con ella se recuerda si está abierta. */
  clave: string
  titulo: ReactNode
  /** Lo que acompaña al título, en gris. También abre y cierra. */
  detalle?: ReactNode
  /** Botones y enlaces a la derecha: no abren ni cierran. */
  acciones?: ReactNode
  /** Se ve aunque la rama esté cerrada (el editor de precio). */
  debajo?: ReactNode
  inicial?: boolean
  /** Lo de adentro es el detalle de una variante: no lo toca "Expandir todo". */
  esHoja?: boolean
  children?: ReactNode
}) {
  const ctx = useContext(Contexto)
  const id = useId()
  if (!ctx) throw new Error('RamaArbol va adentro de Arbol')
  const { tocadas, todo } = ctx.estado
  const abierta = tocadas[clave] ?? (esHoja ? inicial : (todo ?? inicial))
  const plegable = !!children

  const cabeza = (
    <>
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        aria-hidden
        className={[
          'shrink-0 self-center text-stone-500 transition-transform',
          abierta ? 'rotate-90' : '',
          plegable ? '' : 'invisible',
        ].join(' ')}
      >
        <path d="m6 3.5 4.5 4.5L6 12.5" />
      </svg>
      <span>{titulo}</span>
      {detalle && <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-stone-500">{detalle}</span>}
    </>
  )
  const forma = 'flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1 text-left'

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 rounded px-1.5 hover:bg-stone-100">
        {plegable ? (
          <button
            type="button"
            aria-expanded={abierta}
            aria-controls={id}
            onClick={() => ctx.poner(clave, !abierta)}
            className={forma}
          >
            {cabeza}
          </button>
        ) : (
          <div className={forma}>{cabeza}</div>
        )}
        {acciones}
      </div>
      {debajo}
      {plegable && (
        // Se esconde en vez de sacarse: lo que se estaba escribiendo adentro
        // no se pierde al plegar.
        <div id={id} hidden={!abierta} className="ml-[0.8rem] border-l border-stone-200 pl-2 hover:border-stone-400">
          {children}
        </div>
      )}
    </div>
  )
}
