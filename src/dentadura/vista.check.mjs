// Lo que la dentadura de pantalla dice de cada pieza a quien no ve el dibujo (lector de pantalla). Por qué importa: el botón de cada diente es lo único que esa persona
// tiene para saber qué se diagnosticó y qué se planea; si dice solo "Corona" no sabe si está sana, fracturada o si es un hallazgo sin dibujo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarVista, describirPieza } from './vista.ts'

const corona = { nombre: 'Corona existente', dibujo: 'corona', dientes: [16], caras: [], opcion: { tipo: 'estado', valor: 'con_fractura' } }

test('la descripción incluye el estado que eligió quien diagnosticó ("Corona existente, con fractura"), no solo el nombre del dibujo', () => {
  const v = armarVista([corona], [])
  assert.equal(describirPieza(16, v.diagnostico, v.plan, v.detalleDx, v.sinDibujoDiagnostico), 'Hoy: Corona existente, con fractura')
})

test('un hallazgo sin dibujo también se describe: el diente no queda mudo', () => {
  const v = armarVista([{ nombre: 'Diente muy destruido', dibujo: 'destruido', dientes: [26], caras: [], opcion: null }], [])
  assert.deepEqual(v.sinDibujoDiagnostico, [26])
  assert.match(describirPieza(26, v.diagnostico, v.plan, v.detalleDx, v.sinDibujoDiagnostico), /Diente muy destruido/)
  assert.match(describirPieza(26, {}, {}, {}, [26]), /un hallazgo sin dibujo/, 'aun sin el detalle, avisa que hay algo')
})

test('sin el detalle, la descripción dice el grado, el estado y las caras que trae el dibujo, y lo planeado va aparte', () => {
  const d = describirPieza(36, { 36: [{ tipo: 'desgaste', grado: 2 }, { tipo: 'restauracion', caras: ['oclusal'], estado: 'problema' }] }, { 36: [{ tipo: 'corona', opcional: true }] })
  assert.equal(d, 'Hoy: Desgaste, grado moderado; Restauración existente, cara oclusal, con problema. Plan: Corona, opcional')
})

test('una pieza sin nada no dice nada', () => {
  assert.equal(describirPieza(11, {}, {}), '')
})
