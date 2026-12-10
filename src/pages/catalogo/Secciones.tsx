import { usePerfil } from '../../sesion'
import { tarjeta } from '../../ui'
import { Anexos } from './Anexos'
import { VentanaDePreferencias } from './Ajustes'
import { Usuarios } from './Usuarios'
import { EditarDescripciones } from './Descripciones'

// Las pantallas del menú de la clínica y de la barra que reutilizan lo que antes vivía en Ajustes: aquí solo se les pone el título.

export function Documentos() {
  return (
    <>
      <h1 className="mb-8 text-3xl font-semibold leading-tight">Documentos</h1>
      <Anexos soloLectura={usePerfil().rol !== 'doctor'} />
    </>
  )
}

/** Preferencias es una ventana sobre el tablero (App.tsx pinta el tablero debajo): cerrarla es ir a #/. */
export function Preferencias() {
  return <VentanaDePreferencias soloLectura={usePerfil().rol !== 'doctor'} />
}

export function UsuariosPantalla() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold leading-tight">Usuarios</h1>
      <Usuarios />
    </>
  )
}

export function SinPermiso() {
  return (
    <>
      <h1 className="text-3xl font-semibold leading-tight">Usuarios</h1>
      <p role="status" className={`${tarjeta} mt-6 p-6 sm:max-w-xl`}>Esta pantalla es solo del doctor. Si necesita sumar o cambiar a una persona, pídaselo a él.</p>
    </>
  )
}

export const Descripciones = EditarDescripciones
