#!/usr/bin/env node
// Pruebas de planes, diagnóstico y ortodoncia (Bloque 2). Por qué importan: el diagnóstico es dato de salud (Ley 8968): cada clínica ve solo
// el suyo, una fila nunca apunta a un paciente, plan u hallazgo de otra clínica, nada se borra de verdad y la bitácora dice quién lo marcó.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'
import { esDienteFDI } from '../src/lib/diagnostico.ts'

const guid = () => crypto.randomUUID()

describe('planes, diagnóstico y ortodoncia', () => {
  let asistenteA, doctorA, B, pacA, planA, hallazgoCaries, hallazgoB

  const nuevoPaciente = async (token, clinica_id) => (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
  const nuevoPlan = (token, clinica_id, paciente_id, extra = {}) => api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id, paciente_id, ...extra } })
  const nuevoDx = (token, cuerpo) => api('POST', '/rest/v1/diagnosticos', { token, cuerpo })

  before(async () => {
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
    pacA = await nuevoPaciente(asistenteA, CLINICA_A)
    planA = (await nuevoPlan(asistenteA, CLINICA_A, pacA.id)).cuerpo[0]
    hallazgoCaries = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
    hallazgoB = guid()
    sql(`insert into public.hallazgos (id, clinica_id, grupo, nombre) values (${lit(hallazgoB)}, ${lit(B.clinicaId)}, 'Dientes', 'Caries de B')`)
  })

  it('un plan nuevo nace en borrador, versión 1, vigencia de 30 días y sin envío ni aprobación', () => {
    assert.equal(planA.estado, 'borrador')
    assert.equal(planA.version, 1)
    assert.equal(planA.vigencia_dias, 30)
    assert.equal(planA.nombre, 'Plan de tratamiento')
    for (const c of ['numero', 'token', 'aprobado_por', 'aprobado_en', 'enviado_en', 'aceptado_en', 'aceptado_archivo', 'descuento_nombre', 'descuento_tipo', 'descuento_valor', 'plan_anterior_id']) {
      assert.equal(planA[c], null, c)
    }
  })

  it('el estado solo puede ser uno de la lista; versión, vigencia y nombre tienen que tener sentido', async () => {
    // Desde la app un plan nace en borrador (lo exige la guardia de la migración 0010); la lista de estados se prueba como administración.
    for (const estado of ['borrador', 'por_aprobar', 'aprobado', 'enviado', 'aceptado', 'rechazado', 'vencido']) {
      sql(`insert into public.planes (clinica_id, paciente_id, estado) values (${lit(CLINICA_A)}, ${lit(pacA.id)}, ${lit(estado)})`)
    }
    assert.throws(() => sql(`insert into public.planes (clinica_id, paciente_id, estado) values (${lit(CLINICA_A)}, ${lit(pacA.id)}, 'cerrado')`), /violates check constraint "planes_estado_check"/)
    assert.equal((await nuevoPlan(asistenteA, CLINICA_A, pacA.id, { estado: 'borrador' })).status, 201)
    for (const malo of [{ estado: 'cerrado' }, { estado: 'aprobado' }, { version: 0 }, { vigencia_dias: 0 }, { vigencia_dias: 366 }, { nombre: '  ' }, { descuento_tipo: 'regalo' }]) {
      assert.ok((await nuevoPlan(asistenteA, CLINICA_A, pacA.id, malo)).status >= 400, JSON.stringify(malo))
    }
  })

  it('una clínica no ve ni toca los planes de otra, ni apunta un plan a un paciente o plan anterior ajeno', async () => {
    const pacB = await nuevoPaciente(B.token, B.clinicaId)
    const planB = (await nuevoPlan(B.token, B.clinicaId, pacB.id)).cuerpo[0]
    assert.equal(filasDe(await api('GET', `/rest/v1/planes?id=eq.${planB.id}`, { token: asistenteA })).length, 0)
    assert.equal(filasDe(await api('GET', `/rest/v1/planes?id=eq.${planA.id}`, { token: B.token })).length, 0)
    assert.equal(filasDe(await api('GET', `/rest/v1/planes?id=eq.${planA.id}`)).length, 0, 'sin sesión no se ve')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${planB.id}`, { token: asistenteA, cuerpo: { nombre: 'Hackeado' } })).length, 0)
    // plan de A sobre paciente de B (y al revés), con la clínica propia o con la ajena
    assert.ok((await nuevoPlan(asistenteA, CLINICA_A, pacB.id)).status >= 400, 'paciente ajeno')
    assert.ok((await nuevoPlan(asistenteA, B.clinicaId, pacB.id)).status >= 400, 'clínica ajena')
    assert.ok((await nuevoPlan(asistenteA, CLINICA_A, pacA.id, { plan_anterior_id: planB.id })).status >= 400, 'plan anterior ajeno')
    const hijo = await nuevoPlan(asistenteA, CLINICA_A, pacA.id, { plan_anterior_id: planA.id, version: 2 })
    assert.equal(hijo.status, 201, 'el propio sí')
    // mudar un plan a otra clínica
    const mudar = await api('PATCH', `/rest/v1/planes?id=eq.${planA.id}`, { token: asistenteA, cuerpo: { clinica_id: B.clinicaId } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0)
  })

  it('un diagnóstico guarda hallazgo, dientes, caras y observaciones, y su clínica es la del plan', async () => {
    const r = await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: [36, 47], caras: ['oclusal', 'mesial'], observaciones: 'Se nota en la radiografía' })
    assert.equal(r.status, 201)
    assert.deepEqual(r.cuerpo[0].dientes, [36, 47])
    assert.deepEqual(r.cuerpo[0].caras, ['oclusal', 'mesial'])
    const solo = await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries })
    assert.equal(solo.status, 201, 'sin dientes ni caras (hallazgos de encías o mordida)')
    assert.deepEqual(solo.cuerpo[0].dientes, [])
    assert.deepEqual(solo.cuerpo[0].caras, [])
  })

  it('la base solo acepta dientes de la numeración FDI (permanentes y de leche) y las mismas reglas que la pantalla', async () => {
    for (let n = 0; n <= 99; n++) {
      const enBase = sql(`select public.dientes_fdi_validos(array[${n}])`) === 't'
      assert.equal(enBase, esDienteFDI(n), `diente ${n}: la base y la pantalla tienen que coincidir`)
    }
    for (const bueno of [[11], [18, 21], [48], [51, 55, 61, 85]]) {
      assert.equal((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: bueno })).status, 201, bueno.join())
    }
    for (const malo of [[19], [29], [49], [56], [86], [0], [11, 99]]) {
      assert.ok((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: malo })).status >= 400, malo.join())
    }
    assert.equal(sql(`select public.dientes_fdi_validos(array[11, null]::int[])`), 'f', 'un hueco en la lista tampoco vale')
  })

  it('las caras solo pueden ser oclusal, mesial, distal, vestibular o lingual', async () => {
    for (const buenas of [['oclusal'], ['mesial', 'distal'], ['vestibular', 'lingual', 'oclusal']]) {
      assert.equal((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: [11], caras: buenas })).status, 201, buenas.join())
    }
    for (const malas of [['cuello'], ['oclusal', 'palatino'], ['Oclusal']]) {
      assert.ok((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: [11], caras: malas })).status >= 400, malas.join())
    }
  })

  it('un diagnóstico no apunta a un plan ni a un hallazgo de otra clínica, ni se muda a otra', async () => {
    const pacB = await nuevoPaciente(B.token, B.clinicaId)
    const planB = (await nuevoPlan(B.token, B.clinicaId, pacB.id)).cuerpo[0]
    assert.ok((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planB.id, hallazgo_id: hallazgoCaries })).status >= 400, 'plan ajeno')
    assert.ok((await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoB })).status >= 400, 'hallazgo ajeno')
    assert.ok((await nuevoDx(asistenteA, { clinica_id: B.clinicaId, plan_id: planA.id, hallazgo_id: hallazgoCaries })).status >= 400, 'clínica ajena')
    const propio = (await nuevoDx(B.token, { clinica_id: B.clinicaId, plan_id: planB.id, hallazgo_id: hallazgoB, dientes: [11], caras: ['mesial'] })).cuerpo[0]
    assert.equal(filasDe(await api('GET', `/rest/v1/diagnosticos?id=eq.${propio.id}`, { token: asistenteA })).length, 0, 'A no lo ve')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/diagnosticos?id=eq.${propio.id}`, { token: asistenteA, cuerpo: { observaciones: 'Hackeado' } })).length, 0)
    const mudar = await api('PATCH', `/rest/v1/diagnosticos?id=eq.${propio.id}`, { token: B.token, cuerpo: { clinica_id: CLINICA_A } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0)
    assert.equal(filasDe(await api('GET', '/rest/v1/diagnosticos?select=id')).length, 0, 'sin sesión no se ve')
  })

  it('quitar un diagnóstico lo marca con borrado_en: no se borra de verdad, ni por la app ni desde la base', async () => {
    const dx = (await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: [26], caras: ['distal'] })).cuerpo[0]
    const del = await api('DELETE', `/rest/v1/diagnosticos?id=eq.${dx.id}`, { token: asistenteA })
    assert.ok(del.status >= 400 || filasDe(del).length === 0)
    sql(`delete from public.diagnosticos where id = ${lit(dx.id)}`)
    assert.notEqual(sql(`select borrado_en from public.diagnosticos where id = ${lit(dx.id)}`), '', 'sigue ahí, marcado')
    const quitar = (await nuevoDx(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, hallazgo_id: hallazgoCaries, dientes: [27] })).cuerpo[0]
    const marca = await api('PATCH', `/rest/v1/diagnosticos?id=eq.${quitar.id}`, { token: asistenteA, cuerpo: { borrado_en: new Date().toISOString() } })
    assert.equal(filasDe(marca).length, 1)
  })

  it('cada marca y cada cambio de observaciones queda en la bitácora con quién lo hizo', async () => {
    const dx = (await nuevoDx(B.token, { clinica_id: B.clinicaId, plan_id: (await nuevoPlan(B.token, B.clinicaId, (await nuevoPaciente(B.token, B.clinicaId)).id)).cuerpo[0].id, hallazgo_id: hallazgoB, dientes: [16], caras: ['oclusal'] })).cuerpo[0]
    await api('PATCH', `/rest/v1/diagnosticos?id=eq.${dx.id}`, { token: B.token, cuerpo: { observaciones: 'Duele al frío' } })
    const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.diagnosticos&fila_id=eq.${dx.id}&order=id`, { token: B.token }))
    assert.deepEqual(filas.map((f) => f.accion), ['insert', 'update'])
    assert.equal(filas[1].antes.observaciones, null)
    assert.equal(filas[1].despues.observaciones, 'Duele al frío')
    assert.equal(filas[1].user_id, B.userId)
    const plan = sql(`select count(*) from public.bitacora where tabla = 'planes' and clinica_id = ${lit(CLINICA_A)}`)
    assert.ok(Number(plan) >= 1, 'los planes también')
  })

  it('un hallazgo no puede usar caras sin usar dientes (las caras son de un diente)', async () => {
    const nuevo = (extra) => api('POST', '/rest/v1/hallazgos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: `Prueba ${guid().slice(0, 6)}`, ...extra } })
    assert.ok((await nuevo({ usa_dientes: false, usa_caras: true })).status >= 400)
    assert.equal((await nuevo({ usa_dientes: true, usa_caras: true })).status, 201)
    assert.equal((await nuevo({ usa_dientes: false, usa_caras: false })).status, 201)
    const ya = filasDe(await api('GET', '/rest/v1/hallazgos?select=nombre&usa_caras=eq.true&usa_dientes=eq.false&borrado_en=is.null', { token: asistenteA }))
    assert.equal(ya.length, 0, 'el catálogo cargado lo cumple')
    const h = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
    assert.ok((await api('PATCH', `/rest/v1/hallazgos?id=eq.${h}`, { token: doctorA, cuerpo: { usa_dientes: false } })).status >= 400, 'ni cambiando uno existente') // el catálogo lo edita solo el doctor (0020)
  })

  describe('ortodoncia: una por plan, sin dientes', () => {
    const nuevaOrto = (token, cuerpo) => api('POST', '/rest/v1/ortodoncia', { token, cuerpo })

    it('guarda clase, problemas, perfil, ATM y observaciones, una sola fila por plan', async () => {
      const plan = (await nuevoPlan(asistenteA, CLINICA_A, pacA.id)).cuerpo[0]
      const r = await nuevaOrto(asistenteA, { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II', problemas: ['apinamiento', 'resalte'], perfil: 'convexo', atm: ['bruxismo', 'chasquido'], observaciones: 'Respira por la boca' })
      assert.equal(r.status, 201)
      assert.equal(r.cuerpo[0].clase, 'II')
      assert.deepEqual(r.cuerpo[0].problemas, ['apinamiento', 'resalte'])
      assert.ok((await nuevaOrto(asistenteA, { clinica_id: CLINICA_A, plan_id: plan.id })).status >= 400, 'una segunda fila para el mismo plan')
      // el guardado de la pantalla es un upsert por plan_id: cambia la misma fila
      const upsert = await api('POST', '/rest/v1/ortodoncia?on_conflict=plan_id', { token: asistenteA, prefer: 'resolution=merge-duplicates,return=representation', cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'III' } })
      assert.equal(upsert.status, 200, 'cambió la fila que ya existía')
      assert.equal(upsert.cuerpo[0].id, r.cuerpo[0].id)
      assert.equal(upsert.cuerpo[0].clase, 'III')
      assert.equal(sql(`select count(*) from public.ortodoncia where plan_id = ${lit(plan.id)}`), '1')
    })

    it('rechaza valores que no son opciones del formulario', async () => {
      for (const malo of [{ clase: 'IV' }, { perfil: 'plano' }, { problemas: ['apinamiento', 'caries'] }, { atm: ['dolor_de_cabeza'] }]) {
        const plan = (await nuevoPlan(asistenteA, CLINICA_A, pacA.id)).cuerpo[0]
        assert.ok((await nuevaOrto(asistenteA, { clinica_id: CLINICA_A, plan_id: plan.id, ...malo })).status >= 400, JSON.stringify(malo))
      }
      const plan = (await nuevoPlan(asistenteA, CLINICA_A, pacA.id)).cuerpo[0]
      assert.equal((await nuevaOrto(asistenteA, { clinica_id: CLINICA_A, plan_id: plan.id, clase: null, perfil: null })).status, 201, 'sin clase ni perfil vale (no se ha evaluado)')
    })

    it('no se mezcla con otra clínica, no se borra de verdad y deja bitácora', async () => {
      const pacB = await nuevoPaciente(B.token, B.clinicaId)
      const planB = (await nuevoPlan(B.token, B.clinicaId, pacB.id)).cuerpo[0]
      assert.ok((await nuevaOrto(asistenteA, { clinica_id: CLINICA_A, plan_id: planB.id })).status >= 400, 'plan ajeno')
      const mia = (await nuevaOrto(B.token, { clinica_id: B.clinicaId, plan_id: planB.id, clase: 'I' })).cuerpo[0]
      assert.equal(filasDe(await api('GET', `/rest/v1/ortodoncia?id=eq.${mia.id}`, { token: asistenteA })).length, 0)
      assert.equal(filasDe(await api('PATCH', `/rest/v1/ortodoncia?id=eq.${mia.id}`, { token: asistenteA, cuerpo: { clase: 'III' } })).length, 0)
      assert.equal(filasDe(await api('GET', '/rest/v1/ortodoncia?select=id')).length, 0, 'sin sesión no se ve')
      sql(`delete from public.ortodoncia where id = ${lit(mia.id)}`)
      assert.notEqual(sql(`select borrado_en from public.ortodoncia where id = ${lit(mia.id)}`), '')
      await api('PATCH', `/rest/v1/ortodoncia?id=eq.${mia.id}`, { token: B.token, cuerpo: { observaciones: 'Revisar' } })
      const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.ortodoncia&fila_id=eq.${mia.id}&order=id`, { token: B.token }))
      assert.equal(filas[0].accion, 'insert')
      assert.ok(filas.some((f) => f.accion === 'update' && f.user_id === B.userId))
    })
  })
})
