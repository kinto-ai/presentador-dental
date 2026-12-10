// Montos del plan (spec §5, puntos 3 a 5). Lógica pura: lo que ve el paciente sale de aquí, y es lo que prueba totales.check.mjs.
// Todo en colones enteros. Un total nunca baja de cero.
// Orden de los descuentos: primero el de la línea, después el de la etapa y al final el del plan.

import { formatearColones } from './montos.ts' // con .ts: las pruebas cargan este archivo directo con node

export type Unidad = 'unidad' | 'diente' | 'arcada' | 'cuotas'
export type Item = {
  id: string
  etapaId: string
  unidad: Unidad
  precio: number
  cantidad: number
  opcional: boolean
  cuotas?: { prima: number; mensualidad: number; meses: number }
  /** Descuento propio de la línea. Se aplica a todo lo que vale la línea (precio por cantidad; en cuotas, al precio de contado). */
  descuento?: Descuento
}
export type Descuento = { nombre: string; tipo: 'porcentaje' | 'monto'; valor: number } | null
export type Etapa = { id: string; orden: number; nombre: string; descuento: Descuento }
export type Rango = { min: number; max: number }
/** `bruto`: lo que suman las líneas sin ningún descuento; `lineas`: tras los descuentos de línea; `neto`: tras el descuento de la etapa. */
export type TotalEtapa = { etapaId: string; bruto: Rango; lineas: Rango; neto: Rango }

/** Precio por cantidad, sin descuento; en cuotas, prima más mensualidades (el `precio` del catálogo queda solo como referencia). */
export function totalItem(i: Item): number {
  return i.unidad === 'cuotas' && i.cuotas ? i.cuotas.prima + i.cuotas.mensualidad * i.cuotas.meses : i.precio * i.cantidad
}

/** Lo que se descuenta de `base`: el porcentaje se redondea al colón y nunca pasa de la base. */
export function montoDescuento(base: number, d: Descuento): number {
  if (!d) return 0
  const quitar = d.tipo === 'porcentaje' ? Math.round((base * d.valor) / 100) : d.valor
  return Math.min(Math.max(quitar, 0), base)
}

/**
 * Lo que vale la línea con su propio descuento. En una línea en cuotas es el precio de CONTADO: la prima y las mensualidades no cambian
 * (decisión del equipo, pregunta 9 de ENTREGA), por eso `totalItem` sigue siendo lo que suman en cuotas.
 */
export function netoItem(i: Item): number {
  const total = totalItem(i)
  return total - montoDescuento(total, i.descuento ?? null)
}

const aplicar = (r: Rango, d: Descuento): Rango => ({ min: r.min - montoDescuento(r.min, d), max: r.max - montoDescuento(r.max, d) })
const sumar = (a: Rango, b: Rango): Rango => ({ min: a.min + b.min, max: a.max + b.max })
const CERO: Rango = { min: 0, max: 0 }

/**
 * `min` suma solo lo no opcional; `max`, todo. El descuento de cada línea se resta primero; el de cada etapa se aplica después, a `min` y a `max`
 * por separado, sobre la suma de sus líneas ya descontadas; el del plan, sobre la suma de los netos de las etapas (no sobre el bruto, que no cambia).
 */
export function calcularPlan(etapas: Etapa[], items: Item[], descuentoPlan: Descuento): { etapas: TotalEtapa[]; bruto: Rango; neto: Rango } {
  const porEtapa = [...etapas].sort((a, b) => a.orden - b.orden).map((e): TotalEtapa => {
    const propias = items.filter((i) => i.etapaId === e.id)
    const bruto = propias.reduce((r, i) => sumar(r, { min: i.opcional ? 0 : totalItem(i), max: totalItem(i) }), CERO)
    const lineas = propias.reduce((r, i) => sumar(r, { min: i.opcional ? 0 : netoItem(i), max: netoItem(i) }), CERO)
    return { etapaId: e.id, bruto, lineas, neto: aplicar(lineas, e.descuento) }
  })
  return {
    etapas: porEtapa,
    bruto: porEtapa.reduce((r, e) => sumar(r, e.bruto), CERO),
    neto: aplicar(porEtapa.reduce((r, e) => sumar(r, e.neto), CERO), descuentoPlan),
  }
}

/**
 * El total si el paciente elige pagar EN CUOTAS las líneas de cuotas. Una sola regla (pregunta 9 de ENTREGA): todo descuento (de línea, de etapa o de plan)
 * baja solo el pago de contado; la prima y las mensualidades nunca cambian. Por eso aquí cada línea de cuotas vale prima más mensualidades, sin ningún
 * descuento, y los descuentos de etapa y de plan se aplican únicamente al resto del plan (un monto que el resto no alcanza a absorber se pierde, no baja las cuotas).
 * Siempre es mayor o igual al total de contado. Con opcionales sigue siendo un rango.
 * Devuelve también las dos partes que lo componen (`cuotas`: las líneas de cuotas enteras; `resto`: lo demás ya con sus descuentos), para que el paciente
 * pueda reconstruir la suma: neto = cuotas + resto.
 */
export function calcularPlanEnCuotas(etapas: Etapa[], items: Item[], descuentoPlan: Descuento): { neto: Rango; cuotas: Rango; resto: Rango } {
  const enCuotas = (i: Item) => i.unidad === 'cuotas' && !!i.cuotas
  const resto = calcularPlan(etapas, items.filter((i) => !enCuotas(i)), descuentoPlan).neto
  const cuotas = items.filter(enCuotas).reduce((r, i) => sumar(r, { min: i.opcional ? 0 : totalItem(i), max: totalItem(i) }), CERO)
  return { neto: sumar(resto, cuotas), cuotas, resto }
}

const rangoColones = (r: Rango) => (r.min === r.max ? formatearColones(r.min) : `${formatearColones(r.min)} a ${formatearColones(r.max)}`)

/**
 * La frase con la suma del total en cuotas, que usan el PDF y el resumen en pantalla: cada línea de cuotas entera (con su prima y mensualidades), más el resto
 * del plan con sus descuentos, igual al total. Las cifras salen de `calcularPlanEnCuotas`; aquí solo se escriben.
 */
export function textoTotalEnCuotas(lineas: { nombre: string; cuotas: { prima: number; mensualidad: number; meses: number }; opcional: boolean }[], r: { neto: Rango; resto: Rango }): string {
  const partes = lineas.map((l) => `${l.nombre}${l.opcional ? ' (opcional)' : ''} ${formatearColones(l.cuotas.prima + l.cuotas.mensualidad * l.cuotas.meses)} (prima ${formatearColones(l.cuotas.prima)} y ${l.cuotas.meses} mensualidades de ${formatearColones(l.cuotas.mensualidad)})`)
  if (r.resto.max > 0) partes.push(`resto del plan ${rangoColones(r.resto)}`)
  return `Si elige pagar la ortodoncia en cuotas: ${partes.join(' + ')} = ${rangoColones(r.neto)}.`
}

export const NOTA_DESCUENTOS_EN_CUOTAS = 'Los descuentos no cambian la prima ni las mensualidades; en cuotas se rebajan solo del resto del plan.'

/** Lo que se propone cuando la clínica no cambió sus ajustes (Preferencias): prima del 20% y 24 meses. */
export const PRIMA_PCT_POR_DEFECTO = 20
export const MESES_POR_DEFECTO = 24

/** "Precio total" de una línea de cuotas: usa los meses que la línea ya tiene (la asistente pudo cambiarlos) y los de la clínica solo si no tiene. La prima es siempre la de la clínica. */
export function repartirPrecioTotal(total: number, mesesDeLaLinea: number | null | undefined, clinica: { meses: number; primaPct: number }) {
  return cuotasPorDefecto(total, mesesDeLaLinea || clinica.meses, clinica.primaPct)
}

/**
 * Reparto inicial de un tratamiento en cuotas a partir de su precio total: la prima propuesta es el `primaPct` por ciento y el resto va en `meses` mensualidades.
 * Redondeo: la mensualidad baja al millar (un monto redondo que el paciente recuerda y la clínica cobra) y la prima es lo que sobra, así que
 * prima + meses × mensualidad suma EXACTO el precio total. La prima queda hasta meses × ₡999 sobre el porcentaje pedido (para ₡1.234.567: ₡250.567 y 24 de ₡41.000).
 * Se puede editar a mano después.
 */
export function cuotasPorDefecto(total: number, meses = MESES_POR_DEFECTO, primaPct = PRIMA_PCT_POR_DEFECTO): { prima: number; mensualidad: number; meses: number } {
  const mensualidad = Math.floor((total * (100 - primaPct)) / 100 / meses / 1000) * 1000
  return { prima: total - mensualidad * meses, mensualidad, meses }
}
