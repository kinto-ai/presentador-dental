#!/usr/bin/env node
// Pruebas de usuarios y guardias (Bloque D, migración 0020). Por qué importan: si una clínica se queda sin doctor activo nadie puede aprobar ni enviar
// presupuestos y nadie puede arreglarlo desde la app; y la lista de usuarios muestra correos, que solo ve el doctor de esa clínica.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { sql, lit, api, filasDe, nuevaClinica, sumarUsuario } from './lib-prueba.mjs'

const marca = () => new Date().toISOString()
const patchMiembro = (token, userId, cuerpo) => api('PATCH', `/rest/v1/miembros?user_id=eq.${userId}`, { token, cuerpo })
const fila = (userId) => sql(`select rol || '|' || coalesce(borrado_en::text, '') from public.miembros where user_id = ${lit(userId)}`)

describe('guardia: la clínica nunca se queda sin un doctor activo', () => {
  it('el único doctor no puede quitarse el rol ni desactivarse: la base lo rechaza con un mensaje claro y nada cambia', async () => {
    const C = await nuevaClinica('doctor')
    for (const cambio of [{ rol: 'asistente' }, { borrado_en: marca() }]) {
      const r = await patchMiembro(C.token, C.userId, cambio)
      assert.ok(r.status >= 400, JSON.stringify(cambio))
      assert.match(r.cuerpo.message, /al menos un doctor activo/)
      assert.equal(fila(C.userId), 'doctor|')
    }
  })

  it('tampoco por la base directa ni con el borrado suave: ningún camino deja la clínica sin doctor', async () => {
    const C = await nuevaClinica('doctor')
    assert.throws(() => sql(`update public.miembros set rol = 'asistente' where user_id = ${lit(C.userId)}`), /al menos un doctor activo/)
    assert.throws(() => sql(`update public.miembros set borrado_en = now() where user_id = ${lit(C.userId)}`), /al menos un doctor activo/)
    assert.throws(() => sql(`delete from public.miembros where user_id = ${lit(C.userId)}`), /al menos un doctor activo/, 'el DELETE es borrado suave y pasa por la misma guardia')
    assert.equal(fila(C.userId), 'doctor|')
  })

  it('con otro doctor activo uno sí puede quitarse el rol o desactivarse, y el que queda ya no puede', async () => {
    const C = await nuevaClinica('doctor')
    const otro = await sumarUsuario(C.clinicaId, 'doctor')
    assert.equal(filasDe(await patchMiembro(C.token, C.userId, { rol: 'asistente' })).length, 1)
    assert.ok((await patchMiembro(otro.token, otro.userId, { rol: 'asistente' })).status >= 400, 'el último ya no puede')
    assert.ok((await patchMiembro(otro.token, otro.userId, { borrado_en: marca() })).status >= 400)
    assert.equal(fila(otro.userId), 'doctor|')
  })

  it('reactivar a un doctor desactivado devuelve la protección; y una asistente se desactiva y se reactiva sin problema', async () => {
    const C = await nuevaClinica('doctor')
    const otro = await sumarUsuario(C.clinicaId, 'doctor')
    assert.equal(filasDe(await patchMiembro(C.token, otro.userId, { borrado_en: marca() })).length, 1)
    assert.ok((await patchMiembro(C.token, C.userId, { borrado_en: marca() })).status >= 400, 'con el otro desactivado, este es el único')
    assert.equal(filasDe(await patchMiembro(C.token, otro.userId, { borrado_en: null })).length, 1, 'reactivar es un update normal')
    assert.equal(filasDe(await patchMiembro(C.token, C.userId, { borrado_en: marca() })).length, 1, 'ahora que hay otro activo sí puede')
    const asistente = await sumarUsuario(C.clinicaId, 'asistente')
    assert.equal(filasDe(await patchMiembro(otro.token, asistente.userId, { borrado_en: marca() })).length, 1)
    assert.equal(filasDe(await patchMiembro(otro.token, asistente.userId, { borrado_en: null })).length, 1)
  })

  it('dos doctores que se quitan el rol al mismo tiempo no dejan la clínica sin doctor (solo pasa uno)', async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const C = await nuevaClinica('doctor')
      const otro = await sumarUsuario(C.clinicaId, 'doctor')
      const [a, b] = await Promise.all([patchMiembro(C.token, C.userId, { rol: 'asistente' }), patchMiembro(otro.token, otro.userId, { rol: 'asistente' })])
      assert.equal([a, b].filter((r) => filasDe(r).length === 1).length, 1, `vuelta ${vuelta}: debía pasar exactamente uno`)
      assert.equal(sql(`select count(*) from public.miembros where clinica_id = ${lit(C.clinicaId)} and rol = 'doctor' and borrado_en is null`), '1')
    }
  })

  it('un doctor invitado que todavía no puede ingresar (sin abrir el enlace o sin contraseña) no cuenta: el único que sí entra no se quita el rol', async () => {
    const C = await nuevaClinica('doctor')
    const invitado = await sumarUsuario(C.clinicaId, 'doctor')
    for (const pendiente of [`email_confirmed_at = null`, `encrypted_password = ''`]) {
      sql(`update auth.users set ${pendiente} where id = ${lit(invitado.userId)}`)
      const r = await patchMiembro(C.token, C.userId, { rol: 'asistente' })
      assert.ok(r.status >= 400, `con el otro doctor pendiente (${pendiente}) la clínica se quedaría sin nadie que apruebe`)
      assert.match(r.cuerpo.message, /ya pueda ingresar/)
      assert.equal(fila(C.userId), 'doctor|')
      sql(`update auth.users set email_confirmed_at = now(), encrypted_password = crypt('clave-de-prueba-local', gen_salt('bf')) where id = ${lit(invitado.userId)}`)
    }
    assert.equal(filasDe(await patchMiembro(C.token, C.userId, { rol: 'asistente' })).length, 1, 'ya con cuenta usable del otro, sí')
  })

  it('el doctor edita nombre y código del Colegio (suyo y de los demás); la asistente no puede ni con el suyo', async () => {
    const C = await nuevaClinica('doctor')
    const asistente = await sumarUsuario(C.clinicaId, 'asistente')
    assert.equal(filasDe(await patchMiembro(C.token, C.userId, { nombre: 'Dra. Pérez', codigo_colegio: '4321' })).length, 1)
    assert.equal(filasDe(await patchMiembro(C.token, asistente.userId, { nombre: 'Andrea' })).length, 1)
    assert.equal(sql(`select nombre || '|' || codigo_colegio from public.miembros where user_id = ${lit(C.userId)}`), 'Dra. Pérez|4321')
    const r = await patchMiembro(asistente.token, asistente.userId, { codigo_colegio: '1' })
    assert.ok(r.status >= 400 || filasDe(r).length === 0)
    assert.equal(sql(`select coalesce(codigo_colegio, '') from public.miembros where user_id = ${lit(asistente.userId)}`), '')
  })
})

describe('lista de usuarios con correo (miembros_con_correo)', () => {
  it('el doctor ve los correos de su clínica, incluidos los desactivados y los que no abrieron la invitación; la asistente y otra clínica, nada', async () => {
    const C = await nuevaClinica('doctor')
    const asistente = await sumarUsuario(C.clinicaId, 'asistente')
    const otra = await nuevaClinica('doctor')
    sql(`update public.miembros set borrado_en = now() where user_id = ${lit(asistente.userId)}`)
    const sinAbrir = await sumarUsuario(C.clinicaId, 'asistente')
    sql(`update auth.users set email_confirmed_at = null where id = ${lit(sinAbrir.userId)}`)
    const sinClave = await sumarUsuario(C.clinicaId, 'asistente')
    sql(`update auth.users set encrypted_password = '' where id = ${lit(sinClave.userId)}`)

    const lista = filasDe(await api('POST', '/rest/v1/rpc/miembros_con_correo', { token: C.token, cuerpo: { clinica: C.clinicaId } }))
    assert.equal(lista.length, 4)
    const de = (id) => lista.find((m) => m.user_id === id)
    assert.match(de(C.userId).correo, /^prueba-.*@ejemplo\.test$/)
    assert.equal(de(C.userId).pendiente, false)
    assert.ok(de(asistente.userId).borrado_en, 'el desactivado aparece marcado')
    assert.equal(de(sinAbrir.userId).pendiente, true, 'quien no abrió la invitación figura pendiente')
    assert.equal(de(sinClave.userId).pendiente, true, 'quien abrió el enlace pero no eligió contraseña también figura pendiente')
    assert.equal(lista[3].user_id, asistente.userId, 'los desactivados van al final')

    const cuerpo = { clinica: C.clinicaId }
    assert.equal(filasDe(await api('POST', '/rest/v1/rpc/miembros_con_correo', { token: sinAbrir.token, cuerpo })).length, 0, 'una asistente no ve los correos')
    assert.equal(filasDe(await api('POST', '/rest/v1/rpc/miembros_con_correo', { token: otra.token, cuerpo })).length, 0, 'el doctor de otra clínica tampoco')
    assert.ok((await api('POST', '/rest/v1/rpc/miembros_con_correo', { cuerpo })).status >= 400, 'sin sesión no responde')
  })

  it('saber si un correo ya tiene cuenta (cuenta_por_correo) lo ejecuta solo el servidor: ni un doctor ni quien no ingresó', async () => {
    const C = await nuevaClinica('doctor')
    const correo = sql(`select email from auth.users where id = ${lit(C.userId)}`)
    for (const token of [C.token, undefined]) {
      const r = await api('POST', '/rest/v1/rpc/cuenta_por_correo', { token, cuerpo: { correo } })
      assert.ok(r.status >= 400, 'no debe revelar si un correo existe')
    }
  })
})
