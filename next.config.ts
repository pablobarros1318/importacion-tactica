import type { NextConfig } from "next";

const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");

const nextConfig: NextConfig = {
  /**
   * Las fotos las achica la VPS (`components/foto.tsx`): se bajan de Supabase
   * una vez por tamaño y desde ahí se sirven del disco. Sin esto, cada visita
   * bajaba los originales y se pasaba la cuota de tráfico de Supabase.
   *
   * Lo guardado vive en `.next/cache/images`: no hay que borrar esa carpeta.
   */
  images: {
    // Sólo las fotos públicas de la tienda.
    remotePatterns: supabase
      ? [new URL(`${supabase}/storage/v1/object/public/productos/**`)]
      : [],
    // Pocas medidas a propósito: cada una es otra bajada del original.
    imageSizes: [64, 128, 256, 384],
    deviceSizes: [640, 828, 1200, 1920],
    // Un año: una foto nueva siempre lleva otro nombre (`rutaParaFoto`).
    minimumCacheTTL: 31536000,
    maximumDiskCacheSize: 1_000_000_000,
    // Al subir se aceptan hasta 5 MB.
    maximumResponseBody: 10_000_000,
  },
};

export default nextConfig;
