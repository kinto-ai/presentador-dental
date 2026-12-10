// Combinaciones que el dibujo muestra tal cual y que conviene mirar dos veces (paso Plan). Son avisos suaves: nunca bloquean, porque puede ser lo correcto.
// Lógica pura (la prueba es avisosPlan.check.mjs).
import { claveDeHallazgo, claveDeTratamiento, type HallazgoEntrada } from '../dentadura/mapa.ts'
import { listaDientes } from './nomenclatura.ts'

type Linea = { id: string; nombre: string; dibujo?: string | null; dientes: number[] }

/** Lo que reemplaza o cubre un diente que falta: sobre un diente ausente es lo normal. */
const REEMPLAZOS = ['implante', 'puente', 'protesis']
const lista = (d: number[]) => listaDientes(d) // con la numeración de la clínica
const dientesTexto = (d: number[], uno: string, varios: string) => `${d.length === 1 ? uno : varios} ${lista(d)}`

export function avisosDeLineas(lineas: Linea[], hallazgos: HallazgoEntrada[]): Map<string, string[]> {
  const ausentes = new Set(hallazgos.filter((h) => claveDeHallazgo(h) === 'ausente').flatMap((h) => h.dientes))
  const planeadas = lineas.map((l) => ({ ...l, clave: claveDeTratamiento(l) })).filter((l) => l.clave && l.dientes.length > 0)
  const con = (clave: string, d: number) => planeadas.some((l) => l.clave === clave && l.dientes.includes(d))
  const tieneReemplazo = (d: number) => REEMPLAZOS.some((c) => con(c, d))
  const avisos = new Map<string, string[]>()
  const sumar = (id: string, texto: string) => avisos.set(id, [...(avisos.get(id) ?? []), texto])
  for (const l of planeadas) {
    // La regeneración ósea (preservación del alvéolo) va justo con una extracción o sobre un diente ausente: es lo normal, no un descuido.
    if (!REEMPLAZOS.includes(l.clave!) && l.clave !== 'regeneracion_osea') {
      const sobreAusente = l.dientes.filter((d) => ausentes.has(d) && !tieneReemplazo(d))
      if (sobreAusente.length > 0) sumar(l.id, `${dientesTexto(sobreAusente, 'El diente', 'Los dientes')} ${sobreAusente.length === 1 ? 'figura' : 'figuran'} como ausente${sobreAusente.length === 1 ? '' : 's'} en el diagnóstico. Revise si este tratamiento va ahí.`)
    }
    if (l.clave === 'implante') {
      const presentes = l.dientes.filter((d) => !ausentes.has(d) && !con('extraccion', d))
      if (presentes.length > 0) sumar(l.id, `${dientesTexto(presentes, 'El diente', 'Los dientes')} no ${presentes.length === 1 ? 'figura' : 'figuran'} como ausente${presentes.length === 1 ? '' : 's'} ni tiene${presentes.length === 1 ? '' : 'n'} una extracción en el plan. Revise si falta la extracción.`)
    }
    if (l.clave === 'extraccion') {
      const tambien = l.dientes.filter((d) => planeadas.some((o) => o.id !== l.id && o.dientes.includes(d) && o.clave !== 'extraccion' && o.clave !== 'regeneracion_osea' && !REEMPLAZOS.includes(o.clave!)) && !tieneReemplazo(d))
      if (tambien.length > 0) sumar(l.id, `${dientesTexto(tambien, 'El diente', 'Los dientes')} ${tambien.length === 1 ? 'tiene' : 'tienen'} una extracción y otro tratamiento a la vez. Revise cuál va.`)
    }
  }
  return avisos
}
