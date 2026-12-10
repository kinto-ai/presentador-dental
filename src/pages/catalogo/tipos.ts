export type Tratamiento = {
  id: string
  grupo: string
  nombre: string
  unidad: 'unidad' | 'diente' | 'arcada' | 'cuotas'
  precio: number
  precio_es_ejemplo: boolean
  texto_paciente: string
  /** El texto de fábrica (migración 0030); null si lo creó la clínica. */
  texto_original?: string | null
  /** Clave fija de dibujo (migración 0029). */
  dibujo?: string | null
}

export type Hallazgo = {
  id: string
  grupo: string
  nombre: string
  usa_dientes: boolean
  usa_caras: boolean
  texto_paciente: string
  texto_original?: string | null
  /** Pestaña del diagnóstico (migración 0029); null en un hallazgo que la clínica agregó sin clasificar. */
  pestana?: string | null
  /** Qué elige quien diagnostica al marcarlo (grado, estado, ubicación) y con qué valores. */
  opcion_tipo?: 'grado' | 'estado' | 'ubicacion' | null
  opciones?: string[]
  /** Diagnóstico con nombre propio ("Otro"): sus dientes son opcionales. */
  libre?: boolean
  /** Se puede marcar con o sin dientes (periodontitis, gingivitis, placa y sarro). */
  dientes_opcionales?: boolean
  /** Usa caras pero no se exige elegir una (desgaste, fractura). */
  caras_opcionales?: boolean
  dibujo?: string | null
}

/** Agrupa por `grupo` conservando el orden alfabético de grupos y de nombres (en español). */
export function porGrupo<T extends { grupo: string; nombre: string }>(filas: T[]): [string, T[]][] {
  const orden = (a: string, b: string) => a.localeCompare(b, 'es')
  const grupos = new Map<string, T[]>()
  for (const f of [...filas].sort((a, b) => orden(a.grupo, b.grupo) || orden(a.nombre, b.nombre))) {
    grupos.set(f.grupo, [...(grupos.get(f.grupo) ?? []), f])
  }
  return [...grupos]
}
