// Lógica del editor de la plantilla del correo al paciente (Preferencias): insertar un campo donde está el cursor, qué se guarda y qué se le avisa a la clínica.
// Pura: la prueba es plantillaCorreo.check.mjs. Las reglas del correo mismo (campos, enlace, escapes) viven en _shared/correo-plantilla.ts.
import { ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA, MAX_ASUNTO, MAX_CUERPO, camposQueSeQuitan, type IdCampo } from '../../supabase/functions/_shared/correo-plantilla.ts'

/** Pone `{{campo}}` en el lugar del cursor (o reemplaza lo seleccionado). Devuelve null si ya no cabe en el largo máximo. */
export function insertarCampo(texto: string, inicio: number, fin: number, id: IdCampo, maximo: number): { texto: string; cursor: number } | null {
  const marca = `{{${id}}}`
  const desde = Math.max(0, Math.min(inicio, texto.length)), hasta = Math.max(desde, Math.min(fin, texto.length))
  const nuevo = texto.slice(0, desde) + marca + texto.slice(hasta)
  return nuevo.length > maximo ? null : { texto: nuevo, cursor: desde + marca.length }
}

const igual = (a: string, b: string) => a.replace(/\r\n/g, '\n').trim() === b.trim()

/**
 * Lo que se guarda: null = "usar el texto de fábrica". Vacío o igual al de fábrica se guarda como null, así lo que mejore después el texto de fábrica le llega a quien nunca lo cambió.
 * El asunto va en una sola línea.
 */
export function paraGuardar(asunto: string, cuerpo: string): { correo_asunto: string | null; correo_cuerpo: string | null } {
  const a = asunto.replace(/\s*[\r\n]+\s*/g, ' ').trim(), c = cuerpo.replace(/\r\n/g, '\n').trim()
  return { correo_asunto: !a || igual(a, ASUNTO_DE_FABRICA) ? null : a, correo_cuerpo: !c || igual(c, CUERPO_DE_FABRICA) ? null : c }
}

/** ¿Es el texto de fábrica (o está vacío, que es lo mismo)? Con esto se apaga "Volver al texto de fábrica". */
export const esDeFabrica = (asunto: string, cuerpo: string): boolean => { const p = paraGuardar(asunto, cuerpo); return p.correo_asunto === null && p.correo_cuerpo === null }

/** Un problema que impide guardar, o null. (Un campo mal escrito NO impide guardar: se quita del correo y la pantalla lo avisa.) */
export function problemaDeLaPlantilla(asunto: string, cuerpo: string): string | null {
  if (asunto.length > MAX_ASUNTO) return `El asunto puede tener hasta ${MAX_ASUNTO} letras.`
  if (cuerpo.length > MAX_CUERPO) return `El mensaje puede tener hasta ${MAX_CUERPO} letras.`
  return null
}

/** El aviso de los campos que no saldrán a la vista del paciente, o null si todo está bien. */
export function avisoDeCamposQueSeQuitan(asunto: string, cuerpo: string): string | null {
  const malos = [...new Set([...camposQueSeQuitan(asunto), ...camposQueSeQuitan(cuerpo)])]
  if (malos.length === 0) return null
  return `${malos.length === 1 ? 'Este campo no existe o está mal escrito' : 'Estos campos no existen o están mal escritos'} y no saldrá${malos.length === 1 ? '' : 'n'} en el correo del paciente: ${malos.join(' ')}. Use los botones de abajo para ponerlos bien.`
}
