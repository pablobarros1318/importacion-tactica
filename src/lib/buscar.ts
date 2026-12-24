/**
 * Un texto listo para comparar en un buscador: sin tildes, en minúscula y sin
 * espacios en las puntas. Va de los dos lados —lo escrito y donde se busca—,
 * así "basico" encuentra "Básico" y al revés.
 */
export const paraBuscar = (t: unknown): string =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
