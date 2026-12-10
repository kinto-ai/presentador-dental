// La lista de monedas que se ofrece en Preferencias: todas las del mundo que conoce el navegador (sin dependencias), con buscador, y el dólar, el euro y el colón arriba.
// Solo es presentación: elegir otra moneda cambia el símbolo y el formato, no convierte ningún monto.
import { monedasDelMundo } from '../../supabase/functions/_shared/moneda.ts'

export type OpcionMoneda = { codigo: string; nombre: string }
/** Arriba de todo, en este orden. */
export const MONEDAS_DESTACADAS = ['USD', 'EUR', 'CRC']

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** "dólar estadounidense" para USD, en español. Si el navegador no sabe el nombre, queda el código. */
export function nombreDeMoneda(codigo: string): string {
  try { return new Intl.DisplayNames(['es'], { type: 'currency' }).of(codigo) ?? codigo } catch { return codigo }
}

/** Las monedas que coinciden con lo escrito (por código o por nombre, sin importar tildes ni mayúsculas): las destacadas primero y después por nombre. */
export function monedasParaElegir(buscar = '', codigos: string[] = monedasDelMundo()): OpcionMoneda[] {
  const q = sinTildes(buscar.trim())
  const todas = codigos.map((codigo) => ({ codigo, nombre: nombreDeMoneda(codigo) }))
  const destacadas = (c: string) => { const i = MONEDAS_DESTACADAS.indexOf(c); return i < 0 ? MONEDAS_DESTACADAS.length : i }
  return todas
    .filter((m) => !q || sinTildes(m.codigo).includes(q) || sinTildes(m.nombre).includes(q))
    .sort((a, b) => destacadas(a.codigo) - destacadas(b.codigo) || a.nombre.localeCompare(b.nombre, 'es'))
}

/** El aviso que sale al cambiar de moneda: los precios guardados siguen siendo los mismos números. */
export const AVISO_MONEDA_NO_CONVIERTE = 'Los precios no se convierten: revise Valores.'
