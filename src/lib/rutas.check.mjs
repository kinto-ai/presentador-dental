// Menú nuevo (tanda 2). Por qué importa: Usuarios maneja quién entra a la clínica, así que una asistente que escriba #/usuarios no debe ver esa pantalla;
// y las direcciones viejas (#/ajustes, #/catalogo) ya no existen: tienen que caer en el tablero, no en una pantalla en blanco.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BARRA, itemActivo, rutaConocida, seccionClinica } from './rutas.ts'

test('la barra lleva los seis ítems en el orden de el sistema de referencia, con "Crear plan" primero', () => {
  assert.deepEqual(BARRA.map((b) => b.texto), ['Crear plan', 'Pacientes', 'Planes', 'Valores', 'Documentos', 'Tratamientos'])
})

test('una asistente no ve la pantalla de Usuarios, aunque escriba la dirección; el doctor sí', () => {
  assert.equal(seccionClinica('usuarios', 'asistente'), 'sin-permiso')
  assert.equal(seccionClinica('usuarios', 'doctor'), 'usuarios')
})

test('Documentos, Tratamientos, Preferencias y Descripciones abren para cualquier rol', () => {
  for (const rol of ['doctor', 'asistente']) for (const s of ['documentos', 'tratamientos', 'preferencias', 'descripciones']) assert.equal(seccionClinica(s, rol), s)
})

test('#/ajustes y #/catalogo ya no existen: no los reconoce ninguna sección y la app cae en el tablero', () => {
  assert.equal(seccionClinica('ajustes', 'doctor'), null)
  assert.equal(seccionClinica('catalogo', 'doctor'), null)
  assert.equal(itemActivo(['ajustes']), '')
  assert.equal(itemActivo([]), '')
})

test('"Crear plan" se marca solo en el asistente (planes/nuevo); un plan abierto o la lista marcan Planes', () => {
  assert.equal(itemActivo(['planes', 'nuevo']), 'crear')
  assert.equal(itemActivo(['planes']), 'planes')
  assert.equal(itemActivo(['planes', 'abc', 'plan']), 'planes')
  assert.equal(itemActivo(['pacientes', 'x', 'consentimiento']), 'pacientes')
})

test('las direcciones viejas o desconocidas no se reconocen (la app las cambia por #/); las de siempre sí, también Usuarios aunque la asistente reciba "sin permiso"', () => {
  for (const r of [['ajustes'], ['catalogo'], ['cosa-rara', 'x']]) assert.equal(rutaConocida(r), false)
  for (const r of [[], ['pacientes', 'x'], ['planes', 'nuevo'], ['valores'], ['documentos'], ['tratamientos'], ['preferencias'], ['usuarios'], ['descripciones']]) assert.equal(rutaConocida(r), true)
})
