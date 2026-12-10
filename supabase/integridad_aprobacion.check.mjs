#!/usr/bin/env node
// Ronda de arreglos 1 del Bloque 3: huecos que dejaban cambiar un plan aprobado sin que el doctor lo volviera a ver.
// Por qué importan: lo que el doctor aprueba es lo que recibe el paciente. Cada prueba de aquí es una jugada que el revisor reprodujo
// contra la base local (enviar y cambiar el descuento en el mismo UPDATE, sacar un ítem a otro plan, editar el diagnóstico ya aprobado...).
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('integridad de la aprobación', () => {
  let asistente, doctor, resina, caries
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const patch = (token, tabla, id, cuerpo, extra = '') => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}${extra}`, { token, cuerpo })
  const leer = async (id, tabla = 'planes') => filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}`, { token: doctor }))[0]
  const nuevoPlan = async (pacienteId) => {
    const paciente_id = pacienteId ?? (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0].id
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id } })).cuerpo[0]
  }
  const etapaDe = async (plan, orden = 1) => (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden, nombre: `Etapa ${orden}` } })).cuerpo[0]
  const itemEn = async (etapa, orden = 1) => (await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, tratamiento_id: resina, nombre: 'Resina simple', unidad: 'unidad', precio: 50000, orden } })).cuerpo[0]
  const aprobar = async (plan) => { const r = await patch(doctor, 'planes', plan.id, { estado: 'aprobado' }); assert.equal(filasDe(r).length, 1, 'el doctor debía poder aprobar') }
  const planAprobado = async () => { const plan = await nuevoPlan(); const etapa = await etapaDe(plan); const item = await itemEn(etapa); await aprobar(plan); return { plan, etapa, item } }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    resina = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Resina simple'`)
    caries = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
  })

  it('1. enviar un plan aprobado y cambiarle el descuento (o cualquier otra cosa) en el mismo UPDATE se rechaza; enviar tal cual sí', async () => {
    const { plan } = await planAprobado()
    const envio = await camposDeEnvio(asistente, plan.id)
    for (const jugada of [
      { descuento_nombre: 'Regalo', descuento_tipo: 'porcentaje', descuento_valor: 90 },
      { vigencia_dias: 365 }, { nombre: 'Otro' }, { confirmo_bajo_minimo: true },
    ]) {
      assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, ...jugada })), JSON.stringify(jugada))
    }
    const antes = await leer(plan.id)
    assert.equal(antes.estado, 'aprobado')
    assert.equal(antes.descuento_valor, null)
    const ok = await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })
    assert.equal(filasDe(ok).length, 1, 'enviar con número, enlace y fecha es lo que hace el envío')
    assert.equal(filasDe(ok)[0].aprobado_por, antes.aprobado_por)
  })

  it('2. un ítem no pasa a una etapa de otro plan, ni una etapa a otro plan; entre etapas del mismo plan sí, y devuelve el plan a borrador', async () => {
    const a = await planAprobado()
    const b = await planAprobado()
    const etapaB = b.etapa
    assert.ok(rechazado(await patch(asistente, 'items', a.item.id, { etapa_id: etapaB.id })), 'ítem a etapa de otro plan')
    assert.ok(rechazado(await patch(asistente, 'etapas', a.etapa.id, { plan_id: b.plan.id })), 'etapa a otro plan')
    assert.equal((await leer(a.plan.id)).estado, 'aprobado', 'los intentos fallidos no deshacen nada')
    assert.equal((await leer(b.plan.id)).estado, 'aprobado')
    assert.equal((await leer(a.item.id, 'items')).etapa_id, a.etapa.id)
    const otra = await etapaDe(a.plan, 2)
    await aprobar(a.plan)
    assert.equal(filasDe(await patch(asistente, 'items', a.item.id, { etapa_id: otra.id })).length, 1, 'mismo plan sí')
    assert.equal((await leer(a.plan.id)).estado, 'borrador')
  })

  it('3. editar el diagnóstico o la ortodoncia de un plan por aprobar o aprobado lo devuelve a borrador', async () => {
    const { plan } = await planAprobado()
    const nuevoDx = async () => (await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: caries, dientes: [47], caras: ['oclusal'] } })).cuerpo[0]
    const orto = (await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II' } })).cuerpo[0]
    let n = 0 // cada jugada cambia algo de verdad (un update que no cambia nada no cuenta como cambio)
    const clases = ['I', 'III', 'II', 'I']
    // [nombre, preparar (antes de dejar el plan aprobado), jugada (ya con el plan aprobado o por aprobar)]
    const pruebas = [
      ['agregar diagnóstico', async () => null, async () => api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: caries, dientes: [11], caras: ['mesial'] } })],
      ['cambiar diagnóstico', async () => (await nuevoDx()).id, async (id) => patch(asistente, 'diagnosticos', id, { observaciones: guid() })],
      ['quitar diagnóstico', async () => (await nuevoDx()).id, async (id) => patch(asistente, 'diagnosticos', id, { borrado_en: new Date().toISOString() })],
      ['cambiar ortodoncia', async () => null, async () => patch(asistente, 'ortodoncia', orto.id, { clase: clases[n++ % 4] })],
    ]
    for (const estadoPrevio of ['aprobado', 'por_aprobar']) {
      for (const [nombre, preparar, jugada] of pruebas) {
        await patch(doctor, 'planes', plan.id, { estado: 'borrador' })
        const ctx = await preparar()
        if (estadoPrevio === 'aprobado') await aprobar(plan)
        else await patch(asistente, 'planes', plan.id, { estado: 'por_aprobar' })
        assert.equal((await leer(plan.id)).estado, estadoPrevio, `${nombre}: antes de la jugada`)
        const r = await jugada(ctx)
        assert.ok(r.status < 400, `${nombre}: ${JSON.stringify(r.cuerpo)}`)
        const p = await leer(plan.id)
        assert.equal(p.estado, 'borrador', `${nombre} desde ${estadoPrevio}`)
        assert.equal(p.aprobado_por, null)
      }
    }
  })

  it('4. contenido_version sube con cada cambio de contenido (ítems, etapas, descuento, diagnóstico, ortodoncia, vigencia, nombre) aunque sea borrador, y nadie la escribe', async () => {
    const plan = await nuevoPlan()
    assert.equal(plan.contenido_version, 0)
    const v = async () => (await leer(plan.id)).contenido_version
    let anterior = 0
    const sube = async (nombre) => { const ahora = await v(); assert.ok(ahora > anterior, `${nombre}: ${anterior} -> ${ahora}`); anterior = ahora }
    const etapa = await etapaDe(plan); await sube('agregar etapa')
    await patch(asistente, 'etapas', etapa.id, { nombre: 'Renombrada' }); await sube('cambiar etapa')
    const item = await itemEn(etapa); await sube('agregar ítem')
    await patch(asistente, 'items', item.id, { precio: 1 }); await sube('cambiar ítem')
    await patch(asistente, 'planes', plan.id, { descuento_nombre: 'x', descuento_tipo: 'monto', descuento_valor: 5 }); await sube('descuento')
    await patch(asistente, 'planes', plan.id, { vigencia_dias: 20 }); await sube('vigencia')
    await patch(asistente, 'planes', plan.id, { nombre: 'Nombre nuevo' }); await sube('nombre')
    const dx = (await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: caries, dientes: [47], caras: ['oclusal'] } })).cuerpo[0]; await sube('agregar diagnóstico')
    await patch(asistente, 'diagnosticos', dx.id, { observaciones: 'x' }); await sube('cambiar diagnóstico')
    const orto = (await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II' } })).cuerpo[0]; await sube('agregar ortodoncia')
    await patch(asistente, 'ortodoncia', orto.id, { clase: 'I' }); await sube('cambiar ortodoncia')
    // lo que NO es contenido no la mueve
    const fija = await v()
    await patch(asistente, 'planes', plan.id, { estado: 'por_aprobar' })
    await patch(doctor, 'planes', plan.id, { confirmo_bajo_minimo: true })
    await patch(asistente, 'items', item.id, { precio: 1 }) // sin cambio real
    assert.equal((await leer(plan.id)).estado, 'por_aprobar', 'un update que no cambia nada no deshace la revisión')
    assert.equal(await v(), fija, 'ni cambiar estado, ni confirmar, ni un update vacío mueven la versión')
    // y no se escribe desde afuera
    await patch(asistente, 'planes', plan.id, { contenido_version: 999 })
    assert.equal(await v(), fija)
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: 'P' } })).cuerpo[0]
    assert.equal((await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id, contenido_version: 7 } })).cuerpo[0]?.contenido_version, 0)
  })

  it('4b. aprobar solo "esa versión": un UPDATE condicionado a la versión vista no vuelve fila si cambió en el medio', async () => {
    const { plan, item } = await planAprobado()
    await patch(doctor, 'planes', plan.id, { estado: 'borrador' })
    const visto = (await leer(plan.id)).contenido_version
    await patch(asistente, 'items', item.id, { precio: 12345 }) // la asistente cambia mientras el doctor revisa
    const r = await patch(doctor, 'planes', plan.id, { estado: 'aprobado' }, `&contenido_version=eq.${visto}`)
    assert.equal(filasDe(r).length, 0, 'la versión que vio ya no es la actual')
    assert.equal((await leer(plan.id)).estado, 'borrador')
    const actual = (await leer(plan.id)).contenido_version
    assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' }, `&contenido_version=eq.${actual}`)).length, 1)
  })

  it('5. "Confirmo el precio por debajo de la tarifa mínima" se borra con cualquier cambio de contenido, también en borrador', async () => {
    const plan = await nuevoPlan()
    const etapa = await etapaDe(plan)
    const item = await itemEn(etapa)
    for (const [nombre, jugada] of [
      ['ítem', () => patch(asistente, 'items', item.id, { precio: Math.floor(Math.random() * 1e6) + 2 })],
      ['etapa', () => patch(asistente, 'etapas', etapa.id, { nombre: `E ${guid().slice(0, 4)}` })],
      ['descuento del plan', () => patch(asistente, 'planes', plan.id, { descuento_nombre: 'x', descuento_tipo: 'monto', descuento_valor: Math.floor(Math.random() * 1e6) + 1 })],
      ['diagnóstico', () => api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: caries, dientes: [47], caras: ['oclusal'] } })],
    ]) {
      assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { confirmo_bajo_minimo: true })).length, 1)
      assert.equal((await leer(plan.id)).estado, 'borrador')
      assert.ok((await jugada()).status < 400, nombre)
      assert.equal((await leer(plan.id)).confirmo_bajo_minimo, false, nombre)
    }
  })

  it('6. en un plan aprobado, cambiar vigencia, nombre o paciente también lo devuelve a borrador', async () => {
    for (const cambio of ['vigencia', 'nombre', 'paciente']) {
      const { plan } = await planAprobado()
      const otroPaciente = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: 'Otro paciente' } })).cuerpo[0]
      const cuerpo = cambio === 'vigencia' ? { vigencia_dias: 10 } : cambio === 'nombre' ? { nombre: 'Distinto' } : { paciente_id: otroPaciente.id }
      assert.equal(filasDe(await patch(asistente, 'planes', plan.id, cuerpo)).length, 1)
      const p = await leer(plan.id)
      assert.equal(p.estado, 'borrador', cambio)
      assert.equal(p.aprobado_por, null, cambio)
    }
  })

  it('9. dos pedidos simultáneos de nueva_version crean una sola versión', async () => {
    const { plan } = await planAprobado()
    await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() })
    const rpc = () => api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })
    const resultados = await Promise.all([rpc(), rpc(), rpc(), rpc()])
    assert.ok(resultados.every((r) => r.status === 200), JSON.stringify(resultados.map((r) => r.cuerpo)))
    assert.equal(new Set(resultados.map((r) => r.cuerpo)).size, 1, 'todos reciben la misma versión')
    assert.equal(sql(`select count(*) from public.planes where plan_anterior_id = ${lit(plan.id)}`), '1')
    // Cuatro pedidos por HTTP rara vez chocan en el mismo instante: además se exige el bloqueo que lo garantiza.
    assert.match(sql(`select pg_get_functiondef('public.nueva_version(uuid)'::regprocedure)`), /for update/i, 'nueva_version bloquea el plan de origen')
  })
})
