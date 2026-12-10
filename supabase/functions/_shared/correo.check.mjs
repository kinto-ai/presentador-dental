// El cuerpo exacto que se manda a Resend (Bloque 5, Tarea 5.2). Por qué importa: el remitente lleva el nombre de la clínica, las respuestas
// van a la clínica y el doctor recibe copia; un salto de línea en el asunto o un nombre con comillas puede romper el encabezado o colar otro destinatario.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarCorreo, aBase64, esCorreo } from './correo.ts'

const base = { clinica: { nombre: 'Clínica Dental Demo', correo: 'clinica@ejemplo.test' }, para: 'ana@ejemplo.cr', cc: ['doctor@ejemplo.cr'], asunto: 'Su presupuesto', mensaje: 'Hola, Ana:\n\nAdjunto va su presupuesto.', numero: 'P-2026-0001', pdf: new Uint8Array([37, 80, 68, 70, 45, 49]) }

test('el cuerpo trae remitente con el nombre de la clínica, respuesta a la clínica, copia al doctor y el PDF adjunto en base64', () => {
  assert.deepEqual(armarCorreo(base), {
    from: '"Clínica Dental Demo" <presupuestos@avisos.ejemplo.com>',
    to: ['ana@ejemplo.cr'],
    cc: ['doctor@ejemplo.cr'],
    reply_to: ['clinica@ejemplo.test'],
    subject: 'Su presupuesto',
    text: 'Hola, Ana:\n\nAdjunto va su presupuesto.',
    attachments: [{ filename: 'Presupuesto P-2026-0001.pdf', content: Buffer.from('%PDF-1').toString('base64') }],
  })
})

test('sin correo de la clínica no hay reply_to; sin doctor con correo no hay cc', () => {
  const c = armarCorreo({ ...base, clinica: { nombre: 'Clínica', correo: null }, cc: [] })
  assert.ok(!('reply_to' in c) && !('cc' in c))
})

test('el nombre de la clínica no puede romper el encabezado ni sumar destinatarios', () => {
  const c = armarCorreo({ ...base, clinica: { nombre: 'Mala" <otro@x.test>\r\nBcc: z@x.test', correo: 'clinica@ejemplo.test' } })
  assert.ok(!/[\r\n]/.test(c.from))
  assert.match(c.from, /^"[^"<>]+" <presupuestos@avisos\.ejemplo\.com>$/)
})

test('el asunto va en una sola línea y recortado; el archivo adjunto no lleva caracteres raros', () => {
  const c = armarCorreo({ ...base, asunto: 'Hola\r\nBcc: z@x.test ' + 'x'.repeat(300), numero: '../P 1/2' })
  assert.ok(!/[\r\n]/.test(c.subject))
  assert.ok(c.subject.length <= 200)
  assert.match(c.attachments[0].filename, /^[\w .-]+\.pdf$/)
})

test('esCorreo acepta correos normales y rechaza lo que no lo es o trae varios destinatarios', () => {
  assert.ok(esCorreo('ana@ejemplo.cr'))
  assert.ok(esCorreo('prueba+prueba@ejemplo.test'))
  for (const malo of ['', 'ana', 'ana@', 'a b@x.cr', 'a@x.cr,b@x.cr', 'a@x.cr\nb@x.cr', '<a@x.cr>']) assert.ok(!esCorreo(malo), malo)
})

test('aBase64 da lo mismo que Buffer con un archivo grande (sin reventar la pila)', () => {
  const grande = new Uint8Array(3_000_000).map((_, i) => i % 251)
  assert.equal(aBase64(grande), Buffer.from(grande).toString('base64'))
})
