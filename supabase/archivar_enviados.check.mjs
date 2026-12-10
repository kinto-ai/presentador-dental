#!/usr/bin/env node
// Archivar un plan ya enviado (migración 0028). Por qué importa: un plan enviado ya está en manos del paciente y su enlace y su historial son lo que la clínica
// usa para el seguimiento; si una asistente pudiera archivarlo (hacerlo desaparecer de las listas) sin que el doctor se entere, se perdería ese seguimiento.
// Un borrador, en cambio, es trabajo en curso de la asistente: sigue pudiendo descartarlo. Corre contra Supabase LOCAL (Docker).
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CLINICA_A, DOCTOR_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar } from './lib-prueba.mjs'

const token43 = () => randomBytes(32).toString('base64url')
const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0

describe('archivar planes según el estado y el rol', () => {
  let asistente, doctor
  function plan(estado) {
    const pac = sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(CLINICA_A)}, 'Ana Pérez') returning id`).split('\n')[0]
    const id = sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(CLINICA_A)}, ${lit(pac)}, 'Ortodoncia') returning id`).split('\n')[0]
    if (estado === 'borrador') return id
    const num = `P-${1000 + (parseInt(id.slice(0, 6), 16) % 9000)}-${1000 + (parseInt(id.slice(9, 13), 16) % 9000)}`
    const cerrado = ['enviado', 'aceptado', 'rechazado'].includes(estado)
    const extra = cerrado ? `, numero = ${lit(num)}, token = ${lit(token43())}, pdf_path = ${lit(`${CLINICA_A}/presupuestos/${id}/v1.pdf`)}, enviado_en = now()` : ''
    const aceptado = estado === 'aceptado' ? `, aceptado_en = now(), aceptado_archivo = ${lit(`${CLINICA_A}/aceptados/${id}/${crypto.randomUUID()}.pdf`)}` : ''
    sql(`update public.planes set estado = ${lit(estado)}, aprobado_por = ${estado === 'borrador' ? 'null' : lit(DOCTOR_A)}${extra}${aceptado} where id = ${lit(id)}`)
    return id
  }
  const archivar = (token, id) => api('PATCH', `/rest/v1/planes?id=eq.${id}`, { token, cuerpo: { borrado_en: new Date().toISOString() } })
  const archivado = (id) => sql(`select borrado_en is not null from public.planes where id = ${lit(id)}`) === 't'

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('la asistente NO puede archivar un plan enviado, aceptado o rechazado, y el mensaje sale en español', async () => {
    for (const estado of ['enviado', 'aceptado', 'rechazado']) {
      const id = plan(estado)
      const r = await archivar(asistente, id)
      assert.ok(rechazado(r), `asistente, plan ${estado}`)
      assert.equal(r.cuerpo?.code, 'P0001')
      assert.match(r.cuerpo?.message ?? '', /Solo un doctor puede archivar o reactivar/)
      assert.equal(archivado(id), false)
    }
  })

  it('un doctor SÍ puede archivar un plan ya enviado', async () => {
    for (const estado of ['enviado', 'aceptado', 'rechazado']) {
      const id = plan(estado)
      assert.equal(filasDe(await archivar(doctor, id)).length, 1, `doctor, plan ${estado}`)
      assert.equal(archivado(id), true)
    }
  })

  it('la asistente NO puede reactivar un plan enviado que el doctor archivó (si no, deshacería lo que el doctor decidió); el doctor sí', async () => {
    const id = plan('enviado')
    assert.equal(filasDe(await archivar(doctor, id)).length, 1)
    const reactivar = (token) => api('PATCH', `/rest/v1/planes?id=eq.${id}`, { token, cuerpo: { borrado_en: null } })
    const r = await reactivar(asistente)
    assert.ok(rechazado(r))
    assert.match(r.cuerpo?.message ?? '', /archivar o reactivar/)
    assert.equal(archivado(id), true)
    assert.equal(filasDe(await reactivar(doctor)).length, 1)
    assert.equal(archivado(id), false)
  })

  it('un plan aprobado y archivado no se puede pasar a enviado: si no, la asistente lo archivaría y luego lo enviaría, esquivando la regla de que solo un doctor archiva lo enviado', async () => {
    for (const [quien, token] of [['asistente', asistente], ['doctor', doctor]]) {
      const id = plan('aprobado')
      assert.equal(filasDe(await archivar(asistente, id)).length, 1)
      const num = `P-${1000 + (parseInt(id.slice(0, 6), 16) % 9000)}-${1000 + (parseInt(id.slice(9, 13), 16) % 9000)}`
      const r = await api('PATCH', `/rest/v1/planes?id=eq.${id}`, { token, cuerpo: { estado: 'enviado', numero: num, token: token43(), pdf_path: `${CLINICA_A}/presupuestos/${id}/v1.pdf` } })
      assert.ok(rechazado(r), quien)
      assert.match(r.cuerpo?.message ?? '', /plan archivado/, `${quien}: debe fallar por el archivo, no por otra guardia (${JSON.stringify(r.cuerpo)})`)
      assert.equal(sql(`select estado from public.planes where id = ${lit(id)}`), 'aprobado')
    }
  })

  it('la asistente sigue pudiendo archivar un borrador, un plan por aprobar y uno aprobado (trabajo en curso)', async () => {
    for (const estado of ['borrador', 'por_aprobar', 'aprobado']) {
      const id = plan(estado)
      assert.equal(filasDe(await archivar(asistente, id)).length, 1, `asistente, plan ${estado}`)
      assert.equal(archivado(id), true)
    }
  })
})
