// Las imágenes de un documento: de la ruta guardada en el árbol (almacenamiento privado de la clínica) al archivo que lleva el PDF, y cuánto miden en la hoja.
// La parte de medidas es pura y se prueba con node; solo traerImagen habla con el almacenamiento (se carga al usarla).
import { ANCHOS_IMAGEN, rutasDeImagenes, leerDocumento, esDocumentoGuardado } from './arbol.ts'
import type { AnexoDocumento, ImagenDocumento } from './tipos.ts'

/** Tipos y tope de una imagen subida al documento. el sistema de referencia no los define y deja los de su librería (de memoria JPG, PNG y 5 MB, a confirmar): aquí se dicen claro. */
export const TIPOS_IMAGEN_DOCUMENTO = ['image/jpeg', 'image/png'] as const
export const MAX_IMAGEN_DOCUMENTO = 5 * 1024 * 1024

/** Por qué no sirve un archivo para el documento (mensaje en español), o null si sirve. */
export function problemaDeImagen(archivo: { type: string; size: number }): string | null {
  if (!(TIPOS_IMAGEN_DOCUMENTO as readonly string[]).includes(archivo.type)) return 'La imagen debe ser JPG o PNG.'
  if (archivo.size > MAX_IMAGEN_DOCUMENTO) return `La imagen pesa ${(archivo.size / 1048576).toFixed(1).replace('.', ',')} MB y el máximo es 5 MB. Elija una más liviana.`
  return null
}

/** Ancho y alto reales de un PNG o JPEG, leídos de sus primeros bytes (sin dibujarlo). null si no es ninguno de los dos. */
export function dimensionesDeImagen(b: Uint8Array): { ancho: number; alto: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length > 24 && v.getUint32(0) === 0x89504e47 && v.getUint32(12) === 0x49484452) return { ancho: v.getUint32(16), alto: v.getUint32(20) }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const marca = b[i + 1]
      if (marca === 0xff) { i++; continue }
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) }
      i += 2 + v.getUint16(i + 2)
    }
  }
  return null
}

/**
 * Cuánto mide la imagen en la hoja, en puntos: su tamaño natural (96 puntos por pulgada de imagen, 72 de hoja) sin pasarse del ancho del contenido, o el porcentaje que eligió
 * quien escribió; y nunca más alto que `maxAlto`, para que una imagen alta entre en una página (si no, el PDF la cortaría o fallaría).
 */
export function tamanoImagen(natural: { ancho: number; alto: number }, porcentaje: number | null, maxAncho: number, maxAlto: number): { ancho: number; alto: number } {
  const quiere = porcentaje && (ANCHOS_IMAGEN as readonly number[]).includes(porcentaje) ? (maxAncho * porcentaje) / 100 : Math.min(natural.ancho * 0.75, maxAncho)
  let ancho = Math.max(1, quiere)
  let alto = (ancho * natural.alto) / Math.max(1, natural.ancho)
  if (alto > maxAlto) { ancho = (ancho * maxAlto) / alto; alto = maxAlto }
  return { ancho, alto }
}

const comoDato = (blob: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = mal; r.readAsDataURL(blob) })
const cache = new Map<string, Promise<ImagenDocumento>>()

/** Una imagen del almacenamiento como la lee el PDF. Si no se puede traer, falla (un documento no sale sin una imagen que sí está puesta). */
export function traerImagen(ruta: string): Promise<ImagenDocumento> {
  let p = cache.get(ruta)
  if (!p) {
    p = (async () => {
      const { verArchivo } = await import('../lib/db') // aquí, y no arriba: así la parte pura no necesita el cliente de la base
      const url = await verArchivo(ruta)
      if (!url) throw new Error('No se pudo abrir una imagen del documento')
      const r = await fetch(url)
      if (!r.ok) throw new Error('No se pudo abrir una imagen del documento')
      const blob = await r.blob()
      const medidas = dimensionesDeImagen(new Uint8Array(await blob.arrayBuffer()))
      if (!medidas) throw new Error('Una imagen del documento no es JPG ni PNG')
      return { dato: await comoDato(blob), ...medidas }
    })()
    cache.set(ruta, p)
    p.catch(() => cache.delete(ruta)) // un fallo no se recuerda: el próximo intento vuelve a pedirla
  }
  return p
}

/** Una imagen de un documento elegido no se pudo abrir. El mensaje ya está listo para la persona (nombra el documento): la vista previa y el envío lo muestran tal cual. */
export class ErrorImagenDocumento extends Error {}

/**
 * Los anexos ELEGIDOS con las imágenes de sus documentos ya traídas (campo `imagenes`). Los que no van en el plan y los que ya traen sus imágenes se saltan: una imagen rota de un
 * documento que no sale no tumba nada, y no se bajan imágenes de más. Si falla una imagen de un documento elegido, falla con un mensaje que lo nombra.
 */
export async function conImagenes(anexos: AnexoDocumento[], traer: (ruta: string) => Promise<ImagenDocumento> = traerImagen, clinicaId?: string): Promise<AnexoDocumento[]> {
  return Promise.all(anexos.map(async (a) => {
    if (!a.elegido || a.imagenes || a.clave === 'opciones-pago' || !esDocumentoGuardado(a.texto)) return a
    const rutas = rutasDeImagenes(leerDocumento(a.texto, clinicaId).content)
    if (rutas.length === 0) return a
    try {
      const pares = await Promise.all(rutas.map(async (r) => [r, await traer(r)] as const))
      return { ...a, imagenes: Object.fromEntries(pares) }
    } catch {
      throw new ErrorImagenDocumento(`No se pudo abrir una imagen de «${a.titulo}». Ábralo en Documentos y vuelva a ponerla o quítela.`)
    }
  }))
}
