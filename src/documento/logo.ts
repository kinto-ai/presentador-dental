import { verArchivo } from '../lib/db'

/** El logo de la clínica (Storage privado) como `data:` PNG o JPG, que es lo que lee el PDF. Un WebP se pasa a PNG. Si algo falla devuelve null: sin logo el documento sale igual, con el nombre de la clínica. */
export async function logoComoDato(ruta: string | null): Promise<string | null> {
  if (!ruta) return null
  try {
    const url = await verArchivo(ruta)
    if (!url) return null
    const blob = await (await fetch(url)).blob()
    if (blob.size > 2 * 1024 * 1024) return null
    if (blob.type === 'image/png' || blob.type === 'image/jpeg') return await new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = mal; r.readAsDataURL(blob) })
    const imagen = await createImageBitmap(blob)
    const lienzo = document.createElement('canvas')
    lienzo.width = imagen.width
    lienzo.height = imagen.height
    lienzo.getContext('2d')?.drawImage(imagen, 0, 0)
    return lienzo.toDataURL('image/png')
  } catch {
    return null
  }
}
