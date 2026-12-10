// Elegir piezas en la dentadura de pantalla. Por qué importa: lo que se toca aquí es lo que se guarda como "dientes" de un hallazgo o de una línea del plan
// (y de ahí sale el dibujo del documento y, en "por diente", la cantidad que se cobra): una pieza de más o de menos cambia el precio y el dibujo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CUADRANTES, alternarCuadrante, alternarPieza, cuadranteCompleto, deDenticion, piezasDeCuadrante, quitarDenticion } from './seleccion.ts'

test('tocar varias piezas las suma (sin Ctrl, que no existe en el celular) y tocar una elegida la quita; la lista queda ordenada y sin repetidos', () => {
  let s = []
  for (const p of [26, 16, 11]) s = alternarPieza(s, p)
  assert.deepEqual(s, [11, 16, 26])
  assert.deepEqual(alternarPieza(s, 16), [11, 26])
  assert.deepEqual(alternarPieza(alternarPieza(s, 11), 11), [11, 16, 26])
})

test('un número que no existe en la numeración nunca entra a la selección', () => {
  assert.deepEqual(alternarPieza([11], 19), [11])
  assert.deepEqual(alternarPieza([11], 56), [11])
})

test('elegir un cuadrante pone sus 8 piezas (5 en leche) sin tocar el resto; tocarlo de nuevo, ya entero, lo quita', () => {
  const uno = alternarCuadrante([36], 'permanente', 1)
  assert.deepEqual(uno, [11, 12, 13, 14, 15, 16, 17, 18, 36])
  assert.equal(cuadranteCompleto(uno, 'permanente', 1), true)
  assert.deepEqual(alternarCuadrante(uno, 'permanente', 1), [36])
  assert.deepEqual(alternarCuadrante([], 'temporal', 7), [71, 72, 73, 74, 75])
})

test('un cuadrante a medias se completa (no se vacía): el primer toque nunca quita algo que la persona acaba de marcar', () => {
  assert.deepEqual(alternarCuadrante([41, 42], 'permanente', 4), [41, 42, 43, 44, 45, 46, 47, 48])
  assert.equal(cuadranteCompleto([41, 42], 'permanente', 4), false)
})

test('los cuadrantes cubren las 32 piezas permanentes y las 20 de leche, cada una una sola vez', () => {
  for (const [den, total] of [['permanente', 32], ['temporal', 20]]) {
    const todas = CUADRANTES[den].flatMap((c) => piezasDeCuadrante(den, c.n))
    assert.equal(todas.length, total)
    assert.equal(new Set(todas).size, total)
  }
})

test('quitar la selección de una dentición deja intacta la de la otra', () => {
  const mezcla = [11, 16, 54, 75]
  assert.deepEqual(quitarDenticion(mezcla, 'permanente'), [54, 75])
  assert.deepEqual(quitarDenticion(mezcla, 'temporal'), [11, 16])
  assert.deepEqual(deDenticion(mezcla, 'temporal'), [54, 75])
})
