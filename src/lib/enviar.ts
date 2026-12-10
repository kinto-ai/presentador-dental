// Textos y reglas del envío (Bloque 5): el mensaje que sale con el nombre del paciente, el enlace de WhatsApp y el estado que se ve en pantalla.
import type { EstadoPlan } from '../pages/plan/tipos'
import type { DatosPresupuesto } from '../documento/tipos'
import { calcularPlan, calcularPlanEnCuotas } from './totales.ts'
import { rotuloTotal } from './fechaYTotal.ts'
import { primerNombre, resumenDelPlan, type DatosDelCorreo } from '../../supabase/functions/_shared/correo-plantilla.ts'
import { montosVisibles, reporteDe } from '../documento/reporte.ts'
import { estaVencido, validoHasta } from '../../supabase/functions/_shared/vigencia.ts'
import { numeroWhatsapp } from '../../supabase/functions/_shared/whatsapp.ts'

// Vive en _shared para que la función del enlace del paciente use la misma regla; se sigue importando desde aquí.
export { numeroWhatsapp }

type Contacto = { nombre: string; correo: string | null; telefono: string | null }

export function enlaceWhatsapp(telefono: string, mensaje: string): string {
  const numero = numeroWhatsapp(telefono)
  if (!numero) throw new Error('El teléfono no sirve para WhatsApp')
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`
}

type Datos = { destinatario: string; paciente: string; clinica: string }
/** Si quien recibe no es el paciente (encargado de un menor), el mensaje dice de quién es el plan. */
const delPlan = (d: Datos) => (d.destinatario.trim() === d.paciente.trim() ? 'de su plan de tratamiento' : `del plan de tratamiento de ${primerNombre(d.paciente)}`)

/**
 * Lo que el correo necesita saber del plan, de lo que la pantalla ya tiene (DatosPresupuesto): las mismas cifras del PDF (salen de calcularPlan, igual que en la función que manda el correo).
 * Con el documento sin el total (precios apagados), el correo tampoco lo dice: ni el total ni las cuotas.
 */
export function datosDelCorreo(d: DatosPresupuesto, o: { destinatario: string; enviadoEn: Date; vigenciaDias: number; enlace: string }): DatosDelCorreo {
  const neto = calcularPlan(d.etapas, d.items, d.descuentoPlan).neto
  // Igual que el PDF (Presupuesto.tsx, QueVamosAHacer): "En cuotas" solo cuando difiere del contado, y entonces el total se llama "de contado".
  const cuotas = calcularPlanEnCuotas(d.etapas, d.items, d.descuentoPlan).neto
  const enCuotas = d.items.some((i) => i.unidad === 'cuotas' && i.cuotas) && (cuotas.min !== neto.min || cuotas.max !== neto.max)
  const doctor = d.profesional.nombre.startsWith('____') ? null : d.profesional.nombre // sin doctor que aprobó, el PDF deja una raya para firmar: en el correo no se dice nada
  return {
    destinatario: o.destinatario, paciente: d.paciente.nombre, clinica: { nombre: d.clinica.nombre, telefonos: d.clinica.telefonos, correo: d.clinica.correo }, doctor,
    plan: d.plan.nombre, numero: d.plan.numero, rotuloTotal: rotuloTotal(d.plan.textoTotal, enCuotas), neto, enCuotas: enCuotas ? cuotas : null,
    mostrarTotal: montosVisibles(reporteDe(d).opciones).total, incluye: d.items.filter((i) => !i.opcional).map((i) => i.nombre),
    validoHasta: validoHasta(o.enviadoEn, o.vigenciaDias), enlace: o.enlace,
  }
}

/** El resumen en texto plano del correo: las mismas cifras del PDF, para que el paciente decida sin abrirlo. */
export const resumenCorreo = (d: DatosPresupuesto, enviadoEn: Date, vigenciaDias: number): string =>
  resumenDelPlan(datosDelCorreo(d, { destinatario: d.paciente.nombre, enviadoEn, vigenciaDias, enlace: '' })).resumen

export const mensajeWhatsapp = (d: Datos & { enlace: string }) =>
  `Hola, ${primerNombre(d.destinatario)}: le compartimos el presupuesto ${delPlan(d)} en ${d.clinica}. Puede verlo y descargarlo aquí: ${d.enlace}`

/** Por qué no se puede enviar por correo (o null si sí se puede). `deEncargado`: quien recibe es el encargado de un menor. */
export function motivoSinCorreo(d: Contacto, deEncargado: boolean): string | null {
  const correo = d.correo?.trim()
  if (!correo) return deEncargado ? 'El encargado de este paciente no tiene correo' : 'Este paciente no tiene correo'
  return /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(correo) ? null : deEncargado ? 'El encargado de este paciente no tiene un correo válido' : 'Este paciente no tiene un correo válido'
}

export function motivoSinWhatsapp(d: Contacto, deEncargado: boolean): string | null {
  return numeroWhatsapp(d.telefono) ? null : deEncargado ? 'El encargado de este paciente no tiene teléfono' : 'Este paciente no tiene teléfono'
}

/** El estado que se muestra: un presupuesto enviado cuya vigencia se cumplió pasa solo a "vencido" (no hace falta escribirlo en la base). */
export function estadoVisible(p: { estado: EstadoPlan; enviado_en?: string | null; vigencia_dias?: number }, ahora: number = Date.now()): EstadoPlan {
  return p.estado === 'enviado' && p.enviado_en && p.vigencia_dias && estaVencido(p.enviado_en, p.vigencia_dias, ahora) ? 'vencido' : p.estado
}

/** ¿Esta dirección no la puede abrir un paciente? (localhost, redes de la casa, .local o .test). Con ella el enlace del presupuesto no serviría. */
export function direccionLocal(url: string): boolean {
  let host: string
  try { host = new URL(url).hostname } catch { return true }
  return host === 'localhost' || host === '[::1]' || /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /\.(local|test|localhost)$/.test(host)
}
