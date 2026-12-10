// Lista de todos los planes de la clínica (v1.1.0): qué fecha se muestra, y cómo se filtra y se busca.
import { estadoVisible } from './enviar.ts'
import { sinTildes } from './pacientes.ts'
import type { EstadoPlan } from '../pages/plan/tipos'

export type FilaPlan = {
  id: string
  nombre: string
  numero: string | null
  estado: EstadoPlan
  version: number
  creado_en: string
  enviado_en: string | null
  aceptado_en: string | null
  vigencia_dias: number
  pacientes: { nombre: string } | null
  /** Lo último que tocó el paciente en su enlace (vista plan_ultima_respuesta); no viene de COLUMNAS_LISTA, se suma con `conRespuestas`. */
  respuesta?: 'acepta' | 'dudas' | 'agendar' | null
}

/** Solo las columnas que la lista muestra: con muchos planes no se trae contenido de más. */
export const COLUMNAS_LISTA = 'id, nombre, numero, estado, version, creado_en, enviado_en, aceptado_en, vigencia_dias, pacientes(nombre)'

/** La vista guarda la última respuesta del paciente aparte (un plan puede tener muchos eventos): se pega a cada fila por id de plan. */
export const conRespuestas = (filas: FilaPlan[], respuestas: { plan_id: string; tipo: string }[]): FilaPlan[] => {
  const por = new Map(respuestas.map((r) => [r.plan_id, r.tipo.replace('paciente_', '') as NonNullable<FilaPlan['respuesta']>]))
  return filas.map((f) => ({ ...f, respuesta: por.get(f.id) ?? null }))
}

/** La fecha más útil según el estado: aceptado -> cuándo aceptó; enviado, vencido o rechazado -> cuándo se envió; el resto -> cuándo se creó. */
export function fechaDelPlan(f: FilaPlan, ahora: number = Date.now()): { etiqueta: string; fecha: string } {
  const estado = estadoVisible(f, ahora)
  if (estado === 'aceptado' && f.aceptado_en) return { etiqueta: 'Aceptado', fecha: f.aceptado_en }
  if (['enviado', 'vencido', 'rechazado', 'aceptado'].includes(estado) && f.enviado_en) return { etiqueta: 'Enviado', fecha: f.enviado_en }
  return { etiqueta: 'Creado', fecha: f.creado_en }
}

/** Filtra por estado (el que se ve: un enviado ya vencido cuenta como vencido) y busca por paciente, nombre del plan o número de presupuesto, sin mayúsculas ni tildes.
 *  Ordena por la fecha que se muestra, la más reciente primero: así "los aceptados del mes" quedan juntos. */
export function filtrarPlanes(filas: FilaPlan[], estado: EstadoPlan | 'todos', busqueda: string, ahora: number = Date.now()): FilaPlan[] {
  const q = sinTildes(busqueda.trim())
  const fecha = (f: FilaPlan) => Date.parse(fechaDelPlan(f, ahora).fecha)
  return filas.filter((f) =>
    (estado === 'todos' || estadoVisible(f, ahora) === estado) &&
    (!q || sinTildes(f.pacientes?.nombre ?? '').includes(q) || sinTildes(f.nombre).includes(q) || sinTildes(f.numero ?? '').includes(q)))
    .sort((a, b) => fecha(b) - fecha(a))
}

export type ColumnaOrden = 'nombre' | 'paciente' | 'fecha'
export type DireccionOrden = 'asc' | 'desc'

/** Orden que elige la persona en la lista. «Fecha» usa la que muestra la lista (`fechaDelPlan`: aceptado, enviado o creado). */
export function ordenarPlanes(filas: FilaPlan[], columna: ColumnaOrden, direccion: DireccionOrden, ahora: number = Date.now()): FilaPlan[] {
  const signo = direccion === 'asc' ? 1 : -1
  const clave = (f: FilaPlan) => columna === 'nombre' ? sinTildes(f.nombre) : columna === 'paciente' ? sinTildes(f.pacientes?.nombre ?? '') : Date.parse(fechaDelPlan(f, ahora).fecha)
  return [...filas].sort((a, b) => {
    const ka = clave(a)
    const kb = clave(b)
    if (ka < kb) return -1 * signo
    if (ka > kb) return 1 * signo
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}
