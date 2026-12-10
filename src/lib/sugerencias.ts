// "Hallazgo → tratamiento" (spec §5, punto 3). Lógica pura: del diagnóstico y de la ortodoncia sale la lista de tratamientos que se sugieren.
import type { Ortodoncia } from './diagnostico'
import type { Unidad } from './totales'

export type DxSugerencia = { hallazgoId: string; dientes: number[] }
export type Relacion = { hallazgoId: string; tratamientoId: string }
export type TratamientoSugerible = { id: string; nombre: string; unidad: Unidad; precio: number; dibujo?: string | null }
/** `dibujo`: la clave fija del tratamiento (migración 0029), para que el plan la copie a la línea. */
export type ItemSugerido = { tratamientoId: string; nombre: string; unidad: Unidad; precio: number; cantidad: number; dientes: number[]; dibujo?: string | null }

/**
 * Un tratamiento aparece una sola vez aunque lo pidan varios hallazgos (se juntan sus dientes) y no se sugiere si ya está en el plan.
 * Solo el tratamiento por diente lleva dientes y cantidad = cuántos; el resto va con cantidad 1.
 */
export function sugerir(
  diagnosticos: DxSugerencia[],
  relaciones: Relacion[],
  tratamientos: TratamientoSugerible[],
  { hallazgosOrtodoncia = [], yaAgregados = [] }: { hallazgosOrtodoncia?: string[]; yaAgregados?: string[] } = {},
): ItemSugerido[] {
  const fuentes = [...diagnosticos, ...hallazgosOrtodoncia.map((hallazgoId) => ({ hallazgoId, dientes: [] as number[] }))]
  const dientesPor = new Map<string, Set<number>>() // por tratamiento, en el orden en que aparece
  for (const f of fuentes) {
    for (const r of relaciones) {
      if (r.hallazgoId !== f.hallazgoId || yaAgregados.includes(r.tratamientoId)) continue
      const dientes = dientesPor.get(r.tratamientoId) ?? new Set<number>()
      f.dientes.forEach((d) => dientes.add(d))
      dientesPor.set(r.tratamientoId, dientes)
    }
  }
  return [...dientesPor].flatMap(([id, dientes]): ItemSugerido[] => {
    const t = tratamientos.find((x) => x.id === id)
    if (!t) return [] // el tratamiento se borró del catálogo
    const lista = t.unidad === 'diente' ? [...dientes].sort((a, b) => a - b) : []
    return [{ tratamientoId: t.id, nombre: t.nombre, unidad: t.unidad, precio: t.precio, cantidad: Math.max(lista.length, 1), dientes: lista, ...(t.dibujo ? { dibujo: t.dibujo } : {}) }]
  })
}

/** Nombres con que el catálogo de hallazgos trae lo que se marca en la sección de ortodoncia (migración del catálogo, grupos "Mordida y alineación" y "Función y articulación"). */
const NOMBRE_PROBLEMA: Record<string, string> = {
  apinamiento: 'Apiñamiento dental',
  diastema: 'Espacios entre dientes (diastema)',
  mordida_abierta: 'Mordida abierta',
  mordida_profunda: 'Mordida profunda',
  mordida_cruzada_anterior: 'Mordida cruzada anterior',
  mordida_cruzada_posterior: 'Mordida cruzada posterior',
  resalte: 'Resalte aumentado',
  desvio_linea_media: 'Desvío de la línea media',
}
const NOMBRE_ATM: Record<string, string> = { bruxismo: 'Bruxismo', chasquido: 'Trastorno de la articulación (ATM)', dolor: 'Trastorno de la articulación (ATM)', apertura_limitada: 'Trastorno de la articulación (ATM)', dolor_muscular: 'Trastorno de la articulación (ATM)' }

export function nombresHallazgosOrtodoncia(o: Pick<Ortodoncia, 'clase' | 'problemas' | 'perfil' | 'atm'> | null): string[] {
  if (!o) return []
  const nombres = [
    ...(o.clase ? [`Maloclusión Clase ${o.clase}`] : []),
    ...o.problemas.map((p) => NOMBRE_PROBLEMA[p]),
    ...(o.perfil ? ['Perfil facial'] : []),
    ...o.atm.map((a) => NOMBRE_ATM[a]),
  ].filter(Boolean)
  return [...new Set(nombres)]
}

/** Ids de los hallazgos del catálogo que corresponden a lo marcado en ortodoncia (si la clínica borró uno, simplemente no está). */
export function hallazgosDeOrtodoncia(o: Pick<Ortodoncia, 'clase' | 'problemas' | 'perfil' | 'atm'> | null, hallazgos: { id: string; nombre: string }[]): string[] {
  const nombres = nombresHallazgosOrtodoncia(o)
  return hallazgos.filter((h) => nombres.includes(h.nombre)).map((h) => h.id)
}
