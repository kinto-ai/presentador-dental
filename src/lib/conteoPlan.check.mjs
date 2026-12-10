// Lista del plan con conteo (Tanda 8). Por qué importa: la doctora la usa para revisar de un vistazo que no falte ni sobre nada antes de enviar;
// si el conteo no coincide con lo que se ve en la pantalla, deja de confiar en él. Una línea cuenta como un tratamiento aunque sea "3 unidades".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conteoDelPlan, textoConteo } from './conteoPlan.ts'

const etapas = [{ id: 'e2', orden: 2, nombre: 'Segunda' }, { id: 'e1', orden: 1, nombre: 'Primera' }, { id: 'e3', orden: 3, nombre: 'Vacía' }]
const items = [
  { etapa_id: 'e1', opcional: false }, { etapa_id: 'e1', opcional: true }, { etapa_id: 'e2', opcional: true }, { etapa_id: 'e2', opcional: true },
]

test('cuenta por etapa en el orden de la pantalla, el total y los opcionales', () => {
  const c = conteoDelPlan(etapas, items)
  assert.deepEqual(c.etapas.map((e) => [e.nombre, e.total, e.opcionales]), [['Primera', 2, 1], ['Segunda', 2, 2], ['Vacía', 0, 0]])
  assert.equal(c.total, 4)
  assert.equal(c.opcionales, 3)
  assert.equal(c.total, items.length, 'el total es la suma de las etapas: nada se cuenta dos veces ni se pierde')
})

test('un plan sin etapas ni líneas da ceros', () => {
  assert.deepEqual(conteoDelPlan([], []), { total: 0, opcionales: 0, etapas: [] })
})

test('el texto usa singular y plural correctos y solo nombra los opcionales si los hay', () => {
  assert.equal(textoConteo(0, 0), 'Sin tratamientos')
  assert.equal(textoConteo(1, 0), '1 tratamiento')
  assert.equal(textoConteo(7, 1), '7 tratamientos (1 opcional)')
  assert.equal(textoConteo(7, 2), '7 tratamientos (2 opcionales)')
})
