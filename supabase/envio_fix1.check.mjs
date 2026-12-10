#!/usr/bin/env node
// Ronda de arreglos 1 del Bloque 5 (migración 0016). Por qué importan: el enlace del paciente firma con la llave de servicio el archivo que dice el plan
// (una ruta con ".." podría apuntar al de otra clínica); el seguimiento (aceptado, rechazado) es un registro de lo que dijo el paciente y no debe
// reescribirse; y el número, el enlace y el PDF son lo que el paciente tiene en la mano: solo cambian al enviar.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()
const token43 = () => randomBytes(32).toString('base64url')

describe('envío: rutas exactas, estados cerrados y columnas del envío', () => {
  let asistente, doctor
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  const aprobado = async () => {
    const plan = await nuevoPlan()
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    return plan
  }
  const patch = (plan, cuerpo, token = asistente) => api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const reservar = async (plan) => (await api('POST', '/rest/v1/rpc/reservar_numero', { token: asistente, cuerpo: { plan: plan.id } })).cuerpo
  const rutaPdf = (plan) => `${CLINICA_A}/presupuestos/${plan.id}/v1.pdf`
  const enviado = async () => {
    const plan = await aprobado()
    const r = await patch(plan, { estado: 'enviado', numero: await reservar(plan), token: token43(), pdf_path: rutaPdf(plan) })
    assert.equal(filasDe(r).length, 1, JSON.stringify(r.cuerpo))
    return plan
  }
  const estado = (plan) => sql(`select estado from public.planes where id = ${lit(plan.id)}`)
  const firmado = (plan) => `${CLINICA_A}/aceptados/${plan.id}/${guid()}.pdf`
  const fecha = '2026-11-05T12:00:00Z'

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('1. pdf_path tiene la forma EXACTA {clínica}/presupuestos/{plan}/v{n}.pdf: con ".." en el medio, otra extensión o relleno se rechaza', async () => {
    const plan = await aprobado()
    const otro = await aprobado()
    const base = `${CLINICA_A}/presupuestos/${plan.id}`
    for (const mala of [`${base}/../${otro.id}/v1.pdf`, `${base}/../../../${CLINICA_A}/presupuestos/${otro.id}/v1.pdf`, `${base}/v1.pdf/../../${otro.id}/v1.pdf`, `${base}/v1.png`, `${base}/x/v1.pdf`, `${base}/v1.pdf\n`, `${base}/.pdf`]) {
      assert.throws(() => sql(`update public.planes set pdf_path = ${lit(mala)} where id = ${lit(plan.id)}`), /planes_pdf_en_su_carpeta/, mala)
    }
    for (const buena of [`${base}/v1.pdf`, `${base}/v2-1762150000000.pdf`]) sql(`update public.planes set pdf_path = ${lit(buena)} where id = ${lit(plan.id)}`)
  })

  it('1b. aceptado_archivo vive en {clínica}/aceptados/{plan}/{uuid}.{pdf|png|jpg|webp}: sin "..", sin otro plan ni otra carpeta', async () => {
    const plan = await enviado()
    const otro = await enviado()
    const base = `${CLINICA_A}/aceptados/${plan.id}`
    for (const mala of [`${base}/../${otro.id}/${guid()}.pdf`, `${CLINICA_A}/aceptados/${otro.id}/${guid()}.pdf`, `${CLINICA_A}/presupuestos/${plan.id}/${guid()}.pdf`, `${base}/${guid()}.exe`, `${base}/nombre-largo.pdf`, `${CLINICA_A}/${guid()}.pdf`, `${CLINICA_A}/aceptados/${plan.id}/../../${guid()}.pdf`]) {
      assert.throws(() => sql(`update public.planes set aceptado_archivo = ${lit(mala)} where id = ${lit(plan.id)}`), /planes_archivo_en_su_carpeta/, mala)
    }
    for (const ext of ['pdf', 'png', 'jpg', 'webp']) sql(`update public.planes set aceptado_archivo = ${lit(`${base}/${guid()}.${ext}`)} where id = ${lit(plan.id)}`)
  })

  it('3. tras enviar solo se pasa enviado -> aceptado o rechazado, y rechazado -> aceptado; nunca de vuelta a enviado ni a vencido', async () => {
    const aceptar = (plan) => patch(plan, { estado: 'aceptado', aceptado_en: fecha, aceptado_archivo: firmado(plan) })
    const p = await enviado()
    assert.ok(rechazado(await patch(p, { estado: 'vencido' })), 'vencido no se escribe: se calcula al mostrar')
    assert.equal(estado(p), 'enviado')
    assert.equal(filasDe(await aceptar(p)).length, 1, 'enviado -> aceptado')
    for (const malo of ['enviado', 'rechazado', 'vencido', 'aprobado', 'borrador']) assert.ok(rechazado(await patch(p, { estado: malo })), `aceptado -> ${malo}`)
    const r = await enviado()
    assert.equal(filasDe(await patch(r, { estado: 'rechazado' })).length, 1, 'enviado -> rechazado')
    for (const malo of ['enviado', 'vencido', 'aprobado']) assert.ok(rechazado(await patch(r, { estado: malo })), `rechazado -> ${malo}`)
    assert.equal(filasDe(await aceptar(r)).length, 1, 'rechazado -> aceptado (el paciente cambió de idea)')
    assert.equal(estado(r), 'aceptado')
  })

  it('3b. la fecha y el archivo de aceptación solo se escriben junto con el paso a aceptado: ni sueltos, ni al rechazar, ni reescritos después', async () => {
    const p = await enviado()
    assert.ok(rechazado(await patch(p, { aceptado_en: fecha })), 'fecha suelta en un enviado')
    assert.ok(rechazado(await patch(p, { aceptado_archivo: firmado(p) })), 'archivo suelto en un enviado')
    assert.ok(rechazado(await patch(p, { estado: 'rechazado', aceptado_en: fecha })), 'al rechazar no hay fecha de aceptación')
    assert.equal(sql(`select estado || '/' || coalesce(aceptado_en::text, '-') from public.planes where id = ${lit(p.id)}`), 'enviado/-')
    assert.equal(filasDe(await patch(p, { estado: 'aceptado', aceptado_en: fecha, aceptado_archivo: firmado(p) })).length, 1)
    assert.ok(rechazado(await patch(p, { aceptado_en: '2026-12-01T12:00:00Z' })), 'la fecha de un aceptado no se reescribe')
    assert.ok(rechazado(await patch(p, { aceptado_archivo: firmado(p) })), 'ni su archivo')
  })

  it('3c. un plan cerrado sigue pudiendo marcarse borrado (lo que hace un DELETE de administración) y no se edita nada más', async () => {
    const p = await enviado()
    // Desde la 0028 solo un doctor archiva un plan ya enviado (archivar_enviados.check.mjs prueba que la asistente no).
    assert.equal(filasDe(await patch(p, { borrado_en: new Date().toISOString() }, doctor)).length, 1)
    assert.ok(rechazado(await patch(p, { nombre: 'Otro' }, doctor)))
  })

  it('4. número, enlace y PDF solo cambian en el paso a enviado: en borrador o aprobado un UPDATE directo se rechaza', async () => {
    for (const hacer of [nuevoPlan, aprobado]) {
      const plan = await hacer()
      for (const cambio of [{ numero: 'P-2026-4242' }, { token: token43() }, { pdf_path: rutaPdf(plan) }]) {
        assert.ok(rechazado(await patch(plan, cambio)), `${plan.estado} ${JSON.stringify(cambio).slice(0, 40)}`)
      }
    }
  })

  it('4b. al enviar, el número tiene que ser el que se reservó para ESE plan (otro número, o el de otro plan, se rechaza)', async () => {
    const plan = await aprobado()
    const ajeno = await aprobado()
    const suyo = await reservar(plan)
    const deOtro = await reservar(ajeno)
    const comun = { estado: 'enviado', token: token43(), pdf_path: rutaPdf(plan) }
    for (const malo of ['P-2026-4242', deOtro, '0001']) assert.ok(rechazado(await patch(plan, { ...comun, numero: malo })), malo)
    assert.equal(estado(plan), 'aprobado')
    assert.equal(filasDe(await patch(plan, { ...comun, numero: suyo })).length, 1)
    assert.equal(sql(`select numero from public.planes where id = ${lit(plan.id)}`), suyo)
  })

  it('4c. la tabla de reservas no se toca desde la app (ni leer ni escribir)', async () => {
    const plan = await aprobado()
    await reservar(plan)
    assert.ok((await api('GET', '/rest/v1/numeros_reservados?select=*', { token: asistente })).status >= 400)
    assert.ok((await api('POST', '/rest/v1/numeros_reservados', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, numero: 'P-2026-7777' } })).status >= 400)
  })
})
