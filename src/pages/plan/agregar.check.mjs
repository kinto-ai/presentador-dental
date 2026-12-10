// Paridad con el sistema de referencia en el paso Plan.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faltaEnLineaLibre, motivoSinPrecio, noSePuedeAgregar, sugerenciaSinPrecio } from './agregar.ts'

const op = (precio, clave = '1') => ({ clave, titulo: 'x', detalle: 'y', precio, unidad: 'unidad', tratamientoId: null, nombreLinea: 'x', dibujo: null, grupo: null })

test('un tratamiento sin precio (vacío) no se puede agregar (el sistema de referencia: sin precio, Agregar en gris; REA detalle §Plan)', () => {
  assert.ok(noSePuedeAgregar(op(null), true))
})
test('un precio 0 cuenta como sin precio (el sistema de referencia: 0 en tratamiento simple = sin precio; regla computePrice)', () => {
  assert.ok(noSePuedeAgregar(op(0), true))
})
test('con precio mayor que cero se puede agregar', () => {
  assert.equal(noSePuedeAgregar(op(30000), true), null)
})
test('el doctor ve el enlace a Valores; si la opción es del catálogo sin fila en Valores, a Tratamientos (ahí vive su precio)', () => {
  assert.equal(noSePuedeAgregar(op(null), true).enlace.href, '#/valores')
  assert.equal(noSePuedeAgregar(op(null, 'cat:t1'), true).enlace.href, '#/tratamientos')
})
test('la asistente no cambia precios: la lista le dice que lo anota el doctor y no le da enlace', () => {
  const m = noSePuedeAgregar(op(null), false)
  assert.match(m.texto, /doctor/)
  assert.equal(m.enlace, null)
})

const ok = { nombre: 'Valoración', precio: '25000', cantidad: '1', unidad: 'unidad' }
test('la línea libre completa se puede agregar', () => assert.equal(faltaEnLineaLibre(ok), null))
test('línea libre: sin precio, Agregar en gris y dice "Falta el precio." (el sistema de referencia: Agregar gris hasta tener el dato obligatorio)', () => {
  assert.equal(faltaEnLineaLibre({ ...ok, precio: '' }), 'Falta el precio.')
})
test('línea libre: sin nombre no se puede agregar (el sistema de referencia "other": nombre obligatorio)', () => {
  assert.equal(faltaEnLineaLibre({ ...ok, nombre: '  ' }), 'Falta el nombre.')
})
test('línea libre: precio 0 no se agrega; el mensaje lo dice (0 es sin precio)', () => {
  assert.match(faltaEnLineaLibre({ ...ok, precio: '0' }), /mayor que cero/)
})
test('línea libre: negativos y centavos siguen bloqueados (el sistema de referencia acepta negativos y eso NO se copia)', () => {
  assert.match(faltaEnLineaLibre({ ...ok, precio: '-500' }), /negativos/)
  assert.match(faltaEnLineaLibre({ ...ok, precio: '1500.50' }), /centavos/)
})
test('línea libre: en cuotas la cantidad no cuenta (el precio es el total)', () => {
  assert.equal(faltaEnLineaLibre({ ...ok, unidad: 'cuotas', cantidad: '' }), null)
  assert.match(faltaEnLineaLibre({ ...ok, cantidad: '0' }), /cantidad/)
})

test('una sugerencia del diagnóstico sin precio también queda en gris, con el mismo porqué que en la lista', () => {
  assert.equal(sugerenciaSinPrecio(0, false, true).enlace.href, '#/tratamientos')
  assert.equal(sugerenciaSinPrecio(0, true, false).enlace, null)
  assert.equal(sugerenciaSinPrecio(1000, true, true), null)
})

test('línea libre: un monto mal escrito se avisa antes que el nombre vacío (es un error, no un dato que falta)', () => {
  assert.match(faltaEnLineaLibre({ ...ok, nombre: '', precio: '-500' }), /negativos/)
})
test('línea libre: un precio sobre el máximo no se agrega (tope de la base, MAX_PRECIO)', () => {
  assert.equal(faltaEnLineaLibre({ ...ok, precio: '1000000000' }), 'Ese precio es demasiado alto.')
  assert.equal(faltaEnLineaLibre({ ...ok, precio: '999999999' }), null)
})
