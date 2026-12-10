// La cola que guarda el orden de la lista del diagnóstico. Lógica pura (la prueba es colaOrden.check.mjs): Diagnostico.tsx solo le pasa cómo hablar con la base.
// Qué promete: (1) siempre se guarda la ÚLTIMA lista que dejó la asistente (toques seguidos no mandan listas viejas); (2) si algo falla, se recarga lo que de verdad
// quedó en la base DESPUÉS de vaciar la cola, nunca en medio; (3) un diagnóstico agregado o quitado mientras se guarda no da el error falso "La lista no coincide":
// la lista que se manda se ajusta a los diagnósticos que hay en ese momento.

export type DepsCola = {
  /** Los ids de los diagnósticos que la pantalla conoce ahora mismo. */
  idsVivos: () => string[]
  /** Manda la lista a la base; devuelve si se guardó (el aviso "Guardado" o el de error los pone quien llama). */
  enviar: (ids: string[]) => Promise<boolean>
  /** Vuelve a leer de la base la lista y su orden y los pone en pantalla; devuelve si lo logró (si lanza, cuenta como que no). */
  recargar: () => Promise<boolean>
  /** La recarga falló: la pantalla puede quedar distinta de la base y la persona tiene que saberlo. */
  recargaFallo: () => void
  /** El ÚLTIMO guardado de la racha falló (la base no tiene lo que la persona dejó): el aviso de error va aquí, una sola vez y al final; si un guardado posterior salió bien no se llama. */
  guardadoFallo?: () => void
}

/** La lista pedida, sin los ids que ya no existen y con los que aparecieron después al final (así los crea la base). */
export function ajustarALosVivos(pedida: string[], vivos: string[]): string[] {
  return [...pedida.filter((id) => vivos.includes(id)), ...vivos.filter((id) => !pedida.includes(id))]
}
const iguales = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function crearColaOrden(d: DepsCola) {
  let pendiente: string[] | null = null
  let corriendo: Promise<void> | null = null

  async function vaciar() {
    let pisada = false // la recarga se leyó mientras llegaba un toque: lo que puso en pantalla ya es viejo
    let ultimoOk = true // ¿lo último que se mandó quedó guardado? Solo si no, la persona necesita el aviso de error
    let dudas = false // lo último que se mandó falló, o llegó un toque mientras se recargaba: al final la pantalla se iguala con la base
    for (;;) {
      while (pendiente) {
        const pedida = pendiente
        pendiente = null
        const mandada = ajustarALosVivos(pedida, d.idsVivos())
        let ok = await d.enviar(mandada)
        if (!ok && !pendiente) {
          // Pudo ser un diagnóstico agregado o quitado mientras la lista viajaba: si ahora la lista ajustada es otra, se intenta una vez más.
          const ahora = ajustarALosVivos(pedida, d.idsVivos())
          if (!iguales(ahora, mandada)) ok = await d.enviar(ahora)
        }
        ultimoOk = ok
        dudas = !ok || pisada // un fallo seguido de un guardado bueno en la misma racha no es duda: la base quedó con la última lista, igual que la pantalla
      }
      if (dudas) {
        dudas = false
        pisada = false
        const recargo = await d.recargar().catch(() => false) // la cola ya está vacía: lo que se lee es lo que quedó
        if (!recargo) d.recargaFallo()
        if (pendiente) { dudas = true; pisada = true; continue } // un toque llegó durante la recarga: se guarda y se vuelve a igualar (el aviso de error espera al final)
      }
      if (!ultimoOk) d.guardadoFallo?.()
      return
    }
  }

  return {
    /** Deja `ids` como la lista que hay que guardar. Si ya hay un guardado en curso, la reemplaza por esta (solo importa la última). Devuelve cuando la cola quedó vacía. */
    encolar(ids: string[]): Promise<void> {
      pendiente = ids
      if (!corriendo) corriendo = vaciar().finally(() => { corriendo = null })
      return corriendo
    },
  }
}
