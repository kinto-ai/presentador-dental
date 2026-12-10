import { createContext, useContext } from 'react'

export type Perfil = { userId: string; nombre: string | null; rol: string; clinicaId: string; clinicaNombre: string }

export const PerfilContexto = createContext<Perfil | null>(null)

/** Quién ingresó y a qué clínica pertenece (solo se usa dentro de la app ya cargada). */
export function usePerfil(): Perfil {
  const perfil = useContext(PerfilContexto)
  if (!perfil) throw new Error('usePerfil fuera de la app')
  return perfil
}
