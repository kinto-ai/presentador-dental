// Moneda de la clínica (Tanda 12). Por qué importa: el monto es lo que el paciente lee y firma. Con colones tiene que salir EXACTO como hasta hoy (₡1.110.200, sin decimales
// ni espacios) y con otra moneda el símbolo y los decimales tienen que ser los de esa moneda; elegirla no convierte nada (un ₡1.000.000 que pasa a USD sigue siendo 1.000.000).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { esColones, terminaEnCentavos, traeCentavos, esMoneda, fijarMoneda, formatearMonto, monedaActiva, monedasDelMundo, nombreParaEtiqueta } from './moneda.ts'
import { MONEDAS_DESTACADAS, monedasParaElegir } from '../../../src/lib/monedas.ts'

test('colones: el formato de hoy, byte a byte (punto de miles, ₡ pegado, sin decimales, el signo antes del símbolo, enteros redondeados)', () => {
  const caso = [[1110200, '₡1.110.200'], [25000, '₡25.000'], [12000000, '₡12.000.000'], [999, '₡999'], [0, '₡0'], [123456789, '₡123.456.789'], [-50000, '-₡50.000'], [1999.6, '₡2.000'], [-0.4, '₡0'], [1000, '₡1.000']]
  for (const [monto, esperado] of caso) {
    assert.equal(formatearMonto(monto, 'CRC'), esperado)
    assert.deepEqual([...formatearMonto(monto, 'CRC')].map((c) => c.codePointAt(0)), [...esperado].map((c) => c.codePointAt(0)), 'los mismos caracteres, sin espacios raros')
  }
})

test('sin decir moneda, el formato es el de colones (la clínica no cambió nada) y fijarMoneda con algo raro vuelve a colones', () => {
  fijarMoneda('USD'); assert.equal(formatearMonto(1500), '$1.500')
  fijarMoneda('inventada'); assert.equal(monedaActiva(), 'CRC'); assert.equal(formatearMonto(1500), '₡1.500')
  fijarMoneda(undefined); assert.equal(monedaActiva(), 'CRC')
})

test('en cualquier moneda los montos son enteros y no llevan centavos ("$4.999", como hoy "₡4.999"); una moneda sin símbolo seguro se escribe con su código (el PDF nunca dibuja un cuadrito)', () => {
  assert.equal(formatearMonto(1500, 'USD'), '$1.500')
  assert.equal(formatearMonto(1234.5, 'EUR'), '€1.235')
  assert.equal(formatearMonto(-50, 'USD'), '-$50')
  assert.equal(formatearMonto(4999, 'KWD'), 'KWD\u00A04.999', 'ni con monedas de tres decimales')
  assert.equal(formatearMonto(2500000, 'MXN'), 'MXN\u00A02.500.000')
  assert.equal(formatearMonto(0.004, 'USD'), '$0', 'un descuento que redondea a cero no lleva signo menos')
  for (const m of ['USD', 'EUR', 'JPY', 'KWD', 'CRC']) assert.ok(!/,\d/.test(formatearMonto(1234567.89, m)), m)
})

test('P1: con otra moneda, "49.99" y "49,9" traen centavos (se rechazan); "1.500" es mil quinientos; con colones el punto sigue siendo de miles', () => {
  assert.equal(traeCentavos('49.99', 'USD'), true); assert.equal(traeCentavos('49,9', 'EUR'), true); assert.equal(traeCentavos('1.500', 'USD'), false)
  assert.equal(traeCentavos('1.500.000', 'USD'), false); assert.equal(traeCentavos('4999', 'USD'), false)
  assert.equal(traeCentavos('1500.50', 'CRC'), true, 'pegado en colones tampoco pasa'); assert.equal(traeCentavos('1.500', 'CRC'), false); assert.equal(traeCentavos('19.', 'CRC'), false, 'a medio teclear no avisa')
  // Un monto ya terminado sí se mira en cualquier moneda: "1500.50" en colones no es ₡150.050.
  assert.equal(terminaEnCentavos('1500.50'), true); assert.equal(terminaEnCentavos('49,9'), true)
  assert.equal(terminaEnCentavos('1.500'), false); assert.equal(terminaEnCentavos('1.500.000'), false); assert.equal(terminaEnCentavos('19000'), false)
})

test('cambiar la moneda NO convierte: el mismo número se escribe con otro símbolo', () => {
  const digitos = (t) => t.replace(/[^\d]/g, '')
  assert.equal(digitos(formatearMonto(1000000, 'CRC')), '1000000')
  assert.equal(digitos(formatearMonto(1000000, 'USD')), '1000000')
  assert.ok(formatearMonto(1000000, 'USD').startsWith('$1.000.000'))
})

test('lo propio de Costa Rica (tarifa mínima, nota de impuestos) solo aplica con colones; las etiquetas dicen "colones" o el código', () => {
  assert.equal(esColones('CRC'), true); assert.equal(esColones('USD'), false)
  assert.equal(nombreParaEtiqueta('CRC'), 'colones'); assert.equal(nombreParaEtiqueta('USD'), 'USD')
})

test('la lista mundial viene del navegador, trae colón, dólar y euro, y solo se aceptan códigos de esa lista', () => {
  const lista = monedasDelMundo()
  assert.ok(lista.length > 100, `solo ${lista.length} monedas`)
  for (const c of ['CRC', 'USD', 'EUR', 'CAD', 'MXN', 'JPY']) assert.ok(lista.includes(c) && esMoneda(c), c)
  for (const malo of ['usd', 'US', 'DOLAR', '', null, undefined, 42, 'ZZZ']) assert.equal(esMoneda(malo), false, String(malo))
})

test('el selector: dólar, euro y colón van arriba; el buscador encuentra por nombre o por código sin importar tildes ni mayúsculas', () => {
  const todas = monedasParaElegir()
  assert.deepEqual(todas.slice(0, 3).map((m) => m.codigo), MONEDAS_DESTACADAS)
  assert.deepEqual(MONEDAS_DESTACADAS, ['USD', 'EUR', 'CRC'])
  assert.equal(todas.length, monedasDelMundo().length)
  assert.ok(monedasParaElegir('colon').some((m) => m.codigo === 'CRC'), 'colón sin tilde')
  assert.ok(monedasParaElegir('COLÓN').some((m) => m.codigo === 'CRC'))
  assert.ok(monedasParaElegir('cad').some((m) => m.codigo === 'CAD'), 'por código')
  assert.equal(monedasParaElegir('zzzz-no-existe').length, 0)
})
