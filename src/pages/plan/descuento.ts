// Separada de la pantalla (DescuentoEditor.tsx) para poder probarla con node.
import { formatearMonto } from '../../lib/montos.ts'

/**
 * Texto del problema de un descuento escrito en pantalla, o null si es válido. Rango de el sistema de referencia (regla): porcentaje de 1 a 100 y monto fijo mayor que 0; el 0 ya no se acepta al escribir.
 * La base (migración 0009) sigue dejando 0 a propósito: un plan viejo guardado con 0 % tiene que seguir abriendo, copiándose y calculando igual que hoy (0 % = sin descuento).
 */
export function validarDescuento(nombre: string, tipo: 'porcentaje' | 'monto', valor: string, tope?: number): string | null {
  if (!nombre.trim() || !valor.trim()) return 'Escriba el nombre y el valor del descuento.'
  if (!/^\d+$/.test(valor.trim())) return 'Escriba el valor solo con números.'
  if (tipo === 'porcentaje' && Number(valor) < 1) return 'El porcentaje tiene que ser de 1 a 100.'
  if (tipo === 'monto' && Number(valor) < 1) return 'El monto tiene que ser mayor que 0.'
  if (tipo === 'porcentaje' && Number(valor) > 100) return 'El porcentaje no puede pasar de 100.'
  if (Number(valor) > 999_999_999) return 'Ese valor es demasiado alto.'
  // Un descuento mayor que lo que descuenta se recortaría en silencio en el documento: mejor avisar.
  if (tipo === 'monto' && tope !== undefined && Number(valor) > tope) return `El descuento no puede pasar de ${formatearMonto(tope)}.`
  return null
}

/** ¿Lo escrito es exactamente lo que ya está guardado? Si sí, no hay nada que validar ni guardar: un plan viejo con 0 % se puede abrir y recorrer sin que la regla nueva de 1 a 100 proteste. */
export function igualAlGuardado(nombre: string, tipo: 'porcentaje' | 'monto', valor: string, guardado: { nombre: string; tipo: 'porcentaje' | 'monto'; valor: number } | null): boolean {
  return !!guardado && guardado.nombre === nombre.trim() && guardado.tipo === tipo && /^\d+$/.test(valor.trim()) && Number(valor) === guardado.valor
}

/**
 * ¿Hay algo escrito en el descuento que no está guardado? Un editor abierto pero vacío, o que coincide con lo guardado, no tiene nada que perder:
 * avisar "hay datos que no se guardaron" por él (al navegar) asustaba sin motivo. Solo cuenta lo que la persona escribió (nombre o valor), no el tipo suelto.
 */
export function escritoSinGuardar(nombre: string, tipo: 'porcentaje' | 'monto', valor: string, guardado: { nombre: string; tipo: 'porcentaje' | 'monto'; valor: number } | null): boolean {
  if (!nombre.trim() && !valor.trim()) return false
  return !guardado || guardado.nombre !== nombre.trim() || guardado.tipo !== tipo || String(guardado.valor) !== valor.trim()
}

/** Aviso en una línea cuyo descuento por monto pasó de lo que vale la línea (por ejemplo, tras bajar la cantidad): sin él, la línea ya se cobra en ₡0 en silencio. Misma regla y mismas palabras que al escribirlo. */
export function avisoDescuentoMayor(descuento: { tipo: 'porcentaje' | 'monto'; valor: number } | null, total: number): string | null {
  return descuento && descuento.tipo === 'monto' && descuento.valor > total ? `El descuento no puede pasar de ${formatearMonto(total)}. Ajústelo: hoy la línea se cobra en ${formatearMonto(0)}.` : null
}
