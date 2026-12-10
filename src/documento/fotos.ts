// Las fotos de la página de fotos del paciente: datos de salud, así que viven en un bucket PRIVADO (fotos-pacientes) con la clínica como primer tramo de la ruta,
// se reducen en el navegador antes de subirse (el PDF no pesa de más) y nunca tienen dirección pública: el PDF las lleva incrustadas.
import { verArchivo } from '../lib/db'
import { supabase } from '../lib/supabase'
import { LADO_MAYOR_FOTO, MAX_FOTO_ORIGINAL, TIPOS_FOTO, tamanoReducido } from './reporte'

export const BUCKET_FOTOS = 'fotos-pacientes'

const comoDato = (blob: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = mal; r.readAsDataURL(blob) })

/** Una foto guardada como `data:` JPEG (lo que lee el PDF). Si no se puede traer, falla: un documento no sale sin una foto que sí está elegida. */
export async function fotoComoDato(ruta: string): Promise<string> {
  const url = await verArchivo(ruta, BUCKET_FOTOS)
  if (!url) throw new Error('No se pudo abrir una foto')
  const r = await fetch(url)
  if (!r.ok) throw new Error('No se pudo abrir una foto')
  return comoDato(await r.blob())
}

/** Valida y reduce la foto: JPG, PNG o WebP; el lado mayor queda en 1600 px y siempre sale como JPEG (fondo blanco si traía transparencia). Devuelve el mensaje en español si no sirve. */
export async function reducirFoto(archivo: File): Promise<{ blob: Blob } | { error: string }> {
  if (!(TIPOS_FOTO as readonly string[]).includes(archivo.type)) return { error: 'La foto debe ser JPG, PNG o WebP.' }
  if (archivo.size > MAX_FOTO_ORIGINAL) return { error: 'La foto pesa más de 20 MB. Elija una más liviana.' }
  try {
    const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' }) // respeta la orientación de la foto: una vertical de celular no sale acostada
    const { ancho, alto } = tamanoReducido(imagen.width, imagen.height, LADO_MAYOR_FOTO)
    const lienzo = document.createElement('canvas')
    lienzo.width = ancho
    lienzo.height = alto
    const c = lienzo.getContext('2d')
    if (!c) return { error: 'No se pudo preparar la foto.' }
    c.fillStyle = '#FFFFFF'
    c.fillRect(0, 0, ancho, alto)
    c.drawImage(imagen, 0, 0, ancho, alto)
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.85))
    return blob ? { blob } : { error: 'No se pudo preparar la foto.' }
  } catch {
    return { error: 'No se pudo leer la foto. Pruebe con otra.' }
  }
}

/** Sube la foto ya reducida: {clínica}/{plan}/{id}.jpg. El primer tramo es la clínica (de ahí sale el permiso de Storage). */
export async function subirFoto(clinicaId: string, planId: string, blob: Blob): Promise<string | null> {
  const ruta = `${clinicaId}/${planId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(ruta, blob, { contentType: 'image/jpeg' })
  return error ? null : ruta
}
