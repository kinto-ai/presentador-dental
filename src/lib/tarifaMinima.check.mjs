// Tarifa mínima del Colegio (Bloque 3, spec §5 punto 5 y §9). Por qué importa: cobrar menos que la tarifa mínima es un riesgo ético para el doctor
// si queda por escrito y firmado (Código de Ética): la comparación tiene que usar el precio FINAL, ya con los descuentos, o el aviso no avisa
// justo cuando hace falta. La regla de qué hacer con el aviso (bloquear, avisar o nada) la decide el Dr.: aquí solo se detecta.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { revisarTarifas } from './tarifaMinima.ts'
import { totalItem } from './totales.ts'

const etapa = (id, orden, descuento = null) => ({ id, orden, nombre: `Etapa ${orden}`, descuento })
const item = (id, etapaId, precio, extra = {}) => ({ id, etapaId, tratamientoId: `t-${id}`, nombre: `Tratamiento ${id}`, unidad: 'unidad', precio, cantidad: 1, opcional: false, ...extra })
const MAPEO = { 't-brackets': ['10.10'], 't-resina': ['3.3'], 't-orto': ['10.10+24x10.1'] }
const TARIFAS = { '10.10': { minimo: 1100000 }, '3.3': { minimo: 43000 }, '10.10+24x10.1': { minimo: 1084000 } }
const brackets = (extra = {}) => item('brackets', 'e1', 1200000, { tratamientoId: 't-brackets', nombre: 'Brackets', ...extra })
const contado = { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }

test('brackets de ₡1.200.000 con 10% de descuento de etapa quedan en ₡1.080.000, bajo el mínimo de ₡1.100.000: una alerta', () => {
  const r = revisarTarifas([etapa('e1', 1, contado)], [brackets()], MAPEO, TARIFAS)
  assert.deepEqual(r, [{ itemId: 'brackets', nombre: 'Brackets', precioFinal: 1080000, minimo: 1100000 }])
})

test('sin descuento el mismo precio no da alerta (es mayor que el mínimo)', () => {
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [brackets()], MAPEO, TARIFAS), [])
})

test('exactamente en el mínimo no es una alerta: solo "por debajo" lo es', () => {
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [brackets({ precio: 1100000 })], MAPEO, TARIFAS), [])
})

test('un descuento de monto se reparte en proporción al ítem (el ítem grande carga la parte grande)', () => {
  const items = [brackets(), item('otro', 'e1', 30000)]
  const monto = { nombre: 'Cortesía', tipo: 'monto', valor: 150000 }
  const r = revisarTarifas([etapa('e1', 1, monto)], items, MAPEO, TARIFAS)
  assert.equal(r.length, 1)
  assert.equal(r[0].precioFinal, Math.round((1200000 * (1230000 - 150000)) / 1230000))
  assert.equal(r[0].precioFinal, 1053659)
})

test('un tratamiento sin línea en la tabla (o con una línea que ya no existe) no da alerta, aunque cueste ₡1', () => {
  assert.deepEqual(revisarTarifas([etapa('e1', 1, contado)], [item('x', 'e1', 1, { tratamientoId: 't-sin-linea' })], MAPEO, TARIFAS), [])
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [item('x', 'e1', 1, { tratamientoId: 't-resina' })], { 't-resina': ['9.99'] }, TARIFAS), [])
})

test('ortodoncia en cuotas se compara por el total (prima más mensualidades) contra el mínimo total', () => {
  const orto = (cuotas) => item('orto', 'e1', 1300000, { tratamientoId: 't-orto', nombre: 'Brackets en cuotas', unidad: 'cuotas', cuotas })
  const bajo = revisarTarifas([etapa('e1', 1)], [orto({ prima: 150000, mensualidad: 45000, meses: 18 })], MAPEO, TARIFAS)
  assert.deepEqual(bajo, [{ itemId: 'orto', nombre: 'Brackets en cuotas', precioFinal: 960000, minimo: 1084000 }])
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [orto({ prima: 300000, mensualidad: 50000, meses: 18 })], MAPEO, TARIFAS), [])
  // la tarifa mínima mira el precio de contado: el descuento de la etapa lo baja aunque no cambie las cuotas
  assert.equal(revisarTarifas([etapa('e1', 1, contado)], [orto({ prima: 300000, mensualidad: 50000, meses: 18 })], MAPEO, TARIFAS).length, 1)
})

test('se compara el precio de UNA unidad (por diente): dos resinas de ₡43.000 con 10% quedan en ₡38.700 cada una', () => {
  const r = revisarTarifas([etapa('e1', 1, contado)], [item('resina', 'e1', 43000, { tratamientoId: 't-resina', unidad: 'diente', cantidad: 2 })], MAPEO, TARIFAS)
  assert.deepEqual(r.map((a) => [a.precioFinal, a.minimo]), [[38700, 43000]])
})

test('el descuento del plan entero también cuenta, encima del de la etapa', () => {
  const plan = { nombre: 'Referido', tipo: 'porcentaje', valor: 5 }
  const sinPlan = revisarTarifas([etapa('e1', 1)], [brackets({ precio: 1150000 })], MAPEO, TARIFAS, null)
  assert.deepEqual(sinPlan, [])
  const conPlan = revisarTarifas([etapa('e1', 1)], [brackets({ precio: 1150000 })], MAPEO, TARIFAS, plan)
  assert.equal(conPlan[0].precioFinal, 1092500)
})

test('un opcional se juzga con lo que pagaría si lo toma; un ítem obligatorio, con el descuento más fuerte que le toca', () => {
  const monto = { nombre: 'Promo', tipo: 'monto', valor: 100000 }
  const items = [item('a', 'e1', 500000, { tratamientoId: 't-a' }), item('b', 'e1', 200000, { tratamientoId: 't-b', opcional: true })]
  const mapeo = { 't-a': ['A'], 't-b': ['B'] }
  const tarifas = { A: { minimo: 450000 }, B: { minimo: 180000 } }
  const r = revisarTarifas([etapa('e1', 1, monto)], items, mapeo, tarifas)
  // sin el opcional, A paga 500.000 - 100.000 = 400.000; con él, el descuento se reparte y B queda en 171.429
  assert.deepEqual(r.map((a) => [a.itemId, a.precioFinal]), [['a', 400000], ['b', 171429]])
})

test('si el descuento deja la etapa en cero, el precio final es 0 y hay alerta (nunca negativo)', () => {
  const r = revisarTarifas([etapa('e1', 1, { nombre: 'Regalo', tipo: 'monto', valor: 9999999 })], [brackets()], MAPEO, TARIFAS)
  assert.deepEqual(r.map((a) => a.precioFinal), [0])
})

test('si el tratamiento tiene varias líneas en la tabla se usa la de mayor mínimo (la más exigente)', () => {
  const r = revisarTarifas([etapa('e1', 1)], [item('x', 'e1', 50000, { tratamientoId: 't-x' })], { 't-x': ['3.3', '10.10'] }, TARIFAS)
  assert.deepEqual(r.map((a) => a.minimo), [1100000])
})

test('la alerta usa el mismo total que el plan (totalItem), no uno propio', () => {
  const i = item('x', 'e1', 1000, { tratamientoId: 't-resina', cantidad: 3, unidad: 'diente' })
  assert.equal(totalItem(i), 3000)
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [i], MAPEO, TARIFAS).map((a) => a.precioFinal), [1000])
})

// ── Bloque C (v1.1.0): descuento por línea y línea libre ─────────────────────────────────────────
test('el descuento de la línea cuenta: brackets de ₡1.200.000 con 10% de línea (₡1.080.000) quedan bajo el mínimo de ₡1.100.000 y el aviso salta, aunque la etapa no tenga descuento', () => {
  const r = revisarTarifas([etapa('e1', 1)], [brackets({ descuento: contado })], MAPEO, TARIFAS)
  assert.deepEqual(r, [{ itemId: 'brackets', nombre: 'Brackets', precioFinal: 1080000, minimo: 1100000 }])
})

test('descuento de línea y de etapa se acumulan: 5% de línea y 5% de etapa dejan ₡1.200.000 en ₡1.083.000 (no se cuenta dos veces ni se pierde uno)', () => {
  const cinco = { nombre: 'Promo', tipo: 'porcentaje', valor: 5 }
  const r = revisarTarifas([etapa('e1', 1, cinco)], [brackets({ descuento: cinco }), item('otro', 'e1', 30000)], MAPEO, TARIFAS)
  // línea: 1.140.000 + 30.000 = 1.170.000; etapa 5% = 1.111.500; brackets = 1.140.000 * (1.111.500 / 1.170.000)
  assert.equal(r.length, 1)
  assert.equal(r[0].precioFinal, Math.round(1140000 * (1111500 / 1170000)))
})

test('en cuotas la comparación usa el precio de contado ya descontado: 10% de línea sobre ₡1.200.000 en cuotas da ₡1.080.000, bajo el mínimo', () => {
  const orto = item('orto', 'e1', 1300000, { tratamientoId: 't-orto', nombre: 'Brackets en cuotas', unidad: 'cuotas', cuotas: { prima: 300000, mensualidad: 50000, meses: 18 }, descuento: contado })
  const r = revisarTarifas([etapa('e1', 1)], [orto], MAPEO, TARIFAS)
  assert.deepEqual(r, [{ itemId: 'orto', nombre: 'Brackets en cuotas', precioFinal: 1080000, minimo: 1084000 }])
  assert.deepEqual(revisarTarifas([etapa('e1', 1)], [{ ...orto, descuento: null }], MAPEO, TARIFAS), [], 'sin descuento, ₡1.200.000 está sobre el mínimo')
})

test('una línea libre (sin tratamiento) no tiene tarifa del Colegio: queda sin comparar, sin error, aunque cueste ₡1', () => {
  const libre = item('libre', 'e1', 1, { tratamientoId: null, nombre: 'Valoración' })
  assert.deepEqual(revisarTarifas([etapa('e1', 1, contado)], [libre], MAPEO, TARIFAS), [])
  // y no estorba a las demás líneas del plan
  assert.equal(revisarTarifas([etapa('e1', 1, contado)], [libre, brackets()], MAPEO, TARIFAS).length, 1)
})

test('con descuento de línea, de etapa y de plan sobre cuotas, la tarifa mínima compara el precio de contado ya descontado (₡1.006.885), no el total en cuotas (₡1.200.000, que estaría sobre el mínimo)', () => {
  const orto = item('orto', 'e1', 1300000, { tratamientoId: 't-orto', nombre: 'Brackets en cuotas', unidad: 'cuotas', cuotas: { prima: 240000, mensualidad: 40000, meses: 24 }, descuento: contado })
  const e1 = etapa('e1', 1, { nombre: 'Promo', tipo: 'porcentaje', valor: 5 })
  const plan = { nombre: 'Referido', tipo: 'monto', valor: 20000 }
  // contado del plan: (1.080.000 + 50.000) -5% -20.000 = 1.053.500; los brackets pesan 1.080.000 de 1.130.000 -> 1.080.000 * 1.053.500 / 1.130.000
  const r = revisarTarifas([e1], [orto, item('otro', 'e1', 50000)], MAPEO, TARIFAS, plan)
  assert.deepEqual(r, [{ itemId: 'orto', nombre: 'Brackets en cuotas', precioFinal: 1006885, minimo: 1084000 }])
  assert.equal(r[0].precioFinal, Math.round((1080000 * 1053500) / 1130000))
})
