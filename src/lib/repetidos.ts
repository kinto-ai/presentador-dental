// Aviso de paciente repetido al crear. No bloquea: puede haber homónimos reales; solo evita armar el plan en la ficha equivocada.
import { sinTildes } from './pacientes.ts'

type Persona = { nombre: string; cedula: string | null }

/** Nombre comparable: sin mayúsculas, tildes ni espacios de más ("  María   JOSÉ " = "maria jose"). */
export const nombreComparable = (t: string) => sinTildes(t).trim().replace(/\s+/g, ' ')

/** Cédula comparable: sin guiones, puntos ni espacios ("1-2345-6789" = "1.2345.6789" = "123456789"). Vacía = no se compara. */
export const cedulaComparable = (t: string | null | undefined) => sinTildes(t ?? '').replace(/[\s.-]/g, '')

/** Los pacientes ya existentes con el mismo nombre o la misma cédula que el nuevo. */
export function buscarRepetidos<T extends Persona>(nuevo: Persona, existentes: T[]): T[] {
  const nombre = nombreComparable(nuevo.nombre)
  const cedula = cedulaComparable(nuevo.cedula)
  return existentes.filter((p) => (nombre !== '' && nombreComparable(p.nombre) === nombre) || (cedula !== '' && cedulaComparable(p.cedula) === cedula))
}

export const MAX_REPETIDOS_VISIBLES = 5

/** Los primeros 5 repetidos y cuántos quedan sin mostrar: con 50 homónimos el aviso no empuja el botón "Crear" a miles de píxeles. */
export function repetidosVisibles<T extends Partial<Persona>>(lista: T[], cedula?: string | null): { ver: T[]; mas: number } {
  // Los de la misma cédula van primero: el repetido real no puede quedar escondido en "y N más".
  const c = cedulaComparable(cedula)
  const ordenada = c ? [...lista.filter((p) => cedulaComparable(p.cedula) === c), ...lista.filter((p) => cedulaComparable(p.cedula) !== c)] : lista
  return { ver: ordenada.slice(0, MAX_REPETIDOS_VISIBLES), mas: Math.max(0, lista.length - MAX_REPETIDOS_VISIBLES) }
}
