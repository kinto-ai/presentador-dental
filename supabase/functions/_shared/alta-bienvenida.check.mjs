#!/usr/bin/env node
// Correo de bienvenida al crearse una clínica (tanda 13): corre alta-clinica de verdad (Deno) contra el Supabase LOCAL y un Resend FALSO; jamás sale un correo real.
// Por qué importa: el alta es la puerta que da de alta clínicas con datos de salud, y el correo de bienvenida es un extra. Un fallo del extra (Resend caído, sin llave, sin
// internet) no puede dejar sin clínica a quien ya la creó, y el correo tiene que ir solo al doctor que la creó y decir de qué clínica se trata.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { sql, lit } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'

const APP_URL = 'http://127.0.0.1:5181'
const hashDe = (c) => createHash('sha256').update(c).digest('hex')
const correoNuevo = () => `prueba+bienvenida-${randomBytes(4).toString('hex')}@ejemplo.test` // solo direcciones de ejemplo, aunque aquí no salga nada
const nombreUnico = () => `REA Bienvenida ${randomBytes(4).toString('hex')}`
const crearAlta = () => {
  const codigo = randomBytes(32).toString('base64url')
  sql(`insert into public.altas (token_hash, nombre_sugerido, vence_en) values (${lit(hashDe(codigo))}, 'Clínica sugerida', now() + interval '7 days')`)
  return codigo
}

describe('alta-clinica: correo de bienvenida', () => {
  let conResend, sinLlave, resendCaido, resend, recibidos, estadoResend
  const datos = () => ({ nombre: nombreUnico(), telefono: '2556-0000', direccion: 'San José', correo: 'clinica@ejemplo.test', doctorNombre: 'Dra. Bienvenida', doctorCorreo: correoNuevo(), codigoColegio: '4567' })
  const enviar = (f, d) => fetch(f.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: crearAlta(), ...d }) }).then(async (r) => ({ status: r.status, cuerpo: await r.json() }))
  const clinicaDe = (d) => sql(`select id from public.clinicas where nombre = ${lit(d.nombre)}`)

  before(async () => {
    recibidos = []
    estadoResend = 200
    resend = createServer((req, res) => {
      let t = ''
      req.on('data', (d) => (t += d))
      req.on('end', () => { recibidos.push({ autorizacion: req.headers.authorization, cuerpo: JSON.parse(t) }); res.writeHead(estadoResend, { 'content-type': 'application/json' }).end('{"id":"falso"}') })
    })
    await new Promise((ok) => resend.listen(0, '127.0.0.1', ok))
    const RESEND_URL = `http://127.0.0.1:${resend.address().port}/emails`
    const cerrado = createServer(); await new Promise((ok) => cerrado.listen(0, '127.0.0.1', ok))
    const URL_CERRADA = `http://127.0.0.1:${cerrado.address().port}/emails`; await new Promise((ok) => cerrado.close(ok)) // un puerto donde no escucha nadie
    ;[conResend, sinLlave, resendCaido] = await Promise.all([
      servir('alta-clinica', { APP_URL, RESEND_API_KEY: 're_llave_falsa', RESEND_URL }),
      servir('alta-clinica', { APP_URL }),
      servir('alta-clinica', { APP_URL, RESEND_API_KEY: 're_llave_falsa', RESEND_URL: URL_CERRADA }),
    ])
  })
  after(() => { conResend?.parar(); sinLlave?.parar(); resendCaido?.parar(); resend?.close() })

  it('al crearse la clínica le llega la bienvenida SOLO al doctor que la creó, con el nombre de la clínica, y queda anotada', async () => {
    const d = datos()
    recibidos.length = 0
    const r = await enviar(conResend, d)
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(recibidos.length, 1)
    const [e] = recibidos
    assert.equal(e.autorizacion, 'Bearer re_llave_falsa')
    assert.deepEqual(e.cuerpo.to, [d.doctorCorreo])
    assert.ok(!('cc' in e.cuerpo) && !('bcc' in e.cuerpo))
    assert.equal(e.cuerpo.subject, `La clínica ${d.nombre} ya está creada en Presentador Dental`)
    assert.ok(e.cuerpo.text.includes(d.nombre) && e.cuerpo.html.includes(d.nombre))
    assert.ok(e.cuerpo.text.startsWith(`Hola, ${d.doctorNombre}:`))
    assert.ok(e.cuerpo.text.includes(APP_URL))
    assert.equal(sql(`select intentos::text || '|' || (enviado_en is not null)::text from public.correos_clinica where clinica_id = ${lit(clinicaDe(d))} and tipo = 'bienvenida'`), '1|true')
  })

  it('si Resend responde con error, o no se puede alcanzar, el alta SIGUE funcionando: la clínica y el doctor existen y no queda marca de bienvenida', async () => {
    estadoResend = 500
    try {
      const a = datos()
      const r = await enviar(conResend, a)
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
      assert.deepEqual(r.cuerpo, { ok: true })
      assert.equal(sql(`select count(*) from public.miembros where clinica_id = ${lit(clinicaDe(a))} and rol = 'doctor'`), '1')
      assert.equal(sql(`select count(*) from public.correos_clinica where clinica_id = ${lit(clinicaDe(a))}`), '0')
    } finally { estadoResend = 200 }
    const b = datos()
    const r = await enviar(resendCaido, b)
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(sql(`select count(*) from public.miembros where clinica_id = ${lit(clinicaDe(b))} and rol = 'doctor'`), '1')
  })

  it('sin la llave de Resend el alta funciona igual que antes (no se manda ni se anota nada)', async () => {
    const d = datos()
    recibidos.length = 0
    const r = await enviar(sinLlave, d)
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(recibidos.length, 0)
    assert.equal(sql(`select count(*) from public.correos_clinica where clinica_id = ${lit(clinicaDe(d))}`), '0')
  })

  it('un alta rechazada (enlace usado) no manda bienvenida a nadie', async () => {
    const codigo = crearAlta()
    const mandar = (d) => fetch(conResend.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: codigo, ...d }) })
    assert.equal((await mandar(datos())).status, 200)
    recibidos.length = 0
    assert.equal((await mandar(datos())).status, 410)
    assert.equal(recibidos.length, 0)
  })

  it('una clínica nueva queda con fecha de creación (para el correo del día siguiente) y con la casilla de ayuda prendida', async () => {
    const d = datos()
    assert.equal((await enviar(sinLlave, d)).status, 200)
    assert.equal(sql(`select (creada_en > now() - interval '1 minute')::text || '|' || correos_ayuda::text from public.clinicas where id = ${lit(clinicaDe(d))}`), 'true|true')
  })
})
