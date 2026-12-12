import nodemailer, { type Transporter } from 'nodemailer'

/**
 * El envío de mails, por SMTP.
 *
 * SMTP y no la API de un servicio en particular: cambiar de proveedor (Resend,
 * el correo de Hostinger, Gmail…) es cambiar las variables de `.env.local`, sin
 * tocar código. Sin esas variables la tienda anda igual: no manda mails y listo.
 *
 * Sólo para el servidor.
 */

let transporte: Transporter | null = null

export function correoConfigurado(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.CORREO_DE,
  )
}

export type Correo = { para: string; asunto: string; html: string; texto: string }

export async function enviarCorreo({ para, asunto, html, texto }: Correo): Promise<void> {
  if (!correoConfigurado()) return

  const puerto = Number(process.env.SMTP_PORT || 465)
  transporte ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: puerto,
    secure: puerto === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })

  await transporte.sendMail({
    from: process.env.CORREO_DE,
    // A dónde llega si el cliente toca "Responder". Sin esto, al remitente.
    replyTo: process.env.CORREO_RESPONDER || undefined,
    to: para,
    subject: asunto,
    html,
    text: texto,
  })
}
