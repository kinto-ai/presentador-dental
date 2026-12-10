// La cola que guarda los dientes de UNA línea del plan. Lógica pura (la prueba es colaDientes.check.mjs): SelectorDientes.tsx solo le pasa cómo hablar con la base.
// Qué promete: (1) los guardados salen de uno en uno y en orden; (2) siempre se guarda la ÚLTIMA selección (toques seguidos reemplazan a los que aún no salieron);
// (3) lo que la base responde de un guardado viejo no pisa lo que la persona ya tocó: quien llama no copia de la base mientras `enCamino()`; (4) si falla el último,
// la pantalla vuelve a lo guardado y avisa; un fallo de uno intermedio, ya reemplazado por otro más nuevo, no tiene que hacer nada (el nuevo lleva todo).

export type DepsColaDientes = {
  /** Manda la selección a la base; devuelve si se guardó. */
  enviar: (dientes: number[]) => Promise<boolean>
  /** El ÚLTIMO guardado falló: la pantalla debe volver a lo que la base tiene y avisarlo. */
  alFallar: () => void
}

export function crearColaDientes(d: DepsColaDientes) {
  let pendiente: number[] | null = null
  let corriendo: Promise<void> | null = null

  async function vaciar() {
    while (pendiente) {
      const lista = pendiente
      pendiente = null
      const ok = await d.enviar(lista)
      if (!ok && !pendiente) d.alFallar()
    }
  }

  return {
    /** Deja `dientes` como la selección que hay que guardar. Devuelve cuando la cola quedó vacía. */
    encolar(dientes: number[]): Promise<void> {
      pendiente = dientes
      if (!corriendo) corriendo = vaciar().finally(() => { corriendo = null })
      return corriendo
    },
    /** Hay algo guardándose o esperando: mientras tanto, la pantalla manda y no se copia lo que llega de la base. */
    enCamino: () => corriendo !== null,
  }
}
