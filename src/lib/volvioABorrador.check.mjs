// Aviso al devolver un plan a borrador. Por qué importa: el doctor decide qué hacer según este texto. Un plan que estaba APROBADO no "se enviaba a aprobación":
// el aviso viejo le contaba otra historia y la asistente no entendía por qué el plan había perdido la aprobación. Y en celular el aviso largo quedaba escondido.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisoCortoVolvioABorrador, textoVolvioABorrador, volveraABorrador } from './volvioABorrador.ts'

test('un plan que estaba aprobado dice que estaba aprobado, que cambió y que hay que aprobarlo de nuevo (no el texto de "enviado a aprobación")', () => {
  const t = textoVolvioABorrador('aprobado')
  assert.match(t, /estaba aprobado/)
  assert.match(t, /aprobarlo de nuevo/)
  assert.doesNotMatch(t, /enviarse a aprobación/)
})

test('un plan que esperaba aprobación conserva su texto: cambió después de enviarse a aprobación y hay que revisarlo', () => {
  assert.match(textoVolvioABorrador('por_aprobar'), /enviarse a aprobación.*revisarlo de nuevo/)
})

test('el aviso breve distingue los dos casos, es corto y no usa raya larga', () => {
  for (const e of ['aprobado', 'por_aprobar']) { const t = avisoCortoVolvioABorrador(e); assert.ok(t.length < 100 && !t.includes('—'), t) }
  assert.match(avisoCortoVolvioABorrador('aprobado'), /aprobado/)
  assert.doesNotMatch(avisoCortoVolvioABorrador('por_aprobar'), /aprobado/)
})

test('solo vuelven a borrador los planes por aprobar y aprobados (borrador y enviados no)', () => {
  assert.deepEqual(['borrador', 'por_aprobar', 'aprobado', 'enviado', 'aceptado'].filter(volveraABorrador), ['por_aprobar', 'aprobado'])
})
