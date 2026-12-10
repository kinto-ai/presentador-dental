// Por qué importa: es lo único que identifica a la clínica en el botón del encabezado, sobre todo en celular donde el nombre no cabe.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciales } from './iniciales.ts'

test('dos o más palabras: la primera letra de la primera y de la última', () => {
  assert.equal(iniciales('Clínica de ejemplo'), 'CE')
  assert.equal(iniciales('Clínica Dental Demo'), 'CD')
})

test('una sola palabra: sus dos primeras letras', () => assert.equal(iniciales('Sonrisa'), 'SO'))

test('con tildes y minúsculas sale en mayúsculas y sin partir la letra', () => {
  assert.equal(iniciales('álvarez ñandú'), 'ÁÑ')
  assert.equal(iniciales('ódont'), 'ÓD')
})

test('vacío o solo espacios: "C"', () => {
  assert.equal(iniciales(''), 'C')
  assert.equal(iniciales('   '), 'C')
})
