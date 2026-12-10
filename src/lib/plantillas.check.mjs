// Plantillas de plan (Bloque 3, spec §5 punto 9). Por qué importan: "Brackets metálicos 18 meses" se aplica a un paciente nuevo en un clic, y ese
// presupuesto nuevo tiene que salir con los precios de HOY del catálogo (no con los de cuando se guardó la plantilla) ni con los dientes de otro paciente.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contenidoDePlan, filasDePlantilla } from './plantillas.ts'

const etapas = [
  { id: 'e2', orden: 2, nombre: 'Contención', descripcion: 'Retenedores', descuento: null },
  { id: 'e1', orden: 1, nombre: 'Corrección', descripcion: null, descuento: { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 } },
]
const items = [
  { id: 'i3', etapa_id: 'e2', tratamiento_id: 't-blanq', nombre: 'Blanqueamiento', unidad: 'unidad', precio: 150000, cantidad: 1, dientes: [], opcional: true, prima: null, mensualidad: null, meses: null, orden: 2, nota: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null },
  { id: 'i1', etapa_id: 'e1', tratamiento_id: 't-brackets', nombre: 'Brackets', unidad: 'cuotas', precio: 1300000, cantidad: 1, dientes: [], opcional: false, prima: 300000, mensualidad: 50000, meses: 18, orden: 1, nota: 'Incluye 24 controles mensuales', descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10 },
  { id: 'i2', etapa_id: 'e1', tratamiento_id: 't-resina', nombre: 'Resina simple', unidad: 'diente', precio: 50000, cantidad: 2, dientes: [36, 47], opcional: false, prima: null, mensualidad: null, meses: null, orden: 2, nota: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null },
]
const descuentoPlan = { nombre: 'Referido', tipo: 'monto', valor: 20000 }

test('guardar un plan como plantilla conserva etapas, ítems, opcionales, cuotas y descuentos, en su orden, pero no precios ni dientes', () => {
  const c = contenidoDePlan(etapas, items, descuentoPlan)
  assert.deepEqual(c.etapas.map((e) => e.nombre), ['Corrección', 'Contención'])
  assert.deepEqual(c.etapas[0].descuento, { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 })
  assert.deepEqual(c.etapas[0].items, [
    { tratamientoId: 't-brackets', cantidad: 1, opcional: false, cuotas: { prima: 300000, mensualidad: 50000, meses: 18 }, descuento: { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }, nota: 'Incluye 24 controles mensuales' },
    { tratamientoId: 't-resina', cantidad: 2, opcional: false, cuotas: null, descuento: null, nota: null },
  ])
  assert.deepEqual(c.etapas[1].items, [{ tratamientoId: 't-blanq', cantidad: 1, opcional: true, cuotas: null, descuento: null, nota: null }])
  assert.deepEqual(c.descuento, descuentoPlan)
  const texto = JSON.stringify(c)
  assert.ok(!texto.includes('150000') && !texto.includes('36') && !texto.includes('47'), 'ni el precio de entonces ni los dientes de aquel paciente')
})

const catalogo = (cambios = {}) => [
  { id: 't-brackets', nombre: 'Ortodoncia con brackets metálicos', unidad: 'cuotas', precio: 1400000 },
  { id: 't-resina', nombre: 'Resina simple', unidad: 'diente', precio: 55000 },
  { id: 't-blanq', nombre: 'Blanqueamiento en consultorio', unidad: 'unidad', precio: 160000 },
].map((t) => ({ ...t, ...(cambios[t.id] ?? {}) }))

test('usar la plantilla trae el nombre, la unidad y el precio ACTUALES del catálogo', () => {
  const r = filasDePlantilla(contenidoDePlan(etapas, items, descuentoPlan), catalogo())
  const resina = r.etapas[0].items[1]
  assert.deepEqual([resina.nombre, resina.unidad, resina.precio, resina.cantidad, resina.dientes, resina.orden], ['Resina simple', 'diente', 55000, 2, [], 2])
  assert.equal(r.etapas[1].items[0].precio, 160000)
  assert.equal(r.etapas[1].items[0].opcional, true)
  assert.equal(r.omitidos, 0)
  assert.deepEqual(r.descuento, descuentoPlan)
  assert.deepEqual(r.etapas.map((e) => [e.nombre, e.descripcion, e.orden]), [['Corrección', null, 1], ['Contención', 'Retenedores', 2]])
})

test('las cuotas guardadas se conservan (prima, mensualidad y meses); si el catálogo ya no lo trata como cuotas, se quitan', () => {
  const c = contenidoDePlan(etapas, items, null)
  const brackets = filasDePlantilla(c, catalogo()).etapas[0].items[0]
  assert.deepEqual([brackets.unidad, brackets.prima, brackets.mensualidad, brackets.meses], ['cuotas', 300000, 50000, 18])
  const cambiado = filasDePlantilla(c, catalogo({ 't-brackets': { unidad: 'unidad' } })).etapas[0].items[0]
  assert.deepEqual([cambiado.unidad, cambiado.prima, cambiado.mensualidad, cambiado.meses], ['unidad', null, null, null])
})

test('si un tratamiento pasó a ser de cuotas después de guardar la plantilla, nace con cuotas que suman su precio', () => {
  const c = contenidoDePlan(etapas, items, null)
  const r = filasDePlantilla(c, catalogo({ 't-resina': { unidad: 'cuotas', precio: 360000 } })).etapas[0].items[1]
  assert.equal(r.unidad, 'cuotas')
  assert.equal(r.prima + r.mensualidad * r.meses, 360000)
  assert.equal(r.cantidad, 1)
})

test('una línea de cuotas nueva en una plantilla arranca con la prima y los meses de la clínica (25% y 18 meses sobre ₡360.000: prima ₡90.000 y 18 de ₡15.000); sin ajustes, los de fábrica (20% y 24 meses)', () => {
  const c = contenidoDePlan(etapas, items, null)
  const cat = catalogo({ 't-resina': { unidad: 'cuotas', precio: 360000 } })
  const de = (reparto) => filasDePlantilla(c, cat, reparto).etapas[0].items[1]
  const clinica = de({ primaPct: 25, meses: 18 })
  assert.deepEqual([clinica.prima, clinica.mensualidad, clinica.meses], [90000, 15000, 18])
  const fabrica = de(undefined)
  assert.deepEqual([fabrica.prima, fabrica.mensualidad, fabrica.meses], [72000, 12000, 24])
  const brackets = filasDePlantilla(c, cat, { primaPct: 25, meses: 18 }).etapas[0].items[0]
  assert.deepEqual([brackets.prima, brackets.mensualidad, brackets.meses], [300000, 50000, 18], 'las cuotas que la plantilla ya traía no se tocan')
})

test('un tratamiento que la clínica borró del catálogo se omite y se cuenta, sin romper el resto', () => {
  const sinBlanq = catalogo().filter((t) => t.id !== 't-blanq')
  const r = filasDePlantilla(contenidoDePlan(etapas, items, null), sinBlanq)
  assert.equal(r.omitidos, 1)
  assert.equal(r.etapas[1].items.length, 0)
  assert.equal(r.etapas[0].items.length, 2)
})

test('una plantilla sin etapas, o sin descuento, se aplica sin errores', () => {
  const vacio = contenidoDePlan([], [], null)
  assert.deepEqual(filasDePlantilla(vacio, catalogo()), { etapas: [], descuento: null, omitidos: 0 })
})

// ── Bloque C (v1.1.0): descuento y nota por línea, y línea libre ─────────────────────────────────
test('usar la plantilla conserva el descuento y la nota de cada línea (si no, el plan nuevo saldría sin lo que la clínica puso a propósito)', () => {
  const brackets = filasDePlantilla(contenidoDePlan(etapas, items, null), catalogo()).etapas[0].items[0]
  assert.deepEqual([brackets.descuento_nombre, brackets.descuento_tipo, brackets.descuento_valor, brackets.nota], ['Pago de contado', 'porcentaje', 10, 'Incluye 24 controles mensuales'])
  const resina = filasDePlantilla(contenidoDePlan(etapas, items, null), catalogo()).etapas[0].items[1]
  assert.deepEqual([resina.descuento_nombre, resina.descuento_tipo, resina.descuento_valor, resina.nota], [null, null, null, null])
})

const libre = { id: 'i9', etapa_id: 'e1', tratamiento_id: null, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden: 3, nota: 'Se descuenta si inicia el tratamiento', descuento_nombre: null, descuento_tipo: null, descuento_valor: null }

test('una línea libre se guarda en la plantilla con sus propios datos (no hay catálogo de dónde sacarlos) y vuelve igual, aunque el catálogo cambie', () => {
  const c = contenidoDePlan(etapas, [...items, libre], null)
  assert.deepEqual(c.etapas[0].items[2], { tratamientoId: null, cantidad: 1, opcional: false, cuotas: null, descuento: null, nota: 'Se descuenta si inicia el tratamiento', libre: { nombre: 'Valoración', unidad: 'unidad', precio: 25000 } })
  const r = filasDePlantilla(c, catalogo())
  assert.equal(r.omitidos, 0, 'una línea libre no es un tratamiento borrado del catálogo')
  const v = r.etapas[0].items[2]
  assert.deepEqual([v.tratamiento_id, v.nombre, v.unidad, v.precio, v.nota, v.orden], [null, 'Valoración', 'unidad', 25000, 'Se descuenta si inicia el tratamiento', 3])
})

test('una plantilla guardada antes de la 1.1.0 (sin descuento ni nota en sus líneas) se sigue pudiendo usar', () => {
  const vieja = { descuento: null, etapas: [{ nombre: 'E', descripcion: null, descuento: null, items: [{ tratamientoId: 't-resina', cantidad: 1, opcional: false, cuotas: null }] }] }
  const r = filasDePlantilla(vieja, catalogo()).etapas[0].items[0]
  assert.deepEqual([r.descuento_nombre, r.descuento_tipo, r.descuento_valor, r.nota], [null, null, null, null])
})

test('una línea que vino de Valores (sin tratamiento ligado) conserva su clave de dibujo al guardarse como plantilla y al usarla: si no, el documento dejaría de dibujar esa corona', () => {
  const deValores = { ...libre, id: 'i10', nombre: 'Corona', unidad: 'diente', precio: 300000, nota: null, dibujo: 'corona' }
  const c = contenidoDePlan(etapas, [...items, deValores], null)
  assert.deepEqual(c.etapas[0].items[2].libre, { nombre: 'Corona', unidad: 'diente', precio: 300000, dibujo: 'corona' })
  assert.equal(filasDePlantilla(c, catalogo()).etapas[0].items[2].dibujo, 'corona')
  // una línea libre de verdad (sin clave) sigue sin inventarle una
  assert.equal('dibujo' in contenidoDePlan(etapas, [...items, libre], null).etapas[0].items[2].libre, false)
})
