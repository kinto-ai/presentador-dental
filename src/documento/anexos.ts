// Los anexos del documento (spec §6, punto 7): textos que la clínica edita en Documentos, con los marcadores {{...}} llenos.
// Los de fábrica (consentimiento de ortodoncia y opciones de pago) vienen de contenido/ (los copia scripts/cargar-catalogo.mjs a src/contenido/ y la
// migración 0021 los carga en cada clínica); desde ahí viven en la tabla `anexos`.
import type { AnexoDocumento } from './tipos'
import { EN_BLANCO, esDocumentoGuardado, imprimible, leerDocumento, llaveSuelta, llenarNodos, marcadoresUsados, MAX_DOCUMENTO, quitarLineas, serializar, textoPlano, tieneContenido, type Nodo } from './arbol.ts'

/** El valor de un marcador: el dato, o la línea para llenar a mano. hasOwn: un texto editado con {{constructor}} o {{toString}} no debe leer lo heredado del objeto (tumbaba el PDF entero). */
const valorDe = (datos: Record<string, string | null | undefined>) => (clave: string): string => (Object.hasOwn(datos, clave) ? datos[clave]?.trim() : '') || EN_BLANCO

/** Cambia cada {{marcador}} por su valor; el que falta queda como línea para llenar a mano (nunca se imprime el marcador). */
export function llenar(texto: string, datos: Record<string, string | null | undefined>): string {
  const valor = valorDe(datos)
  return texto.replace(/\{\{(\w+)\}\}/g, (_, clave: string) => valor(clave))
}

/** Los marcadores que sirven en cualquier anexo que no sea el de pago. */
export const MARCADORES_ANEXO = [
  'clinica_nombre', 'clinica_direccion', 'clinica_telefonos', 'clinica_correo', 'paciente_nombre', 'paciente_cedula', 'encargado_nombre', 'encargado_cedula',
  'fecha', 'tratamiento_nombre', 'profesional_nombre', 'profesional_codigo', 'monto_total', 'fecha_vencimiento',
] as const
export type DatosAnexo = Partial<Record<(typeof MARCADORES_ANEXO)[number], string | null>>

/**
 * Los documentos que hablan de un solo tipo de tratamiento (por su clave de documento), con la clave de dibujo de ese tratamiento (dentadura/mapa.ts).
 * Su {{tratamiento_nombre}} lista solo los del plan de ese tipo, y sin ninguno la línea no sale; los demás documentos siguen usando el nombre de las cuotas o del plan.
 */
export const TIPO_DE_TRATAMIENTO_DEL_DOCUMENTO: Record<string, string> = { 'consentimiento-endodoncia': 'conductos', 'consentimiento-implantes': 'implante' }

/**
 * Un anexo listo para imprimir. Si el texto trae una línea --- , lo de arriba son notas internas (no salen; solo se queda el aviso que empieza con "> ",
 * p. ej. el de borrador, que el doctor quita borrando esa línea). Sin la línea, sale todo el texto. Las líneas de la persona encargada se quitan si el
 * paciente es adulto, y un dato de contacto de la clínica que no está en Preferencias quita su línea entera: "Teléfonos: ________" en un papel se ve a medio hacer.
 */
export function armarAnexo(md: string, datos: DatosAnexo, conEncargado: boolean): string {
  // Un documento del editor (JSON) no es markdown: se arma como árbol y de ahí sale su texto (así buscar y detectar "borrador" sirven igual).
  if (esDocumentoGuardado(md)) return textoPlano(armarDocumento(md, datos, conEncargado)).trim()
  const partes = md.split(/^---$/m).map((t) => t.trim())
  const aviso = partes.length < 2 ? '' : (partes[0].split('\n').find((l) => l.startsWith('> ')) ?? '')
  const cuerpo = partes.length < 2 ? partes[0] : partes.slice(1).join('\n---\n')
  const sinEncargado = conEncargado ? cuerpo : cuerpo.split('\n').filter((l) => !/^(Persona encargada|Cédula del encargado)\b/.test(l)).join('\n')
  const lineas = sinEncargado.split('\n').filter((l) => {
    // tratamiento_nombre en null (y no solo vacío) = el plan no tiene tratamientos de este documento: la línea "Tratamiento propuesto" no sale.
    if (datos.tratamiento_nombre === null && /\{\{tratamiento_nombre\}\}/.test(l)) return false
    // monto_total en null = el documento va sin precios: una línea que lo nombra no sale (no se imprime un monto ni una línea en blanco).
    if (datos.monto_total === null && /\{\{monto_total\}\}/.test(l)) return false
    const m = /\{\{(clinica_(?:direccion|telefonos|correo))\}\}/.exec(l)
    return !m || !!datos[m[1] as keyof DatosAnexo]?.trim()
  }).join('\n')
  return llenar(`${aviso}\n\n${lineas}`, datos).trim()
}

/**
 * Un documento listo para imprimir, como árbol: sin las notas internas (salvo el aviso), sin las líneas que se quitan solas y con los marcadores llenos. Mismas reglas de
 * armarAnexo, ahora sobre el árbol: la persona encargada se quita si el paciente es adulto, un contacto de la clínica que falta quita su línea, el tratamiento en null
 * quita la línea «Tratamiento propuesto» y el monto en null quita la que lo nombra. Si el texto guardado es markdown de antes, se convierte al leer (documento/arbol.ts).
 */
export function armarDocumento(texto: string, datos: DatosAnexo, conEncargado: boolean, clinicaId?: string): Nodo[] {
  const quitar = (l: string, nodos: Nodo[], suelto: boolean) => {
    // La regla exacta de siempre: solo las líneas de un párrafo suelto que EMPIEZAN con esas palabras, sin formato delante (`**Persona encargada:**` o `- Persona encargada` se imprimían).
    const primero = nodos[0]
    if (!conEncargado && suelto && primero?.type === 'text' && !primero.marks?.length && /^(Persona encargada|Cédula del encargado)\b/.test(primero.text ?? '')) return true
    if (datos.tratamiento_nombre === null && /\{\{tratamiento_nombre\}\}/.test(l)) return true
    if (datos.monto_total === null && /\{\{monto_total\}\}/.test(l)) return true
    const m = /\{\{(clinica_(?:direccion|telefonos|correo))\}\}/.exec(l)
    return !!m && !datos[m[1] as keyof DatosAnexo]?.trim()
  }
  return imprimible(llenarNodos(quitarLineas(imprimible(leerDocumento(texto, clinicaId).content), quitar), valorDe(datos)))
}

const BORRADOR = /borrador|revisi[oó]n del dr/i
/**
 * ¿Este documento todavía es un borrador? Sí si el interruptor «Borrador» del documento está prendido o si el texto que saldría impreso dice "borrador" o "revisión del Dr."
 * (como siempre). El interruptor de un documento de antes arranca prendido si su texto lo dice, y quitar solo el interruptor no basta mientras el aviso siga escrito.
 */
export function documentoBorrador(texto: string, datos: DatosAnexo, conEncargado: boolean): boolean {
  if (BORRADOR.test(textoPlano(armarDocumento(texto, datos, conEncargado)))) return true
  return esDocumentoGuardado(texto) && leerDocumento(texto).borrador === true
}

/**
 * Títulos de los anexos elegidos que todavía dicen "borrador" o "revisión del Dr." en el texto que saldría impreso. Por qué: el consentimiento de fábrica
 * dice "No usar con pacientes"; hasta que el doctor borra ese aviso en Documentos, el envío se frena.
 */
export function anexosConBorrador(anexos: AnexoDocumento[], datos: DatosAnexo, conEncargado: boolean): string[] {
  return anexos.filter((a) => a.elegido && documentoBorrador(a.texto, datos, conEncargado)).map((a) => a.titulo)
}

export type OpcionPago = { nombre: string; texto: string }

/** Bloques `### Nombre` + `- texto: ...` de opciones-pago.md. La línea `- estado:` es una nota interna y no pasa. */
export function opcionesDePago(md: string): OpcionPago[] {
  const lista: OpcionPago[] = []
  let actual: OpcionPago | null = null
  for (const linea of md.split('\n')) {
    if (linea.startsWith('### ')) { actual = { nombre: linea.slice(4).trim(), texto: '' }; lista.push(actual); continue }
    const m = actual && /^- texto: (.*)$/.exec(linea)
    if (m && actual) actual.texto = m[1].trim()
  }
  return lista.filter((o) => o.texto)
}

// ── Opciones de pago: el único anexo con piezas que dependen del plan ──────────────────────────────────────────────────────
// Cada opción es un bloque `### Nombre` + `- texto: ...`. El código arma alrededor del texto lo que depende del plan; la clínica edita las palabras:
//  * "Ortodoncia en cuotas" sale una vez por cada línea de cuotas y no sale si el plan no tiene (usa {{monto_prima}}, {{numero_cuotas}}, {{monto_cuota}}).
//  * "Qué incluye cada pago" solo sale si la línea de cuotas trae nota; {{detalle}} es esa nota.
//  * "Lo que se cobra por aparte" solo sale si hay cuotas.
//  * "Vigencia del presupuesto" y "El precio puede cambiar" no van en el anexo: salen en la sección Condiciones del documento. "Impuestos" no se usa (el texto sale de Preferencias).
//  * Cualquier otra opción que la clínica sume sale siempre.
export const CONDICIONES = ['Vigencia del presupuesto', 'El precio puede cambiar']
const SIN_ANEXO = [...CONDICIONES, 'Impuestos']
const MARCADORES_BASE = ['monto_total', 'fecha_vencimiento']
const MARCADORES_EXTRA: Record<string, string[]> = { 'Ortodoncia en cuotas': ['monto_prima', 'numero_cuotas', 'monto_cuota'], 'Qué incluye cada pago': ['detalle'] }
export const marcadoresDe = (opcion: string) => [...MARCADORES_BASE, ...(MARCADORES_EXTRA[opcion] ?? [])]

export type CuotasPago = { nombre: string; prima: string; meses: string; mensualidad: string; total: string }
export type ContextoPago = { fechaVencimiento: string; montoTotal: string; cuotas: CuotasPago[]; detalle: string }

/** Los bloques de pago que lleva el PDF, ya llenos y en el orden del texto. Un texto sin opciones da lista vacía (el anexo no sale). */
export function armarOpcionesDePago(md: string, ctx: ContextoPago): { titulo: string; texto: string }[] {
  const base = { fecha_vencimiento: ctx.fechaVencimiento, monto_total: ctx.montoTotal }
  return opcionesDePago(md).filter((o) => !SIN_ANEXO.includes(o.nombre)).flatMap((o): { titulo: string; texto: string }[] => {
    if (o.nombre === 'Ortodoncia en cuotas') {
      return ctx.cuotas.map((c) => ({
        titulo: ctx.cuotas.length > 1 ? `${o.nombre}: ${c.nombre}` : o.nombre,
        texto: llenar(o.texto, { ...base, monto_prima: c.prima, numero_cuotas: c.meses, monto_cuota: c.mensualidad, monto_total: c.total }),
      }))
    }
    if (o.nombre === 'Qué incluye cada pago') return ctx.detalle ? [{ titulo: o.nombre, texto: llenar(o.texto, { ...base, detalle: ctx.detalle }) }] : []
    if (o.nombre === 'Lo que se cobra por aparte' && ctx.cuotas.length === 0) return []
    return [{ titulo: o.nombre, texto: llenar(o.texto, base) }]
  })
}

/**
 * Cómo habla la sección Condiciones y la Aceptación de la vigencia. Con precios prendidos, de «presupuesto» y de «precios» (el texto de la clínica);
 * con los precios apagados el documento no tiene ni precios ni presupuesto, así que dice «este plan» y no menciona precios (el texto de la clínica ya no aplica).
 */
export function frasesDeVigencia(conPrecios: boolean, fecha: string): { validez: string; vigencia: string | null } {
  if (conPrecios) return { validez: `Este presupuesto es válido hasta el ${fecha}.`, vigencia: null }
  return { validez: `Este plan es válido hasta el ${fecha}.`, vigencia: `Este plan es válido hasta el ${fecha}. Pasada esa fecha, las condiciones pueden cambiar y habrá que revisar el plan nuevamente en la clínica.` }
}

/** El texto de una opción de la sección Condiciones: el de la clínica y, si lo borró del anexo, el de fábrica (esa sección nunca queda vacía). */
export function textoDeCondicion(nombre: string, md: string, respaldo: string, fechaVencimiento: string): string {
  const texto = [md, respaldo].map((m) => opcionesDePago(m).find((o) => o.nombre === nombre)?.texto).find(Boolean) ?? ''
  return llenar(texto, { fecha_vencimiento: fechaVencimiento })
}

/**
 * Lo que se revisa al guardar un anexo (null si está bien, o el mensaje en español). Por qué: un marcador mal escrito, como {{pacient_nombre}}, se imprimiría
 * como una línea en blanco en el papel del paciente, y un anexo de pago sin opciones no saldría.
 */
export function revisarAnexo(clave: string | null, texto: string): string | null {
  if (!texto.trim()) return 'El texto no puede quedar vacío.'
  if (clave !== 'opciones-pago' && esDocumentoGuardado(texto)) return revisarDocumento(texto)
  const malo = (usados: string[], validos: readonly string[]) => {
    const raro = usados.find((m) => !validos.includes(m))
    return raro ? `El marcador {{${raro}}} no existe. Los que sirven aquí son: ${validos.map((m) => `{{${m}}}`).join(', ')}.` : null
  }
  const marcadores = (t: string) => [...t.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1])
  // {{ paciente_nombre }} o {{paciente_nombre} no son marcadores: saldrían tal cual en el papel.
  const llaveSuelta = texto.replace(/\{\{\w+\}\}/g, '').match(/.{0,20}(\{\{|\}\}).{0,20}/)
  if (llaveSuelta) return `Hay llaves dobles que no forman un marcador: «${llaveSuelta[0].trim()}». Se escriben juntas y sin espacios, como {{paciente_nombre}}.`
  if (clave !== 'opciones-pago') return malo(marcadores(texto), MARCADORES_ANEXO)
  const opciones = opcionesDePago(texto)
  const sinTexto = texto.split('\n').filter((l) => l.startsWith('### ')).map((l) => l.slice(4).trim()).find((n) => !opciones.some((o) => o.nombre === n))
  if (sinTexto) return `A la opción «${sinTexto}» le falta su línea «- texto: ...».`
  // Dentro de una opción solo valen «- texto:» y «- estado:»; otra línea (p. ej. el texto seguido con Enter) no saldría en el papel y se perdería sin aviso.
  const primera = texto.split('\n').findIndex((l) => l.startsWith('### '))
  const suelta = primera < 0 ? null : texto.split('\n').slice(primera).find((l) => l.trim() && !/^(#{1,3} |- (texto|estado): )/.test(l))
  if (suelta) return `La línea «${suelta.trim().slice(0, 60)}» no saldría en el papel: el texto de cada opción va en una sola línea, después de «- texto: ».`
  if (opciones.length === 0) return 'Debe quedar al menos una opción: una línea «### Nombre» seguida de «- texto: ...».'
  for (const o of opciones) {
    const mensaje = malo(marcadores(o.texto), marcadoresDe(o.nombre))
    if (mensaje) return `En la opción «${o.nombre}»: ${mensaje}`
  }
  return null
}

/**
 * Lo que se revisa al guardar un documento del editor (null si está bien). Por qué: lo guardado es lo que sale en el papel del paciente. Un documento sin nada que imprimir
 * no saldría, un marcador mal escrito (o partido por el formato) saldría como línea en blanco, y uno demasiado largo no cabe en la base.
 */
export function revisarDocumento(texto: string): string | null {
  const doc = leerDocumento(texto)
  if (!tieneContenido(doc)) return 'El documento necesita contenido: escriba algo que salga en el papel antes de guardar.'
  if (serializar(doc).length > MAX_DOCUMENTO) return 'El documento es demasiado largo. Divídalo en dos documentos.'
  const suelta = llaveSuelta(doc)
  if (suelta) return `Hay llaves dobles que no forman un marcador: «${suelta}». Se escriben juntas y sin espacios, como {{paciente_nombre}}.`
  const raro = marcadoresUsados(doc).find((m) => !(MARCADORES_ANEXO as readonly string[]).includes(m))
  if (raro) return `El marcador {{${raro}}} no existe. Los que sirven aquí son: ${MARCADORES_ANEXO.map((m) => `{{${m}}}`).join(', ')}.`
  return null
}
