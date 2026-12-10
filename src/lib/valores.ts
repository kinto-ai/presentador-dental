// Precios de la clínica por tipo y subtipo (la pantalla Valores). El paso Plan copia este precio al elegir el subtipo.
import type { Unidad } from './totales.ts'
import { formatearMonto } from './montos.ts'
import { nombreParaEtiqueta, terminaEnCentavos } from '../../supabase/functions/_shared/moneda.ts'
import { MAX_PRECIO, MENSAJE_CENTAVOS, MENSAJE_NEGATIVO } from './guardado.ts'
import { sinTildes } from './pacientes.ts'

export const SIN_PRECIO = 'Sin precio'

type Eje = 'Tipo' | 'Material' | 'Número de caras' | 'Conductos'
type Hoja = { tipo: string; subtipo?: string; eje?: Eje; unidad?: Unidad; enlace?: string }

const simple = (tipo: string, extra: Partial<Hoja> = {}): Hoja => ({ tipo, ...extra })
const caras = (tipo: string, enlaceDeLaPrimera?: string): Hoja[] =>
  [1, 2, 3, 4, 5].map((n) => ({ tipo, subtipo: String(n), eje: 'Número de caras' as const, unidad: 'diente' as const, ...(n === 1 && enlaceDeLaPrimera ? { enlace: enlaceDeLaPrimera } : {}) }))
const conductos = (tipo: string, enlaces: Record<number, string> = {}): Hoja[] =>
  [1, 2, 3, 4].map((n) => ({ tipo, subtipo: String(n), eje: 'Conductos' as const, unidad: 'diente' as const, ...(enlaces[n] ? { enlace: enlaces[n] } : {}) }))

const HOJAS: Hoja[] = [
  simple('Ajustes oclusales'),
  simple('Alargamiento coronario'),
  simple('Alineadores invisibles'),
  simple('Aparato de corrección removible'),
  { tipo: 'Aparatos fijos', subtipo: 'Brackets', eje: 'Tipo', unidad: 'cuotas' },
  { tipo: 'Aparatos fijos', subtipo: 'Brackets metálicos', eje: 'Tipo', unidad: 'cuotas', enlace: 'Ortodoncia con brackets metálicos' },
  { tipo: 'Aparatos fijos', subtipo: 'Brackets cerámicos', eje: 'Tipo', unidad: 'cuotas', enlace: 'Ortodoncia con brackets estéticos' },
  simple('Aparatos fijos linguales'),
  simple('Apicectomía'),
  simple('Aplicación de flúor tópico'),
  simple('Asesoramiento de comportamiento y manejo del estrés'),
  simple('Blanqueamiento externo', { enlace: 'Blanqueamiento en consultorio' }),
  simple('Blanqueamiento interno'),
  simple('Carilla'),
  simple('Cirugía plástica periodontal'),
  simple('Contención de ortodoncia'),
  simple('Corona'),
  simple('Corona provisional'),
  simple('Destartraje (limpieza)', { enlace: 'Limpieza con raspado' }),
  simple('Destartraje y Pulido radicular', { enlace: 'Raspado y alisado radicular' }),
  simple('Elevación de seno maxilar'),
  simple('Eliminación de bolsas periodontales'),
  simple('Exodoncia/ Extracción', { enlace: 'Extracción simple' }),
  simple('Exodoncia/ Extracción de tercer molar', { enlace: 'Extracción de muela del juicio' }),
  simple('Ferulización'),
  simple('Gingivectomía'),
  simple('Gingivectomía con láser'),
  simple('Guía quirúrgica'),
  simple('Implante', { enlace: 'Implante dental' }),
  ...['Cerámica', 'Acrílico'].flatMap((material) =>
    [2, 3, 4, 5, 6, 7, 8].map((n) => ({ tipo: 'Implante en desdentados', subtipo: `${material} ${n} implantes`, eje: 'Tipo' as const, unidad: 'arcada' as const })),
  ),
  simple('Injerto de encía'),
  simple('Instrucciones de higiene oral'),
  simple('Mini-implantes de anclaje'),
  simple('Montaje de modelos en articulador'),
  simple('Onlay'),
  simple('Ortodoncia cosmética'),
  simple('Ortodoncia Interceptiva'),
  simple('Otro'),
  simple('Plano oclusal'),
  simple('Poste radicular', { enlace: 'Poste y muñón' }),
  { tipo: 'Prótesis', subtipo: 'Acrílico', eje: 'Material', unidad: 'arcada' },
  { tipo: 'Prótesis', subtipo: 'cromo cobalto', eje: 'Material', unidad: 'arcada' },
  simple('Puente'),
  simple('Puente adhesivo'),
  simple('Puente provisional'),
  ...caras('Reconstrucción del núcleo'),
  simple('Regeneración ósea'),
  simple('Remoción de implante'),
  simple('Remoción de puente/ prótesis existente'),
  ...caras('Restauración', 'Resina simple'),
  ...caras('Restauración provisional'),
  ...conductos('Retratamiento endodóntico'),
  ...conductos('Retratamiento endodóntico con remoción de instrumento'),
  simple('Tracción ortodóncica'),
  ...conductos('Tratamiento endodóntico'),
]

/** Clave fija de dibujo por tipo (migración 0029): lo que el dibujo del documento reconoce aunque la clínica renombre el tratamiento. Los tipos sin clave no se dibujan. */
const DIBUJO_POR_TIPO: Record<string, string> = {
  'Apicectomía': 'apicectomia', 'Blanqueamiento externo': 'blanqueamiento', 'Blanqueamiento interno': 'blanqueamiento', 'Carilla': 'carilla', 'Corona': 'corona',
  'Ferulización': 'ferulizacion', 'Implante': 'implante', 'Onlay': 'onlay', 'Poste radicular': 'poste', 'Prótesis': 'protesis', 'Puente': 'puente',
  'Regeneración ósea': 'regeneracion_osea', 'Restauración': 'restauracion', 'Tratamiento endodóntico': 'conductos', 'Retratamiento endodóntico': 'conductos',
  'Retratamiento endodóntico con remoción de instrumento': 'conductos',
}

/** El orden es el del recorrido: cada hoja es un precio (el tipo, o un subtipo). */
export type FilaFabrica = { tipo: string; subtipo: string | null; eje: string | null; orden: number; unidad: Unidad; enlace: string | null; dibujo: string | null }

export function filasDeFabrica(): FilaFabrica[] {
  return HOJAS.map((h, i) => ({
    tipo: h.tipo, subtipo: h.subtipo ?? null, eje: h.eje ?? null, orden: i + 1, unidad: h.unidad ?? 'unidad', enlace: h.enlace ?? null, dibujo: DIBUJO_POR_TIPO[h.tipo] ?? null,
  }))
}

export type FilaValor = {
  id: string
  tipo: string
  subtipo: string | null
  eje: string | null
  orden: number
  unidad: Unidad
  precio: number | null
  tratamientoId: string | null
  /** Clave fija de dibujo de la fila (migración 0029). */
  dibujo?: string | null
}

/** `archivado`: la fila está ligada a un tratamiento archivado del catálogo (no tiene precio y no se edita hasta reactivarlo). */
export type FilaValorEfectiva = FilaValor & { esEjemplo: boolean; archivado: boolean; /** El precio que tenía al archivarse: solo se muestra, atenuado, para que no parezca que se perdió. */ precioArchivado?: number | null }

/** Una fila ligada a un tratamiento no guarda precio propio: su precio ES el del catálogo (0 o tratamiento ausente = sin precio). Las demás usan el suyo. */
export function conPrecioEfectivo(filas: FilaValor[], catalogo: { id: string; precio: number; precio_es_ejemplo: boolean; borrado_en?: string | null }[]): FilaValorEfectiva[] {
  const porId = new Map(catalogo.map((t) => [t.id, t]))
  return filas.map((f) => {
    if (!f.tratamientoId) return { ...f, esEjemplo: false, archivado: false }
    const t = porId.get(f.tratamientoId)
    if (t?.borrado_en) return { ...f, precio: null, esEjemplo: false, archivado: true, precioArchivado: t.precio > 0 ? t.precio : null }
    return { ...f, precio: t && t.precio > 0 ? t.precio : null, esEjemplo: !!t?.precio_es_ejemplo, archivado: false }
  })
}

/** Cómo se llama la línea de una fila sin enlace, tal como la lee el paciente: «Restauración, 2 caras», «Prótesis, Acrílico». */
export function nombreLinea(f: { tipo: string; subtipo: string | null; eje: string | null }): string {
  return f.subtipo ? `${f.tipo}, ${textoSubtipo(f)}` : f.tipo
}

/** El subtipo como se lee: «2 caras», «1 conducto», «Acrílico». Un «2» suelto no dice nada en el buscador ni en el documento. */
export function textoSubtipo(f: { subtipo: string | null; eje: string | null }): string {
  const n = f.subtipo ?? ''
  const plural = (uno: string, varios: string) => `${n} ${n === '1' ? uno : varios}`
  return f.eje === 'Número de caras' ? plural('cara', 'caras') : f.eje === 'Conductos' ? plural('conducto', 'conductos') : n
}

export type TipoValor<T> = { tipo: string; orden: number; subtipos: T[]; fila: T | null }

export function arbol<T extends { tipo: string; subtipo: string | null; orden: number }>(filas: T[]): TipoValor<T>[] {
  const mapa = new Map<string, TipoValor<T>>()
  for (const f of [...filas].sort((a, b) => a.orden - b.orden)) {
    const tipo = mapa.get(f.tipo) ?? { tipo: f.tipo, orden: f.orden, subtipos: [], fila: null }
    if (f.subtipo) tipo.subtipos.push(f)
    else tipo.fila = f
    mapa.set(f.tipo, tipo)
  }
  return [...mapa.values()]
}

export const textoDePrecio = (precio: number | null): string => (precio == null ? SIN_PRECIO : formatearMonto(precio))

/** Vacío es "sin precio". Un número tiene que ser mayor que cero. El signo menos no se guarda como si fuera positivo. */
export function precioValido(texto: string): { ok: true; precio: number | null } | { ok: false; error: string } {
  const limpio = texto.trim()
  if (!limpio) return { ok: true, precio: null }
  if (/-/.test(limpio)) return { ok: false, error: MENSAJE_NEGATIVO }
  if (terminaEnCentavos(limpio)) return { ok: false, error: MENSAJE_CENTAVOS } // también con colones: aquí el texto llega entero, y "1500.50" se guardaba como 150.050
  const digitos = limpio.replace(/\D/g, '')
  if (!digitos) return { ok: false, error: `Escriba el precio en ${nombreParaEtiqueta()}.` }
  const n = Number(digitos)
  if (n <= 0) return { ok: false, error: 'El precio tiene que ser mayor que cero.' }
  if (n > MAX_PRECIO) return { ok: false, error: 'Ese precio es demasiado alto.' }
  return { ok: true, precio: n }
}

export type TratamientoBuscable = { id: string; grupo: string; nombre: string; unidad: Unidad; precio: number; dibujo?: string | null }

export type OpcionPlan = {
  clave: string
  titulo: string
  detalle: string
  precio: number | null
  unidad: Unidad
  tratamientoId: string | null
  nombreLinea: string
  /** La clave de dibujo que la línea del plan copia: la de la fila de Valores y, si no tiene, la del tratamiento ligado. */
  dibujo: string | null
  /** La especialidad del tratamiento (grupo del catálogo) para las pestañas; null si la fila de Valores no está ligada a un tratamiento. */
  grupo: string | null
}

type LineaElegida = { tratamientoId: string | null; nombre: string; unidad: Unidad; precio: number; cantidad: 1; dientes: []; dibujo: string | null }

/** Lo que se agrega al plan. Sin precio no se inventa el del catálogo. */
export function lineaAlElegir(o: OpcionPlan): { ok: true; linea: LineaElegida } | { ok: false; motivo: 'sin-precio' } {
  if (o.precio == null || o.precio <= 0) return { ok: false, motivo: 'sin-precio' }
  return { ok: true, linea: { tratamientoId: o.tratamientoId, nombre: o.nombreLinea, unidad: o.unidad, precio: o.precio, cantidad: 1, dientes: [], dibujo: o.dibujo } }
}

const coincide = (q: string, ...textos: (string | null | undefined)[]) => textos.some((t) => !!t && sinTildes(t).includes(q))

/** Todo lo que se puede agregar al plan (subtipos de Valores y tratamientos del catálogo que no están ligados a una fila), filtrado por `q` si viene. */
function opcionesDelPlan(q: string | null, filas: FilaValor[], catalogo: TratamientoBuscable[]): OpcionPlan[] {
  const porId = new Map(catalogo.map((t) => [t.id, t]))
  const ligados = new Set(filas.flatMap((f) => (f.tratamientoId ? [f.tratamientoId] : [])))
  const opciones: OpcionPlan[] = []
  for (const tipo of arbol(filas)) {
    const hojas = tipo.subtipos.length > 0 ? tipo.subtipos : tipo.fila ? [tipo.fila] : []
    const tipoCoincide = q === null || coincide(q, tipo.tipo)
    for (const f of hojas) {
      const trat = f.tratamientoId ? porId.get(f.tratamientoId) : undefined
      if (!tipoCoincide && !coincide(q!, f.subtipo, trat?.nombre)) continue
      opciones.push({
        clave: String(f.id),
        titulo: f.subtipo ? textoSubtipo(f) : f.tipo,
        detalle: f.subtipo ? f.tipo : 'Valores',
        precio: f.precio,
        unidad: trat?.unidad ?? f.unidad,
        tratamientoId: f.tratamientoId,
        nombreLinea: trat?.nombre ?? nombreLinea(f),
        dibujo: f.dibujo ?? trat?.dibujo ?? null,
        grupo: trat?.grupo ?? null,
      })
    }
  }
  for (const t of catalogo) {
    if (ligados.has(t.id) || (q !== null && !coincide(q, t.nombre, t.grupo))) continue
    opciones.push({ clave: `cat:${t.id}`, titulo: t.nombre, detalle: t.grupo, precio: t.precio, unidad: t.unidad, tratamientoId: t.id, nombreLinea: t.nombre, dibujo: t.dibujo ?? null, grupo: t.grupo })
  }
  return opciones
}

/** Resultados del buscador del paso Plan: subtipos de Valores y, si no están ahí, el tratamiento del catálogo. Busca en todas las especialidades. */
export function buscarParaElPlan(consulta: string, filas: FilaValor[], catalogo: TratamientoBuscable[]): OpcionPlan[] {
  const q = sinTildes(consulta.trim())
  return q ? opcionesDelPlan(q, filas, catalogo).slice(0, 20) : []
}

/** Nombre de la pestaña de lo que no tiene especialidad: las filas de Valores que no están ligadas a un tratamiento del catálogo. */
export const GRUPO_SIN_ESPECIALIDAD = 'Otros de Valores'

/** Las opciones agrupadas por especialidad (el grupo del catálogo de tratamientos), en el orden en que aparecen; "Otros de Valores" va al final. Sin tope: es para navegar, no para buscar. */
export function opcionesPorEspecialidad(filas: FilaValor[], catalogo: TratamientoBuscable[]): { grupo: string; opciones: OpcionPlan[] }[] {
  const mapa = new Map<string, OpcionPlan[]>()
  for (const o of opcionesDelPlan(null, filas, catalogo)) mapa.set(o.grupo ?? GRUPO_SIN_ESPECIALIDAD, [...(mapa.get(o.grupo ?? GRUPO_SIN_ESPECIALIDAD) ?? []), o])
  const grupos = [...mapa].map(([grupo, opciones]) => ({ grupo, opciones }))
  return [...grupos.filter((g) => g.grupo !== GRUPO_SIN_ESPECIALIDAD), ...grupos.filter((g) => g.grupo === GRUPO_SIN_ESPECIALIDAD)]
}

/** Solo las filas cuyo precio cambió. El id que vuelve es el de la fila, no la clave de texto del borrador. */
export function pendientesDeGuardar<T extends { id: string | number; precio: number | null; tratamientoId: string | null }>(
  filas: T[],
  borrador: Record<string, number | null>,
): { id: T['id']; precio: number | null; tratamientoId: string | null }[] {
  const salida: { id: T['id']; precio: number | null; tratamientoId: string | null }[] = []
  for (const [clave, precio] of Object.entries(borrador)) {
    const actual = filas.find((f) => String(f.id) === clave)
    if (!actual || actual.precio === precio) continue
    salida.push({ id: actual.id, precio, tratamientoId: actual.tratamientoId })
  }
  return salida
}

/** Precio que usa el plan para un tratamiento del catálogo. Si Valores lo tiene y está vacío, no se inventa el del catálogo. */
export function precioParaPlan(tratamientoId: string, precioCatalogo: number, filas: { tratamientoId: string | null; precio: number | null }[]): number | null {
  const ligados = filas.filter((f) => f.tratamientoId === tratamientoId)
  if (ligados.length === 0) return precioCatalogo
  return ligados.find((f) => f.precio != null)?.precio ?? null
}
