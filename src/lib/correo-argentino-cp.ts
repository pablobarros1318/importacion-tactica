/**
 * El Correo cotiza con el CP de 4 números ("1842"). La gente muchas veces
 * escribe el CPA completo ("B1842ZAB"): de ahí se sacan los 4 números.
 * Devuelve null si no se reconoce.
 */
export function normalizarCP(cp: string): string | null {
  const s = cp.trim().toUpperCase().replace(/\s+/g, '')
  const m = /^[A-Z]?(\d{4})[A-Z]{0,3}$/.exec(s)
  return m ? m[1] : null
}
