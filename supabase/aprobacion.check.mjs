#!/usr/bin/env node
// Pruebas de aprobación, bloqueo y versiones del plan (Bloque 3). Por qué importan: el doctor firma lo que aprueba y el paciente recibe
// exactamente eso. Si una asistente pudiera aprobar, o editar un precio después de la aprobación o del envío, el presupuesto que recibe
// el paciente no sería el que el doctor vio. La base lo impide aunque la pantalla falle.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, DOCTOR_A, ASISTENTE_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica, sumarUsuario, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('aprobación, bloqueo de planes enviados y versiones', () => {
  let asistente, doctor, resina
  const nuevoPlan = async (token = asistente, extra = {}) => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id, ...extra } })).cuerpo[0]
  }
  const planConItem = async () => {
    const plan = await nuevoPlan()
    const etapa = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 1, nombre: 'Etapa 1', descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10 } })).cuerpo[0]
    const item = (await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, tratamiento_id: resina, nombre: 'Resina simple', unidad: 'diente', precio: 50000, cantidad: 2, dientes: [36, 47], orden: 1 } })).cuerpo[0]
    return { plan, etapa, item }
  }
  const patch = (token, plan, cuerpo) => api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token, cuerpo })
  const leer = async (id, tabla = 'planes') => filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}`, { token: doctor }))[0]
  const aprobar = async (plan) => { const r = await patch(doctor, plan, { estado: 'aprobado' }); assert.equal(filasDe(r).length, 1, 'el doctor debía poder aprobar'); return filasDe(r)[0] }
  const enviar = async (plan) => { await aprobar(plan); const r = await patch(asistente, plan, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() }); assert.equal(filasDe(r).length, 1, 'debía poder pasar a enviado'); return filasDe(r)[0] }
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    resina = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Resina simple'`)
  })

  it('un plan nuevo no puede nacer aprobado, enviado ni con aprobación o confirmación ya puestas', async () => {
    for (const malo of [{ estado: 'aprobado' }, { estado: 'enviado' }, { estado: 'por_aprobar' }, { aprobado_por: ASISTENTE_A }, { aprobado_en: new Date().toISOString() }, { confirmo_bajo_minimo: true }]) {
      const pac = (await api('POST', '/rest/v1/pacientes', { token: doctor, cuerpo: { clinica_id: CLINICA_A, nombre: 'P' } })).cuerpo[0]
      const r = await api('POST', '/rest/v1/planes', { token: doctor, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id, ...malo } })
      assert.ok(r.status >= 400, JSON.stringify(malo))
    }
  })

  it('una asistente pasa un plan a "por aprobar" pero NO lo aprueba, ni directo ni desde por aprobar', async () => {
    const plan = await nuevoPlan()
    assert.equal(filasDe(await patch(asistente, plan, { estado: 'por_aprobar' })).length, 1)
    assert.ok(rechazado(await patch(asistente, plan, { estado: 'aprobado' })), 'desde por aprobar')
    const otro = await nuevoPlan()
    assert.ok(rechazado(await patch(asistente, otro, { estado: 'aprobado' })), 'directo desde borrador')
    assert.equal((await leer(plan.id)).estado, 'por_aprobar')
    assert.equal((await leer(otro.id)).estado, 'borrador')
    assert.equal((await leer(plan.id)).aprobado_por, null)
  })

  it('un doctor aprueba (también un borrador directo) y aprobado_por y aprobado_en los pone la base, no lo que mande el cliente', async () => {
    const plan = await nuevoPlan()
    const r = await patch(doctor, plan, { estado: 'aprobado', aprobado_por: ASISTENTE_A, aprobado_en: '2001-01-01T00:00:00Z' })
    const aprobado = filasDe(r)[0]
    assert.equal(aprobado.estado, 'aprobado')
    assert.equal(aprobado.aprobado_por, DOCTOR_A, 'quien aprobó es quien hizo la llamada')
    assert.ok(Date.now() - new Date(aprobado.aprobado_en).getTime() < 60_000, 'la fecha la pone la base, ahora')
    const bit = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.planes&fila_id=eq.${plan.id}&order=id.desc&limit=1`, { token: doctor }))[0]
    assert.equal(bit.user_id, DOCTOR_A)
    assert.equal(bit.despues.estado, 'aprobado')
  })

  it('aprobar desde "por aprobar" también es solo del doctor, y nadie escribe aprobado_por o aprobado_en sin aprobar', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, plan, { estado: 'por_aprobar' })
    assert.equal(filasDe(await patch(doctor, plan, { estado: 'aprobado' })).length, 1)
    const otro = await nuevoPlan()
    await patch(asistente, otro, { aprobado_por: ASISTENTE_A, aprobado_en: new Date().toISOString(), nombre: 'Otro nombre' })
    const leido = await leer(otro.id)
    assert.equal(leido.nombre, 'Otro nombre')
    assert.equal(leido.aprobado_por, null, 'sin cambiar el estado, esas columnas no se tocan')
    assert.equal(leido.aprobado_en, null)
  })

  it('"Confirmo el precio por debajo de la tarifa mínima" lo marca solo un doctor', async () => {
    const plan = await nuevoPlan()
    assert.ok(rechazado(await patch(asistente, plan, { confirmo_bajo_minimo: true })), 'la asistente no')
    assert.equal(filasDe(await patch(doctor, plan, { confirmo_bajo_minimo: true })).length, 1, 'el doctor sí')
    assert.equal((await leer(plan.id)).confirmo_bajo_minimo, true)
    assert.equal(filasDe(await patch(asistente, plan, { confirmo_bajo_minimo: false })).length, 1, 'quitar la confirmación no es un riesgo')
  })

  it('solo valen las transiciones previstas: nada de saltar de borrador a enviado, ni de enviado volver a borrador', async () => {
    const plan = await nuevoPlan()
    for (const salto of ['enviado', 'aceptado', 'rechazado', 'vencido']) assert.ok(rechazado(await patch(doctor, plan, { estado: salto })), `borrador a ${salto}`)
    await aprobar(plan)
    for (const salto of ['aceptado', 'rechazado', 'vencido', 'por_aprobar']) assert.ok(rechazado(await patch(doctor, plan, { estado: salto })), `aprobado a ${salto}`)
    await patch(asistente, plan, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() })
    assert.equal((await leer(plan.id)).estado, 'enviado')
    for (const atras of ['borrador', 'por_aprobar', 'aprobado']) assert.ok(rechazado(await patch(doctor, plan, { estado: atras })), `enviado a ${atras}`)
    assert.equal(filasDe(await patch(asistente, plan, { estado: 'aceptado', aceptado_en: new Date().toISOString() })).length, 1, 'enviado a aceptado sí')
  })

  it('tocar un precio, un ítem o un descuento de un plan aprobado lo devuelve a borrador y borra la aprobación (el doctor tiene que volver a verlo)', async () => {
    const { plan, etapa, item } = await planConItem()
    await aprobar(plan)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/items?id=eq.${item.id}`, { token: asistente, cuerpo: { precio: 40000 } })).length, 1)
    let p = await leer(plan.id)
    assert.equal(p.estado, 'borrador')
    assert.equal(p.aprobado_por, null)
    assert.equal(p.aprobado_en, null)

    await patch(asistente, plan, { estado: 'por_aprobar' })
    await api('PATCH', `/rest/v1/etapas?id=eq.${etapa.id}`, { token: asistente, cuerpo: { descuento_valor: 20 } })
    assert.equal((await leer(plan.id)).estado, 'borrador', 'un descuento de etapa nuevo, también')

    await aprobar(plan)
    await patch(asistente, plan, { descuento_nombre: 'Referido', descuento_tipo: 'porcentaje', descuento_valor: 5 })
    p = await leer(plan.id)
    assert.equal(p.estado, 'borrador', 'el descuento del plan entero, también')
    assert.equal(p.aprobado_por, null)

    await aprobar(plan)
    await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, tratamiento_id: resina, nombre: 'Otro', unidad: 'unidad', precio: 1000, orden: 2 } })
    assert.equal((await leer(plan.id)).estado, 'borrador', 'agregar un ítem, también')
    await aprobar(plan)
    await patch(doctor, plan, { nombre: 'Otro nombre' })
    assert.equal((await leer(plan.id)).estado, 'borrador', 'el nombre también lo ve el paciente: cambiarlo deshace la aprobación (ronda 1)')
  })

  it('la confirmación de tarifa mínima se borra cuando el plan vuelve a borrador', async () => {
    const { plan, item } = await planConItem()
    await patch(doctor, plan, { confirmo_bajo_minimo: true })
    await aprobar(plan)
    await api('PATCH', `/rest/v1/items?id=eq.${item.id}`, { token: asistente, cuerpo: { precio: 1 } })
    assert.equal((await leer(plan.id)).confirmo_bajo_minimo, false)
  })

  describe('plan enviado', () => {
    let plan, etapa, item, dx, orto
    before(async () => {
      ;({ plan, etapa, item } = await planConItem())
      const hallazgo = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
      dx = (await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: hallazgo, dientes: [47], caras: ['oclusal'] } })).cuerpo[0]
      orto = (await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II', problemas: ['apinamiento'] } })).cuerpo[0]
      await enviar(plan)
    })

    it('el plan, sus etapas, ítems, diagnósticos y ortodoncia quedan de solo lectura', async () => {
      assert.ok(rechazado(await patch(asistente, plan, { nombre: 'Nuevo nombre' })), 'planes')
      assert.ok(rechazado(await patch(doctor, plan, { descuento_nombre: 'x', descuento_tipo: 'monto', descuento_valor: 1 })), 'descuento del plan')
      assert.ok(rechazado(await api('PATCH', `/rest/v1/etapas?id=eq.${etapa.id}`, { token: asistente, cuerpo: { nombre: 'x' } })), 'etapas')
      assert.ok(rechazado(await api('PATCH', `/rest/v1/items?id=eq.${item.id}`, { token: asistente, cuerpo: { precio: 1 } })), 'items: precio')
      assert.ok(rechazado(await api('PATCH', `/rest/v1/items?id=eq.${item.id}`, { token: doctor, cuerpo: { borrado_en: new Date().toISOString() } })), 'items: quitar')
      assert.ok(rechazado(await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, tratamiento_id: resina, nombre: 'Nuevo', unidad: 'unidad', precio: 1, orden: 9 } })), 'items: agregar')
      assert.ok(rechazado(await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 9, nombre: 'Nueva' } })), 'etapas: agregar')
      assert.ok(rechazado(await api('PATCH', `/rest/v1/diagnosticos?id=eq.${dx.id}`, { token: asistente, cuerpo: { observaciones: 'x' } })), 'diagnóstico')
      assert.ok(rechazado(await api('PATCH', `/rest/v1/ortodoncia?id=eq.${orto.id}`, { token: asistente, cuerpo: { clase: 'III' } })), 'ortodoncia')
      const leido = await leer(item.id, 'items')
      assert.equal(leido.precio, 50000)
    })

    it('lo que sí cambia después de enviar: el seguimiento (aceptado, rechazado, vencido) con su fecha y archivo', async () => {
      const p2 = await nuevoPlan()
      await enviar(p2)
      const r = await patch(asistente, p2, { estado: 'aceptado', aceptado_en: new Date().toISOString() })
      assert.equal(filasDe(r)[0].estado, 'aceptado')
      assert.ok(rechazado(await patch(asistente, p2, { nombre: 'x' })), 'ya aceptado, tampoco se edita')
    })

    it('desde la base (administración) todavía se puede marcar un borrado, que es lo que hace un DELETE', () => {
      sql(`delete from public.items where id = ${lit(item.id)}`)
      assert.notEqual(sql(`select borrado_en from public.items where id = ${lit(item.id)}`), '')
    })
  })

  describe('nueva_version', () => {
    let plan, etapa2, copia
    const rpc = (token, id) => api('POST', '/rest/v1/rpc/nueva_version', { token, cuerpo: { plan_id: id } })
    before(async () => {
      const base = await planConItem()
      plan = base.plan
      etapa2 = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 2, nombre: 'Contención', descripcion: 'Retenedores' } })).cuerpo[0]
      await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa2.id, tratamiento_id: resina, nombre: 'Blanqueamiento', unidad: 'unidad', precio: 150000, opcional: true, orden: 1 } })
      const hallazgo = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
      await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: hallazgo, dientes: [47], caras: ['oclusal'], observaciones: 'Se nota' } })
      await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II', problemas: ['apinamiento'], perfil: 'convexo' } })
      await patch(doctor, plan, { descuento_nombre: 'Referido', descuento_tipo: 'porcentaje', descuento_valor: 5, vigencia_dias: 45 })
    })

    it('solo un plan enviado se versiona: uno en borrador o aprobado se edita directamente', async () => {
      const r = await rpc(asistente, plan.id)
      assert.ok(r.status >= 400, 'borrador')
      await aprobar(plan)
      assert.ok((await rpc(asistente, plan.id)).status >= 400, 'aprobado')
    })

    it('copia etapas, ítems, diagnósticos y ortodoncia a un plan nuevo en borrador, versión + 1, con plan_anterior_id y sin aprobación', async () => {
      await patch(asistente, plan, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() })
      const r = await rpc(asistente, plan.id)
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
      copia = await leer(r.cuerpo)
      assert.equal(copia.estado, 'borrador')
      assert.equal(copia.version, 2)
      assert.equal(copia.plan_anterior_id, plan.id)
      assert.equal(copia.paciente_id, plan.paciente_id)
      assert.equal(copia.aprobado_por, null)
      assert.equal(copia.enviado_en, null)
      assert.equal(copia.token, null)
      assert.equal(copia.vigencia_dias, 45)
      assert.deepEqual([copia.descuento_nombre, copia.descuento_tipo, copia.descuento_valor], ['Referido', 'porcentaje', 5])

      const etapas = filasDe(await api('GET', `/rest/v1/etapas?plan_id=eq.${copia.id}&order=orden`, { token: doctor }))
      assert.deepEqual(etapas.map((e) => [e.orden, e.nombre, e.descripcion, e.descuento_valor]), [[1, 'Etapa 1', null, 10], [2, 'Contención', 'Retenedores', null]])
      assert.ok(etapas.every((e) => ![etapa2.id].includes(e.id)), 'son filas nuevas')
      const items = filasDe(await api('GET', `/rest/v1/items?etapa_id=in.(${etapas.map((e) => e.id).join(',')})&order=orden,precio`, { token: doctor }))
      assert.deepEqual(items.map((i) => [i.nombre, i.precio, i.cantidad, i.dientes, i.opcional]), [['Resina simple', 50000, 2, [36, 47], false], ['Blanqueamiento', 150000, 1, [], true]])
      const dx = filasDe(await api('GET', `/rest/v1/diagnosticos?plan_id=eq.${copia.id}`, { token: doctor }))
      assert.deepEqual(dx.map((d) => [d.dientes, d.caras, d.observaciones]), [[[47], ['oclusal'], 'Se nota']])
      const orto = filasDe(await api('GET', `/rest/v1/ortodoncia?plan_id=eq.${copia.id}`, { token: doctor }))
      assert.deepEqual(orto.map((o) => [o.clase, o.problemas, o.perfil]), [['II', ['apinamiento'], 'convexo']])
    })

    it('la versión anterior no cambia, y la copia sí se puede editar sin tocarla', async () => {
      const antes = await leer(plan.id)
      assert.equal(antes.estado, 'enviado')
      assert.equal(antes.version, 1)
      const etapas = filasDe(await api('GET', `/rest/v1/etapas?plan_id=eq.${copia.id}&order=orden`, { token: doctor }))
      const itemCopia = filasDe(await api('GET', `/rest/v1/items?etapa_id=eq.${etapas[0].id}`, { token: doctor }))[0]
      assert.equal(filasDe(await api('PATCH', `/rest/v1/items?id=eq.${itemCopia.id}`, { token: asistente, cuerpo: { precio: 45000 } })).length, 1, 'la copia se edita')
      const etapaOriginal = sql(`select id from public.etapas where plan_id = ${lit(plan.id)} and orden = 1`)
      const original = filasDe(await api('GET', `/rest/v1/items?etapa_id=eq.${etapaOriginal}`, { token: doctor }))[0]
      assert.equal(original.precio, 50000, 'el enviado conserva su precio')
    })

    it('pedirla dos veces no crea dos versiones: devuelve la que ya existe', async () => {
      const otra = await rpc(asistente, plan.id)
      assert.equal(otra.cuerpo, copia.id)
      assert.equal(sql(`select count(*) from public.planes where plan_anterior_id = ${lit(plan.id)}`), '1')
    })

    it('una persona de otra clínica no versiona un plan que no es suyo', async () => {
      const B = await nuevaClinica()
      assert.ok((await rpc(B.token, plan.id)).status >= 400)
      assert.equal(sql(`select count(*) from public.planes where plan_anterior_id = ${lit(plan.id)}`), '1')
    })

    it('sin sesión no se ejecuta, y las funciones de la guardia no las llama quien no ha ingresado', async () => {
      assert.ok((await api('POST', '/rest/v1/rpc/nueva_version', { cuerpo: { plan_id: plan.id } })).status >= 400)
      for (const f of ['public.nueva_version(uuid)', 'public.plan_cerrado(uuid)']) {
        assert.equal(sql(`select has_function_privilege('anon', '${f}', 'execute')`), 'f', f)
      }
    })
  })

  it('una asistente de otra clínica no aprueba ni toca un plan ajeno, y el doctor de otra clínica tampoco', async () => {
    const plan = await nuevoPlan()
    const B = await nuevaClinica('doctor')
    assert.ok(rechazado(await patch(B.token, plan, { estado: 'aprobado' })))
    const asistB = await sumarUsuario(B.clinicaId, 'asistente')
    assert.ok(rechazado(await patch(asistB.token, plan, { estado: 'por_aprobar' })))
    assert.equal((await leer(plan.id)).estado, 'borrador')
  })
})
