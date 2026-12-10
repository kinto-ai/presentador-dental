import { supabase } from './supabase'
import { avisar, avisarError } from '../ui'

/** Guarda cambios en una fila por id y avisa "Guardado". Devuelve la fila como quedó en la base (null si falló).
 *  `silencioso`: no avisa nada; lo usa quien guarda en cola (los dientes) y avisa él solo al final, para no decir "No se pudo guardar" de un guardado intermedio y luego "Guardado". */
export async function guardar<T = Record<string, unknown>>(tabla: string, id: string, cambios: Record<string, unknown>, silencioso = false): Promise<T | null> {
  const { data, error } = await supabase.from(tabla).update(cambios).eq('id', id).select().single()
  if (error) { if (!silencioso) avisarError(); return null }
  if (!silencioso) avisar('Guardado')
  return data as T
}

/** Ruta de un archivo de la clínica en Storage: el primer tramo es la clínica (de ahí sale el permiso). */
export function rutaArchivo(clinicaId: string, carpeta: string, nombre: string, archivo: File) {
  const extension = (archivo.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
  return `${clinicaId}/${carpeta}/${nombre}-${Date.now()}.${extension || 'bin'}`
}

/** Dirección temporal (1 hora) para ver un archivo privado. */
export async function verArchivo(ruta: string, bucket = 'clinica-archivos'): Promise<string | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(ruta, 3600)
  return data?.signedUrl ?? null
}
