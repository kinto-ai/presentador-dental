// Elegir piezas tocando la dentadura de pantalla: una a una, un cuadrante entero o quitar todo. Lógica pura (la prueba es seleccion.check.mjs);
// el componente (DentaduraPantalla.tsx) solo la pinta. La lista que se guarda es siempre de números FDI, ordenada y sin repetidos, y puede traer
// piezas de las dos denticiones a la vez: cada función toca solo las de la dentición que se está mirando.
import { esDienteFDI } from '../lib/diagnostico.ts'
import { alternarDiente } from '../lib/dientesLinea.ts'
import { PIEZAS } from './odontograma.js'
import type { Denticion } from './odontograma.js'

/** Los cuadrantes de cada dentición, en el orden en que se leen en pantalla (arriba y abajo; derecha e izquierda del paciente). */
export const CUADRANTES: Record<Denticion, { n: number; texto: string; lado: 'derecha' | 'izquierda' }[]> = {
  permanente: [
    { n: 1, texto: 'Arriba a la derecha', lado: 'derecha' }, { n: 2, texto: 'Arriba a la izquierda', lado: 'izquierda' },
    { n: 4, texto: 'Abajo a la derecha', lado: 'derecha' }, { n: 3, texto: 'Abajo a la izquierda', lado: 'izquierda' },
  ],
  temporal: [
    { n: 5, texto: 'Arriba a la derecha', lado: 'derecha' }, { n: 6, texto: 'Arriba a la izquierda', lado: 'izquierda' },
    { n: 8, texto: 'Abajo a la derecha', lado: 'derecha' }, { n: 7, texto: 'Abajo a la izquierda', lado: 'izquierda' },
  ],
}

export const piezasDeDenticion = (den: Denticion): number[] => PIEZAS[den].map((p) => p.fdi)
export const piezasDeCuadrante = (den: Denticion, n: number): number[] => PIEZAS[den].filter((p) => p.cuadrante === n).map((p) => p.fdi)
export const normalizar = (piezas: number[]): number[] => [...new Set(piezas)].filter(esDienteFDI).sort((a, b) => a - b)

/** Tocar una pieza la elige; tocarla otra vez la quita. */
export const alternarPieza = alternarDiente

/** Todo el cuadrante queda elegido, salvo que ya lo estuviera entero: entonces se quita (la misma regla que una pieza, para que un toque se pueda deshacer con otro). */
export function alternarCuadrante(seleccion: number[], den: Denticion, n: number): number[] {
  const piezas = piezasDeCuadrante(den, n)
  return normalizar(piezas.every((p) => seleccion.includes(p)) ? seleccion.filter((p) => !piezas.includes(p)) : [...seleccion, ...piezas])
}

export const cuadranteCompleto = (seleccion: number[], den: Denticion, n: number): boolean => piezasDeCuadrante(den, n).every((p) => seleccion.includes(p))

/** Quita las piezas de una dentición; las de la otra se quedan como estaban. */
export const quitarDenticion = (seleccion: number[], den: Denticion): number[] => {
  const mias = piezasDeDenticion(den)
  return normalizar(seleccion.filter((p) => !mias.includes(p)))
}
export const deDenticion = (seleccion: number[], den: Denticion): number[] => {
  const mias = piezasDeDenticion(den)
  return seleccion.filter((p) => mias.includes(p))
}
