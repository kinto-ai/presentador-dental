// COPIA de las cuentas de src/lib/totales.ts (calcularPlan, calcularPlanEnCuotas y lo que usan) para que la función enviar-presupuesto diga en el correo el MISMO total que el PDF.
// Por qué una copia: las funciones de Supabase se despliegan desde supabase/functions y el desarrollo de este proyecto va de la app hacia _shared, nunca al revés.
// Nadie edita estas cuentas aquí: si cambian en totales.ts, plan-totales.check.mjs compara las dos versiones con miles de planes al azar y falla hasta que vuelvan a coincidir.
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

// ── de las filas de la base a lo que calculan las cuentas (copia de descuentoDe e itemParaCalculo de src/pages/plan/tipos.ts) ──────────────────
export type DescuentoFila = { descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null }
export const descuentoDe = (f: DescuentoFila): Descuento =>
  f.descuento_tipo && f.descuento_valor !== null && f.descuento_nombre ? { nombre: f.descuento_nombre, tipo: f.descuento_tipo, valor: f.descuento_valor } : null

export type ItemFila = DescuentoFila & { id: string; etapa_id: string; unidad: Unidad; precio: number; cantidad: number; opcional: boolean; prima: number | null; mensualidad: number | null; meses: number | null }
export const itemParaCalculo = (i: ItemFila): Item => ({
  id: i.id, etapaId: i.etapa_id, unidad: i.unidad, precio: i.precio, cantidad: i.cantidad, opcional: i.opcional,
  cuotas: i.unidad === 'cuotas' && i.prima !== null && i.mensualidad !== null && i.meses !== null ? { prima: i.prima, mensualidad: i.mensualidad, meses: i.meses } : undefined,
  descuento: descuentoDe(i),
})
export type EtapaFila = DescuentoFila & { id: string; orden: number; nombre: string }
export const etapaParaCalculo = (e: EtapaFila): Etapa => ({ id: e.id, orden: e.orden, nombre: e.nombre, descuento: descuentoDe(e) })

/** ¿El documento lleva el total? Con el interruptor general de precios o el del total apagados (guardados en planes.reporte), no: el correo tampoco lo dice. Copia de montosVisibles(opcionesDe(...)).total. */
export function totalVisible(reporte: unknown): boolean {
  const g = reporte && typeof reporte === 'object' && !Array.isArray(reporte) ? (reporte as Record<string, unknown>) : {}
  return g.precios !== false && g.precio_total !== false
}

/** Copia de rotuloTotal de src/lib/fechaYTotal.ts: el rótulo del total tal como lo imprime el PDF ("Total", el de la clínica o "... (de contado)" si hay dos totales). */
export function rotuloTotal(texto: string | null | undefined, deContado: boolean): string {
  const propio = texto?.trim()
  if (!propio) return deContado ? 'Total de contado' : 'Total'
  return deContado ? `${propio} (de contado)` : propio
}
