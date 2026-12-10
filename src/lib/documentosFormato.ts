// Las reglas de la pantalla Documentos que miran el texto de un documento, ahora que el texto puede ser markdown de antes o el JSON del editor. Sin pantalla ni base: se prueba sola.
// Reemplaza, en Anexos.tsx, a esBorrador, estaEditadoDocumento y buscarDocumentos de biblioteca.ts (que solo saben de markdown).
import { documentoBorrador, revisarAnexo } from '../documento/anexos.ts'
import { leerDocumento, serializar, textoPlano, type Documento } from '../documento/arbol.ts'

export const MENSAJE_REPETIDO = 'Ya hay un documento activo con ese nombre. Use otro nombre.'

/** «Borrador»: la misma regla que frena el envío de un plan (documento/anexos.ts, documentoBorrador), para que la biblioteca avise lo mismo que va a pasar al enviar. */
export const esBorradorDocumento = (texto: string) => documentoBorrador(texto, {}, true)

/**
 * ¿Un documento de fábrica está editado? Se compara contra la versión de fábrica convertida al formato nuevo, no letra por letra: así uno que se guardó en el editor sin
 * cambiar nada sigue diciendo «De fábrica», y uno de antes (markdown) también. Las opciones de pago siguen en markdown y se comparan como siempre.
 */
export function estaEditadoDocumento(texto: string, fabrica: string | undefined, clave: string | null): boolean {
  if (fabrica === undefined) return false
  if (clave === 'opciones-pago') return texto.trim() !== fabrica.trim()
  return serializar(leerDocumento(texto)) !== serializar(leerDocumento(fabrica))
}

/** ¿El documento del editor cambió respecto a lo guardado? Se compara en su forma canónica: abrir un documento de antes (markdown) o uno que termina en lista o tabla, y tocarlo, no cuenta como cambio. */
export const hayCambios = (guardado: string, doc: Documento, clinicaId?: string) => serializar(leerDocumento(guardado, clinicaId)) !== serializar(doc)

/** regla: solo se elimina un documento que ya existe y no es de fábrica (`canBeDeleted = !(!id || isDefault)`). Aquí eliminar es archivar. */
export const puedeEliminarDocumento = (d: { id?: string | null; clave: string | null }) => !!d.id && d.clave === null

/** regla: nombre y contenido obligatorios. Devuelve el mensaje en español, o null si se puede guardar. `repetido`: otro documento activo ya lleva ese nombre. */
export function problemaAlGuardar(a: { titulo: string; clave: string | null; texto: string; repetido: boolean }): string | null {
  const t = a.titulo.trim()
  if (!t) return 'El documento necesita un nombre.'
  if (t.length > 120) return 'Use un nombre de hasta 120 letras.'
  if (a.repetido) return MENSAJE_REPETIDO
  return revisarAnexo(a.clave, a.texto)
}

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Los documentos que tienen TODAS las palabras buscadas, en el título o en el texto que se lee (no en los nombres internos del JSON). Sin tildes ni mayúsculas. */
export function buscarDocumentos<T extends { titulo: string; texto: string; clave?: string | null }>(lista: T[], consulta: string): T[] {
  const palabras = normal(consulta).split(/\s+/).filter(Boolean)
  if (!palabras.length) return lista
  return lista.filter((d) => {
    const pajar = normal(`${d.titulo}\n${d.clave === 'opciones-pago' ? d.texto : textoPlano(leerDocumento(d.texto).content)}`)
    return palabras.every((p) => pajar.includes(p))
  })
}
