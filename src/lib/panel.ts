// Armado del panel de Inicio: qué se cuenta y qué se lista. "Vencido" no se escribe en la base, así que los enviados viejos se acumulan:
// la consulta pide solo lo reciente (desdeEnviados) y aquí se separa lo vigente de lo vencido.
import { estadoVisible } from './enviar.ts'
import { venceEn, validoHasta } from '../../supabase/functions/_shared/vigencia.ts'
import type { EstadoPlan } from '../pages/plan/tipos'

const DIA = 86_400_000

export type FilaEnviada = { id: string; nombre: string; estado: EstadoPlan; enviado_en: string | null; vigencia_dias: number; pacientes: { nombre: string } | null }

/** La vigencia más larga que admite la base es 365 días: un envío de hace más que eso ya venció seguro. */
export const desdeEnviados = (ahora: number): string => new Date(ahora - 365 * DIA).toISOString()

/** El día que se muestra como vencimiento: el último día válido, el mismo que imprime el PDF y muestra Enviar (venceEn es la medianoche siguiente y diría un día de más). */
export const diaDeVencimiento = (f: Pick<FilaEnviada, 'enviado_en' | 'vigencia_dias'>): Date => validoHasta(f.enviado_en!, f.vigencia_dias)

/** Qué tocó el paciente en su enlace, como lo dice el panel. */
export const TEXTO_RESPUESTA: Record<string, string> = { paciente_acepta: 'dice que acepta', paciente_dudas: 'tiene dudas', paciente_agendar: 'quiere agendar' }

/** `respuestas` es la última respuesta de cada plan (vista plan_ultima_respuesta). Un plan cuyo paciente ya respondió no está "sin respuesta": va en su propia lista, la que la clínica tiene que atender primero. */
export function armarPanel(datos: { porAprobar: { id: string }[]; enviados: FilaEnviada[]; respuestas?: { plan_id: string; tipo: string }[] }, ahora: number) {
  const respuesta = new Map((datos.respuestas ?? []).map((r) => [r.plan_id, r.tipo]))
  const vigentes = datos.enviados.filter((f) => f.enviado_en && estadoVisible(f, ahora) === 'enviado')
  // Lo que el paciente respondió sigue aunque el plan venza: ya contestó y la clínica le debe una llamada.
  const respondieron = datos.enviados.filter((f) => f.enviado_en && respuesta.has(f.id)).map((f) => ({ ...f, respuesta: TEXTO_RESPUESTA[respuesta.get(f.id)!] ?? 'respondió' }))
  const sinRespuesta = vigentes.filter((f) => !respuesta.has(f.id))
  const porVencer = sinRespuesta.filter((f) => venceEn(f.enviado_en!, f.vigencia_dias) - ahora <= 7 * DIA).sort((a, b) => venceEn(a.enviado_en!, a.vigencia_dias) - venceEn(b.enviado_en!, b.vigencia_dias))
  return { porAprobar: datos.porAprobar.length, respondieron, sinRespuesta, porVencer }
}
