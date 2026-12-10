#!/usr/bin/env node
// Pruebas de pacientes (Bloque 1). Por qué importan: son datos de salud (Ley 8968): cada clínica ve solo los suyos, nada se borra de
// verdad y la bitácora dice quién tocó la ficha (incluido marcar el consentimiento firmado).
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('pacientes: datos de salud, separados por clínica y con rastro', () => {
  let asistenteA, B

  before(async () => {
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  const nuevo = (clinica_id, extra = {}) => ({ clinica_id, nombre: `Paciente ${guid().slice(0, 6)}`, ...extra })

  it('una clínica ve sus pacientes y no los de otra; sin sesión no se ve ninguno', async () => {
    const mio = await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId, { cedula: '1-1111-1111', encargado_nombre: 'Laura Rojas' }) })
    assert.equal(mio.status, 201)
    const ajeno = await api('POST', '/rest/v1/pacientes', { token: asistenteA, cuerpo: nuevo(CLINICA_A) })
    assert.equal(ajeno.status, 201)
    const deB = filasDe(await api('GET', '/rest/v1/pacientes?select=id,clinica_id', { token: B.token }))
    assert.ok(deB.length >= 1 && deB.every((p) => p.clinica_id === B.clinicaId))
    const deA = filasDe(await api('GET', '/rest/v1/pacientes?select=id,clinica_id', { token: asistenteA }))
    assert.ok(deA.every((p) => p.clinica_id === CLINICA_A))
    assert.ok(!deA.some((p) => p.id === mio.cuerpo[0].id))
    assert.equal(filasDe(await api('GET', '/rest/v1/pacientes?select=id')).length, 0)
  })

  it('un usuario de A no crea, cambia ni se lleva pacientes de B', async () => {
    const p = (await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId) })).cuerpo[0]
    const crear = await api('POST', '/rest/v1/pacientes', { token: asistenteA, cuerpo: nuevo(B.clinicaId) })
    assert.ok(crear.status >= 400)
    const cambio = await api('PATCH', `/rest/v1/pacientes?id=eq.${p.id}`, { token: asistenteA, cuerpo: { nombre: 'Hackeado' } })
    assert.equal(filasDe(cambio).length, 0)
    const mudar = await api('PATCH', `/rest/v1/pacientes?id=eq.${p.id}`, { token: B.token, cuerpo: { clinica_id: CLINICA_A } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0)
    assert.equal(sql(`select nombre from public.pacientes where id = ${lit(p.id)}`), p.nombre)
  })

  it('el nombre es obligatorio y el paciente no se borra de verdad', async () => {
    assert.ok((await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: { clinica_id: B.clinicaId, nombre: '  ' } })).status >= 400)
    const p = (await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId) })).cuerpo[0]
    const del = await api('DELETE', `/rest/v1/pacientes?id=eq.${p.id}`, { token: B.token })
    assert.ok(del.status >= 400 || filasDe(del).length === 0)
    sql(`delete from public.pacientes where id = ${lit(p.id)}`)
    assert.notEqual(sql(`select borrado_en from public.pacientes where id = ${lit(p.id)}`), '')
  })

  it('el consentimiento firmado solo puede apuntar a un archivo de la carpeta de la propia clínica', async () => {
    const p = (await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId) })).cuerpo[0]
    const cambiar = (ruta) => api('PATCH', `/rest/v1/pacientes?id=eq.${p.id}`, { token: B.token, cuerpo: { consentimiento_archivo: ruta } })
    assert.ok((await cambiar(`${CLINICA_A}/consentimientos/ajeno.png`)).status >= 400)
    assert.ok((await cambiar('suelto.png')).status >= 400)
    assert.equal(filasDe(await cambiar(`${B.clinicaId}/consentimientos/${p.id}.png`)).length, 1)
    assert.equal(filasDe(await cambiar(null)).length, 1)
    const nuevoAjeno = await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId, { consentimiento_archivo: `${CLINICA_A}/x.png` }) })
    assert.ok(nuevoAjeno.status >= 400)
  })

  it('cada cambio a un paciente (incluido marcar el consentimiento firmado) queda en la bitácora con quién lo hizo', async () => {
    const p = (await api('POST', '/rest/v1/pacientes', { token: B.token, cuerpo: nuevo(B.clinicaId) })).cuerpo[0]
    const firmado = '2026-11-02T18:00:00.000Z'
    const r = await api('PATCH', `/rest/v1/pacientes?id=eq.${p.id}`, { token: B.token, cuerpo: { consentimiento_firmado_en: firmado, consentimiento_archivo: `${B.clinicaId}/consentimientos/${p.id}.png`, telefono: '8888-0000' } })
    assert.equal(filasDe(r).length, 1)
    const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.pacientes&fila_id=eq.${p.id}&order=id`, { token: B.token }))
    assert.deepEqual(filas.map((f) => f.accion), ['insert', 'update'])
    assert.equal(filas[1].antes.consentimiento_firmado_en, null)
    assert.ok(filas[1].despues.consentimiento_firmado_en)
    assert.equal(filas[1].user_id, B.userId)
  })
})

describe('notas del paciente: internas, de la clínica y con tope', () => {
  let asistente, doctor
  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })
  const crear = async (token = asistente) => (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
  const notas = (token, id, valor) => api('PATCH', `/rest/v1/pacientes?id=eq.${id}`, { token, cuerpo: { notas: valor } })

  it('el doctor y la asistente escriben las notas de la ficha, y se pueden borrar (vacío = null)', async () => {
    const p = await crear()
    assert.equal(filasDe(await notas(asistente, p.id, 'Prefiere citas por la tarde')).length, 1)
    assert.equal(filasDe(await notas(doctor, p.id, 'Alérgica al látex'))[0].notas, 'Alérgica al látex')
    assert.equal(filasDe(await notas(asistente, p.id, null))[0].notas, null)
  })

  it('el tope de 2000 letras lo pone la base: 2000 pasa, 2001 no (si la pantalla fallara, la ficha no crecería sin límite)', async () => {
    const p = await crear()
    assert.equal(filasDe(await notas(asistente, p.id, 'ñ'.repeat(2000))).length, 1)
    assert.ok((await notas(asistente, p.id, 'ñ'.repeat(2001))).status >= 400)
    assert.equal(sql(`select char_length(notas) from public.pacientes where id = ${lit(p.id)}`), '2000')
  })

  it('las notas son internas: ni el documento, ni el correo, ni el enlace del paciente las leen (solo la ficha y la base las tocan)', () => {
    const raiz = fileURLToPath(new URL('..', import.meta.url))
    const archivos = (dir) => readdirSync(dir).flatMap((n) => {
      const ruta = join(dir, n)
      return statSync(ruta).isDirectory() ? (n === 'node_modules' ? [] : archivos(ruta)) : [ruta]
    })
    const lectores = [...archivos(join(raiz, 'supabase/functions')), ...archivos(join(raiz, 'src/documento')), ...archivos(join(raiz, 'worker')), join(raiz, 'src/pages/plan/Enviar.tsx'), join(raiz, 'src/pages/pacientes/Consentimiento.tsx')]
      .filter((f) => /\.(ts|tsx|js)$/.test(f))
    assert.ok(lectores.length > 5, 'la prueba no encontró los archivos a vigilar')
    for (const f of lectores) {
      const t = readFileSync(f, 'utf8')
      assert.ok(!/pacientes?\??\.notas\b/.test(t), `${f} lee las notas del paciente`)
      assert.ok(!/pacientes\([^)]*\bnotas\b/.test(t), `${f} pide las notas en la consulta del plan`)
      assert.ok(!/from\('pacientes'\)\.select\('\*'\)/.test(t), `${f} pide todas las columnas del paciente (traería las notas)`)
    }
  })
})

describe('archivar pacientes: ocultar, nunca borrar, y solo el doctor', () => {
  let asistente, doctor
  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })
  const crear = async () => (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
  const marcar = (token, id, valor) => api('PATCH', `/rest/v1/pacientes?id=eq.${id}`, { token, cuerpo: { archivado_en: valor } })
  const archivado = (id) => sql(`select archivado_en is not null from public.pacientes where id = ${lit(id)}`) === 't'
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const planDe = (token, paciente_id) => api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: CLINICA_A, paciente_id } })

  it('solo el doctor archiva o reactiva: la asistente recibe el motivo y la base queda igual (también al crear uno ya archivado)', async () => {
    const p = await crear()
    const r = await marcar(asistente, p.id, new Date().toISOString())
    assert.ok(r.status >= 400)
    assert.match(JSON.stringify(r.cuerpo), /Solo un doctor puede archivar/)
    assert.equal(archivado(p.id), false)
    assert.ok((await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: 'Nacido archivado', archivado_en: new Date().toISOString() } })).status >= 400)
    assert.equal(filasDe(await marcar(doctor, p.id, new Date().toISOString())).length, 1)
    assert.ok(rechazado(await marcar(asistente, p.id, null)), 'la asistente tampoco reactiva')
    assert.equal(archivado(p.id), true)
    assert.equal(filasDe(await marcar(doctor, p.id, null)).length, 1)
    assert.equal(archivado(p.id), false)
  })

  it('archivar no borra: la fila sigue (borrado_en vacío), y la bitácora dice quién archivó y quién reactivó', async () => {
    const p = await crear()
    await marcar(doctor, p.id, new Date().toISOString())
    await marcar(doctor, p.id, null)
    assert.equal(sql(`select borrado_en is null from public.pacientes where id = ${lit(p.id)}`), 't')
    const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.pacientes&fila_id=eq.${p.id}&order=id`, { token: doctor }))
    assert.deepEqual(filas.map((f) => f.accion), ['insert', 'update', 'update'])
    assert.ok(filas[1].despues.archivado_en && filas[2].despues.archivado_en === null)
  })

  it('a un paciente archivado no se le crea un plan, ni se le pasa uno que ya existía; reactivado, vuelve a poder', async () => {
    const p = await crear()
    const otro = await crear()
    const existente = (await planDe(asistente, otro.id)).cuerpo[0]
    await marcar(doctor, p.id, new Date().toISOString())
    const nuevo = await planDe(asistente, p.id)
    assert.ok(nuevo.status >= 400)
    assert.match(JSON.stringify(nuevo.cuerpo), /archivado/)
    assert.ok(rechazado(await api('PATCH', `/rest/v1/planes?id=eq.${existente.id}`, { token: asistente, cuerpo: { paciente_id: p.id } })), 'cambiarle el paciente a un plan existente tampoco')
    assert.equal(sql(`select paciente_id from public.planes where id = ${lit(existente.id)}`), otro.id)
    await marcar(doctor, p.id, null)
    assert.equal((await planDe(asistente, p.id)).status, 201)
  })

  it('los planes que ya tenía no se tocan: siguen en la lista, se editan igual y se pueden archivar como siempre', async () => {
    const p = await crear()
    const plan = (await planDe(asistente, p.id)).cuerpo[0]
    await marcar(doctor, p.id, new Date().toISOString())
    const lista = filasDe(await api('GET', `/rest/v1/planes?paciente_id=eq.${p.id}&borrado_en=is.null&select=id,estado,pacientes(nombre,archivado_en)`, { token: asistente }))
    assert.equal(lista.length, 1)
    assert.equal(lista[0].pacientes.nombre, p.nombre, 'la lista de planes sigue mostrando el nombre del paciente archivado')
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: asistente, cuerpo: { nombre: 'Sigue editable' } })).length, 1)
  })

  it('un plan enviado de un paciente archivado conserva su estado y no admite una versión nueva hasta reactivarlo (la versión es un plan nuevo)', async () => {
    const p = await crear()
    const plan = (await planDe(asistente, p.id)).cuerpo[0]
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: asistente, cuerpo: { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() } })).length, 1)
    await marcar(doctor, p.id, new Date().toISOString())
    assert.equal(sql(`select estado from public.planes where id = ${lit(plan.id)}`), 'enviado')
    const v2 = await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })
    assert.ok(v2.status >= 400)
    assert.match(JSON.stringify(v2.cuerpo), /archivado/)
    await marcar(doctor, p.id, null)
    assert.equal(typeof (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo, 'string')
  })

  it('el archivo no cruza de clínica: el doctor de otra clínica no archiva a un paciente ajeno', async () => {
    const B = await nuevaClinica()
    const p = await crear()
    assert.ok(rechazado(await marcar(B.token, p.id, new Date().toISOString())))
    assert.equal(archivado(p.id), false)
  })
})

// eliminar además de archivar, como el sistema de referencia. Por qué estas reglas: un plan enviado o aceptado tiene el enlace activo del paciente y es parte del
// expediente clínico, que hay que conservar; por eso solo se elimina un paciente sin planes enviados (si tiene, se archiva). Y "eliminar" oculta, no borra: si la clínica
// se equivoca, el administrador lo recupera desde la base.
describe('eliminar pacientes: solo el doctor, solo sin planes enviados, y recuperable', () => {
  let asistente, doctor
  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })
  const crear = async () => (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
  const eliminar = (token, id, valor = new Date().toISOString()) => api('PATCH', `/rest/v1/pacientes?id=eq.${id}`, { token, cuerpo: { borrado_en: valor } })
  const borrado = (tabla, id) => sql(`select borrado_en is not null from public.${tabla} where id = ${lit(id)}`) === 't'
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const planDe = async (paciente_id) => (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id } })).cuerpo[0]
  const enviar = async (plan) => {
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: asistente, cuerpo: { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() } })).length, 1)
  }

  it('la asistente no elimina: recibe el motivo y el paciente sigue', async () => {
    const p = await crear()
    const r = await eliminar(asistente, p.id)
    assert.ok(r.status >= 400)
    assert.match(JSON.stringify(r.cuerpo), /Solo un doctor puede eliminar/)
    assert.equal(borrado('pacientes', p.id), false)
  })

  it('el doctor elimina a un paciente sin planes: deja de verse en la app pero la fila sigue en la base (recuperable) y la bitácora dice quién', async () => {
    const p = await crear()
    assert.equal(filasDe(await eliminar(doctor, p.id)).length, 1)
    assert.equal(filasDe(await api('GET', `/rest/v1/pacientes?id=eq.${p.id}&borrado_en=is.null&select=id`, { token: doctor })).length, 0)
    assert.equal(sql(`select count(*) from public.pacientes where id = ${lit(p.id)}`), '1')
    const ultima = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.pacientes&fila_id=eq.${p.id}&order=id.desc&limit=1`, { token: doctor }))[0]
    assert.ok(ultima.despues.borrado_en)
  })

  it('sus borradores (también uno aprobado sin enviar) se eliminan con él; los de otro paciente no se tocan', async () => {
    const p = await crear()
    const otro = await crear()
    const borrador = await planDe(p.id)
    const aprobado = await planDe(p.id)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${aprobado.id}`, { token: doctor, cuerpo: { estado: 'aprobado' } })).length, 1)
    const ajeno = await planDe(otro.id)
    assert.equal(filasDe(await eliminar(doctor, p.id)).length, 1)
    assert.equal(borrado('planes', borrador.id), true)
    assert.equal(borrado('planes', aprobado.id), true)
    assert.equal(borrado('planes', ajeno.id), false)
  })

  it('con un plan enviado no se elimina: el doctor recibe "archívelo" y no cambia nada (ni el paciente ni sus planes)', async () => {
    const p = await crear()
    const enviado = await planDe(p.id)
    const borrador = await planDe(p.id)
    await enviar(enviado)
    const r = await eliminar(doctor, p.id)
    assert.ok(r.status >= 400)
    assert.match(JSON.stringify(r.cuerpo), /planes enviados.*[Aa]rch/)
    assert.equal(borrado('pacientes', p.id), false)
    assert.equal(borrado('planes', borrador.id), false)
    assert.equal(sql(`select estado from public.planes where id = ${lit(enviado.id)}`), 'enviado')
  })

  it('tampoco si el plan enviado ya se archivó (sigue siendo parte del expediente), ni si fue aceptado', async () => {
    const p = await crear()
    const plan = await planDe(p.id)
    await enviar(plan)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { estado: 'aceptado', aceptado_en: new Date().toISOString() } })).length, 1)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { token: doctor, cuerpo: { borrado_en: new Date().toISOString() } })).length, 1)
    assert.ok((await eliminar(doctor, p.id)).status >= 400)
    assert.equal(borrado('pacientes', p.id), false)
  })

  it('desde la app no se recupera (sin papelera): quitar la marca con sesión se rechaza; sin sesión (el administrador en la base) sí', async () => {
    const p = await crear()
    await eliminar(doctor, p.id)
    const r = await eliminar(doctor, p.id, null)
    assert.ok(rechazado(r))
    assert.equal(borrado('pacientes', p.id), true)
    sql(`update public.pacientes set borrado_en = null where id = ${lit(p.id)}`)
    assert.equal(borrado('pacientes', p.id), false)
  })

  it('el doctor de otra clínica no elimina a un paciente ajeno', async () => {
    const B = await nuevaClinica()
    const p = await crear()
    assert.ok(rechazado(await eliminar(B.token, p.id)))
    assert.equal(borrado('pacientes', p.id), false)
  })
})
