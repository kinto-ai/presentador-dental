// DM Sans con el colón ₡ (DM Sans original no trae ese glifo y el monto saldría como "CRC"). Va incrustada como data:
// así corre igual en el navegador y en la prueba de Node, y el PDF lleva las tildes y la ñ sin pedirle nada a la letra del dispositivo.
// La cursiva es la DM Sans original (sin el colón ₡): en un tramo en cursiva, Presupuesto.tsx dibuja el ₡ con la letra normal. La negrita con cursiva no existe (ver markdown.ts).
import { Font } from '@react-pdf/renderer'
import regular from './fuentes/DMSans-Regular.ttf?inline'
import negrita from './fuentes/DMSans-Bold.ttf?inline'
import cursiva from './fuentes/DMSans-Italic.ttf?inline'

let registrada = false
export function registrarFuentes() {
  if (registrada) return
  Font.register({ family: 'DM Sans', fonts: [{ src: regular, fontWeight: 400 }, { src: negrita, fontWeight: 700 }, { src: cursiva, fontWeight: 400, fontStyle: 'italic' }] })
  Font.registerHyphenationCallback((palabra) => [palabra]) // sin cortar palabras con guion: en un presupuesto se ve mal
  registrada = true
}
