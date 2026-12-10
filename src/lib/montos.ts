// Plata y fechas. Los montos se escriben con UNA sola función (formatearMonto, en _shared para que el correo use la misma): la moneda de la clínica solo cambia
// el símbolo y el formato, nunca el valor. Con colones sale exacto como siempre (₡1.110.200); en es-CR Intl mete espacios y decimales (₡1 110 200,00).
import { formatearMonto, monedaActiva } from '../../supabase/functions/_shared/moneda.ts'

export { formatearMonto, monedaActiva }
/** Nombre de antes: totales.ts (que no se toca) sigue importándolo. Es la MISMA función que formatearMonto. */
export const formatearColones = formatearMonto

/** "-₡270.000 a -₡280.500": el descuento de un rango lleva el signo menos en CADA extremo (así lo escribe el PDF y así lo debe escribir el resumen). */
export const textoDescuento = (r: { min: number; max: number }): string => (r.min === r.max ? `-${formatearMonto(r.min)}` : `-${formatearMonto(r.min)} a -${formatearMonto(r.max)}`)

/** "₡100 a ₡120": un monto, o el rango cuando el mínimo y el máximo difieren. Vive aquí (no en Etapas) para que Aprobar, en la primera pantalla, no arrastre la dentadura. */
export const rangoTexto = (r: { min: number; max: number }): string => (r.min === r.max ? formatearMonto(r.min) : `${formatearMonto(r.min)} a ${formatearMonto(r.max)}`)

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function formatearFecha(fecha: Date): string {
  return `${fecha.getDate()} de ${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`
}
