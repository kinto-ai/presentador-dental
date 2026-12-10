// Aviso de tarifa mínima del Colegio (spec §5 punto 5 y §9). Solo detecta: qué hacer con el aviso (bloquear, avisar o nada) lo decide el Dr.
// (pregunta 1 de la sección 10); mientras tanto la pantalla pide que el doctor confirme al aprobar.
import { calcularPlan, netoItem, type Descuento, type Etapa, type Item } from './totales.ts' // con .ts: las pruebas lo cargan directo con node

/** `tratamientoId` null: línea libre, que no tiene tarifa del Colegio con qué compararse. */
export type ItemTarifa = Item & { tratamientoId: string | null; nombre: string }
export type Alerta = { itemId: string; nombre: string; precioFinal: number; minimo: number }

/**
 * Compara el precio FINAL de cada ítem (ya con los descuentos de su línea, de su etapa y del plan) con el mínimo de su línea del Colegio, en la misma
 * unidad que la tabla (por diente, por arcada o por servicio; en cuotas, el total de prima y mensualidades). Sin línea en la tabla no se avisa.
 * `mapeo`: tratamiento -> códigos de la tabla; con varios, vale el mayor mínimo. Un descuento de monto se reparte en proporción al ítem.
 * Un ítem obligatorio se juzga sin los opcionales (donde el descuento le pesa más); uno opcional, con todo incluido.
 */
export function revisarTarifas(
  etapas: Etapa[],
  items: ItemTarifa[],
  mapeo: Record<string, string[]>,
  tarifas: Record<string, { minimo: number }>,
  descuentoPlan: Descuento = null,
): Alerta[] {
  const plan = calcularPlan(etapas, items, descuentoPlan)
  const alertas: Alerta[] = []
  for (const it of items) {
    const lineas = (it.tratamientoId ? mapeo[it.tratamientoId] ?? [] : []).map((c) => tarifas[c]).filter(Boolean)
    const etapa = plan.etapas.find((e) => e.etapaId === it.etapaId)
    if (lineas.length === 0 || !etapa) continue
    const escenario = it.opcional ? 'max' : 'min'
    const suma = plan.etapas.reduce((s, e) => s + e.neto[escenario], 0)
    // El precio del ítem ya trae su descuento de línea; el factor de la etapa mide solo el descuento de la etapa.
    const factorEtapa = etapa.lineas[escenario] === 0 ? 1 : etapa.neto[escenario] / etapa.lineas[escenario]
    const factorPlan = suma === 0 ? 1 : plan.neto[escenario] / suma
    const unidades = it.unidad === 'cuotas' ? 1 : Math.max(it.cantidad, 1)
    const precioFinal = Math.round((netoItem(it) * factorEtapa * factorPlan) / unidades)
    const minimo = Math.max(...lineas.map((l) => l.minimo))
    if (precioFinal < minimo) alertas.push({ itemId: it.id, nombre: it.nombre, precioFinal, minimo })
  }
  return alertas
}
