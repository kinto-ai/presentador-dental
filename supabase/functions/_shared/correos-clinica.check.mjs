// Los dos correos de acompañamiento a la clínica (tanda 13), solo la plantilla (sin base ni Resend). Por qué importan: son lo primero que lee un doctor nuevo, así que el asunto
// tiene que decir de qué se trata sin abrirlo, el correo no puede salir con marcadores sin llenar ni rayas largas, y el nombre de la clínica lo escribe un tercero:
// no puede abrir una etiqueta en el HTML ni romper el encabezado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarBienvenida, armarPrimerPlan, esc } from './correos-clinica.ts'

const base = { clinica: { nombre: 'Clínica Dental Pérez' }, doctor: 'Dra. Ana Pérez', para: 'doctora@ejemplo.cr', appUrl: 'https://presentador.ejemplo.cr/' }
const correos = { bienvenida: armarBienvenida(base), primerPlan: armarPrimerPlan(base) }

test('el asunto y el primer párrafo dicen de qué se trata y de qué clínica, sin abrir el correo', () => {
  assert.equal(correos.bienvenida.subject, 'La clínica Clínica Dental Pérez ya está creada en Presentador Dental')
  assert.equal(correos.primerPlan.subject, 'Cómo crear el primer plan de Clínica Dental Pérez en Presentador Dental')
  assert.match(correos.bienvenida.text.split('\n')[2], /ya quedó creada/)
  assert.match(correos.primerPlan.text.split('\n')[2], /guía corta para crear el primer plan/)
  assert.ok(correos.bienvenida.text.startsWith('Hola, Dra. Ana Pérez:'))
  assert.ok(armarBienvenida({ ...base, doctor: null }).text.startsWith('Hola:\n'), 'sin nombre del doctor, un saludo que no queda cojo')
})

// La guía tiene que nombrar los pasos que la app muestra de verdad (Crear plan y las tres pestañas del plan) y poner cada botón en su paso: un doctor que
// busca "Aprobar plan" en Documento, o un paso "Enviar" que no existe, no logra crear su primer plan (lo encontró el recorrido del 16-nov).
test('texto plano y HTML traen el botón y el enlace a la app (sin la barra final), y el de primer plan nombra los cuatro pasos que existen, con cada botón en su paso', () => {
  for (const c of Object.values(correos)) {
    assert.match(c.text, /: https:\/\/presentador\.ejemplo\.cr\n/)
    assert.ok(c.html.includes('href="https://presentador.ejemplo.cr"'))
    assert.deepEqual(c.to, ['doctora@ejemplo.cr'])
    assert.match(c.from, /^"Presentador Dental" <presupuestos@avisos\.ejemplo\.com>$/, 'el mismo remitente verificado en Resend')
    assert.match(c.text, /Recibir correos de ayuda para empezar/, 'dice cómo dejar de recibirlos')
    assert.ok(c.text.includes('') && c.html.includes(''), 'el pie lleva la marca')
  }
  const pasos = correos.primerPlan.text.split('\n').filter((l) => /^\d\. /.test(l))
  assert.deepEqual(pasos.map((l) => l.match(/^\d\. ([^:]+):/)?.[1]), ['Crear plan', 'Diagnóstico', 'Plan', 'Documento'])
  assert.match(pasos[2], /"Enviar a aprobación".*"Aprobar plan"/, 'la aprobación está en el paso Plan')
  assert.match(pasos[3], /"Enviar por correo".*"Enviar por WhatsApp".*"Descargar PDF"/, 'el envío está en el paso Documento')
})

test('ningún correo sale con marcadores sin llenar, rayas largas ni imágenes remotas', () => {
  for (const c of Object.values(correos)) for (const parte of [c.subject, c.text, c.html]) {
    assert.ok(!/\{\{|\}\}|undefined|null|\[object/.test(parte), 'marcador o valor sin llenar')
    assert.ok(!parte.includes('—') && !parte.includes('–'), 'sin rayas largas')
  }
  for (const c of Object.values(correos)) {
    assert.ok(!/<img|<script|url\(|<link/i.test(c.html), 'nada remoto que Gmail bloquee')
    assert.ok([...c.html.matchAll(/(?:href|src)="([^"]*)"/g)].every(([, u]) => u === 'https://presentador.ejemplo.cr'), 'el único enlace es el de la app')
  }
})

test('una clínica llamada <script> no abre una etiqueta: el HTML la escapa y el texto plano la deja como está', () => {
  const mala = { ...base, clinica: { nombre: '<script>alert(1)</script> & "Co"' }, doctor: '<b>Dr.</b>' }
  for (const c of [armarBienvenida(mala), armarPrimerPlan(mala)]) {
    assert.ok(!c.html.includes('<script') && !c.html.includes('<b>'))
    assert.ok(c.html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Co&quot;'))
    assert.ok(c.text.includes('<script>alert(1)</script> & "Co"'), 'el texto plano no se escapa (no es HTML)')
  }
  assert.equal(esc(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;')
})

test('un nombre con saltos de línea no rompe el asunto ni el remitente, ni suma destinatarios', () => {
  const c = armarPrimerPlan({ ...base, clinica: { nombre: 'Mala\r\nBcc: z@x.test' } })
  assert.ok(!/[\r\n]/.test(c.subject) && !/[\r\n]/.test(c.from))
  assert.deepEqual(c.to, ['doctora@ejemplo.cr'])
  assert.ok(!('cc' in c) && !('bcc' in c))
})

test('no promete "mañana", no dice "odontograma" y el pie nombra al doctor responsable (el destinatario es el doctor más antiguo, no necesariamente quien creó la clínica)', () => {
  for (const c of Object.values(correos)) {
    assert.ok(!/mañana|odontograma/i.test(c.text), 'ni promesa de fecha ni un nombre que la pantalla no usa')
    assert.match(c.text, /Este correo lo recibe el doctor responsable de la clínica\./)
    assert.ok(!/quien creó la clínica\.$/m.test(c.text))
  }
  assert.match(correos.bienvenida.text, /en los próximos días/)
  assert.match(correos.primerPlan.text, /correo del paciente es opcional, pero hace falta para poder enviarle el plan por correo/)
})

test('la versión HTML es sencilla: sin tablas anidadas ni estilos externos, con ancho máximo para celular', () => {
  for (const c of Object.values(correos)) {
    assert.match(c.html, /name="viewport"/)
    assert.match(c.html, /max-width:560px/)
    assert.ok(!/<style|<table|@import/i.test(c.html))
  }
})
