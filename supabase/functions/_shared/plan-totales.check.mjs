// Las cuentas del total que usa el correo (plan-totales.ts, copia para la función) tienen que dar EXACTAMENTE lo mismo que las del PDF y la pantalla (src/lib/totales.ts).
// Por qué importa: si el correo dijera un total distinto del PDF adjunto, la clínica tendría que desmentir su propio presupuesto. Se comparan miles de planes al azar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as copia from './plan-totales.ts'
import * as original from '../../../src/lib/totales.ts'
import { descuentoDe, etapaParaCalculo, itemParaCalculo } from '../../../src/pages/plan/tipos.ts'
import { montosVisibles, opcionesDe } from '../../../src/documento/reporte.ts'
import { rotuloTotal } from '../../../src/lib/fechaYTotal.ts'

// Generador con semilla: la prueba es repetible.
let semilla = 20261116
const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296 }
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1))
const uno = (l) => l[Math.floor(azar() * l.length)]
const descuentoFila = () => (azar() < 0.5 ? { descuento_nombre: null, descuento_tipo: null, descuento_valor: null } : { descuento_nombre: 'Promo', descuento_tipo: uno(['porcentaje', 'monto']), descuento_valor: uno([0, 5, 10, 33, 100, 5000, 150000, 999999]) })

function planAlAzar() {
  const etapas = Array.from({ length: entre(1, 4) }, (_, i) => ({ id: `e${i}`, orden: entre(1, 9), nombre: `Etapa ${i}`, ...descuentoFila() }))
  const items = Array.from({ length: entre(0, 9) }, (_, i) => {
    const cuotas = azar() < 0.3
    return { id: `i${i}`, etapa_id: uno(etapas).id, unidad: cuotas ? 'cuotas' : uno(['unidad', 'diente', 'arcada']), precio: entre(0, 800000), cantidad: entre(1, 8), opcional: azar() < 0.35,
      prima: cuotas && azar() < 0.9 ? entre(0, 400000) : null, mensualidad: cuotas ? entre(0, 90000) : null, meses: cuotas ? entre(1, 36) : null, ...descuentoFila() }
  })
  return { etapas, items, plan: descuentoFila() }
}

test('calcularPlan y calcularPlanEnCuotas dan lo mismo en la copia y en el original, en 3000 planes al azar (con descuentos de línea, etapa y plan, opcionales y cuotas)', () => {
  for (let n = 0; n < 3000; n++) {
    const { etapas, items, plan } = planAlAzar()
    const e1 = etapas.map(etapaParaCalculo), i1 = items.map(itemParaCalculo), d1 = descuentoDe(plan)
    const e2 = etapas.map(copia.etapaParaCalculo), i2 = items.map(copia.itemParaCalculo), d2 = copia.descuentoDe(plan)
    assert.deepEqual(i2, i1, `itemParaCalculo, caso ${n}`)
    assert.deepEqual(e2, e1); assert.deepEqual(d2, d1)
    assert.deepEqual(copia.calcularPlan(e2, i2, d2), original.calcularPlan(e1, i1, d1), `calcularPlan, caso ${n}`)
    assert.deepEqual(copia.calcularPlanEnCuotas(e2, i2, d2), original.calcularPlanEnCuotas(e1, i1, d1), `calcularPlanEnCuotas, caso ${n}`)
    for (const it of i1) { assert.equal(copia.totalItem(it), original.totalItem(it)); assert.equal(copia.netoItem(it), original.netoItem(it)) }
  }
})

test('"el documento lleva el total" es lo mismo que decide el PDF: apagado el interruptor general o el del total, no; cualquier otra cosa guardada, sí', () => {
  const casos = [undefined, null, {}, [], 'x', { precios: false }, { precio_total: false }, { precios: true, precio_total: true }, { precios: 'no' }, { precio_total: 0 }, { precios_items: false }, { precios_fases: false }]
  for (const c of casos) assert.equal(copia.totalVisible(c), montosVisibles(opcionesDe(c)).total, JSON.stringify(c))
})

test('el rótulo del total es el mismo que imprime el PDF', () => {
  for (const t of [undefined, null, '', '   ', 'Inversión en su sonrisa', ' Total plan ']) for (const c of [true, false]) assert.equal(copia.rotuloTotal(t, c), rotuloTotal(t, c), `${JSON.stringify(t)} ${c}`)
})
