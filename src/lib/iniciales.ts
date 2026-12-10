/** Iniciales de la clínica para el círculo del botón: primera y última palabra ("Clínica de ejemplo" -> "CE"); una sola palabra da sus dos primeras letras; sin nombre, "C". */
export function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return 'C'
  const letras = palabras.length === 1 ? Array.from(palabras[0]).slice(0, 2).join('') : Array.from(palabras[0])[0] + Array.from(palabras[palabras.length - 1])[0]
  return letras.toUpperCase()
}
