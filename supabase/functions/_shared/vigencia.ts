// Cuándo vence un presupuesto enviado: al final del día "válido hasta" en hora de Costa Rica (el día de envío más los días de vigencia), que es la
// fecha que imprime el PDF. Una sola regla para el enlace público, el correo y las pantallas (src/lib/enviar.ts la importa de aquí).
// Costa Rica es UTC-6 todo el año (no tiene horario de verano), por eso basta restar seis horas para saber qué día es allá.
const CR = 6 * 3_600_000

/** Instante (ms) en que deja de servir: la medianoche de Costa Rica que sigue al último día válido. */
export const venceEn = (enviadoEn: string | number | Date, dias: number): number => {
  const dia = new Date(new Date(enviadoEn).getTime() - CR)
  return Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate() + dias + 1) + CR
}

/** El último instante en que sirve (el "válido hasta" que se muestra como fecha). */
export const validoHasta = (enviadoEn: string | number | Date, dias: number): Date => new Date(venceEn(enviadoEn, dias) - 1)

export const estaVencido = (enviadoEn: string | number | Date, dias: number, ahora: number = Date.now()): boolean => ahora >= venceEn(enviadoEn, dias)
