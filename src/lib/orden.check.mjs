// Orden de los ítems del plan (Bloque 3). Por qué importa: el orden en que se ven los tratamientos es el del documento que lee el paciente,
// y en celular no hay arrastre: subir y bajar con botones tiene que dar el mismo resultado, también al cruzar de una etapa a otra.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mover, paso } from './orden.ts'
import { cuotasPorDefecto, totalItem } from './totales.ts'

const it = (id, etapa_id, orden) => ({ id, etapa_id, orden })
const ETAPAS = ['e1', 'e2']
const BASE = [it('a', 'e1', 1), it('b', 'e1', 2), it('c', 'e1', 3), it('x', 'e2', 1), it('y', 'e2', 2)]
const lista = (items, etapa) => items.filter((i) => i.etapa_id === etapa).sort((p, q) => p.orden - q.orden).map((i) => i.id).join('')

test('arrastrar un ítem delante de otro de su etapa lo reordena y deja el orden 1, 2, 3 sin huecos', () => {
  const r = mover(BASE, 'c', 'e1', 'a')
  assert.equal(lista(r, 'e1'), 'cab')
  assert.deepEqual(r.filter((i) => i.etapa_id === 'e1').map((i) => i.orden).sort(), [1, 2, 3])
})

test('arrastrar al final de la etapa (sin ítem de referencia) lo deja último', () => {
  assert.equal(lista(mover(BASE, 'a', 'e1', null), 'e1'), 'bca')
})

test('arrastrar a otra etapa lo saca de la de origen (que se renumera) y lo mete donde cae', () => {
  const r = mover(BASE, 'b', 'e2', 'y')
  assert.equal(lista(r, 'e1'), 'ac')
  assert.equal(lista(r, 'e2'), 'xby')
  assert.deepEqual(r.filter((i) => i.etapa_id === 'e1').map((i) => i.orden).sort(), [1, 2])
})

test('soltar un ítem sobre sí mismo, o un id que no existe, no cambia nada', () => {
  assert.deepEqual(mover(BASE, 'b', 'e1', 'b'), BASE)
  assert.deepEqual(mover(BASE, 'zzz', 'e1', null), BASE)
})

test('mover a una etapa vacía funciona', () => {
  const r = mover(BASE, 'a', 'e3', null)
  assert.equal(lista(r, 'e3'), 'a')
  assert.equal(lista(r, 'e1'), 'bc')
})

test('los botones subir y bajar mueven de a uno dentro de la etapa', () => {
  assert.equal(lista(paso(BASE, ETAPAS, 'b', -1), 'e1'), 'bac')
  assert.equal(lista(paso(BASE, ETAPAS, 'b', 1), 'e1'), 'acb')
})

test('bajar el último de una etapa lo pasa al inicio de la siguiente; subir el primero lo pasa al final de la anterior', () => {
  const abajo = paso(BASE, ETAPAS, 'c', 1)
  assert.equal(lista(abajo, 'e1'), 'ab')
  assert.equal(lista(abajo, 'e2'), 'cxy')
  const arriba = paso(BASE, ETAPAS, 'x', -1)
  assert.equal(lista(arriba, 'e1'), 'abcx')
  assert.equal(lista(arriba, 'e2'), 'y')
})

test('subir el primero de todo o bajar el último de todo no hace nada', () => {
  assert.deepEqual(paso(BASE, ETAPAS, 'a', -1), BASE)
  assert.deepEqual(paso(BASE, ETAPAS, 'y', 1), BASE)
})

test('las cuotas por defecto suman exactamente el precio del catálogo (24 meses y prima del 20% de fábrica, mensualidad redonda al millar) y la prima se edita después', () => {
  for (const precio of [1300000, 695000, 1685000, 1370000, 17, 0]) {
    const c = cuotasPorDefecto(precio)
    assert.equal(c.meses, 24)
    assert.equal(c.prima + c.mensualidad * c.meses, precio, `precio ${precio}`)
    assert.ok(c.prima >= 0 && c.mensualidad >= 0)
  }
  assert.deepEqual(cuotasPorDefecto(1300000), { prima: 268000, mensualidad: 43000, meses: 24 })
  assert.equal(totalItem({ id: 'o', etapaId: 'e', unidad: 'cuotas', precio: 1300000, cantidad: 1, opcional: false, cuotas: cuotasPorDefecto(1300000) }), 1300000)
})
