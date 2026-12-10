#!/usr/bin/env node
// Pruebas de etapas e ítems del plan (Bloque 3). Por qué importan: de aquí salen los montos que el paciente lee y firma. Cada clínica ve solo
// los suyos, un ítem nunca apunta a una etapa o tratamiento de otra clínica, nada se borra de verdad y, sobre todo, el precio de un ítem es SUYO:
// cambiar el catálogo después no puede cambiar un presupuesto ya armado.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'
import { nombresHallazgosOrtodoncia } from '../src/lib/sugerencias.ts'
import { OPCIONES_ORTODONCIA } from '../src/lib/diagnostico.ts'

const guid = () => crypto.randomUUID()

describe('etapas e ítems del plan', () => {
  let asistenteA, doctorA, B, planA, resina, brackets

  const nuevoPaciente = async (token, clinica_id) => (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
  const nuevoPlan = async (token, clinica_id) => (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id, paciente_id: (await nuevoPaciente(token, clinica_id)).id } })).cuerpo[0]
  const nuevaEtapa = (token, cuerpo) => api('POST', '/rest/v1/etapas', { token, cuerpo })
  const nuevoItem = (token, cuerpo) => api('POST', '/rest/v1/items', { token, cuerpo })
  const trat = (nombre) => sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(nombre)}`)

  before(async () => {
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
    planA = await nuevoPlan(asistenteA, CLINICA_A)
    resina = trat('Resina simple')
    brackets = trat('Ortodoncia con brackets metálicos')
  })

  it('una etapa nace con orden y nombre, sin descuento, y su clínica es la del plan', async () => {
    const r = await nuevaEtapa(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, orden: 1, nombre: 'Corrección con brackets', descripcion: 'Colocación y controles mensuales' })
    assert.equal(r.status, 201)
    assert.equal(r.cuerpo[0].orden, 1)
    assert.equal(r.cuerpo[0].descuento_tipo, null)
    assert.equal(r.cuerpo[0].borrado_en, null)
    assert.ok((await nuevaEtapa(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, orden: 2, nombre: '  ' })).status >= 400, 'sin nombre no')
  })

  it('un descuento va completo (tipo, valor y el nombre que se ve en el documento) y un porcentaje no pasa de 100', async () => {
    const base = { clinica_id: CLINICA_A, plan_id: planA.id, orden: 5, nombre: 'Etapa de prueba' }
    assert.equal((await nuevaEtapa(asistenteA, { ...base, descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10 })).status, 201)
    assert.equal((await nuevaEtapa(asistenteA, { ...base, descuento_nombre: 'Cortesía', descuento_tipo: 'monto', descuento_valor: 50000 })).status, 201)
    for (const malo of [
      { descuento_tipo: 'porcentaje', descuento_valor: 10 }, // sin nombre
      { descuento_nombre: 'Sin valor', descuento_tipo: 'monto' },
      { descuento_nombre: 'Sin tipo', descuento_valor: 10 },
      { descuento_nombre: ' ', descuento_tipo: 'monto', descuento_valor: 10 },
      { descuento_nombre: 'Demasiado', descuento_tipo: 'porcentaje', descuento_valor: 101 },
      { descuento_nombre: 'Negativo', descuento_tipo: 'monto', descuento_valor: -5 },
      { descuento_nombre: 'Regalo', descuento_tipo: 'regalo', descuento_valor: 5 },
    ]) assert.ok((await nuevaEtapa(asistenteA, { ...base, ...malo })).status >= 400, JSON.stringify(malo))
    // el descuento del plan entero sigue la misma regla
    const sinNombre = await api('PATCH', `/rest/v1/planes?id=eq.${planA.id}`, { token: asistenteA, cuerpo: { descuento_tipo: 'porcentaje', descuento_valor: 5 } })
    assert.ok(sinNombre.status >= 400, 'el descuento del plan también lleva nombre')
    const ok = await api('PATCH', `/rest/v1/planes?id=eq.${planA.id}`, { token: asistenteA, cuerpo: { descuento_nombre: 'Referido', descuento_tipo: 'porcentaje', descuento_valor: 5 } })
    assert.equal(filasDe(ok).length, 1)
    await api('PATCH', `/rest/v1/planes?id=eq.${planA.id}`, { token: asistenteA, cuerpo: { descuento_nombre: null, descuento_tipo: null, descuento_valor: null } })
  })

  it('una clínica no ve ni toca las etapas de otra, ni apunta una etapa a un plan ajeno ni se muda', async () => {
    const planB = await nuevoPlan(B.token, B.clinicaId)
    const eB = (await nuevaEtapa(B.token, { clinica_id: B.clinicaId, plan_id: planB.id, orden: 1, nombre: 'De B' })).cuerpo[0]
    assert.equal(filasDe(await api('GET', `/rest/v1/etapas?id=eq.${eB.id}`, { token: asistenteA })).length, 0)
    assert.equal(filasDe(await api('GET', '/rest/v1/etapas?select=id')).length, 0, 'sin sesión no se ve')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/etapas?id=eq.${eB.id}`, { token: asistenteA, cuerpo: { nombre: 'Hackeada' } })).length, 0)
    assert.ok((await nuevaEtapa(asistenteA, { clinica_id: CLINICA_A, plan_id: planB.id, orden: 1, nombre: 'x' })).status >= 400, 'plan ajeno')
    assert.ok((await nuevaEtapa(asistenteA, { clinica_id: B.clinicaId, plan_id: planA.id, orden: 1, nombre: 'x' })).status >= 400, 'clínica ajena')
    const mudar = await api('PATCH', `/rest/v1/etapas?id=eq.${eB.id}`, { token: B.token, cuerpo: { clinica_id: CLINICA_A } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0)
  })

  describe('ítems', () => {
    let etapa
    const dato = (extra = {}) => ({ clinica_id: CLINICA_A, etapa_id: etapa.id, tratamiento_id: resina, nombre: 'Resina simple', unidad: 'diente', precio: 50000, cantidad: 2, dientes: [36, 47], orden: 1, ...extra })
    before(async () => { etapa = (await nuevaEtapa(asistenteA, { clinica_id: CLINICA_A, plan_id: planA.id, orden: 9, nombre: 'Para ítems' })).cuerpo[0] })

    it('un ítem guarda su propio nombre, unidad, precio, cantidad y dientes', async () => {
      const r = await nuevoItem(asistenteA, dato())
      assert.equal(r.status, 201)
      assert.deepEqual({ precio: r.cuerpo[0].precio, cantidad: r.cuerpo[0].cantidad, dientes: r.cuerpo[0].dientes, opcional: r.cuerpo[0].opcional }, { precio: 50000, cantidad: 2, dientes: [36, 47], opcional: false })
      assert.equal(r.cuerpo[0].prima, null)
    })

    it('el precio del ítem es una copia: cambiar el precio del catálogo después no lo mueve (el presupuesto enviado no cambia)', async () => {
      // Un tratamiento propio de esta prueba, para no tocar los precios del catálogo que las otras pruebas dan por sabidos.
      const propio = guid()
      sql(`insert into public.tratamientos (id, clinica_id, grupo, nombre, unidad, precio, texto_paciente) values (${lit(propio)}, ${lit(CLINICA_A)}, 'Prueba', ${lit(`Tratamiento de prueba ${propio.slice(0, 6)}`)}, 'diente', 50000, repeat('Texto de prueba. ', 8))`)
      const item = (await nuevoItem(asistenteA, dato({ tratamiento_id: propio, precio: 50000, orden: 2 }))).cuerpo[0]
      const cambio = await api('PATCH', `/rest/v1/tratamientos?id=eq.${propio}`, { token: doctorA, cuerpo: { precio: 99000 } }) // el precio del catálogo lo cambia solo el doctor (0020)
      assert.equal(filasDe(cambio).length, 1)
      assert.equal(filasDe(cambio)[0].precio, 99000, 'el catálogo sí cambió')
      const leido = filasDe(await api('GET', `/rest/v1/items?id=eq.${item.id}&select=precio,nombre`, { token: asistenteA }))[0]
      assert.equal(leido.precio, 50000, 'el ítem sigue con el precio con que se agregó')
      sql(`delete from public.tratamientos where id = ${lit(propio)}`) // borrado suave: queda marcado, no cuenta en el catálogo
    })

    it('un ítem en cuotas lleva prima, mensualidad y meses; uno que no es de cuotas, no', async () => {
      const cuotas = { unidad: 'cuotas', tratamiento_id: brackets, nombre: 'Brackets', precio: 1300000, cantidad: 1, dientes: [], prima: 150000, mensualidad: 45000, meses: 18 }
      const r = await nuevoItem(asistenteA, dato(cuotas))
      assert.equal(r.status, 201)
      assert.deepEqual([r.cuerpo[0].prima, r.cuerpo[0].mensualidad, r.cuerpo[0].meses], [150000, 45000, 18])
      for (const malo of [{ prima: null }, { meses: null }, { mensualidad: null }, { meses: 0 }, { prima: -1 }, { meses: 121 }]) {
        assert.ok((await nuevoItem(asistenteA, dato({ ...cuotas, ...malo }))).status >= 400, JSON.stringify(malo))
      }
      assert.ok((await nuevoItem(asistenteA, dato({ prima: 100, mensualidad: 10, meses: 3 }))).status >= 400, 'un ítem por diente no lleva cuotas')
    })

    it('unidad, precio, cantidad y dientes tienen que tener sentido', async () => {
      for (const malo of [{ unidad: 'litros' }, { precio: -1 }, { precio: 1000000000 }, { cantidad: 0 }, { dientes: [19] }, { dientes: [56] }, { nombre: ' ' }]) {
        assert.ok((await nuevoItem(asistenteA, dato(malo))).status >= 400, JSON.stringify(malo))
      }
      assert.equal((await nuevoItem(asistenteA, dato({ dientes: [51, 85] }))).status, 201, 'los dientes de leche valen')
      assert.equal((await nuevoItem(asistenteA, dato({ opcional: true, unidad: 'unidad', dientes: [], cantidad: 1 }))).status, 201)
    })

    it('un ítem no apunta a una etapa ni a un tratamiento de otra clínica, y nadie ajeno lo ve ni lo toca', async () => {
      const planB = await nuevoPlan(B.token, B.clinicaId)
      const eB = (await nuevaEtapa(B.token, { clinica_id: B.clinicaId, plan_id: planB.id, orden: 1, nombre: 'De B' })).cuerpo[0]
      assert.ok((await nuevoItem(asistenteA, dato({ etapa_id: eB.id }))).status >= 400, 'etapa ajena')
      assert.ok((await nuevoItem(asistenteA, dato({ clinica_id: B.clinicaId }))).status >= 400, 'clínica ajena')
      const tB = guid()
      sql(`insert into public.tratamientos (id, clinica_id, grupo, nombre, unidad, precio) values (${lit(tB)}, ${lit(B.clinicaId)}, 'x', 'Tratamiento de B', 'unidad', 1000)`)
      assert.ok((await nuevoItem(asistenteA, dato({ tratamiento_id: tB }))).status >= 400, 'tratamiento ajeno')
      const propio = (await nuevoItem(B.token, { clinica_id: B.clinicaId, etapa_id: eB.id, tratamiento_id: tB, nombre: 'Tratamiento de B', unidad: 'unidad', precio: 1000, cantidad: 1, orden: 1 })).cuerpo[0]
      assert.equal(filasDe(await api('GET', `/rest/v1/items?id=eq.${propio.id}`, { token: asistenteA })).length, 0)
      assert.equal(filasDe(await api('PATCH', `/rest/v1/items?id=eq.${propio.id}`, { token: asistenteA, cuerpo: { precio: 1 } })).length, 0)
      assert.equal(filasDe(await api('GET', '/rest/v1/items?select=id')).length, 0, 'sin sesión no se ve')
    })

    it('quitar un ítem o una etapa los marca con borrado_en: no se borran de verdad, y la bitácora dice quién cambió el precio', async () => {
      const item = (await nuevoItem(asistenteA, dato({ orden: 7 }))).cuerpo[0]
      const del = await api('DELETE', `/rest/v1/items?id=eq.${item.id}`, { token: asistenteA })
      assert.ok(del.status >= 400 || filasDe(del).length === 0)
      sql(`delete from public.items where id = ${lit(item.id)}`)
      assert.notEqual(sql(`select borrado_en from public.items where id = ${lit(item.id)}`), '', 'sigue ahí, marcado')

      const otro = (await nuevoItem(asistenteA, dato({ orden: 8 }))).cuerpo[0]
      await api('PATCH', `/rest/v1/items?id=eq.${otro.id}`, { token: asistenteA, cuerpo: { precio: 45000 } })
      const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.items&fila_id=eq.${otro.id}&accion=eq.update`, { token: asistenteA }))
      assert.equal(filas.length, 1)
      assert.equal(filas[0].antes.precio, 50000)
      assert.equal(filas[0].despues.precio, 45000)
      assert.ok(filas[0].user_id)
      sql(`delete from public.etapas where id = ${lit(etapa.id)}`)
      assert.notEqual(sql(`select borrado_en from public.etapas where id = ${lit(etapa.id)}`), '')
    })
  })

  it('cada nombre de ortodoncia que sugerencias.ts traduce existe como hallazgo en el catálogo (si no, esa marca nunca sugeriría nada)', () => {
    const O = OPCIONES_ORTODONCIA
    const todo = { clase: 'I', problemas: O.problemas.map((p) => p.id), perfil: 'convexo', atm: O.atm.map((a) => a.id) }
    const nombres = [...nombresHallazgosOrtodoncia(todo), 'Maloclusión Clase II', 'Maloclusión Clase III']
    assert.ok(nombres.length >= 12)
    for (const n of nombres) {
      assert.equal(sql(`select count(*) from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(n)} and borrado_en is null`), '1', n)
    }
  })
})
