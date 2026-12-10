// Cálculo de montos del plan (Bloque 3). Por qué importa: los montos que el paciente lee y firma salen de aquí; un total negativo,
// un opcional sumado como seguro o un descuento aplicado dos veces es un presupuesto que la clínica tendría que desmentir.
// Los números son los de la prueba real del 2-nov (brackets con descuento de contado, contención y blanqueamiento opcional).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { montoDescuento, totalItem, netoItem, calcularPlan, calcularPlanEnCuotas, cuotasPorDefecto, repartirPrecioTotal, textoTotalEnCuotas } from './totales.ts'

const item = (id, etapaId, precio, extra = {}) => ({ id, etapaId, unidad: 'unidad', precio, cantidad: 1, opcional: false, ...extra })
const etapa = (id, orden, descuento = null) => ({ id, orden, nombre: `Etapa ${orden}`, descuento })
const contado = { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }

const E1 = etapa('e1', 1, contado)
const E2 = etapa('e2', 2)
const ITEMS = [
  item('brackets', 'e1', 1200000),
  item('resina', 'e1', 30000),
  item('contencion', 'e2', 80000),
  item('blanqueamiento', 'e2', 150000, { opcional: true }),
]

test('un ítem vale precio por cantidad; en cuotas vale la prima más las mensualidades (no el precio del catálogo)', () => {
  assert.equal(totalItem(item('a', 'e1', 75000, { cantidad: 2, unidad: 'diente' })), 150000)
  const cuotas = item('o', 'e1', 1300000, { unidad: 'cuotas', cuotas: { prima: 150000, mensualidad: 45000, meses: 18 } })
  assert.equal(totalItem(cuotas), 960000)
})

test('la etapa 1 con 10% de "Pago de contado": bruto 1.230.000, neto 1.107.000', () => {
  const r = calcularPlan([E1], ITEMS.filter((i) => i.etapaId === 'e1'), null)
  assert.deepEqual(r.etapas[0], { etapaId: 'e1', bruto: { min: 1230000, max: 1230000 }, lineas: { min: 1230000, max: 1230000 }, neto: { min: 1107000, max: 1107000 } })
})

test('un opcional no entra en el mínimo pero sí en el máximo: etapa 2 es 80.000 a 230.000', () => {
  const r = calcularPlan([E2], ITEMS.filter((i) => i.etapaId === 'e2'), null)
  assert.deepEqual(r.etapas[0].neto, { min: 80000, max: 230000 })
})

test('el plan completo da el rango que el paciente verá: 1.187.000 a 1.337.000', () => {
  const r = calcularPlan([E1, E2], ITEMS, null)
  assert.deepEqual(r.bruto, { min: 1310000, max: 1460000 })
  assert.deepEqual(r.neto, { min: 1187000, max: 1337000 })
  assert.deepEqual(r.etapas.map((e) => e.etapaId), ['e1', 'e2'])
})

test('las etapas se calculan en su orden, no en el orden del arreglo', () => {
  const r = calcularPlan([E2, E1], ITEMS, null)
  assert.deepEqual(r.etapas.map((e) => e.etapaId), ['e1', 'e2'])
})

test('un descuento de monto mayor que la etapa la deja en cero, nunca negativa', () => {
  const r = calcularPlan([etapa('e1', 1, { nombre: 'Cortesía', tipo: 'monto', valor: 50000 })], [item('resina', 'e1', 30000)], null)
  assert.deepEqual(r.etapas[0].neto, { min: 0, max: 0 })
  assert.deepEqual(r.neto, { min: 0, max: 0 })
})

test('un porcentaje de más de 100 tampoco pasa de cero', () => {
  const r = calcularPlan([etapa('e1', 1, { nombre: 'Error', tipo: 'porcentaje', valor: 150 })], [item('resina', 'e1', 30000)], null)
  assert.deepEqual(r.neto, { min: 0, max: 0 })
})

test('una etapa toda opcional va de ₡0 a su total', () => {
  const r = calcularPlan([etapa('e1', 1)], [item('blanqueamiento', 'e1', 150000, { opcional: true })], null)
  assert.deepEqual(r.etapas[0].neto, { min: 0, max: 150000 })
  assert.deepEqual(r.neto, { min: 0, max: 150000 })
})

test('el descuento de etapa se aplica a mínimo y máximo por separado (el monto se resta de cada uno)', () => {
  const r = calcularPlan([etapa('e1', 1, { nombre: 'Promo', tipo: 'monto', valor: 100000 })], [item('a', 'e1', 500000), item('b', 'e1', 200000, { opcional: true })], null)
  assert.deepEqual(r.etapas[0].neto, { min: 400000, max: 600000 })
})

test('el porcentaje se redondea al colón', () => {
  const r = calcularPlan([etapa('e1', 1, { nombre: 'Promo', tipo: 'porcentaje', valor: 15 })], [item('a', 'e1', 33333)], null)
  assert.equal(r.etapas[0].neto.min, 33333 - Math.round(33333 * 0.15)) // 28333
  assert.equal(r.etapas[0].neto.min, 28333)
})

test('el descuento del plan va sobre los netos de las etapas (después de sus descuentos), no sobre el bruto', () => {
  const r = calcularPlan([E1, E2], ITEMS, { nombre: 'Referido', tipo: 'porcentaje', valor: 10 })
  assert.deepEqual(r.bruto, { min: 1310000, max: 1460000 }, 'el bruto no cambia')
  assert.deepEqual(r.neto, { min: 1187000 - 118700, max: 1337000 - 133700 })
})

test('un descuento de monto del plan mayor que el total deja ₡0 en el mínimo y no negativo en ninguno', () => {
  const r = calcularPlan([E2], ITEMS.filter((i) => i.etapaId === 'e2'), { nombre: 'Cortesía', tipo: 'monto', valor: 100000 })
  assert.deepEqual(r.neto, { min: 0, max: 130000 })
})

test('un plan sin etapas ni ítems suma cero', () => {
  assert.deepEqual(calcularPlan([], [], null).neto, { min: 0, max: 0 })
})

test('un ítem en cuotas entra al plan por su total, y como opcional sólo al máximo', () => {
  const orto = item('o', 'e1', 1300000, { unidad: 'cuotas', cuotas: { prima: 150000, mensualidad: 45000, meses: 18 } })
  assert.deepEqual(calcularPlan([etapa('e1', 1)], [orto], null).neto, { min: 960000, max: 960000 })
  assert.deepEqual(calcularPlan([etapa('e1', 1)], [{ ...orto, opcional: true }], null).neto, { min: 0, max: 960000 })
})

test('montos de 8 cifras no se rompen ni pierden precisión', () => {
  const r = calcularPlan([etapa('e1', 1, { nombre: 'x', tipo: 'porcentaje', valor: 10 })], [item('a', 'e1', 12345678, { cantidad: 3 })], null)
  assert.equal(r.bruto.max, 37037034)
  assert.equal(r.neto.max, 37037034 - 3703703)
})

// ── Bloque C (v1.1.0): descuento por línea ───────────────────────────────────────────────────────
const linea10 = { nombre: 'Promo de la casa', tipo: 'porcentaje', valor: 10 }

test('el descuento de línea se resta primero, el de la etapa después y el del plan al final: cada uno sobre lo que dejó el anterior, no sobre el bruto', () => {
  // brackets 1.200.000 con 10% de línea = 1.080.000; más resina 30.000 = 1.110.000; etapa 10% = 999.000; plan 5.000 de monto = 994.000
  const r = calcularPlan(
    [etapa('e1', 1, contado)],
    [item('brackets', 'e1', 1200000, { descuento: linea10 }), item('resina', 'e1', 30000)],
    { nombre: 'Referido', tipo: 'monto', valor: 5000 },
  )
  assert.deepEqual(r.etapas[0], { etapaId: 'e1', bruto: { min: 1230000, max: 1230000 }, lineas: { min: 1110000, max: 1110000 }, neto: { min: 999000, max: 999000 } })
  assert.deepEqual(r.bruto, { min: 1230000, max: 1230000 }, 'el bruto no cambia con ningún descuento')
  assert.deepEqual(r.neto, { min: 994000, max: 994000 })
})

test('un descuento de monto en la línea se resta del total de la línea (precio por cantidad), nunca la deja negativa', () => {
  const resina = item('resina', 'e1', 50000, { cantidad: 3, unidad: 'diente', descuento: { nombre: 'Cortesía', tipo: 'monto', valor: 20000 } })
  assert.equal(netoItem(resina), 130000)
  assert.equal(netoItem({ ...resina, descuento: { nombre: 'Error', tipo: 'monto', valor: 999999 } }), 0)
  assert.equal(netoItem({ ...resina, descuento: null }), 150000, 'sin descuento, el neto es el total')
})

test('un opcional con descuento de línea baja solo el máximo; el mínimo no lo toca', () => {
  const r = calcularPlan([etapa('e1', 1)], [item('a', 'e1', 100000), item('b', 'e1', 150000, { opcional: true, descuento: linea10 })], null)
  assert.deepEqual(r.neto, { min: 100000, max: 235000 })
})

test('en cuotas el descuento de línea solo baja el precio de contado: ₡1.200.000 con 10% da ₡1.080.000 y la prima y las mensualidades siguen siendo las mismas', () => {
  const cuotas = { prima: 300000, mensualidad: 50000, meses: 18 }
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas, descuento: linea10 })
  assert.equal(totalItem(brackets), 1200000, 'lo que suman prima y mensualidades no cambia')
  assert.equal(brackets.cuotas.prima + brackets.cuotas.mensualidad * brackets.cuotas.meses, 1200000)
  assert.equal(netoItem(brackets), 1080000, 'el precio de contado sí')
  assert.deepEqual(calcularPlan([etapa('e1', 1)], [brackets], null).neto, { min: 1080000, max: 1080000 })
  assert.deepEqual(brackets.cuotas, cuotas, 'el cálculo no modifica las cuotas')
})

test('caso A: contado ₡1.130.000 y en cuotas ₡1.250.000 (₡1.200.000 de cuotas + ₡50.000 de la resina); con el blanqueamiento opcional el rango sube igual en los dos extremos', () => {
  const cuotas = { prima: 300000, mensualidad: 50000, meses: 18 }
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas, descuento: linea10 })
  const resina = item('r', 'e1', 50000, { unidad: 'diente' })
  const blanq = item('w', 'e1', 150000, { opcional: true })
  assert.deepEqual(calcularPlan([etapa('e1', 1)], [brackets, resina], null).neto, { min: 1130000, max: 1130000 })
  assert.deepEqual(calcularPlanEnCuotas([etapa('e1', 1)], [brackets, resina], null).neto, { min: 1250000, max: 1250000 })
  assert.deepEqual(calcularPlanEnCuotas([etapa('e1', 1)], [brackets, resina, blanq], null).neto, { min: 1250000, max: 1400000 })
  assert.deepEqual(calcularPlan([etapa('e1', 1)], [brackets, resina, blanq], null).neto, { min: 1130000, max: 1280000 }, 'el total de contado no cambia')
  assert.equal(brackets.descuento, linea10, 'el cálculo no modifica la línea')
})

test('una sola regla: ningún descuento (de línea, de etapa ni de plan) toca la prima ni las mensualidades; el total en cuotas descuenta solo el resto del plan', () => {
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas: { prima: 300000, mensualidad: 50000, meses: 18 }, descuento: linea10 })
  const resina = item('r', 'e1', 50000, { unidad: 'diente', descuento: linea10 })
  assert.deepEqual(calcularPlanEnCuotas([etapa('e1', 1)], [brackets, resina], null).neto, { min: 1245000, max: 1245000 }, 'el 10% de la resina sigue; el de los brackets no')
  assert.deepEqual(calcularPlanEnCuotas([etapa('e1', 1, contado)], [brackets, resina], null).neto, { min: 1240500, max: 1240500 }, 'el 10% de la etapa baja solo la resina ya descontada (45.000 a 40.500)')
  assert.deepEqual(calcularPlanEnCuotas([etapa('e1', 1)], [item('x', 'e1', 100000)], contado).neto, calcularPlan([etapa('e1', 1)], [item('x', 'e1', 100000)], contado).neto, 'sin líneas de cuotas es el mismo total')
})

test('línea + etapa + plan sobre una línea de cuotas y otra normal: contado ₡1.053.500, en cuotas ₡1.227.500, y la diferencia es lo que los descuentos no le quitan a las cuotas', () => {
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas: { prima: 240000, mensualidad: 40000, meses: 24 }, descuento: linea10 })
  const resina = item('r', 'e1', 50000, { unidad: 'diente' })
  const e1 = etapa('e1', 1, { nombre: 'Cortesía', tipo: 'porcentaje', valor: 5 })
  const plan = { nombre: 'Referido', tipo: 'monto', valor: 20000 }
  // contado: (1.080.000 + 50.000) = 1.130.000; etapa 5% quita 56.500 -> 1.073.500; plan quita 20.000 -> 1.053.500
  assert.deepEqual(calcularPlan([e1], [brackets, resina], plan).neto, { min: 1053500, max: 1053500 })
  // en cuotas: resina 50.000; etapa 5% quita 2.500 -> 47.500; plan quita 20.000 -> 27.500; más los brackets enteros 1.200.000
  assert.deepEqual(calcularPlanEnCuotas([e1], [brackets, resina], plan).neto, { min: 1227500, max: 1227500 })
  // diferencia 174.000 = 120.000 del 10% de la línea + 54.000 del 5% de la etapa sobre los brackets: justo lo que los descuentos no bajan de las cuotas
  assert.equal(1227500 - 1053500, 120000 + 54000)
  // con un opcional de ₡150.000 en otra etapa, el rango sube igual en los dos extremos y el descuento del plan se resta de cada uno
  const blanq = item('w', 'e2', 150000, { opcional: true })
  assert.deepEqual(calcularPlan([e1, etapa('e2', 2)], [brackets, resina, blanq], plan).neto, { min: 1053500, max: 1203500 })
  assert.deepEqual(calcularPlanEnCuotas([e1, etapa('e2', 2)], [brackets, resina, blanq], plan).neto, { min: 1227500, max: 1377500 })
})

test('un descuento de monto que el resto del plan no alcanza a absorber se pierde en el total en cuotas: nunca baja las cuotas', () => {
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas: { prima: 240000, mensualidad: 40000, meses: 24 } })
  const e1 = etapa('e1', 1, { nombre: 'Cortesía', tipo: 'monto', valor: 100000 })
  assert.deepEqual(calcularPlan([e1], [brackets], null).neto, { min: 1100000, max: 1100000 }, 'de contado sí baja')
  assert.deepEqual(calcularPlanEnCuotas([e1], [brackets], null).neto, { min: 1200000, max: 1200000 }, 'en cuotas la etapa solo tiene los brackets: no hay dónde descontar')
  assert.deepEqual(calcularPlanEnCuotas([e1], [brackets, item('r', 'e1', 30000)], null).neto, { min: 1200000, max: 1200000 }, 'con una resina de ₡30.000 solo se absorben esos ₡30.000')
})

test('el total en cuotas nunca es menor que el de contado, con cualquier mezcla de descuentos', () => {
  const brackets = (d) => item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas: { prima: 240000, mensualidad: 40000, meses: 24 }, descuento: d })
  const montos = [null, linea10, { nombre: 'x', tipo: 'monto', valor: 333333 }, { nombre: 'y', tipo: 'porcentaje', valor: 33 }]
  for (const dl of montos) for (const de of montos) for (const dp of montos) {
    const items = [brackets(dl), item('r', 'e1', 50001), item('w', 'e2', 150001, { opcional: true })]
    const etapas = [etapa('e1', 1, de), etapa('e2', 2)]
    const a = calcularPlan(etapas, items, dp).neto
    const b = calcularPlanEnCuotas(etapas, items, dp).neto
    assert.ok(b.min >= a.min && b.max >= a.max, JSON.stringify({ dl, de, dp, a, b }))
  }
})

test('cuotas por defecto: ₡1.200.000 con prima del 20% y 24 meses da prima ₡240.000 y 24 de ₡40.000', () => {
  assert.deepEqual(cuotasPorDefecto(1200000), { prima: 240000, mensualidad: 40000, meses: 24 })
})

test('cuotas por defecto: un monto raro como ₡1.234.567 suma exacto (la mensualidad baja al millar y la prima absorbe lo que sobra)', () => {
  const c = cuotasPorDefecto(1234567)
  assert.deepEqual(c, { prima: 250567, mensualidad: 41000, meses: 24 })
  assert.equal(c.prima + c.mensualidad * c.meses, 1234567)
})

test('cuotas por defecto: con los valores de la clínica (25% y 18 meses) el reparto cambia y sigue sumando exacto', () => {
  assert.deepEqual(cuotasPorDefecto(1200000, 18, 25), { prima: 300000, mensualidad: 50000, meses: 18 })
  const c = cuotasPorDefecto(1234567, 18, 25)
  assert.deepEqual(c, { prima: 316567, mensualidad: 51000, meses: 18 })
  assert.equal(c.prima + c.mensualidad * c.meses, 1234567)
})

test('cuotas por defecto: la suma es exacta para muchos precios (una prima negativa o una suma que no cierra sería un presupuesto mal hecho)', () => {
  for (const total of [1, 999, 10000, 99999, 100001, 777777, 1000001, 1234567, 2999999, 5555555, 12345678]) {
    for (const [meses, pct] of [[24, 20], [18, 25], [12, 0], [36, 50], [1, 100], [60, 20]]) {
      const c = cuotasPorDefecto(total, meses, pct)
      assert.equal(c.prima + c.mensualidad * c.meses, total, JSON.stringify({ total, meses, pct, c }))
      assert.ok(c.prima >= 0 && c.mensualidad >= 0 && c.meses === meses)
    }
  }
})

test('"Precio total" no reinicia los meses de la línea: con 12 meses ya puestos, ₡1.200.000 se reparte en 12 (prima 25% de la clínica), y solo una línea sin meses usa los de la clínica', () => {
  const clinica = { meses: 24, primaPct: 25 }
  assert.deepEqual(repartirPrecioTotal(1200000, 12, clinica), { prima: 300000, mensualidad: 75000, meses: 12 })
  assert.deepEqual(repartirPrecioTotal(1200000, null, clinica), { prima: 312000, mensualidad: 37000, meses: 24 }, 'sin meses en la línea, los de la clínica: 900.000 / 24 = 37.500 baja al millar y la prima absorbe lo que sobra (1.200.000 - 888.000)')
})

test('calcularPlanEnCuotas devuelve las dos partes y suman el total: cuotas enteras + resto con sus descuentos', () => {
  const brackets = item('b', 'e1', 1200000, { unidad: 'cuotas', cuotas: { prima: 240000, mensualidad: 40000, meses: 24 }, descuento: linea10 })
  const r = calcularPlanEnCuotas([etapa('e1', 1)], [brackets, item('r', 'e1', 50000), item('w', 'e1', 150000, { opcional: true })], { nombre: 'Plan', tipo: 'porcentaje', valor: 10 })
  assert.deepEqual(r.cuotas, { min: 1200000, max: 1200000 })
  assert.deepEqual(r.resto, { min: 45000, max: 180000 })
  assert.deepEqual(r.neto, { min: 1245000, max: 1380000 })
  const texto = textoTotalEnCuotas([{ nombre: 'Brackets', cuotas: brackets.cuotas, opcional: false }], r)
  assert.equal(texto, 'Si elige pagar la ortodoncia en cuotas: Brackets ₡1.200.000 (prima ₡240.000 y 24 mensualidades de ₡40.000) + resto del plan ₡45.000 a ₡180.000 = ₡1.245.000 a ₡1.380.000.')
})

test('con dos líneas de cuotas el desglose las nombra a las dos y la suma sigue dando el total', () => {
  const a = item('a', 'e1', 1000000, { unidad: 'cuotas', cuotas: { prima: 200000, mensualidad: 40000, meses: 20 } })
  const b = item('b', 'e1', 600000, { unidad: 'cuotas', cuotas: { prima: 120000, mensualidad: 40000, meses: 12 } })
  const r = calcularPlanEnCuotas([etapa('e1', 1, contado)], [a, b, item('r', 'e1', 100000)], null)
  assert.equal(r.neto.min, 1000000 + 600000 + 90000)
  assert.equal(textoTotalEnCuotas([{ nombre: 'Superior', cuotas: a.cuotas, opcional: false }, { nombre: 'Inferior', cuotas: b.cuotas, opcional: false }], r),
    'Si elige pagar la ortodoncia en cuotas: Superior ₡1.000.000 (prima ₡200.000 y 20 mensualidades de ₡40.000) + Inferior ₡600.000 (prima ₡120.000 y 12 mensualidades de ₡40.000) + resto del plan ₡90.000 = ₡1.690.000.')
})

// ── Descuentos: lo que se iguala a el sistema de referencia y lo que se queda propio (decisión del equipo, 17-nov-2026) ─────
test('paridad regla: un porcentaje de 100 deja la etapa en cero y el monto fijo se resta completo, nunca bajo cero', () => {
  const r100 = calcularPlan([etapa('e1', 1, { nombre: 'Todo', tipo: 'porcentaje', valor: 100 })], [item('a', 'e1', 80000)], null)
  assert.deepEqual(r100.neto, { min: 0, max: 0 })
  const fijo = calcularPlan([etapa('e1', 1, { nombre: 'Rebaja', tipo: 'monto', valor: 30000 })], [item('a', 'e1', 80000)], null)
  assert.deepEqual(fijo.neto, { min: 50000, max: 50000 })
})

test('el redondeo al colón SE QUEDA aunque el sistema de referencia no redondea (regla: sin redondeo): 15 % de ₡33.333 descuenta ₡5.000 y no ₡4.999,95, porque el documento solo muestra colones enteros', () => {
  assert.equal(montoDescuento(33333, { nombre: 'x', tipo: 'porcentaje', valor: 15 }), 5000)
  assert.equal(calcularPlan([etapa('e1', 1, { nombre: 'x', tipo: 'porcentaje', valor: 15 })], [item('a', 'e1', 33333)], null).neto.max, 28333)
})

test('un plan viejo guardado con 0 % sigue abriendo y calculando igual que hoy: 0 % no descuenta nada y no da error (la regla de 1 a 100 solo vale al escribir)', () => {
  const cero = { nombre: 'Antiguo', tipo: 'porcentaje', valor: 0 }
  assert.equal(montoDescuento(50000, cero), 0)
  assert.deepEqual(calcularPlan([etapa('e1', 1, cero)], [item('a', 'e1', 50000)], cero).neto, { min: 50000, max: 50000 })
})
