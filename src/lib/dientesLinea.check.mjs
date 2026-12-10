import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GRUPOS_DIENTES, alternarDiente, avisoCantidad, cambiosPorDientes, cantidadSigueALosDientes } from './dientesLinea.ts'
import { esDienteFDI } from './diagnostico.ts'

test('marcar y quitar dientes deja la lista ordenada y sin repetidos, porque el PDF y la base la leen tal cual', () => {
  assert.deepEqual(alternarDiente([36], 14), [14, 36])
  assert.deepEqual(alternarDiente([14, 36], 14), [36])
  assert.deepEqual(alternarDiente([], 55), [55])
  assert.deepEqual(alternarDiente([14, 14], 36), [14, 36])
})

test('un número que no existe en FDI no entra, porque la base lo rechaza con un error y el plan no guardaría', () => {
  assert.deepEqual(alternarDiente([14], 19), [14])
  assert.deepEqual(alternarDiente([], 56), [])
})

test('el selector ofrece los 52 dientes (32 permanentes y 20 de leche), todos válidos y ninguno repetido', () => {
  const todos = GRUPOS_DIENTES.flatMap((g) => g.dientes)
  assert.equal(todos.length, 52)
  assert.equal(new Set(todos).size, 52)
  assert.ok(todos.every(esDienteFDI))
})

test('en "por diente" la cantidad pasa a ser el número de dientes SOLO si ya lo era (o la línea nace en 1 sin dientes), porque el precio es por diente', () => {
  assert.equal(cantidadSigueALosDientes('diente', 0, 1), true, 'línea recién agregada: cantidad 1, sin dientes')
  assert.equal(cantidadSigueALosDientes('diente', 2, 2), true, 'ya coincidían')
  assert.deepEqual(cambiosPorDientes([14, 15], true), { dientes: [14, 15], cantidad: 2 })
})

test('una cantidad escrita a mano o venida de una plantilla NO se pisa al marcar el primer diente: 3 sin dientes sigue siendo 3 y el total no baja a un tercio sin avisar', () => {
  assert.equal(cantidadSigueALosDientes('diente', 0, 3), false)
  assert.deepEqual(cambiosPorDientes([14], false), { dientes: [14] })
  assert.equal(cantidadSigueALosDientes('diente', 2, 3), false, 'con 2 dientes y cantidad 3 tampoco')
})

test('si la cantidad no coincide con los dientes marcados se avisa con las cifras exactas; sin dientes o si coinciden, no se dice nada', () => {
  assert.equal(avisoCantidad('diente', 3, 1), 'La cantidad es 3 y hay 1 diente marcado')
  assert.equal(avisoCantidad('diente', 1, 3), 'La cantidad es 1 y hay 3 dientes marcados')
  assert.equal(avisoCantidad('diente', 1, 0), null, 'línea recién agregada: cantidad 1 y sin dientes es lo normal')
  assert.equal(avisoCantidad('diente', 2, 2), null)
  assert.equal(avisoCantidad('unidad', 3, 1), null, 'en las demás unidades no se compara')
})

test('si se quitan todos los dientes la cantidad no se pisa: puede haberla escrito la persona a mano', () => {
  assert.deepEqual(cambiosPorDientes([], true), { dientes: [] })
})

test('en servicio, arcada y cuotas elegir dientes solo dibuja: la cantidad y el precio no se tocan, aunque la cantidad coincida', () => {
  for (const u of ['unidad', 'arcada', 'cuotas']) {
    assert.equal(cantidadSigueALosDientes(u, 0, 1), false)
    assert.equal(cantidadSigueALosDientes(u, 2, 2), false)
    assert.deepEqual(cambiosPorDientes([14, 15], cantidadSigueALosDientes(u, 0, 1)), { dientes: [14, 15] })
  }
})

test('quitar todos los dientes de una línea "por diente" con cantidad 2 avisa que la cantidad sigue cobrando, porque el total no baja solo y nadie lo notaba', () => {
  assert.equal(avisoCantidad('diente', 2, 0), 'La cantidad es 2 y no hay dientes marcados')
  assert.deepEqual(cambiosPorDientes([], true), { dientes: [] }, 'la cantidad no se cambia sola')
  assert.equal(avisoCantidad('arcada', 2, 0), null, 'solo aplica a "por diente"')
})
