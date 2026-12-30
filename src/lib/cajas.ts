/** Las tres cajas del negocio. Los valores son los de supabase/reporte-mensual.sql. */
export const CAJAS = [
  { valor: 'general', label: 'Importación Táctica' },
  { valor: 'packaging', label: 'Lumau (packaging)' },
  { valor: '3d', label: '3D' },
] as const

export type Caja = (typeof CAJAS)[number]['valor']

export const esCaja = (v: unknown): v is Caja => CAJAS.some((c) => c.valor === v)

export const nombreCaja = (v: string) => CAJAS.find((c) => c.valor === v)?.label ?? v
