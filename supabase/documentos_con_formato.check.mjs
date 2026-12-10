#!/usr/bin/env node
// Documentos con formato (migración 0039). Por qué importan: un documento de fábrica archivado desaparece de los planes sin que nadie lo note (regla: los de fábrica
// no se eliminan), y el JSON del editor pesa el doble que el markdown de antes: con el tope viejo, un consentimiento largo no se podría guardar.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const patchAnexo = (token, id, cuerpo) => api('PATCH', `/rest/v1/anexos?id=eq.${id}`, { token, cuerpo })
const delClinica = (clinica, clave) => sql(`select id from public.anexos where clinica_id = ${lit(clinica)} and clave = ${lit(clave)} and borrado_en is null`)
const guid = () => crypto.randomUUID()
/** Un documento del editor con tanto texto como haga falta. */
const documento = (letras) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(letras) }] }] })

describe('documentos con formato: el JSON del editor cabe y los de fábrica no se eliminan', () => {
  let doctor, B
  before(async () => {
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica('doctor')
  })

  it('regla: un documento de fábrica no se puede eliminar (archivar), ni siquiera el doctor llamando a la API; sigue activo', async () => {
    const id = delClinica(B.clinicaId, 'garantias')
    const r = await patchAnexo(B.token, id, { borrado_en: new Date().toISOString() })
    assert.ok(r.status >= 400, `debió rechazarse, dio ${r.status}`)
    assert.match(JSON.stringify(r.cuerpo), /no se puede eliminar/)
    assert.equal(sql(`select (borrado_en is null)::text from public.anexos where id = ${lit(id)}`), 'true')
  })

  it('el candado no se salta cambiando la clave: quitarle la clave a un documento de fábrica se rechaza, y ponerle una a uno propio también; sigue activo y con su clave', async () => {
    const id = delClinica(B.clinicaId, 'garantias')
    const r = await patchAnexo(B.token, id, { clave: null })
    assert.ok(r.status >= 400, `debió rechazarse, dio ${r.status}`)
    assert.match(JSON.stringify(r.cuerpo), /clave de un documento no se cambia/)
    const propio = await api('POST', '/rest/v1/anexos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, titulo: `Propio ${guid().slice(0, 6)}`, texto: documento(10) } })
    assert.ok((await patchAnexo(B.token, propio.cuerpo[0].id, { clave: 'garantias' })).status >= 400, 'tampoco se le pone una clave')
    assert.equal(sql(`select clave || '|' || (borrado_en is null)::text from public.anexos where id = ${lit(id)}`), 'garantias|true')
  })

  it('un documento propio sí se elimina y se reactiva, y uno de fábrica que ya estaba archivado se puede reactivar (no queda atrapado)', async () => {
    const creado = await api('POST', '/rest/v1/anexos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, titulo: `Propio ${guid().slice(0, 6)}`, texto: documento(10) } })
    assert.equal(creado.status, 201, JSON.stringify(creado.cuerpo))
    const id = creado.cuerpo[0].id
    assert.equal(filasDe(await patchAnexo(B.token, id, { borrado_en: new Date().toISOString() })).length, 1)
    assert.equal(filasDe(await patchAnexo(B.token, id, { borrado_en: null })).length, 1)
    // un archivado de antes (como lo dejaría el administrador): reactivarlo sí se puede
    const fabrica = delClinica(B.clinicaId, 'programa-mantenimiento')
    sql(`update public.anexos set borrado_en = now() where id = ${lit(fabrica)}`)
    assert.equal(filasDe(await patchAnexo(B.token, fabrica, { borrado_en: null })).length, 1)
  })

  it('el JSON del editor se guarda y vuelve idéntico; el tope es de 200.000 caracteres y no más', async () => {
    const id = delClinica(B.clinicaId, 'aviso-informativo')
    const original = sql(`select texto from public.anexos where id = ${lit(id)}`)
    const largo = documento(120_000) // más del doble del tope viejo (50.000)
    assert.equal(filasDe(await patchAnexo(B.token, id, { texto: largo })).length, 1)
    assert.equal(sql(`select texto from public.anexos where id = ${lit(id)}`), largo)
    const demasiado = documento(200_001)
    assert.ok((await patchAnexo(B.token, id, { texto: demasiado })).status >= 400, 'más del tope nuevo se rechaza')
    assert.equal(sql(`select length(texto)::text from public.anexos where id = ${lit(id)}`), String(largo.length), 'lo guardado antes no cambió')
    assert.equal(filasDe(await patchAnexo(B.token, id, { texto: original })).length, 1)
  })

  it('un documento sin texto sigue sin entrar (la base lo exige igual que la pantalla)', async () => {
    assert.ok((await api('POST', '/rest/v1/anexos', { token: doctor, cuerpo: { clinica_id: CLINICA_A, titulo: `Vacío ${guid().slice(0, 6)}`, texto: '   ' } })).status >= 400)
  })
})
