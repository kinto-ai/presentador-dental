// Orden de las etapas del plan. Lógica pura: sirve al arrastre (puntero y táctil) y a los botones Subir y Bajar etapa.
// Una etapa se mueve ENTERA, con sus líneas: aquí solo se decide el orden de los ids; las líneas siguen colgando de su etapa.

/** Saca `id` y lo vuelve a poner en el lugar `haciaIndice` de la lista que queda (0 = primera; más allá del final = última). */
export function moverEtapa(ids: string[], id: string, haciaIndice: number): string[] {
  if (!ids.includes(id)) return ids
  const resto = ids.filter((x) => x !== id)
  const destino = Math.max(0, Math.min(haciaIndice, resto.length))
  return [...resto.slice(0, destino), id, ...resto.slice(destino)]
}

/** Un lugar arriba (-1) o abajo (1). En el borde no hace nada (devuelve la misma lista). */
export function pasoEtapa(ids: string[], id: string, delta: -1 | 1): string[] {
  const i = ids.indexOf(id)
  if (i < 0 || i + delta < 0 || i + delta >= ids.length) return ids
  return moverEtapa(ids, id, i + delta)
}

/** Dónde caería la etapa que se arrastra: `centros` son los centros verticales de las OTRAS etapas, de arriba abajo; cae después de todas las que quedaron por encima del puntero. */
export const indiceDestino = (centros: number[], y: number): number => centros.filter((c) => c < y).length

/** Las etapas numeradas 1, 2, 3 según `ids`; lo que no esté en la lista se queda al final con su orden. */
export function conOrden<T extends { id: string; orden: number }>(etapas: T[], ids: string[]): T[] {
  return etapas.map((e) => { const n = ids.indexOf(e.id); return n < 0 ? e : { ...e, orden: n + 1 } })
}

const NOMBRE_POR_DEFECTO = /^Etapa \d+$/i

/** El nombre que se ve de la etapa en el lugar `n` (1, 2, 3): uno por defecto ("Etapa 2") se renumera según su lugar, igual que en el PDF; uno propio se respeta. La base no se toca. */
export const nombreDeEtapa = (nombre: string, n: number): string => (NOMBRE_POR_DEFECTO.test(nombre.trim()) ? `Etapa ${n}` : nombre)

/** El título de la etapa en el documento: "Etapa 1" si tiene nombre por defecto; "Etapa 1: Corrección" si tiene uno propio. */
export const tituloDeEtapa = (nombre: string, n: number): string => (NOMBRE_POR_DEFECTO.test(nombre.trim()) ? `Etapa ${n}` : `Etapa ${n}: ${nombre}`)
