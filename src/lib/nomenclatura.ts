// Cómo se NOMBRAN los dientes en pantalla, en el PDF y en el correo: FDI (el de siempre) o Universal (la americana: 1 a 32 y A a T). Es solo de PRESENTACIÓN:
// en la base los dientes se guardan SIEMPRE en FDI, para que cambiar la preferencia no toque ningún dato. Todo lo que muestra el número de un diente
// pasa por `nombreDiente` o `listaDientes`: un lugar que se quede en FDI con la clínica en Universal pondría el diente equivocado en un papel clínico.
export type Nomenclatura = 'FDI' | 'Universal'
export const NOMENCLATURA_POR_DEFECTO: Nomenclatura = 'FDI'
export const NOMENCLATURAS: { id: Nomenclatura; texto: string; ayuda: string }[] = [
  { id: 'FDI', texto: 'FDI', ayuda: 'Dos cifras por diente: el cuadrante y su lugar (ejemplo: 16, el primer molar de arriba a la derecha).' },
  { id: 'Universal', texto: 'Universal (americana)', ayuda: 'Los permanentes del 1 al 32 y los de leche de la A a la T (ejemplo: 3, el mismo primer molar).' },
]
export const esNomenclatura = (n: unknown): n is Nomenclatura => n === 'FDI' || n === 'Universal'

let activa: Nomenclatura = NOMENCLATURA_POR_DEFECTO
/** El sistema con que se escribe todo lo que no dice el suyo (la pantalla fija el de la clínica al entrar, al cambiarlo y al armar un PDF). */
export const nomenclaturaActiva = (): Nomenclatura => activa
export function fijarNomenclatura(n: unknown) { activa = esNomenclatura(n) ? n : NOMENCLATURA_POR_DEFECTO }

// Permanentes: 18..11 son 1..8 y 21..28 son 9..16 (arriba, de derecha a izquierda del paciente); 38..31 son 17..24 y 41..48 son 25..32 (abajo, de izquierda a derecha).
// De leche: 55..51 son A..E, 61..65 son F..J, 75..71 son K..O y 81..85 son P..T.
/** El número o la letra Universal de un diente FDI; null si no existe en la numeración. */
export function universalDe(fdi: number): string | null {
  if (!Number.isInteger(fdi)) return null
  const cuadrante = Math.floor(fdi / 10), lugar = fdi % 10
  if (cuadrante >= 1 && cuadrante <= 4 && lugar >= 1 && lugar <= 8) {
    return String(cuadrante === 1 ? 9 - lugar : cuadrante === 2 ? 8 + lugar : cuadrante === 3 ? 16 + (9 - lugar) : 24 + lugar)
  }
  if (cuadrante >= 5 && cuadrante <= 8 && lugar >= 1 && lugar <= 5) {
    return String.fromCharCode(65 + (cuadrante === 5 ? 5 - lugar : cuadrante === 6 ? 4 + lugar : cuadrante === 7 ? 10 + (5 - lugar) : 14 + lugar))
  }
  return null
}

/** Cómo se llama un diente (guardado en FDI) en el sistema pedido. Un número que no existe se deja como viene: no se inventa un diente. */
export const nombreDiente = (fdi: number, sistema: Nomenclatura = activa): string => (sistema === 'Universal' ? universalDe(fdi) ?? String(fdi) : String(fdi))

/** El orden en que se lee una lista: por el número que ve la persona (FDI de menor a mayor; Universal 1 a 32 y después A a T). */
export function ordenarDientes(dientes: number[], sistema: Nomenclatura = activa): number[] {
  const clave = (d: number) => { const u = sistema === 'Universal' ? universalDe(d) : null; return u === null ? d : /^\d+$/.test(u) ? Number(u) : 100 + u.charCodeAt(0) }
  return [...dientes].sort((a, b) => clave(a) - clave(b))
}

/** "16, 17" o "3, 2" según el sistema, ya en orden de lectura. */
export const listaDientes = (dientes: number[], sistema: Nomenclatura = activa): string => ordenarDientes(dientes, sistema).map((d) => nombreDiente(d, sistema)).join(', ')
