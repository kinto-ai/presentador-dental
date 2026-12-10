// Plantillas de plan (spec §5, punto 9). Lógica pura: de un plan a su contenido guardable, y del contenido a las filas de un plan nuevo.
// La plantilla guarda QUÉ se hace (tratamientos, cantidades, opcionales, cuotas, descuentos y notas), no cuánto costaba: al usarla, el nombre, la unidad
// y el precio salen del catálogo de hoy. Los dientes tampoco se guardan: son de aquel paciente.
// Una línea libre (sin tratamiento del catálogo) no tiene de dónde sacar sus datos, así que guarda los suyos en `libre`.
import { cuotasPorDefecto, type Descuento, type Unidad } from './totales.ts'

const descuentoDe = (f: { descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null }): Descuento =>
  f.descuento_tipo && f.descuento_valor !== null && f.descuento_nombre ? { nombre: f.descuento_nombre, tipo: f.descuento_tipo, valor: f.descuento_valor } : null

export type CuotasPlantilla = { prima: number; mensualidad: number; meses: number }
/** `dibujo`: la clave fija de la línea (una que vino de Valores no tiene tratamiento del que sacarla; sin esto se perdía al guardar la plantilla). */
export type LineaLibre = { nombre: string; unidad: Unidad; precio: number; dibujo?: string | null }
/** `descuento` y `nota` pueden faltar en plantillas guardadas antes de la 1.1.0. */
export type ItemPlantilla = {
  tratamientoId: string | null; cantidad: number; opcional: boolean; cuotas: CuotasPlantilla | null
  descuento?: Descuento; nota?: string | null; libre?: LineaLibre
}
export type EtapaPlantilla = { nombre: string; descripcion: string | null; descuento: Descuento; items: ItemPlantilla[] }
export type ContenidoPlantilla = { descuento: Descuento; etapas: EtapaPlantilla[] }

type EtapaOrigen = { id: string; orden: number; nombre: string; descripcion: string | null; descuento: Descuento }
type ItemOrigen = {
  etapa_id: string; tratamiento_id: string | null; nombre: string; unidad: Unidad; precio: number; cantidad: number; opcional: boolean
  prima: number | null; mensualidad: number | null; meses: number | null; orden: number; nota: string | null; dibujo?: string | null
  descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null
}
type TratamientoActual = { id: string; nombre: string; unidad: Unidad; precio: number; dibujo?: string | null }

export function contenidoDePlan(etapas: EtapaOrigen[], items: ItemOrigen[], descuentoPlan: Descuento): ContenidoPlantilla {
  return {
    descuento: descuentoPlan,
    etapas: [...etapas].sort((a, b) => a.orden - b.orden).map((e) => ({
      nombre: e.nombre,
      descripcion: e.descripcion,
      descuento: e.descuento,
      items: items.filter((i) => i.etapa_id === e.id).sort((a, b) => a.orden - b.orden).map((i) => ({
        tratamientoId: i.tratamiento_id,
        cantidad: i.cantidad,
        opcional: i.opcional,
        cuotas: i.prima !== null && i.mensualidad !== null && i.meses !== null ? { prima: i.prima, mensualidad: i.mensualidad, meses: i.meses } : null,
        descuento: descuentoDe(i),
        nota: i.nota,
        ...(i.tratamiento_id === null ? { libre: { nombre: i.nombre, unidad: i.unidad, precio: i.precio, ...(i.dibujo ? { dibujo: i.dibujo } : {}) } } : {}),
      })),
    })),
  }
}

export type ItemNuevo = {
  tratamiento_id: string | null; nombre: string; unidad: Unidad; precio: number; cantidad: number; dientes: number[]; opcional: boolean
  prima: number | null; mensualidad: number | null; meses: number | null; orden: number
  descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null; nota: string | null; dibujo?: string
}
export type EtapaNueva = { nombre: string; descripcion: string | null; descuento: Descuento; orden: number; items: ItemNuevo[] }

/** Los valores de cuotas de la clínica (Preferencias); sin ellos valen los de fábrica. Solo se usan para un tratamiento que la plantilla no traía en cuotas. */
export type Reparto = { meses?: number; primaPct?: number }

/** Filas para el plan nuevo. Un tratamiento que ya no está en el catálogo se omite y se cuenta en `omitidos`; una línea libre vuelve con sus propios datos. */
export function filasDePlantilla(c: ContenidoPlantilla, catalogo: TratamientoActual[], reparto: Reparto = {}): { etapas: EtapaNueva[]; descuento: Descuento; omitidos: number } {
  let omitidos = 0
  const etapas = c.etapas.map((e, n): EtapaNueva => {
    const items = e.items.flatMap((i): ItemNuevo[] => {
      const t = i.tratamientoId === null ? i.libre && { id: null, ...i.libre } : catalogo.find((x) => x.id === i.tratamientoId)
      if (!t) { omitidos++; return [] }
      const cuotas = t.unidad === 'cuotas' ? (i.cuotas ?? cuotasPorDefecto(t.precio, reparto.meses, reparto.primaPct)) : null
      return [{
        tratamiento_id: t.id, nombre: t.nombre, unidad: t.unidad, precio: t.precio, cantidad: cuotas ? 1 : i.cantidad, dientes: [], opcional: i.opcional,
        prima: cuotas?.prima ?? null, mensualidad: cuotas?.mensualidad ?? null, meses: cuotas?.meses ?? null, orden: 0,
        descuento_nombre: i.descuento?.nombre ?? null, descuento_tipo: i.descuento?.tipo ?? null, descuento_valor: i.descuento?.valor ?? null, nota: i.nota ?? null,
        ...('dibujo' in t && t.dibujo ? { dibujo: t.dibujo } : {}), // la clave fija del tratamiento viaja a la línea nueva
      }]
    }).map((it, k) => ({ ...it, orden: k + 1 }))
    return { nombre: e.nombre, descripcion: e.descripcion, descuento: e.descuento, orden: n + 1, items }
  })
  return { etapas, descuento: c.descuento, omitidos }
}
