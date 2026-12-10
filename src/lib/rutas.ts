/** Qué ítem de la barra se marca para una ruta ("#/pacientes/123" -> ['pacientes', '123']); el tablero no marca ninguno. */
export const BARRA = [
  { clave: 'crear', href: '#/planes/nuevo', texto: 'Crear plan' },
  { clave: 'pacientes', href: '#/pacientes', texto: 'Pacientes' },
  { clave: 'planes', href: '#/planes', texto: 'Planes' },
  { clave: 'valores', href: '#/valores', texto: 'Valores' },
  { clave: 'documentos', href: '#/documentos', texto: 'Documentos' },
  { clave: 'tratamientos', href: '#/tratamientos', texto: 'Tratamientos' },
] as const

export function itemActivo(ruta: string[]): string {
  if (ruta[0] === 'planes' && ruta[1] === 'nuevo') return 'crear'
  return BARRA.some((b) => b.clave === ruta[0]) ? ruta[0] : ''
}

/** Dirección que la app reconoce (el primer tramo). Las demás (#/ajustes, #/catalogo, cualquier otra) se reemplazan por el tablero. */
export function rutaConocida(ruta: string[]): boolean {
  const s = ruta[0]
  return s === undefined || s === 'pacientes' || s === 'planes' || s === 'valores' || seccionClinica(s, 'doctor') !== null
}

export type SeccionClinica = 'documentos' | 'tratamientos' | 'preferencias' | 'usuarios' | 'sin-permiso' | 'descripciones'

/** Pantallas que salen del menú de la clínica y de la barra. Usuarios es solo del doctor: una asistente que escribe la dirección recibe 'sin-permiso'. Otra ruta: null (la resuelve la app). */
export function seccionClinica(seccion: string | undefined, rol: string): SeccionClinica | null {
  if (seccion === 'usuarios') return rol === 'doctor' ? 'usuarios' : 'sin-permiso'
  return seccion === 'documentos' || seccion === 'tratamientos' || seccion === 'preferencias' || seccion === 'descripciones' ? seccion : null
}
