// Orden de los ítems dentro de las etapas. Lógica pura: sirve al arrastre (escritorio) y a los botones subir y bajar (celular).
export type Posicionado = { id: string; etapa_id: string; orden: number }

const columna = <T extends Posicionado>(items: T[], etapaId: string) => items.filter((i) => i.etapa_id === etapaId).sort((a, b) => a.orden - b.orden)

/**
 * Mueve `id` a la etapa `etapaId`, justo antes de `antesDe` (o al final si es null). La etapa de origen y la de destino quedan
 * numeradas 1, 2, 3 sin huecos; lo demás no se toca. El resultado conserva el orden del arreglo recibido.
 */
export function mover<T extends Posicionado>(items: T[], id: string, etapaId: string, antesDe: string | null): T[] {
  const movido = items.find((i) => i.id === id)
  if (!movido || antesDe === id) return items
  const origen = movido.etapa_id
  const resto = items.filter((i) => i.id !== id)
  const destino = columna(resto, etapaId)
  const pos = antesDe ? destino.findIndex((i) => i.id === antesDe) : -1
  destino.splice(pos >= 0 ? pos : destino.length, 0, { ...movido, etapa_id: etapaId })
  const nuevos = new Map<string, T>()
  const numerar = (lista: T[]) => lista.forEach((i, n) => nuevos.set(i.id, { ...i, orden: n + 1 }))
  numerar(destino)
  if (origen !== etapaId) numerar(columna(resto, origen))
  return items.map((i) => nuevos.get(i.id) ?? i)
}

/** Sube (-1) o baja (1) un lugar; en el borde de una etapa pasa a la anterior (al final) o a la siguiente (al inicio). */
export function paso<T extends Posicionado>(items: T[], etapasEnOrden: string[], id: string, delta: -1 | 1): T[] {
  const actual = items.find((i) => i.id === id)
  if (!actual) return items
  const col = columna(items, actual.etapa_id)
  const idx = col.findIndex((i) => i.id === id)
  if (delta === -1 && idx > 0) return mover(items, id, actual.etapa_id, col[idx - 1].id)
  if (delta === 1 && idx < col.length - 1) return mover(items, id, actual.etapa_id, col[idx + 2]?.id ?? null)
  const vecina = etapasEnOrden[etapasEnOrden.indexOf(actual.etapa_id) + delta]
  if (!vecina) return items
  return mover(items, id, vecina, delta === -1 ? null : (columna(items, vecina)[0]?.id ?? null))
}
