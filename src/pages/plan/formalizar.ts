// Dejar el plan "enviado": número, PDF guardado y enlace. Es el paso que el paciente ya no puede ver cambiar, por eso va en este orden y con la
// sesión de quien envía (la guardia de la base valida que el plan siga aprobado y tal como se aprobó).
import { cargarDatos } from '../../documento/datos'
import { ErrorImagenDocumento } from '../../documento/imagenes'
import { supabase } from '../../lib/supabase'
import { crearToken } from '../../lib/token'

export class ErrorEnvio extends Error {}

export type Enviado = { estado: 'enviado'; numero: string; token: string; pdf_path: string; enviado_en: string }

export async function formalizarEnvio(plan: { id: string; version: number; contenido_version: number }, clinicaId: string): Promise<Enviado> {
  // 1. Número (repetible: un reintento recibe el mismo). Antes del PDF, porque el documento lo imprime.
  const reserva = await supabase.rpc('reservar_numero', { plan: plan.id })
  if (reserva.error || typeof reserva.data !== 'string') throw new ErrorEnvio('No se pudo preparar el envío. Revise que el plan siga aprobado e intente de nuevo.')
  const numero = reserva.data

  // 2. El PDF se arma de nuevo desde la base (lo último guardado, con el número, el texto vigente de los anexos y los que se eligieron, que quedan guardados en el plan) y se sube al almacén privado de la clínica.
  const blob = await import('../../documento/generar').then(async (m) => { const d = await cargarDatos(plan.id, clinicaId); return m.generarPdf({ ...d, plan: { ...d.plan, numero } }) })
    // el número se reserva aparte: planes.numero se llena recién al enviar
    .catch((e) => { throw new ErrorEnvio(e instanceof ErrorImagenDocumento ? e.message : 'No se pudo armar el documento. Revise su internet e intente de nuevo.') })
  const almacen = supabase.storage.from('clinica-archivos')
  const base = `${clinicaId}/presupuestos/${plan.id}/v${plan.version}`
  let ruta = `${base}.pdf`
  let subida = await almacen.upload(ruta, blob, { contentType: 'application/pdf' })
  if (subida.error && /exist|duplicate/i.test(subida.error.message)) {
    // Un intento anterior subió el archivo pero no llegó a enviar: el archivo no se reemplaza, se sube con otro nombre.
    ruta = `${base}-${Date.now()}.pdf`
    subida = await almacen.upload(ruta, blob, { contentType: 'application/pdf' })
  }
  if (subida.error) throw new ErrorEnvio('No se pudo guardar el documento. Revise su internet e intente de nuevo.')

  // 3. Se envía la versión que se aprobó: si el plan cambió en el medio (contenido_version) o ya no está aprobado, no se actualiza nada.
  const token = crearToken()
  const { data, error } = await supabase.from('planes').update({ estado: 'enviado', numero, token, pdf_path: ruta })
    .eq('id', plan.id).eq('estado', 'aprobado').eq('contenido_version', plan.contenido_version).select('estado, numero, token, pdf_path, enviado_en').maybeSingle()
  if (error) throw new ErrorEnvio('No se pudo enviar el presupuesto. Revise su internet e intente de nuevo.')
  if (!data) throw new ErrorEnvio('El plan cambió mientras se preparaba el envío. Recargue la página y revíselo de nuevo.')
  return data as Enviado
}

/** Manda el correo. La función decide a quién (el paciente o su encargado) y arma el texto con la plantilla de la clínica: del navegador solo sale el plan. Falla con el mensaje en español. */
export async function mandarCorreo(planId: string, nota?: string): Promise<void> {
  const { error } = await supabase.functions.invoke('enviar-presupuesto', { body: { planId, ...(nota?.trim() ? { nota } : {}) } })
  if (!error) return
  let texto = 'No se pudo enviar el correo. Revise su internet e intente de nuevo.'
  try {
    const j = await (error as { context?: Response }).context?.json()
    if (typeof j?.mensaje === 'string') texto = j.mensaje
  } catch { /* se queda el mensaje general */ }
  throw new ErrorEnvio(texto)
}
