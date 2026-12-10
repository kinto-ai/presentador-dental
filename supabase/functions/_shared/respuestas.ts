// Qué respondió el paciente desde el enlace. Sin dependencias de Deno: la usan la función del enlace, la pantalla de seguimiento y las pruebas de Node.
export type Respuesta = 'acepta' | 'dudas' | 'agendar'
export const RESPUESTAS: Respuesta[] = ['acepta', 'dudas', 'agendar']

/** La última respuesta del paciente, o null. Si la clínica corrigió el estado después, la respuesta era de antes y ya no cuenta (mismo criterio que la vista plan_ultima_respuesta). */
export function ultimaRespuesta(eventos: { tipo: string; creado_en: string }[]): Respuesta | null {
  const nuevos = [...eventos].sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en))
  for (const e of nuevos) {
    if (e.tipo === 'estado_corregido') return null
    const r = e.tipo.replace('paciente_', '') as Respuesta
    if (e.tipo.startsWith('paciente_') && RESPUESTAS.includes(r)) return r
  }
  return null
}

/**
 * Todas las respuestas del paciente desde la última corrección de estado, con la fecha más reciente de cada una. Para la clínica: si tocó "Acepto"
 * y después "Tengo dudas", se ven las dos (un sí no se pierde porque después preguntó algo).
 */
export function respuestasVigentes(eventos: { tipo: string; creado_en: string }[]): Partial<Record<Respuesta, string>> {
  const corte = Math.max(0, ...eventos.filter((e) => e.tipo === 'estado_corregido').map((e) => Date.parse(e.creado_en)))
  const vistas: Partial<Record<Respuesta, string>> = {}
  for (const e of eventos) {
    const r = e.tipo.replace('paciente_', '') as Respuesta
    if (!e.tipo.startsWith('paciente_') || !RESPUESTAS.includes(r) || Date.parse(e.creado_en) <= corte) continue
    if (!vistas[r] || Date.parse(e.creado_en) > Date.parse(vistas[r]!)) vistas[r] = e.creado_en
  }
  return vistas
}
