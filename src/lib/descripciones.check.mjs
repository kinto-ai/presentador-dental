// Editar descripciones. Por qué importa: el doctor tiene que ver cuáles textos cambió y poder volver al de fábrica; y un texto que creó la clínica NO tiene a qué volver
// (ofrecer «Volver al original» ahí lo vaciaría o lo cambiaría por un texto que nadie escribió).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscarDescripciones, estaEditada, textoParaRestaurar } from './descripciones.ts'

const fila = (nombre, texto, original) => ({ id: nombre, nombre, grupo: 'G', texto_paciente: texto, texto_original: original })

test('un texto de fábrica sin cambios no está editado; uno cambiado sí, y ahí se puede volver al original', () => {
  assert.equal(estaEditada(fila('Caries', 'Texto', 'Texto')), false)
  assert.equal(estaEditada(fila('Caries', 'Texto cambiado', 'Texto')), true)
  assert.equal(textoParaRestaurar(fila('Caries', 'Texto cambiado', 'Texto')), 'Texto')
  assert.equal(textoParaRestaurar(fila('Caries', 'Texto', 'Texto')), null, 'ya es el original: no hay nada que restaurar')
})

test('los espacios y saltos de línea de los bordes no cuentan como una edición (el campo los recorta al guardar)', () => {
  assert.equal(estaEditada(fila('Caries', 'Texto\n', ' Texto')), false)
})

test('lo que creó la clínica (sin original) no aparece como editado ni ofrece volver al original, aunque su texto cambie', () => {
  const propio = fila('Mi tratamiento', 'Cualquier cosa', null)
  assert.equal(estaEditada(propio), false)
  assert.equal(textoParaRestaurar(propio), null)
})

test('un texto vaciado a propósito en un hallazgo de fábrica cuenta como editado y se puede restaurar', () => {
  const f = fila('Caries', '', 'Texto de fábrica')
  assert.equal(estaEditada(f), true)
  assert.equal(textoParaRestaurar(f), 'Texto de fábrica')
})

test('el buscador mira el nombre y el texto, sin tildes ni mayúsculas, y pide todas las palabras', () => {
  const lista = [fila('Maloclusión Clase II', 'La mandíbula superior está adelante', 'x'), fila('Caries', 'Una zona del diente desgastada', 'x')]
  assert.deepEqual(buscarDescripciones(lista, 'maloclusion').map((f) => f.nombre), ['Maloclusión Clase II'])
  assert.deepEqual(buscarDescripciones(lista, 'MANDIBULA adelante').map((f) => f.nombre), ['Maloclusión Clase II'])
  assert.deepEqual(buscarDescripciones(lista, 'diente caries').map((f) => f.nombre), ['Caries'])
  assert.deepEqual(buscarDescripciones(lista, 'diente mandibula'), [])
  assert.equal(buscarDescripciones(lista, '').length, 2)
})
