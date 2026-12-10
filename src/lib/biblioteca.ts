// La biblioteca de Documentos: cómo se agrupan, cuándo uno es borrador, cómo se buscan. Sin pantalla ni base: se prueba sola.
import { armarAnexo } from '../documento/anexos.ts'

export const GRUPOS = ['Consentimientos', 'Información', 'Pagos y garantías', 'Propios de la clínica'] as const
export type Grupo = (typeof GRUPOS)[number]

/** El grupo de cada documento de fábrica; todo lo que escribe la clínica (clave vacía) va en «Propios de la clínica». */
const GRUPO_DE_FABRICA: Record<string, Grupo> = {
  'consentimiento-ortodoncia': 'Consentimientos',
  'consentimiento-endodoncia': 'Consentimientos',
  'consentimiento-implantes': 'Consentimientos',
  'aviso-informativo': 'Información',
  'programa-mantenimiento': 'Información',
  'opciones-pago': 'Pagos y garantías',
  'garantias': 'Pagos y garantías',
}
export const grupoDe = (clave: string | null): Grupo => (clave && GRUPO_DE_FABRICA[clave]) || 'Propios de la clínica'

export type DocumentoBiblioteca = { id: string; clave: string | null; titulo: string; texto: string; borrado_en: string | null }

/**
 * «Borrador» es la misma regla que frena el envío de un plan (documento/anexos.ts, anexosConBorrador): el texto que saldría impreso todavía dice
 * "borrador" o "revisión del Dr.". Así la biblioteca avisa lo mismo que va a pasar al enviar, y no hay dos reglas distintas.
 */
export const esBorrador = (texto: string) => /borrador|revisi[oó]n del dr/i.test(armarAnexo(texto, {}, true))

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Los documentos que tienen TODAS las palabras buscadas, en el título o en el texto (sin tildes ni mayúsculas). Sin búsqueda, todos. */
export function buscarDocumentos<T extends { titulo: string; texto: string }>(lista: T[], consulta: string): T[] {
  const palabras = normal(consulta).split(/\s+/).filter(Boolean)
  if (!palabras.length) return lista
  return lista.filter((d) => { const pajar = normal(`${d.titulo}\n${d.texto}`); return palabras.every((p) => pajar.includes(p)) })
}

/** Los documentos por grupo, en el orden de GRUPOS, y dentro de cada uno por nombre. Un grupo sin documentos no sale. */
export function agruparDocumentos<T extends { clave: string | null; titulo: string }>(lista: T[]): [Grupo, T[]][] {
  return GRUPOS.map((g): [Grupo, T[]] => [g, lista.filter((d) => grupoDe(d.clave) === g).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))]).filter(([, l]) => l.length > 0)
}

/** Un documento de fábrica es «editado» si su texto ya no es el de fábrica (se compara sin los espacios de los bordes). */
export const estaEditadoDocumento = (texto: string, fabrica: string | undefined) => fabrica !== undefined && texto.trim() !== fabrica.trim()

/** El nombre `base` si ningún documento activo lo usa; si no, `base (2)`, `base (3)`... (con `sufijo` «copia»: `base (copia)`, `base (copia 2)`...). Sin mayúsculas: la base compara así. */
export function nombreLibre(base: string, lista: { titulo: string; borrado_en: string | null }[], sufijo = ''): string {
  const usados = new Set(lista.filter((x) => !x.borrado_en).map((x) => x.titulo.toLowerCase()))
  const con = (n: number) => `${base} (${[sufijo, n > 1 ? n : ''].filter(Boolean).join(' ')})`
  let nombre = sufijo ? con(1) : base
  for (let n = 2; usados.has(nombre.toLowerCase()); n++) nombre = con(n)
  return nombre
}
