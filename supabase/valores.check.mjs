#!/usr/bin/env node
// Pruebas de la tabla valores (tanda 4). Por qué importan: el precio que ve el paciente en su plan sale de aquí, así que solo el doctor
// lo cambia (decisión del negocio), una clínica no ve los precios de otra, y el precio de un tratamiento del catálogo vive en un solo lugar.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, sumarUsuario, nuevaClinica } from './lib-prueba.mjs'

describe('valores: quién edita, quién ve, y un solo lugar para el precio', () => {
  let doctorA, asistenteA, B, filaLibre

  before(async () => {
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
    filaLibre = sql(`select id from public.valores where clinica_id = ${lit(CLINICA_A)} and tipo = 'Corona' and subtipo is null and borrado_en is null`)
    assert.ok(filaLibre, 'la semilla trae la fila "Corona", sin enlace')
  })

  it('el doctor cambia el precio de una fila sin enlace y la asistente no (solo el doctor edita precios)', async () => {
    const asistente = await api('PATCH', `/rest/v1/valores?id=eq.${filaLibre}`, { token: asistenteA, cuerpo: { precio: 111 } })
    assert.ok(asistente.status >= 400 || filasDe(asistente).length === 0, 'la base la frena (0 filas, sin error)')
    assert.equal(sql(`select precio is null from public.valores where id = ${lit(filaLibre)}`), 't')

    const doctor = await api('PATCH', `/rest/v1/valores?id=eq.${filaLibre}`, { token: doctorA, cuerpo: { precio: 250000 } })
    assert.equal(filasDe(doctor).length, 1)
    assert.equal(sql(`select precio from public.valores where id = ${lit(filaLibre)}`), '250000')
    sql(`update public.valores set precio = null where id = ${lit(filaLibre)}`)
  })

  it('la asistente tampoco crea filas de Valores', async () => {
    const r = await api('POST', '/rest/v1/valores', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, tipo: 'Intento', orden: 999, unidad: 'unidad' } })
    assert.ok(r.status >= 400)
  })

  it('un miembro de otra clínica no ve las filas de Valores de la clínica A (y ve solo las suyas)', async () => {
    assert.equal(filasDe(await api('GET', `/rest/v1/valores?select=id&clinica_id=eq.${CLINICA_A}`, { token: B.token })).length, 0)
    sql(`select public.cargar_valores_base(${lit(B.clinicaId)})`)
    const suyas = filasDe(await api('GET', '/rest/v1/valores?select=id,clinica_id', { token: B.token }))
    assert.ok(suyas.length > 80)
    assert.ok(suyas.every((f) => f.clinica_id === B.clinicaId))
    const asistenteB = await sumarUsuario(B.clinicaId, 'asistente')
    assert.equal(filasDe(await api('GET', `/rest/v1/valores?select=id&clinica_id=eq.${CLINICA_A}`, { token: asistenteB.token })).length, 0)
  })

  it('una fila ligada a un tratamiento del catálogo no acepta precio propio: su precio es el del catálogo', async () => {
    const ligada = sql(`select id from public.valores where clinica_id = ${lit(CLINICA_A)} and tratamiento_id is not null and borrado_en is null limit 1`)
    assert.ok(ligada, 'la semilla trae filas ligadas')
    assert.throws(() => sql(`update public.valores set precio = 1000 where id = ${lit(ligada)}`), /valores_check|check constraint/i)
    const r = await api('PATCH', `/rest/v1/valores?id=eq.${ligada}`, { token: doctorA, cuerpo: { precio: 1000 } })
    assert.ok(r.status >= 400, 'ni el doctor puede guardarle un precio propio')
    assert.equal(sql(`select count(*) from public.valores where precio is not null and tratamiento_id is not null`), '0')
  })

  it('cargar la lista base dos veces no duplica filas ni falla, y no revive una fila que la clínica borró', async () => {
    const C = await nuevaClinica()
    sql(`select public.cargar_valores_base(${lit(C.clinicaId)})`)
    const n = sql(`select count(*) from public.valores where clinica_id = ${lit(C.clinicaId)}`)
    sql(`update public.valores set borrado_en = now() where clinica_id = ${lit(C.clinicaId)} and tipo = 'Corona'`)
    sql(`select public.cargar_valores_base(${lit(C.clinicaId)})`)
    sql(`select public.cargar_valores_base(${lit(C.clinicaId)})`)
    assert.equal(sql(`select count(*) from public.valores where clinica_id = ${lit(C.clinicaId)}`), n)
    assert.equal(sql(`select count(*) from public.valores where clinica_id = ${lit(C.clinicaId)} and tipo = 'Corona' and borrado_en is null`), '0')
  })
})
