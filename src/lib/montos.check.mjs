// Formato de montos y fechas (Bloque 1). Por qué importa: el presupuesto es un documento que el paciente lee y firma;
// en Costa Rica el colón se escribe ₡1.110.200 (punto de miles, sin decimales) y las fechas en español.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatearMonto, formatearFecha, textoDescuento } from './montos.ts'

test('los colones llevan punto de miles y símbolo pegado (así los escribe la clínica, no con espacios ni decimales)', () => {
  assert.equal(formatearMonto(1110200), '₡1.110.200')
  assert.equal(formatearMonto(25000), '₡25.000')
  assert.equal(formatearMonto(12000000), '₡12.000.000')
  assert.equal(formatearMonto(999), '₡999')
})

test('cero y montos de 8 cifras no se rompen', () => {
  assert.equal(formatearMonto(0), '₡0')
  assert.equal(formatearMonto(123456789), '₡123.456.789')
})

test('un descuento (monto negativo) lleva el signo antes del símbolo', () => {
  assert.equal(formatearMonto(-50000), '-₡50.000')
})

test('los colones son enteros: un decimal se redondea en vez de mostrarse', () => {
  assert.equal(formatearMonto(1999.6), '₡2.000')
})

test('las fechas salen en español, con el mes en minúscula y sin cero a la izquierda ("2 de noviembre de 2026")', () => {
  assert.equal(formatearFecha(new Date(2026, 10, 2)), '2 de noviembre de 2026')
  assert.equal(formatearFecha(new Date(2027, 0, 15)), '15 de enero de 2027')
  assert.equal(formatearFecha(new Date(2026, 11, 31)), '31 de diciembre de 2026')
})

test('el descuento de un rango lleva el signo menos en los DOS extremos (el resumen en pantalla decía "-₡270.000 a ₡280.500", y el PDF "-₡270.000 a -₡280.500")', () => {
  assert.equal(textoDescuento({ min: 270000, max: 280500 }), '-₡270.000 a -₡280.500')
  assert.equal(textoDescuento({ min: 270000, max: 270000 }), '-₡270.000')
})
