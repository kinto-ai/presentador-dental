// Editar descripciones: los textos que lee el paciente de cada diagnóstico y cada tratamiento. Lógica sola, sin pantalla ni base.
export type FilaDescripcion = { id: string; nombre: string; grupo: string; texto_paciente: string; /** El texto de fábrica; null si lo creó la clínica. */ texto_original: string | null }

/** Está editado si la clínica cambió el texto de fábrica. Uno que creó la clínica (sin original) no es «editado»: es suyo. */
export const estaEditada = (f: Pick<FilaDescripcion, 'texto_paciente' | 'texto_original'>) =>
  f.texto_original !== null && f.texto_paciente.trim() !== f.texto_original.trim()

/** El texto al que vuelve «Volver al texto original», o null si no hay a qué volver (lo creó la clínica o ya es el original). */
export const textoParaRestaurar = (f: Pick<FilaDescripcion, 'texto_paciente' | 'texto_original'>) => (estaEditada(f) ? f.texto_original : null)

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Las filas que tienen TODAS las palabras buscadas en el nombre o en el texto (sin tildes ni mayúsculas). Sin búsqueda, todas. */
export function buscarDescripciones<T extends Pick<FilaDescripcion, 'nombre' | 'texto_paciente'>>(filas: T[], consulta: string): T[] {
  const palabras = normal(consulta).split(/\s+/).filter(Boolean)
  if (!palabras.length) return filas
  return filas.filter((f) => { const pajar = normal(`${f.nombre}\n${f.texto_paciente}`); return palabras.every((p) => pajar.includes(p)) })
}
