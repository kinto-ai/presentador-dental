#!/usr/bin/env node
// Base de la respuesta y el seguimiento (v1.3.0, migración 0026). Por qué importa: el historial (envíos, aperturas, respuestas del paciente, correcciones)
// es lo que la clínica usa para saber a quién llamar y quién tocó qué; si cualquiera pudiera escribir o borrar eventos, o una asistente pudiera deshacer
// una aceptación, el seguimiento dejaría de ser confiable. Y "corregir un estado" no puede ser una puerta para editar un plan ya enviado.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CLINICA_A, DOCTOR_A, ASISTENTE_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const token43 = () => randomBytes(32).toString('base64url')
const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0

describe('plan_eventos y corregir un estado', () => {
  let asistente, doctor, B
  /** Un plan ya en ese estado, armado como administración (la guardia no corre sin sesión), con su aceptación si corresponde. */
  function plan(estado = 'enviado', clinica = CLINICA_A) {
    const pac = sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(clinica)}, 'Ana Pérez') returning id`).split('\n')[0]
    const id = sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(clinica)}, ${lit(pac)}, 'Ortodoncia') returning id`).split('\n')[0]
    const num = `P-${1000 + (parseInt(id.slice(0, 6), 16) % 9000)}-${1000 + (parseInt(id.slice(9, 13), 16) % 9000)}`
    const aceptado = estado === 'aceptado' ? `, aceptado_en = now(), aceptado_archivo = ${lit(`${clinica}/aceptados/${id}/${crypto.randomUUID()}.pdf`)}` : ''
    sql(`update public.planes set estado = ${lit(estado)}, numero = ${lit(num)}, token = ${lit(token43())}, pdf_path = ${lit(`${clinica}/presupuestos/${id}/v1.pdf`)}, aprobado_por = ${clinica === CLINICA_A ? lit(DOCTOR_A) : 'null'}, enviado_en = now()${aceptado} where id = ${lit(id)}`)
    return id
  }
  const patch = (token, id, cuerpo) => api('PATCH', `/rest/v1/planes?id=eq.${id}`, { token, cuerpo })
  const fila = (id) => JSON.parse(sql(`select row_to_json(p) from public.planes p where id = ${lit(id)}`))
  const eventos = (id) => JSON.parse(sql(`select coalesce(json_agg(e order by creado_en), '[]') from public.plan_eventos e where plan_id = ${lit(id)}`))
  const evento = (token, plan_id, tipo, extra = {}) => api('POST', '/rest/v1/plan_eventos', { token, cuerpo: { clinica_id: CLINICA_A, plan_id, tipo, usuario_id: ASISTENTE_A, ...extra } })

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  it('una asistente NO puede pasar un plan aceptado o rechazado a enviado; un doctor sí, y queda anotado quién y qué estado tenía', async () => {
    for (const antes of ['aceptado', 'rechazado']) {
      const id = plan(antes)
      assert.ok(rechazado(await patch(asistente, id, { estado: 'enviado' })), `asistente, desde ${antes}`)
      assert.equal(fila(id).estado, antes)
      assert.equal(eventos(id).length, 0, 'un intento rechazado no deja evento')
      const r = await patch(doctor, id, { estado: 'enviado' })
      assert.equal(filasDe(r).length, 1, `el doctor debía poder corregir desde ${antes}: ${JSON.stringify(r.cuerpo)}`)
      const [e, ...resto] = eventos(id)
      assert.equal(resto.length, 0)
      assert.equal(e.tipo, 'estado_corregido')
      assert.equal(e.detalle, antes)
      assert.equal(e.usuario_id, DOCTOR_A)
      assert.equal(e.clinica_id, CLINICA_A)
    }
  })

  it('al volver a enviado la fecha y el archivo de aceptación quedan vacíos, aunque el navegador mande otros valores', async () => {
    const id = plan('aceptado')
    const r = await patch(doctor, id, { estado: 'enviado', aceptado_en: '2026-01-01T00:00:00Z', aceptado_archivo: `${CLINICA_A}/aceptados/${id}/${crypto.randomUUID()}.pdf` })
    assert.equal(filasDe(r).length, 1)
    const f = fila(id)
    assert.equal(f.aceptado_en, null)
    assert.equal(f.aceptado_archivo, null)
  })

  it('corregir no abre la puerta a editar: ni el nombre ni el estado junto con otro cambio pasan, y el plan corregido sigue cerrado', async () => {
    const id = plan('aceptado')
    assert.ok(rechazado(await patch(doctor, id, { estado: 'enviado', nombre: 'Otro nombre' })), 'estado + nombre en el mismo paso')
    assert.equal(fila(id).estado, 'aceptado')
    assert.equal(filasDe(await patch(doctor, id, { estado: 'enviado' })).length, 1)
    assert.ok(rechazado(await patch(doctor, id, { nombre: 'Otro nombre' })), 'ya enviado de nuevo: no se edita')
    assert.ok(rechazado(await patch(doctor, id, { vigencia_dias: 1 })))
    assert.equal(fila(id).nombre, 'Ortodoncia')
  })

  it('las demás transiciones de estado siguen igual: de aceptado no se pasa a rechazado, y de enviado a enviado no deja evento', async () => {
    const id = plan('aceptado')
    assert.ok(rechazado(await patch(doctor, id, { estado: 'rechazado' })))
    const otro = plan('enviado')
    await patch(doctor, otro, { estado: 'enviado' })
    assert.equal(eventos(otro).length, 0)
  })

  it('una asistente anota "envio_whatsapp" en un plan enviado de su clínica, a su nombre; nada más', async () => {
    const id = plan('enviado')
    assert.equal(filasDe(await evento(asistente, id, 'envio_whatsapp')).length, 1)
    for (const tipo of ['paciente_acepta', 'paciente_dudas', 'paciente_agendar', 'abierto', 'envio_correo', 'estado_corregido']) {
      assert.ok(rechazado(await evento(asistente, id, tipo)), `no debía poder anotar ${tipo}`)
    }
    assert.ok(rechazado(await evento(asistente, id, 'envio_whatsapp', { usuario_id: DOCTOR_A })), 'a nombre de otra persona')
    assert.ok(rechazado(await evento(asistente, id, 'envio_whatsapp', { usuario_id: null })), 'sin nombre')
    assert.ok(rechazado(await evento(asistente, id, 'envio_whatsapp', { creado_en: '2030-01-01T00:00:00Z' })), 'la fecha la pone la base: no se puede fechar un envío')
    assert.ok(rechazado(await evento(asistente, id, 'envio_whatsapp', { detalle: 'texto libre' })), 'el detalle tampoco lo escribe un miembro')
    assert.deepEqual(eventos(id).map((e) => e.tipo), ['envio_whatsapp'])
  })

  it('no se anota en un plan de otra clínica, ni con la clínica de otra, ni en un plan que no está enviado', async () => {
    const ajeno = plan('enviado', B.clinicaId)
    assert.ok(rechazado(await evento(asistente, ajeno, 'envio_whatsapp')), 'plan ajeno con clinica_id propia')
    assert.ok(rechazado(await evento(asistente, ajeno, 'envio_whatsapp', { clinica_id: B.clinicaId })), 'plan ajeno con su clínica')
    const mio = plan('enviado')
    assert.ok(rechazado(await evento(asistente, mio, 'envio_whatsapp', { clinica_id: B.clinicaId })), 'plan propio con la clínica de otra')
    assert.ok(rechazado(await evento(B.token, mio, 'envio_whatsapp', { clinica_id: B.clinicaId, usuario_id: B.userId })), 'una usuaria de otra clínica')
    for (const estado of ['aceptado', 'rechazado', 'aprobado']) assert.ok(rechazado(await evento(asistente, plan(estado), 'envio_whatsapp')), estado)
    assert.equal(eventos(ajeno).length, 0)
  })

  it('los eventos los leen los miembros de la clínica y nadie más; nadie los actualiza ni los borra', async () => {
    const id = plan('enviado')
    await evento(asistente, id, 'envio_whatsapp')
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_eventos?plan_id=eq.${id}`, { token: doctor })).length, 1)
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_eventos?plan_id=eq.${id}`, { token: B.token })).length, 0, 'otra clínica')
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_eventos?plan_id=eq.${id}`)).length, 0, 'sin sesión')
    for (const token of [doctor, asistente]) {
      assert.ok(rechazado(await api('DELETE', `/rest/v1/plan_eventos?plan_id=eq.${id}`, { token })))
      assert.ok(rechazado(await api('PATCH', `/rest/v1/plan_eventos?plan_id=eq.${id}`, { token, cuerpo: { tipo: 'abierto' } })))
    }
    assert.deepEqual(eventos(id).map((e) => e.tipo), ['envio_whatsapp'])
  })

  it('la función que anota con ventana de tiempo no la llama ninguna sesión (solo la llave de servicio)', async () => {
    const id = plan('enviado')
    const r = await api('POST', '/rest/v1/rpc/anotar_evento', { token: doctor, cuerpo: { p_plan: id, p_tipo: 'abierto', p_minutos: 30 } })
    assert.ok(r.status >= 400)
    assert.equal(eventos(id).length, 0)
  })

  it('anotar_evento: dentro de la ventana anota una sola vez; fuera de ella, otra (la marca cada 30 o 10 minutos del plan)', () => {
    const id = plan('enviado')
    const anotar = () => sql(`select public.anotar_evento(${lit(id)}, 'abierto', 30)`)
    assert.equal(anotar(), 't')
    assert.equal(anotar(), 'f')
    sql(`update public.plan_eventos set creado_en = now() - interval '31 minutes' where plan_id = ${lit(id)}`)
    assert.equal(anotar(), 't')
    assert.equal(eventos(id).length, 2)
  })

  it('la vista de la última respuesta: la última del paciente, y se borra cuando la clínica corrige el estado', async () => {
    const id = plan('enviado')
    sql(`insert into public.plan_eventos (clinica_id, plan_id, tipo, creado_en) values (${lit(CLINICA_A)}, ${lit(id)}, 'paciente_dudas', now() - interval '2 hours'), (${lit(CLINICA_A)}, ${lit(id)}, 'paciente_acepta', now() - interval '1 hour')`)
    const leer = async () => filasDe(await api('GET', `/rest/v1/plan_ultima_respuesta?plan_id=eq.${id}`, { token: doctor }))
    assert.deepEqual((await leer()).map((f) => f.tipo), ['paciente_acepta'])
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_ultima_respuesta?plan_id=eq.${id}`, { token: B.token })).length, 0, 'otra clínica no la ve')
    sql(`insert into public.plan_eventos (clinica_id, plan_id, tipo, detalle) values (${lit(CLINICA_A)}, ${lit(id)}, 'estado_corregido', 'aceptado')`)
    assert.deepEqual(await leer(), [])
  })
})
