// Por qué importa: al mover una etapa de un plan aprobado, el plan vuelve a borrador y el doctor tiene que aprobarlo de nuevo. En celular el único lugar
// donde eso se explica es el aviso flotante, y el "Guardado" que llegaba un instante después lo tapaba: la persona veía cambiar la insignia sin saber por qué.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reemplaza } from './avisos.ts'

const guardado = { texto: 'Guardado', error: false }
const borrador = { texto: 'El plan estaba aprobado y cambió: volvió a borrador. Hay que aprobarlo de nuevo.', error: false }
const fallo = { texto: 'No se pudo guardar. Revise su internet e intente de nuevo.', error: true }

test('"Guardado" no tapa el aviso de "volvió a borrador" que está a la vista', () => assert.equal(reemplaza(borrador, guardado), false))
test('"Guardado" sí sale cuando no hay nada a la vista o ya decía "Guardado"', () => {
  assert.equal(reemplaza(null, guardado), true)
  assert.equal(reemplaza(guardado, guardado), true)
})
test('"Guardado" sí reemplaza a un error: el reintento salió bien y la persona debe saberlo', () => assert.equal(reemplaza(fallo, guardado), true))
test('un error o cualquier otro aviso siempre reemplaza al que esté', () => {
  assert.equal(reemplaza(borrador, fallo), true)
  assert.equal(reemplaza(guardado, borrador), true)
})
