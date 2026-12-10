// Forma exacta de las rutas de archivos en Storage (ronda de arreglos 1 del Bloque 5). Por qué importa: la función pública firma con la llave de servicio
// la ruta que dice el plan; si una ruta con ".." se normalizara a un archivo de otra clínica, el enlace de un paciente abriría el de otro.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rutaPdfValida } from './rutas.ts'

const C = 'a0000000-0000-4000-8000-000000000001'
const P = '11111111-2222-4333-8444-555555555555'
const Q = '66666666-7777-4888-8999-aaaaaaaaaaaa'

test('solo vale {clinica}/presupuestos/{plan}/v{n}.pdf (o v{n}-{marca}.pdf) con la clínica y el plan del propio plan', () => {
  assert.ok(rutaPdfValida(`${C}/presupuestos/${P}/v1.pdf`, C, P))
  assert.ok(rutaPdfValida(`${C}/presupuestos/${P}/v12-1762150000000.pdf`, C, P))
})

test('rechaza ".." en cualquier parte, otro plan, otra clínica, otra extensión y cualquier relleno', () => {
  for (const mala of [
    `${C}/presupuestos/${P}/../${Q}/v1.pdf`, `${C}/presupuestos/${P}/../../../${C}/presupuestos/${Q}/v1.pdf`, `${C}/presupuestos/${P}/v1.pdf/../../${Q}/v1.pdf`,
    `${C}/presupuestos/${Q}/v1.pdf`, `${Q}/presupuestos/${P}/v1.pdf`, `${C}/presupuestos/${P}/v1.png`, `${C}/presupuestos/${P}/v1.pdf `, ` ${C}/presupuestos/${P}/v1.pdf`,
    `${C}/presupuestos/${P}/v1.pdf\n`, `${C}/presupuestos/${P}/v.pdf`, `${C}/presupuestos/${P}/x/v1.pdf`, `/${C}/presupuestos/${P}/v1.pdf`, '', null, undefined,
  ]) assert.equal(rutaPdfValida(mala, C, P), false, String(mala))
  assert.equal(rutaPdfValida(`${C}/presupuestos/${P}/v1.pdf`, 'no-es-uuid', P), false, 'un id raro tampoco arma una expresión')
})
