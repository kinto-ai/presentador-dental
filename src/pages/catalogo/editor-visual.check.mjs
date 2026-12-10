// El editor visual de Documentos (Etapa 3). Por qué importa: el editor es el único que escribe el documento, y lo que guarda lo lee después el PDF. Si el esquema de Tiptap
// rechazara algo que el árbol guarda (o guardara algo que la lista cerrada tira), un documento se cambiaría solo al abrirlo y guardarlo. Sin DOM: se prueba el esquema.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'

let vite
let extensiones
let getSchema
let Nodo
let arbol
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ extensionesDelEditor: extensiones } = await vite.ssrLoadModule('/src/pages/catalogo/extensionesEditor.ts'))
  ;({ getSchema } = await vite.ssrLoadModule('@tiptap/core'))
  ;({ Node: Nodo } = await vite.ssrLoadModule('@tiptap/pm/model'))
  arbol = await vite.ssrLoadModule('/src/documento/arbol.ts')
})
after(async () => { await vite?.close() })

const fab = (f) => readFileSync(new URL(`../../../contenido/${f}.md`, import.meta.url), 'utf8')
const CLAVES = ['consentimiento-ortodoncia', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento']
const t = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...c) => ({ type: 'paragraph', content: c })

/** El documento pasado por el esquema del editor y de vuelta, ya limpio (lo que el editor emite al guardar). */
function ida_y_vuelta(doc) {
  const esquema = getSchema(extensiones)
  const nodo = Nodo.fromJSON(esquema, { type: 'doc', content: doc.content })
  nodo.check() // lanza si el esquema del editor no acepta algo del documento
  return arbol.limpiarDocumento({ ...nodo.toJSON(), ...(doc.borrador ? { borrador: true } : {}) })
}

test('los documentos de fábrica convertidos entran al editor y salen idénticos: abrirlos y guardarlos sin tocar nada no los cambia', () => {
  for (const clave of CLAVES) {
    const doc = arbol.leerDocumento(fab(clave))
    assert.equal(arbol.serializar(ida_y_vuelta(doc)), arbol.serializar(doc), clave)
  }
})

test('todo el formato que ofrece la barra pasa por el esquema del editor y vuelve igual: negrita, cursiva, subrayado, tachado, color, resaltado, tamaño, alineación, sangría, listas, cita, tabla, línea, nota interna', () => {
  const doc = { type: 'doc', borrador: true, content: [
    { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [t('Título')] },
    p(t('a', [{ type: 'bold' }]), t('b', [{ type: 'italic' }]), t('c', [{ type: 'underline' }]), t('d', [{ type: 'strike' }]), t('e', [{ type: 'textStyle', attrs: { color: '#C0392B', tamano: 'grande' } }]), t('f', [{ type: 'highlight', attrs: { color: '#FFF3A0' } }])),
    { type: 'paragraph', attrs: { textAlign: 'right', sangria: 2 }, content: [t('x'), { type: 'hardBreak' }, t('y')] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('uno')), { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p(t('anidado'))] }] }] }] },
    { type: 'blockquote', content: [p(t('cita'))] },
    { type: 'horizontalRule' },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('A'))] }, { type: 'tableCell', content: [p(t('B'))] }] }] },
    { type: 'notaInterna', content: [p(t('interna'))] },
    { type: 'aviso', content: [t('Aviso')] },
    { type: 'image', attrs: { ruta: `11111111-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png`, ancho: 50, alt: 'Foto' } },
  ] }
  const limpio = arbol.limpiarDocumento(doc)
  assert.equal(arbol.serializar(ida_y_vuelta(limpio)), arbol.serializar(limpio))
})

test('la ruta de una imagen sobrevive al editor (es lo único que se guarda) y la dirección firmada de pantalla no se guarda', () => {
  const ruta = `11111111-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.jpg`
  const nodo = Nodo.fromJSON(getSchema(extensiones), { type: 'doc', content: [{ type: 'image', attrs: { src: 'https://x.supabase.co/firmada?token=abc', ruta, alt: '' } }] })
  const salida = arbol.limpiarDocumento(nodo.toJSON())
  assert.equal(salida.content[0].attrs.ruta, ruta)
  assert.ok(!JSON.stringify(salida).includes('supabase.co') && !JSON.stringify(salida).includes('token'))
})

test('el editor no tiene enlaces, código, subíndice ni tipo de letra: no hay con qué escribirlos', () => {
  const esquema = getSchema(extensiones)
  for (const marca of ['link', 'code', 'subscript', 'superscript']) assert.equal(esquema.marks[marca], undefined, marca)
  assert.equal(esquema.nodes.codeBlock, undefined)
})

// Seguridad: nunca HTML guardado puesto en la página
test('ningún archivo del editor, la vista previa ni el PDF pone HTML guardado en la página (dangerouslySetInnerHTML, innerHTML, eval)', () => {
  const archivos = ['pages/catalogo/EditorVisual.tsx', 'pages/catalogo/EditorFormato.tsx', 'pages/catalogo/VistaDocumento.tsx', 'pages/catalogo/Anexos.tsx', 'pages/catalogo/extensionesEditor.ts', 'documento/ArbolPdf.tsx', 'documento/arbol.ts']
  for (const a of archivos) {
    const fuente = readFileSync(new URL(`../../${a}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.ok(!/dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|\beval\(|new Function/.test(fuente), `${a} usa HTML crudo`)
  }
})

test('Tiptap solo se baja al abrir un documento: ningún archivo de la entrada de la app lo importa directo (EditorFormato lo carga con import diferido)', () => {
  const formato = readFileSync(new URL('./EditorFormato.tsx', import.meta.url), 'utf8')
  assert.match(formato, /lazy\(\(\) => import\('\.\/EditorVisual'\)\)/)
  assert.ok(!/@tiptap/.test(formato), 'EditorFormato no importa Tiptap')
  for (const a of ['Anexos.tsx', 'VistaDocumento.tsx']) assert.ok(!/@tiptap|extensionesEditor|EditorVisual/.test(readFileSync(new URL(`./${a}`, import.meta.url), 'utf8')), a)
})

test('la barra es accesible: role="toolbar" con nombre, cada botón con nombre y aria-pressed, de 44 px, con flechas para moverse y que se envuelve en vez de salirse de la pantalla (390 px)', () => {
  const f = readFileSync(new URL('./EditorVisual.tsx', import.meta.url), 'utf8')
  assert.match(f, /role="toolbar" aria-label="Formato del texto"/)
  assert.match(f, /aria-label=\{etiqueta\}/)
  assert.match(f, /aria-pressed=/)
  assert.match(f, /inline-flex h-11 min-w-11/)
  assert.match(f, /ArrowLeft/)
  assert.match(f, /flex flex-wrap gap-1\.5/)
  assert.match(f, /prefers-reduced-motion/)
})

// ── Arreglos de revisión ─────────────────────────────────────────────────────────────────────────────────────────────────
const RUTA = `11111111-2222-4333-8444-555555555555/documentos/${'a'.repeat(8)}-0000-4000-8000-000000000000.png`
const acepta = (content) => { try { Nodo.fromJSON(getSchema(extensiones), { type: 'doc', content }).check(); return true } catch { return false } }
const t2 = (text) => ({ type: 'text', text })
const p2 = (x) => ({ type: 'paragraph', content: [t2(x)] })

test('el esquema del editor es el de la lista cerrada: no deja escribir una cita, una línea o una tabla dentro de una celda, ni un título, una imagen o una tabla dentro de una viñeta, ni un título o una imagen dentro de una cita', () => {
  const celda = (c) => ({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: c }] }] })
  assert.equal(acepta([celda([p2('ok')])]), true)
  assert.equal(acepta([celda([{ type: 'blockquote', content: [p2('x')] }])]), false, 'cita en celda')
  assert.equal(acepta([celda([{ type: 'horizontalRule' }])]), false, 'línea en celda')
  assert.equal(acepta([celda([celda([p2('x')])])]), false, 'tabla en celda')
  const viñeta = (c) => ({ type: 'bulletList', content: [{ type: 'listItem', content: c }] })
  assert.equal(acepta([viñeta([p2('ok')])]), true)
  assert.equal(acepta([viñeta([p2('a'), viñeta([p2('b')])])]), true, 'sublista')
  assert.equal(acepta([viñeta([{ type: 'heading', attrs: { level: 1 }, content: [t2('x')] }])]), false, 'título en viñeta')
  assert.equal(acepta([viñeta([p2('a'), { type: 'image', attrs: { ruta: RUTA } }])]), false, 'imagen en viñeta')
  assert.equal(acepta([viñeta([p2('a'), celda([p2('x')])])]), false, 'tabla en viñeta')
  assert.equal(acepta([{ type: 'blockquote', content: [p2('ok')] }]), true)
  assert.equal(acepta([{ type: 'blockquote', content: [{ type: 'heading', attrs: { level: 1 }, content: [t2('x')] }] }]), false, 'título en cita')
  assert.equal(acepta([{ type: 'blockquote', content: [{ type: 'image', attrs: { ruta: RUTA } }] }]), false, 'imagen en cita')
})

test('una lista numerada que empieza en 0 pasa por el editor y vuelve igual', () => {
  const d = arbol.limpiarDocumento({ type: 'doc', content: [{ type: 'orderedList', attrs: { start: 0 }, content: [{ type: 'listItem', content: [p2('cero')] }] }] })
  assert.equal(arbol.serializar(ida_y_vuelta(d)), arbol.serializar(d))
  assert.equal(d.content[0].attrs.start, 0)
})

test('copiar y pegar una imagen conserva su ruta y su ancho (data-ruta y data-ancho), validados; una ruta falsa se descarta', () => {
  const imagen = extensiones.find((x) => x.name === 'image')
  const atributos = imagen.config.addAttributes.call({ parent: () => ({}) })
  const el = (o) => ({ getAttribute: (n) => o[n] ?? null })
  assert.equal(atributos.ruta.parseHTML(el({ 'data-ruta': RUTA })), RUTA)
  assert.equal(atributos.ruta.parseHTML(el({ 'data-ruta': 'https://malo.test/x.png' })), null)
  assert.equal(atributos.ruta.parseHTML(el({ 'data-ruta': 'javascript:alert(1)' })), null)
  assert.equal(atributos.ancho.parseHTML(el({ 'data-ancho': '50' })), 50)
  assert.equal(atributos.ancho.parseHTML(el({ 'data-ancho': '33' })), null)
  const html = imagen.config.renderHTML.call({ options: {} }, { HTMLAttributes: { src: 'x' }, node: { attrs: { ruta: RUTA, ancho: 50 } } })
  assert.equal(html[1]['data-ruta'], RUTA)
  assert.equal(html[1]['data-ancho'], '50')
})

test('los colores pegados de Word como rgb(...) se pasan a hexadecimal en el editor; uno que no es color se descarta', () => {
  const letra = extensiones.find((x) => x.name === 'letra').config.addGlobalAttributes.call({})[0].attributes.color
  assert.equal(letra.parseHTML({ style: { color: 'rgb(192, 57, 43)' } }), '#C0392B')
  assert.equal(letra.parseHTML({ style: { color: 'red' } }), null)
  const resalta = extensiones.find((x) => x.name === 'highlight').config.addAttributes.call({}).color
  assert.equal(resalta.parseHTML({ getAttribute: () => null, style: { backgroundColor: 'rgb(255, 243, 160)' } }), '#FFF3A0')
})

test('la imagen se reduce al subirla: lado mayor de 1.600 px, sin agrandar, proporción conservada; el PNG sigue PNG y lo demás sale JPEG', async () => {
  const { medidasReducidas, tipoDeSalida } = await import('../../lib/imagenesDocumento.ts')
  assert.deepEqual(medidasReducidas(4000, 3000), { ancho: 1600, alto: 1200 })
  assert.deepEqual(medidasReducidas(3000, 4000), { ancho: 1200, alto: 1600 })
  assert.deepEqual(medidasReducidas(800, 600), { ancho: 800, alto: 600 })
  assert.equal(tipoDeSalida('image/png'), 'image/png')
  assert.equal(tipoDeSalida('image/jpeg'), 'image/jpeg')
  assert.equal(tipoDeSalida('image/webp'), 'image/jpeg')
})
