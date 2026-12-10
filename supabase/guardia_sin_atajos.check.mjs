#!/usr/bin/env node
// Ronda de arreglos 2 del Bloque 3: atajos que dejaban saltar la guardia de aprobación.
// Por qué importan: la guardia es lo que impide que una asistente apruebe o que un diagnóstico "se mude" a otro plan ya aprobado; si hay un
// atajo (una variable de sesión, un plan_id editable), la aprobación del doctor deja de significar algo.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, ASISTENTE_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('guardia de aprobación sin atajos', () => {
  let asistente, caries
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    caries = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
  })

  it('1. un diagnóstico o la ortodoncia no cambian de plan (como los ítems y las etapas): dejaría al plan de origen aprobado con menos contenido', async () => {
    const a = await nuevoPlan()
    const b = await nuevoPlan()
    const dx = (await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: a.id, hallazgo_id: caries, dientes: [47], caras: ['oclusal'] } })).cuerpo[0]
    const orto = (await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: a.id, clase: 'II' } })).cuerpo[0]
    assert.ok(rechazado(await api('PATCH', `/rest/v1/diagnosticos?id=eq.${dx.id}`, { token: asistente, cuerpo: { plan_id: b.id } })), 'diagnóstico')
    assert.ok(rechazado(await api('PATCH', `/rest/v1/ortodoncia?id=eq.${orto.id}`, { token: asistente, cuerpo: { plan_id: b.id } })), 'ortodoncia')
    assert.equal(sql(`select plan_id from public.diagnosticos where id = ${lit(dx.id)}`), a.id)
    assert.equal(sql(`select plan_id from public.ortodoncia where id = ${lit(orto.id)}`), a.id)
    // lo demás de esas filas se sigue editando
    assert.equal(filasDe(await api('PATCH', `/rest/v1/diagnosticos?id=eq.${dx.id}`, { token: asistente, cuerpo: { observaciones: 'ok' } })).length, 1)
  })

  it('2. fijar la variable "presentador.interno" ya no salta la guardia: una asistente no aprueba aunque la fije en SQL directo', async () => {
    const plan = await nuevoPlan()
    const comoAsistente = (instruccion) => sql(`set local role authenticated; select set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: ASISTENTE_A, role: 'authenticated' }))}, true); select set_config('presentador.interno', 'si', true); ${instruccion}`)
    assert.throws(() => comoAsistente(`update public.planes set estado = 'aprobado' where id = ${lit(plan.id)}`), /Solo un doctor puede aprobar/)
    assert.throws(() => comoAsistente(`update public.planes set confirmo_bajo_minimo = true where id = ${lit(plan.id)}`), /Solo un doctor confirma/)
    assert.equal(sql(`select estado || '/' || coalesce(aprobado_por::text, 'sin aprobar') from public.planes where id = ${lit(plan.id)}`), 'borrador/sin aprobar')
  })

  it('2b. sin la variable, el UPDATE que hacen los triggers de contenido sigue funcionando (el plan aprobado vuelve a borrador y sube la versión) y nueva_version también', async () => {
    const plan = await nuevoPlan()
    const doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    const etapa = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 1, nombre: 'E' } })).cuerpo[0]
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    await api('PATCH', `/rest/v1/etapas?id=eq.${etapa.id}`, { token: asistente, cuerpo: { nombre: 'Otra' } })
    const p = filasDe(await api('GET', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor }))[0]
    assert.equal(p.estado, 'borrador')
    assert.equal(p.aprobado_por, null)
    assert.ok(p.contenido_version >= 2)
    await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })
    await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: asistente, cuerpo: { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() } })
    const v = await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })
    assert.equal(v.status, 200, JSON.stringify(v.cuerpo))
    assert.equal(sql(`select count(*) from public.etapas where plan_id = ${lit(v.cuerpo)}`), '1')
  })

  it('3. un UPDATE a planes que sale de un trigger ajeno (no el de contenido) tampoco salta la guardia: una asistente no aprueba por esa vía', async () => {
    const plan = await nuevoPlan()
    const etapa = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 1, nombre: 'E' } })).cuerpo[0]
    sql(`create function public.prueba_trigger_ajeno() returns trigger language plpgsql as $$ begin update public.planes set estado = 'aprobado' where id = new.plan_id; return null; end $$;
         create trigger prueba_trigger_ajeno after update on public.etapas for each row execute function public.prueba_trigger_ajeno()`)
    try {
      const r = await api('PATCH', `/rest/v1/etapas?id=eq.${etapa.id}`, { token: asistente, cuerpo: { nombre: 'Otra' } })
      assert.ok(r.status >= 400, `la asistente no debería poder aprobar desde un trigger (respuesta ${r.status})`)
      assert.match(JSON.stringify(r.cuerpo), /Solo un doctor puede aprobar/)
      assert.equal(sql(`select estado from public.planes where id = ${lit(plan.id)}`), 'borrador')
    } finally {
      sql(`drop trigger prueba_trigger_ajeno on public.etapas; drop function public.prueba_trigger_ajeno()`)
    }
  })

  it('4. los usuarios de la app no pueden crear tablas temporales en la base (menos superficie para quien logre ejecutar SQL)', () => {
    for (const rol of ['anon', 'authenticated', 'public']) {
      const tiene = rol === 'public' ? sql(`select exists (select 1 from pg_database d, aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a where d.datname = 'postgres' and a.grantee = 0 and a.privilege_type = 'TEMPORARY')`) : sql(`select has_database_privilege(${lit(rol)}, 'postgres', 'TEMPORARY')`)
      assert.equal(tiene, 'f', `${rol} todavía puede crear tablas temporales`)
    }
  })
})
