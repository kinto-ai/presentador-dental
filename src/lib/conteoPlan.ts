// La lista del plan con conteo: cuántos tratamientos hay en total, por etapa y cuántos son opcionales. Una línea del plan cuenta como un tratamiento, tenga la cantidad que tenga.
export type ConteoEtapa = { id: string; nombre: string; total: number; opcionales: number }
export type ConteoPlan = { total: number; opcionales: number; etapas: ConteoEtapa[] }

export function conteoDelPlan(etapas: { id: string; orden: number; nombre: string }[], items: { etapa_id: string; opcional: boolean }[]): ConteoPlan {
  const porEtapa = [...etapas].sort((a, b) => a.orden - b.orden).map((e) => {
    const suyos = items.filter((i) => i.etapa_id === e.id)
    return { id: e.id, nombre: e.nombre, total: suyos.length, opcionales: suyos.filter((i) => i.opcional).length }
  })
  return { total: porEtapa.reduce((s, e) => s + e.total, 0), opcionales: porEtapa.reduce((s, e) => s + e.opcionales, 0), etapas: porEtapa }
}

/** "7 tratamientos (2 opcionales)", "1 tratamiento", "Sin tratamientos". */
export function textoConteo(total: number, opcionales: number): string {
  if (total === 0) return 'Sin tratamientos'
  const base = `${total} ${total === 1 ? 'tratamiento' : 'tratamientos'}`
  return opcionales > 0 ? `${base} (${opcionales} ${opcionales === 1 ? 'opcional' : 'opcionales'})` : base
}
