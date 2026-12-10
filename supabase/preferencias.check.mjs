#!/usr/bin/env node
// Preferencias de la clínica de la Tanda 12 (migración 0034): nomenclatura dentaria, moneda y plantilla del correo al paciente.
// Por qué importan: la nomenclatura y la moneda salen en el papel clínico (un diente o un símbolo equivocado se firma), la plantilla decide qué lee el paciente en su correo,
// y la app publicada (1.3.0) no conoce estas columnas: tiene que seguir funcionando igual con los valores de siempre.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { sql, lit, api, filasDe, nuevaClinica, sumarUsuario } from './lib-prueba.mjs'

const valores = (id) => sql(`select nomenclatura || '|' || moneda || '|' || coalesce(correo_asunto, '-') || '|' || coalesce(correo_cuerpo, '-') from public.clinicas where id = ${lit(id)}`)
const patch = (C, token, cuerpo) => api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token, cuerpo })

describe('preferencias de la clínica: nomenclatura, moneda y plantilla del correo', () => {
  it('una clínica nueva (o una que la 1.3.0 inserta sin conocer las columnas) arranca en FDI, colones y con el texto de fábrica del correo', async () => {
    const C = await nuevaClinica('doctor')
    assert.equal(valores(C.clinicaId), 'FDI|CRC|-|-')
    const id = sql(`insert into public.clinicas (nombre) values ('Clínica de la 1.3.0') returning id`).split('\n')[0]
    assert.equal(valores(id), 'FDI|CRC|-|-')
  })

  it('el doctor cambia la nomenclatura, la moneda y la plantilla, y la base lo guarda', async () => {
    const C = await nuevaClinica('doctor')
    const r = await patch(C, C.token, { nomenclatura: 'Universal', moneda: 'USD', correo_asunto: 'Su plan, {{paciente}}', correo_cuerpo: 'Hola, {{paciente}}.\n{{enlace}}' })
    assert.equal(filasDe(r).length, 1, JSON.stringify(r.cuerpo))
    assert.equal(valores(C.clinicaId), 'Universal|USD|Su plan, {{paciente}}|Hola, {{paciente}}.\n{{enlace}}')
    assert.equal(filasDe(await patch(C, C.token, { correo_asunto: null, correo_cuerpo: null })).length, 1, '"volver al texto de fábrica" deja nulos')
    assert.equal(valores(C.clinicaId), 'Universal|USD|-|-')
  })

  it('la asistente puede ver las preferencias pero no cambiarlas llamando directo a la API', async () => {
    const C = await nuevaClinica('doctor')
    const asistente = await sumarUsuario(C.clinicaId, 'asistente')
    const ver = await api('GET', `/rest/v1/clinicas?id=eq.${C.clinicaId}&select=nomenclatura,moneda,correo_asunto,correo_cuerpo`, { token: asistente.token })
    assert.equal(filasDe(ver).length, 1, 'la asistente ve las preferencias de su clínica')
    for (const cambio of [{ nomenclatura: 'Universal' }, { moneda: 'EUR' }, { correo_asunto: 'Otro' }, { correo_cuerpo: 'Otro' }]) {
      assert.equal(filasDe(await patch(C, asistente.token, cambio)).length, 0, `la asistente cambió ${JSON.stringify(cambio)}`)
    }
    assert.equal(valores(C.clinicaId), 'FDI|CRC|-|-')
  })

  it('valores imposibles se rechazan: nomenclatura desconocida, moneda que no es un código de tres letras mayúsculas, asunto con salto de línea o vacío, y textos demasiado largos', async () => {
    const C = await nuevaClinica('doctor')
    const malos = [
      { nomenclatura: 'fdi' }, { nomenclatura: 'Palmer' }, { moneda: 'usd' }, { moneda: 'DOLAR' }, { moneda: '' }, { moneda: 'US' },
      { correo_asunto: 'Línea uno\nBcc: otro@ejemplo.com' }, { correo_asunto: 'Con\rretorno' }, { correo_asunto: '   ' }, { correo_asunto: 'a'.repeat(201) },
      { correo_cuerpo: '   ' }, { correo_cuerpo: 'a'.repeat(4001) },
    ]
    for (const malo of malos) assert.ok((await patch(C, C.token, malo)).status >= 400, `se aceptó ${JSON.stringify(malo).slice(0, 60)}`)
    for (const bueno of [{ nomenclatura: 'Universal' }, { moneda: 'EUR' }, { correo_asunto: 'a'.repeat(200) }, { correo_cuerpo: 'a'.repeat(4000) }]) {
      assert.equal(filasDe(await patch(C, C.token, bueno)).length, 1, `se rechazó ${JSON.stringify(bueno).slice(0, 60)}`)
    }
  })

  it('otra clínica no puede cambiar las preferencias de esta', async () => {
    const A = await nuevaClinica('doctor')
    const B = await nuevaClinica('doctor')
    assert.equal(filasDe(await patch(A, B.token, { moneda: 'EUR', correo_cuerpo: 'Spam' })).length, 0)
    assert.equal(valores(A.clinicaId), 'FDI|CRC|-|-')
  })

  it('cambiar la nomenclatura o la moneda NO devuelve a borrador un plan aprobado: son preferencias de la clínica, no contenido del plan', async () => {
    const C = await nuevaClinica('doctor')
    const pac = sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(C.clinicaId)}, 'Ana Pérez') returning id`).split('\n')[0]
    const plan = sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(C.clinicaId)}, ${lit(pac)}, 'Plan de prueba') returning id`).split('\n')[0]
    sql(`update public.planes set estado = 'aprobado', aprobado_por = ${lit(C.userId ?? '00000000-0000-0000-0000-000000000000')}, aprobado_en = now() where id = ${lit(plan)}`)
    const antes = sql(`select estado || '|' || contenido_version from public.planes where id = ${lit(plan)}`)
    assert.equal(filasDe(await patch(C, C.token, { nomenclatura: 'Universal', moneda: 'USD' })).length, 1)
    assert.equal(sql(`select estado || '|' || contenido_version from public.planes where id = ${lit(plan)}`), antes)
  })
})
