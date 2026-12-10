// Validación del descuento escrito en pantalla. Por qué importa: un descuento por monto mayor que lo que descuenta se recorta en silencio
// en el documento (el paciente vería menos rebaja de la que la clínica creyó escribir), así que se avisa antes de guardar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisoDescuentoMayor, escritoSinGuardar, igualAlGuardado, validarDescuento } from './descuento.ts'
import { netoItem, totalItem } from '../../lib/totales.ts'

test('un descuento por monto mayor que el tope avisa; igual al tope pasa; en porcentaje el tope no cuenta', () => {
  assert.equal(validarDescuento('Contado', 'monto', '90000', 25000), 'El descuento no puede pasar de ₡25.000.')
  assert.equal(validarDescuento('Contado', 'monto', '25000', 25000), null)
  assert.equal(validarDescuento('Contado', 'porcentaje', '50', 10), null)
  assert.equal(validarDescuento('Contado', 'monto', '90000'), null, 'sin tope no se compara')
})

test('las reglas de siempre siguen: nombre y valor obligatorios, solo números, porcentaje hasta 100', () => {
  assert.match(validarDescuento('', 'monto', '10'), /nombre y el valor/)
  assert.match(validarDescuento('X', 'monto', '1a'), /solo con números/)
  assert.match(validarDescuento('X', 'porcentaje', '101'), /100/)
})

test('un descuento fijo que, tras bajar la cantidad, pasa de lo que vale la línea se avisa (50.000 x 3 con 60.000 de descuento; al quedar en 1, la línea saldría gratis)', () => {
  const item = (cantidad) => ({ id: 'i', etapaId: 'e', unidad: 'diente', precio: 50000, cantidad, opcional: false, descuento: { nombre: 'Promo', tipo: 'monto', valor: 60000 } })
  const d = item(3).descuento
  assert.equal(avisoDescuentoMayor(d, totalItem(item(3))), null, 'con 3 el descuento cabe: 150.000')
  assert.equal(totalItem(item(1)), 50000)
  assert.equal(netoItem(item(1)), 0, 'el problema: la línea queda en cero')
  assert.match(avisoDescuentoMayor(d, totalItem(item(1))), /^El descuento no puede pasar de .*50\.000/)
  assert.equal(avisoDescuentoMayor({ tipo: 'porcentaje', valor: 100 }, 50000), null, 'un porcentaje nunca pasa del total')
  assert.equal(avisoDescuentoMayor(null, 50000), null)
})

test('un descuento abierto pero vacío (o que ya es lo guardado) no cuenta como "datos sin guardar": al navegar no se asusta a nadie', () => {
  assert.equal(escritoSinGuardar('', 'porcentaje', '', null), false, 'abierto y vacío')
  assert.equal(escritoSinGuardar('  ', 'monto', ' ', null), false, 'solo espacios')
  assert.equal(escritoSinGuardar('', 'monto', '', { nombre: 'Contado', tipo: 'porcentaje', valor: 10 }), false, 'vaciado: no se pierde nada escrito')
  assert.equal(escritoSinGuardar('Contado', 'porcentaje', '10', { nombre: 'Contado', tipo: 'porcentaje', valor: 10 }), false, 'igual a lo guardado')
})

test('sí cuenta cuando hay algo escrito que no está guardado: solo el nombre, solo el valor o un cambio sobre lo guardado', () => {
  assert.equal(escritoSinGuardar('Contado', 'porcentaje', '', null), true)
  assert.equal(escritoSinGuardar('', 'monto', '5000', null), true)
  assert.equal(escritoSinGuardar('Contado', 'porcentaje', '15', { nombre: 'Contado', tipo: 'porcentaje', valor: 10 }), true)
  assert.equal(escritoSinGuardar('Contado', 'monto', '10', { nombre: 'Contado', tipo: 'porcentaje', valor: 10 }), true)
  assert.equal(escritoSinGuardar('', 'porcentaje', '-', null), true, 'un "-" suelto es algo escrito')
})

// ── Rango del descuento: paridad con el sistema de referencia (regla) ─────────────────────────────────────
test('paridad regla: el porcentaje va de 1 a 100 y el 0 ya no se acepta al escribir (porque el sistema de referencia lo rechaza y un 0 % no descuenta nada pero se imprimiría como descuento)', () => {
  assert.equal(validarDescuento('Contado', 'porcentaje', '1'), null)
  assert.equal(validarDescuento('Contado', 'porcentaje', '100'), null)
  assert.match(validarDescuento('Contado', 'porcentaje', '0'), /1 a 100/)
  assert.match(validarDescuento('Contado', 'porcentaje', '000'), /1 a 100/, 'ceros a la izquierda siguen siendo 0')
  assert.match(validarDescuento('Contado', 'porcentaje', '101'), /100/)
})

test('paridad regla: el monto fijo tiene que ser mayor que 0 (sin tope superior; el tope del total lo da la pantalla)', () => {
  assert.match(validarDescuento('Contado', 'monto', '0'), /mayor que 0/)
  assert.equal(validarDescuento('Contado', 'monto', '1'), null)
  assert.equal(validarDescuento('Contado', 'monto', '999999999'), null)
})

test('un plan viejo con 0 % se puede abrir y recorrer sin tocar nada: lo escrito igual a lo guardado no se valida; en cuanto cambia algo, la regla de 1 a 100 sí aplica', () => {
  const viejo = { nombre: 'Antiguo', tipo: 'porcentaje', valor: 0 }
  assert.equal(igualAlGuardado('Antiguo', 'porcentaje', '0', viejo), true)
  assert.equal(igualAlGuardado('Antiguo', 'porcentaje', '5', viejo), false)
  assert.equal(igualAlGuardado('Antiguo', 'monto', '0', viejo), false)
  assert.equal(igualAlGuardado('Otro', 'porcentaje', '0', viejo), false)
  assert.equal(igualAlGuardado('Antiguo', 'porcentaje', '0', null), false)
  assert.match(validarDescuento('Otro', 'porcentaje', '0'), /1 a 100/)
})
