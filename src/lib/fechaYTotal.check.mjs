// Fecha de realización y texto del total (Tanda 8). Por qué importan: la fecha sale en el papel del paciente (un día corrido por la zona horaria sería una cita equivocada),
// y el texto del total solo cambia la palabra: si se confundiera con el monto, el paciente leería una cifra que no es la del plan.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diaDeFecha, textoFechaRealizacion, rotuloTotal, MAX_TEXTO_TOTAL } from './fechaYTotal.ts'

test('la fecha se lee como día de calendario local: el 1 de enero no se vuelve 31 de diciembre', () => {
  const d = diaDeFecha('2027-01-01')
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2027, 0, 1])
  assert.equal(textoFechaRealizacion('2027-03-12'), 'Fecha de realización: 12 de marzo de 2027')
})

test('sin fecha, o con una que no existe, el documento no dice nada (vacía = nada)', () => {
  for (const v of [null, undefined, '', '  ', '2027-02-30', '2027-13-01', '12/03/2027', 'mañana']) assert.equal(textoFechaRealizacion(v), null, String(v))
})

test('el rótulo del total es el de la clínica o "Total"; con dos totales no se confunden', () => {
  assert.equal(rotuloTotal(null, false), 'Total')
  assert.equal(rotuloTotal('   ', false), 'Total', 'un texto en blanco vale como vacío')
  assert.equal(rotuloTotal('Inversión en su sonrisa', false), 'Inversión en su sonrisa')
  assert.equal(rotuloTotal(null, true), 'Total de contado')
  assert.equal(rotuloTotal(' Inversión en su sonrisa ', true), 'Inversión en su sonrisa (de contado)')
  assert.equal(MAX_TEXTO_TOTAL, 60, 'el mismo tope que la base')
})
