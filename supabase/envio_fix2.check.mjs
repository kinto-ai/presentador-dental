#!/usr/bin/env node
// Ronda de arreglos 2 del Bloque 5 (migración 0017). Por qué importan: en el remoto ya hay presupuestos numerados ANTES de la tabla de reservas
// (P-2026-0001). Si la numeración solo mirara las reservas, la siguiente reserva repetiría ese número, chocaría con el índice único al enviar
// y ese plan no se podría enviar nunca. Y un plan enviado sin número, enlace o PDF no tendría qué abrir el paciente.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLAVE_SEMILLA, CLINICA_A, sql, lit, api, filasDe, entrar, nuevaClinica, camposDeEnvio } from './lib-prueba.mjs'

const anio = new Date().getFullYear()

describe('numeración que continúa tras los envíos anteriores', () => {
  let asistente, doctor
  const nuevoPlan = async (token, clinicaId) => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: clinicaId, nombre: 'Paciente' } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: clinicaId, paciente_id: pac.id } })).cuerpo[0]
  }
  const aprobado = async (token, clinicaId) => {
    const p = await nuevoPlan(token, clinicaId)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${p.id}`, { token, cuerpo: { estado: 'aprobado' } })).length, 1)
    return p
  }
  const enviar = (token, plan, cuerpo) => api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token, cuerpo: { estado: 'enviado', ...cuerpo } })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('un plan numerado antes de las reservas (planes.numero sin fila de reserva) no se repite: el envío nuevo recibe el siguiente y pasa a enviado', async () => {
    const C = await nuevaClinica() // clínica limpia: el siguiente tiene que ser exactamente el 0002
    const previo = await nuevoPlan(C.token, C.clinicaId)
    sql(`update public.planes set numero = ${lit(`P-${anio}-0001`)}, estado = 'enviado', enviado_en = now() where id = ${lit(previo.id)}`) // como administración: datos de antes
    assert.equal(sql(`select count(*) from public.numeros_reservados where plan_id = ${lit(previo.id)}`), '0', 'sin reserva, como en el remoto')

    const nuevo = await aprobado(C.token, C.clinicaId)
    const campos = await camposDeEnvio(C.token, nuevo.id, C.clinicaId)
    assert.equal(campos.numero, `P-${anio}-0002`, 'continúa después del 0001')
    const r = await enviar(C.token, nuevo, campos)
    assert.equal(filasDe(r).length, 1, `debía pasar a enviado: ${JSON.stringify(r.cuerpo)}`)
    assert.equal(filasDe(r)[0].numero, `P-${anio}-0002`)
  })

  it('un plan aprobado que ya trae número puesto (sin reserva) lo conserva: reservar devuelve ese mismo número y el envío pasa', async () => {
    const C = await nuevaClinica()
    const plan = await aprobado(C.token, C.clinicaId)
    sql(`update public.planes set numero = ${lit(`P-${anio}-0007`)} where id = ${lit(plan.id)}`)
    const campos = await camposDeEnvio(C.token, plan.id, C.clinicaId)
    assert.equal(campos.numero, `P-${anio}-0007`)
    assert.equal(filasDe(await enviar(C.token, plan, campos)).length, 1)
    const otro = await aprobado(C.token, C.clinicaId)
    assert.equal((await camposDeEnvio(C.token, otro.id, C.clinicaId)).numero, `P-${anio}-0008`, 'y el siguiente sigue de ahí')
  })

  it('al pasar a enviado el número, el enlace y el PDF son obligatorios: sin alguno de los tres se rechaza', async () => {
    const plan = await aprobado(doctor, CLINICA_A)
    const campos = await camposDeEnvio(asistente, plan.id)
    for (const falta of ['numero', 'token', 'pdf_path']) {
      const { [falta]: _quitado, ...resto } = campos
      assert.ok(rechazado(await enviar(asistente, plan, resto)), `sin ${falta}`)
    }
    assert.ok(rechazado(await enviar(asistente, plan, {})), 'sin nada')
    assert.equal(sql(`select estado from public.planes where id = ${lit(plan.id)}`), 'aprobado')
    assert.equal(filasDe(await enviar(asistente, plan, campos)).length, 1, 'con los tres sí')
  })

  it('cada clínica numera aparte: con un envío viejo sin reserva en cada una, las dos siguen desde ahí', async () => {
    const C = await nuevaClinica()
    const D = await nuevaClinica()
    for (const clinica of [C, D]) {
      const p = await nuevoPlan(clinica.token, clinica.clinicaId)
      sql(`update public.planes set numero = ${lit(`P-${anio}-0003`)} where id = ${lit(p.id)}`)
    }
    const a = await aprobado(C.token, C.clinicaId)
    const b = await aprobado(D.token, D.clinicaId)
    assert.equal((await camposDeEnvio(C.token, a.id, C.clinicaId)).numero, `P-${anio}-0004`)
    assert.equal((await camposDeEnvio(D.token, b.id, D.clinicaId)).numero, `P-${anio}-0004`)
  })
})
