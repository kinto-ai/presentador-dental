#!/usr/bin/env node
// Tanda 9 (migración 0032): interruptores, color y página de fotos del documento. Por qué importa: (1) lo que cambia el documento que firma el paciente tiene que deshacer la aprobación
// (el doctor aprueba lo que se envía) y, ya enviado, quedar bloqueado: así el PDF enviado nunca es distinto del aprobado; (2) las fotos son datos de salud: solo los miembros de la clínica
// dueña del plan las leen o las suben, y nadie sin sesión; (3) la app publicada antes de esta migración (1.3.0) sigue insertando y leyendo sin conocer lo nuevo; (4) versionar un plan no pierde nada.
// Corre contra Supabase LOCAL (Docker): cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, CLAVE_SEMILLA, API, ANON, sql, lit, api, filasDe, entrar, camposDeEnvio, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('documento: interruptores, color y fotos del paciente', () => {
  let asistente, doctor, otra
  const patch = (token, tabla, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const leer = async (tabla, id) => filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}`, { token: doctor }))[0]
  const nuevoPlan = async (token = asistente, clinica = CLINICA_A) => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: clinica, nombre: `REA tanda 9 ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: clinica, paciente_id: pac.id } })).cuerpo[0]
  }
  const rutaFoto = (plan, clinica = CLINICA_A, ext = 'jpg') => `${clinica}/${plan.id}/${guid()}.${ext}`
  const foto = (token, plan, casilla, extra = {}) => api('POST', '/rest/v1/plan_fotos', { token, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, casilla, ruta: rutaFoto(plan), ...extra } })
  const aprobar = async (plan) => assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })).length, 1)
  const enviar = async (plan) => {
    await aprobar(plan)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
  }
  const subir = (token, destino, tipo = 'image/jpeg', cuerpo = Buffer.from([0xff, 0xd8, 0xff, 0xd9])) =>
    fetch(`${API}/storage/v1/object/fotos-pacientes/${destino}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': tipo }, body: cuerpo })
  const bajar = (token, destino) => fetch(`${API}/storage/v1/object/authenticated/fotos-pacientes/${destino}`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } })

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    otra = await nuevaClinica('doctor')
  })

  it('la app anterior (1.3.0) sigue insertando y leyendo sin conocer lo nuevo: el plan nace con todo prendido, sin color propio y sin fotos', async () => {
    const plan = await nuevoPlan()
    assert.deepEqual(plan.reporte, {})
    assert.equal(plan.color_documento, null)
    assert.equal(plan.fotos_formato, null)
    assert.equal(plan.fotos_titulo, null)
  })

  it('el reporte es un objeto chico; el color es #RRGGBB; el formato es uno de los cuatro; el título no queda en blanco ni pasa de 60', async () => {
    const plan = await nuevoPlan()
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { reporte: { precios: false, rueda: true } }))[0].reporte.precios, false)
    for (const mal of [[1, 2], 'texto', 5, { x: 'y'.repeat(2500) }]) assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { reporte: mal })), JSON.stringify(mal).slice(0, 30))
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { color_documento: '#1d5bbf' }))[0].color_documento, '#1d5bbf')
    for (const mal of ['#FFF', 'azul', '1D5BBF', '#1D5BB', '#1D5BBFF']) assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { color_documento: mal })), mal)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { color_documento: null })).length, 1, 'se puede volver al color de la clínica')
    for (const f of ['tres_columna', 'seis_dos_columnas', 'juego_clinico', 'diseno_sonrisa']) assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { fotos_formato: f })).length, 1, f)
    assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { fotos_formato: 'collage' })))
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { fotos_titulo: 'x'.repeat(60) })).length, 1)
    for (const mal of ['x'.repeat(61), '   ', '']) assert.ok(rechazado(await patch(asistente, 'planes', plan.id, { fotos_titulo: mal })), JSON.stringify(mal))
  })

  it('cambiar un interruptor, el color, el formato o el título de un plan APROBADO lo devuelve a borrador y sube la versión del contenido (el doctor aprueba lo que se envía)', async () => {
    for (const cambio of [{ reporte: { precios: false } }, { color_documento: '#6A3FA0' }, { fotos_formato: 'juego_clinico' }, { fotos_titulo: 'Fotos de inicio' }]) {
      const plan = await nuevoPlan()
      await aprobar(plan)
      const antes = await leer('planes', plan.id)
      assert.equal(antes.estado, 'aprobado')
      assert.equal(filasDe(await patch(asistente, 'planes', plan.id, cambio)).length, 1, JSON.stringify(cambio))
      const despues = await leer('planes', plan.id)
      assert.equal(despues.estado, 'borrador', `${JSON.stringify(cambio)} no devolvió el plan a borrador`)
      assert.equal(despues.aprobado_por, null)
      assert.equal(despues.contenido_version, antes.contenido_version + 1)
    }
  })

  it('un plan ya enviado no admite ningún cambio del reporte, del color ni de las fotos: el PDF que recibió el paciente no se puede dejar viejo sin que se cree una versión nueva', async () => {
    const plan = await nuevoPlan()
    await foto(asistente, plan, 0)
    await enviar(plan)
    for (const cambio of [{ reporte: { precios: false } }, { color_documento: '#6A3FA0' }, { fotos_formato: 'tres_columna' }, { fotos_titulo: 'Tarde' }]) {
      const r = await patch(asistente, 'planes', plan.id, cambio)
      assert.ok(rechazado(r), `se aceptó ${JSON.stringify(cambio)} en un plan enviado`)
      assert.match(JSON.stringify(r.cuerpo), /ya se envió|nueva versión/)
    }
    const f = filasDe(await api('GET', `/rest/v1/plan_fotos?plan_id=eq.${plan.id}`, { token: doctor }))[0]
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', f.id, { descripcion: 'tarde' })), 'editar una foto de un plan enviado')
    assert.ok((await foto(asistente, plan, 1)).status >= 400, 'sumar una foto a un plan enviado')
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', f.id, { borrado_en: new Date().toISOString() })), 'quitar una foto de un plan enviado')
  })

  it('una foto sumada, cambiada o quitada en un plan APROBADO lo devuelve a borrador y sube la versión (las fotos son contenido del documento)', async () => {
    // `antes` se lee justo antes del cambio que se prueba (ya con el plan aprobado y la foto puesta): así la versión solo sube si ese cambio la subió.
    for (const [nombre, hacer] of [
      ['sumar', async (plan) => { await aprobar(plan); const antes = await leer('planes', plan.id); return { antes, r: await foto(asistente, plan, 0) } }],
      ['cambiar la descripción', async (plan) => { const f = (await foto(asistente, plan, 0)).cuerpo[0]; await aprobar(plan); const antes = await leer('planes', plan.id); return { antes, r: await patch(asistente, 'plan_fotos', f.id, { descripcion: 'Antes' }) } }],
      ['quitar', async (plan) => { const f = (await foto(asistente, plan, 0)).cuerpo[0]; await aprobar(plan); const antes = await leer('planes', plan.id); return { antes, r: await patch(asistente, 'plan_fotos', f.id, { borrado_en: new Date().toISOString() }) } }],
    ]) {
      const plan = await nuevoPlan()
      const { antes, r } = await hacer(plan)
      assert.equal(antes.estado, 'aprobado', `${nombre}: el plan tenía que estar aprobado antes del cambio`)
      assert.ok(r.status < 300, `${nombre}: ${JSON.stringify(r.cuerpo)}`)
      const despues = await leer('planes', plan.id)
      assert.equal(despues.estado, 'borrador', `${nombre} no devolvió el plan a borrador`)
      assert.ok(despues.contenido_version > antes.contenido_version, `${nombre} no subió la versión`)
    }
  })

  it('las fotos: una por casilla (0 a 6), con una ruta que empieza por la clínica y termina en una imagen, y una descripción corta', async () => {
    const plan = await nuevoPlan()
    assert.equal((await foto(asistente, plan, 0)).status, 201)
    assert.ok((await foto(asistente, plan, 0)).status >= 400, 'dos fotos en la misma casilla')
    for (const mal of [-1, 7]) assert.ok((await foto(asistente, plan, mal)).status >= 400, `casilla ${mal}`)
    assert.equal((await foto(asistente, plan, 6)).status, 201)
    for (const ruta of ['x', `${CLINICA_A}/${plan.id}/${guid()}.gif`, `${CLINICA_A}/${plan.id}/${guid()}.pdf`, `${CLINICA_A}/../${plan.id}/${guid()}.jpg`, `${otra.clinicaId}/${plan.id}/${guid()}.jpg`]) {
      assert.ok((await foto(asistente, plan, 2, { ruta })).status >= 400, ruta)
    }
    assert.equal((await foto(asistente, plan, 2, { ruta: rutaFoto(plan, CLINICA_A, 'png'), descripcion: 'x'.repeat(80) })).status, 201)
    assert.ok((await foto(asistente, plan, 3, { descripcion: 'x'.repeat(81) })).status >= 400)
    // quitar una foto libera su casilla (el borrado es suave)
    const f = filasDe(await api('GET', `/rest/v1/plan_fotos?plan_id=eq.${plan.id}&casilla=eq.0`, { token: asistente }))[0]
    assert.equal(filasDe(await patch(asistente, 'plan_fotos', f.id, { borrado_en: new Date().toISOString() })).length, 1)
    assert.equal((await foto(asistente, plan, 0)).status, 201, 'la casilla quedó libre')
  })

  it('una foto no cambia de plan ni de clínica, y no apunta a un archivo de otra clínica: no se puede sacar una foto de un plan aprobado sin que vuelva a borrador', async () => {
    const plan = await nuevoPlan()
    const otroPlan = await nuevoPlan()
    const f = (await foto(asistente, plan, 0)).cuerpo[0]
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', f.id, { plan_id: otroPlan.id })), 'se movió una foto a otro plan')
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', f.id, { clinica_id: otra.clinicaId })), 'se cambió la clínica de una foto')
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', f.id, { ruta: rutaFoto(plan, otra.clinicaId) })), 'la ruta se pasó a la carpeta de otra clínica')
    assert.equal((await leer('plan_fotos', f.id)).plan_id, plan.id)
    // insertar en un plan propio apuntando a la carpeta de otra clínica
    assert.ok((await foto(asistente, plan, 1, { ruta: rutaFoto(plan, otra.clinicaId) })).status >= 400, 'archivo de otra clínica en un plan propio')
    // quitar (borrado suave) una foto de un plan aprobado lo devuelve a borrador; en uno enviado no se puede
    await aprobar(plan)
    const antes = await leer('planes', plan.id)
    assert.equal(filasDe(await patch(asistente, 'plan_fotos', f.id, { borrado_en: new Date().toISOString() })).length, 1)
    const despues = await leer('planes', plan.id)
    assert.equal(despues.estado, 'borrador')
    assert.ok(despues.contenido_version > antes.contenido_version)
    const cerrado = await nuevoPlan()
    const g = (await foto(asistente, cerrado, 0)).cuerpo[0]
    await enviar(cerrado)
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', g.id, { borrado_en: new Date().toISOString() })), 'se quitó una foto de un plan enviado')
    assert.ok(rechazado(await patch(asistente, 'plan_fotos', g.id, { plan_id: plan.id })), 'se sacó una foto de un plan enviado')
  })

  it('las fotos son de la clínica: otra clínica no las lee, no suma las suyas a un plan ajeno y nadie sin sesión las ve', async () => {
    const plan = await nuevoPlan()
    const f = (await foto(asistente, plan, 0)).cuerpo[0]
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_fotos?id=eq.${f.id}`, { token: otra.token })).length, 0, 'otra clínica leyó una foto ajena')
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_fotos?id=eq.${f.id}`, { token: ANON })).length, 0, 'sin sesión se vio una foto')
    assert.ok((await api('POST', '/rest/v1/plan_fotos', { token: otra.token, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, casilla: 1, ruta: rutaFoto(plan) } })).status >= 400, 'otra clínica sumó una foto a un plan ajeno')
    assert.ok((await api('POST', '/rest/v1/plan_fotos', { token: otra.token, cuerpo: { clinica_id: otra.clinicaId, plan_id: plan.id, casilla: 1, ruta: rutaFoto(plan, otra.clinicaId) } })).status >= 400, 'con su clínica pero el plan de otra')
    assert.ok(rechazado(await patch(otra.token, 'plan_fotos', f.id, { descripcion: 'ajena' })))
  })

  it('el almacén de fotos es PRIVADO, solo imágenes y de hasta 5 MB; los miembros de la clínica suben y leen; otra clínica y quien no tiene sesión, no; nadie borra ni reemplaza desde la app', async () => {
    assert.equal(sql(`select public from storage.buckets where id = 'fotos-pacientes'`), 'f')
    assert.equal(sql(`select file_size_limit from storage.buckets where id = 'fotos-pacientes'`), '5242880')
    assert.equal(sql(`select array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'fotos-pacientes'`), 'image/jpeg,image/png,image/webp')
    const plan = await nuevoPlan()
    const ruta = rutaFoto(plan)
    assert.equal((await subir(asistente, ruta)).status, 200, 'un miembro no pudo subir su foto')
    assert.equal((await bajar(asistente, ruta)).status, 200, 'un miembro no pudo leer su foto')
    assert.equal((await bajar(doctor, ruta)).status, 200)
    assert.ok((await bajar(otra.token, ruta)).status >= 400, 'otra clínica leyó la foto')
    assert.ok((await bajar(ANON, ruta)).status >= 400, 'sin sesión se leyó la foto')
    const publica = await fetch(`${API}/storage/v1/object/public/fotos-pacientes/${ruta}`)
    assert.ok(publica.status >= 400, 'la foto tiene dirección pública')
    assert.ok((await subir(otra.token, rutaFoto(plan))).status >= 400, 'otra clínica subió a la carpeta de la clínica A')
    assert.ok((await subir(ANON, rutaFoto(plan))).status >= 400, 'sin sesión se subió una foto')
    assert.ok((await subir(asistente, rutaFoto(plan), 'application/pdf')).status >= 400, 'un PDF en el almacén de fotos')
    assert.ok((await subir(asistente, rutaFoto(plan), 'image/jpeg', Buffer.alloc(5 * 1024 * 1024 + 1))).status >= 400, 'más de 5 MB')
    assert.ok((await subir(asistente, `no-es-una-clinica/${guid()}.jpg`)).status >= 400, 'carpeta que no es una clínica')
    const borrar = await fetch(`${API}/storage/v1/object/fotos-pacientes/${ruta}`, { method: 'DELETE', headers: { apikey: ANON, authorization: `Bearer ${asistente}` } })
    assert.equal((await bajar(asistente, ruta)).status, 200, `la foto se borró desde la app (${borrar.status})`)
  })

  it('crear una versión nueva copia los interruptores, el color, el formato, el título y las fotos (la función copia las columnas una por una)', async () => {
    const plan = await nuevoPlan()
    await patch(asistente, 'planes', plan.id, { reporte: { precios: false, fechas: false }, color_documento: '#6A3FA0', fotos_formato: 'diseno_sonrisa', fotos_titulo: 'Diseño' })
    const f0 = (await foto(asistente, plan, 0, { descripcion: 'Antes' })).cuerpo[0]
    await foto(asistente, plan, 3)
    const f3 = (await foto(asistente, plan, 1)).cuerpo[0]
    await patch(asistente, 'plan_fotos', f3.id, { borrado_en: new Date().toISOString() }) // una foto quitada no viaja
    await enviar(plan)
    const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
    assert.equal(typeof v2, 'string')
    const n = await leer('planes', v2)
    assert.deepEqual(n.reporte, { precios: false, fechas: false }, 'la versión 2 perdió los interruptores')
    assert.equal(n.color_documento, '#6A3FA0')
    assert.equal(n.fotos_formato, 'diseno_sonrisa')
    assert.equal(n.fotos_titulo, 'Diseño')
    const fotos = filasDe(await api('GET', `/rest/v1/plan_fotos?plan_id=eq.${v2}&borrado_en=is.null&order=casilla`, { token: asistente }))
    assert.deepEqual(fotos.map((f) => [f.casilla, f.descripcion]), [[0, 'Antes'], [3, null]], 'la versión 2 perdió las fotos (o copió una quitada)')
    assert.equal(fotos[0].ruta, f0.ruta, 'la copia apunta al mismo archivo privado')
    assert.equal(fotos[0].plan_id, v2)
    // y el plan de origen sigue intacto
    assert.equal(filasDe(await api('GET', `/rest/v1/plan_fotos?plan_id=eq.${plan.id}&borrado_en=is.null`, { token: asistente })).length, 2)
  })

  it('un plan que ya existía antes de la migración se ve igual: el valor por defecto es todo prendido (reporte vacío)', async () => {
    const plan = await nuevoPlan()
    sql(`update public.planes set reporte = '{}'::jsonb, color_documento = null, fotos_formato = null, fotos_titulo = null where id = ${lit(plan.id)}`)
    const p = await leer('planes', plan.id)
    assert.deepEqual([p.reporte, p.color_documento, p.fotos_formato, p.fotos_titulo], [{}, null, null, null])
  })
})
