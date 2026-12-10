// Los dientes de una línea del plan (los que dibuja "Lo que le proponemos"). Lógica pura: qué dientes valen y cuánto cambia la cantidad.
import { esDienteFDI } from './diagnostico.ts'
import type { Unidad } from './totales.ts'

/** Cuadrantes para el selector: cada fila se lee de la línea media hacia afuera, como en la boca. */
export const GRUPOS_DIENTES = [
  { id: 'sd', nombre: 'Arriba a la derecha', dientes: [18, 17, 16, 15, 14, 13, 12, 11] },
  { id: 'si', nombre: 'Arriba a la izquierda', dientes: [21, 22, 23, 24, 25, 26, 27, 28] },
  { id: 'id', nombre: 'Abajo a la derecha', dientes: [48, 47, 46, 45, 44, 43, 42, 41] },
  { id: 'ii', nombre: 'Abajo a la izquierda', dientes: [31, 32, 33, 34, 35, 36, 37, 38] },
  { id: 'lsd', nombre: 'De leche, arriba a la derecha', dientes: [55, 54, 53, 52, 51] },
  { id: 'lsi', nombre: 'De leche, arriba a la izquierda', dientes: [61, 62, 63, 64, 65] },
  { id: 'lid', nombre: 'De leche, abajo a la derecha', dientes: [85, 84, 83, 82, 81] },
  { id: 'lii', nombre: 'De leche, abajo a la izquierda', dientes: [71, 72, 73, 74, 75] },
] as const

/** Marca o quita un diente; queda ordenado, sin repetidos y sin números que no existen en la numeración FDI. */
export function alternarDiente(dientes: number[], d: number): number[] {
  const nuevo = dientes.includes(d) ? dientes.filter((x) => x !== d) : [...dientes, d]
  return [...new Set(nuevo)].filter(esDienteFDI).sort((a, b) => a - b)
}

/**
 * ¿La cantidad de la línea acompaña a los dientes? Solo en "por diente" y solo si hoy COINCIDEN (la cantidad era el número de dientes) o si la línea está como nace:
 * cantidad 1 y sin dientes. Una cantidad distinta (escrita a mano o venida de una plantilla) es una decisión de alguien y no se pisa sola: el precio cambiaría sin aviso.
 */
export const cantidadSigueALosDientes = (unidad: Unidad, dientesAntes: number, cantidad: number): boolean =>
  unidad === 'diente' && (cantidad === dientesAntes || (dientesAntes === 0 && cantidad === 1))

/**
 * Lo que se guarda al cambiar los dientes de una línea. Si la cantidad acompaña a los dientes (`sigue`), pasa a ser el número de dientes elegidos y el total se recalcula;
 * si se quitan todos, la cantidad queda como estaba. En las demás unidades, o si la cantidad no acompaña, solo cambian los dientes.
 */
export function cambiosPorDientes(dientes: number[], sigue: boolean): { dientes: number[]; cantidad?: number } {
  return sigue && dientes.length > 0 ? { dientes, cantidad: dientes.length } : { dientes }
}

/** Aviso cuando, en "por diente", la cantidad no coincide con los dientes marcados: el total no refleja los dientes y hay que decidirlo a la vista.
 *  Sin dientes y cantidad 1 es la línea recién nacida (nada que decir); sin dientes y cantidad mayor sí avisa: quitar todos los dientes deja el cobro de esa cantidad sin que se note. */
export function avisoCantidad(unidad: Unidad, cantidad: number, dientes: number): string | null {
  if (unidad !== 'diente' || cantidad === dientes) return null
  if (dientes === 0) return cantidad > 1 ? `La cantidad es ${cantidad} y no hay dientes marcados` : null
  return `La cantidad es ${cantidad} y hay ${dientes} ${dientes === 1 ? 'diente marcado' : 'dientes marcados'}`
}
