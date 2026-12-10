#!/usr/bin/env node
// Bloque A (v1.1.0), nota interna del diagnóstico. Por qué importa: `observaciones` se imprime en el PDF del paciente; la nota interna es
// para la clínica ("resina por favor") y si llegara al paciente, o se perdiera al crear la versión 2, la clínica quedaría mal o sin su nota.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

describe('nota interna del diagnóstico', () => {
  let asistente, doctor, caries
  const patch = (token, tabla, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const nuevoPlanConNotas = async () => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    const plan = (await api('POST', '/rest/v1/planes', { token: asistente, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
    const dx = (await api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: caries, dientes: [47], caras: ['oclusal'], observaciones: 'Para el paciente', nota_interna: 'resina por favor' } })).cuerpo[0]
    return { plan, dx }
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    caries = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries'`)
  })

  it('la nota interna y la nota para el paciente son dos campos que se guardan por separado', async () => {
    const { dx } = await nuevoPlanConNotas()
    assert.equal(dx.nota_interna, 'resina por favor')
    assert.equal(dx.observaciones, 'Para el paciente')
    const r = await patch(asistente, 'diagnosticos', dx.id, { nota_interna: 'cambiada' })
    assert.equal(filasDe(r)[0].observaciones, 'Para el paciente', 'cambiar la interna no toca la del paciente')
    assert.equal(filasDe(r)[0].nota_interna, 'cambiada')
  })

  it('crear una versión nueva copia la nota interna junto con la nota para el paciente (la función copia las columnas una por una)', async () => {
    const { plan } = await nuevoPlanConNotas()
    assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })).length, 1)
    const envio = await camposDeEnvio(asistente, plan.id)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...envio, enviado_en: new Date().toISOString() })).length, 1)
    const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
    assert.equal(typeof v2, 'string')
    const copia = filasDe(await api('GET', `/rest/v1/diagnosticos?plan_id=eq.${v2}`, { token: asistente }))
    assert.equal(copia.length, 1)
    assert.equal(copia[0].nota_interna, 'resina por favor', 'la versión 2 perdió la nota interna')
    assert.equal(copia[0].observaciones, 'Para el paciente')
  })

  it('el candado es el mismo que el de las observaciones: un plan enviado no deja cambiar la nota interna; en borrador sí, y un plan aprobado vuelve a borrador', async () => {
    const aprobado = await nuevoPlanConNotas()
    await patch(doctor, 'planes', aprobado.plan.id, { estado: 'aprobado' })
    assert.equal(filasDe(await patch(asistente, 'diagnosticos', aprobado.dx.id, { nota_interna: 'otra' })).length, 1)
    assert.equal(filasDe(await api('GET', `/rest/v1/planes?id=eq.${aprobado.plan.id}`, { token: doctor }))[0].estado, 'borrador', 'lo aprobado se devuelve a revisión si cambia')

    const enviado = await nuevoPlanConNotas()
    await patch(doctor, 'planes', enviado.plan.id, { estado: 'aprobado' })
    await patch(asistente, 'planes', enviado.plan.id, { estado: 'enviado', ...(await camposDeEnvio(asistente, enviado.plan.id)), enviado_en: new Date().toISOString() })
    assert.ok(rechazado(await patch(asistente, 'diagnosticos', enviado.dx.id, { nota_interna: 'tarde' })), 'un plan enviado no se edita')
    assert.equal(sql(`select nota_interna from public.diagnosticos where id = ${lit(enviado.dx.id)}`), 'resina por favor')
  })

  it('ni el documento ni las funciones del servidor leen la nota interna: solo la pantalla de diagnóstico y la base la tocan', () => {
    const raiz = fileURLToPath(new URL('..', import.meta.url))
    const archivos = (dir) => readdirSync(dir).flatMap((n) => {
      const ruta = join(dir, n)
      return statSync(ruta).isDirectory() ? (n === 'node_modules' ? [] : archivos(ruta)) : [ruta]
    })
    const lectores = [...archivos(join(raiz, 'supabase/functions')), ...archivos(join(raiz, 'src/documento')), ...archivos(join(raiz, 'worker'))]
      .filter((f) => /\.(ts|tsx|js)$/.test(f))
    assert.ok(lectores.length > 5, 'la prueba no encontró los archivos a vigilar')
    for (const f of lectores) assert.ok(!readFileSync(f, 'utf8').includes('nota_interna'), `${f} nombra la nota interna`)
  })
})
