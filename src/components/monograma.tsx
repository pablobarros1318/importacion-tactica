/**
 * El logo: el "IT" dorado dentro de la mira, con el nombre abajo.
 *
 * Es la imagen de `public/logo.webp`, recortada en círculo con el fondo
 * transparente para que se apoye igual sobre la crema que sobre la tinta.
 *
 * El tamaño se puede dar por `size` o por clases (`className="h-24 w-24"`),
 * que es lo que conviene cuando cambia según el ancho de pantalla.
 */
export function Monograma({
  size,
  className = '',
}: {
  size?: number
  className?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.webp"
      width={size}
      height={size}
      alt="Importación Táctica"
      className={`shrink-0 object-contain ${className}`}
      decoding="async"
    />
  )
}
