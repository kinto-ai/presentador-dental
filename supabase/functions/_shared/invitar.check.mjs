#!/usr/bin/env node
// Función invitar-miembro (Bloque D): corre la función de verdad (Deno) contra el Supabase LOCAL; el correo de la invitación lo atrapa el buzón
// de prueba (Mailpit) y nunca sale a internet. Por qué importa: invitar crea una cuenta con acceso a datos de salud, así que solo puede hacerlo un
// doctor activo DE ESA clínica (lo decide el servidor con su sesión, no lo que mande el navegador), y la persona fija su propia contraseña: nadie maneja la de otro.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { API, ANON, SERVICIO, sql, lit, api, filasDe, entrar, nuevaClinica, sumarUsuario, cuentaSinClinica } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'

const BUZON = 'http://127.0.0.1:56324'
const APP_URL = 'http://127.0.0.1:5181'
const correoNuevo = () => `prueba+inv-${randomBytes(4).toString('hex')}@ejemplo.test` // solo direcciones de ejemplo, aunque aquí no salga nada
const cuentas = (correo) => sql(`select count(*) from auth.users where lower(email) = ${lit(correo.toLowerCase())}`)
const filaDe = (clinica, correo) => sql(`select m.rol || '|' || coalesce(m.nombre, '') || '|' || coalesce(m.codigo_colegio, '') || '|' || coalesce(m.borrado_en::text, '') from public.miembros m join auth.users u on u.id = m.user_id where m.clinica_id = ${lit(clinica)} and lower(u.email) = ${lit(correo.toLowerCase())}`)

/** Los correos que el buzón de prueba tiene para esa dirección (más nuevo primero), con su texto. */
async function correosPara(correo, esperados = 1) {
  for (let i = 0; i < 50; i++) {
    const lista = await (await fetch(`${BUZON}/api/v1/search?query=${encodeURIComponent(`to:${correo}`)}`)).json()
    if (lista.messages.length >= esperados) return Promise.all(lista.messages.map(async (m) => (await fetch(`${BUZON}/api/v1/message/${m.ID}`)).json()))
    await new Promise((ok) => setTimeout(ok, 100))
  }
  return []
}

describe('invitar-miembro', () => {
  let fn, sinUrl, doctorA, asistenteA, asistenteAId, P, B // P: una clínica propia de esta prueba, para no sumar gente a la de la semilla (otras pruebas cuentan sus miembros)

  const llamar = (f, token, cuerpo) => fetch(f.url, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
  const invitar = (token, extra = {}, f = fn) => llamar(f, token, { clinicaId: P.clinicaId, correo: correoNuevo(), nombre: 'Persona de prueba', rol: 'asistente', ...extra })

  before(async () => {
    P = await nuevaClinica('doctor')
    doctorA = P.token
    const a = await sumarUsuario(P.clinicaId, 'asistente')
    asistenteA = a.token
    asistenteAId = a.userId
    B = await nuevaClinica('doctor')
    ;[fn, sinUrl] = await Promise.all([servir('invitar-miembro', { APP_URL }), servir('invitar-miembro', {})])
  })
  after(() => { fn?.parar(); sinUrl?.parar() })

  it('sin sesión de verdad (ni siquiera con la clave pública) responde 401 y no crea cuenta', async () => {
    const correo = correoNuevo()
    for (const token of [null, ANON]) {
      const r = await llamar(fn, token, { clinicaId: P.clinicaId, correo, nombre: 'X', rol: 'asistente' })
      assert.equal(r.status, 401)
    }
    assert.equal(cuentas(correo), '0')
  })

  it('una asistente no puede invitar: 403, no se crea la cuenta ni sale correo', async () => {
    const correo = correoNuevo()
    const r = await invitar(asistenteA, { correo })
    assert.equal(r.status, 403)
    assert.equal(cuentas(correo), '0')
    assert.equal((await correosPara(correo)).length, 0)
  })

  it('un doctor de otra clínica no puede invitar a la nuestra: 403 y nada se crea', async () => {
    const correo = correoNuevo()
    const r = await invitar(B.token, { correo, rol: 'doctor' })
    assert.equal(r.status, 403)
    assert.equal(cuentas(correo), '0')
  })

  it('un doctor desactivado ya no puede invitar', async () => {
    const otro = await sumarUsuario(P.clinicaId, 'doctor')
    sql(`update public.miembros set borrado_en = now() where user_id = ${lit(otro.userId)}`)
    assert.equal((await invitar(otro.token)).status, 403)
  })

  it('datos malos se rechazan con un mensaje claro y sin crear cuenta', async () => {
    for (const malo of [{ correo: 'no-es-un-correo' }, { correo: 'a@b.cr, c@d.cr' }, { nombre: '   ' }, { rol: 'administrador' }, { clinicaId: 'no-es-uuid' }]) {
      const correo = correoNuevo()
      const r = await invitar(doctorA, { correo, ...malo })
      assert.equal(r.status, 400, JSON.stringify(malo))
      assert.ok((await r.json()).mensaje)
    }
  })

  it('sin APP_URL responde 503 en vez de mandar un enlace que no lleva a ninguna parte', async () => {
    const correo = correoNuevo()
    assert.equal((await invitar(doctorA, { correo }, sinUrl)).status, 503)
    assert.equal(cuentas(correo), '0')
  })

  it('el doctor invita a un doctor: queda en SU clínica con rol, nombre y código del Colegio, anotado en la bitácora, y le llega el correo', async () => {
    const correo = correoNuevo()
    const r = await invitar(doctorA, { correo, rol: 'doctor', nombre: 'Dra. Invitada', codigoColegio: ' 12345 ' })
    assert.equal(r.status, 200)
    assert.equal(filaDe(P.clinicaId, correo), 'doctor|Dra. Invitada|12345|')
    assert.equal(sql(`select count(*) from public.miembros m join auth.users u on u.id = m.user_id where lower(u.email) = ${lit(correo.toLowerCase())}`), '1', 'una sola fila, en una sola clínica')
    assert.equal(sql(`select b.user_id::text from public.bitacora b join auth.users u on u.id = (b.despues->>'user_id')::uuid where b.tabla = 'miembros' and b.accion = 'insert' and lower(u.email) = ${lit(correo.toLowerCase())}`), P.userId, 'la bitácora dice quién invitó')
    const [mail] = await correosPara(correo)
    assert.ok(mail, 'llegó un correo al buzón de prueba')
    assert.match(mail.Text, /token_hash=\S+&type=invite/)
    assert.match(mail.Text, /\(\s*http:\/\/127\.0\.0\.1:5181\?token_hash=/, 'el enlace vuelve a la app, no al dominio de la base (*.supabase.co)')
    assert.match(mail.Text, /Recibió una invitación a Presentador Dental/, 'el correo sale en español')
    const clinicaNombre = sql(`select nombre from public.clinicas where id = ${lit(P.clinicaId)}`)
    const invitaNombre = sql(`select nombre from public.miembros where clinica_id = ${lit(P.clinicaId)} and user_id = ${lit(P.userId)}`)
    assert.ok(mail.Text.includes(`${invitaNombre} le invita a usar Presentador Dental en ${clinicaNombre}`), `dice quién invita y a qué clínica (leídos de la base): ${mail.Text}`)
  })

  it('el correo de contraseña nueva llega en español y su enlace va a la app (no al dominio de la base), con token_hash y type=recovery', async () => {
    const { correo } = await cuentaSinClinica()
    // Igual que resetPasswordForEmail del navegador: redirect_to va en la dirección.
    const r = await fetch(`${API}/auth/v1/recover?redirect_to=${encodeURIComponent(APP_URL)}`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: correo }) })
    assert.equal(r.status, 200)
    const [mail] = await correosPara(correo)
    assert.ok(mail, 'llegó un correo al buzón de prueba')
    assert.match(mail.Subject, /Elija una contraseña nueva/)
    assert.match(mail.Text, /Recibimos una solicitud para cambiar la contraseña/, 'el correo sale en español')
    const enlace = mail.Text.match(/https?:\/\/\S+token_hash=\S+/)[0].replace(/[)>\]]+$/, '')
    assert.ok(enlace.startsWith(`${APP_URL}?token_hash=`), `el enlace empieza con la dirección de la app: ${enlace}`)
    assert.equal(new URL(enlace).searchParams.get('type'), 'recovery')
  })

  it('a una asistente no se le guarda código del Colegio aunque lo manden', async () => {
    const correo = correoNuevo()
    assert.equal((await invitar(doctorA, { correo, rol: 'asistente', codigoColegio: '999' })).status, 200)
    assert.equal(filaDe(P.clinicaId, correo), 'asistente|Persona de prueba||')
  })

  it('la persona abre el enlace, elige su propia contraseña y entra con ella (la contraseña la fija ella, no el doctor)', async () => {
    const correo = correoNuevo()
    assert.equal((await invitar(doctorA, { correo })).status, 200)
    const [mail] = await correosPara(correo)
    // El enlace nuevo apunta a la app (?token_hash=...&type=invite); la app lo verifica al tocar "Continuar", aquí se hace lo mismo contra Auth.
    const enlace = mail.Text.match(/https?:\/\/\S+token_hash=\S+/)[0].replace(/[)>\]]+$/, '')
    assert.ok(enlace.startsWith(APP_URL), `el enlace termina en la app: ${enlace}`)
    const { searchParams } = new URL(enlace)
    const verificada = await fetch(`${API}/auth/v1/verify`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ type: searchParams.get('type'), token_hash: searchParams.get('token_hash') }) })
    assert.equal(verificada.status, 200)
    const acceso = (await verificada.json()).access_token
    assert.ok(acceso, 'el enlace trae la sesión')
    const clave = randomBytes(10).toString('hex')
    const fija = await fetch(`${API}/auth/v1/user`, { method: 'PUT', headers: { apikey: ANON, authorization: `Bearer ${acceso}`, 'content-type': 'application/json' }, body: JSON.stringify({ password: clave }) })
    assert.equal(fija.status, 200)
    const token = await entrar(correo, clave)
    const yo = filasDe(await api('GET', '/rest/v1/miembros?select=rol,clinica_id', { token }))
    assert.ok(yo.some((m) => m.clinica_id === P.clinicaId && m.rol === 'asistente'), 'entra a la clínica que lo invitó')
  })

  it('volver a invitar a quien todavía no abrió el enlace reenvía el correo y no duplica la fila', async () => {
    const correo = correoNuevo()
    assert.equal((await invitar(doctorA, { correo })).status, 200)
    const r = await invitar(doctorA, { correo })
    assert.equal(r.status, 200)
    assert.equal((await r.json()).reenviada, true)
    assert.equal(sql(`select count(*) from public.miembros m join auth.users u on u.id = m.user_id where lower(u.email) = ${lit(correo.toLowerCase())}`), '1')
  })

  it('quien ya es de la clínica (o está desactivado) no se reinvita: 409 y se explica qué hacer', async () => {
    const ya = await invitar(doctorA, { correo: sql(`select email from auth.users where id = ${lit(asistenteAId)}`) })
    assert.equal(ya.status, 409)
    assert.match((await ya.json()).mensaje, /ya es parte de la clínica/)
    const desactivado = correoNuevo()
    assert.equal((await invitar(doctorA, { correo: desactivado })).status, 200)
    sql(`update public.miembros set borrado_en = now() where clinica_id = ${lit(P.clinicaId)} and user_id = (select id from auth.users where email = ${lit(desactivado)})`)
    const r = await invitar(doctorA, { correo: desactivado })
    assert.equal(r.status, 409)
    assert.match((await r.json()).mensaje, /desactivado/)
  })

  it('una cuenta que ya existe no se suma sin que su dueño lo acepte (409): ni de otra clínica, ni desactivada allá, ni una cuenta en uso sin clínica', async () => {
    const deB = sql(`select email from auth.users where id = ${lit(B.userId)}`)
    const r = await invitar(doctorA, { correo: deB })
    assert.equal(r.status, 409)
    assert.equal(sql(`select count(*) from public.miembros where clinica_id = ${lit(P.clinicaId)} and user_id = ${lit(B.userId)}`), '0')

    // Cuenta sin usar pero desactivada en otra clínica: lo único que la frena es haber sido de otra clínica.
    const exB = correoNuevo()
    const sinUsar = await fetch(`${API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ email: exB }) })
    assert.equal(sinUsar.status, 200)
    sql(`insert into public.miembros (user_id, clinica_id, rol, borrado_en) values (${lit((await sinUsar.json()).id)}, ${lit(B.clinicaId)}, 'asistente', now())`)
    assert.equal((await invitar(doctorA, { correo: exB })).status, 409, 'desactivado en otra clínica sigue siendo de otra clínica')
    assert.equal(filaDe(P.clinicaId, exB), '')

    const suelto = correoNuevo()
    const alta = await fetch(`${API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ email: suelto, password: randomBytes(10).toString('hex'), email_confirm: true }) })
    assert.equal(alta.status, 200)
    assert.equal((await invitar(doctorA, { correo: suelto, rol: 'doctor', nombre: 'Doctor con cuenta' })).status, 409)
    assert.equal(filaDe(P.clinicaId, suelto), '', 'no quedó sumado sin su consentimiento')
    assert.equal((await correosPara(suelto)).length, 0)
  })
})
