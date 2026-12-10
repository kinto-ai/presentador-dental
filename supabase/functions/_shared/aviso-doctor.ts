// El correo al doctor cuando el paciente responde desde el enlace (v1.3.0). Arma el cuerpo para Resend; sin dependencias de Deno: se prueba desde Node.
import { remitente, unaLinea } from './correo.ts'
import type { Respuesta } from './respuestas.ts'

const ASUNTO: Record<Respuesta, string> = { acepta: 'dice que acepta', dudas: 'tiene dudas sobre', agendar: 'quiere agendar' }
const BOTON: Record<Respuesta, string> = { acepta: 'Acepto el plan', dudas: 'Tengo dudas', agendar: 'Quiero agendar' }

/** "Ana Pérez" -> "Ana"; "ANA PÉREZ" -> "Ana"; "REA Caso A" -> "REA" (solo se normaliza si el nombre ENTERO viene en mayúsculas; igual que primerNombre de src/lib/enviar.ts). */
const primerNombre = (nombre: string) => {
  const n = unaLinea(nombre, 80)
  const p = n.split(' ')[0] ?? ''
  return n === n.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p
}

/** A dónde lleva el correo: el documento del plan en la app (APP_URL es la dirección pública de la clínica). */
export const enlacePlan = (appUrl: string, planId: string) => `${appUrl.replace(/\/+$/, '')}/#/planes/${planId}/documento`

export function armarAvisoDoctor(p: {
  clinica: { nombre: string }
  para: string
  paciente: string
  numero: string | null
  respuesta: Respuesta
  enlace: string
  cuando?: Date
}) {
  const presupuesto = `el presupuesto${p.numero ? ` N.º ${unaLinea(p.numero, 40)}` : ''}`
  const cuando = (p.cuando ?? new Date()).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', dateStyle: 'long', timeStyle: 'short' })
  const lineas = [
    `${unaLinea(p.paciente, 120)} ${ASUNTO[p.respuesta]} ${presupuesto}.`,
    '',
    `Lo que tocó: "${BOTON[p.respuesta]}"`,
    `Cuándo: ${cuando} (hora de Costa Rica)`,
    `Ver el plan: ${p.enlace}`,
    ...(p.respuesta === 'acepta' ? ['', 'Para dejarlo aceptado, confirme con la firma del paciente en la app.'] : []),
  ]
  return {
    from: remitente(p.clinica.nombre),
    to: [p.para],
    subject: unaLinea(`${primerNombre(p.paciente)} ${ASUNTO[p.respuesta]} ${presupuesto}`, 200),
    text: lineas.join('\n'),
  }
}
