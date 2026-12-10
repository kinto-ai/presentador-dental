// Tipos del dibujo de la dentadura (odontograma.js, versión realista; odontograma-plana.js tiene la misma interfaz).
export type Cara = 'vestibular' | 'mesial' | 'distal' | 'oclusal' | 'lingual'
export type Condicion = string | { tipo: string; caras?: Cara[]; grado?: 1 | 2 | 3; estado?: 'bien' | 'problema'; /** Solo en el plan: se dibuja más claro y punteado. */ opcional?: boolean }
/** Por pieza (FDI), la lista de condiciones que lleva. */
export type MapaCondiciones = Record<number | string, Condicion[]>
export type Denticion = 'permanente' | 'temporal'
export type EstadoDentadura = {
  denticion?: Denticion
  nomenclatura?: 'FDI' | 'Universal'
  diagnostico?: MapaCondiciones
  plan?: MapaCondiciones
  seleccion?: number[]
  /** Piezas con algo que no tiene dibujo: anillo gris punteado. */
  sinDibujo?: number[]
  /** Piezas que se dibujan tenues (solo de referencia). */
  atenuadas?: number[]
  /** Sin la columna de la muela del juicio si ninguna de sus piezas lleva algo. */
  sinCordales?: boolean
  vista?: 'completa' | 'derecha' | 'izquierda'
  numeros?: boolean
  /** Sombreado de raíz y conducto: solo para la vista grande. */
  detalle?: boolean
}
export type NombreElemento = 'g' | 'path' | 'rect' | 'circle' | 'ellipse' | 'line' | 'polygon' | 'polyline'
export type Nodo = { t: NombreElemento; a: Record<string, string | number>; h: Nodo[]; meta?: Record<string, string> }
export type Arbol = { ancho: number; alto: number; nodos: Nodo[]; zonas: { pieza: number; x: number; y: number; ancho: number; alto: number }[] }
export type InfoCondicion = { id: string; etiqueta: string; caras: boolean; grado: boolean; estado: boolean }

export const AZUL_PLAN: string
export const TEMA: Record<string, string>
export const PIEZAS: Record<Denticion, { fdi: number; universal: string; dent: Denticion; arcada: 'sup' | 'inf'; indice: number; cuadrante: number; tipo: string }[]>
export const CONDICIONES: Record<'diagnostico' | 'plan', Record<string, { etiqueta: string }>>
export function construir(estado?: EstadoDentadura): Arbol
export function aSvg(arbol: Arbol, opciones?: { ancho?: number | string; alto?: number | string }): string
export function aElementos<T>(arbol: Arbol, crear: (t: NombreElemento, props: Record<string, string | number>, hijos: T[]) => T): T[]
export const listaCondiciones: () => Record<'diagnostico' | 'plan', InfoCondicion[]>
