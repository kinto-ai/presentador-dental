import type { Descuento, Etapa, Item, Unidad } from '../../lib/totales'

export type EstadoPlan = 'borrador' | 'por_aprobar' | 'aprobado' | 'enviado' | 'aceptado' | 'rechazado' | 'vencido'

export const ESTADOS: Record<EstadoPlan, { texto: string; tono: 'neutro' | 'info' | 'aviso' | 'exito' | 'alerta' }> = {
  borrador: { texto: 'Borrador', tono: 'neutro' },
  por_aprobar: { texto: 'Por aprobar', tono: 'aviso' },
  aprobado: { texto: 'Aprobado', tono: 'exito' },
  enviado: { texto: 'Enviado', tono: 'info' },
  aceptado: { texto: 'Aceptado', tono: 'exito' },
  rechazado: { texto: 'Rechazado', tono: 'alerta' },
  vencido: { texto: 'Vencido', tono: 'alerta' },
}

export type Plan = {
  id: string
  paciente_id: string
  nombre: string
  estado: EstadoPlan
  version: number
  /** Para mostrar "vencido" cuando se cumple la vigencia (estadoVisible). */
  enviado_en?: string | null
  vigencia_dias?: number
  pacientes: { nombre: string; nacimiento: string | null } | null
}

export type Diagnostico = {
  id: string
  hallazgo_id: string
  dientes: number[]
  caras: string[]
  /** Grado, estado o ubicación elegidos; null si no se marcó ninguno. */
  opcion: string | null
  /** Nombre que escribió quien diagnosticó (solo el diagnóstico "Otro"). */
  nombre_libre: string | null
  orden: number
  observaciones: string | null
  /** Solo para la clínica: nunca llega al documento del paciente. */
  nota_interna: string | null
}

export type DescuentoFila = { descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null }

export type EtapaFila = DescuentoFila & { id: string; orden: number; nombre: string; descripcion: string | null }

/** `tratamiento_id` null: línea libre (no está en el catálogo). `nota` la lee el paciente en el PDF. */
export type ItemFila = DescuentoFila & {
  id: string
  etapa_id: string
  tratamiento_id: string | null
  nombre: string
  unidad: Unidad
  precio: number
  cantidad: number
  dientes: number[]
  opcional: boolean
  prima: number | null
  mensualidad: number | null
  meses: number | null
  orden: number
  nota: string | null
  /** Clave fija de dibujo (migración 0029): el documento dibuja por ella, no por el nombre. */
  dibujo?: string | null
  /** Cuándo se haría (o se hizo) este tratamiento, 'AAAA-MM-DD' (migración 0031); null = no se anotó y el documento no dice nada. */
  fecha_realizacion?: string | null
}

export const COLUMNAS_ETAPA = 'id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor'
export const COLUMNAS_ITEM = 'id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo, fecha_realizacion'

/** Planes que ya se enviaron: no se editan, se versionan (nueva_version). */
export const ESTADOS_CERRADOS: EstadoPlan[] = ['enviado', 'aceptado', 'rechazado', 'vencido']

export const descuentoDe = (f: DescuentoFila): Descuento =>
  f.descuento_tipo && f.descuento_valor !== null && f.descuento_nombre ? { nombre: f.descuento_nombre, tipo: f.descuento_tipo, valor: f.descuento_valor } : null

export const itemParaCalculo = (i: ItemFila): Item => ({
  id: i.id, etapaId: i.etapa_id, unidad: i.unidad, precio: i.precio, cantidad: i.cantidad, opcional: i.opcional,
  cuotas: i.unidad === 'cuotas' && i.prima !== null && i.mensualidad !== null && i.meses !== null ? { prima: i.prima, mensualidad: i.mensualidad, meses: i.meses } : undefined,
  descuento: descuentoDe(i),
})

export const etapaParaCalculo = (e: EtapaFila): Etapa => ({ id: e.id, orden: e.orden, nombre: e.nombre, descuento: descuentoDe(e) })
