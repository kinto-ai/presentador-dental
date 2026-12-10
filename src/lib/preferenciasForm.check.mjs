// Ventana de Preferencias. Por qué importa: es lo que el doctor guarda y sale en el documento del paciente; perder el logo o guardar sin nombre deja a la clínica mal con sus pacientes.
// Cada prueba cita la regla de el sistema de referencia (REA) que iguala, o la falla suya que aquí NO se copia.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { borradorDe, cambiosDe, hayCambios, hayCambiosEnAlgunaSeccion, problemasDe, lineaDeFaltantes, problemaDelLogo, coloresParaElegir, COLORES, COLOR_POR_DEFECTO, MAX_LOGO } from './preferenciasForm.ts'
import { ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA } from '../../supabase/functions/_shared/correo-plantilla.ts'

const clinica = { nombre: 'Clínica Pérez', contacto: '2556-0000', correo: 'a@b.cr', direccion: null, logo_path: 'c1/logo/logo-1.png', color: '#2AA9A6', texto_impuestos: null, vigencia_dias: 30, prima_cuotas_pct: 20, meses_cuotas: 24, hoja: 'carta', correos_ayuda: true, nomenclatura: 'FDI', moneda: 'CRC', correo_asunto: null, correo_cuerpo: null }
const borrador = () => borradorDe(clinica, ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA)

test('regla: Guardar exige nombre, moneda y nomenclatura (el idioma no existe en la app y no se inventa)', () => {
  assert.deepEqual(problemasDe('general', borrador()), [])
  const sin = { ...borrador(), nombre: '  ', moneda: '', nomenclatura: 'x' }
  assert.deepEqual(problemasDe('general', sin).map((p) => p.campo), ['nombre', 'moneda', 'nomenclatura'])
  assert.equal(lineaDeFaltantes(problemasDe('general', sin)), 'Falta: nombre de la clínica, moneda, numeración de los dientes.', 'el botón gris explica qué falta (excepción de accesibilidad)')
})

test('un correo mal escrito no pasa pero tampoco se confunde con un dato que falta', () => {
  const p = problemasDe('general', { ...borrador(), correo: 'sin-arroba' })
  assert.equal(p[0].falta, false)
  assert.match(lineaDeFaltantes(p), /^Revise: correo/)
  assert.deepEqual(problemasDe('general', { ...borrador(), correo: '' }), [], 'el correo es opcional')
})

test('revisión, tercera pasada: guardar SIN subir un logo nuevo no borra el logo (el sistema de referencia manda logo null y su servidor lo toma como "sin cambio"); aquí no se manda logo_path', () => {
  const b = { ...borrador(), nombre: 'Otro nombre' }
  const c = cambiosDe('general', clinica, b)
  assert.deepEqual(c, { nombre: 'Otro nombre' })
  assert.ok(!('logo_path' in c), 'ni vacío ni nulo: la clave ni existe')
  assert.ok(!('logo_path' in cambiosDe('general', { ...clinica, logo_path: null }, b)))
})

test('con un logo recién subido sí se manda su ruta', () => {
  assert.deepEqual(cambiosDe('general', clinica, borrador(), 'c1/logo/logo-2.jpg'), { logo_path: 'c1/logo/logo-2.jpg' })
})

test('regla: el logo acepta JPG o PNG (por nombre, sin importar mayúsculas); lo demás se rechaza en español', () => {
  assert.equal(problemaDelLogo('Logo.PNG', 'image/png', 10), null)
  assert.equal(problemaDelLogo('a.jpeg', 'image/jpeg', 10), null)
  assert.equal(problemaDelLogo('a.jpg', '', 10), null, 'si el navegador no dice el tipo, vale el nombre')
  assert.match(problemaDelLogo('a.gif', 'image/gif', 10) ?? '', /JPG o PNG/)
  assert.match(problemaDelLogo('a.webp', 'image/webp', 10) ?? '', /JPG o PNG/)
  assert.match(problemaDelLogo('a.png', 'image/gif', 10) ?? '', /JPG o PNG/, 'un nombre .png con otro contenido declarado no entra')
  assert.match(problemaDelLogo('a.png', 'image/png', MAX_LOGO + 1) ?? '', /2 MB/)
})

test('revisión, tercera pasada: 10 muestras fijas y además color libre; "actual" se arma con lo GUARDADO y no desaparece al probar otra', () => {
  assert.equal(COLORES.length, 10)
  assert.equal(coloresParaElegir('#3EA8C9').length, 10)
  const conOtro = coloresParaElegir('#2aa9a6')
  assert.equal(conOtro.length, 11)
  assert.equal(conOtro[0].hex, '#2AA9A6', 'el actual va primero, para que siga marcado')
  assert.equal(coloresParaElegir(null)[0].hex, COLOR_POR_DEFECTO)
  assert.deepEqual(coloresParaElegir('#2AA9A6'), coloresParaElegir('#2AA9A6'), 'depende solo de lo guardado: probar otra muestra no lo quita')
  assert.deepEqual(cambiosDe('general', clinica, borrador()), {}, 'abrir y guardar sin tocar el color no lo cambia ni lo escribe')
  assert.deepEqual(cambiosDe('general', { ...clinica, color: null }, { ...borrador(), color: null }), {}, 'sin color guardado sigue sin color (el documento usa el de fábrica)')
  assert.deepEqual(cambiosDe('general', clinica, { ...borrador(), color: '#abcdef' }), { color: '#ABCDEF' }, 'color libre: se guarda en mayúsculas')
  assert.equal(problemasDe('general', { ...borrador(), color: 'rojo' })[0].campo, 'color', 'solo hexadecimal de 6 dígitos (la base lo exige)')
})

test('abrir la ventana con datos viejos (espacios al final, vacío en vez de nulo) no cuenta como cambio', () => {
  const vieja = { ...clinica, nombre: 'Clínica Pérez  ', direccion: '', contacto: '2556-0000 ', texto_impuestos: '  ', correo_asunto: 'Su plan ', correo_cuerpo: null }
  const b = borradorDe(vieja, ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA)
  assert.equal(hayCambiosEnAlgunaSeccion(vieja, b), false)
  assert.deepEqual(cambiosDe('general', vieja, { ...b, nombre: 'Nueva' }), { nombre: 'Nueva' })
})

test('cada sección guarda solo lo suyo y solo lo que cambió (guardar por sección)', () => {
  const b = { ...borrador(), nombre: 'X', vigencia_dias: '45', correos_ayuda: false }
  assert.deepEqual(cambiosDe('general', clinica, b), { nombre: 'X' })
  assert.deepEqual(cambiosDe('documento', clinica, b), { vigencia_dias: 45 })
  assert.deepEqual(cambiosDe('avisos', clinica, b), { correos_ayuda: false })
  assert.deepEqual(cambiosDe('correo', clinica, b), {}, 'el texto de fábrica sin tocar se guarda como nulo, igual que lo guardado: sin cambio')
  assert.deepEqual(cambiosDe('correo', clinica, { ...b, asunto: 'Su plan' }), { correo_asunto: 'Su plan' })
})

test('documento: los números se validan y se guardan como números', () => {
  assert.deepEqual(problemasDe('documento', { ...borrador(), vigencia_dias: '0', prima_cuotas_pct: '101', meses_cuotas: '61' }).map((p) => p.campo), ['vigencia_dias', 'prima_cuotas_pct', 'meses_cuotas'])
  assert.equal(problemasDe('documento', { ...borrador(), vigencia_dias: '' })[0].falta, true)
  assert.deepEqual(problemasDe('documento', { ...borrador(), prima_cuotas_pct: '0' }), [], 'prima de 0 % es válida')
})

test('hay cambios sin guardar: lo decide si cerrar pregunta "¿Descartar los cambios?" (falla de el sistema de referencia que no se copia: perder lo escrito sin avisar)', () => {
  const b = borrador()
  assert.equal(hayCambiosEnAlgunaSeccion(clinica, b), false, 'sin cambios, cierra directo')
  assert.equal(hayCambiosEnAlgunaSeccion(clinica, { ...b, direccion: '  ' }), false, 'espacios en un campo vacío no son un cambio')
  assert.equal(hayCambiosEnAlgunaSeccion(clinica, { ...b, hoja: 'a4' }), true)
  assert.equal(hayCambios('general', clinica, { ...b, logoNuevo: true }), true, 'un logo elegido y sin subir cuenta')
  assert.equal(hayCambios('documento', clinica, { ...b, logoNuevo: true }), false, 'pero es de la sección General')
})
