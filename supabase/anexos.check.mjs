#!/usr/bin/env node
// Anexos editables (Bloque E, migración 0021). Por qué importan: el consentimiento y las opciones de pago salen firmados por el paciente. Si la asistente pudiera
// reescribirlos llamando a la API, o si una edición cambiara un presupuesto ya enviado, la clínica respondería por un texto que el doctor no aprobó.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()
const fabrica = (f) => readFileSync(new URL(`../src/contenido/${f}`, import.meta.url), 'utf8')
const FABRICA = { 'consentimiento-ortodoncia': fabrica('consentimiento-ortodoncia.md'), 'opciones-pago': fabrica('opciones-pago.md') }
const patchAnexo = (token, id, cuerpo) => api('PATCH', `/rest/v1/anexos?id=eq.${id}`, { token, cuerpo })
const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
const delClinica = (clinica, clave) => sql(`select id from public.anexos where clinica_id = ${lit(clinica)} and clave = ${lit(clave)}`)
const texto = (id) => sql(`select texto from public.anexos where id = ${lit(id)}`)

describe('anexos: de fábrica en cada clínica, editables solo por el doctor', () => {
  let doctor, asistente, B
  before(async () => {
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica('doctor')
  })

  it('una clínica recién creada trae los dos anexos de siempre con el texto idéntico a los .md (nadie tiene que recargarlos); es la misma función que la migración corrió en las clínicas que ya existían (los otros cinco los prueba textos_y_documentos.check.mjs)', () => {
    for (const clinica of [B.clinicaId]) {
      for (const [clave, md] of Object.entries(FABRICA)) {
        const fila = sql(`select texto from public.anexos where clinica_id = ${lit(clinica)} and clave = ${lit(clave)} and borrado_en is null`)
        assert.equal(fila, md.trimEnd(), `${clave} de ${clinica} no es idéntico al archivo`) // psql -At recorta el salto final
      }
    }
  })

  it('el orden del documento es el de siempre: primero el consentimiento y después las opciones de pago, y los cinco de la biblioteca (0030) detrás', () => {
    const claves = sql(`select clave from public.anexos where clinica_id = ${lit(B.clinicaId)} order by creado_en`).split('\n')
    assert.deepEqual(claves, ['consentimiento-ortodoncia', 'opciones-pago', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento'])
  })

  it('la asistente ve los anexos pero la base le rechaza editarlos, sumar uno o archivarlo (no basta con ocultar los botones)', async () => {
    const id = delClinica(CLINICA_A, 'consentimiento-ortodoncia')
    assert.equal(filasDe(await api('GET', '/rest/v1/anexos?select=id&borrado_en=is.null', { token: asistente })).length >= 2, true, 'la asistente sí los lee')
    const antes = texto(id)
    assert.ok(rechazado(await patchAnexo(asistente, id, { texto: 'Texto de la asistente' })))
    assert.ok(rechazado(await patchAnexo(asistente, id, { borrado_en: new Date().toISOString() })))
    const nuevo = await api('POST', '/rest/v1/anexos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, titulo: 'De la asistente', texto: 'x' } })
    assert.ok(nuevo.status >= 400, `debió rechazarse, dio ${nuevo.status}`)
    assert.equal(texto(id), antes)
    assert.equal(sql(`select count(*) from public.anexos where titulo = 'De la asistente'`), '0')
  })

  it('el doctor edita (quita el aviso de borrador), suma un anexo propio, vuelve al texto de fábrica y archiva; todo queda en la bitácora', async () => {
    const id = delClinica(CLINICA_A, 'consentimiento-ortodoncia')
    const sinAviso = FABRICA['consentimiento-ortodoncia'].split('\n').filter((l) => !l.startsWith('> **BORRADOR')).join('\n')
    assert.notEqual(sinAviso, FABRICA['consentimiento-ortodoncia'])
    assert.equal(filasDe(await patchAnexo(doctor, id, { texto: sinAviso })).length, 1)
    assert.ok(!texto(id).includes('BORRADOR, FALTA'))

    // volver al texto de fábrica: es poner de nuevo el texto del archivo (lo que hace el botón)
    assert.equal(filasDe(await patchAnexo(doctor, id, { texto: FABRICA['consentimiento-ortodoncia'] })).length, 1)
    assert.equal(texto(id), FABRICA['consentimiento-ortodoncia'].trimEnd())

    const titulo = `Cuidados con brackets ${guid().slice(0, 6)}`
    const propio = await api('POST', '/rest/v1/anexos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, titulo, texto: 'No muerda cosas duras.' } })
    assert.equal(propio.status, 201, JSON.stringify(propio.cuerpo))
    assert.equal(propio.cuerpo[0].clave, null, 'un anexo propio no tiene clave')
    assert.equal(filasDe(await patchAnexo(B.token, propio.cuerpo[0].id, { borrado_en: new Date().toISOString() })).length, 1, 'archivar es borrado suave')
    assert.equal(sql(`select count(*) from public.anexos where id = ${lit(propio.cuerpo[0].id)}`), '1', 'archivado no es borrado: la fila sigue')
    assert.ok(Number(sql(`select count(*) from public.bitacora where tabla = 'anexos' and fila_id = ${lit(id)} and accion = 'update'`)) >= 2, 'la bitácora dice qué cambió')
  })

  it('un DELETE directo en la base no borra de verdad (borrado suave), como en las demás tablas', () => {
    const id = delClinica(B.clinicaId, 'opciones-pago')
    sql(`delete from public.anexos where id = ${lit(id)}`)
    assert.equal(sql(`select (borrado_en is not null)::text from public.anexos where id = ${lit(id)}`), 'true')
  })

  it('dos anexos activos no llevan el mismo nombre (confundiría al elegirlos en el plan), pero un nombre archivado se puede volver a usar', async () => {
    const titulo = `Garantía ${guid().slice(0, 6)}`
    const crear = (t) => api('POST', '/rest/v1/anexos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, titulo: t, texto: 'x' } })
    const a = await crear(titulo)
    assert.equal(a.status, 201)
    assert.equal((await crear(titulo.toUpperCase())).status, 409, 'mayúsculas distintas siguen siendo el mismo nombre')
    await patchAnexo(B.token, a.cuerpo[0].id, { borrado_en: new Date().toISOString() })
    assert.equal((await crear(titulo)).status, 201)
  })

  it('un anexo vacío o de otra clínica no entra: ni sin texto, ni con la clínica de otro', async () => {
    assert.ok((await api('POST', '/rest/v1/anexos', { token: doctor, cuerpo: { clinica_id: CLINICA_A, titulo: 'Vacío', texto: '   ' } })).status >= 400)
    assert.ok((await api('POST', '/rest/v1/anexos', { token: doctor, cuerpo: { clinica_id: B.clinicaId, titulo: 'Ajeno', texto: 'x' } })).status >= 400)
    assert.ok(rechazado(await patchAnexo(doctor, delClinica(B.clinicaId, 'consentimiento-ortodoncia'), { texto: 'Hackeado' })), 'el doctor de A no toca los de B')
    assert.ok(!texto(delClinica(B.clinicaId, 'consentimiento-ortodoncia')).includes('Hackeado'))
    assert.equal(filasDe(await api('GET', `/rest/v1/anexos?clinica_id=eq.${B.clinicaId}`, { token: doctor })).length, 0, 'tampoco los lee')
  })

  it('editar un anexo no toca los planes: uno enviado conserva su PDF y uno aprobado sigue aprobado (el doctor que edita es quien aprueba)', async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    const crear = async () => (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
    const aprobar = async (plan) => assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    const enviado = await crear()
    await aprobar(enviado)
    const numero = (await api('POST', '/rest/v1/rpc/reservar_numero', { token: asistente, cuerpo: { plan: enviado.id } })).cuerpo
    const ruta = `${CLINICA_A}/presupuestos/${enviado.id}/v1.pdf`
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${enviado.id}`, { token: asistente, cuerpo: { estado: 'enviado', numero, token: randomBytes(32).toString('base64url'), pdf_path: ruta } })).length, 1)
    const aprobado = await crear()
    await aprobar(aprobado)

    const id = delClinica(CLINICA_A, 'opciones-pago')
    assert.equal(filasDe(await patchAnexo(doctor, id, { texto: texto(id) + '\n\n### Garantía\n- texto: Prueba.' })).length, 1)
    assert.equal(sql(`select estado || '|' || pdf_path from public.planes where id = ${lit(enviado.id)}`), `enviado|${ruta}`)
    assert.equal(sql(`select estado from public.planes where id = ${lit(aprobado.id)}`), 'aprobado')
    await patchAnexo(doctor, id, { texto: FABRICA['opciones-pago'] })
  })
})
