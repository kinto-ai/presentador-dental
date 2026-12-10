// Fecha de realización de una línea y texto que acompaña al total del plan. Ninguna de las dos toca un monto: el total sale siempre de totales.ts.
import { formatearFecha } from './montos.ts'

export const MAX_TEXTO_TOTAL = 60

/** Una fecha 'AAAA-MM-DD' (como la guarda la base) como día de calendario local, sin correrse por la zona horaria; null si no es una fecha real. */
export function diaDeFecha(iso: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null
}

/** "Fecha de realización: 12 de marzo de 2027", o null si la línea no tiene fecha (entonces el documento no dice nada). */
export function textoFechaRealizacion(iso: string | null | undefined): string | null {
  const d = diaDeFecha(iso)
  return d ? `Fecha de realización: ${formatearFecha(d)}` : null
}

/** El rótulo del total: el que escribió la clínica o "Total". Si hay dos totales (contado y cuotas), el personalizado lleva "(de contado)" para no confundirlos. */
export function rotuloTotal(texto: string | null | undefined, deContado: boolean): string {
  const propio = texto?.trim()
  if (!propio) return deContado ? 'Total de contado' : 'Total'
  return deContado ? `${propio} (de contado)` : propio
}
