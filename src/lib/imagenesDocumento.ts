// Dónde se guarda una imagen que se sube a un documento: el bucket privado de la clínica (clinica-archivos), con la clínica como primer tramo de la ruta (de ahí sale el permiso,
// igual que el logo) y una carpeta propia: {clínica}/documentos/{id}.png|jpg. El id es aleatorio: nunca se pisa un archivo ni se adivina la ruta de otro.
export function rutaDeImagenNueva(clinicaId: string, tipo: string): string {
  return `${clinicaId}/documentos/${crypto.randomUUID()}.${tipo === 'image/png' ? 'png' : 'jpg'}`
}

/** El lado mayor de una imagen de un documento: más grande no se ve mejor en el papel y haría pesar de más al PDF (el almacenamiento corta en 10 MB). */
export const LADO_MAYOR_IMAGEN = 1600

/** Las medidas nuevas con el lado mayor en `lado` como máximo, sin agrandar nunca y conservando la proporción. */
export function medidasReducidas(ancho: number, alto: number, lado = LADO_MAYOR_IMAGEN): { ancho: number; alto: number } {
  const factor = Math.min(1, lado / Math.max(ancho, alto, 1))
  return { ancho: Math.max(1, Math.round(ancho * factor)), alto: Math.max(1, Math.round(alto * factor)) }
}

/** El tipo con el que se vuelve a guardar: el PNG sigue PNG (no pierde transparencia) y todo lo demás sale JPEG. */
export const tipoDeSalida = (tipo: string): 'image/png' | 'image/jpeg' => (tipo === 'image/png' ? 'image/png' : 'image/jpeg')

/**
 * La imagen lista para subir: se dibuja de nuevo con su orientación real (una foto vertical de celular no sale acostada) y con el lado mayor en 1.600 px. Como se vuelve a codificar,
 * el tipo guardado es el verdadero, aunque el archivo viniera con otra extensión (un JPG renombrado a .png). El JPEG lleva fondo blanco donde había transparencia.
 */
export async function reducirImagenDocumento(archivo: File): Promise<{ blob: Blob; tipo: 'image/png' | 'image/jpeg' } | { error: string }> {
  try {
    const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
    const { ancho, alto } = medidasReducidas(imagen.width, imagen.height)
    const tipo = tipoDeSalida(archivo.type)
    const lienzo = document.createElement('canvas')
    lienzo.width = ancho
    lienzo.height = alto
    const c = lienzo.getContext('2d')
    if (!c) return { error: 'No se pudo preparar la imagen.' }
    if (tipo === 'image/jpeg') { c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, ancho, alto) }
    c.drawImage(imagen, 0, 0, ancho, alto)
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, tipo, 0.85))
    return blob ? { blob, tipo } : { error: 'No se pudo preparar la imagen.' }
  } catch {
    return { error: 'No se pudo leer la imagen. Pruebe con otra.' }
  }
}
