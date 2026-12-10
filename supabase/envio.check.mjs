#!/usr/bin/env node
// Base del envío (Bloque 5, migración 0015). Por qué importan: el presupuesto enviado es lo que el paciente tiene en la mano. Un número repetido
// confunde a la clínica, un enlace sin forma o repetido abriría el presupuesto de otro paciente, y un PDF fuera de la carpeta de la clínica
// se vería desde otra. Todo se impide en la base aunque la pantalla falle.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CLINICA_A, CLAVE_SEMILLA, API, ANON, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()
const token43 = () => randomBytes(32).toString('base64url')

describe('envío: número correlativo, enlace y PDF del presupuesto', () => {
  let asistente, doctor, B
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  const aprobado = async () => {
    const plan = await nuevoPlan()
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    return plan
  }
  const patch = (token, plan, cuerpo) => api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const reservar = (token, plan) => api('POST', '/rest/v1/rpc/reservar_numero', { token, cuerpo: { plan: plan.id } })
  const rutaPdf = (plan) => `${CLINICA_A}/presupuestos/${plan.id}/v1.pdf`
  /** Aprobado -> enviado como lo hace la app: número ya reservado, y token y PDF en el mismo UPDATE. */
  const enviar = async (extra = {}) => {
    const plan = await aprobado()
    const numero = (await reservar(asistente, plan)).cuerpo
    const r = await patch(asistente, plan, { estado: 'enviado', numero, token: token43(), pdf_path: rutaPdf(plan), ...extra })
    assert.equal(filasDe(r).length, 1, `debía poder pasar a enviado: ${JSON.stringify(r.cuerpo)}`)
    return { plan, numero, fila: filasDe(r)[0] }
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  it('el número es correlativo por clínica y por año (P-2026-0001), sin saltos ni repetidos aunque dos envíos lleguen a la vez', async () => {
    const planes = await Promise.all(Array.from({ length: 8 }, aprobado))
    const respuestas = await Promise.all(planes.map((p) => reservar(asistente, p)))
    const numeros = respuestas.map((r) => r.cuerpo)
    assert.ok(numeros.every((n) => /^P-\d{4}-\d{4}$/.test(n)), JSON.stringify(numeros))
    assert.equal(new Set(numeros).size, 8, `hay números repetidos: ${numeros}`)
    const n = numeros.map((x) => Number(x.slice(-4))).sort((a, b) => a - b)
    n.slice(1).forEach((x, i) => assert.equal(x, n[i] + 1, `salto entre ${n[i]} y ${x}`))
    assert.ok(numeros[0].startsWith(`P-${new Date().getFullYear()}-`), 'lleva el año')
  })

  it('reservar es repetible: el mismo plan recibe siempre el mismo número (un reintento tras una falla no gasta otro)', async () => {
    const plan = await aprobado()
    const a = (await reservar(asistente, plan)).cuerpo
    const b = (await reservar(doctor, plan)).cuerpo
    assert.equal(a, b)
    assert.equal(sql(`select numero from public.numeros_reservados where plan_id = ${lit(plan.id)}`), a, 'la reserva queda en su tabla; planes.numero solo se llena al enviar')
  })

  it('solo se reserva número para un plan aprobado de la propia clínica, con sesión', async () => {
    const borrador = await nuevoPlan()
    assert.ok((await reservar(asistente, borrador)).status >= 400, 'un borrador no recibe número')
    assert.equal(sql(`select count(*) from public.numeros_reservados where plan_id = ${lit(borrador.id)}`), '0')
    const ajeno = await aprobado()
    assert.ok((await reservar(B.token, ajeno)).status >= 400, 'otra clínica no reserva en un plan ajeno')
    assert.ok((await reservar(ANON, ajeno)).status >= 400, 'sin sesión tampoco')
    assert.equal(sql(`select count(*) from public.numeros_reservados where plan_id = ${lit(ajeno.id)}`), '0')
  })

  it('el número no se repite dentro de la clínica (si alguien lo fijara a mano) y tiene la forma P-AAAA-NNNN', async () => {
    const { numero } = await enviar()
    const b = await nuevoPlan()
    assert.throws(() => sql(`update public.planes set numero = ${lit(numero)} where id = ${lit(b.id)}`), /unique|duplicate|duplic/i)
    for (const malo of ['0001', 'P-2026-1', 'p-2026-0001', 'P-2026-00012', 'T-2026-0001', ' P-2026-0001']) {
      assert.throws(() => sql(`update public.planes set numero = ${lit(malo)} where id = ${lit(b.id)}`), /planes_numero_forma/, malo)
    }
  })

  it('el enlace tiene la forma de 32 bytes en base64url y no se repite entre planes', async () => {
    const a = await aprobado()
    const b = await aprobado()
    for (const malo of ['corto', 'x'.repeat(43) + '=', 'a b'.padEnd(43, 'c'), 'x'.repeat(44), '../'.padEnd(43, 'a')]) {
      assert.throws(() => sql(`update public.planes set token = ${lit(malo)} where id = ${lit(a.id)}`), /planes_token_forma/, `debía rechazar el token ${JSON.stringify(malo)}`)
    }
    const bueno = token43()
    sql(`update public.planes set token = ${lit(bueno)} where id = ${lit(a.id)}`)
    assert.throws(() => sql(`update public.planes set token = ${lit(bueno)} where id = ${lit(b.id)}`), /unique|duplicate|duplic/i, 'dos planes con el mismo enlace abrirían el presupuesto equivocado')
  })

  it('el PDF vive dentro de la carpeta de la clínica y del plan: ni la ruta de otra clínica ni la de otro plan', async () => {
    const plan = await aprobado()
    const otro = await aprobado()
    for (const mala of [`${B.clinicaId}/presupuestos/${plan.id}/v1.pdf`, `${CLINICA_A}/presupuestos/${otro.id}/v1.pdf`, `${CLINICA_A}/logo.png`]) {
      assert.throws(() => sql(`update public.planes set pdf_path = ${lit(mala)} where id = ${lit(plan.id)}`), /planes_pdf_en_su_carpeta/, mala)
    }
    sql(`update public.planes set pdf_path = ${lit(rutaPdf(plan))} where id = ${lit(plan.id)}`)
  })

  it('al enviar, la fecha de envío la pone la base (no se puede adelantar ni atrasar para alargar la vigencia) y quien lo mueve es la asistente', async () => {
    const { fila } = await enviar({ enviado_en: '2020-01-01T00:00:00Z' })
    assert.equal(fila.estado, 'enviado')
    assert.ok(Math.abs(Date.now() - Date.parse(fila.enviado_en)) < 60_000, `enviado_en quedó ${fila.enviado_en}`)
  })

  it('aprobado -> enviado solo mueve estado, número, enlace, PDF y fecha: un cambio de precio o de vigencia en el mismo paso se rechaza', async () => {
    for (const jugada of [{ vigencia_dias: 365 }, { nombre: 'Otro nombre' }, { descuento_nombre: 'Regalo', descuento_tipo: 'porcentaje', descuento_valor: 90 }]) {
      const plan = await aprobado()
      const numero = (await reservar(asistente, plan)).cuerpo
      assert.ok(rechazado(await patch(asistente, plan, { estado: 'enviado', numero, token: token43(), pdf_path: rutaPdf(plan), ...jugada })), JSON.stringify(jugada))
      assert.equal(sql(`select estado from public.planes where id = ${lit(plan.id)}`), 'aprobado')
    }
  })

  it('ya enviado, el enlace, el número y el PDF no se cambian (el paciente tiene ese enlace en el celular)', async () => {
    const { plan } = await enviar()
    for (const cambio of [{ token: token43() }, { numero: 'P-2026-9999' }, { pdf_path: `${CLINICA_A}/presupuestos/${plan.id}/v9.pdf` }, { enviado_en: '2030-01-01T00:00:00Z' }]) {
      assert.ok(rechazado(await patch(asistente, plan, cambio)), JSON.stringify(cambio))
    }
  })

  it('enviado -> aceptado con fecha y archivo, y enviado -> rechazado: la asistente los marca, y solo esas columnas se mueven', async () => {
    const { plan } = await enviar()
    const archivo = `${CLINICA_A}/aceptados/${plan.id}/${guid()}.pdf`
    assert.ok(rechazado(await patch(asistente, plan, { estado: 'aceptado', aceptado_en: new Date().toISOString(), nombre: 'Cambio de paso' })), 'nada más en el mismo paso')
    assert.ok(rechazado(await patch(asistente, plan, { estado: 'aceptado', aceptado_en: new Date().toISOString(), aceptado_archivo: `${B.clinicaId}/aceptados/${plan.id}/x.pdf` })), 'el archivo firmado vive en la carpeta de la clínica')
    const ok = await patch(asistente, plan, { estado: 'aceptado', aceptado_en: '2026-11-05T12:00:00Z', aceptado_archivo: archivo })
    assert.equal(filasDe(ok).length, 1)
    assert.equal(filasDe(ok)[0].aceptado_archivo, archivo)

    const otro = (await enviar()).plan
    assert.equal(filasDe(await patch(asistente, otro, { estado: 'rechazado' })).length, 1)
    assert.equal(sql(`select estado from public.planes where id = ${lit(otro.id)}`), 'rechazado')
    assert.ok(rechazado(await patch(asistente, otro, { estado: 'aprobado' })), 'un rechazado no vuelve a edición: se hace una versión nueva')
  })

  it('el PDF del presupuesto se sube a la carpeta de la clínica en Storage y solo la clínica lo lee', async () => {
    const plan = await aprobado()
    const ruta = rutaPdf(plan)
    const subir = (token, destino) => fetch(`${API}/storage/v1/object/clinica-archivos/${destino}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/pdf' }, body: Buffer.from('%PDF-1.3\n%prueba\n') })
    assert.equal((await subir(asistente, ruta)).status, 200)
    assert.ok((await subir(asistente, ruta)).status >= 400, 'no se reemplaza un archivo ya subido')
    assert.ok((await subir(B.token, `${CLINICA_A}/presupuestos/${plan.id}/v2.pdf`)).status >= 400, 'otra clínica no sube en la carpeta ajena')
    const leer = (token) => fetch(`${API}/storage/v1/object/authenticated/clinica-archivos/${ruta}`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } })
    assert.equal((await leer(doctor)).status, 200)
    assert.ok((await leer(B.token)).status >= 400, 'otra clínica no lo lee')
    assert.ok((await leer(ANON)).status >= 400, 'sin sesión tampoco')
  })
})
