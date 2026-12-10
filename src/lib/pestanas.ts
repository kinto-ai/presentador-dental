// Pestañas del diagnóstico, opción por condición (grado, estado, ubicación), claves de dibujo y orden de la lista.
// Lógica pura: la pantalla (Diagnostico.tsx) solo la pinta. Los ids son los que guarda la base (migración 0029) y los que lleva contenido/hallazgos.md.

export const PESTANAS = [
  { id: 'caries_fracturas', texto: 'Caries, fracturas y desgaste' },
  { id: 'encias_hueso', texto: 'Encías y hueso' },
  { id: 'endodoncia', texto: 'Endodoncia' },
  { id: 'ausentes_implantes', texto: 'Piezas ausentes e implantes' },
  { id: 'operatoria_color', texto: 'Operatoria y color' },
  { id: 'rehabilitacion', texto: 'Rehabilitación oral' },
  { id: 'ortodoncia_rostro_atm', texto: 'Ortodoncia, rostro y articulación' },
  { id: 'otro', texto: 'Otro' },
] as const
export type PestanaId = (typeof PESTANAS)[number]['id']
export const ORTODONCIA_PESTANA: PestanaId = 'ortodoncia_rostro_atm'

/** Un hallazgo sin pestaña (uno que la clínica agregó por su cuenta) cae en "Otro". */
export const pestanaDe = (h: { pestana?: string | null }): PestanaId => PESTANAS.find((p) => p.id === h.pestana)?.id ?? 'otro'

export type TipoOpcion = 'grado' | 'estado' | 'ubicacion'
export const TITULO_OPCION: Record<TipoOpcion, string> = { grado: 'Grado', estado: 'Estado', ubicacion: 'Ubicación' }

/** Todas las opciones que existen, con el texto que ve la persona. Una opción lleva solo las que su hallazgo permite (hallazgos.opciones). */
export const TEXTO_OPCION: Record<string, string> = {
  leve: 'Leve', moderado: 'Moderado', severo: 'Severo',
  aceptable: 'Aceptable', no_aceptable: 'No aceptable',
  ok: 'En buen estado', deficiente: 'Deficiente',
  mal_posicionado: 'Mal posicionado', con_perdida_osea: 'Con pérdida de hueso', con_encia_retraida: 'Con encía retraída',
  con_filtracion: 'Con filtración o caries', con_desgaste: 'Con desgaste', con_fractura: 'Con fractura', con_color: 'Con color alterado', poco_estetico: 'Estética deficiente',
  corona: 'Corona', raiz: 'Raíz', externo: 'Externa', interno: 'Interna',
}

type ConOpciones = { opcion_tipo?: TipoOpcion | null; opciones?: string[] | null }

/** Lo que pide el hallazgo al marcarlo, o null si no pide nada. */
export function opcionesDe(h: ConOpciones): { tipo: TipoOpcion; titulo: string; valores: { id: string; texto: string }[] } | null {
  if (!h.opcion_tipo || !h.opciones || h.opciones.length === 0) return null
  return { tipo: h.opcion_tipo, titulo: TITULO_OPCION[h.opcion_tipo], valores: h.opciones.map((id) => ({ id, texto: TEXTO_OPCION[id] ?? id })) }
}

/** Sin opción marcada no se inventa ninguna: null es válido. Una opción tiene que ser de las del hallazgo. */
export function validarOpcion(h: ConOpciones, opcion: string | null): string | null {
  if (opcion === null) return null
  if (!(h.opciones ?? []).includes(opcion)) return 'Esa opción no corresponde a este hallazgo'
  return null
}

/** Con varias opciones juntas por coma ("con_desgaste,con_fractura") salen sus textos unidos por coma: así la columna "Grado/Estado" del PDF y la lista dicen todos los estados. */
export const textoOpcion = (id: string | null | undefined) => (id ? id.split(',').map((x) => TEXTO_OPCION[x] ?? x).join(', ') : '')

/** Lo que la sección de ortodoncia ya cubre con sus listas (sin marcar diente): no se ofrece también como hallazgo suelto en esa pestaña. */
export const NOMBRES_CUBIERTOS_POR_ORTODONCIA = [
  'Maloclusión Clase I', 'Maloclusión Clase II', 'Maloclusión Clase III', 'Apiñamiento dental', 'Espacios entre dientes (diastema)',
  'Mordida abierta', 'Mordida profunda', 'Mordida cruzada anterior', 'Mordida cruzada posterior', 'Resalte aumentado', 'Desvío de la línea media',
  'Bruxismo', 'Trastorno de la articulación (ATM)', 'Perfil facial',
]

type Listable = { id: string; nombre: string; pestana?: string | null }

/** Hallazgos que se ofrecen en una pestaña, en orden alfabético. */
export function hallazgosDePestana<T extends Listable>(hallazgos: T[], pestana: PestanaId): T[] {
  return hallazgos
    .filter((h) => pestanaDe(h) === pestana && !(pestana === ORTODONCIA_PESTANA && NOMBRES_CUBIERTOS_POR_ORTODONCIA.includes(h.nombre)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

/** Cuántos ítems del diagnóstico hay en cada pestaña (la ortodoncia suma sus líneas a su pestaña). */
export function contarPorPestana(dx: { hallazgo_id: string }[], hallazgos: Listable[], lineasOrtodoncia: number): Record<PestanaId, number> {
  const cuenta = Object.fromEntries(PESTANAS.map((p) => [p.id, 0])) as Record<PestanaId, number>
  const porId = new Map(hallazgos.map((h) => [h.id, h]))
  for (const d of dx) { const h = porId.get(d.hallazgo_id); cuenta[h ? pestanaDe(h) : 'otro']++ }
  cuenta[ORTODONCIA_PESTANA] += lineasOrtodoncia
  return cuenta
}

/** El diagnóstico libre se llama como lo escribió quien diagnosticó; el resto, como su hallazgo. */
export const nombreDelItem = (d: { nombre_libre?: string | null }, h: { nombre: string } | undefined) => d.nombre_libre?.trim() || h?.nombre || 'Hallazgo'

/** Mueve un elemento de una posición a otra sin tocar los demás. Fuera de rango o sin cambio: la misma lista. */
export function moverA<T>(lista: T[], desde: number, hasta: number): T[] {
  if (desde === hasta || desde < 0 || hasta < 0 || desde >= lista.length || hasta >= lista.length) return lista
  const copia = [...lista]
  copia.splice(hasta, 0, ...copia.splice(desde, 1))
  return copia
}

/** Subir (-1) o bajar (1) un elemento: lo que hacen los botones y el teclado. El primero no sube y el último no baja. */
export function moverPorPaso<T>(lista: T[], indice: number, paso: -1 | 1): T[] {
  return moverA(lista, indice, indice + paso)
}

/** Claves de dibujo: cortas y fijas, para que el dibujo del documento no dependa del nombre que la clínica le ponga a un hallazgo o a un tratamiento. */
export const CLAVES_DIBUJO = [
  'caries', 'fractura', 'destruido', 'desgaste', 'color', 'necrosis', 'conductos', 'lesion_apical', 'instrumento', 'reabsorcion',
  'restauracion', 'poste', 'ferulizacion', 'carilla', 'corona', 'onlay', 'puente', 'protesis', 'implante', 'ausente', 'impactado',
  'recesion', 'hueso', 'sonrisa_gingival', 'hiperplasia', 'seno', 'apicectomia', 'blanqueamiento', 'regeneracion_osea', 'extraccion',
  // Hallazgos viejos que ya dicen "en mal estado" o "con infección" en su nombre: la clave lleva eso, porque no traen una opción que lo diga.
  'restauracion_mala', 'corona_mala', 'impactado_infectado',
] as const
export const esClaveDibujo = (v: unknown): v is (typeof CLAVES_DIBUJO)[number] => typeof v === 'string' && (CLAVES_DIBUJO as readonly string[]).includes(v)
