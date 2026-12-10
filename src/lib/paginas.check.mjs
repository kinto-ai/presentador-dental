// Páginas de Supabase (v1.1.0). Por qué importa: la base corta en 1000 filas sin avisar; sin pedir por páginas, el aviso de paciente repetido
// y la lista de planes dejarían fuera justo a los pacientes y planes más allá de la fila 1000, y nadie lo notaría.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traerTodas } from './paginas.ts'

const falsa = (n) => async (d, h) => ({ data: Array.from({ length: Math.max(0, Math.min(n - 1, h) - d + 1) }, (_, i) => d + i), error: null })

test('junta todas las páginas, también cuando el total es justo un múltiplo del tamaño', async () => {
  for (const n of [0, 5, 10, 25]) {
    const r = await traerTodas(falsa(n), 10)
    assert.equal(r.data.length, n, `n=${n}`)
    assert.deepEqual(r.data, Array.from({ length: n }, (_, i) => i))
  }
})

test('si una página falla, devuelve el error y no una lista a medias', async () => {
  let llamadas = 0
  const r = await traerTodas(async (d, h) => (++llamadas === 2 ? { data: null, error: new Error('red') } : falsa(100)(d, h)), 10)
  assert.equal(r.data, null)
  assert.ok(r.error)
})
