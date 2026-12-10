// De lo diagnosticado y lo planeado a lo que dibujan la rueda y las dentaduras: lo MISMO para el documento (PDF) y para la pantalla, para que muestren lo mismo.
// Lógica pura (la prueba es documento/dentaduras.check.mjs y vista.check.mjs). documento/dentaduras.ts solo traduce los datos del presupuesto a estas entradas.
import { denticionDe, dibujoDiagnostico, dibujoPlan, esValida, ruedaDe, sinClasificar, type HallazgoEntrada, type SinDibujo, type TratamientoEntrada } from './mapa.ts'
import { CONDICIONES } from './odontograma.js'
import type { Denticion, MapaCondiciones } from './odontograma.js'
import { textoOpcion } from '../lib/pestanas.ts'
import { hayManual, ruedaEfectiva, type ManualRueda } from './rueda.ts'

export type Dentaduras = {
  /** Qué dentición se dibuja: la de leche si el plan solo trae piezas de leche. Con las dos (`mixta`) se dibujan una debajo de la otra. */
  den: Denticion
  mixta: boolean
  diagnostico: MapaCondiciones
  plan: MapaCondiciones
  /** Piezas con un hallazgo que el dibujo no sabe mostrar (anillo gris en el diagnóstico). */
  sinDibujoDiagnostico: number[]
  /** Piezas con un TRATAMIENTO sin dibujo (anillo gris en el plan): un hallazgo sin dibujo no tiene nada que hacer ahí. */
  sinDibujoPlan: number[]
  hayDiagnostico: boolean
  hayPlan: boolean
  /** Hay algo opcional dibujado: la imagen lo explica (más claro y punteado). */
  hayOpcional: boolean
  /** La rueda solo sale si hay diagnóstico (o algo encendido o apagado a mano): sin eso no hay nada que clasificar y todo diría "sin hallazgos" sin base. */
  hayRueda: boolean
  /** Lo que se ve: lo tocado a mano manda y lo demás es lo automático (rueda.ts). */
  rueda: ReturnType<typeof ruedaDe>
  /** Solo lo que dan los hallazgos, sin lo tocado a mano: la pantalla lo necesita para saber qué guardar al tocar un sector. */
  ruedaAuto: ReturnType<typeof ruedaDe>
  manual: ManualRueda
  sinClasificar: number
  /** Números de pieza que no existen: no se dibujan y el texto los lista. */
  invalidasDiagnostico: number[]
  invalidasPlan: number[]
  sinDibujo: { hallazgos: SinDibujo[]; tratamientos: SinDibujo[] }
  /** Lo diagnosticado en cada pieza, en palabras ("Corona existente, con fractura"), también lo que no tiene dibujo: es lo que lee quien no ve la imagen. */
  detalleDx: Record<number, string[]>
}

const GRADOS = ['', 'leve', 'moderado', 'severo']
const nombreDe = (modo: 'diagnostico' | 'plan', tipo: string) => (CONDICIONES[modo][tipo]?.etiqueta ?? tipo)
/** Lo que tiene una pieza, en palabras: para quien no ve el dibujo (lector de pantalla). Con `detalleDx` usa lo que dijo quien diagnosticó; sin él, lo que dice el dibujo (cara, grado, estado). */
export function describirPieza(pieza: number, diagnostico: MapaCondiciones, plan: MapaCondiciones, detalleDx: Record<number, string[]> = {}, sinDibujo: number[] = []): string {
  const dicho = (modo: 'diagnostico' | 'plan', lista: MapaCondiciones[number] | undefined) => (lista ?? []).map((c) => {
    const k = typeof c === 'string' ? { tipo: c } : c
    const extra = [
      k.caras?.length ? `cara${k.caras.length > 1 ? 's' : ''} ${k.caras.join(', ')}` : '',
      k.grado ? `grado ${GRADOS[k.grado]}` : '',
      k.estado ? (k.estado === 'bien' ? 'en buen estado' : 'con problema') : '',
      'opcional' in k && k.opcional ? 'opcional' : '',
    ].filter(Boolean)
    return `${nombreDe(modo, k.tipo)}${extra.length ? `, ${extra.join(', ')}` : ''}`
  })
  const hoy = detalleDx[pieza]?.length ? detalleDx[pieza] : dicho('diagnostico', diagnostico[pieza])
  if (hoy.length === 0 && sinDibujo.includes(pieza)) hoy.push('un hallazgo sin dibujo')
  const planeado = dicho('plan', plan[pieza])
  return [hoy.length > 0 && `Hoy: ${hoy.join('; ')}`, planeado.length > 0 && `Plan: ${planeado.join('; ')}`].filter(Boolean).join('. ')
}

/** `hallazgos` y `items` son las entradas de mapa.ts (la clave de dibujo primero, el nombre del catálogo de respaldo); `clavesOrtodoncia` lo marcado en ortodoncia. */
export function armarVista(hallazgos: HallazgoEntrada[], items: (TratamientoEntrada & { opcional?: boolean })[], clavesOrtodoncia: string[] = [], manual: ManualRueda = {}): Dentaduras {
  // Se busca primero por la clave de dibujo y después por el nombre del catálogo (respaldo): un hallazgo renombrado por la clínica se dibuja igual.
  const dx = dibujoDiagnostico(hallazgos)
  const pl = dibujoPlan(items, hallazgos)
  const delPlan = [...new Set(items.flatMap((i) => i.dientes))].filter(esValida)
  const sinDibujoPlan = delPlan.filter((p) => !pl.mapa[p])
  const claves = clavesOrtodoncia
  const detalleDx: Record<number, string[]> = {}
  for (const h of hallazgos) {
    const texto = `${h.nombre}${h.opcion ? `, ${textoOpcion(h.opcion.valor).toLowerCase()}` : ''}${h.caras.length ? `, cara${h.caras.length > 1 ? 's' : ''} ${h.caras.join(', ')}` : ''}`
    for (const d of h.dientes.filter(esValida)) { const l = (detalleDx[d] ??= []); if (!l.includes(texto)) l.push(texto) }
  }
  const piezas = [...Object.keys(dx.mapa).map(Number), ...dx.resaltar, ...Object.keys(pl.mapa).map(Number), ...sinDibujoPlan]
  const den = denticionDe(piezas)
  return {
    den: den === 'temporal' ? 'temporal' : 'permanente', mixta: den === 'mixta', diagnostico: dx.mapa, plan: pl.mapa, sinDibujoDiagnostico: dx.resaltar, sinDibujoPlan,
    hayDiagnostico: Object.keys(dx.mapa).length + dx.resaltar.length > 0, hayPlan: Object.keys(pl.mapa).length + sinDibujoPlan.length > 0,
    hayOpcional: Object.values(pl.mapa).some((l) => l.some((c) => typeof c !== 'string' && c.opcional)),
    hayRueda: hallazgos.length > 0 || claves.length > 0 || hayManual(manual), rueda: ruedaEfectiva(ruedaDe(hallazgos, claves), manual), ruedaAuto: ruedaDe(hallazgos, claves), manual, sinClasificar: sinClasificar(hallazgos, claves),
    invalidasDiagnostico: dx.invalidas, invalidasPlan: pl.invalidas, sinDibujo: { hallazgos: dx.sinDibujo, tratamientos: pl.sinDibujo }, detalleDx,
  }
}
