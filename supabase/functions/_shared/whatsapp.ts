// Número de WhatsApp: lo comparten la app (src/lib/enviar.ts) y la función del enlace del paciente, para que "sirve para WhatsApp" signifique lo mismo en los dos.

/** Dígitos de WhatsApp con código de país: 8 dígitos son de Costa Rica (se les pone 506); con 10 a 15 se respeta el código que traigan. */
export function numeroWhatsapp(telefono: string | null | undefined): string | null {
  const d = (telefono ?? '').replace(/\D/g, '')
  if (d.length === 8) return `506${d}`
  return d.length >= 10 && d.length <= 15 ? d : null
}

/** El primer número de la lista de teléfonos de la clínica (separados por "/", coma, punto y coma o salto de línea) que sirva para WhatsApp. */
export function primerWhatsapp(contacto: string | null | undefined): string | null {
  for (const t of (contacto ?? '').split(/[\/,;\n]/)) {
    const n = numeroWhatsapp(t)
    if (n) return n
  }
  return null
}
