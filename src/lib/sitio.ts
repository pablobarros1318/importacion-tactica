/**
 * El dominio oficial de la tienda. Es el que tiene que aparecer en Google.
 *
 * La VPS de Hostinger vino con un dominio de regalo (calamarmdq.digital) que
 * apunta a la misma IP, y Google lo indexó como una copia de la tienda. Ese
 * dominio NO es de Importación Táctica (se va a usar para otra cosa), así que
 * no lo redirigimos: le contestamos 410 + noindex para que Google lo olvide
 * sin asociarlo con la tienda. Ver src/proxy.ts.
 */
export const SITIO_URL = 'https://importaciontactica.com.ar'

const HOST_OFICIAL = new URL(SITIO_URL).host

/**
 * Listas explícitas a propósito: si Nginx algún día no pasara el header Host,
 * la app vería "localhost:3000" y una regla del tipo "todo lo que no sea el
 * oficial" dejaría la tienda caída o en bucle.
 */

/** Alias de la tienda: se mandan al oficial con 301. */
const ALIAS = [/^www\.importaciontactica\.com\.ar$/]

/** Hosts que llegan a la VPS pero no son de la tienda: 410, que no se indexen. */
const AJENOS = [/(^|\.)calamarmdq\.digital$/, /\.hstgr\.cloud$/]

export type DestinoHost =
  | { tipo: 'oficial' }
  | { tipo: 'alias'; host: string }
  | { tipo: 'ajeno' }

export function clasificarHost(host: string | null): DestinoHost {
  if (!host) return { tipo: 'oficial' }
  const sinPuerto = host.split(':')[0].toLowerCase()
  if (sinPuerto === HOST_OFICIAL) return { tipo: 'oficial' }
  if (ALIAS.some((re) => re.test(sinPuerto))) return { tipo: 'alias', host: HOST_OFICIAL }
  if (AJENOS.some((re) => re.test(sinPuerto))) return { tipo: 'ajeno' }
  return { tipo: 'oficial' }
}
