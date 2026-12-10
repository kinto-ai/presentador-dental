#!/usr/bin/env node
// Migración 0037: el "estado" de varias casillas (regla) y la rueda 360 a mano (regla). Por qué importa: lo que la asistente marca llega al PDF del paciente;
// un estado que se pierde al convertir lo guardado, un OK combinado con otro estado, una rueda que un plan enviado deja cambiar, o una versión nueva que olvida la rueda a mano,
// desmienten lo que el doctor aprobó.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('estado de varias casillas y rueda a mano (0037)', () => {
  let asistente, doctor
  const h = (nombre) => sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(nombre)} and borrado_en is null`)
  const patch = (tabla, id, cuerpo, token = asistente) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const enviar = async (plan) => {
    assert.equal(filasDe(await patch('planes', plan.id, { estado: 'aprobado' }, doctor)).length, 1)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch('planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
  }
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  const dx = (plan, hallazgo, extra = {}) => api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: hallazgo, ...extra } })
  const rueda = (plan, extra) => api('POST', '/rest/v1/rueda_manual?on_conflict=plan_id', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, ...extra }, prefer: 'resolution=merge-duplicates,return=representation' })

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('regla: la corona admite varios estados a la vez; la lista se guarda completa y `opcion` queda con el primero (copia para la app publicada)', async () => {
    const plan = await nuevoPlan()
    const r = await dx(plan, h('Corona existente'), { dientes: [14], opciones: ['con_desgaste', 'con_fractura'] })
    assert.equal(r.status, 201)
    assert.deepEqual(r.cuerpo[0].opciones, ['con_desgaste', 'con_fractura'])
    assert.equal(r.cuerpo[0].opcion, 'con_desgaste')
  })

  it('regla: "En buen estado" (ok) no se combina con otro estado, ni se repite una opción, ni se guarda una que no es del hallazgo', async () => {
    const plan = await nuevoPlan()
    const corona = h('Corona existente')
    assert.ok((await dx(plan, corona, { dientes: [14], opciones: ['ok', 'con_fractura'] })).status >= 400)
    assert.ok((await dx(plan, corona, { dientes: [14], opciones: ['con_fractura', 'con_fractura'] })).status >= 400)
    assert.ok((await dx(plan, corona, { dientes: [14], opciones: ['leve'] })).status >= 400, 'un grado no es un estado de corona')
    assert.equal((await dx(plan, corona, { dientes: [14], opciones: ['ok'] })).status, 201)
  })

  it('regla: Implante (OK excluyente con otras tres) y Reabsorción de la raíz (Externa e Interna juntas) admiten varias; un hallazgo de grado, no', async () => {
    const plan = await nuevoPlan()
    assert.equal((await dx(plan, h('Implante existente'), { dientes: [46], opciones: ['mal_posicionado', 'con_perdida_osea'] })).status, 201)
    assert.equal((await dx(plan, h('Reabsorción de la raíz'), { dientes: [36], opciones: ['externo', 'interno'] })).status, 201)
    assert.ok((await dx(plan, h('Periodontitis'), { dientes: [31], opciones: ['leve', 'severo'] })).status >= 400, 'Periodontitis es de un solo grado')
  })

  it('la app publicada (que solo escribe y lee `opcion`) sigue funcionando: un valor se vuelve lista de uno, y cambiar `opcion` cambia la lista', async () => {
    const plan = await nuevoPlan()
    const r = await dx(plan, h('Corona existente'), { dientes: [14], opcion: 'con_fractura' })
    assert.equal(r.status, 201)
    assert.deepEqual(r.cuerpo[0].opciones, ['con_fractura'])
    const cambiada = filasDe(await patch('diagnosticos', r.cuerpo[0].id, { opcion: 'con_color' }))[0]
    assert.deepEqual(cambiada.opciones, ['con_color'])
    const quitada = filasDe(await patch('diagnosticos', r.cuerpo[0].id, { opcion: null }))[0]
    assert.deepEqual(quitada.opciones, [])
  })

  it('la conversión no perdió nada: todo diagnóstico con `opcion` tiene su lista de uno', () => {
    // La columna vieja `opcion` es siempre la primera de la lista (un diagnóstico de varias casillas tiene más de una: no es pérdida).
    assert.equal(sql(`select count(*) from public.diagnosticos where opcion is distinct from opciones[1]`), '0')
    assert.equal(sql(`select count(*) from public.diagnosticos where opcion is null and cardinality(opciones) > 0`), '0')
  })

  it('regla: la rueda se guarda por sector (verdadero, falso o vacío = automático), una fila por plan, y solo con los ocho sectores', async () => {
    const plan = await nuevoPlan()
    const a = await rueda(plan, { oclusion: true, caries: false })
    assert.equal(a.status, 201)
    const fila = a.cuerpo[0]
    assert.deepEqual([fila.oclusion, fila.caries, fila.encias], [true, false, null])
    const b = await rueda(plan, { oclusion: null })
    assert.equal(filasDe(b)[0].oclusion, null, 'soltar un sector = automático')
    assert.equal(sql(`select count(*) from public.rueda_manual where plan_id = ${lit(plan.id)}`), '1')
    assert.ok((await rueda(plan, { inventado: true })).status >= 400, 'un sector que no existe')
  })

  it('la rueda a mano es contenido del plan: tocarla devuelve a borrador un plan aprobado, y un plan enviado no la deja cambiar', async () => {
    const plan = await nuevoPlan()
    await rueda(plan, { oclusion: true })
    assert.equal(filasDe(await patch('planes', plan.id, { estado: 'aprobado' }, doctor)).length, 1)
    assert.equal(filasDe(await rueda(plan, { oclusion: false })).length, 1)
    assert.equal(sql(`select estado from public.planes where id = ${lit(plan.id)}`), 'borrador', 'aprobado + rueda tocada = vuelve a borrador')
    await enviar(plan)
    assert.ok((await rueda(plan, { oclusion: true })).status >= 400, 'plan enviado: no se edita por dentro')
  })

  it('una clínica no ve ni escribe la rueda de otra (RLS): un usuario de la clínica B no ve la fila del plan de A, y su escritura falla o no cambia nada', async () => {
    const plan = await nuevoPlan()
    await rueda(plan, { oclusion: true })
    const B = await nuevaClinica()
    const leida = await api('GET', `/rest/v1/rueda_manual?plan_id=eq.${plan.id}`, { token: B.token })
    assert.deepEqual(filasDe(leida), [], 'B no ve la rueda de A')
    const ajena = await api('POST', '/rest/v1/rueda_manual?on_conflict=plan_id', { token: B.token, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, oclusion: false }, prefer: 'resolution=merge-duplicates,return=representation' })
    assert.ok(ajena.status >= 400 || filasDe(ajena).length === 0, 'B no escribe en la clínica A')
    const cambio = await api('PATCH', `/rest/v1/rueda_manual?plan_id=eq.${plan.id}`, { token: B.token, cuerpo: { oclusion: false } })
    assert.equal(filasDe(cambio).length, 0, 'B no edita la fila de A')
    assert.equal(sql(`select oclusion::text from public.rueda_manual where plan_id = ${lit(plan.id)}`), 'true', 'la rueda de A quedó intacta')
    assert.equal(sql(`select count(*) from pg_policies where tablename = 'rueda_manual'`), '3')
  })

  it('versionar un plan enviado copia las opciones completas y la rueda a mano', async () => {
    const plan = await nuevoPlan()
    await dx(plan, h('Corona existente'), { dientes: [14], opciones: ['con_desgaste', 'con_color'] })
    await rueda(plan, { oclusion: true, caries: false })
    await enviar(plan)
    const v = await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })
    const nuevo = typeof v.cuerpo === 'string' ? v.cuerpo : v.cuerpo[0]
    assert.equal(sql(`select array_to_string(opciones, ',') from public.diagnosticos where plan_id = ${lit(nuevo)} and borrado_en is null`), 'con_desgaste,con_color')
    assert.equal(sql(`select oclusion::text || caries::text from public.rueda_manual where plan_id = ${lit(nuevo)}`), 'truefalse')
  })
})
