// El color de la clínica en el papel: el original para barras y dibujos, uno más oscuro para letra (un amarillo claro no se lee sobre blanco) y uno suave para fondos.
const POR_DEFECTO = '#2AA9A6'
const valido = (c: string | null | undefined): c is string => !!c && /^#[0-9A-Fa-f]{6}$/.test(c)

const canales = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const aHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`
const mezclar = (hex: string, con: number, parte: number) => aHex(canales(hex).map((v) => v * (1 - parte) + con * parte))
const luz = (hex: string) => {
  const [r, g, b] = canales(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Cuánto se lee un texto de este color sobre papel blanco (1 a 21); 4,5 es el mínimo AA. */
export const contrasteConBlanco = (c: string) => 1.05 / (luz(colorClinica(c)) + 0.05)

export const colorClinica = (c: string | null | undefined) => (valido(c) ? c.toUpperCase() : POR_DEFECTO)

/** Contraste mínimo 4,5 contra blanco: se mezcla con negro de a poco hasta lograrlo. */
export function colorLegible(c: string | null | undefined): string {
  let hex = colorClinica(c)
  for (let paso = 1; contrasteConBlanco(hex) < 4.5 && paso <= 20; paso++) hex = mezclar(colorClinica(c), 0, paso * 0.05)
  return hex
}

export const colorSuave = (c: string | null | undefined) => mezclar(colorClinica(c), 255, 0.9)
