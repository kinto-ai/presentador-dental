// Cuándo se puede agregar algo al plan y qué se le dice a quien no puede. Funciones puras (las prueba agregar.check.mjs).
import { lineaAlElegir, type OpcionPlan } from '../../lib/valores.ts'
import { MAX_PRECIO, problemaDeMonto } from '../../lib/guardado.ts'

export type PorQueNo = { texto: string; enlace: { texto: string; href: string } | null }

/** El porqué de un tratamiento sin precio. La asistente no cambia precios: a ella se le dice quién lo anota, sin enlace. */
export function motivoSinPrecio(tieneFilaEnValores: boolean, esDoctor: boolean): PorQueNo {
  if (!esDoctor) return { texto: 'Lo anota el doctor.', enlace: null }
  return tieneFilaEnValores
    ? { texto: '', enlace: { texto: 'Anótelo en Valores', href: '#/valores' } }
    : { texto: '', enlace: { texto: 'Anótelo en Tratamientos', href: '#/tratamientos' } }
}

/** null = se puede agregar. Una opción del catálogo sin fila en Valores (clave "cat:…") se corrige en Tratamientos. */
export function noSePuedeAgregar(o: OpcionPlan, esDoctor: boolean): PorQueNo | null {
  return lineaAlElegir(o).ok ? null : motivoSinPrecio(!o.clave.startsWith('cat:'), esDoctor)
}

/** Lo que falta para agregar una línea libre (la primera cosa, para no regañar con tres a la vez); null = lista. El precio tiene que ser entero y mayor que cero: los negativos de el sistema de referencia no se copian. */
export function faltaEnLineaLibre(l: { nombre: string; precio: string; cantidad: string; unidad: string }): string | null {
  // Un monto mal escrito es un error, no un dato que falta: se dice antes que el nombre vacío.
  const problema = l.precio ? problemaDeMonto(l.precio) : null
  if (problema) return problema
  if (l.precio && Number(l.precio) > MAX_PRECIO) return 'Ese precio es demasiado alto.'
  if (!l.nombre.trim()) return 'Falta el nombre.'
  if (!l.precio) return 'Falta el precio.'
  if (!(Number(l.precio) > 0)) return 'El precio tiene que ser mayor que cero.'
  if (l.unidad !== 'cuotas' && (!l.cantidad || Number(l.cantidad) < 1)) return 'La cantidad debe ser al menos 1.'
  return null
}

/** Lo mismo para una sugerencia del diagnóstico (llega con el precio ya resuelto; 0 = sin precio). */
export const sugerenciaSinPrecio = (precio: number, tieneFilaEnValores: boolean, esDoctor: boolean): PorQueNo | null =>
  precio > 0 ? null : motivoSinPrecio(tieneFilaEnValores, esDoctor)
