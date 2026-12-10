// El historial de un plan (v1.3.0): qué ve la clínica en "Seguimiento". Por qué importa: el doctor decide a quién llamar con esto. Cada apertura
// del enlace no puede llenar la lista (solo la primera y la última), la respuesta vieja del paciente no puede seguir avisando después de que la
// clínica corrigió el estado, y el orden tiene que ser del más nuevo al más viejo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarHistorial } from './eventos.ts'
import { ultimaRespuesta, respuestasVigentes } from '../../supabase/functions/_shared/respuestas.ts'

const e = (tipo, creado_en, extra = {}) => ({ tipo, creado_en, detalle: null, usuario_id: null, ...extra })

test('ultimaRespuesta: la más reciente del paciente; sin respuestas, null', () => {
  assert.equal(ultimaRespuesta([]), null)
  assert.equal(ultimaRespuesta([e('abierto', '2026-11-06T10:00:00Z'), e('envio_correo', '2026-11-06T09:00:00Z')]), null)
  assert.equal(ultimaRespuesta([e('paciente_dudas', '2026-11-06T10:00:00Z'), e('paciente_acepta', '2026-11-06T11:00:00Z')]), 'acepta')
  assert.equal(ultimaRespuesta([e('paciente_acepta', '2026-11-06T10:00:00Z'), e('paciente_agendar', '2026-11-06T09:00:00Z')]), 'acepta', 'el orden de la lista no importa')
})

test('ultimaRespuesta: una corrección de estado posterior borra la respuesta (era de antes de corregir)', () => {
  assert.equal(ultimaRespuesta([e('paciente_acepta', '2026-11-06T10:00:00Z'), e('estado_corregido', '2026-11-06T12:00:00Z')]), null)
  assert.equal(ultimaRespuesta([e('estado_corregido', '2026-11-06T12:00:00Z'), e('paciente_dudas', '2026-11-06T13:00:00Z')]), 'dudas')
})

test('el historial va del más nuevo al más viejo y nombra cada cosa en español', () => {
  const h = armarHistorial([
    e('envio_correo', '2026-11-06T10:00:00Z'),
    e('envio_whatsapp', '2026-11-06T10:05:00Z'),
    e('paciente_acepta', '2026-11-06T12:00:00Z'),
    e('paciente_dudas', '2026-11-06T11:00:00Z'),
    e('paciente_agendar', '2026-11-06T11:30:00Z'),
  ], {})
  assert.deepEqual(h.map((x) => x.texto), ['El paciente tocó: Acepto', 'El paciente tocó: Quiero agendar', 'El paciente tocó: Tengo dudas', 'Enviado por WhatsApp', 'Enviado por correo'])
  assert.equal(h[0].fecha, '2026-11-06T12:00:00Z')
})

test('muchas aperturas salen como dos líneas (primera y última vez); una sola, como una', () => {
  const muchas = armarHistorial([e('abierto', '2026-11-06T10:00:00Z'), e('abierto', '2026-11-06T11:00:00Z'), e('abierto', '2026-11-06T12:00:00Z'), e('abierto', '2026-11-06T13:00:00Z')], {})
  assert.deepEqual(muchas.map((x) => [x.texto, x.fecha]), [['Abierto desde el enlace (última vez)', '2026-11-06T13:00:00Z'], ['Abierto desde el enlace (primera vez)', '2026-11-06T10:00:00Z']])
  const una = armarHistorial([e('abierto', '2026-11-06T10:00:00Z')], {})
  assert.deepEqual(una.map((x) => x.texto), ['Abierto desde el enlace'])
})

test('una corrección dice el estado anterior y quién la hizo; sin nombre conocido, no inventa uno', () => {
  const ev = [e('estado_corregido', '2026-11-06T12:00:00Z', { detalle: 'aceptado', usuario_id: 'u1' })]
  assert.equal(armarHistorial(ev, { u1: 'Dra. Pérez' })[0].texto, 'Vuelto a Enviado (estaba Aceptado) por Dra. Pérez')
  assert.equal(armarHistorial(ev, {})[0].texto, 'Vuelto a Enviado (estaba Aceptado)')
  assert.equal(armarHistorial([e('estado_corregido', '2026-11-06T12:00:00Z', { detalle: 'rechazado' })], {})[0].texto, 'Vuelto a Enviado (estaba Rechazado)')
})

// Por qué importa: si el paciente tocó "Acepto" y después "Tengo dudas", la clínica tiene que seguir viendo el sí (antes la marca desaparecía).
test('respuestasVigentes: cada respuesta desde la última corrección, con su fecha más reciente; "Acepto" no se pierde por un "Tengo dudas" posterior', () => {
  assert.deepEqual(respuestasVigentes([]), {})
  assert.deepEqual(respuestasVigentes([e('paciente_acepta', '2026-11-06T10:00:00Z'), e('paciente_dudas', '2026-11-06T11:00:00Z')]),
    { acepta: '2026-11-06T10:00:00Z', dudas: '2026-11-06T11:00:00Z' })
  assert.deepEqual(respuestasVigentes([e('paciente_acepta', '2026-11-06T10:00:00Z'), e('paciente_acepta', '2026-11-06T12:00:00Z')]), { acepta: '2026-11-06T12:00:00Z' })
  assert.deepEqual(respuestasVigentes([e('paciente_acepta', '2026-11-06T10:00:00Z'), e('estado_corregido', '2026-11-06T11:00:00Z'), e('paciente_dudas', '2026-11-06T12:00:00Z')]),
    { dudas: '2026-11-06T12:00:00Z' }, 'lo de antes de una corrección ya no cuenta')
  assert.deepEqual(respuestasVigentes([e('abierto', '2026-11-06T10:00:00Z'), e('envio_correo', '2026-11-06T09:00:00Z')]), {})
})
