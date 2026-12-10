// Envío por WhatsApp y correo, y estado visible (Bloque 5, Tarea 5.2). Por qué importa: el mensaje sale con el nombre de una persona real y el
// número de una clínica real; un "Hola, {nombre}" sin llenar o un número mal armado se ve descuidado ante el paciente, y un paciente sin
// correo no puede quedar con un botón que parece funcionar.
// La fecha "Válido hasta" es de Costa Rica: sin esto, en una máquina en UTC la prueba vería el día siguiente.
process.env.TZ = 'America/Costa_Rica'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enlaceWhatsapp, numeroWhatsapp, mensajeWhatsapp, motivoSinCorreo, motivoSinWhatsapp, estadoVisible, direccionLocal, resumenCorreo } from './enviar.ts'
import { calcularPlan, calcularPlanEnCuotas } from './totales.ts'
import { formatearMonto } from './montos.ts'
import { caso31, item } from '../documento/datos-de-prueba.mjs'

test('enlaceWhatsapp arma wa.me con el código de Costa Rica y el texto codificado', () => {
  assert.equal(enlaceWhatsapp('8765-4321', 'Hola'), 'https://wa.me/50687654321?text=Hola')
  assert.equal(enlaceWhatsapp('+506 8765 4321', 'Hola'), 'https://wa.me/50687654321?text=Hola')
  assert.equal(enlaceWhatsapp('(506) 8765-4321', 'Hola'), 'https://wa.me/50687654321?text=Hola')
  assert.equal(enlaceWhatsapp('8765-4321', 'Hola, Ana: ¿cómo está? Vea https://x.test/p/abc_-1'), 'https://wa.me/50687654321?text=Hola%2C%20Ana%3A%20%C2%BFc%C3%B3mo%20est%C3%A1%3F%20Vea%20https%3A%2F%2Fx.test%2Fp%2Fabc_-1')
})

test('un número de otro país con su código se respeta; uno sin dígitos suficientes no arma enlace', () => {
  assert.equal(enlaceWhatsapp('+57 300 123 4567', 'Hola'), 'https://wa.me/573001234567?text=Hola')
  assert.equal(numeroWhatsapp(null), null)
  assert.equal(numeroWhatsapp(''), null)
  assert.equal(numeroWhatsapp('123'), null)
  assert.throws(() => enlaceWhatsapp('abc', 'Hola'))
})

test('un nombre mixto con sigla ("REA Caso A") conserva la sigla: normalizar solo la primera palabra la deformaba en "Rea" (el del correo lo prueba correo-plantilla.check.mjs)', () => {
  assert.ok(mensajeWhatsapp({ destinatario: 'REA Caso A', paciente: 'REA Caso A', clinica: 'C', enlace: 'x' }).startsWith('Hola, REA:'))
  assert.ok(mensajeWhatsapp({ destinatario: 'Ana Pérez', paciente: 'Ana Pérez', clinica: 'C', enlace: 'x' }).startsWith('Hola, Ana:'))
})

test('mensaje de WhatsApp: lleva el nombre, la clínica y el enlace al final', () => {
  const enlace = 'https://presentador.test/p/abcDEF123_-abcDEF123_-abcDEF123_-abcDEF12345'
  const texto = mensajeWhatsapp({ destinatario: 'Ana Pérez Mora', paciente: 'Ana Pérez Mora', clinica: 'Clínica Dental Demo', enlace })
  assert.ok(texto.startsWith('Hola, Ana:'), texto)
  assert.ok(texto.endsWith(enlace), 'el enlace va al final, para que WhatsApp lo muestre como vista previa')
  assert.ok(texto.includes('Clínica Dental Demo'))
  assert.ok(!/[{}\[\]]|undefined|null|—/.test(texto.replace(enlace, '')))
})

test('Review Focus 3: paciente sin correo deja el correo deshabilitado con el motivo a la vista; WhatsApp y descarga siguen', () => {
  assert.equal(motivoSinCorreo({ nombre: 'Ana', correo: null, telefono: '8765-4321' }, false), 'Este paciente no tiene correo')
  assert.equal(motivoSinCorreo({ nombre: 'Ana', correo: '  ', telefono: '8765-4321' }, false), 'Este paciente no tiene correo')
  assert.equal(motivoSinCorreo({ nombre: 'Laura', correo: null, telefono: null }, true), 'El encargado de este paciente no tiene correo')
  assert.equal(motivoSinCorreo({ nombre: 'Ana', correo: 'ana@ejemplo.cr', telefono: null }, false), null)
  assert.equal(motivoSinCorreo({ nombre: 'Ana', correo: 'no es un correo', telefono: null }, false), 'Este paciente no tiene un correo válido')
  // sin teléfono solo se apaga WhatsApp, con su propio motivo
  assert.equal(motivoSinWhatsapp({ nombre: 'Ana', correo: 'ana@ejemplo.cr', telefono: null }, false), 'Este paciente no tiene teléfono')
  assert.equal(motivoSinWhatsapp({ nombre: 'Ana', correo: null, telefono: '8765-4321' }, false), null)
})

test('estadoVisible: un presupuesto enviado pasa solo a "vencido" cuando se cumple su vigencia; los demás estados no cambian', () => {
  const envio = '2026-11-02T18:00:00Z'
  const t = Date.parse(envio)
  const DIA = 86_400_000
  assert.equal(estadoVisible({ estado: 'enviado', enviado_en: envio, vigencia_dias: 30 }, t + 29 * DIA), 'enviado')
  // el PDF dice "válido hasta el 2 de diciembre": ese día entero sigue enviado y vence a la medianoche de Costa Rica (06:00 UTC del 3-dic)
  assert.equal(estadoVisible({ estado: 'enviado', enviado_en: envio, vigencia_dias: 30 }, t + 30 * DIA), 'enviado')
  assert.equal(estadoVisible({ estado: 'enviado', enviado_en: envio, vigencia_dias: 30 }, Date.parse('2026-12-03T06:00:00Z')), 'vencido')
  assert.equal(estadoVisible({ estado: 'aceptado', enviado_en: envio, vigencia_dias: 30 }, t + 90 * DIA), 'aceptado', 'lo aceptado sigue aceptado')
  assert.equal(estadoVisible({ estado: 'rechazado', enviado_en: envio, vigencia_dias: 30 }, t + 90 * DIA), 'rechazado')
  assert.equal(estadoVisible({ estado: 'aprobado', enviado_en: null, vigencia_dias: 30 }, t + 90 * DIA), 'aprobado')
  assert.equal(estadoVisible({ estado: 'enviado', enviado_en: null, vigencia_dias: 30 }, t), 'enviado')
})

test('direccionLocal avisa cuando el enlace del paciente se armaría con una dirección que el paciente no puede abrir', () => {
  for (const local of ['http://localhost:5180', 'http://127.0.0.1:5180', 'https://localhost', 'http://[::1]:5180', 'http://192.168.1.20:5180', 'http://10.0.0.5', 'http://clinica.local', 'http://mi-pc.test']) assert.equal(direccionLocal(local), true, local)
  for (const publica of ['https://presentador.ejemplo.com', 'https://presentador-planes.workers.dev', 'https://localhost.ejemplo.com', 'https://clinica.cr']) assert.equal(direccionLocal(publica), false, publica)
})

// El correo ya no sale "pelado": trae las cifras para que el paciente decida sin abrir el PDF. Por qué importa: si el total del correo difiere del PDF, la clínica queda
// comprometida con dos precios distintos.
test('resumenCorreo del caso A: el total es el mismo que imprime el PDF, trae las cuotas y el "Válido hasta el"', () => {
  const d = caso31()
  const r = resumenCorreo(d, new Date('2026-11-02T15:00:00Z'), 30)
  const neto = calcularPlan(d.etapas, d.items, d.descuentoPlan).neto
  assert.ok(neto.min !== neto.max, 'el caso A tiene un opcional, así que el total es un rango')
  const cuotas = calcularPlanEnCuotas(d.etapas, d.items, d.descuentoPlan).neto
  const difiere = cuotas.min !== neto.min || cuotas.max !== neto.max
  const rango = (x) => (x.min === x.max ? formatearMonto(x.min) : `de ${formatearMonto(x.min)} a ${formatearMonto(x.max)}`)
  // Como el PDF: si en cuotas da otra cifra, el total es "de contado" y se dice cuánto suman las cuotas; si da lo mismo, no se repite.
  assert.ok(r.includes(`${difiere ? 'Total de contado' : 'Total'}: ${rango(neto)}, según los opcionales que elija`), r)
  assert.equal(r.includes(`En cuotas: ${rango(cuotas)} en total`), difiere, r)
  assert.ok(r.includes('Válido hasta el 2 de diciembre de 2026'), r)
  assert.ok(r.includes('2556-0000 / 8888-0000') && r.includes('clinica@ejemplo.test'), r)
  assert.ok(!r.includes('Blanqueamiento'), 'los opcionales no se listan como incluidos')
  assert.ok(!/—|undefined|null/.test(r), r)
})

test('resumenCorreo con 7 líneas lista 5 y "y 2 más"; sin teléfono ni correo de la clínica omite la línea de contacto; sin cuotas omite "En cuotas"', () => {
  const items = Array.from({ length: 7 }, (_, i) => item(`x${i}`, 'e1', `Servicio ${i + 1}`, 10_000))
  const d = caso31({ items, clinica: { ...caso31().clinica, telefonos: null, correo: null } })
  const r = resumenCorreo(d, new Date('2026-11-02T15:00:00Z'), 30)
  assert.ok(r.includes('Incluye: Servicio 1, Servicio 2, Servicio 3, Servicio 4, Servicio 5 y 2 más'), r)
  assert.ok(!r.includes('Para aceptarlo'), r)
  assert.ok(!r.includes('En cuotas'), r)
  assert.ok(r.includes('Total: ') && !r.includes('según los opcionales'), 'sin opcionales el total es una sola cifra')
})

test('el resumen del correo usa el mismo rótulo del total que el PDF: el texto personalizado del plan, y "(de contado)" cuando hay cuotas (el paciente no ve dos nombres para lo mismo)', () => {
  const base = caso31()
  const hoy = new Date(2026, 10, 2)
  const propio = { ...base, plan: { ...base.plan, textoTotal: 'Inversión en su sonrisa' } }
  const r = resumenCorreo(propio, hoy, 30)
  assert.ok(/Inversión en su sonrisa( \(de contado\))?: (de )?₡/.test(r) && !r.includes('Total'), r)
  const sin = resumenCorreo({ ...base, plan: { ...base.plan, textoTotal: null } }, hoy, 30)
  assert.ok(/Total( de contado)?: (de )?₡/.test(sin), sin)
})
