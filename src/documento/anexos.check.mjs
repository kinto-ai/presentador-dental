// Anexos editables (Bloque E). Por qué importan: el doctor edita el consentimiento y las opciones de pago, y lo que edita sale impreso en el papel que firma el paciente.
// Si un marcador mal escrito saliera como línea en blanco, si editar el texto de las cuotas rompiera las cifras del plan, o si un anexo archivado tumbara el PDF,
// la clínica lo descubriría con el paciente al frente. Se arma el PDF de verdad (react-pdf a través de Vite) y se le saca el texto con unpdf.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { extractText, getDocumentProxy } from 'unpdf'
import { anexosDe, caso31, item } from './datos-de-prueba.mjs'

let vite, generarPdf, A, armar
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  A = await vite.ssrLoadModule('/src/documento/anexos.ts')
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
})
after(async () => { await vite?.close() })

const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(datos) {
  const blob = await generarPdf(datos)
  const paginas = (await extractText(await getDocumentProxy(new Uint8Array(await blob.arrayBuffer())), { mergePages: false })).text.map(normal)
  return { paginas, todo: paginas.join(' ') }
}
const fabrica = (f) => readFileSync(new URL(`../contenido/${f}`, import.meta.url), 'utf8')
const CONSENTIMIENTO = fabrica('consentimiento-ortodoncia.md')
const PAGO = fabrica('opciones-pago.md')
const propio = (extra = {}) => ({ id: 'a3', clave: null, titulo: 'REA Cuidados con brackets', texto: 'Cuidados para {{paciente_nombre}}.\n\n- No muerda cosas duras.\n- Cepille después de cada comida.', elegido: true, ...extra })
/** El caso 3.1 con una nota en la línea de cuotas, para que salga "Qué incluye cada pago". */
const conNota = (anexos) => {
  const base = caso31()
  return caso31({ items: [{ ...base.items[0], nota: 'Incluye 24 controles mensuales' }, ...base.items.slice(1)], anexos })
}

// ── el texto que escribe el doctor ───────────────────────────────────────────────────────
test('el doctor quita el aviso de borrador del consentimiento borrando su línea, y las notas para él siguen sin salir', () => {
  const datos = { clinica_nombre: 'Clínica', paciente_nombre: 'Ana' }
  assert.ok(A.armarAnexo(CONSENTIMIENTO, datos, false).includes('BORRADOR, FALTA REVISIÓN DEL DR.'))
  const editado = CONSENTIMIENTO.split('\n').filter((l) => !l.startsWith('> **BORRADOR')).join('\n')
  const listo = A.armarAnexo(editado, datos, false)
  assert.ok(!listo.includes('BORRADOR') && !listo.includes('Notas para el Dr') && listo.includes('Consentimiento informado para tratamiento de ortodoncia'))
})

test('un anexo propio sin línea --- sale completo; un dato que falta queda como línea para llenar y un contacto de la clínica que falta quita su línea', () => {
  assert.equal(A.armarAnexo('Hola {{paciente_nombre}}', { paciente_nombre: 'Ana' }, false), 'Hola Ana')
  assert.equal(A.armarAnexo('Cédula: {{paciente_cedula}}\nCorreo: {{clinica_correo}}', {}, false), 'Cédula: ________________')
})

test('al guardar se rechaza lo que saldría mal en el papel: marcador mal escrito, texto vacío, opción de pago sin texto o con un marcador que no le toca', () => {
  assert.equal(A.revisarAnexo(null, 'Hola {{paciente_nombre}} el {{fecha}}'), null)
  assert.match(A.revisarAnexo(null, 'Hola {{pacient_nombre}}'), /{{pacient_nombre}} no existe/)
  assert.match(A.revisarAnexo('consentimiento-ortodoncia', '   '), /vacío/)
  assert.equal(A.revisarAnexo('consentimiento-ortodoncia', CONSENTIMIENTO), null, 'el texto de fábrica pasa su propia revisión')
  assert.equal(A.revisarAnexo('opciones-pago', PAGO), null)
  assert.match(A.revisarAnexo('opciones-pago', '### Solo título\n- estado: x'), /le falta su línea/)
  assert.match(A.revisarAnexo('opciones-pago', 'sin opciones'), /al menos una opción/)
  assert.match(A.revisarAnexo('opciones-pago', '### Pago de contado\n- texto: Total {{monto_prima}}'), /Pago de contado.*{{monto_prima}}/, 'la prima solo existe en la opción de cuotas')
  assert.match(A.revisarAnexo('opciones-pago', '### Ortodoncia en cuotas\n- texto: Prima {{monto_prima}} y {{detalle}}'), /{{detalle}} no existe/)
  assert.equal(A.revisarAnexo('opciones-pago', '### Ortodoncia en cuotas\n- texto: Prima {{monto_prima}}, {{numero_cuotas}} de {{monto_cuota}}, total {{monto_total}}'), null)
  // revisión del bloque E: lo que antes pasaba y salía mal en el papel
  assert.match(A.revisarAnexo(null, 'Hola {{ paciente_nombre }}'), /no forman un marcador/, 'con espacios saldría tal cual')
  assert.match(A.revisarAnexo(null, 'Hola {{paciente_nombre}'), /no forman un marcador/)
  assert.match(A.revisarAnexo('opciones-pago', '### Pago de contado\n- texto: Puede pagar.\nSegunda línea escrita con Enter.'), /Segunda línea.*no saldría/, 'esa línea se perdía sin aviso')
  assert.equal(A.llenar('Hola {{constructor}} {{toString}}', {}), 'Hola ________________ ________________', 'un marcador con nombre de propiedad heredada tumbaba el PDF')
})

// ── las piezas que arma el código ─────────────────────────────────────────────────────
const ctx = (extra = {}) => ({ fechaVencimiento: '2 de diciembre de 2026', montoTotal: '₡1.187.000 a ₡1.337.000', detalle: '', cuotas: [{ nombre: 'Brackets', prima: '₡300.000', meses: '18', mensualidad: '₡50.000', total: '₡1.200.000' }], ...extra })

test('el doctor reescribe las palabras de "Ortodoncia en cuotas" y las cifras del plan siguen saliendo, una vez por línea de cuotas', () => {
  const editado = PAGO.replace(/- texto: El tratamiento de ortodoncia se paga.*/, '- texto: Empezamos con {{monto_prima}} y seguimos con {{numero_cuotas}} pagos de {{monto_cuota}}; en total {{monto_total}}.')
  assert.notEqual(editado, PAGO)
  const b = A.armarOpcionesDePago(editado, ctx())
  assert.equal(b.find((x) => x.titulo === 'Ortodoncia en cuotas').texto, 'Empezamos con ₡300.000 y seguimos con 18 pagos de ₡50.000; en total ₡1.200.000.')
  const dos = A.armarOpcionesDePago(editado, ctx({ cuotas: [ctx().cuotas[0], { nombre: 'Retenedores', prima: '₡10.000', meses: '6', mensualidad: '₡5.000', total: '₡40.000' }] }))
  assert.deepEqual(dos.filter((x) => x.titulo.startsWith('Ortodoncia en cuotas')).map((x) => x.titulo), ['Ortodoncia en cuotas: Brackets', 'Ortodoncia en cuotas: Retenedores'])
})

test('sin cuotas no salen las opciones de cuotas ni lo que se cobra por aparte; sin nota en la línea no sale "Qué incluye cada pago"; con ellas sí, en el orden del texto', () => {
  const sin = A.armarOpcionesDePago(PAGO, ctx({ cuotas: [] })).map((x) => x.titulo)
  assert.deepEqual(sin, ['Pago de contado'])
  const sinNota = A.armarOpcionesDePago(PAGO, ctx()).map((x) => x.titulo)
  assert.deepEqual(sinNota, ['Pago de contado', 'Ortodoncia en cuotas', 'Lo que se cobra por aparte'])
  const completo = A.armarOpcionesDePago(PAGO, ctx({ detalle: 'Incluye 24 controles' }))
  assert.deepEqual(completo.map((x) => x.titulo), ['Pago de contado', 'Ortodoncia en cuotas', 'Qué incluye cada pago', 'Lo que se cobra por aparte'])
  assert.ok(completo[2].texto.includes('Incluye 24 controles'))
  assert.ok(completo.every((x) => !x.texto.includes('{{')))
})

test('una opción nueva que suma la clínica sale siempre, y "Vigencia" y "El precio puede cambiar" no salen en el anexo (van en Condiciones)', () => {
  const b = A.armarOpcionesDePago(`${PAGO}\n### Garantía\n- texto: Un año de garantía hasta el {{fecha_vencimiento}}.`, ctx({ cuotas: [] }))
  assert.deepEqual(b.map((x) => x.titulo), ['Pago de contado', 'Garantía'])
  assert.equal(b[1].texto, 'Un año de garantía hasta el 2 de diciembre de 2026.')
})

test('Condiciones toma el texto de la clínica y, si lo borró del anexo, el de fábrica: esa sección nunca queda vacía', () => {
  const editado = PAGO.replace(/- texto: Este presupuesto es válido hasta el.*/, '- texto: Vale hasta el {{fecha_vencimiento}}, sin excepción.')
  assert.equal(A.textoDeCondicion('Vigencia del presupuesto', editado, PAGO, '2 de diciembre de 2026'), 'Vale hasta el 2 de diciembre de 2026, sin excepción.')
  assert.ok(A.textoDeCondicion('Vigencia del presupuesto', '### Pago de contado\n- texto: x', PAGO, '2 de diciembre de 2026').startsWith('Este presupuesto es válido hasta el 2 de diciembre de 2026'))
})

// ── el PDF ────────────────────────────────────────────────────────────────────────────
test('un anexo propio elegido sale en el PDF con su título y con el nombre del paciente; sin elegir no sale; los de fábrica siguen como siempre', async () => {
  const con = await leer(caso31({ anexos: anexosDe({ propios: [propio()] }) }))
  assert.ok(con.todo.includes('REA Cuidados con brackets') && con.todo.includes('Cuidados para Íñigo Peña Muñoz.') && con.todo.includes('No muerda cosas duras.'))
  assert.ok(con.todo.includes('Consentimiento informado para tratamiento de ortodoncia') && con.todo.includes('Opciones de pago'))
  const sin = await leer(caso31({ anexos: anexosDe({ propios: [propio({ elegido: false })] }) }))
  assert.ok(!sin.todo.includes('REA Cuidados con brackets'))
  assert.equal(con.paginas.length, sin.paginas.length + 1, 'el anexo propio suma una hoja')
})

test('con el aviso de borrador quitado, el PDF ya no lo dice; con las notas de siempre sigue diciéndolo', async () => {
  const editado = CONSENTIMIENTO.split('\n').filter((l) => !l.startsWith('> **BORRADOR')).join('\n')
  const lista = anexosDe()
  lista[0] = { ...lista[0], texto: editado }
  assert.ok(!(await leer(caso31({ anexos: lista }))).todo.includes('BORRADOR, FALTA REVISIÓN'))
  assert.ok((await leer(caso31())).todo.includes('BORRADOR, FALTA REVISIÓN'))
})

test('las piezas del plan en las opciones de pago siguen saliendo bien tras editar el texto: cifras de las cuotas, el detalle de la nota y lo que se cobra por aparte', async () => {
  const editado = PAGO.replace(/- texto: Los servicios que no estén en el plan.*/, '- texto: Lo que no esté en el plan se cobra aparte, avisando antes.')
  const lista = anexosDe(); lista[1] = { ...lista[1], texto: editado }
  const { todo } = await leer(conNota(lista))
  for (const esperado of ['la prima de ₡300.000', '18 mensualidades de ₡50.000', '₡1.200.000', 'Incluye 24 controles mensuales', 'Lo que no esté en el plan se cobra aparte, avisando antes.']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.ok(!todo.includes('{{') && !todo.includes('________________ ________________'))
})

test('sin ningún anexo elegido, con un anexo de texto vacío o con un anexo de pago sin opciones, el PDF sale igual y sin hojas de anexo', async () => {
  const ninguno = await leer(caso31({ anexos: [] }))
  assert.ok(!ninguno.todo.includes('Anexo') && ninguno.todo.includes('Íñigo Peña Muñoz'))
  const raros = anexosDe({ propios: [propio({ id: 'v', titulo: 'Vacío', texto: '   ' })] })
  raros[1] = { ...raros[1], texto: 'texto sin opciones' }
  const { todo, paginas } = await leer(caso31({ anexos: raros }))
  assert.ok(!todo.includes('Vacío') && !todo.includes('Opciones de pago'))
  assert.ok(todo.includes('Consentimiento informado'), 'el que sí está bien sigue saliendo')
  assert.ok(paginas.length >= 2)
})

test('sin el anexo de pago (archivado), la sección Condiciones sigue con vigencia y precio del texto de fábrica', async () => {
  const { todo } = await leer(caso31({ anexos: [] }))
  assert.ok(todo.includes('Este presupuesto es válido hasta el 2 de diciembre de 2026') && todo.includes('el precio puede variar'))
})

test('la elección guardada en el plan manda sobre la de por defecto; un anexo archivado después de elegirlo se ignora (no rompe el envío) y uno nuevo no se cuela', () => {
  const filas = [{ id: 'a1', clave: 'consentimiento-ortodoncia', titulo: 'C', texto: 'x' }, { id: 'a2', clave: 'opciones-pago', titulo: 'P', texto: 'x' }, { id: 'a3', clave: null, titulo: 'Propio', texto: 'x' }]
  const armarCon = (elegidos) => armar.armarDatos({
    plan: { nombre: 'P', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, anexos_elegidos: elegidos, pacientes: { nombre: 'Ana', cedula: null, encargado_nombre: null, encargado_cedula: null } },
    clinica: { nombre: 'C', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null, doctores: [], etapas: [], items: [], tratamientos: [], diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: filas,
  }).anexos.map((a) => [a.id, a.elegido])
  assert.deepEqual(armarCon(['a1', 'archivado', 'a3']), [['a1', true], ['a2', false], ['a3', true]], 'el archivado se ignora y a2, que se desmarcó, no vuelve por defecto')
  assert.deepEqual(armarCon([]), [['a1', false], ['a2', false], ['a3', false]], 'una elección vacía es "ninguno", no "por defecto"')
  assert.deepEqual(armarCon(['a1']).map(([, e]) => e), [true, false, false], 'un anexo nuevo que no estaba en la elección no se cuela')
  assert.deepEqual(armarCon(null), [['a1', false], ['a2', true], ['a3', false]], 'sin elección guardada rige el defecto de siempre (aquí sin ortodoncia: solo las opciones de pago)')
})

test('un plan con ortodoncia marca por defecto el consentimiento y las opciones de pago, y los anexos propios quedan sin marcar', () => {
  const filas = [{ id: 'a1', clave: 'consentimiento-ortodoncia', titulo: 'C', texto: 'x' }, { id: 'a2', clave: 'opciones-pago', titulo: 'P', texto: 'x' }, { id: 'a3', clave: null, titulo: 'Propio', texto: 'x' }]
  const d = armar.armarDatos({
    plan: { nombre: 'P', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, pacientes: { nombre: 'Ana', cedula: null, encargado_nombre: null, encargado_cedula: null } },
    clinica: { nombre: 'C', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null, doctores: [], etapas: [{ id: 'e', orden: 1, nombre: 'E', descripcion: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null }],
    items: [{ id: 'i', etapa_id: 'e', tratamiento_id: null, nombre: 'Limpieza', unidad: 'unidad', precio: 1, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1, nota: null }],
    tratamientos: [], diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: filas,
  })
  assert.deepEqual(d.anexos.map((a) => a.elegido), [false, true, false], 'sin ortodoncia el consentimiento no se marca')
})

// Un anexo que todavía dice "borrador" no debe llegar al paciente: el consentimiento de fábrica dice "No usar con pacientes". Por eso la vista previa apaga el envío.
test('anexosConBorrador: nombra los anexos elegidos que aún dicen borrador y no cuenta los no elegidos ni las notas internas', () => {
  assert.deepEqual(A.anexosConBorrador(anexosDe({ consentimiento: false }), {}, false), ['Opciones de pago'], 'el título de las opciones de pago de fábrica dice borrador')
  const listo = anexosDe({ consentimiento: true, pago: false }).map((a) => (a.clave === 'consentimiento-ortodoncia' ? { ...a, texto: a.texto.split('\n').filter((l) => !l.startsWith('> **BORRADOR')).join('\n') } : a))
  assert.deepEqual(A.anexosConBorrador(listo, {}, false), [], 'sin la línea de aviso el consentimiento ya no se frena (las notas de arriba de --- no salen)')
  assert.deepEqual(A.anexosConBorrador(anexosDe({ consentimiento: false, pago: false }), {}, false), [], 'un anexo con borrador pero no elegido no cuenta')
  assert.deepEqual(A.anexosConBorrador(anexosDe({ pago: false }), {}, false), ['Consentimiento de ortodoncia'])
})

// ── la biblioteca de documentos (tanda 11) ────────────────────────────────────────────────
const NUEVOS = { 'aviso-informativo': 'Aviso informativo para pacientes', 'consentimiento-endodoncia': 'Consentimiento informado para tratamiento de endodoncia', 'consentimiento-implantes': 'Consentimiento informado para implantes dentales', 'garantias': 'Garantías de los tratamientos', 'programa-mantenimiento': 'Programa de mantenimiento del tratamiento' }
const CLAVES_FABRICA = ['consentimiento-ortodoncia', 'opciones-pago', ...Object.keys(NUEVOS)]
const fabricaDe = (clave) => fabrica(`${clave}.md`)

test('contenido/ es la fuente: los 7 documentos de fábrica de la app (src/contenido y FABRICA) son idénticos a los archivos revisados, así que nadie edita una copia que se desvíe', async () => {
  const { FABRICA } = await vite.ssrLoadModule('/src/documento/fabrica.ts')
  for (const clave of CLAVES_FABRICA) {
    const fuente = readFileSync(new URL(`../../contenido/${clave}.md`, import.meta.url), 'utf8')
    assert.equal(fabricaDe(clave), fuente, `src/contenido/${clave}.md no es idéntico a contenido/${clave}.md (correr scripts/cargar-catalogo.mjs)`)
    assert.equal(FABRICA[clave], fuente, `FABRICA["${clave}"]`)
  }
  assert.deepEqual(Object.keys(FABRICA).sort(), [...CLAVES_FABRICA].sort())
})

test('cada documento de fábrica pasa su propia revisión y no trae guiones largos (el cliente los vería)', () => {
  for (const clave of CLAVES_FABRICA) {
    assert.equal(A.revisarAnexo(clave, fabricaDe(clave)), null, clave)
    assert.ok(!fabricaDe(clave).includes('—'), `${clave} trae un guion largo`)
  }
})

test('los documentos nuevos no quedan elegidos por defecto en un plan (ni con ortodoncia), pero sí si el doctor los elige; y uno elegido sale en el PDF con su título', async () => {
  const filas = CLAVES_FABRICA.map((clave, i) => ({ id: `f${i}`, clave, titulo: clave, texto: fabricaDe(clave) }))
  const armarCon = (elegidos) => armar.armarDatos({
    plan: { nombre: 'P', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, anexos_elegidos: elegidos, pacientes: { nombre: 'Ana', cedula: null, encargado_nombre: null, encargado_cedula: null } },
    clinica: { nombre: 'C', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null, doctores: [], etapas: [], items: [], tratamientos: [], diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: filas,
  })
  assert.deepEqual(armarCon(null).anexos.filter((a) => a.elegido).map((a) => a.clave), ['opciones-pago'], 'por defecto solo las opciones de pago (sin ortodoncia)')
  assert.deepEqual(armarCon(['f3', 'f5']).anexos.filter((a) => a.elegido).map((a) => a.clave), ['consentimiento-endodoncia', 'garantias'])
})

for (const [clave, titulo] of Object.entries(NUEVOS)) {
  test(`el documento "${clave}" elegido sale en el PDF: su título, un dato del paciente, y sin llaves ni marcas de formato sin resolver`, async () => {
    const lista = anexosDe({ consentimiento: false, pago: false })
    lista.push({ id: clave, clave, titulo: clave, texto: fabricaDe(clave), elegido: true })
    const { todo } = await leer(caso31({ anexos: lista }))
    assert.ok(todo.includes(titulo), `falta el título "${titulo}"`)
    assert.ok(todo.includes('Íñigo Peña Muñoz'), 'el nombre del paciente llena su marcador')
    assert.ok(todo.includes('BORRADOR, FALTA REVISIÓN DEL DR.'), 'sale con el aviso de borrador hasta que el doctor lo quite')
    assert.ok(!todo.includes('{{') && !todo.includes('}}') && !todo.includes('**') && !todo.includes('Notas para el Dr'), 'nada sin resolver ni notas internas')
  })
}

test('lo que arma el editor sale tal cual en el PDF: negrita, cursiva, título, viñetas y lista numerada (con la cursiva en su propia letra), sin asteriscos ni "## " a la vista', async () => {
  const { aplicarFormato } = await vite.ssrLoadModule('/src/lib/editor-formato.ts')
  let texto = 'Cuidados\nEvite comer duro\nCepille con suavidad\nNunca use palillos\nLave\nSeque'
  const sobre = (marca, accion) => { const d = texto.indexOf(marca); const r = aplicarFormato(texto, d, d + marca.length, accion); texto = r.texto }
  sobre('Cuidados', 'titulo')
  sobre('duro', 'negrita')
  sobre('suavidad', 'cursiva')
  const d1 = texto.indexOf('Evite'); const f1 = texto.indexOf('Cepille') // las dos primeras líneas, en viñetas
  texto = aplicarFormato(texto, d1, f1 + 5, 'viñetas').texto
  const d2 = texto.indexOf('Lave'); texto = aplicarFormato(texto, d2, texto.length, 'numerada').texto
  assert.match(texto, /^## Cuidados\n- Evite comer \*\*duro\*\*\n- Cepille con \*suavidad\*\nNunca use palillos\n1\. Lave\n2\. Seque$/)
  const lista = anexosDe({ consentimiento: false, pago: false })
  lista.push({ id: 'e1', clave: null, titulo: 'REA Cuidados del editor', texto, elegido: true })
  const blob = await generarPdf(caso31({ anexos: lista }))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const pdf = normal((await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text)
  for (const esperado of ['Cuidados', 'Evite comer duro', 'Cepille con suavidad', 'Nunca use palillos', '1. Lave', '2. Seque']) assert.ok(pdf.includes(esperado), `falta "${esperado}"`)
  assert.ok(!pdf.includes('*') && !pdf.includes('## ') && !/\n- /.test(pdf), 'el formato no se imprime como símbolos')
  assert.ok(Buffer.from(bytes).toString('latin1').includes('Italic'), 'la cursiva lleva su propia letra incrustada en el PDF')
})

test('una línea con cursiva y negrita a la vez no rompe el PDF (sale en negrita) y los asteriscos no se ven', async () => {
  const lista = anexosDe({ consentimiento: false, pago: false })
  lista.push({ id: 'e2', clave: null, titulo: 'REA Mezcla', texto: 'Importante: ***no mastique hielo*** ni *objetos duros* en **ningún** momento.', elegido: true })
  const { todo } = await leer(caso31({ anexos: lista }))
  assert.ok(todo.includes('Importante: no mastique hielo ni objetos duros en ningún momento.'), 'el texto sale completo')
  assert.ok(!todo.includes('*'))
})

test('un monto en cursiva o en negrita con cursiva sale con su ₡ en el PDF: la letra en cursiva no trae el colón y saldría un cuadrito que nadie ve en la vista previa', async () => {
  const lista = anexosDe({ consentimiento: false, pago: false })
  lista.push({ id: 'e3', clave: null, titulo: 'REA Montos', texto: 'Pague *₡320.000* hoy, ***₡410.000*** mañana y ₡500.000 el viernes.', elegido: true })
  const { todo } = await leer(caso31({ anexos: lista }))
  assert.ok(todo.includes('Pague ₡320.000 hoy, ₡410.000 mañana y ₡500.000 el viernes.'), 'falta algún ₡')
})

// Lo que se ve en «Vista previa» tiene que ser lo que sale en el papel: cada combinación se lee igual en los dos (mismo lector, documento/markdown.ts) y sin símbolos a la vista.
const COMBINACIONES = [
  ['**## Título**', [{ tipo: 'h2', texto: 'Título' }]],
  ['*- ítem*', [{ tipo: 'li', texto: 'ítem' }]],
  ['**1. Uno**', [{ tipo: 'ol', texto: 'Uno', numero: 1 }]],
  ['## **Título**', [{ tipo: 'h2', texto: 'Título' }]],
  ['# *Grande*', [{ tipo: 'h1', texto: 'Grande' }]],
  ['***x***', [{ tipo: 'p', texto: 'x' }]],
  ['**a *b* c**', [{ tipo: 'p', texto: 'a b c' }]],
  ['- **a *b* c** y *d*', [{ tipo: 'li', texto: 'a b c y d' }]],
]
test('cada combinación que la barra puede armar se lee igual en la vista previa y en el PDF, y el texto sale limpio, sin asteriscos ni "##"', async () => {
  const M = await vite.ssrLoadModule('/src/documento/markdown.ts')
  for (const [md, esperado] of COMBINACIONES) {
    const bloques = M.bloques(md)
    assert.deepEqual(bloques.map((b) => ({ tipo: b.tipo, texto: M.partes(M.sinMarcas(b.texto)).map((p) => p.t).join(''), ...(b.numero ? { numero: b.numero } : {}) })), esperado, md)
    const limpio = bloques.map((b) => M.partes(b.texto).map((p) => p.t).join('')).join('')
    assert.ok(!/[*#]/.test(limpio), `«${md}» deja símbolos: ${limpio}`)
  }
  const lista = anexosDe({ consentimiento: false, pago: false })
  lista.push({ id: 'e4', clave: null, titulo: 'REA Combinaciones', texto: COMBINACIONES.map(([md]) => md).join('\n\n'), elegido: true })
  const { todo } = await leer(caso31({ anexos: lista }))
  const parte = todo.slice(todo.indexOf('Título'))
  assert.ok(!/[*#]/.test(parte), `el PDF imprime símbolos: ${parte.slice(0, 200)}`)
  assert.ok(todo.includes('Título'), 'el anexo no salió')
  for (const t of ['Título', 'ítem', 'Uno', 'Grande', 'a b c']) assert.ok(parte.includes(t), `falta "${t}"`)
})

// ── {{tratamiento_nombre}} de los consentimientos de endodoncia e implantes ──────────────────────────────────────────────
const doc = (clave) => ({ id: clave, clave, titulo: clave, texto: fabrica(`${clave}.md`), elegido: true })
const conImplante = () => { const b = caso31(); return caso31({ items: [...b.items, item('i9', 'e1', 'Implante dental', 650_000, { dientes: [36] })], anexos: anexosDe({ consentimiento: false, pago: false, propios: [doc('consentimiento-implantes'), doc('consentimiento-endodoncia')] }) }) }
const lineas = (todo, clave) => todo.slice(todo.indexOf(clave === 'implantes' ? 'Consentimiento informado para implantes' : 'Consentimiento informado para tratamiento de endodoncia'))

test('el consentimiento de implantes nombra el implante del plan y no la ortodoncia en cuotas; el de endodoncia, sin endodoncia en el plan, no trae la línea "Tratamiento propuesto"', async () => {
  const { todo } = await leer(conImplante())
  const implantes = lineas(todo, 'implantes').slice(0, 220)
  assert.ok(implantes.includes('Tratamiento propuesto: Implante dental'), implantes)
  assert.ok(!todo.includes('Tratamiento propuesto: Ortodoncia'), 'tomó el tratamiento en cuotas, que no es de su tipo')
  const endo = lineas(todo, 'endodoncia').slice(0, 300)
  assert.ok(!endo.includes('Tratamiento propuesto') && !endo.includes('{{') && !endo.includes('____ Diente'), endo)
  assert.ok(endo.includes('Diente o dientes:'), 'el resto de las líneas sigue')
})

test('con varias endodoncias en el plan, el consentimiento las nombra todas, una sola vez cada una y separadas por coma; las coronas y el implante no cuentan', async () => {
  const b = caso31()
  const items = [...b.items, item('e1', 'e1', 'Endodoncia en molar', 300_000, { dientes: [46] }), item('e2', 'e1', 'Endodoncia en premolar', 250_000, { dientes: [24] }), item('e3', 'e1', 'Endodoncia en molar', 300_000, { dientes: [16] }), item('c1', 'e1', 'Corona sobre implante', 380_000, { dientes: [36] })]
  const { todo } = await leer(caso31({ items, anexos: anexosDe({ consentimiento: false, pago: false, propios: [doc('consentimiento-endodoncia'), doc('consentimiento-implantes')] }) }))
  assert.ok(lineas(todo, 'endodoncia').includes('Tratamiento propuesto: Endodoncia en molar, Endodoncia en premolar Diente'))
  assert.ok(!lineas(todo, 'implantes').slice(0, 300).includes('Tratamiento propuesto'), 'una corona sobre implante no es un implante')
})

test('un documento propio (clave vacía) o el consentimiento general siguen con el nombre de las cuotas o del plan, como antes', async () => {
  const lista = anexosDe({ consentimiento: true, pago: false })
  lista.push({ id: 'e5', clave: null, titulo: 'REA Copia', texto: 'Tratamiento: {{tratamiento_nombre}}.', elegido: true })
  const { todo } = await leer(caso31({ anexos: lista }))
  assert.ok(todo.includes('Tratamiento propuesto: Ortodoncia con brackets metálicos'), 'el consentimiento de ortodoncia cambió')
  assert.ok(todo.includes('Tratamiento: Ortodoncia con brackets metálicos.'), 'el documento propio cambió')
})
