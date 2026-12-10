// El PDF de un documento con formato (Etapa 2 del editor). Por qué importa: es lo que firma el paciente. Si un documento de antes (markdown) cambiara al pasar al formato
// nuevo, un plan sin enviar saldría distinto sin que nadie lo pida; si el formato del editor no se imprimiera, la clínica vería en pantalla algo y entregaría otra cosa.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { caso31, logoDePrueba } from './datos-de-prueba.mjs'
import { extractText, getDocumentProxy } from 'unpdf'
import { serializar } from './arbol.ts'
import { conImagenes, dimensionesDeImagen, problemaDeImagen, tamanoImagen } from './imagenes.ts'

let vite
let generarPdf
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
})
after(async () => { await vite?.close() })

const fab = (f) => readFileSync(new URL(`../../contenido/${f}.md`, import.meta.url), 'utf8')
const CLAVES = ['consentimiento-ortodoncia', 'opciones-pago', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento']
const antes = JSON.parse(readFileSync(new URL('./anexos-antes.json', import.meta.url), 'utf8'))
const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(datos) {
  const bytes = new Uint8Array(await (await generarPdf(datos)).arrayBuffer())
  const paginas = (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text.map(normal)
  return { paginas, crudo: Buffer.from(bytes).toString('latin1'), todo: paginas.join(' ') }
}
const anexosDeFabrica = (elegido) => CLAVES.map((c, i) => ({ id: `a${i}`, clave: c, titulo: c, texto: fab(c), elegido }))
const propio = (doc, extra = {}) => ({ id: 'p1', clave: null, titulo: 'Cuidados', texto: serializar(doc), elegido: true, ...extra })
const t = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...c) => ({ type: 'paragraph', content: c })

// revisión, "Editor de documentos": los documentos de antes siguen imprimiendo lo mismo
test('un documento de fábrica (markdown) imprime el mismo texto, hoja por hoja, que antes de existir el editor visual; adulto y menor', async () => {
  for (const [nombre, cambios] of [['adulto', {}], ['menor', { encargado: { nombre: 'Laura Rojas', cedula: '2-2222-3333' } }]]) {
    const base = (await leer(caso31({ ...cambios, anexos: anexosDeFabrica(false) }))).paginas
    const todo = (await leer(caso31({ ...cambios, anexos: anexosDeFabrica(true) }))).paginas
    const ahora = todo.slice(base.length)
    assert.equal(ahora.length, antes[nombre].length, `${nombre}: cambió el número de hojas de anexos`)
    ahora.forEach((pag, i) => assert.equal(pag, antes[nombre][i], `${nombre}: la hoja ${i + 1} de anexos cambió`))
  }
})

// revisión, "Editor de documentos": se imprimen título, negrita, cursiva, subrayado, color, resaltado, tamaño, alineación, viñetas, números, cita, línea y tabla sin bordes
test('el formato del editor sale en el papel: título, negrita, cursiva, subrayado, tachado, color, resaltado, tamaño, alineación, viñetas, números, sangría, cita, línea y tabla', async () => {
  const doc = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [t('Cuidados en casa')] },
    p(t('Texto en negrita ', [{ type: 'bold' }]), t('cursiva ', [{ type: 'italic' }]), t('subrayado ', [{ type: 'underline' }]), t('tachado ', [{ type: 'strike' }]),
      t('color ', [{ type: 'textStyle', attrs: { color: '#C0392B' } }]), t('resaltado ', [{ type: 'highlight', attrs: { color: '#FFF3A0' } }]), t('grande', [{ type: 'textStyle', attrs: { tamano: 'grande' } }])),
    { type: 'paragraph', attrs: { textAlign: 'center', sangria: 1 }, content: [t('Centrado con sangría')] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('primera viñeta'))] }, { type: 'listItem', content: [p(t('segunda viñeta'))] }] },
    { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('primer paso'))] }, { type: 'listItem', content: [p(t('segundo paso'))] }] },
    { type: 'blockquote', content: [p(t('Una cita importante'))] },
    { type: 'horizontalRule' },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('Celda A1'))] }, { type: 'tableCell', content: [p(t('Celda B1'))] }] }] },
    { type: 'notaInterna', content: [p(t('SECRETO-INTERNO'))] },
    p(t('Hola {{paciente_nombre}}')),
  ] }
  const { todo, paginas } = await leer(caso31({ anexos: [propio(doc)] }))
  for (const esperado of ['Cuidados en casa', 'Texto en negrita', 'Centrado con sangría', '• primera viñeta', '• segunda viñeta', '1. primer paso', '2. segundo paso', 'Una cita importante', 'Celda A1', 'Celda B1', 'Hola Íñigo Peña Muñoz']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.ok(!todo.includes('SECRETO-INTERNO'), 'una nota interna no se imprime')
  assert.ok(!/\{\{|\*\*|undefined|\[object/.test(todo), 'sin marcadores, asteriscos ni basura')
  assert.ok(paginas.at(-1).length > 20, 'la última hoja no queda en blanco')
})

test('un documento nuevo sin título propio lleva su nombre arriba, en la hoja del anexo; uno con título propio (nivel 1) no lo repite', async () => {
  const sinTitulo = await leer(caso31({ anexos: [propio({ type: 'doc', content: [p(t('Solo texto'))] })] }))
  assert.match(sinTitulo.paginas.at(-1).replace(/ /g, ''), /^ANEXOCuidadosSolotexto/)
  const conTitulo = await leer(caso31({ anexos: [propio({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [t('Mi título')] }, p(t('Texto'))] })] }))
  assert.ok(!/Cuidados/.test(conTitulo.paginas.at(-1)))
  assert.match(conTitulo.paginas.at(-1), /^Mi título Texto/)
})

// revisión, "Editor de documentos": la imagen sube a nuestro almacenamiento y sale en el PDF (en el sistema de referencia una dirección externa deja un recuadro vacío)
test('una imagen del almacenamiento sale en el PDF; sin su archivo traído o con una dirección externa no se dibuja nada, y nunca se pide una dirección de afuera', async () => {
  const ruta = `11111111-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png`
  const dato = logoDePrueba()
  const doc = { type: 'doc', content: [p(t('Antes de la imagen')), { type: 'image', attrs: { ruta } }, { type: 'image', attrs: { ruta: 'https://malo.test/x.png' } }, p(t('Después'))] }
  const con = await leer(caso31({ anexos: [propio(doc, { imagenes: { [ruta]: { dato, ancho: 380, alto: 112 } } })] }))
  const sinImagen = await leer(caso31({ anexos: [propio({ type: 'doc', content: [p(t('Antes de la imagen')), p(t('Después'))] })] }))
  assert.ok((con.crudo.match(/\/Subtype \/Image/g) ?? []).length > (sinImagen.crudo.match(/\/Subtype \/Image/g) ?? []).length, 'la imagen va incrustada')
  assert.ok(con.todo.includes('Después'))
  assert.ok(!con.crudo.includes('malo.test'), 'una dirección externa no entra al PDF')
})

test('una imagen muy alta se reduce para entrar en una página y no se estira ni se pasa del ancho de la hoja', () => {
  const grande = tamanoImagen({ ancho: 4000, alto: 6000 }, null, 516, 520)
  assert.ok(grande.alto <= 520 && grande.ancho <= 516)
  assert.ok(Math.abs(grande.ancho / grande.alto - 4000 / 6000) < 0.001, 'conserva la proporción')
  assert.deepEqual(tamanoImagen({ ancho: 100, alto: 50 }, null, 516, 520), { ancho: 75, alto: 37.5 }, 'una imagen chica no se agranda')
  assert.equal(tamanoImagen({ ancho: 1000, alto: 500 }, 50, 516, 520).ancho, 258, 'el 50 % es la mitad del ancho')
  assert.equal(tamanoImagen({ ancho: 1000, alto: 500 }, 33, 516, 520).ancho, 516 * 0.75 > 1000 ? 1000 : 516, 'un porcentaje fuera de la lista no cuenta')
})

test('las medidas de un PNG se leen de sus bytes; algo que no es PNG ni JPG se rechaza', () => {
  const png = Buffer.from(logoDePrueba().split(',')[1], 'base64')
  assert.deepEqual(dimensionesDeImagen(new Uint8Array(png)), { ancho: 380, alto: 112 })
  assert.equal(dimensionesDeImagen(new Uint8Array(Buffer.from('<svg></svg>'))), null)
  // un JPEG mínimo con su marca de tamaño (SOF0): 640 de ancho por 480 de alto
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9])
  assert.deepEqual(dimensionesDeImagen(jpeg), { ancho: 640, alto: 480 })
})

test('solo JPG o PNG y hasta 5 MB, con un mensaje claro en español si se pasa', () => {
  assert.equal(problemaDeImagen({ type: 'image/png', size: 1000 }), null)
  assert.equal(problemaDeImagen({ type: 'image/jpeg', size: 5 * 1024 * 1024 }), null)
  assert.match(problemaDeImagen({ type: 'image/svg+xml', size: 10 }), /JPG o PNG/)
  assert.match(problemaDeImagen({ type: 'image/webp', size: 10 }), /JPG o PNG/)
  assert.match(problemaDeImagen({ type: 'image/png', size: 6 * 1024 * 1024 }), /6,0 MB.*5 MB/)
})

test('conImagenes trae las imágenes de los documentos elegidos y salta lo demás: los que no van, los que ya las traen y los de antes', async () => {
  const ruta = `11111111-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png`
  const doc = { type: 'doc', content: [{ type: 'image', attrs: { ruta } }, p(t('x'))] }
  let pedidas = 0
  const traer = async () => { pedidas++; return { dato: 'd', ancho: 1, alto: 1 } }
  const ok = await conImagenes([propio(doc), { id: 'm', clave: 'garantias', titulo: 'G', texto: fab('garantias'), elegido: true }, propio(doc, { id: 'n', elegido: false }), propio(doc, { id: 'y', imagenes: {} })], traer)
  assert.deepEqual(Object.keys(ok[0].imagenes), [ruta])
  assert.equal(ok[1].imagenes, undefined, 'un documento de antes no tiene imágenes')
  assert.equal(ok[2].imagenes, undefined, 'uno que no va en el plan no baja nada')
  assert.equal(pedidas, 1, 'solo se pidió la del documento elegido')
})

// Por qué importa: una imagen rota de un documento que NO va en el plan no debe tumbar la vista previa ni el envío de todos los planes; una de un documento que SÍ va no puede salir
// como un hueco en un papel que firma el paciente.
test('generarPdf: un documento elegido con su imagen sale con imagen; uno NO elegido con imagen rota no rompe nada; uno elegido con imagen rota falla con un mensaje que lo nombra', async () => {
  const ruta = `11111111-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png`
  const doc = { type: 'doc', content: [p(t('Texto')), { type: 'image', attrs: { ruta } }] }
  const buena = await leer(caso31({ anexos: [propio(doc, { imagenes: { [ruta]: { dato: logoDePrueba(), ancho: 380, alto: 112 } } })] }))
  const base = await leer(caso31({ anexos: [propio({ type: 'doc', content: [p(t('Texto'))] })] }))
  assert.ok((buena.crudo.match(/\/Subtype \/Image/g) ?? []).length > (base.crudo.match(/\/Subtype \/Image/g) ?? []).length)
  const noVa = await leer(caso31({ anexos: [propio(doc, { elegido: false })] }))
  assert.ok(noVa.paginas.length >= 1, 'el documento sale sin ese anexo y sin intentar abrir su imagen')
  await assert.rejects(generarPdf(caso31({ anexos: [propio(doc, { titulo: 'Cuidados en casa' })] })), (e) => e.name === 'Error' && /No se pudo abrir una imagen de «Cuidados en casa»\. Ábralo en Documentos/.test(e.message))
})

// Por qué importa: un consentimiento que se corta al final de una hoja y no continúa en la siguiente se firmaría incompleto.
test('una cita, una celda de tabla y una viñeta de unas 1.500 palabras pasan de hoja y su ÚLTIMA palabra sale en el PDF', async () => {
  const largo = (marca) => Array.from({ length: 1500 }, (_, i) => `pal${i}`).join(' ') + ` ${marca}`
  const doc = { type: 'doc', content: [
    { type: 'blockquote', content: [p(t(largo('FINCITA')))] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t(largo('FINCELDA')))] }, { type: 'tableCell', content: [p(t('lado'))] }] }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p(t(largo('FINVINETA')))] }] },
    { type: 'aviso', content: [t(largo('FINAVISO'))] },
  ] }
  const { todo } = await leer(caso31({ anexos: [propio(doc)] }))
  for (const fin of ['FINCITA', 'FINCELDA', 'FINVINETA', 'FINAVISO']) assert.ok(todo.includes(fin), `${fin} no se imprimió: el bloque se cortó`)
})
