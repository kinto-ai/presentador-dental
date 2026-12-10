// El correo que recibe el doctor cuando el paciente responde desde el enlace (v1.3.0). Por qué importa: es lo único que le avisa que alguien
// quiere aceptar o tiene dudas; el asunto tiene que decir quién y qué sin abrirlo, el enlace tiene que llevar al plan correcto, y un nombre
// de clínica o de paciente con comillas o saltos de línea no puede romper el encabezado ni sumar destinatarios.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarAvisoDoctor, enlacePlan } from './aviso-doctor.ts'

const base = { clinica: { nombre: 'Clínica Dental Demo' }, para: 'doctor@ejemplo.cr', paciente: 'Ana María Pérez', numero: 'P-2026-0007', respuesta: 'acepta', enlace: 'https://app.ejemplo.cr/#/planes/abc/documento' }

test('el asunto lleva el primer nombre del paciente, lo que tocó y el número del presupuesto', () => {
  assert.equal(armarAvisoDoctor(base).subject, 'Ana dice que acepta el presupuesto N.º P-2026-0007')
  assert.equal(armarAvisoDoctor({ ...base, respuesta: 'dudas' }).subject, 'Ana tiene dudas sobre el presupuesto N.º P-2026-0007')
  assert.equal(armarAvisoDoctor({ ...base, respuesta: 'agendar' }).subject, 'Ana quiere agendar el presupuesto N.º P-2026-0007')
  assert.equal(armarAvisoDoctor({ ...base, numero: null }).subject, 'Ana dice que acepta el presupuesto')
  assert.equal(armarAvisoDoctor({ ...base, paciente: 'ANA PÉREZ' }).subject, 'Ana dice que acepta el presupuesto N.º P-2026-0007', 'un nombre en mayúsculas no grita en el asunto')
  assert.equal(armarAvisoDoctor({ ...base, paciente: 'REA Caso A' }).subject, 'REA dice que acepta el presupuesto N.º P-2026-0007', 'una sigla dentro de un nombre mixto no se deforma en "Rea" (igual que el saludo del paciente)')
})

test('el cuerpo dice qué tocó, cuándo y trae el enlace; solo "acepta" pide confirmar con la firma en la app', () => {
  const c = armarAvisoDoctor({ ...base, cuando: new Date('2026-11-06T18:30:00Z') })
  assert.deepEqual(c.to, ['doctor@ejemplo.cr'])
  assert.match(c.text, /Ana María Pérez/)
  assert.match(c.text, /Acepto el plan/)
  assert.match(c.text, /12:30/, 'la hora es la de Costa Rica (UTC-6)')
  assert.match(c.text, /https:\/\/app\.ejemplo\.cr\/#\/planes\/abc\/documento/)
  assert.match(c.text, /Para dejarlo aceptado, confirme con la firma del paciente en la app/)
  assert.ok(!/firma del paciente/.test(armarAvisoDoctor({ ...base, respuesta: 'dudas' }).text))
  assert.ok(!c.text.includes('—'), 'sin rayas largas')
})

test('el enlace usa APP_URL y el id del plan, con o sin barra final', () => {
  assert.equal(enlacePlan('https://app.ejemplo.cr', '123'), 'https://app.ejemplo.cr/#/planes/123/documento')
  assert.equal(enlacePlan('https://app.ejemplo.cr/', '123'), 'https://app.ejemplo.cr/#/planes/123/documento')
})

test('un nombre de clínica con comillas o saltos no rompe el remitente ni suma destinatarios; el del paciente tampoco rompe el asunto', () => {
  const c = armarAvisoDoctor({ ...base, clinica: { nombre: 'Mala" <otro@x.test>\r\nBcc: z@x.test' }, paciente: 'Ana\r\nBcc: z@x.test Pérez' })
  assert.ok(!/[\r\n]/.test(c.from))
  assert.match(c.from, /^"[^"<>]+" <presupuestos@avisos\.ejemplo\.com>$/)
  assert.ok(!/[\r\n]/.test(c.subject))
  assert.deepEqual(c.to, ['doctor@ejemplo.cr'])
  assert.ok(!('cc' in c) && !('bcc' in c))
})
