'use client'

import { Fragment, useId, useRef, useState } from 'react'
import type { Anuncio } from '@/lib/anuncios'
import { getImageProps } from 'next/image'
import { Foto } from '@/components/foto'
import { sePuedeAchicar } from '@/lib/imagenes'
import { Destello, Monograma } from '@/components/marca'
import { retrasoDe, useRevelar } from '@/components/portal/revelar'

/** Cuánto queda cada lámina al frente antes de pasar a la siguiente. */
const DURACION_MS = 7000

/**
 * Los anuncios de la landing: manifiesto, promociones, novedades. Las láminas
 * salen de `src/lib/anuncios.ts`.
 *
 * De borde a borde, como la portada. Pasan solas: la rayita dorada del punto
 * activo se va llenando y, cuando termina, pasa a la siguiente. Se queda quieta
 * con el mouse encima o con el foco adentro, y no corre si el sistema pide
 * menos movimiento (la animación de la rayita no existe y nunca termina). En
 * el celular se desliza con el dedo.
 *
 * Las láminas están apiladas en la misma celda de una grilla: el carrusel toma
 * la altura de la más alta y el cambio es un fundido, no un corrimiento.
 */
export function CarruselAnuncios({
  anuncios,
  compacto = false,
  etiqueta = 'Novedades y promociones',
}: {
  anuncios: Anuncio[]
  /** La versión baja, de la mitad de alto: la de las novedades. */
  compacto?: boolean
  /** Cómo se anuncia el carrusel a quien no lo ve (con más de una lámina). */
  etiqueta?: string
}) {
  const [elegida, setActual] = useState(0)
  const [quieto, setQuieto] = useState(false)
  const toque = useRef<{ x: number; y: number } | null>(null)
  // Las animaciones de la lámina arrancan cuando el banner asoma en pantalla:
  // está más abajo de la portada y si corrieran al cargar ya habrían terminado.
  const [ref, visto] = useRevelar<HTMLElement>()
  const n = anuncios.length
  if (n === 0) return null
  // Si la lista se achica (se borró una lámina con la página abierta), la
  // elegida puede quedar fuera: se vuelve a la primera en vez de romper.
  const actual = elegida < n ? elegida : 0

  const ir = (i: number) => setActual(((i % n) + n) % n)
  const actualTema = anuncios[actual].tipo === 'texto' ? anuncios[actual].tema : 'oscuro'
  const sobreClaro = actualTema === 'claro'

  return (
    <section
      ref={ref}
      aria-roledescription={n > 1 ? 'carrusel' : undefined}
      aria-label={n > 1 ? etiqueta : undefined}
      className="relative -mx-4 overflow-hidden sm:-mx-6 lg:-mx-10"
      onMouseEnter={() => setQuieto(true)}
      onMouseLeave={() => setQuieto(false)}
      onFocus={() => setQuieto(true)}
      onBlur={() => setQuieto(false)}
      onTouchStart={(e) =>
        (toque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })
      }
      onTouchEnd={(e) => {
        if (toque.current == null) return
        const dx = e.changedTouches[0].clientX - toque.current.x
        const dy = e.changedTouches[0].clientY - toque.current.y
        toque.current = null
        // Sólo si el gesto fue de costado: deslizando la página hacia abajo
        // con el dedo un poco torcido no tiene que cambiar la lámina.
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          ir(actual + (dx < 0 ? 1 : -1))
        }
      }}
      onTouchCancel={() => (toque.current = null)}
    >
      <div className="grid">
        {anuncios.map((a, i) => (
          <div
            key={a.id}
            data-activa={i === actual && visto}
            aria-hidden={i !== actual}
            aria-roledescription={n > 1 ? 'lámina' : undefined}
            aria-label={n > 1 ? `${i + 1} de ${n}` : undefined}
            className={[
              'anuncio col-start-1 row-start-1 transition-[opacity,visibility] duration-700',
              i === actual ? 'visible opacity-100' : 'invisible opacity-0',
            ].join(' ')}
          >
            {a.tipo === 'imagen' ? (
              <LaminaImagen a={a} activa={i === actual} compacto={compacto} />
            ) : compacto ? (
              <LaminaCompacta a={a} />
            ) : (
              <LaminaTexto a={a} />
            )}
          </div>
        ))}
      </div>

      {n > 1 && visto && (
        <>
          {(['anterior', 'siguiente'] as const).map((lado) => (
            <button
              key={lado}
              type="button"
              onClick={() => ir(actual + (lado === 'siguiente' ? 1 : -1))}
              aria-label={lado === 'siguiente' ? 'Anuncio siguiente' : 'Anuncio anterior'}
              className={[
                'absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur transition md:flex',
                lado === 'siguiente' ? 'right-8 lg:right-10' : 'left-8 lg:left-10',
                sobreClaro
                  ? 'border-oro-claro/70 bg-crema-hueso/60 text-tinta hover:bg-crema-hueso'
                  : 'border-crema/20 bg-black/20 text-crema-hueso hover:bg-black/40',
              ].join(' ')}
            >
              <span aria-hidden>{lado === 'siguiente' ? '›' : '‹'}</span>
            </button>
          ))}

          <div
            className={[
              'absolute inset-x-0 z-10 flex justify-center gap-2',
              compacto ? 'bottom-3 sm:bottom-5' : 'bottom-5 sm:bottom-8',
            ].join(' ')}
          >
            {anuncios.map((a, i) => (
              <button
                key={a.id}
                type="button"
                onClick={() => ir(i)}
                aria-label={`Ver anuncio ${i + 1}`}
                aria-current={i === actual}
                className={[
                  'relative h-1 overflow-hidden rounded-full transition-all duration-500',
                  i === actual ? 'w-10' : 'w-4',
                  sobreClaro ? 'bg-tinta/15 hover:bg-tinta/30' : 'bg-crema/25 hover:bg-crema/50',
                ].join(' ')}
              >
                {i === actual && (
                  <span
                    // La clave reinicia la rayita cada vez que se llega a esta lámina.
                    key={actual}
                    className="progreso absolute inset-0 rounded-full bg-oro"
                    style={{
                      ['--t' as string]: `${DURACION_MS}ms`,
                      animationPlayState: quieto ? 'paused' : 'running',
                    }}
                    onAnimationEnd={() => ir(actual + 1)}
                  />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** Un texto con partes entre **dobles asteriscos** que salen en otro color. */
function ConResaltado({ texto, clase }: { texto: string; clase: string }) {
  return (
    <>
      {texto.split(/\*\*(.+?)\*\*/g).map((parte, i) =>
        i % 2 === 1 ? (
          <span key={i} className={clase}>
            {parte}
          </span>
        ) : (
          <Fragment key={i}>{parte}</Fragment>
        ),
      )}
    </>
  )
}

function LaminaTexto({ a }: { a: Extract<Anuncio, { tipo: 'texto' }> }) {
  const claro = a.tema === 'claro'

  return (
    <div
      className={[
        'relative flex h-full flex-col overflow-hidden px-6 pb-12 pt-12 sm:px-12 sm:pb-16 sm:pt-16 lg:px-20',
        claro
          ? 'bg-[radial-gradient(ellipse_at_70%_40%,var(--color-crema-hueso),var(--color-crema)_55%,var(--color-oro-palido))] text-tinta'
          : 'bg-tinta text-crema-hueso',
      ].join(' ')}
    >
      {/* El marco dorado doble del posteo. */}
      <div
        aria-hidden
        className={[
          'pointer-events-none absolute inset-3 border sm:inset-5',
          claro ? 'border-oro-claro/80' : 'border-oro/30',
        ].join(' ')}
      />
      <div
        aria-hidden
        className={[
          'pointer-events-none absolute inset-[18px] border sm:inset-[26px]',
          claro ? 'border-oro-claro/35' : 'border-oro/10',
        ].join(' ')}
      />
      {!claro && (
        <>
          <div aria-hidden className="pointer-events-none absolute -left-20 top-0 h-96 w-96 rounded-full bg-oro/15 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-oro-claro/10 blur-3xl" />
        </>
      )}

      <div className="relative mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 md:grid-cols-[1.15fr_1fr]">
        <div>
          {a.etiqueta && (
            <p
              className={[
                'entra mb-4 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.24em]',
                claro ? 'text-oro-oscuro' : 'text-oro-claro',
              ].join(' ')}
            >
              <Destello size={10} className="text-oro" />
              {a.etiqueta}
            </p>
          )}
          <h2 className="titulo leading-[0.95]">
            <span className="entra block text-4xl sm:text-5xl lg:text-6xl" style={retrasoDe(100)}>
              {a.titulo}
            </span>
            {a.destacado && (
              <span
                className="entra block bg-gradient-to-r from-oro-oscuro via-oro to-oro-oscuro bg-clip-text pb-2 text-6xl italic text-transparent sm:text-7xl lg:text-8xl"
                style={retrasoDe(250)}
              >
                {a.destacado}
              </span>
            )}
          </h2>

          <div className="entra mt-5 max-w-md" style={retrasoDe(400)}>
            <div className="filete">
              <Destello size={12} />
            </div>
          </div>

          {a.bajada && (
            <p
              className={[
                'entra mt-5 max-w-md text-lg leading-relaxed sm:text-xl',
                claro ? 'text-tinta/85' : 'text-crema/75',
              ].join(' ')}
              style={retrasoDe(520)}
            >
              <ConResaltado
                texto={a.bajada}
                clase={claro ? 'font-semibold text-oro-oscuro' : 'font-medium text-oro-claro'}
              />
            </p>
          )}

          {a.boton && (
            <a
              href={a.boton.href}
              className={[
                'entra mt-8 inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-medium transition',
                claro
                  ? 'bg-tinta text-crema-hueso hover:bg-tinta/90'
                  : 'bg-oro text-tinta hover:bg-oro-claro',
              ].join(' ')}
              style={retrasoDe(650)}
            >
              {a.boton.texto}
              <span aria-hidden>→</span>
            </a>
          )}
        </div>

        {a.foto ? (
          <FotoLamina src={a.foto} alt={a.fotoAlt ?? ''} claro={claro} />
        ) : a.ilustracion === 'frascos' ? (
          <Frascos claro={claro} />
        ) : null}
        {!a.foto && a.ilustracion === 'monograma' && (
          <div className="entra relative hidden items-center justify-center md:flex" style={retrasoDe(300)}>
            <div
              aria-hidden
              className="absolute h-72 w-72 animate-[spin_40s_linear_infinite] rounded-full border border-dashed border-oro/30 motion-reduce:animate-none"
            />
            <div aria-hidden className="absolute h-56 w-56 rounded-full bg-oro/10 blur-2xl" />
            <Monograma className="relative h-52 w-52" />
          </div>
        )}
      </div>

      {(a.pie || a.subpie) && (
        <div className="entra relative mt-10 text-center" style={retrasoDe(800)}>
          {a.pie && (
            <p
              className={[
                'flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] uppercase tracking-[0.35em] sm:text-sm',
                claro ? 'text-tinta' : 'text-crema-hueso',
              ].join(' ')}
            >
              {a.pie.map((p, i) => (
                <Fragment key={p}>
                  {i > 0 && <span aria-hidden className="text-oro">•</span>}
                  <span>{p}</span>
                </Fragment>
              ))}
            </p>
          )}
          {a.subpie && (
            <p
              className={[
                'mt-2 text-[11px] font-medium uppercase tracking-[0.35em]',
                claro ? 'text-oro-oscuro' : 'text-oro-claro',
              ].join(' ')}
            >
              {a.subpie}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * La lámina de texto en versión baja, para las novedades: de la mitad de alto
 * que la portada. El texto a la izquierda en una sola tanda —el título y su
 * destacado en el mismo renglón si entran— y a la derecha la foto o el botón.
 * El pie y los dibujos grandes no entran: es un aviso, no un manifiesto.
 */
function LaminaCompacta({ a }: { a: Extract<Anuncio, { tipo: 'texto' }> }) {
  const claro = a.tema === 'claro'

  return (
    <div
      className={[
        'relative flex h-full overflow-hidden px-6 pb-12 pt-10 sm:px-12 sm:py-14 lg:px-20 lg:py-16',
        claro
          ? 'bg-[radial-gradient(ellipse_at_70%_40%,var(--color-crema-hueso),var(--color-crema)_55%,var(--color-oro-palido))] text-tinta'
          : 'fondo-portada text-crema-hueso',
      ].join(' ')}
    >
      <div
        aria-hidden
        className={[
          'pointer-events-none absolute inset-3 border sm:inset-4',
          claro ? 'border-oro-claro/80' : 'border-oro/30',
        ].join(' ')}
      />

      <div className="relative mx-auto flex w-full max-w-6xl flex-col items-start gap-6 md:flex-row md:items-center md:justify-between md:gap-10">
        <div className="min-w-0">
          {a.etiqueta && (
            <p
              className={[
                'entra mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.24em]',
                claro ? 'text-oro-oscuro' : 'text-oro-claro',
              ].join(' ')}
            >
              <Destello size={10} className="text-oro" />
              {a.etiqueta}
            </p>
          )}
          <h2 className="titulo text-3xl leading-tight sm:text-4xl lg:text-5xl">
            <span className="entra inline-block" style={retrasoDe(100)}>
              {a.titulo}
            </span>
            {a.destacado && (
              <>
                {' '}
                <span
                  className="entra inline-block bg-gradient-to-r from-oro-oscuro via-oro to-oro-oscuro bg-clip-text pr-1 italic text-transparent"
                  style={retrasoDe(250)}
                >
                  {a.destacado}
                </span>
              </>
            )}
          </h2>
          {a.bajada && (
            <p
              className={[
                'entra mt-4 max-w-xl text-base leading-relaxed sm:text-lg',
                claro ? 'text-tinta/80' : 'text-crema/75',
              ].join(' ')}
              style={retrasoDe(400)}
            >
              <ConResaltado
                texto={a.bajada}
                clase={claro ? 'font-semibold text-oro-oscuro' : 'font-medium text-oro-claro'}
              />
            </p>
          )}
        </div>

        {(a.foto || a.boton) && (
          <div className="flex shrink-0 items-center gap-6">
            {a.foto && (
              <Foto
                src={a.foto}
                alt={a.fotoAlt ?? ''}
                sizes="384px"
                className="sube hidden h-36 w-auto object-contain drop-shadow-[0_14px_18px_rgba(35,38,44,0.15)] md:block lg:h-52"
                style={retrasoDe(250)}
              />
            )}
            {a.boton && (
              <a
                href={a.boton.href}
                className={[
                  'entra inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium whitespace-nowrap transition',
                  claro
                    ? 'bg-tinta text-crema-hueso hover:bg-tinta/90'
                    : 'bg-oro text-tinta hover:bg-oro-claro',
                ].join(' ')}
                style={retrasoDe(550)}
              >
                {a.boton.texto}
                <span aria-hidden>→</span>
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * La foto de la derecha de una lámina de texto: sube como los frascos
 * dibujados, queda flotando y se apoya sobre una sombra en la "mesa".
 */
function FotoLamina({ src, alt, claro }: { src: string; alt: string; claro: boolean }) {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-lg">
      <div
        aria-hidden
        className={[
          'absolute inset-x-10 bottom-0 h-8 rounded-[50%] blur-xl',
          claro ? 'bg-tinta/15' : 'bg-black/50',
        ].join(' ')}
      />
      <div className="sube relative" style={retrasoDe(250)}>
        <Foto
          src={src}
          alt={alt}
          sizes="(min-width: 1024px) 512px, (min-width: 448px) 448px, 100vw"
          className="h-auto w-full object-contain drop-shadow-[0_20px_25px_rgba(35,38,44,0.12)]"
        />
      </div>
    </div>
  )
}

/**
 * Cinco atomizadores de vidrio, del más bajo al más alto, como en el posteo.
 * Dibujados en SVG: no pesan nada y se apoyan igual sobre la crema o la tinta.
 */
function Frascos({ claro }: { claro: boolean }) {
  // El largo del cuerpo de cada uno; la tapa y la válvula miden lo mismo.
  const cuerpos = [70, 110, 150, 190, 230]
  return (
    <div className="relative flex items-end justify-center gap-3 pb-2 sm:gap-5">
      {/* La sombra sobre la mesa. */}
      <div
        aria-hidden
        className={[
          'absolute inset-x-4 -bottom-1 h-6 rounded-[50%] blur-md',
          claro ? 'bg-tinta/10' : 'bg-black/40',
        ].join(' ')}
      />
      {cuerpos.map((c, i) => (
        <div key={c} className="sube relative" style={retrasoDe(250 + i * 140)}>
          <Frasco claro={claro} cuerpo={c} />
        </div>
      ))}
    </div>
  )
}

function Frasco({ claro, cuerpo }: { claro: boolean; cuerpo: number }) {
  const id = useId()
  const alto = 55 + cuerpo
  const borde = claro ? 'rgb(35 38 44 / 0.22)' : 'rgb(255 253 250 / 0.3)'
  const metal = claro ? 'rgb(35 38 44 / 0.55)' : 'rgb(227 200 122 / 0.8)'
  const tubo = `M20 55 C 21 ${55 + cuerpo * 0.4}, 17 ${55 + cuerpo * 0.7}, 21 ${alto - 6}`
  return (
    <svg
      viewBox={`0 0 40 ${alto}`}
      className="h-auto w-7 overflow-visible sm:w-9 lg:w-11"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}v`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={claro ? 0.85 : 0.25} />
          <stop offset="0.35" stopColor="#fff" stopOpacity={claro ? 0.2 : 0.05} />
          <stop offset="0.7" stopColor="#fff" stopOpacity={claro ? 0.45 : 0.12} />
          <stop offset="1" stopColor="#fff" stopOpacity={claro ? 0.1 : 0.02} />
        </linearGradient>
      </defs>
      {/* Tapa */}
      <rect x="6" y="0.5" width="28" height="30" rx="4" fill={`url(#${id}v)`} stroke={borde} />
      <rect x="10" y="4" width="3" height="22" rx="1.5" fill="#fff" opacity="0.7" />
      {/* Válvula con su rosca */}
      <rect x="8" y="30" width="24" height="18" rx="2" fill={`url(#${id}v)`} stroke={borde} />
      {[34, 38, 42].map((y) => (
        <line key={y} x1="9" x2="31" y1={y} y2={y} stroke={borde} />
      ))}
      <rect x="16" y="48" width="8" height="7" fill={metal} />
      {/* Cuerpo */}
      <rect x="5" y="55" width="30" height={cuerpo - 0.5} rx="5" fill={`url(#${id}v)`} stroke={borde} />
      <rect x="9" y="62" width="3" height={cuerpo - 16} rx="1.5" fill="#fff" opacity={claro ? 0.8 : 0.35} />
      {/* El tubito de adentro */}
      <path d={tubo} fill="none" stroke="#fff" strokeOpacity={claro ? 0.95 : 0.5} strokeWidth="1.6" />
      <path d={tubo} fill="none" stroke={borde} strokeWidth="0.5" />
    </svg>
  )
}

function LaminaImagen({
  a,
  activa,
  compacto,
}: {
  a: Extract<Anuncio, { tipo: 'imagen' }>
  activa: boolean
  compacto: boolean
}) {
  // Dos fotos distintas según el ancho: <picture>, con las medidas de next/image.
  const props = (src: string) =>
    getImageProps({
      src,
      alt: a.alt,
      sizes: '100vw',
      width: 1920,
      height: 1080,
      loading: activa ? 'eager' : 'lazy',
      unoptimized: !sePuedeAchicar(src),
    }).props
  const movil = a.srcMovil ? props(a.srcMovil) : null
  const foto = (
    <picture>
      {movil && (
        <source media="(max-width: 640px)" srcSet={movil.srcSet ?? movil.src} sizes="100vw" />
      )}
      <img
        {...props(a.src)}
        alt={a.alt}
        className="acerca h-full w-full object-cover"
      />
    </picture>
  )
  return (
    // En la versión baja la altura la pone la lámina y la foto se recorta
    // para llenarla: por eso conviene que venga bien apaisada.
    <div className={['overflow-hidden bg-tinta', compacto ? 'h-52 sm:h-64 lg:h-80' : 'h-full'].join(' ')}>
      {a.href ? (
        <a href={a.href} tabIndex={activa ? 0 : -1} className="block h-full">
          {foto}
        </a>
      ) : (
        foto
      )}
    </div>
  )
}
