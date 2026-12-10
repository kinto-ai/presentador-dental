// Lógica de la ventana de Preferencias (tanda 2, bloque E), separada de React para poder probarla: qué exige Guardar, qué cambió, qué se manda y qué logo se acepta.
import { esMoneda } from '../../supabase/functions/_shared/moneda.ts'
import { esNomenclatura } from './nomenclatura.ts'
import { paraGuardar, problemaDeLaPlantilla } from './plantillaCorreo.ts'
import { ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA } from '../../supabase/functions/_shared/correo-plantilla.ts'
import { colorClinica } from '../documento/color.ts'

export type Seccion = 'general' | 'correo' | 'documento' | 'avisos'

/** La fila de la clínica tal como está guardada. */
export type Clinica = {
  nombre: string; contacto: string | null; correo: string | null; direccion: string | null; logo_path: string | null; color: string | null
  texto_impuestos: string | null; vigencia_dias: number; prima_cuotas_pct: number; meses_cuotas: number; hoja: 'carta' | 'a4'; correos_ayuda: boolean
  nomenclatura: string; moneda: string; correo_asunto: string | null; correo_cuerpo: string | null
}

/** Lo que se está escribiendo (todo texto, como en los campos). `logoNuevo`: se eligió un archivo que todavía no se sube. */
export type Borrador = {
  nombre: string; direccion: string; contacto: string; correo: string; color: string | null; nomenclatura: string; moneda: string; logoNuevo: boolean
  asunto: string; cuerpo: string
  texto_impuestos: string; vigencia_dias: string; prima_cuotas_pct: string; meses_cuotas: string; hoja: string
  correos_ayuda: boolean
}

/** Lo guardado puede traer espacios al final o '' en vez de nulo: se normaliza igual que en `cambiosDe` para no abrir la ventana "con cambios" sin tocar nada. */
export const borradorDe = (c: Clinica, asuntoDeFabrica: string, cuerpoDeFabrica: string): Borrador => ({
  nombre: c.nombre.trim(), direccion: (c.direccion ?? '').trim(), contacto: (c.contacto ?? '').trim(), correo: (c.correo ?? '').trim(), color: c.color, nomenclatura: c.nomenclatura, moneda: c.moneda, logoNuevo: false,
  asunto: c.correo_asunto ?? asuntoDeFabrica, cuerpo: c.correo_cuerpo ?? cuerpoDeFabrica,
  texto_impuestos: (c.texto_impuestos ?? '').trim(), vigencia_dias: String(c.vigencia_dias), prima_cuotas_pct: String(c.prima_cuotas_pct), meses_cuotas: String(c.meses_cuotas), hoja: c.hoja,
  correos_ayuda: c.correos_ayuda,
})

// ── Logo ── regla: solo .jpg, .jpeg o .png, por el nombre del archivo; el sistema de referencia no pone tope de tamaño, aquí se queda el de 2 MB (el almacenamiento lo cuida).
export const MAX_LOGO = 2 * 1024 * 1024
export const MENSAJE_LOGO_TIPO = 'Solo se aceptan logos en JPG o PNG.'
export const MENSAJE_LOGO_PESO = 'El logo pesa demasiado (máximo 2 MB).'
/** Un problema del archivo elegido como logo, o null. Si el navegador dice el tipo, también tiene que ser JPG o PNG. */
export function problemaDelLogo(nombre: string, tipo: string, bytes: number): string | null {
  if (!/\.(jpe?g|png)$/i.test(nombre) || (tipo && !/^image\/(jpeg|png)$/.test(tipo))) return MENSAJE_LOGO_TIPO
  return bytes > MAX_LOGO ? MENSAJE_LOGO_PESO : null
}

// ── Color ── revisión, tercera pasada: 10 muestras fijas y, además, un selector de color libre con campo hexadecimal (el análisis del código lo había deducido mal).
// Aquí el color por defecto del documento sigue siendo el de `documento/color.ts` (el de el sistema de referencia es #3EA8C9); no se toca para no cambiar PDFs ya armados.
export const COLORES: { hex: string; nombre: string }[] = [
  { hex: '#FBB040', nombre: 'Amarillo' }, { hex: '#8DC63F', nombre: 'Verde' }, { hex: '#3EA8C9', nombre: 'Celeste' }, { hex: '#EF4136', nombre: 'Rojo' }, { hex: '#9E1F63', nombre: 'Vino' },
  { hex: '#662D91', nombre: 'Morado' }, { hex: '#2B3990', nombre: 'Azul' }, { hex: '#726658', nombre: 'Café' }, { hex: '#A7A9AC', nombre: 'Gris' }, { hex: '#414042', nombre: 'Gris oscuro' },
]
export const COLOR_POR_DEFECTO = colorClinica(null)
export const colorValido = (c: string | null | undefined): boolean => c == null || /^#[0-9A-Fa-f]{6}$/.test(c)
/** Los 10 de la paleta y, si el color GUARDADO de la clínica es otro (o no tiene y usa el de fábrica), ese primero: se arma con lo guardado, no con lo que se está probando, para que no desaparezca. */
export const coloresParaElegir = (guardado: string | null): { hex: string; nombre: string }[] => {
  const hex = (guardado ?? COLOR_POR_DEFECTO).toUpperCase()
  return COLORES.some((c) => c.hex === hex) ? COLORES : [{ hex, nombre: guardado ? 'Color actual' : 'Color de fábrica' }, ...COLORES]
}

// ── Qué pide cada sección ──
export type Problema = { campo: string; etiqueta: string; mensaje: string; falta: boolean }
const entero = (v: string) => /^\d+$/.test(v.trim())

/**
 * Lo que impide guardar una sección. regla: Guardar exige nombre, moneda, nomenclatura e idioma. El idioma no se pide aquí: la app todavía no lo guarda
 * (solo español, ver PreferenciasDePresentacion), así que no se inventa un dato que no existe.
 */
export function problemasDe(seccion: Seccion, b: Borrador): Problema[] {
  const p: Problema[] = []
  const falta = (campo: string, etiqueta: string, mensaje: string) => p.push({ campo, etiqueta, mensaje, falta: true })
  const mal = (campo: string, etiqueta: string, mensaje: string) => p.push({ campo, etiqueta, mensaje, falta: false })
  if (seccion === 'general') {
    if (!b.nombre.trim()) falta('nombre', 'nombre de la clínica', 'Este dato es obligatorio.')
    if (!esMoneda(b.moneda)) falta('moneda', 'moneda', 'Elija una moneda.')
    if (!esNomenclatura(b.nomenclatura)) falta('nomenclatura', 'numeración de los dientes', 'Elija una numeración.')
    if (!colorValido(b.color)) mal('color', 'color de la clínica', 'Elija un color válido.')
    if (b.correo.trim() && !/^\S+@\S+\.\S+$/.test(b.correo.trim())) mal('correo', 'correo de la clínica', 'Revise el correo: parece incompleto.')
  }
  if (seccion === 'correo') {
    const m = problemaDeLaPlantilla(b.asunto, b.cuerpo)
    if (m) mal('cuerpo', 'texto del correo', m)
  }
  if (seccion === 'documento') {
    const v = Number(b.vigencia_dias), pr = Number(b.prima_cuotas_pct), me = Number(b.meses_cuotas)
    if (!b.vigencia_dias.trim()) falta('vigencia_dias', 'vigencia del presupuesto', 'Este dato es obligatorio.')
    else if (!entero(b.vigencia_dias) || v < 1 || v > 365) mal('vigencia_dias', 'vigencia del presupuesto', 'Escriba un número de días entre 1 y 365.')
    if (!b.prima_cuotas_pct.trim()) falta('prima_cuotas_pct', 'prima de la ortodoncia', 'Este dato es obligatorio.')
    else if (!entero(b.prima_cuotas_pct) || pr > 100) mal('prima_cuotas_pct', 'prima de la ortodoncia', 'Escriba un porcentaje entre 0 y 100.')
    if (!b.meses_cuotas.trim()) falta('meses_cuotas', 'meses de la ortodoncia', 'Este dato es obligatorio.')
    else if (!entero(b.meses_cuotas) || me < 1 || me > 60) mal('meses_cuotas', 'meses de la ortodoncia', 'Escriba un número de meses entre 1 y 60.')
    if (b.hoja !== 'carta' && b.hoja !== 'a4') falta('hoja', 'tamaño de hoja', 'Elija un tamaño.')
  }
  return p
}

/** "Falta: nombre de la clínica." o "Revise: correo de la clínica." (la línea que va bajo el Guardar gris). */
export function lineaDeFaltantes(p: Problema[]): string {
  const faltan = p.filter((x) => x.falta).map((x) => x.etiqueta), mal = p.filter((x) => !x.falta).map((x) => x.etiqueta)
  return [faltan.length ? `Falta: ${faltan.join(', ')}.` : '', mal.length ? `Revise: ${mal.join(', ')}.` : ''].filter(Boolean).join(' ')
}

const o = (t: string) => t.trim() || null
const n = (t: string | null) => (t ?? '').trim() || null

/**
 * Lo que se manda a la base al guardar una sección: SOLO lo que cambió. `logoRuta` es la ruta del logo recién subido; sin logo nuevo no hay `logo_path` en el envío.
 * revisión, tercera pasada: el sistema de referencia manda `logo: null` cuando no se sube uno y su servidor lo toma como "sin cambio"; guardar sin logo nuevo no lo borra. Aquí tampoco: sin logo nuevo no se manda `logo_path`.
 */
export function cambiosDe(seccion: Seccion, c: Clinica, b: Borrador, logoRuta?: string | null): Record<string, unknown> {
  const x: Record<string, unknown> = {}
  const poner = (k: string, nuevo: unknown, viejo: unknown) => { if (nuevo !== viejo) x[k] = nuevo }
  if (seccion === 'general') {
    poner('nombre', b.nombre.trim(), c.nombre.trim())
    poner('direccion', o(b.direccion), n(c.direccion))
    poner('contacto', o(b.contacto), n(c.contacto))
    poner('correo', o(b.correo), n(c.correo))
    poner('nomenclatura', b.nomenclatura, c.nomenclatura)
    poner('moneda', b.moneda, c.moneda)
    poner('color', b.color === null ? null : b.color.toUpperCase(), c.color === null ? null : c.color.toUpperCase())
    if (logoRuta) x.logo_path = logoRuta
  }
  if (seccion === 'correo') {
    const g = paraGuardar(b.asunto, b.cuerpo), antes = paraGuardar(c.correo_asunto ?? ASUNTO_DE_FABRICA, c.correo_cuerpo ?? CUERPO_DE_FABRICA) // lo guardado, normalizado igual
    poner('correo_asunto', g.correo_asunto, antes.correo_asunto)
    poner('correo_cuerpo', g.correo_cuerpo, antes.correo_cuerpo)
  }
  if (seccion === 'documento') {
    poner('texto_impuestos', o(b.texto_impuestos), n(c.texto_impuestos))
    poner('vigencia_dias', Number(b.vigencia_dias), c.vigencia_dias)
    poner('prima_cuotas_pct', Number(b.prima_cuotas_pct), c.prima_cuotas_pct)
    poner('meses_cuotas', Number(b.meses_cuotas), c.meses_cuotas)
    poner('hoja', b.hoja, c.hoja)
  }
  if (seccion === 'avisos') poner('correos_ayuda', b.correos_ayuda, c.correos_ayuda)
  return x
}

/** ¿Hay algo sin guardar en esta sección? (un logo elegido cuenta aunque todavía no se haya subido). */
export const hayCambios = (seccion: Seccion, c: Clinica, b: Borrador): boolean =>
  Object.keys(cambiosDe(seccion, c, b)).length > 0 || (seccion === 'general' && b.logoNuevo)

export const SECCIONES: Seccion[] = ['general', 'correo', 'documento', 'avisos']
/** ¿Alguna sección tiene cambios sin guardar? Es lo que decide si cerrar la ventana pregunta "¿Descartar los cambios?". */
export const hayCambiosEnAlgunaSeccion = (c: Clinica, b: Borrador): boolean => SECCIONES.some((s) => hayCambios(s, c, b))
