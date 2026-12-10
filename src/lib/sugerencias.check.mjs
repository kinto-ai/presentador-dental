// Sugerencias del plan (Bloque 3). Por qué importan: la asistente arma el plan a partir de lo que se diagnosticó; una sugerencia repetida
// o con el diente equivocado termina como una línea de más en el presupuesto del paciente, y una que falta, como un tratamiento olvidado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sugerir, nombresHallazgosOrtodoncia, hallazgosDeOrtodoncia } from './sugerencias.ts'

const CARIES = 'h-caries'
const RESINA = { id: 't-resina', nombre: 'Resina simple', unidad: 'diente', precio: 50000 }
const COMPLEJA = { id: 't-compleja', nombre: 'Resina compleja', unidad: 'diente', precio: 70000 }
const LIMPIEZA = { id: 't-limpieza', nombre: 'Limpieza con raspado', unidad: 'unidad', precio: 60000 }
const BRACKETS = { id: 't-brackets', nombre: 'Ortodoncia con brackets metálicos', unidad: 'cuotas', precio: 1300000 }
const TRATS = [RESINA, COMPLEJA, LIMPIEZA, BRACKETS]
const REL = [{ hallazgoId: CARIES, tratamientoId: RESINA.id }]

test('caries en 47 y 36 con la relación "caries → resina" sugiere UNA resina con los dos dientes y cantidad 2', () => {
  const r = sugerir([{ hallazgoId: CARIES, dientes: [47, 36] }], REL, TRATS)
  assert.equal(r.length, 1)
  assert.deepEqual(r[0], { tratamientoId: 't-resina', nombre: 'Resina simple', unidad: 'diente', precio: 50000, cantidad: 2, dientes: [36, 47] })
})

test('un hallazgo sin relación no sugiere nada', () => {
  assert.deepEqual(sugerir([{ hallazgoId: 'h-otro', dientes: [11] }], REL, TRATS), [])
})

test('un tratamiento que ya está en el plan no se vuelve a sugerir', () => {
  assert.deepEqual(sugerir([{ hallazgoId: CARIES, dientes: [47] }], REL, TRATS, { yaAgregados: ['t-resina'] }), [])
})

test('dos hallazgos que llevan al mismo tratamiento dan una sola sugerencia, con los dientes de ambos sin repetir', () => {
  const rel = [...REL, { hallazgoId: 'h-filtrada', tratamientoId: RESINA.id }]
  const r = sugerir([{ hallazgoId: CARIES, dientes: [47, 36] }, { hallazgoId: 'h-filtrada', dientes: [36, 11] }], rel, TRATS)
  assert.equal(r.length, 1)
  assert.deepEqual(r[0].dientes, [11, 36, 47])
  assert.equal(r[0].cantidad, 3)
})

test('un hallazgo con varias opciones (resina simple o compleja) sugiere cada una, una vez', () => {
  const rel = [...REL, { hallazgoId: CARIES, tratamientoId: COMPLEJA.id }]
  const r = sugerir([{ hallazgoId: CARIES, dientes: [47] }, { hallazgoId: CARIES, dientes: [26] }], rel, TRATS)
  assert.deepEqual(r.map((s) => s.tratamientoId).sort(), ['t-compleja', 't-resina'])
  assert.ok(r.every((s) => s.cantidad === 2))
})

test('un tratamiento que no se cobra por diente va con cantidad 1 y sin dientes, aunque el hallazgo los tenga', () => {
  const r = sugerir([{ hallazgoId: 'h-gingivitis', dientes: [11, 12, 13] }], [{ hallazgoId: 'h-gingivitis', tratamientoId: LIMPIEZA.id }], TRATS)
  assert.deepEqual(r[0], { tratamientoId: 't-limpieza', nombre: 'Limpieza con raspado', unidad: 'unidad', precio: 60000, cantidad: 1, dientes: [] })
})

test('un tratamiento por diente cuyo hallazgo no tiene dientes va con cantidad 1', () => {
  const r = sugerir([{ hallazgoId: CARIES, dientes: [] }], REL, TRATS)
  assert.equal(r[0].cantidad, 1)
  assert.deepEqual(r[0].dientes, [])
})

test('una relación con un tratamiento que ya no existe (borrado del catálogo) se ignora', () => {
  assert.deepEqual(sugerir([{ hallazgoId: CARIES, dientes: [47] }], [{ hallazgoId: CARIES, tratamientoId: 't-borrado' }], TRATS), [])
})

// Ortodoncia: se marca sin dientes en su sección y se relaciona por nombre con el hallazgo del catálogo.
test('lo marcado en ortodoncia se traduce a los hallazgos del catálogo por su nombre', () => {
  const nombres = nombresHallazgosOrtodoncia({ clase: 'II', problemas: ['apinamiento', 'diastema', 'resalte', 'desvio_linea_media'], perfil: 'convexo', atm: ['bruxismo', 'dolor'] })
  assert.deepEqual(nombres.sort(), ['Apiñamiento dental', 'Bruxismo', 'Desvío de la línea media', 'Espacios entre dientes (diastema)', 'Maloclusión Clase II', 'Perfil facial', 'Resalte aumentado', 'Trastorno de la articulación (ATM)'].sort())
  assert.deepEqual(nombresHallazgosOrtodoncia(null), [])
  assert.deepEqual(nombresHallazgosOrtodoncia({ clase: null, problemas: [], perfil: null, atm: [] }), [])
})

test('hallazgosDeOrtodoncia devuelve los ids de los hallazgos del catálogo con esos nombres, y se salta los que la clínica borró', () => {
  const catalogo = [{ id: 'h-api', nombre: 'Apiñamiento dental' }, { id: 'h-c2', nombre: 'Maloclusión Clase II' }, { id: 'h-caries', nombre: 'Caries' }]
  const ids = hallazgosDeOrtodoncia({ clase: 'II', problemas: ['apinamiento', 'diastema'], perfil: null, atm: [] }, catalogo)
  assert.deepEqual(ids.sort(), ['h-api', 'h-c2'])
})

test('apiñamiento marcado en ortodoncia sugiere el tratamiento relacionado', () => {
  const rel = [{ hallazgoId: 'h-api', tratamientoId: BRACKETS.id }]
  const r = sugerir([], rel, TRATS, { hallazgosOrtodoncia: ['h-api'] })
  assert.equal(r.length, 1)
  assert.deepEqual(r[0], { tratamientoId: 't-brackets', nombre: BRACKETS.nombre, unidad: 'cuotas', precio: 1300000, cantidad: 1, dientes: [] })
})

test('si el mismo hallazgo está marcado en el diagnóstico y en ortodoncia, el tratamiento se sugiere una sola vez', () => {
  const rel = [{ hallazgoId: 'h-api', tratamientoId: BRACKETS.id }]
  const r = sugerir([{ hallazgoId: 'h-api', dientes: [] }], rel, TRATS, { hallazgosOrtodoncia: ['h-api'] })
  assert.equal(r.length, 1)
})

test('dos hallazgos de ortodoncia (clase II y apiñamiento) que llevan a los mismos brackets dan una sola sugerencia', () => {
  const rel = [{ hallazgoId: 'h-api', tratamientoId: BRACKETS.id }, { hallazgoId: 'h-c2', tratamientoId: BRACKETS.id }]
  assert.equal(sugerir([], rel, TRATS, { hallazgosOrtodoncia: ['h-api', 'h-c2'] }).length, 1)
})
