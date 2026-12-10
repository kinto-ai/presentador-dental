// Plantilla del correo al paciente (Tanda 12). Por qué importa: es lo ÚNICO que el paciente lee antes de abrir el plan, sale a nombre de la clínica y lleva datos de salud.
// Tres cosas no pueden fallar: el enlace del paciente siempre va (aunque la clínica lo borre de su texto); un campo mal escrito nunca se ve ({{nombr}} en el correo de un paciente
// es la clínica quedando mal); y nada que venga de la base se mete sin escapar en el HTML (un nombre de paciente con "<" no puede romper ni inyectar nada).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limpiarNota, cuerpoDeFabrica, armarCorreoDelPaciente, ASUNTO_DE_FABRICA, camposQueSeQuitan, CAMPOS, CUERPO_DE_FABRICA, escaparHtml, fechaEnCostaRica, llenar, MAX_CUERPO, primerNombre, valoresDelCorreo } from './correo-plantilla.ts'

const ENLACE = 'https://clinica.ejemplo.cr/p/Tok3n_abc-123'
const base = {
  destinatario: 'Ana Pérez Mora', paciente: 'Ana Pérez Mora', clinica: { nombre: 'Clínica Dental Demo', telefonos: '2556-0000', correo: 'clinica@ejemplo.test' }, doctor: 'Dr. Juan Pérez',
  plan: 'Ortodoncia con brackets', numero: 'P-2026-0001', rotuloTotal: 'Total', neto: { min: 1187000, max: 1187000 }, enCuotas: null, mostrarTotal: true,
  incluye: ['Ortodoncia con brackets', 'Limpieza'], validoHasta: new Date('2026-12-03T05:59:59.999Z'), enlace: ENLACE,
}
const correo = (cambios = {}, plantilla = {}) => armarCorreoDelPaciente({ ...plantilla, valores: valoresDelCorreo({ ...base, ...cambios }) })

test('el texto de fábrica es el correo de hoy MÁS el enlace del paciente: saluda con el nombre, dice el plan, trae el resumen y el enlace', () => {
  const { asunto, texto } = correo()
  assert.equal(asunto, 'Su presupuesto de tratamiento N.º P-2026-0001, Clínica Dental Demo')
  assert.ok(texto.startsWith('Hola, Ana:\n\nLe enviamos adjunto el presupuesto de su plan de tratamiento "Ortodoncia con brackets". Allí encuentra lo que vamos a hacer, cuánto cuesta y cómo se puede pagar.'))
  assert.ok(texto.includes('Total: ₡1.187.000') && texto.includes('Incluye: Ortodoncia con brackets, Limpieza') && texto.includes('Válido hasta el 2 de diciembre de 2026'), texto)
  assert.ok(texto.includes(`aquí: ${ENLACE}`), 'el enlace va en el cuerpo')
  assert.ok(texto.endsWith('Saludos,\nClínica Dental Demo'))
  assert.ok(!texto.includes('{{') && !texto.includes('—'), 'ningún campo sin llenar ni raya larga')
})

test('si quien recibe es el encargado de un menor, el correo dice de quién es el plan (no "su plan")', () => {
  const { texto } = correo({ destinatario: 'Laura Rojas', paciente: 'Valeria Prueba Rojas' })
  assert.ok(texto.startsWith('Hola, Laura:') && texto.includes('el presupuesto del plan de tratamiento de Valeria "Ortodoncia'))
})

test('el primer nombre respeta tildes y ñ, conserva una sigla ("REA Caso A" -> "REA") y normaliza un nombre escrito todo en mayúsculas', () => {
  assert.equal(primerNombre('Íñigo Peña Muñoz'), 'Íñigo'); assert.equal(primerNombre('REA Caso A'), 'REA'); assert.equal(primerNombre('ANA PÉREZ'), 'Ana')
  assert.ok(correo({ destinatario: 'REA Caso A', paciente: 'REA Caso A' }).texto.startsWith('Hola, REA:'))
})

test('el enlace SIEMPRE va: si la clínica lo borra de su texto, se agrega al final; si lo pone, no se repite', () => {
  const sinEnlace = correo({}, { cuerpoPlantilla: 'Hola, {{nombre}}. Su plan está listo.\nSaludos, {{clinica}}' })
  assert.ok(sinEnlace.texto.endsWith(`Puede ver y descargar su plan aquí: ${ENLACE}`), sinEnlace.texto)
  assert.equal(sinEnlace.texto.split(ENLACE).length - 1, 1)
  const conEnlace = correo({}, { cuerpoPlantilla: 'Su plan: {{enlace}}' })
  assert.equal(conEnlace.texto, `Su plan: ${ENLACE}`)
  assert.ok(correo({}, { asuntoPlantilla: 'Un asunto propio' }).texto.includes(ENLACE), 'cambiar solo el asunto deja el cuerpo de fábrica con su enlace')
  assert.ok(CUERPO_DE_FABRICA.includes('{{enlace}}') && ASUNTO_DE_FABRICA.includes('{{numero}}'))
})

test('un campo que no existe, mal escrito, con espacios, con una sola llave o sin cerrar NO sale a la vista del paciente, y la pantalla puede decir cuáles se quitan', () => {
  const plantilla = 'Hola {{nombr}}, {{ nombre }}, {nombre}, {{plan}, {{clinica}}} y {{paciente}}. {otra cosa} {{'
  assert.deepEqual(camposQueSeQuitan(plantilla).sort(), ['{nombre}', '{{ nombre }}', '{{ o }} suelto', '{{nombr}}', '{{plan}'].sort())
  const { texto } = correo({}, { cuerpoPlantilla: plantilla })
  assert.ok(texto.startsWith('Hola , , , '), texto)
  assert.ok(texto.includes('Ana Pérez Mora') && texto.includes('{otra cosa}'), 'lo bueno se llena y un {texto} normal se respeta')
  assert.ok(!/nombr\b|\{\{|\}\}|\{nombre\}/.test(texto), texto)
  assert.deepEqual(camposQueSeQuitan(CUERPO_DE_FABRICA), [], 'el texto de fábrica no tiene nada que quitar')
  assert.deepEqual(camposQueSeQuitan(ASUNTO_DE_FABRICA), [])
  for (const c of CAMPOS) assert.deepEqual(camposQueSeQuitan(`{{${c.id}}}`), [], c.id)
})

test('lo que viene de la base no se vuelve a interpretar: un plan llamado "Plan {paciente}" sale tal cual, no como un campo', () => {
  const { texto } = correo({ plan: 'Plan {paciente} {{doctor}}' })
  assert.ok(texto.includes('"Plan {paciente} {{doctor}}"'), texto)
})

test('el asunto es una línea: los saltos de línea (un intento de colar otro encabezado) se quitan, y tiene largo máximo', () => {
  const { asunto } = correo({}, { asuntoPlantilla: 'Su plan\nBcc: otro@ejemplo.com\r\nSaludos' })
  assert.ok(!/[\r\n]/.test(asunto), JSON.stringify(asunto))
  assert.equal(correo({ clinica: { nombre: 'Clínica\nBcc: x@y.com' } }).asunto.includes('\n'), false, 'tampoco por un valor de la base')
  assert.ok(correo({}, { asuntoPlantilla: 'a'.repeat(5000) }).asunto.length <= 200)
  assert.equal(correo({}, { asuntoPlantilla: '   ' }).asunto, 'Su presupuesto de tratamiento N.º P-2026-0001, Clínica Dental Demo', 'vacío = el de fábrica')
  assert.equal(correo({}, { asuntoPlantilla: '{{nombr}}' }).asunto, 'Su presupuesto de tratamiento N.º P-2026-0001, Clínica Dental Demo', 'si todo se quita, no queda un asunto vacío')
})

test('el cuerpo tiene largo máximo aunque la plantilla sea enorme, y un campo vacío no deja renglones en blanco de más', () => {
  const t = correo({}, { cuerpoPlantilla: 'x'.repeat(MAX_CUERPO * 3) }).texto
  assert.ok(t.length < MAX_CUERPO + 200, `${t.length}`)
  assert.ok(correo({ doctor: null }, { cuerpoPlantilla: 'Hola.\n\n{{doctor}}\n\n\n\nAdiós. {{enlace}}' }).texto.includes('Hola.\n\nAdiós.'))
})

test('HTML: todo lo que viene de la base va escapado (un paciente llamado "<b>Ana</b> & \\"Co\\"" no rompe ni inyecta) y solo el enlace del paciente se vuelve vínculo', () => {
  const { html, texto } = correo({ destinatario: '<b>Ana</b> & "Co"', paciente: '<b>Ana</b> & "Co"', plan: '<script>alert(1)</script>', clinica: { nombre: 'Clínica <img src=x onerror=alert(1)>', telefonos: null, correo: null }, doctor: "O'Brien <x>" }, { cuerpoPlantilla: 'Con {{doctor}}. {{paciente}} {{plan}} {{clinica}} {{resumen}} {{enlace}}' })
  assert.ok(!/<script|<img|<b>|<x>/.test(html), html)
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && html.includes('&amp;') && html.includes('O&#39;Brien'), html)
  assert.ok(html.includes(`<a href="${ENLACE}">${ENLACE}</a>`), 'el enlace es un vínculo')
  assert.equal((html.match(/<a /g) ?? []).length, 1, 'ningún otro vínculo')
  assert.ok(texto.includes('<script>'), 'el texto plano lleva el valor tal cual (no es HTML)')
  assert.equal(escaparHtml(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;')
})

test('con los precios apagados no sale ningún monto en el correo, aunque la plantilla traiga el campo {{total}}: ni el total, ni las cuotas', () => {
  const sinPrecios = { mostrarTotal: false, enCuotas: { min: 1500000, max: 1500000 } }
  for (const cuerpo of [undefined, 'Su plan:\n{{total}}\nLo que incluye: {{resumen}}\n{{enlace}}']) {
    const { texto, html } = correo(sinPrecios, { cuerpoPlantilla: cuerpo })
    assert.ok(!/₡|\d\.\d{3}|Total|En cuotas/.test(texto + html), texto)
    assert.ok(texto.includes('Válido hasta el 2 de diciembre de 2026'), 'lo demás del resumen sigue')
  }
  assert.ok(!/\n\n\n/.test(correo(sinPrecios, { cuerpoPlantilla: 'a\n\n{{total}}\n\nb {{enlace}}' }).texto), 'el hueco del total no deja renglones de más')
})

test('el resumen dice lo mismo que hoy: rango con opcionales, cuotas, "y N más" y el contacto', () => {
  const r = valoresDelCorreo({ ...base, neto: { min: 1187000, max: 1337000 }, enCuotas: { min: 1300000, max: 1450000 }, rotuloTotal: 'Total de contado', incluye: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })
  assert.equal(r.total, 'Total de contado: de ₡1.187.000 a ₡1.337.000, según los opcionales que elija\nEn cuotas: de ₡1.300.000 a ₡1.450.000 en total')
  assert.ok(r.resumen.includes('Incluye: a, b, c, d, e y 2 más') && r.resumen.includes('Para aceptarlo o hacer preguntas: 2556-0000, clinica@ejemplo.test'))
  assert.ok(!valoresDelCorreo({ ...base, clinica: { nombre: 'C' } }).resumen.includes('Para aceptarlo'), 'sin teléfono ni correo de la clínica no hay línea de contacto')
})

test('la moneda de la clínica se respeta en el correo (dólares con sus decimales)', () => {
  const t = correo({ moneda: 'USD', neto: { min: 1500, max: 1500 } }).texto
  assert.ok(t.includes('Total: $1.500') && !t.includes('₡'), t)
})

test('"hasta el" se cuenta en hora de Costa Rica aunque el servidor esté en UTC: el último instante del día 2 sigue siendo el 2, y seis horas después ya es el 3', () => {
  assert.equal(fechaEnCostaRica(new Date('2026-12-03T05:59:59.999Z')), '2 de diciembre de 2026')
  assert.equal(fechaEnCostaRica(new Date('2026-12-03T06:00:00.000Z')), '3 de diciembre de 2026')
  assert.equal(llenar('{{vigencia}}', { vigencia: 'x' }), 'x')
})

test('R1: con precios apagados el texto de fábrica no habla de costos ni de pagos; con precios sale como siempre y una plantilla propia no se toca', () => {
  const sin = { mostrarTotal: false }
  const v = valoresDelCorreo({ ...base, ...sin })
  const t = armarCorreoDelPaciente({ valores: v, conPrecios: false }).texto
  assert.ok(t.includes('Allí encuentra lo que vamos a hacer.') && !/cuesta|pagar|costo/i.test(t), t)
  assert.ok(armarCorreoDelPaciente({ valores: valoresDelCorreo(base) }).texto.includes('cuánto cuesta y cómo se puede pagar'))
  assert.ok(armarCorreoDelPaciente({ valores: v, conPrecios: false, cuerpoPlantilla: 'Cuánto cuesta: ver {{enlace}}' }).texto.startsWith('Cuánto cuesta'))
  assert.ok(!cuerpoDeFabrica(false).includes('cuesta') && cuerpoDeFabrica(true) === CUERPO_DE_FABRICA)
})

test('P2: aunque la plantilla repita {{resumen}} cientos de veces, el correo cortado conserva el enlace del paciente (se corta primero y se agrega el enlace después)', () => {
  const { texto, html } = correo({}, { cuerpoPlantilla: '{{resumen}}\n'.repeat(300).slice(0, 3990) })
  assert.ok(texto.endsWith(ENLACE), texto.slice(-120)); assert.ok(html.includes(`<a href="${ENLACE}">`))
  const largo = correo({ incluye: Array.from({ length: 5000 }, (_, i) => `Servicio ${i}`) }, { cuerpoPlantilla: `${'{{resumen}} '.repeat(300)}{{enlace}}` })
  assert.ok(largo.texto.includes(ENLACE) && largo.texto.length < 21000)
})

test('P3: la nota personal sale como un párrafo antes del cuerpo, en texto plano: recortada a 500, sin campos {{…}} interpretados y escapada en el HTML', () => {
  const nota = '<script>alert(1)</script> Ana, la espero el lunes. {{enlace}} {{plan}}'
  const { texto, html } = armarCorreoDelPaciente({ valores: valoresDelCorreo(base), nota })
  assert.ok(texto.startsWith(`${nota}\n\nHola, Ana:`), texto.slice(0, 120))
  assert.equal(texto.split(ENLACE).length - 1, 1, '{{enlace}} escrito en la nota sale tal cual, no se llena')
  assert.ok(texto.startsWith('<script>') && !html.includes('<script>') && html.includes('&lt;script&gt;') && html.includes('{{enlace}}'))
  assert.equal(limpiarNota('x'.repeat(900)).length, 500); assert.equal(limpiarNota('   '), null); assert.equal(limpiarNota(5), null); assert.equal(limpiarNota('a\u0000b\n\n\n\nc'), 'ab\n\nc')
  assert.equal(armarCorreoDelPaciente({ valores: valoresDelCorreo(base) }).texto, armarCorreoDelPaciente({ valores: valoresDelCorreo(base), nota: '' }).texto, 'vacía = el correo de siempre')
})
