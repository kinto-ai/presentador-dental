#!/usr/bin/env node
// v1.1.1, la elección de anexos de cada plan. Por qué importa: lo que lleva el documento (consentimiento, opciones de pago, anexos propios) es parte de lo que el
// doctor aprueba y de lo que el paciente firma. Si la elección viviera solo en la pantalla, la asistente marcaría un anexo, el doctor aprobaría sin verlo y el papel
// saldría distinto de lo aprobado; y si la versión 2 la perdiera, volvería a la elección por defecto sin avisar.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio } from './lib-prueba.mjs'

describe('anexos elegidos por plan', () => {
  let asistente, doctor, anexos // anexos: ids de la clínica de prueba, en el orden de la pantalla
  const patch = (token, id, cuerpo) => api('PATCH', `/rest/v1/planes?id=eq.${id}`, { token, cuerpo })
  const leer = async (token, id) => filasDe(await api('GET', `/rest/v1/planes?id=eq.${id}`, { token }))[0]
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${crypto.randomUUID().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  const enviar = async (plan) => {
    assert.equal(filasDe(await patch(doctor, plan.id, { estado: 'aprobado' })).length, 1)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch(asistente, plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    anexos = sql(`select id from public.anexos where clinica_id = ${lit(CLINICA_A)} and borrado_en is null order by creado_en`).split('\n').filter(Boolean)
    assert.ok(anexos.length >= 2, 'la clínica de prueba debe traer los anexos de fábrica')
  })

  it('un plan nuevo no tiene elección guardada (null = la de por defecto), y la asistente puede guardarla; el doctor, al abrir el mismo plan, la ve igual', async () => {
    const plan = await nuevoPlan()
    assert.equal(plan.anexos_elegidos, null)
    const r = await patch(asistente, plan.id, { anexos_elegidos: [anexos[0]] })
    assert.equal(filasDe(r).length, 1, JSON.stringify(r.cuerpo))
    assert.deepEqual((await leer(doctor, plan.id)).anexos_elegidos, [anexos[0]], 'otra persona de la clínica no vio la elección')
  })

  it('"ninguno" (arreglo vacío) es distinto de "por defecto" (null): quien desmarca todo no vuelve a recibir el consentimiento sin avisar', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, plan.id, { anexos_elegidos: [] })
    assert.deepEqual((await leer(doctor, plan.id)).anexos_elegidos, [])
  })

  it('cambiar la elección en un plan por aprobar o aprobado lo devuelve a borrador y sube la versión del contenido: el doctor aprueba lo que se envía', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, plan.id, { estado: 'por_aprobar' })
    const antes = await leer(doctor, plan.id)
    await patch(asistente, plan.id, { anexos_elegidos: [anexos[1]] })
    const despuesPorAprobar = await leer(doctor, plan.id)
    assert.equal(despuesPorAprobar.estado, 'borrador')
    assert.equal(despuesPorAprobar.contenido_version, antes.contenido_version + 1)

    assert.equal(filasDe(await patch(doctor, plan.id, { estado: 'aprobado' })).length, 1)
    assert.equal(filasDe(await patch(asistente, plan.id, { anexos_elegidos: [anexos[0], anexos[1]] })).length, 1)
    const d = await leer(doctor, plan.id)
    assert.equal(d.estado, 'borrador', 'un plan aprobado debe volver a revisión si cambian los anexos')
    assert.equal(d.aprobado_por, null)
  })

  it('guardar la misma elección otra vez no devuelve un plan aprobado a borrador (marcar y desmarcar sin cambio real no cuesta una aprobación)', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, plan.id, { anexos_elegidos: [anexos[0]] })
    await patch(doctor, plan.id, { estado: 'aprobado' })
    await patch(asistente, plan.id, { anexos_elegidos: [anexos[0]] })
    assert.equal((await leer(doctor, plan.id)).estado, 'aprobado')
  })

  it('un plan ya enviado no deja cambiar la elección (el papel que recibió el paciente no se reescribe)', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, plan.id, { anexos_elegidos: [anexos[0]] })
    await enviar(plan)
    assert.ok(rechazado(await patch(asistente, plan.id, { anexos_elegidos: [anexos[1]] })), 'se cambió la elección de un plan enviado')
    assert.ok(rechazado(await patch(doctor, plan.id, { anexos_elegidos: null })))
    assert.deepEqual((await leer(doctor, plan.id)).anexos_elegidos, [anexos[0]])
  })

  it('la versión 2 conserva la elección del plan de origen (nueva_version copia las columnas una por una), también un arreglo vacío', async () => {
    for (const eleccion of [[anexos[0], anexos[1]], [], null]) {
      const plan = await nuevoPlan()
      if (eleccion !== null) await patch(asistente, plan.id, { anexos_elegidos: eleccion })
      await enviar(plan)
      const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
      assert.equal(typeof v2, 'string', JSON.stringify(v2))
      assert.deepEqual((await leer(doctor, v2)).anexos_elegidos, eleccion, `la versión 2 perdió la elección ${JSON.stringify(eleccion)}`)
    }
  })

  it('un anexo archivado después de elegirlo no rompe nada en la base: el id queda en el arreglo y el documento lo ignora (la prueba del PDF está en anexos.check.mjs)', async () => {
    const plan = await nuevoPlan()
    const efimero = sql(`insert into public.anexos (clinica_id, clave, titulo, texto) values (${lit(CLINICA_A)}, null, 'Efímero', 'texto') returning id`).split('\n')[0]
    try {
      assert.equal(filasDe(await patch(asistente, plan.id, { anexos_elegidos: [anexos[0], efimero] })).length, 1)
      sql(`update public.anexos set borrado_en = now() where id = ${lit(efimero)}`)
      const vigentes = sql(`select id from public.anexos where clinica_id = ${lit(CLINICA_A)} and borrado_en is null`).split('\n')
      assert.ok(!vigentes.includes(efimero))
      assert.equal(filasDe(await patch(asistente, plan.id, { anexos_elegidos: [anexos[0]] })).length, 1, 'se puede seguir guardando la elección')
    } finally {
      sql(`delete from public.anexos where id = ${lit(efimero)}`)
    }
  })
})
