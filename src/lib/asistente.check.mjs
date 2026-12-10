import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motivoPasoNombre, motivoPasoPaciente, nombreSugerido } from './asistente.ts'

const FECHA = new Date(2026, 10, 9) // 9 nov 2026, hora local

test('el nombre sugerido junta al paciente y la fecha, sin espacios de más', () => {
  assert.equal(nombreSugerido('María José', FECHA), 'Plan María José 9 nov 2026')
  assert.equal(nombreSugerido('  Ana   Mora  ', FECHA), 'Plan Ana Mora 9 nov 2026')
})

test('sin paciente el sugerido igual lleva la fecha, para no dejar el campo en blanco', () => {
  assert.equal(nombreSugerido('   ', FECHA), 'Plan 9 nov 2026')
})

test('el botón del paso paciente dice por qué sigue apagado, y calla cuando ya hay uno', () => {
  assert.equal(motivoPasoPaciente(false), 'Elija un paciente, o cree uno, para continuar.')
  assert.equal(motivoPasoPaciente(true), null)
})

test('el botón de crear dice por qué sigue apagado hasta que el nombre tenga algo', () => {
  assert.equal(motivoPasoNombre(''), 'Escriba un nombre para el plan. Puede dejar el que sugerimos.')
  assert.equal(motivoPasoNombre('   '), 'Escriba un nombre para el plan. Puede dejar el que sugerimos.')
  assert.equal(motivoPasoNombre('Plan Ana'), null)
})
