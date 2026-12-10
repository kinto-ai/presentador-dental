// El documento con formato (editor visual de Documentos): el árbol JSON de Tiptap/ProseMirror guardado como texto en la misma columna donde antes iba el markdown.
// Nada de HTML: ni se guarda ni se muestra. Pantalla (VistaDocumento) y PDF (Presupuesto) recorren este árbol con una LISTA CERRADA de nodos, marcas y atributos;
// lo que no esté en la lista se ignora, así que un texto guardado no puede traer código que corra (un enlace, un `javascript:`, una imagen de otra dirección).
// Este archivo no importa nada de Tiptap ni de React: se prueba con node y entra en la app sin bajar el editor.
import { bloques, partes, sinMarcas } from './markdown.ts'

// ── Tipos ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Marca = { type: string; attrs?: Record<string, unknown> }
export type Nodo = { type: string; attrs?: Record<string, unknown>; content?: Nodo[]; marks?: Marca[]; text?: string }
/** El documento guardado. `borrador` es el interruptor del documento: mientras esté prendido, un plan que lo lleve no se puede enviar. */
export type Documento = { type: 'doc'; content: Nodo[]; borrador?: boolean }

/** Una línea para llenar a mano: lo que sale donde falta un dato (nunca se imprime el marcador). */
export const EN_BLANCO = '________________'

// ── Listas cerradas ────────────────────────────────────────────────────────────────────────────────────────────────────
/** Tamaños de letra: nombre guardado → cuántas veces la letra normal. "Normal" no se guarda (es no poner marca). */
export const TAMANOS = { pequeno: 0.85, mediano: 1.25, grande: 1.6, enorme: 2.2 } as const
export type Tamano = keyof typeof TAMANOS
export const ALINEACIONES = ['left', 'center', 'right', 'justify'] as const
export const MAX_SANGRIA = 4
export const ANCHOS_IMAGEN = [25, 50, 75, 100] as const
/** Una imagen del documento vive en el almacenamiento de la clínica: {clínica}/documentos/{id}.png|jpg. Nunca una dirección externa ni un `data:`. */
export const RUTA_IMAGEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/documentos\/[A-Za-z0-9._-]{1,80}\.(?:png|jpe?g)$/
export const esColorHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c)

const MAX_NODOS = 20_000
const MAX_PROFUNDIDAD = 24 // alcanza para 8 niveles de listas dentro de una celda; el editor no deja sangrar más hondo (EditorVisual, MAX_NIVELES_LISTA)
const MAX_TEXTO = 50_000
/** Lo más largo que puede ser el documento guardado (la base lo exige igual, migración 0039). */
export const MAX_DOCUMENTO = 200_000

/** Qué puede ir dentro de qué. Un hijo que no esté aquí se ignora (con todo lo que traiga). */
const BLOQUES = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'horizontalRule', 'table', 'image', 'notaInterna', 'aviso']
const HIJOS: Record<string, readonly string[]> = {
  doc: BLOQUES,
  paragraph: ['text', 'hardBreak'], heading: ['text', 'hardBreak'], aviso: ['text', 'hardBreak'],
  bulletList: ['listItem'], orderedList: ['listItem'],
  listItem: ['paragraph', 'bulletList', 'orderedList'],
  blockquote: ['paragraph', 'bulletList', 'orderedList'],
  notaInterna: ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote'],
  table: ['tableRow'], tableRow: ['tableCell', 'tableHeader'],
  tableCell: ['paragraph', 'heading', 'bulletList', 'orderedList', 'image'], tableHeader: ['paragraph', 'heading', 'bulletList', 'orderedList', 'image'],
}
const HOJAS = ['horizontalRule', 'image', 'hardBreak']

const entero = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null)

function limpiarMarca(m: unknown): Marca | null {
  if (!m || typeof m !== 'object') return null
  const { type, attrs } = m as Marca
  const a = (attrs ?? {}) as Record<string, unknown>
  switch (type) {
    case 'bold': case 'italic': case 'underline': case 'strike': return { type }
    case 'textStyle': {
      const color = esColorHex(a.color) ? a.color.toUpperCase() : null
      const tamano = typeof a.tamano === 'string' && Object.hasOwn(TAMANOS, a.tamano) ? a.tamano : null
      if (!color && !tamano) return null
      return { type, attrs: { ...(color ? { color } : {}), ...(tamano ? { tamano } : {}) } }
    }
    case 'highlight': return esColorHex(a.color) ? { type, attrs: { color: a.color.toUpperCase() } } : null
    default: return null // un enlace, código o lo que sea: no se imprime ni se muestra
  }
}

function limpiarAtributos(tipo: string, a: Record<string, unknown>, clinicaId?: string): Record<string, unknown> | null {
  const sal: Record<string, unknown> = {}
  if (tipo === 'paragraph' || tipo === 'heading') {
    if (typeof a.textAlign === 'string' && (ALINEACIONES as readonly string[]).includes(a.textAlign) && a.textAlign !== 'left') sal.textAlign = a.textAlign
    const s = entero(a.sangria, 1, MAX_SANGRIA)
    if (s) sal.sangria = s
  }
  if (tipo === 'heading') sal.level = entero(a.level, 1, 3) ?? 2
  if (tipo === 'orderedList') { const s = entero(a.start, 0, 999); if (s !== null && s !== 1) sal.start = s } // desde 0: un texto de antes puede empezar «0.»
  if (tipo === 'tableCell' || tipo === 'tableHeader') {
    const c = entero(a.colspan, 2, 12); if (c) sal.colspan = c
    const r = entero(a.rowspan, 2, 12); if (r) sal.rowspan = r
  }
  if (tipo === 'image') {
    if (typeof a.ruta !== 'string' || !RUTA_IMAGEN.test(a.ruta)) return null // sin una ruta del almacenamiento, la imagen no existe
    // Con la clínica propia a la vista, una ruta de otra clínica no vale (el almacenamiento ya lo impide; así el documento no falla al armarse).
    if (clinicaId && !a.ruta.startsWith(`${clinicaId}/`)) return null
    sal.ruta = a.ruta
    if (typeof a.alt === 'string' && a.alt.trim()) sal.alt = a.alt.trim().slice(0, 200)
    if ((ANCHOS_IMAGEN as readonly number[]).includes(a.ancho as number) && a.ancho !== 100) sal.ancho = a.ancho
  }
  return sal
}

const sinControl = (t: string) => t.replace(/[\u0000-\u001f\u007f]/g, ' ')
const mismasMarcas = (a?: Marca[], b?: Marca[]) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/**
 * El árbol limpio: solo nodos, marcas y atributos de las listas cerradas, en una forma canónica (sin atributos vacíos, marcas en orden, textos vecinos con las mismas
 * marcas unidos). Dos documentos que se ven igual quedan idénticos, y eso es lo que sirve para saber si algo cambió. Lo desconocido se ignora.
 */
export function limpiarDocumento(entrada: unknown, clinicaId?: string): Documento {
  let cuenta = 0
  const nodo = (n: unknown, padre: string, profundidad: number): Nodo | null => {
    if (!n || typeof n !== 'object' || profundidad > MAX_PROFUNDIDAD || ++cuenta > MAX_NODOS) return null
    const { type, attrs, content, marks, text } = n as Nodo
    if (typeof type !== 'string' || !Object.hasOwn(HIJOS, padre) || !HIJOS[padre].includes(type)) return null
    if (type === 'text') {
      if (typeof text !== 'string') return null
      const t = sinControl(text).slice(0, MAX_TEXTO)
      if (!t) return null
      const ms = (Array.isArray(marks) ? marks : []).map(limpiarMarca).filter((x): x is Marca => !!x)
        .filter((m, i, todas) => todas.findIndex((o) => o.type === m.type) === i).sort((a, b) => a.type.localeCompare(b.type))
      return { type, ...(ms.length ? { marks: ms } : {}), text: t }
    }
    if (HOJAS.includes(type) && type !== 'image') return { type }
    const at = limpiarAtributos(type, (attrs && typeof attrs === 'object' ? attrs : {}) as Record<string, unknown>, clinicaId)
    if (at === null) return null
    const hijos = (Array.isArray(content) ? content : []).map((h) => nodo(h, type, profundidad + 1)).filter((x): x is Nodo => !!x)
    const unidos: Nodo[] = []
    for (const h of hijos) {
      const ultimo = unidos[unidos.length - 1]
      if (h.type === 'text' && ultimo?.type === 'text' && mismasMarcas(ultimo.marks, h.marks)) unidos[unidos.length - 1] = { ...ultimo, text: ultimo.text! + h.text! }
      else unidos.push(h)
    }
    if (type === 'image') return { type, attrs: at }
    // Un contenedor sin hijos no existe (una lista sin ítems, una tabla sin filas); un párrafo vacío sí: es una línea en blanco.
    const vacioValido = ['paragraph', 'heading', 'aviso'].includes(type)
    const necesitaHijos = !vacioValido
    if (necesitaHijos && unidos.length === 0 && type !== 'horizontalRule') return null
    const ordenado: Nodo = { type, ...(Object.keys(at).length ? { attrs: at } : {}), ...(unidos.length ? { content: unidos } : {}) }
    return ordenado
  }
  const raiz = (entrada && typeof entrada === 'object' ? entrada : {}) as { content?: unknown; borrador?: unknown }
  const hijos = (Array.isArray(raiz.content) ? raiz.content : []).map((h) => nodo(h, 'doc', 1)).filter((x): x is Nodo => !!x)
  // Los párrafos vacíos del final no cuentan: el editor agrega uno solo después de una lista, tabla, imagen o título (para poder seguir escribiendo), y abrir un documento
  // y tocarlo no puede marcarlo «con cambios». Tampoco se imprimen.
  while (hijos.length > 1 && hijos[hijos.length - 1].type === 'paragraph' && !hijos[hijos.length - 1].content) hijos.pop()
  return { type: 'doc', content: hijos.length ? hijos : [{ type: 'paragraph' }], ...(raiz.borrador === true ? { borrador: true } : {}) }
}

/** El texto tal como se guarda: el JSON del árbol limpio (con el interruptor de borrador si está prendido). */
export const serializar = (d: Documento) => JSON.stringify(limpiarDocumento(d))

// ── Texto ↔ árbol ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** ¿Este texto guardado es un documento del editor (JSON) y no markdown de antes? */
export function esDocumentoGuardado(texto: string): boolean {
  const t = texto.trimStart()
  if (!t.startsWith('{')) return false
  try { const j = JSON.parse(t) as { type?: unknown; content?: unknown }; return j?.type === 'doc' && Array.isArray(j.content) } catch { return false }
}

const BORRADOR = /borrador|revisi[oó]n del dr/i

const lineaEnNodos = (linea: string): Nodo[] => partes(linea).filter((p) => p.t).map((p): Nodo => ({ type: 'text', ...(p.negrita ? { marks: [{ type: 'bold' }] } : p.cursiva ? { marks: [{ type: 'italic' }] } : {}), text: p.t }))
const lineasEnNodos = (texto: string): Nodo[] => texto.split('\n').flatMap((l, k) => [...(k > 0 ? [{ type: 'hardBreak' } as Nodo] : []), ...lineaEnNodos(l)])
const parrafo = (texto: string): Nodo => ({ type: 'paragraph', content: lineasEnNodos(texto) })

/** Los bloques de un markdown (documento/markdown.ts) como nodos: los mismos que dibujaba el PDF, ahora como árbol. */
function bloquesEnNodos(md: string): Nodo[] {
  const sal: Nodo[] = []
  for (const b of bloques(md)) {
    const ultimo = sal[sal.length - 1]
    if (b.tipo === 'h1' || b.tipo === 'h2') sal.push({ type: 'heading', attrs: { level: b.tipo === 'h1' ? 1 : 2 }, content: [{ type: 'text', text: sinMarcas(b.texto) }] })
    else if (b.tipo === 'nota') sal.push({ type: 'aviso', content: lineasEnNodos(b.texto) })
    else if (b.tipo === 'li') {
      const item: Nodo = { type: 'listItem', content: [parrafo(b.texto)] }
      if (ultimo?.type === 'bulletList') ultimo.content!.push(item); else sal.push({ type: 'bulletList', content: [item] })
    } else if (b.tipo === 'ol') {
      const item: Nodo = { type: 'listItem', content: [parrafo(b.texto)] }
      // El número se imprimía tal como estaba escrito («1. 1. 1.», «1. 3.»): se une a la lista anterior solo si sigue la secuencia; si no, abre otra lista con su propio inicio.
      const siguiente = ultimo?.type === 'orderedList' ? ((ultimo.attrs?.start as number | undefined) ?? 1) + ultimo.content!.length : -1
      if (ultimo?.type === 'orderedList' && b.numero === siguiente) ultimo.content!.push(item); else sal.push({ type: 'orderedList', attrs: { start: b.numero ?? 1 }, content: [item] })
    } else sal.push(parrafo(b.texto))
  }
  return sal
}

/**
 * Un markdown de antes (los documentos que ya existen y los textos de fábrica) como documento con formato. Es una conversión al leer: no cambia lo guardado hasta que
 * el doctor guarda desde el editor. Mismas reglas que armarAnexo de siempre: arriba de una línea `---` van las notas para el doctor (no salen, salvo el aviso que
 * empieza con "> ", que sale primero); sin esa línea sale todo.
 */
export function markdownADocumento(md: string): Documento {
  const trozos = md.split(/^---$/m).map((t) => t.trim())
  let contenido: Nodo[]
  if (trozos.length < 2) contenido = bloquesEnNodos(trozos[0])
  else {
    const notas = trozos[0].split('\n')
    const iAviso = notas.findIndex((l) => l.startsWith('> '))
    const aviso = iAviso < 0 ? [] : bloquesEnNodos(notas[iAviso])
    const resto = notas.filter((_, i) => i !== iAviso).join('\n')
    const cuerpo = bloquesEnNodos(trozos.slice(1).join('\n---\n'))
    // La nota se convierte con las mismas reglas de bloque pero nunca imprime: va en su recuadro "Nota interna".
    const interna = bloquesEnNodos(resto).filter((n) => ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote'].includes(n.type) || n.type === 'aviso')
      .map((n) => (n.type === 'aviso' ? { ...n, type: 'paragraph' } : n))
    contenido = [...aviso, ...(interna.length ? [{ type: 'notaInterna', content: interna } as Nodo] : []), ...cuerpo]
  }
  const doc = limpiarDocumento({ type: 'doc', content: contenido })
  // El interruptor arranca prendido si el texto que saldría impreso todavía dice borrador: así un documento de antes sigue frenando el envío.
  return BORRADOR.test(textoPlano(imprimible(doc.content))) ? { ...doc, borrador: true } : doc
}

/** El documento tal como se guardó: JSON del editor o, si es de antes, el markdown convertido. */
export function leerDocumento(texto: string, clinicaId?: string): Documento {
  if (esDocumentoGuardado(texto)) return limpiarDocumento(JSON.parse(texto), clinicaId)
  return markdownADocumento(texto)
}

/** Lo que sale en el papel: sin las notas internas, y sin párrafos vacíos al principio ni al final (no dejan una hoja en blanco). */
export function imprimible(nodos: Nodo[]): Nodo[] {
  const sinNotas = nodos.filter((n) => n.type !== 'notaInterna')
  const vacio = (n: Nodo) => n.type === 'paragraph' && !(n.content ?? []).length
  let a = 0
  let b = sinNotas.length
  while (a < b && vacio(sinNotas[a])) a++
  while (b > a && vacio(sinNotas[b - 1])) b--
  return sinNotas.slice(a, b)
}

/** El texto de los nodos, un renglón por bloque y por salto de línea. Sirve para buscar, para comparar y para saber si dice "borrador". */
export function textoPlano(nodos: Nodo[]): string {
  const bloque = (n: Nodo): string => {
    if (n.type === 'text') return n.text ?? ''
    if (n.type === 'hardBreak') return '\n'
    if (n.type === 'image') return typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''
    const hijos = n.content ?? []
    if (['paragraph', 'heading', 'aviso'].includes(n.type)) return hijos.map(bloque).join('')
    if (n.type === 'tableRow') return hijos.map(bloque).join('\t')
    return hijos.map(bloque).join('\n')
  }
  return nodos.map(bloque).join('\n')
}

/** ¿Hay algo que se imprima? Texto (fuera de las notas internas), una imagen o una línea. Un documento solo de notas no saldría. */
export function tieneContenido(d: Documento): boolean {
  const alguno = (nodos: Nodo[]): boolean => nodos.some((n) => (n.type === 'text' ? !!n.text?.trim() : n.type === 'image' || n.type === 'horizontalRule' || (n.content ? alguno(n.content) : false)))
  return alguno(imprimible(d.content))
}

// ── Reglas que viven en el texto (líneas que se quitan solas, marcadores) ─────────────────────────────────────────────────
const TEXTO_BLOQUE = ['paragraph', 'heading', 'aviso']

/**
 * Quita del documento las líneas que cumplan `quitar` (una "línea" es lo que queda entre dos saltos de línea de un párrafo). Un bloque que se queda sin líneas desaparece,
 * y también el ítem, la lista o la cita que se quede vacía: nunca un renglón en blanco ni una viñeta sola.
 */
export function quitarLineas(nodos: Nodo[], quitar: (linea: string, nodos: Nodo[], suelto: boolean) => boolean): Nodo[] {
  // `suelto`: la línea es de un párrafo que cuelga directo del documento (no de una viñeta, un título, un aviso, una cita ni una tabla).
  const recorrer = (n: Nodo, suelto = false): Nodo | null => {
    if (TEXTO_BLOQUE.includes(n.type)) {
      const lineas: Nodo[][] = [[]]
      for (const h of n.content ?? []) { if (h.type === 'hardBreak') lineas.push([]); else lineas[lineas.length - 1].push(h) }
      if (lineas.every((l) => l.length === 0)) return n // un párrafo vacío es una línea en blanco que puso quien escribió: no es "una línea que se quita"
      const quedan = lineas.filter((l) => !quitar(textoPlano(l), l, suelto && n.type === 'paragraph'))
      if (quedan.length === 0) return null
      if (quedan.length === lineas.length) return n
      return { ...n, content: quedan.flatMap((l, k) => [...(k > 0 ? [{ type: 'hardBreak' } as Nodo] : []), ...l]) }
    }
    if (!n.content) return n
    const hijos = n.content.map((h) => recorrer(h)).filter((x): x is Nodo => !!x)
    if (hijos.length === n.content.length) return n
    if (hijos.length === 0) return ['tableCell', 'tableHeader'].includes(n.type) ? { ...n, content: [{ type: 'paragraph' }] } : null
    return { ...n, content: hijos }
  }
  return nodos.map((n) => recorrer(n, true)).filter((x): x is Nodo => !!x)
}

/** Cambia cada {{marcador}} por su valor en todos los textos. Un marcador partido entre dos trozos con formato distinto (**{{pa**ciente}}) se llena igual, con el formato de su primera letra. */
export function llenarNodos(nodos: Nodo[], valor: (clave: string) => string): Nodo[] {
  const recorrer = (n: Nodo): Nodo => {
    if (!n.content) return n
    const sal: Nodo[] = []
    let corrida: Nodo[] = []
    const cerrar = () => { if (corrida.length) sal.push(...llenarCorrida(corrida, valor)); corrida = [] }
    for (const h of n.content) { if (h.type === 'text') corrida.push(h); else { cerrar(); sal.push(recorrer(h)) } }
    cerrar()
    return { ...n, content: sal }
  }
  return nodos.map(recorrer)
}

function llenarCorrida(corrida: Nodo[], valor: (clave: string) => string): Nodo[] {
  const letras = corrida.flatMap((t) => [...t.text!].map((c) => ({ c, marks: t.marks })))
  const completo = letras.map((l) => l.c).join('')
  if (!/\{\{\w+\}\}/.test(completo)) return corrida
  const sal: { c: string; marks?: Marca[] }[] = []
  // `letras` va por caracteres de Unicode y los índices de la expresión por unidades UTF-16: se avanza con el mismo conteo.
  const unidades = letras.map((l) => l.c.length)
  const pos = (u: number) => { let acc = 0; let i = 0; while (i < unidades.length && acc < u) acc += unidades[i++]; return i }
  let ultimo = 0
  for (const m of completo.matchAll(/\{\{(\w+)\}\}/g)) {
    const desde = pos(m.index!)
    const hasta = pos(m.index! + m[0].length)
    sal.push(...letras.slice(ultimo, desde))
    for (const c of [...valor(m[1])]) sal.push({ c, marks: letras[desde].marks })
    ultimo = hasta
  }
  sal.push(...letras.slice(ultimo))
  const nodos: Nodo[] = []
  for (const l of sal) {
    const u = nodos[nodos.length - 1]
    if (u && mismasMarcas(u.marks, l.marks)) u.text += l.c
    else nodos.push({ type: 'text', ...(l.marks ? { marks: l.marks } : {}), text: l.c })
  }
  return nodos
}

/** Los marcadores {{...}} que usa el documento, por bloque de texto (así se encuentran también los partidos por el formato). */
export function marcadoresUsados(d: Documento): string[] {
  const sal: string[] = []
  const ir = (nodos: Nodo[]) => {
    for (const n of nodos) {
      if (TEXTO_BLOQUE.includes(n.type)) { for (const l of textoPlano([n]).split('\n')) sal.push(...[...l.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1])) }
      else if (n.content) ir(n.content)
    }
  }
  ir(d.content)
  return sal
}

/** Llaves dobles que no forman un marcador ({{ nombre }} o {{nombre}), con su contorno; null si no hay. */
export function llaveSuelta(d: Documento): string | null {
  for (const n of textosDeBloque(d.content)) {
    const m = n.replace(/\{\{\w+\}\}/g, '').match(/.{0,20}(\{\{|\}\}).{0,20}/)
    if (m) return m[0].trim()
  }
  return null
}
function textosDeBloque(nodos: Nodo[]): string[] {
  return nodos.flatMap((n) => (TEXTO_BLOQUE.includes(n.type) ? textoPlano([n]).split('\n') : n.content ? textosDeBloque(n.content) : []))
}

/** Las imágenes del documento (rutas del almacenamiento), sin repetir. */
export function rutasDeImagenes(nodos: Nodo[]): string[] {
  const sal = new Set<string>()
  const ir = (ns: Nodo[]) => { for (const n of ns) { if (n.type === 'image' && typeof n.attrs?.ruta === 'string') sal.add(n.attrs.ruta); if (n.content) ir(n.content) } }
  ir(nodos)
  return [...sal]
}

/** Lo que un documento dice y trae, para comparar: el texto (sin líneas vacías) y cuántas imágenes, tablas y líneas tiene. */
function huella(nodos: Nodo[]): string {
  const cuenta = (ns: Nodo[], tipo: string): number => ns.reduce((t, n) => t + (n.type === tipo ? 1 : 0) + (Array.isArray(n.content) ? cuenta(n.content, tipo) : 0), 0)
  const texto = textoPlano(nodos).split('\n').filter((l) => l.trim()).join('\n')
  return `${texto}|${['image', 'table', 'horizontalRule', 'listItem'].map((t) => cuenta(nodos, t)).join(',')}`
}

/**
 * Red general: ¿el editor tiene algo que el documento limpio tira al guardar? Compara lo que el editor entrega con lo que queda después de limpiar. Si difiere (una cita dentro de
 * una celda, una imagen con ruta ajena, un texto enorme), quien escribe se entera en vez de perderlo en silencio.
 */
export function contenidoPerdido(crudo: unknown, limpio: Documento): boolean {
  const c = (crudo && typeof crudo === 'object' && Array.isArray((crudo as { content?: unknown }).content) ? (crudo as { content: Nodo[] }).content : []) as Nodo[]
  return huella(c) !== huella(limpio.content)
}

/** Un color de la forma #RGB, #RRGGBB o rgb(r, g, b) (lo que trae un texto pegado de Word) como #RRGGBB en mayúsculas; null si no es ninguno. */
export function colorAHex(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const v = valor.trim()
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase()
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${[...v.slice(1)].map((x) => x + x).join('')}`.toUpperCase()
  const m = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.exec(v)
  if (!m || [m[1], m[2], m[3]].some((x) => Number(x) > 255)) return null
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}
