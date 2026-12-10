#!/usr/bin/env node
// Pruebas de plantillas (Bloque 3). Por qué importan: una plantilla es el "Brackets metálicos 18 meses" de la clínica; cada clínica ve solo las
// suyas, un nombre repetido confunde a la hora de elegir, y nada se borra de verdad.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()
// Los nombres llevan un sufijo propio de cada corrida: la prueba puede correr dos veces seguidas sin reiniciar la base.
const sufijo = guid().slice(0, 6)
const contenido = { descuento: null, etapas: [{ nombre: 'Etapa 1', descripcion: null, descuento: null, items: [{ tratamientoId: guid(), cantidad: 1, opcional: false, cuotas: null }] }] }

describe('plantillas', () => {
  let asistenteA, B
  const nueva = (token, clinica_id, extra = {}) => api('POST', '/rest/v1/plantillas', { token, cuerpo: { clinica_id, nombre: `Plantilla ${guid().slice(0, 6)}`, contenido, ...extra } })
  before(async () => { asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA); B = await nuevaClinica() })

  it('guarda nombre y contenido, y cuando se pide se lee igual', async () => {
    const r = await nueva(asistenteA, CLINICA_A, { nombre: `Brackets metálicos 18 meses ${sufijo}` })
    assert.equal(r.status, 201)
    const leido = filasDe(await api('GET', `/rest/v1/plantillas?id=eq.${r.cuerpo[0].id}`, { token: asistenteA }))[0]
    assert.equal(leido.nombre, `Brackets metálicos 18 meses ${sufijo}`)
    assert.deepEqual(leido.contenido, contenido)
  })

  it('el nombre no puede quedar vacío ni repetirse en la clínica, y el contenido tiene que traer la lista de etapas', async () => {
    assert.ok((await nueva(asistenteA, CLINICA_A, { nombre: '  ' })).status >= 400)
    await nueva(asistenteA, CLINICA_A, { nombre: `Repetida ${sufijo}` })
    assert.ok((await nueva(asistenteA, CLINICA_A, { nombre: `Repetida ${sufijo}` })).status >= 400, 'mismo nombre')
    assert.equal((await nueva(B.token, B.clinicaId, { nombre: `Repetida ${sufijo}` })).status, 201, 'otra clínica sí puede usar ese nombre')
    for (const malo of [{ contenido: {} }, { contenido: { etapas: 'x' } }, { contenido: [] }, { contenido: null }]) {
      assert.ok((await nueva(asistenteA, CLINICA_A, malo)).status >= 400, JSON.stringify(malo))
    }
  })

  it('una clínica no ve ni toca las plantillas de otra, ni se las apropia', async () => {
    const deB = (await nueva(B.token, B.clinicaId)).cuerpo[0]
    assert.equal(filasDe(await api('GET', `/rest/v1/plantillas?id=eq.${deB.id}`, { token: asistenteA })).length, 0)
    assert.equal(filasDe(await api('GET', '/rest/v1/plantillas?select=id')).length, 0, 'sin sesión no se ve')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/plantillas?id=eq.${deB.id}`, { token: asistenteA, cuerpo: { nombre: 'Hackeada' } })).length, 0)
    assert.ok((await nueva(asistenteA, B.clinicaId)).status >= 400, 'crear dentro de la clínica ajena')
    const mudar = await api('PATCH', `/rest/v1/plantillas?id=eq.${deB.id}`, { token: B.token, cuerpo: { clinica_id: CLINICA_A } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0)
  })

  it('quitar una plantilla la marca con borrado_en (no se borra de verdad) y libera su nombre; renombrar queda en la bitácora', async () => {
    const p = (await nueva(asistenteA, CLINICA_A, { nombre: `Para quitar ${sufijo}` })).cuerpo[0]
    const del = await api('DELETE', `/rest/v1/plantillas?id=eq.${p.id}`, { token: asistenteA })
    assert.ok(del.status >= 400 || filasDe(del).length === 0, 'la app no borra')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/plantillas?id=eq.${p.id}`, { token: asistenteA, cuerpo: { borrado_en: new Date().toISOString() } })).length, 1)
    assert.notEqual(sql(`select borrado_en from public.plantillas where id = ${lit(p.id)}`), '')
    assert.equal((await nueva(asistenteA, CLINICA_A, { nombre: `Para quitar ${sufijo}` })).status, 201, 'el nombre quedó libre')
    const q = (await nueva(asistenteA, CLINICA_A)).cuerpo[0]
    await api('PATCH', `/rest/v1/plantillas?id=eq.${q.id}`, { token: asistenteA, cuerpo: { nombre: `Renombrada ${sufijo}` } })
    const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.plantillas&fila_id=eq.${q.id}&accion=eq.update`, { token: asistenteA }))
    assert.equal(filas.length, 1)
    assert.equal(filas[0].despues.nombre, `Renombrada ${sufijo}`)
  })
})
