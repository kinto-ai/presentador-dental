// El aviso flotante muestra uno solo a la vez. Esta regla decide si uno nuevo reemplaza al que está a la vista.
export type Aviso = { texto: string; error: boolean }

/** "Guardado" no tapa un aviso que dice más: el de "volvió a borrador" sale un instante antes del "Guardado" del mismo guardado. A un error sí lo reemplaza: el reintento salió bien. */
export const reemplaza = (visible: Aviso | null, nuevo: Aviso): boolean =>
  !(nuevo.texto === 'Guardado' && !nuevo.error && visible !== null && !visible.error && visible.texto !== 'Guardado')
