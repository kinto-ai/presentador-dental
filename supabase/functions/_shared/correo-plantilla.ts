// La plantilla del correo al paciente: texto con campos {{así}} que se llenan solos. La comparten la pantalla (Preferencias y el envío, para la vista previa) y la función
// enviar-presupuesto, que es la que arma el correo de verdad: la plantilla se lee de la base DENTRO de la función, nunca llega del navegador. Sin dependencias de Deno: se prueba desde Node.
import { unaLinea } from './correo.ts'
import { formatearMonto } from './moneda.ts'

export const MAX_ASUNTO = 200
export const MAX_CUERPO = 4000
/** Largo máximo de la nota personal que se escribe al enviar (opcional). */
export const MAX_NOTA = 500
/** Tope del correo ya armado (la plantilla más lo que se llena): nunca crece sin límite aunque un plan tenga cientos de tratamientos. */
const MAX_ARMADO = 20_000

export type IdCampo = 'nombre' | 'paciente' | 'del_plan' | 'plan' | 'numero' | 'clinica' | 'doctor' | 'total' | 'vigencia' | 'resumen' | 'enlace'
/** `etiqueta`: lo que lee la clínica en el botón. `ejemplo`: lo que se ve en la vista previa. */
export const CAMPOS: { id: IdCampo; etiqueta: string; ejemplo: string }[] = [
  { id: 'nombre', etiqueta: 'Nombre de quien lo recibe', ejemplo: 'Ana' },
  { id: 'paciente', etiqueta: 'Nombre del paciente', ejemplo: 'Ana Mora Vargas' },
  { id: 'del_plan', etiqueta: '«de su plan» o «del plan de…»', ejemplo: 'de su plan de tratamiento' },
  { id: 'plan', etiqueta: 'Nombre del plan', ejemplo: 'Ortodoncia con brackets' },
  { id: 'numero', etiqueta: 'Número del presupuesto', ejemplo: 'P-2026-0123' },
  { id: 'clinica', etiqueta: 'Nombre de la clínica', ejemplo: 'Clínica Dental Ejemplo' },
  { id: 'doctor', etiqueta: 'Nombre del doctor', ejemplo: 'Dr. Juan Pérez' },
  { id: 'total', etiqueta: 'Total del plan', ejemplo: 'Total: ₡1.187.000' },
  { id: 'vigencia', etiqueta: 'Fecha hasta la que vale', ejemplo: '2 de diciembre de 2026' },
  { id: 'resumen', etiqueta: 'Resumen del plan', ejemplo: 'Total: ₡1.187.000\nIncluye: Ortodoncia con brackets, Limpieza\nVálido hasta el 2 de diciembre de 2026\nPara aceptarlo o hacer preguntas: 2556-0000, clinica@ejemplo.cr' },
  { id: 'enlace', etiqueta: 'Enlace del paciente', ejemplo: 'https://ejemplo.cr/p/abc123' },
]
const IDS = new Set<string>(CAMPOS.map((c) => c.id))

/** El correo de siempre MÁS el enlace del paciente. */
export const ASUNTO_DE_FABRICA = 'Su presupuesto de tratamiento N.º {{numero}}, {{clinica}}'
export const CUERPO_DE_FABRICA = [
  'Hola, {{nombre}}:',
  '',
  'Le enviamos adjunto el presupuesto {{del_plan}} "{{plan}}". Allí encuentra lo que vamos a hacer, cuánto cuesta y cómo se puede pagar.',
  '',
  '{{resumen}}',
  '',
  'También puede verlo y descargarlo aquí: {{enlace}}',
  '',
  'Cualquier duda, con gusto la atendemos.',
  '',
  'Saludos,',
  '{{clinica}}',
].join('\n')

// ── revisar y llenar ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Una sola pasada sobre la PLANTILLA (nunca sobre lo ya lleno: un nombre de paciente con llaves no se confunde con un campo).
//   {{campo}} o {{ campo }} (con cualquier cosa adentro)  |  {{campo} sin cerrar  |  {campo} con una sola llave  |  {{ o }} sueltas
const PIEZA = /\{\{[^{}]*\}\}|\{\{[^{}\s]*\}?|\{\w+\}|\}\}/g

function recorrer(plantilla: string, valores: Partial<Record<IdCampo, string>> | null): { texto: string; quitados: string[] } {
  const quitados = new Set<string>()
  const texto = plantilla.replace(PIEZA, (m) => {
    if (m.startsWith('{{') && m.endsWith('}}') && IDS.has(m.slice(2, -2))) return valores ? valores[m.slice(2, -2) as IdCampo] ?? '' : m // un campo bueno
    if (/^\{\w+\}$/.test(m) && !IDS.has(m.slice(1, -1))) return m // {algo} que no se parece a un campo: es texto normal
    quitados.add(m.trim() === '{{' || m === '}}' ? '{{ o }} suelto' : m)
    return ''
  })
  return { texto, quitados: [...quitados] }
}

/**
 * Lo que la plantilla trae mal escrito y NO saldría a la vista del paciente: un campo que no existe ({{nombr}}), con espacios ({{ nombre }}), con una sola llave ({nombre})
 * o sin cerrar, y llaves dobles sueltas. Cada pieza una sola vez, tal como está escrita. Vacío = la plantilla está bien.
 */
export const camposQueSeQuitan = (texto: string): string[] => recorrer(texto, null).quitados

/** Reemplaza cada campo por su valor y quita lo que no se reconoce: lo mal escrito nunca llega al paciente. */
export const llenar = (plantilla: string, valores: Partial<Record<IdCampo, string>>): string => recorrer(plantilla, valores).texto

/** Una línea sola: sin saltos ni caracteres de control, con los espacios sobrantes quitados. */
const comoLinea = (t: string) => unaLinea(t, MAX_ASUNTO).replace(/\s+([,.;:])/g, '$1')
/** Un campo que se vacía no deja renglones en blanco de más. */
const sinHuecos = (t: string) => t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

export function escaparHtml(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// ── los valores de cada campo ─────────────────────────────────────────────────────────────────────────────────────────────
/** "Ana Pérez" -> "Ana"; "ANA PÉREZ" -> "Ana"; "REA Caso A" -> "REA" (solo se normaliza si el nombre ENTERO viene en mayúsculas). */
export function primerNombre(nombre: string): string {
  const n = unaLinea(nombre, 120)
  const p = n.split(' ')[0] ?? ''
  return n === n.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** "2 de diciembre de 2026" para un instante, contado en hora de Costa Rica (UTC-6 todo el año): un servidor en UTC no corre el día. */
export function fechaEnCostaRica(instante: Date): string {
  const d = new Date(instante.getTime() - 6 * 3_600_000)
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`
}

type Rango = { min: number; max: number }
export type DatosDelCorreo = {
  /** Quien recibe el correo (el paciente, o su encargado si es menor) y el paciente. */
  destinatario: string
  paciente: string
  clinica: { nombre: string; telefonos?: string | null; correo?: string | null }
  doctor?: string | null
  plan: string
  numero?: string | null
  /** El rótulo del total tal como lo imprime el PDF ("Total", "Inversión en su sonrisa", "Total de contado"). */
  rotuloTotal: string
  neto: Rango
  /** Solo si hay líneas en cuotas y el total en cuotas difiere del de contado. */
  enCuotas?: Rango | null
  /** Falso cuando el documento va sin el total (precios apagados): el correo tampoco dice ningún monto. */
  mostrarTotal: boolean
  incluye: string[]
  /** El último día que vale el presupuesto. */
  validoHasta: Date
  moneda?: string
  enlace: string
}

/** Las líneas del resumen, las mismas cifras del PDF, para que el paciente decida sin abrirlo. */
export function resumenDelPlan(d: DatosDelCorreo): { total: string; resumen: string } {
  const m = (n: number) => formatearMonto(n, d.moneda)
  const rango = (r: Rango) => (r.min === r.max ? m(r.min) : `de ${m(r.min)} a ${m(r.max)}`)
  const lineasTotal: string[] = []
  if (d.mostrarTotal) {
    lineasTotal.push(d.neto.min === d.neto.max ? `${d.rotuloTotal}: ${m(d.neto.min)}` : `${d.rotuloTotal}: ${rango(d.neto)}, según los opcionales que elija`)
    if (d.enCuotas) lineasTotal.push(`En cuotas: ${rango(d.enCuotas)} en total`)
  }
  const lineas = [...lineasTotal]
  if (d.incluye.length) lineas.push(`Incluye: ${d.incluye.slice(0, 5).join(', ')}${d.incluye.length > 5 ? ` y ${d.incluye.length - 5} más` : ''}`)
  lineas.push(`Válido hasta el ${fechaEnCostaRica(d.validoHasta)}`)
  const contacto = [d.clinica.telefonos, d.clinica.correo].map((x) => x?.trim()).filter(Boolean)
  if (contacto.length) lineas.push(`Para aceptarlo o hacer preguntas: ${contacto.join(', ')}`)
  return { total: lineasTotal.join('\n'), resumen: lineas.join('\n') }
}

/** Qué se llena en cada campo. Cada valor va como texto plano: el HTML se escapa una sola vez, al final, sobre todo el correo. */
export function valoresDelCorreo(d: DatosDelCorreo): Record<IdCampo, string> {
  const delMenor = d.destinatario.trim() !== d.paciente.trim()
  const { total, resumen } = resumenDelPlan(d)
  return {
    nombre: primerNombre(d.destinatario),
    paciente: unaLinea(d.paciente, 120),
    del_plan: delMenor ? `del plan de tratamiento de ${primerNombre(d.paciente)}` : 'de su plan de tratamiento',
    plan: unaLinea(d.plan, 120),
    numero: unaLinea(d.numero ?? '', 40),
    clinica: unaLinea(d.clinica.nombre, 120),
    doctor: unaLinea(d.doctor ?? '', 120),
    total,
    vigencia: fechaEnCostaRica(d.validoHasta),
    resumen,
    enlace: d.enlace,
  }
}

export type CorreoArmado = { asunto: string; texto: string; html: string }

/** La nota personal: texto plano, sin caracteres de control, recortada. Nunca se interpreta como plantilla: un {{enlace}} escrito aquí sale tal cual. Vacía = null. */
export function limpiarNota(nota: unknown): string | null {
  if (typeof nota !== 'string') return null
  const t = nota.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_NOTA).trim()
  return t || null
}

/** El texto de fábrica según el documento: sin precios (o sin el total) el correo no habla de costos ni de pagos. */
export const cuerpoDeFabrica = (conPrecios: boolean): string =>
  conPrecios ? CUERPO_DE_FABRICA : CUERPO_DE_FABRICA.replace(' Allí encuentra lo que vamos a hacer, cuánto cuesta y cómo se puede pagar.', ' Allí encuentra lo que vamos a hacer.')

/**
 * El correo ya lleno. `asuntoPlantilla` / `cuerpoPlantilla` vacíos o nulos = el texto de fábrica. Reglas que no se negocian:
 *  * el enlace del paciente SIEMPRE va: si la plantilla no trae {{enlace}}, se agrega al final;
 *  * un campo que no se reconoce no sale (se quita); el asunto es una línea; todo tiene largo máximo;
 *  * en el HTML, todo lo que viene de la base va escapado (el enlace es el único que se vuelve vínculo).
 */
export function armarCorreoDelPaciente(p: { asuntoPlantilla?: string | null; cuerpoPlantilla?: string | null; valores: Record<IdCampo, string>; /** Nota personal para este paciente (se limpia aquí): sale como un párrafo antes del cuerpo. */ nota?: string | null; /** ¿El documento lleva precios y total? Solo cambia el texto de fábrica. */ conPrecios?: boolean }): CorreoArmado {
  const asuntoBase = p.asuntoPlantilla?.trim() ? p.asuntoPlantilla : ASUNTO_DE_FABRICA
  const cuerpoBase = p.cuerpoPlantilla?.trim() ? p.cuerpoPlantilla.slice(0, MAX_CUERPO) : cuerpoDeFabrica(p.conPrecios !== false)
  const asunto = comoLinea(llenar(asuntoBase, p.valores)) || comoLinea(llenar(ASUNTO_DE_FABRICA, p.valores))
  // Primero se corta el largo y después se garantiza el enlace: el corte nunca se lo lleva.
  let texto = sinHuecos(llenar(cuerpoBase, p.valores)).slice(0, MAX_ARMADO)
  if (!texto.includes(p.valores.enlace)) texto = `${texto}\n\nPuede ver y descargar su plan aquí: ${p.valores.enlace}`.trim()
  const nota = limpiarNota(p.nota)
  if (nota) texto = `${nota}\n\n${texto}`
  const enlace = escaparHtml(p.valores.enlace)
  const cuerpoHtml = escaparHtml(texto).split(enlace).join(`<a href="${enlace}">${enlace}</a>`).replace(/\r?\n/g, '<br>\n')
  return { asunto, texto, html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#14171A">${cuerpoHtml}</div>` }
}
