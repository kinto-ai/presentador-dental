import { pdf } from '@react-pdf/renderer'
import { registrarFuentes } from './fuentes'
import { Presupuesto } from './Presupuesto'
import { fijarPreferenciasDePresentacion } from '../lib/preferencias'
import { conImagenes } from './imagenes'
import type { DatosPresupuesto } from './tipos'

/** El PDF del presupuesto. Es el mismo documento para la vista previa, la descarga y el envío. */
export async function generarPdf(datos: DatosPresupuesto): Promise<Blob> {
  registrarFuentes()
  // El papel sale con la numeración y la moneda que la clínica tiene guardadas hoy, no con lo que esta pestaña recordaba de cuando se abrió.
  fijarPreferenciasDePresentacion(datos.clinica)
  // Las imágenes de los documentos elegidos se traen aquí, que es por donde pasan la vista previa y el envío: si falta una, falla con un mensaje que nombra el documento.
  const completos = { ...datos, anexos: await conImagenes(datos.anexos, undefined, datos.clinica.id) }
  return pdf(Presupuesto({ datos: completos })).toBlob() // Presupuesto no usa hooks: se llama como función y devuelve el <Document>
}
