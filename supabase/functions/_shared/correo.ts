// Arma el cuerpo que se manda a Resend (https://resend.com/docs/api-reference/emails/send-email). Sin dependencias de Deno: se prueba desde Node.
const DIRECCION = 'presupuestos@avisos.ejemplo.com' // cámbiela por una dirección de un dominio suyo verificado en Resend

/** Un solo correo con forma normal (sin espacios, comas, saltos ni <>): nada que sume otro destinatario o rompa el encabezado. */
export const esCorreo = (v: string): boolean => v.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(v)

/** Una línea sola: sin saltos ni caracteres de control, recortada. */
export const unaLinea = (t: string, max: number) => t.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Base64 de un archivo grande sin reventar la pila (btoa trabaja con texto, por tramos). */
export function aBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** El remitente con el nombre de la clínica; sin comillas, <>, barras ni saltos que rompan el encabezado. */
export const remitente = (nombreClinica: string): string => `"${unaLinea(nombreClinica.replace(/["<>\\]/g, ' '), 80) || 'Clínica'}" <${DIRECCION}>`

/** El remitente de los correos de la app a la clínica (no al paciente): la misma dirección verificada, con el nombre de la app. */
export const remitenteApp = `"Presentador Dental" <${DIRECCION}>`

export function armarCorreo(p: {
  clinica: { nombre: string; correo: string | null }
  para: string
  cc: string[]
  asunto: string
  mensaje: string
  numero: string | null
  pdf: Uint8Array
  /** Versión en HTML del mismo mensaje (ya escapada); el texto plano va siempre. */
  html?: string
}) {
  const archivo = unaLinea((p.numero ?? '').replace(/[^\w.-]+/g, '-'), 40).replace(/^[.-]+/, '')
  return {
    from: remitente(p.clinica.nombre),
    to: [p.para],
    ...(p.cc.length ? { cc: p.cc } : {}),
    ...(p.clinica.correo && esCorreo(p.clinica.correo) ? { reply_to: [p.clinica.correo] } : {}),
    subject: unaLinea(p.asunto, 200),
    text: p.mensaje,
    ...(p.html ? { html: p.html } : {}),
    attachments: [{ filename: `Presupuesto${archivo ? ' ' + archivo : ''}.pdf`, content: aBase64(p.pdf) }],
  }
}
