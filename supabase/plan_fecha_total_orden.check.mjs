#!/usr/bin/env node
// Tanda 8 (migración 0031): fecha de realización por línea, texto del total por plan y orden de las etapas. Por qué importa: (1) la fecha y el texto del total salen en el papel
// que firma el paciente, así que cambiarlos tiene que deshacer la aprobación (el doctor aprueba lo que se envía) y, ya enviado, quedar bloqueados; (2) la app publicada antes de
// esta migración sigue insertando sin conocer las columnas; (3) mover etapas es una sola operación que no puede perder ni inventar una etapa, y versionar un plan no puede perder nada.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('plan: fecha de realización, texto del total y orden de las etapas', () => {
  let asistente, doctor
  const patch = (token, tabla, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const leer = async (tabla, id) => filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}`, { token: doctor }))[0]
  const nuevoPlan = async (token = asistente, clinica = CLINICA_A) => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: clinica, nombre: `REA tanda 8 ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: clinica, paciente_id: pac.id } })).cuerpo[0]
  }
  const etapa = async (plan, orden, nombre = `Etapa ${orden}`) => (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden, nombre } })).cuerpo[0]
  const linea = (e, extra = {}) => api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: e.id, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1, orden: 1, ...extra } })
  const reordenar = (token, plan, ids) => api('POST', '/rest/v1/rpc/reordenar_etapas', { token, cuerpo: { plan, ids } })
  const ordenDe = async (plan) => filasDe(await api('GET', `/rest/v1/etapas?plan_id=eq.${plan.id}&borrado_en=is.null&order=orden`, { token: asistente })).map((e) => e.id)
  const enviar = async (plan) => {
    assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })).length, 1)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('la app anterior sigue insertando sin conocer las columnas nuevas: nacen vacías y nada se rompe', async () => {
    const plan = await nuevoPlan()
    assert.equal(plan.texto_total, null)
    const e = await etapa(plan, 1)
    const l = await linea(e) // sin fecha_realizacion, como la 1.3.0
    assert.equal(l.status, 201, JSON.stringify(l.cuerpo))
    assert.equal(filasDe(l)[0].fecha_realizacion, null)
  })

  it('la fecha de realización guarda un día; algo que no es una fecha se rechaza, y se puede vaciar', async () => {
    const e = await etapa(await nuevoPlan(), 1)
    const ok = await linea(e, { fecha_realizacion: '2027-03-12' })
    assert.equal(ok.status, 201, JSON.stringify(ok.cuerpo))
    assert.equal(filasDe(ok)[0].fecha_realizacion, '2027-03-12')
    assert.ok((await linea(e, { fecha_realizacion: 'mañana' })).status >= 400)
    assert.ok((await linea(e, { fecha_realizacion: '2027-02-30' })).status >= 400)
    assert.equal(filasDe(await patch(asistente, 'items', filasDe(ok)[0].id, { fecha_realizacion: null }))[0].fecha_realizacion, null)
  })

  it('el texto del total: hasta 60 letras, no en blanco; vacío (null) vale "Total"', async () => {
    const plan = await nuevoPlan()
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { texto_total: 'Inversión en su sonrisa' }))[0].texto_total, 'Inversión en su sonrisa')
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { texto_total: 'x'.repeat(60) })).length, 1)
    for (const mal of ['x'.repeat(61), '   ', '']) assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { texto_total: mal })), JSON.stringify(mal))
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { texto_total: null }))[0].texto_total, null)
  })

  it('cambiar el texto del total o la fecha de una línea de un plan aprobado lo devuelve a borrador y sube contenido_version; en uno enviado se rechaza', async () => {
    const plan = await nuevoPlan()
    const e = await etapa(plan, 1)
    const item = filasDe(await linea(e))[0]
    await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })
    const v0 = (await leer('planes', plan.id)).contenido_version
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { texto_total: 'Su inversión' })).length, 1)
    const tras = await leer('planes', plan.id)
    assert.equal(tras.estado, 'borrador', 'el doctor aprobó otro texto: tiene que volver a aprobar')
    assert.equal(tras.contenido_version, v0 + 1)

    await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })
    assert.equal(filasDe(await patch(asistente, 'items', item.id, { fecha_realizacion: '2027-05-01' })).length, 1)
    assert.equal((await leer('planes', plan.id)).estado, 'borrador', 'la fecha también es parte de lo aprobado')

    const cerrado = await nuevoPlan()
    const ec = await etapa(cerrado, 1)
    const ic = filasDe(await linea(ec, { fecha_realizacion: '2027-01-10' }))[0]
    await patch(asistente, 'planes', cerrado.id, { texto_total: 'Original' })
    await enviar(cerrado)
    assert.ok(rechazado(await patch(asistente, 'planes', cerrado.id, { texto_total: 'Cambiado tarde' })))
    assert.ok(rechazado(await patch(asistente, 'items', ic.id, { fecha_realizacion: '2028-01-01' })))
    assert.equal((await leer('planes', cerrado.id)).texto_total, 'Original')
    assert.equal((await leer('items', ic.id)).fecha_realizacion, '2027-01-10')
  })

  it('reordenar etapas guarda la lista entera, cuenta cuántas cambiaron de lugar y no toca las líneas', async () => {
    const plan = await nuevoPlan()
    const [a, b, c] = [await etapa(plan, 1), await etapa(plan, 2), await etapa(plan, 3)]
    const la = filasDe(await linea(a))[0]
    const v0 = (await leer('planes', plan.id)).contenido_version
    const r = await reordenar(asistente, plan.id, [c.id, a.id, b.id])
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(r.cuerpo, 3, 'las tres cambiaron de lugar')
    assert.deepEqual(await ordenDe(plan), [c.id, a.id, b.id])
    assert.equal((await leer('planes', plan.id)).contenido_version, v0 + 3, 'la base sube la versión una vez por etapa: la pantalla cuenta con ese número')
    assert.equal((await leer('items', la.id)).etapa_id, a.id, 'la línea sigue en su etapa')
    assert.equal((await reordenar(asistente, plan.id, [c.id, a.id, b.id])).cuerpo, 0, 'la misma lista no cambia nada')
    assert.equal((await leer('planes', plan.id)).contenido_version, v0 + 3)
  })

  it('una lista que no es exactamente la de las etapas del plan no guarda nada: falta una, sobra una, repetida o de otro plan', async () => {
    const plan = await nuevoPlan()
    const [a, b] = [await etapa(plan, 1), await etapa(plan, 2)]
    const ajena = await etapa(await nuevoPlan(), 1)
    for (const mala of [[a.id], [a.id, b.id, ajena.id], [a.id, a.id], [a.id, guid()], []]) {
      assert.ok((await reordenar(asistente, plan.id, mala)).status >= 400, JSON.stringify(mala.length))
    }
    assert.deepEqual(await ordenDe(plan), [a.id, b.id])
  })

  it('un plan enviado no reordena sus etapas, y una clínica no reordena las de otra', async () => {
    const plan = await nuevoPlan()
    const [a, b] = [await etapa(plan, 1), await etapa(plan, 2)]
    const otra = await nuevaClinica()
    assert.ok((await reordenar(otra.token, plan.id, [b.id, a.id])).status >= 400, 'otra clínica no ve esas etapas: la lista no coincide')
    await enviar(plan)
    assert.ok((await reordenar(asistente, plan.id, [b.id, a.id])).status >= 400, 'ya enviado')
    assert.deepEqual(await ordenDe(plan), [a.id, b.id])
  })

  it('reordenar etapas en un plan aprobado lo devuelve a borrador (el orden es parte de lo que se aprobó)', async () => {
    const plan = await nuevoPlan()
    const [a, b] = [await etapa(plan, 1), await etapa(plan, 2)]
    await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })
    assert.equal((await reordenar(asistente, plan.id, [b.id, a.id])).status, 200)
    assert.equal((await leer('planes', plan.id)).estado, 'borrador')
  })

  it('crear una versión nueva copia la fecha de cada línea, el texto del total y el orden de las etapas (la función copia las columnas una por una)', async () => {
    const plan = await nuevoPlan()
    const [a, b] = [await etapa(plan, 1, 'Primera'), await etapa(plan, 2, 'Segunda')]
    await linea(a, { fecha_realizacion: '2027-03-12' })
    await linea(b, { fecha_realizacion: null })
    await patch(asistente, 'planes', plan.id, { texto_total: 'Inversión en su sonrisa' })
    await reordenar(asistente, plan.id, [b.id, a.id])
    await enviar(plan)
    const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
    assert.equal(typeof v2, 'string')
    assert.equal((await leer('planes', v2)).texto_total, 'Inversión en su sonrisa', 'la versión 2 perdió el texto del total')
    const etapas = filasDe(await api('GET', `/rest/v1/etapas?plan_id=eq.${v2}&order=orden`, { token: asistente }))
    assert.deepEqual(etapas.map((e) => e.nombre), ['Segunda', 'Primera'], 'la versión 2 perdió el orden de las etapas')
    const fechas = sql(`select i.fecha_realizacion from public.items i join public.etapas e on e.id = i.etapa_id where e.plan_id = ${lit(v2)} and e.nombre = 'Primera'`)
    assert.equal(fechas, '2027-03-12', 'la versión 2 perdió la fecha de la línea')
  })
})
