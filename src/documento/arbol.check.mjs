// El documento con formato (Etapa 1 del editor). Por qué importa: lo guardado es lo que sale en el papel del paciente y en la pantalla; si el árbol dejara pasar un enlace,
// una imagen de otra dirección o un color raro, un texto guardado podría hacer algo más que mostrarse, y si la conversión de los documentos de antes perdiera una línea,
// un consentimiento firmado cambiaría solo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { armarAnexo, armarDocumento, anexosConBorrador, revisarAnexo } from './anexos.ts'
import { colorAHex, contenidoPerdido, esDocumentoGuardado, leerDocumento, limpiarDocumento, markdownADocumento, serializar, textoPlano, tieneContenido, imprimible } from './arbol.ts'
import { bloques, sinMarcas } from './markdown.ts'
import { esBorradorDocumento, estaEditadoDocumento, hayCambios, problemaAlGuardar, puedeEliminarDocumento, buscarDocumentos } from '../lib/documentosFormato.ts'

const fab = (f) => readFileSync(new URL(`../../contenido/${f}.md`, import.meta.url), 'utf8')
const CLAVES = ['consentimiento-ortodoncia', 'opciones-pago', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento']
const doc = (...content) => ({ type: 'doc', content })
const p = (t, marks) => ({ type: 'paragraph', content: [{ type: 'text', text: t, ...(marks ? { marks } : {}) }] })
const CLINICA = '11111111-2222-4333-8444-555555555555'
const DATOS = { clinica_nombre: 'Clínica X', clinica_direccion: 'San José', clinica_telefonos: '2556-0000', clinica_correo: 'a@b.test', paciente_nombre: 'Ana Mora', paciente_cedula: '1-1', fecha: '2 de noviembre', tratamiento_nombre: 'Brackets', monto_total: '₡100', fecha_vencimiento: '1 de enero', profesional_nombre: 'Dr. X', profesional_codigo: '1' }

/** Lo que dibujaba el PDF de antes (bloques de markdown ya armados) como lista comparable con la del árbol: tipo + líneas sin marcas. */
const antes = (md, datos, enc) => bloques(armarAnexo(md, datos, enc)).map((b) => `${b.tipo === 'ol' ? `ol${b.numero}` : b.tipo}|${b.texto.split('\n').map(sinMarcas).join('\n')}`)
/** Lo mismo pero recorriendo el árbol armado: cada párrafo, título, aviso y viñeta, en orden. */
function ahora(nodos) {
  const sal = []
  const ir = (n, extra) => {
    if (n.type === 'heading') sal.push(`h${n.attrs.level}|${textoPlano([n])}`)
    else if (n.type === 'aviso') sal.push(`nota|${textoPlano([n])}`)
    else if (n.type === 'paragraph') sal.push(`${extra ?? 'p'}|${textoPlano([n])}`)
    else if (n.type === 'bulletList') n.content.forEach((i) => i.content.forEach((x) => ir(x, 'li')))
    else if (n.type === 'orderedList') n.content.forEach((i, k) => i.content.forEach((x) => ir(x, `ol${(n.attrs?.start ?? 1) + k}`))) // el número que se imprime
    else n.content?.forEach((x) => ir(x))
  }
  nodos.forEach((n) => ir(n))
  return sal
}

// ── regla (documentos) y "Editor de documentos" (vivo): lo que el editor guarda ─────────────────────────────────────────
test('los 7 documentos de fábrica convertidos al árbol imprimen EXACTAMENTE lo que imprimía el markdown de antes (adulto y menor): ningún texto se pierde ni se inventa al convertir', () => {
  for (const clave of CLAVES) for (const enc of [false, true]) {
    const md = fab(clave)
    assert.deepEqual(ahora(armarDocumento(md, DATOS, enc)), antes(md, DATOS, enc), `${clave} (encargado: ${enc})`)
  }
})

// Por qué importa (anti-objetivo): el PDF de un documento que ya existe no cambia solo. Antes el número de una lista numerada se imprimía tal como estaba escrito, y solo se quitaban
// las líneas de la persona encargada que EMPEZABAN con esas palabras.
test('documentos propios de antes: la numeración escrita («1. 1. 1.», «1. 3.», «0.») y las líneas de la persona encargada imprimen exactamente lo de antes', () => {
  const casos = [
    '1. uno\n1. dos\n1. tres', '1. a\n3. b\n4. c', '0. cero\n1. uno\n2. dos', '2. dos\n3. tres\n\ntexto\n\n3. otra vez',
    '**Persona encargada:** {{encargado_nombre}}\n\n- Persona encargada {{encargado_nombre}}\n\nPersona encargada: {{encargado_nombre}}\nCédula del encargado: {{encargado_cedula}}\nPersona **encargada**: x\n\n## Persona encargada\n\n> Persona encargada nota',
  ]
  for (const md of casos) for (const enc of [false, true]) assert.deepEqual(ahora(armarDocumento(md, DATOS, enc)), antes(md, DATOS, enc), `${JSON.stringify(md)} (encargado: ${enc})`)
})

test('con datos que faltan (sin contacto, sin tratamiento, sin monto) las líneas se quitan solas igual que antes, y nunca queda un marcador ni un renglón en blanco', () => {
  const sin = { ...DATOS, clinica_direccion: '', clinica_telefonos: null, clinica_correo: undefined, tratamiento_nombre: null, monto_total: null }
  for (const clave of CLAVES) {
    const md = fab(clave)
    assert.deepEqual(ahora(armarDocumento(md, sin, false)), antes(md, sin, false), clave)
    assert.ok(!/\{\{/.test(textoPlano(armarDocumento(md, sin, false))), `${clave} dejó un marcador`)
  }
})

test('las notas internas (arriba de ---) no salen, salvo el aviso de borrador, que sale primero', () => {
  const nodos = armarDocumento(fab('consentimiento-ortodoncia'), DATOS, false)
  assert.equal(nodos[0].type, 'aviso')
  assert.ok(!textoPlano(nodos).includes('Notas para el Dr.'))
  assert.ok(!nodos.some((n) => n.type === 'notaInterna'))
})

test('un documento guardado por el editor con una nota interna no la imprime y la nota sigue guardada', () => {
  const d = doc({ type: 'notaInterna', content: [p('Recordar cambiar el precio')] }, p('Texto para el paciente'))
  assert.equal(textoPlano(armarDocumento(serializar(d), {}, true)), 'Texto para el paciente')
  assert.ok(serializar(d).includes('Recordar cambiar el precio'))
})

test('el interruptor «Borrador» frena el envío aunque el texto no lo diga, y un documento de antes con el aviso sigue frenando (protección de la 1.3.0)', () => {
  const limpio = serializar(doc(p('Texto listo')))
  const marcado = serializar({ ...doc(p('Texto listo')), borrador: true })
  const el = (texto) => [{ id: 'a', clave: null, titulo: 'Doc', texto, elegido: true }]
  assert.deepEqual(anexosConBorrador(el(limpio), {}, false), [])
  assert.deepEqual(anexosConBorrador(el(marcado), {}, false), ['Doc'])
  assert.deepEqual(anexosConBorrador(el(fab('consentimiento-ortodoncia')), {}, false), ['Doc'], 'el markdown de fábrica con su aviso')
  assert.equal(leerDocumento(fab('consentimiento-ortodoncia')).borrador, true, 'el interruptor arranca prendido en un documento de antes que dice borrador')
  assert.equal(esBorradorDocumento(marcado), true)
  // apagar solo el interruptor no basta mientras el texto siga diciendo "borrador": nunca sale un aviso de borrador al paciente
  assert.deepEqual(anexosConBorrador(el(serializar(doc(p('BORRADOR, falta revisión')))), {}, false), ['Doc'])
})

test('un documento sin nombre o sin contenido no se guarda; uno solo de notas internas tampoco (no saldría nada); los de fábrica no se eliminan (regla)', () => {
  const bueno = serializar(doc(p('Hola')))
  assert.match(problemaAlGuardar({ titulo: '  ', clave: null, texto: bueno, repetido: false }), /nombre/)
  assert.match(problemaAlGuardar({ titulo: 'X', clave: null, texto: serializar(doc(p(''))), repetido: false }), /contenido/)
  assert.match(problemaAlGuardar({ titulo: 'X', clave: null, texto: serializar(doc({ type: 'notaInterna', content: [p('solo nota')] })), repetido: false }), /contenido/)
  assert.match(problemaAlGuardar({ titulo: 'X', clave: null, texto: bueno, repetido: true }), /Ya hay/)
  assert.equal(problemaAlGuardar({ titulo: 'X', clave: null, texto: bueno, repetido: false }), null)
  assert.equal(puedeEliminarDocumento({ id: 'a', clave: 'garantias' }), false)
  assert.equal(puedeEliminarDocumento({ id: null, clave: null }), false)
  assert.equal(puedeEliminarDocumento({ id: 'a', clave: null }), true)
})

test('los marcadores se revisan antes de guardar, también si el formato los parte en dos; un marcador inexistente como {{constructor}} no se guarda ni lee lo heredado', () => {
  const dos = { type: 'paragraph', content: [{ type: 'text', text: '{{pacient', marks: [{ type: 'bold' }] }, { type: 'text', text: '_nombre}}' }] }
  assert.match(revisarAnexo(null, serializar(doc(dos))), /pacient_nombre|pacient/)
  assert.match(revisarAnexo(null, serializar(doc(p('Hola {{constructor}}')))), /no existe/)
  assert.match(revisarAnexo(null, serializar(doc(p('Hola {{ paciente_nombre }}')))), /llaves dobles/)
  assert.equal(revisarAnexo(null, serializar(doc(p('Hola {{paciente_nombre}}')))), null)
  assert.ok(!textoPlano(armarDocumento(serializar(doc(p('{{constructor}} {{toString}}'))), {}, true)).includes('function'))
})

test('un marcador partido entre negrita y texto normal se llena igual y toma el formato de su primera letra', () => {
  const dos = { type: 'paragraph', content: [{ type: 'text', text: 'Hola {{paciente_', marks: [{ type: 'bold' }] }, { type: 'text', text: 'nombre}}!' }] }
  const [n] = armarDocumento(serializar(doc(dos)), { paciente_nombre: 'Ana' }, true)
  assert.equal(textoPlano([n]), 'Hola Ana!')
  assert.equal(n.content[0].marks[0].type, 'bold')
})

test('un dato con asteriscos (Ana *Mora*) sale tal cual: ya no se lee como formato porque se llena sobre el árbol y no sobre el texto', () => {
  assert.equal(textoPlano(armarDocumento(serializar(doc(p('{{paciente_nombre}}'))), { paciente_nombre: 'Ana *Mora*' }, true)), 'Ana *Mora*')
})

test('restaurar de fábrica: «¿está editado?» compara contra la versión de fábrica ya convertida: sin cambios o guardado igual desde el editor sigue «de fábrica»; con un cambio, editado', () => {
  const md = fab('garantias')
  assert.equal(estaEditadoDocumento(md, md, 'garantias'), false)
  assert.equal(estaEditadoDocumento(serializar(leerDocumento(md)), md, 'garantias'), false, 'guardado desde el editor sin tocar nada')
  const editado = leerDocumento(md)
  editado.content.push(p('Una línea nueva'))
  assert.equal(estaEditadoDocumento(serializar(editado), md, 'garantias'), true)
  assert.equal(estaEditadoDocumento('otro', md, 'opciones-pago'), true)
  assert.equal(estaEditadoDocumento(' x ', ' x', 'opciones-pago'), false, 'las opciones de pago siguen comparándose como texto')
})

test('buscar un documento mira lo que se lee, no los nombres internos del JSON ("type", "paragraph")', () => {
  const lista = [{ titulo: 'Garantía', texto: serializar(doc(p('Cubre dos años'))), clave: null }, { titulo: 'Otro', texto: serializar(doc(p('Nada'))), clave: null }]
  assert.equal(buscarDocumentos(lista, 'dos años').length, 1)
  assert.equal(buscarDocumentos(lista, 'paragraph').length, 0)
})

// ── Seguridad: lo que no está en la lista cerrada se ignora ───────────────────────────────────────────────────────────────
test('un nodo desconocido, un enlace con javascript: y una etiqueta script no dejan nada: se ignoran con todo lo que traen', () => {
  const sucio = { type: 'doc', content: [
    { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Hola', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'bold' }] }] },
    { type: 'iframe', attrs: { src: 'https://malo.test' } },
  ] }
  const limpio = limpiarDocumento(sucio)
  const json = JSON.stringify(limpio)
  assert.ok(!/script|alert|javascript|iframe|link|href|malo/.test(json), json)
  assert.equal(textoPlano(limpio.content), 'Hola')
  assert.deepEqual(limpio.content[0].content[0].marks, [{ type: 'bold' }])
})

test('una imagen solo vale con una ruta del almacenamiento de la clínica: una dirección externa, javascript:, data: o una ruta con ../ se ignoran', () => {
  const img = (ruta) => ({ type: 'image', attrs: { ruta, src: ruta, alt: 'x' } })
  const malas = ['https://malo.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', `${CLINICA}/documentos/../../x.png`, `${CLINICA}/otra/a.png`, `${CLINICA}/documentos/a.svg`, '//malo.test/a.png']
  for (const m of malas) assert.equal(limpiarDocumento(doc(img(m))).content.some((n) => n.type === 'image'), false, m)
  const buena = limpiarDocumento(doc(img(`${CLINICA}/documentos/${crypto.randomUUID()}.png`))).content[0]
  assert.equal(buena.type, 'image')
  assert.deepEqual(Object.keys(buena.attrs).sort(), ['alt', 'ruta'], 'el src de pantalla (dirección firmada) nunca se guarda')
})

test('un color que no es hexadecimal se ignora (url(), expresiones, nombres); un hexadecimal de 6 dígitos pasa; un tamaño fuera de la lista se ignora', () => {
  const m = (color, tamano) => limpiarDocumento(doc(p('x', [{ type: 'textStyle', attrs: { color, tamano } }, { type: 'highlight', attrs: { color } }]))).content[0].content[0].marks ?? []
  for (const c of ['red', 'url(http://malo.test)', 'rgb(0,0,0)', '#12345', '#GGGGGG', 'expression(alert(1))', '#123456; background:url(x)']) assert.deepEqual(m(c, '99px'), [], c)
  assert.deepEqual(m('#0d34b7', 'grande'), [{ type: 'highlight', attrs: { color: '#0D34B7' } }, { type: 'textStyle', attrs: { color: '#0D34B7', tamano: 'grande' } }])
  assert.deepEqual(m(null, 'constructor'), [], 'un tamaño heredado del objeto no cuenta')
})

test('un árbol enorme o con demasiada profundidad no tumba nada: se recorta', () => {
  let n = p('fondo')
  for (let i = 0; i < 200; i++) n = { type: 'blockquote', content: [n] }
  assert.ok(limpiarDocumento(doc(n)).content.length >= 1)
  const muchos = doc(...Array.from({ length: 30_000 }, () => p('x')))
  assert.ok(limpiarDocumento(muchos).content.length <= 20_000)
})

test('la forma guardada es canónica: dos documentos que se ven igual quedan idénticos, y un texto que no es del editor se trata como markdown', () => {
  const a = serializar(doc({ type: 'paragraph', attrs: { textAlign: 'left', sangria: null }, content: [{ type: 'text', text: 'ho', marks: [{ type: 'italic' }, { type: 'bold' }] }, { type: 'text', text: 'la', marks: [{ type: 'bold' }, { type: 'italic' }] }] }))
  const b = serializar(doc({ type: 'paragraph', content: [{ type: 'text', text: 'hola', marks: [{ type: 'bold' }, { type: 'italic' }] }] }))
  assert.equal(a, b)
  assert.equal(esDocumentoGuardado(a), true)
  assert.equal(esDocumentoGuardado('{no es json'), false)
  assert.equal(esDocumentoGuardado('# Un título'), false)
  assert.equal(textoPlano(leerDocumento('# Hola\n\n- uno\n- dos').content), 'Hola\nuno\ndos')
})

test('sin párrafos vacíos al principio ni al final no queda una hoja en blanco; los del medio se respetan (son líneas en blanco de quien escribió)', () => {
  const v = { type: 'paragraph' }
  assert.deepEqual(imprimible([v, p('a'), v, p('b'), v, v]).map((n) => n.content?.[0]?.text ?? ''), ['a', '', 'b'])
  assert.equal(tieneContenido(doc(v, v)), false)
  assert.equal(tieneContenido(doc({ type: 'horizontalRule' })), true)
})

test('una lista conserva su número inicial y los documentos de antes con numeración "3. 4." siguen numerados desde el 3', () => {
  const d = markdownADocumento('3. tres\n4. cuatro')
  assert.equal(d.content[0].attrs.start, 3)
})

// ── Arreglos de revisión ─────────────────────────────────────────────────────────────────────────────────────────────────
// Por qué importa: abrir un documento y tocarlo no puede marcarlo «con cambios» (la asistente ni siquiera puede guardar), y el editor no puede dejar escribir lo que el árbol tira.
test('abrir un documento que termina en lista, tabla, imagen o título y tocarlo (el editor agrega un párrafo vacío al final) NO cuenta como cambio', () => {
  const ruta = `${CLINICA}/documentos/${crypto.randomUUID()}.png`
  const finales = [
    { type: 'bulletList', content: [{ type: 'listItem', content: [p('uno')] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('A')] }] }] },
    { type: 'image', attrs: { ruta } },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Fin' }] },
  ]
  for (const f of finales) {
    const guardado = serializar(doc(p('Texto'), f))
    const conVacio = limpiarDocumento({ type: 'doc', content: [...JSON.parse(guardado).content, { type: 'paragraph' }, { type: 'paragraph' }] }, CLINICA)
    assert.equal(hayCambios(guardado, conVacio, CLINICA), false, f.type)
  }
  assert.equal(hayCambios(fab('garantias'), leerDocumento(fab('garantias')), CLINICA), false, 'un documento de antes, abierto y sin tocar')
  assert.equal(hayCambios(fab('garantias'), doc(p('otro')), CLINICA), true)
})

test('el editor se entera de lo que el árbol tiraría: una cita dentro de una celda, una imagen de otra clínica o un nodo raro cuentan como contenido perdido; lo normal y los párrafos vacíos del final, no', () => {
  const sinPerdida = (crudo) => contenidoPerdido(crudo, limpiarDocumento(crudo, CLINICA))
  assert.equal(sinPerdida(doc(p('Hola'), { type: 'paragraph' })), false)
  assert.equal(sinPerdida(doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('A')] }] }] })), false)
  assert.equal(sinPerdida(doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'blockquote', content: [p('cita en celda')] }] }] }] })), true)
  assert.equal(sinPerdida(doc({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'título en viñeta' }] }] }] })), true)
  assert.equal(sinPerdida(doc({ type: 'image', attrs: { ruta: `99999999-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png` } })), true, 'imagen de otra clínica')
  assert.equal(sinPerdida(doc({ type: 'script', content: [{ type: 'text', text: 'x' }] })), true)
})

test('una imagen solo vale con la ruta de la clínica PROPIA: la de otra clínica se ignora al leer y al armar el PDF', () => {
  const propia = `${CLINICA}/documentos/${crypto.randomUUID()}.png`
  const ajena = `99999999-2222-4333-8444-555555555555/documentos/${crypto.randomUUID()}.png`
  const d = serializar(doc({ type: 'image', attrs: { ruta: propia } }, { type: 'image', attrs: { ruta: ajena } }))
  assert.equal(leerDocumento(d, CLINICA).content.filter((n) => n.type === 'image').length, 1)
  assert.equal(armarDocumento(d, {}, true, CLINICA).filter((n) => n.type === 'image').length, 1)
  assert.equal(leerDocumento(d).content.filter((n) => n.type === 'image').length, 2, 'sin clínica a la vista solo se exige la forma de la ruta')
})

test('ocho niveles de listas una dentro de otra (el tope del editor) se guardan completos', () => {
  let hoja = p('fondo')
  for (let i = 0; i < 8; i++) hoja = { type: 'bulletList', content: [{ type: 'listItem', content: [p(`nivel ${i}`), hoja] }] }
  assert.ok(JSON.stringify(limpiarDocumento(doc(hoja))).includes('fondo'))
})

test('un color de Word (rgb) se pasa a hexadecimal; lo que no es un color se descarta', () => {
  assert.equal(colorAHex('rgb(192, 57, 43)'), '#C0392B')
  assert.equal(colorAHex('rgba(0,0,0,0.5)'), '#000000')
  assert.equal(colorAHex('#abc'), '#AABBCC')
  assert.equal(colorAHex('#0d34b7'), '#0D34B7')
  for (const malo of ['rgb(300, 0, 0)', 'red', 'url(x)', '', null, undefined, 'rgb(1,2)']) assert.equal(colorAHex(malo), null, String(malo))
})
