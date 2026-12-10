// La moneda en que una clínica presenta sus montos. Es solo de PRESENTACIÓN: cambia el símbolo y el formato, nunca convierte (los montos se guardan tal cual).
// Una sola función (`formatearMonto`) escribe plata en toda la app: pantalla, PDF y correo. Vive en _shared para que la función del correo use la misma regla.
// Sin dependencias: se prueba desde Node y corre en Deno.

export const MONEDA_POR_DEFECTO = 'CRC'

/** Los códigos ISO 4217 que conoce el navegador (o Deno), sin dependencias. Un entorno viejo sin la lista se queda con las tres de siempre. */
export function monedasDelMundo(): string[] {
  try {
    const lista = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('currency')
    if (lista?.length) return lista
  } catch { /* se usa la lista corta */ }
  return ['CRC', 'USD', 'EUR']
}

/** ¿Es un código de moneda que la app sabe presentar? */
export const esMoneda = (c: unknown): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c) && monedasDelMundo().includes(c)

/** Símbolos que el PDF dibuja seguro con su letra (el ₡ va en la letra propia del documento). Cualquier otra moneda se escribe con su código: nunca un cuadrito. */
const SIMBOLOS: Record<string, string> = { CRC: '₡', USD: '$', EUR: '€', GBP: '£' }

let activa = MONEDA_POR_DEFECTO
/** La moneda con que se escribe todo lo que no dice la suya (la pantalla fija la de la clínica al entrar y al cambiarla en Preferencias). */
export const monedaActiva = () => activa
export function fijarMoneda(codigo: unknown) { activa = esMoneda(codigo) ? codigo : MONEDA_POR_DEFECTO }

/**
 * Con colones sale como siempre: ₡1.110.200 (sin Intl: en es-CR mete espacios y decimales). Con otra moneda: el mismo formato, con su símbolo o su código.
 * EN TODA LA APP LOS MONTOS SON ENTEROS, en cualquier moneda: nunca se muestran centavos (un ",00" invitaría a escribirlos y los campos no los guardan).
 */
export function formatearMonto(monto: number, moneda: string = activa): string {
  const entero = Math.round(Math.abs(monto))
  const miles = String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const simbolo = SIMBOLOS[moneda]
  return `${monto < 0 && entero > 0 ? '-' : ''}${simbolo ?? `${moneda}\u00A0`}${miles}`
}

/** ¿Un monto YA TERMINADO de escribir acaba en centavos ("1500.50", "49,9")? Un separador de miles va seguido de tres cifras ("1.500"); seguido de una o dos, son centavos en cualquier moneda. */
export const terminaEnCentavos = (escrito: string): boolean => /[.,]\d{1,2}\s*$/.test(escrito)

/** La misma regla para el campo que limpia mientras se escribe, en toda moneda. Al teclear nunca salta: el campo quita el separador en cada pulsación
 *  ("19." queda "19"), así que lo escrito solo termina en centavos cuando llega de golpe (pegar "1500.50", que en colones se guardaba como ₡150.050). */
export const traeCentavos = (escrito: string, _moneda: string = activa): boolean => terminaEnCentavos(escrito)

/** "Precio en colones" / "Precio en USD": cómo se llama la moneda en las etiquetas de los campos. */
export const nombreParaEtiqueta = (moneda: string = activa): string => (moneda === 'CRC' ? 'colones' : moneda)

/** Lo propio de Costa Rica (tarifa mínima del Colegio, texto de impuestos de fábrica) solo vale con colones. */
export const esColones = (moneda: string = activa): boolean => moneda === 'CRC'
