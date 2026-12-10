// Reglas del diagnóstico: qué es un diente válido, qué cara existe y qué se puede guardar. La base repite las de dientes y caras
// (migración 0007) para que ni un cliente defectuoso las salte; aquí se avisa con palabras antes de intentar guardar.
import { listaDientes } from './nomenclatura.ts'

/** Numeración FDI: permanentes 11-18, 21-28, 31-38, 41-48 y de leche 51-55, 61-65, 71-75, 81-85. */
export function esDienteFDI(n: unknown): boolean {
  if (typeof n !== 'number' || !Number.isInteger(n)) return false
  const cuadrante = Math.floor(n / 10)
  const posicion = n % 10
  if (cuadrante >= 1 && cuadrante <= 4) return posicion >= 1 && posicion <= 8
  if (cuadrante >= 5 && cuadrante <= 8) return posicion >= 1 && posicion <= 5
  return false
}

export const CARAS = [
  { id: 'oclusal', texto: 'Oclusal o incisal' },
  { id: 'mesial', texto: 'Mesial' },
  { id: 'distal', texto: 'Distal' },
  { id: 'vestibular', texto: 'Vestibular' },
  { id: 'lingual', texto: 'Lingual o palatina' },
] as const
export type Cara = (typeof CARAS)[number]['id']

/** `libre`: el diagnóstico con nombre propio ("Otro"); sus dientes son opcionales. `dientes_opcionales` y `caras_opcionales`: el hallazgo se puede marcar con o sin ellos (periodontitis, desgaste, fractura). */
type ReglasHallazgo = { usa_dientes: boolean; usa_caras: boolean; libre?: boolean; dientes_opcionales?: boolean; caras_opcionales?: boolean }

/** Las caras son de un diente: un hallazgo sin dientes no las usa aunque su bandera diga que sí (la base ya no deja crear uno así). */
export const usaCaras = (h: ReglasHallazgo) => h.usa_caras && h.usa_dientes

/** Texto del problema, o null si se puede guardar. */
export function validarDiagnostico(h: ReglasHallazgo, dientes: number[], caras: string[]): string | null {
  if (h.usa_dientes && !h.libre && !h.dientes_opcionales && dientes.length === 0) return 'Elija al menos un diente'
  if (!h.usa_dientes && dientes.length > 0) return 'Este hallazgo no se marca en dientes'
  const malo = dientes.find((d) => !esDienteFDI(d))
  if (malo !== undefined) return `El diente ${malo} no existe en la numeración FDI`
  if (usaCaras(h) && !h.caras_opcionales && caras.length === 0) return 'Elija al menos una cara'
  if (!usaCaras(h) && caras.length > 0) return 'Este hallazgo no usa caras'
  if (caras.some((c) => !CARAS.some((k) => k.id === c))) return 'Esa cara no existe'
  return null
}

type ReglasAgregar = ReglasHallazgo & { nombre: string; dibujo?: string | null; opcion_tipo?: 'grado' | 'estado' | 'ubicacion' | null; opciones?: readonly string[] | null }

const NOMBRE_OPCION = { grado: 'el grado', estado: 'el estado', ubicacion: 'la ubicación' } as const
/** Zona del seno maxilar (FDI): el sistema de referencia solo deja marcar dientes de aquí. Los de leche (53 a 55, 63 a 65) son un extra nuestro: el sistema de referencia no tiene dientes de leche. */
const DIENTES_DEL_SENO = [18, 17, 16, 15, 14, 13, 23, 24, 25, 26, 27, 28, 53, 54, 55, 63, 64, 65]
// shortcut: las reglas de tramo, seno y periodontitis se reconocen por la clave `dibujo`; un hallazgo creado a mano sin `dibujo` solo pide un diente, mejorarlo si la clínica empieza a crear los suyos.
/** Claves de dibujo de los hallazgos que cubren un tramo: piden dos dientes o más, de una misma mandíbula. */
const DE_TRAMO = ['ferulizacion', 'puente', 'protesis']
/** Decena 1 o 2 (y 5 o 6 en leche) = arriba; 3 o 4 (7 u 8) = abajo. */
const arriba = (d: number) => [1, 2, 5, 6].includes(Math.floor(d / 10))

/** El diente es opcional solo en Placa, Gingivitis (y el diagnóstico libre); Periodontitis (dibujo "hueso") lo exige en el sistema de referencia aunque la base la deje marcar sin dientes. */
export const dienteOpcional = (h: Pick<ReglasAgregar, 'dientes_opcionales' | 'dibujo'>) => !!h.dientes_opcionales && h.dibujo !== 'hueso'

/** Un valor guardado que ya no existe (el "recto" de antes de la migración 0036) cuenta como Normal (null): no se imprime y se ve marcado "Normal". */
export const perfilConocido = (v: unknown): 'convexo' | 'concavo' | null => (v === 'convexo' || v === 'concavo' ? v : null)
export const caraInferiorConocida = (v: unknown): 'corta' | 'alargada' | null => (v === 'corta' || v === 'alargada' ? v : null)

/**
 * Lo que falta para encender "Agregar", en una línea corta ("Falta elegir la cara."), o null si ya se puede.
 * Sigue lo que el sistema de referencia exige por condición (revisión y código, 17-nov-2026): diente, cara, y el grado, estado o ubicación que la condición pide.
 * Gingivitis y Placa no exigen diente (alcanza el grado); Periodontitis, Recesión y Movilidad sí. Es más estricta que `validarDiagnostico`, que es la red de la base.
 */
export function faltaParaAgregar(h: ReglasAgregar | null, dientes: number[], caras: string[], opcion: string | readonly string[] | null, nombreLibre = ''): string | null {
  if (!h) return 'Falta elegir una condición.'
  const marcadas = typeof opcion === 'string' ? [opcion] : (opcion ?? [])
  if (h.libre) return nombreLibre.trim() ? null : 'Falta escribir el nombre del diagnóstico.'
  const falta: string[] = []
  const minimo = h.dibujo && DE_TRAMO.includes(h.dibujo) ? 2 : 1
  if (h.usa_dientes && !dienteOpcional(h) && dientes.length < minimo) falta.push(minimo === 2 ? 'al menos dos dientes' : 'el diente')
  if (usaCaras(h) && !h.caras_opcionales && caras.length === 0) falta.push('la cara')
  if (h.opcion_tipo && (h.opciones?.length ?? 0) > 0 && marcadas.length === 0) falta.push(NOMBRE_OPCION[h.opcion_tipo])
  if (falta.length) return `Falta elegir ${falta.length > 1 ? `${falta.slice(0, -1).join(', ')} y ${falta[falta.length - 1]}` : falta[0]}.`
  if (h.dibujo === 'seno' && dientes.some((d) => !DIENTES_DEL_SENO.includes(d))) return 'El seno maxilar solo se marca en los dientes 13 al 18 y 23 al 28.'
  if (h.dibujo && DE_TRAMO.includes(h.dibujo) && new Set(dientes.map(arriba)).size > 1) return 'Los dientes tienen que ser de la misma mandíbula.'
  return null
}

// ── Estado de varias casillas (regla) ───────────────────────────────────────────────────────────────
/** Los hallazgos (por su clave de dibujo) donde se pueden marcar varias opciones a la vez: el estado de restauración, carilla, corona, onlay, puente, prótesis e implante, y Externa e Interna juntas en la reabsorción. La base repite la lista (migración 0037). */
export const DIBUJOS_DE_VARIAS_OPCIONES = ['restauracion', 'carilla', 'corona', 'onlay', 'puente', 'protesis', 'implante', 'reabsorcion']
type ConVariasOpciones = { dibujo?: string | null; opcion_tipo?: string | null; opciones?: readonly string[] | null }
export const admiteVarias = (h: Pick<ConVariasOpciones, 'dibujo' | 'opcion_tipo'>) => !!h.opcion_tipo && !!h.dibujo && DIBUJOS_DE_VARIAS_OPCIONES.includes(h.dibujo)

/**
 * Lo marcado tras tocar una opción. En uno de varias casillas: tocar "En buen estado" borra las demás y tocar cualquier otra borra "En buen estado" (regla, `toggleOption`);
 * volver a tocar una marcada la quita. En los demás se elige una sola (volver a tocarla la quita). La lista sale en el orden del catálogo, no en el que se tocaron.
 */
export function alternarOpcion(h: ConVariasOpciones, actuales: readonly string[], id: string): string[] {
  if (actuales.includes(id)) return actuales.filter((x) => x !== id)
  if (!admiteVarias(h)) return [id]
  const nuevas = id === 'ok' ? ['ok'] : [...actuales.filter((x) => x !== 'ok'), id]
  const orden = h.opciones ?? []
  return [...nuevas].sort((a, b) => orden.indexOf(a) - orden.indexOf(b))
}

/** Texto del problema si lo marcado no es válido para el hallazgo, o null. Misma regla que la base (migración 0037). */
export function validarOpciones(h: ConVariasOpciones, marcadas: readonly string[]): string | null {
  if (marcadas.some((o) => !(h.opciones ?? []).includes(o))) return 'Esa opción no corresponde a este hallazgo'
  if (new Set(marcadas).size !== marcadas.length) return 'Una opción no se puede repetir'
  if (marcadas.length > 1 && !admiteVarias(h)) return 'Este hallazgo admite una sola opción'
  if (marcadas.length > 1 && marcadas.includes('ok')) return '"En buen estado" no se combina con otro estado'
  return null
}

/** Lo marcado como lo entienden el dibujo, la rueda y el PDF: el tipo y las opciones juntas por coma (los ids no llevan comas). Sin nada marcado, null: nunca se inventa una. */
export const opcionDeLista = (tipo: 'grado' | 'estado' | 'ubicacion' | null | undefined, marcadas: readonly string[] | null | undefined) =>
  tipo && marcadas && marcadas.length > 0 ? { tipo, valor: marcadas.join(',') } : null

/** Los avisos que hablan de las caras salen junto a las caras (en el celular, abajo del todo quedan lejos de lo que hay que corregir). */
export const esAvisoDeCaras = (aviso: string) => /\bcaras?\b/i.test(aviso)

/** "Diente 16" o "Dientes 8, 3": con la numeración de la clínica (FDI o Universal), aunque en la base el diente sea siempre FDI. */
export const etiquetaDientes = (dientes: number[]) => (dientes.length === 0 ? '' : `${dientes.length === 1 ? 'Diente' : 'Dientes'} ${listaDientes(dientes)}`)

/** En el orden del diente (oclusal, mesial...), no en el que se tocaron. */
export const etiquetaCaras = (caras: string[]) => CARAS.filter((c) => caras.includes(c.id)).map((c) => c.id).join(', ')

// Sección de ortodoncia (spec §5, punto 2): sin dientes. Los ids son los que guarda la base (check en la migración 0007).
export const OPCIONES_ORTODONCIA = {
  clase: [{ id: 'I', texto: 'Clase I' }, { id: 'II', texto: 'Clase II' }, { id: 'III', texto: 'Clase III' }],
  problemas: [
    { id: 'apinamiento', texto: 'Apiñamiento' },
    { id: 'diastema', texto: 'Diastema' },
    { id: 'mordida_abierta', texto: 'Mordida abierta' },
    { id: 'mordida_profunda', texto: 'Mordida profunda' },
    { id: 'mordida_cruzada_anterior', texto: 'Mordida cruzada anterior' },
    { id: 'mordida_cruzada_posterior', texto: 'Mordida cruzada posterior' },
    { id: 'resalte', texto: 'Resalte' },
    { id: 'desvio_linea_media', texto: 'Desvío de línea media' },
    { id: 'desarmonia_esqueletica', texto: 'Desarmonía esquelética' },
  ],
  // "Normal" no es una opción guardada: es el valor vacío (null), y la pantalla lo muestra marcado cuando no hay otro elegido.
  perfil: [{ id: 'convexo', texto: 'Convexo' }, { id: 'concavo', texto: 'Cóncavo' }],
  atm: [
    { id: 'bruxismo', texto: 'Bruxismo' },
    { id: 'chasquido', texto: 'Chasquido al abrir' },
    { id: 'dolor', texto: 'Dolor en la articulación' },
    { id: 'apertura_limitada', texto: 'Apertura limitada' },
    { id: 'dolor_muscular', texto: 'Dolor o cansancio de los músculos de la cara' },
  ],
  caraInferior: [{ id: 'corta', texto: 'Corta' }, { id: 'alargada', texto: 'Alargada' }], // sin "Normal": es null, igual que el perfil
} as const

export type Ortodoncia = {
  id: string
  plan_id: string
  clase: 'I' | 'II' | 'III' | null
  problemas: string[]
  perfil: 'convexo' | 'concavo' | null // null = normal
  atm: string[]
  /** Parte inferior de la cara (migración 0029); null si no se marcó. */
  cara_inferior?: 'corta' | 'alargada' | null
  observaciones: string | null
}

const texto = (lista: readonly { id: string; texto: string }[], id: string) => lista.find((o) => o.id === id)?.texto ?? id

/** Lo marcado en ortodoncia como líneas para la lista "Encontrado". */
export function lineasOrtodoncia(o: Pick<Ortodoncia, 'clase' | 'problemas' | 'perfil' | 'atm' | 'cara_inferior'> | null): string[] {
  if (!o) return []
  const O = OPCIONES_ORTODONCIA
  const perfil = perfilConocido(o.perfil)
  const cara = caraInferiorConocida(o.cara_inferior)
  return [
    ...(o.clase ? [`Maloclusión ${texto(O.clase, o.clase)}`] : []),
    ...O.problemas.filter((p) => o.problemas.includes(p.id)).map((p) => p.texto),
    ...(perfil ? [`Perfil ${texto(O.perfil, perfil).toLowerCase()}`] : []),
    ...(cara ? [`Parte inferior de la cara ${texto(O.caraInferior, cara).toLowerCase()}`] : []),
    ...O.atm.filter((a) => o.atm.includes(a.id)).map((a) => a.texto),
  ]
}
