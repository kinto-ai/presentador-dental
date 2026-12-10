#!/usr/bin/env node
// Bloque C (v1.1.0), lo que puede llevar una línea del plan. Por qué importa: (1) la asistente arma el plan aunque el catálogo no tenga el servicio
// (línea libre) y eso no puede romper versiones, aprobación ni envío; (2) el descuento y la nota de una línea son parte de lo que el doctor aprueba y
// el paciente recibe: si se pudieran cambiar después de la aprobación o del envío, o se perdieran en la versión 2, el papel diría otra cosa que lo aprobado.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('líneas del plan: línea libre, descuento y nota', () => {
  let asistente, doctor, resina
  const patch = (token, tabla, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const leer = async (tabla, id) => filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}`, { token: doctor }))[0]
  const nuevoPlan = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    const plan = (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
    const etapa = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 1, nombre: 'Etapa 1' } })).cuerpo[0]
    return { plan, etapa }
  }
  const linea = (etapa, extra = {}) => api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1, orden: 1, ...extra } })
  const enviar = async (plan) => {
    assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })).length, 1)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    resina = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Resina simple' and borrado_en is null`)
  })

  it('una línea libre (sin tratamiento) se guarda con su nombre; sin nombre no, porque es lo único que la identifica', async () => {
    const { etapa } = await nuevoPlan()
    const r = await linea(etapa)
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo))
    assert.equal(filasDe(r)[0].tratamiento_id, null)
    assert.ok((await linea(etapa, { nombre: '   ' })).status >= 400, 'una línea libre sin nombre no vale')
    assert.ok((await linea(etapa, { nombre: null })).status >= 400)
  })

  it('un tratamiento que no existe en la clínica sigue rechazado: que tratamiento_id acepte null no apaga la clave foránea cuando sí viene un id', async () => {
    const { etapa } = await nuevoPlan()
    assert.ok((await linea(etapa, { tratamiento_id: guid() })).status >= 400)
  })

  it('el descuento de la línea va completo (nombre, tipo y valor), el porcentaje no pasa de 100 y la nota no es solo espacios ni pasa de 200 letras', async () => {
    const { etapa } = await nuevoPlan()
    const ok = await linea(etapa, { tratamiento_id: resina, descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10, nota: 'Incluye 24 controles mensuales' })
    assert.equal(ok.status, 201, JSON.stringify(ok.cuerpo))
    const f = filasDe(ok)[0]
    assert.deepEqual([f.descuento_nombre, f.descuento_tipo, f.descuento_valor, f.nota], ['Pago de contado', 'porcentaje', 10, 'Incluye 24 controles mensuales'])
    for (const mal of [
      { descuento_tipo: 'porcentaje', descuento_valor: 10 }, // sin nombre
      { descuento_nombre: 'Promo', descuento_valor: 10 }, // sin tipo
      { descuento_nombre: 'Promo', descuento_tipo: 'porcentaje', descuento_valor: 101 },
      { descuento_nombre: 'Promo', descuento_tipo: 'otro', descuento_valor: 5 },
      { nota: '   ' },
      { nota: 'x'.repeat(201) },
    ]) assert.ok((await linea(etapa, mal)).status >= 400, `debió rechazar ${JSON.stringify(mal)}`)
    assert.equal((await linea(etapa, { descuento_nombre: 'Cortesía', descuento_tipo: 'monto', descuento_valor: 5000, nota: 'x'.repeat(200) })).status, 201)
  })

  it('crear una versión nueva copia el descuento, la nota y la línea libre (la función copia las columnas una por una)', async () => {
    const { plan, etapa } = await nuevoPlan()
    await linea(etapa, { tratamiento_id: resina, nombre: 'Resina simple', unidad: 'diente', precio: 50000, descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10, nota: 'Incluye pulido' })
    await linea(etapa, { orden: 2 }) // libre
    await enviar(plan)
    const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
    assert.equal(typeof v2, 'string')
    const copia = filasDe(await api('GET', `/rest/v1/items?etapas.plan_id=eq.${v2}&select=*,etapas!inner(plan_id)&order=orden`, { token: asistente }))
    assert.equal(copia.length, 2)
    assert.deepEqual([copia[0].descuento_nombre, copia[0].descuento_tipo, copia[0].descuento_valor, copia[0].nota], ['Pago de contado', 'porcentaje', 10, 'Incluye pulido'], 'la versión 2 perdió el descuento o la nota')
    assert.deepEqual([copia[1].tratamiento_id, copia[1].nombre, copia[1].precio], [null, 'Valoración', 25000], 'la versión 2 perdió la línea libre')
  })

  it('el candado es el de siempre: cambiar el descuento o la nota de una línea de un plan aprobado lo devuelve a borrador; en uno enviado se rechaza', async () => {
    const aprobado = await nuevoPlan()
    const item = filasDe(await linea(aprobado.etapa))[0]
    await patch(doctor, 'planes', aprobado.plan.id, { estado: 'aprobado' })
    assert.equal((await leer('planes', aprobado.plan.id)).estado, 'aprobado')
    assert.equal(filasDe(await patch(asistente, 'items', item.id, { descuento_nombre: 'Promo', descuento_tipo: 'monto', descuento_valor: 1000 })).length, 1)
    assert.equal((await leer('planes', aprobado.plan.id)).estado, 'borrador', 'cambiar el descuento de la línea debe deshacer la aprobación')

    await patch(doctor, 'planes', aprobado.plan.id, { estado: 'aprobado' })
    assert.equal(filasDe(await patch(asistente, 'items', item.id, { nota: 'Nueva nota' })).length, 1)
    assert.equal((await leer('planes', aprobado.plan.id)).estado, 'borrador', 'cambiar la nota de la línea también')

    const enviado = await nuevoPlan()
    const itemEnviado = filasDe(await linea(enviado.etapa, { nota: 'Original' }))[0]
    await enviar(enviado.plan)
    assert.ok(rechazado(await patch(asistente, 'items', itemEnviado.id, { nota: 'Cambiada tarde' })), 'un plan enviado no deja cambiar la nota')
    assert.ok(rechazado(await patch(asistente, 'items', itemEnviado.id, { descuento_nombre: 'Tarde', descuento_tipo: 'monto', descuento_valor: 1 })), 'ni el descuento')
    assert.ok((await linea(enviado.etapa, { orden: 2 })).status >= 400, 'ni sumarle una línea libre')
    assert.equal((await leer('items', itemEnviado.id)).nota, 'Original')
  })

  it('un tratamiento nuevo del catálogo: el nombre no se repite (el índice único lo rechaza con 23505, que la pantalla traduce) y uno creado por la clínica nace sin "De ejemplo"', async () => {
    // En una clínica propia: la prueba del catálogo cuenta exactamente los 52 tratamientos de la semilla de la clínica A.
    const B = await nuevaClinica()
    const cuerpo = { clinica_id: B.clinicaId, nombre: 'Valoración', grupo: 'Diagnóstico', unidad: 'unidad', precio: 25000, precio_es_ejemplo: false, texto_paciente: '' }
    const uno = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo })
    assert.equal(uno.status, 201, JSON.stringify(uno.cuerpo))
    assert.equal(filasDe(uno)[0].precio_es_ejemplo, false)
    const dos = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo })
    assert.equal(dos.status, 409)
    assert.equal(dos.cuerpo.code, '23505')
  })
})
