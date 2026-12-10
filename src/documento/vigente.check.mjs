// Vigencia de la vista previa frente a otras ventanas (R2). Por qué importa: Descargar nunca debe bajar un documento anterior sin avisar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
test('R2: el plan cambió en otra ventana si el estado o la versión del contenido de la base ya no son los que esta pantalla conoce; sin respuesta no se afirma nada', async () => {
  const { cambioEnOtraVentana } = await import('./vigente.ts')
  const yo = { estado: 'aprobado', contenido_version: 3 }
  assert.equal(cambioEnOtraVentana(yo, { estado: 'aprobado', contenido_version: 3 }), false)
  assert.equal(cambioEnOtraVentana(yo, { estado: 'borrador', contenido_version: 4 }), true, 'volvió a borrador')
  assert.equal(cambioEnOtraVentana(yo, { estado: 'aprobado', contenido_version: 4 }), true, 'cambió el contenido')
  assert.equal(cambioEnOtraVentana(yo, { estado: 'enviado', contenido_version: 3 }), true)
  assert.equal(cambioEnOtraVentana(yo, null), false)
})
