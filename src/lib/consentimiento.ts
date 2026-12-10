// Arma el texto imprimible del consentimiento de datos (contenido/consentimiento-datos.md, copiado en src/contenido por scripts/cargar-catalogo.mjs).
// El archivo trae: notas internas para el Dr. (no se imprimen), el texto del paciente y la parte del encargado de un menor.
export type DatosConsentimiento = Partial<Record<
  'clinica_nombre' | 'clinica_direccion' | 'clinica_telefonos' | 'clinica_correo' | 'paciente_nombre' | 'paciente_cedula' | 'encargado_nombre' | 'encargado_cedula' | 'fecha',
  string | null
>>

const EN_BLANCO = '________________'

export function armarConsentimiento(md: string, datos: DatosConsentimiento, conEncargado: boolean): string {
  const [encabezado, principal, encargado] = md.split(/^---$/m).map((t) => t.trim())
  if (!principal || !encargado) throw new Error('El consentimiento no tiene el formato esperado (tres partes separadas por ---)')
  const aviso = encabezado.split('\n').find((l) => l.startsWith('> ')) ?? ''

  let cuerpo = principal
  if (conEncargado) {
    // Apartados 1 a 6 del paciente + autorización del encargado (sin el título ni la nota de uso, que son para la clínica).
    const hasta = cuerpo.indexOf('## 7.')
    const intro = cuerpo.slice(0, cuerpo.indexOf('## 1.')).split('\n').filter((l) => !/^(Fecha|Paciente|Cédula):/.test(l)).join('\n')
    const autorizacion = encargado.split('\n').filter((l) => !l.startsWith('# ') && !l.startsWith('*(')).join('\n').trim()
    cuerpo = `${intro}${cuerpo.slice(cuerpo.indexOf('## 1.'), hasta)}## 7. Autorización del encargado\n\n${autorizacion}`
  }
  return `${aviso}\n\n${cuerpo}`.replace(/\{\{(\w+)\}\}/g, (_, clave: keyof DatosConsentimiento) => datos[clave]?.trim() || EN_BLANCO)
}
