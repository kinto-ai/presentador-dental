// Orden de las etapas (Tanda 8). Por qué importa: el orden de las etapas es el del documento que lee el paciente (la etapa 1 es lo primero que se hace),
// y quien no puede arrastrar (teclado, lector de pantalla) mueve con Subir y Bajar: los dos caminos tienen que dar exactamente el mismo orden.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moverEtapa, pasoEtapa, indiceDestino, conOrden } from './etapasOrden.ts'

test('bajar y subir una etapa un lugar cambia solo a ella y a su vecina; en el borde no hace nada (no hay "etapa 0")', () => {
  const l = ['a', 'b', 'c']
  assert.deepEqual(pasoEtapa(l, 'a', 1), ['b', 'a', 'c'])
  assert.deepEqual(pasoEtapa(l, 'c', -1), ['a', 'c', 'b'])
  assert.equal(pasoEtapa(l, 'a', -1), l)
  assert.equal(pasoEtapa(l, 'c', 1), l)
  assert.equal(pasoEtapa(l, 'z', 1), l, 'un id desconocido no inventa una etapa')
})

test('arrastrar a un lugar da el mismo orden que los botones, y nunca pierde ni repite una etapa', () => {
  const l = ['a', 'b', 'c', 'd']
  assert.deepEqual(moverEtapa(l, 'a', 3), ['b', 'c', 'd', 'a'])
  assert.deepEqual(moverEtapa(l, 'd', 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(moverEtapa(l, 'b', 99), ['a', 'c', 'd', 'b'], 'más allá del final cae al final')
  assert.deepEqual(moverEtapa(l, 'b', -4), ['b', 'a', 'c', 'd'])
  assert.deepEqual(moverEtapa(l, 'a', 1), pasoEtapa(l, 'a', 1))
  for (const [id, a] of [['a', 2], ['c', 0], ['b', 3]]) assert.deepEqual([...moverEtapa(l, id, a)].sort(), l)
})

test('el lugar donde cae lo decide la posición del puntero respecto a los centros de las OTRAS etapas', () => {
  const centros = [100, 300, 500] // las otras tres etapas, de arriba abajo
  assert.equal(indiceDestino(centros, 50), 0)
  assert.equal(indiceDestino(centros, 200), 1)
  assert.equal(indiceDestino(centros, 450), 2)
  assert.equal(indiceDestino(centros, 900), 3)
  assert.equal(indiceDestino([], 10), 0, 'una sola etapa: no hay a dónde ir')
})

test('conOrden numera 1, 2, 3 según la lista y no toca otras columnas (ni dinero)', () => {
  const e = [{ id: 'a', orden: 1, nombre: 'A', descuento_valor: 5 }, { id: 'b', orden: 2, nombre: 'B', descuento_valor: null }]
  const n = conOrden(e, ['b', 'a'])
  assert.deepEqual(n.map((x) => [x.id, x.orden]), [['a', 2], ['b', 1]])
  assert.equal(n[0].descuento_valor, 5)
  assert.equal(e[0].orden, 1, 'no modifica lo que recibió')
})

import { nombreDeEtapa, tituloDeEtapa } from './etapasOrden.ts'
test('una etapa con nombre por defecto se llama igual en pantalla y en el PDF según su lugar; una con nombre propio no cambia', () => {
  assert.equal(nombreDeEtapa('Etapa 2', 1), 'Etapa 1')
  assert.equal(nombreDeEtapa(' etapa 7 ', 3), 'Etapa 3')
  assert.equal(nombreDeEtapa('Corrección', 1), 'Corrección')
  assert.equal(tituloDeEtapa('Etapa 2', 1), 'Etapa 1')
  assert.equal(tituloDeEtapa('Corrección', 2), 'Etapa 2: Corrección')
  assert.equal(tituloDeEtapa('Etapa 2 de ortodoncia', 1), 'Etapa 1: Etapa 2 de ortodoncia', 'solo el nombre exacto por defecto se renumera')
})
