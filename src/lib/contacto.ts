/**
 * El número de la tienda para WhatsApp: 54 9 + característica + número. Lo
 * usan la tienda y el pie de los mails.
 */
export const WHATSAPP = '5491124081315'

/** El perfil de Instagram de la tienda. */
export const INSTAGRAM = 'https://www.instagram.com/importaciontactica/'

/** Cuándo atendemos. Lo muestran el pie y las preguntas frecuentes. */
export const HORARIOS: { dias: string; horas: string }[] = [
  { dias: 'Lunes a jueves', horas: '9 a 13 y 15 a 19 h' },
  { dias: 'Viernes', horas: '10 a 19 h' },
  { dias: 'Sábados', horas: '10 a 13 h' },
  { dias: 'Domingos', horas: 'Cerrado' },
]

/**
 * Cómo se puede pagar. Por ahora sólo efectivo y transferencia; cuando se
 * sume Mercado Pago (tarjetas) se agrega acá.
 */
export const MEDIOS_DE_PAGO = ['Efectivo', 'Transferencia bancaria']
