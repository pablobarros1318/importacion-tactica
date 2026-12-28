/**
 * Achica una foto en el navegador antes de subirla: las del celular pesan
 * varios MB y en la tienda se ven, como mucho, a 1200 px.
 *
 * Si algo no se puede (formato raro, navegador viejo) o no se gana nada,
 * devuelve la original. Sólo para el navegador.
 */
export async function achicarFoto(archivo: File, lado = 1600): Promise<File> {
  try {
    const foto = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
    const escala = Math.min(1, lado / Math.max(foto.width, foto.height))
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.max(1, Math.round(foto.width * escala))
    lienzo.height = Math.max(1, Math.round(foto.height * escala))
    const ctx = lienzo.getContext('2d')
    if (!ctx) return archivo
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(foto, 0, 0, lienzo.width, lienzo.height)
    foto.close()

    const exportar = (tipo: string) =>
      new Promise<Blob | null>((listo) => lienzo.toBlob(listo, tipo, 0.85))
    let chica = await exportar('image/webp')
    // Safari no sabe escribir WebP y devuelve PNG. Lo que no puede tener
    // transparencia va en JPG, que pesa mucho menos.
    if (chica?.type !== 'image/webp' && !/png|webp|avif/.test(archivo.type)) {
      chica = await exportar('image/jpeg')
    }
    if (!chica || chica.size >= archivo.size) return archivo

    const ext = chica.type.split('/')[1].replace('jpeg', 'jpg')
    return new File([chica], `${archivo.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: chica.type })
  } catch {
    return archivo
  }
}
