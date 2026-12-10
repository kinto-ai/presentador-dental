#!/usr/bin/env node
// Función correos-clinica (tanda 13): corre la función de verdad (Deno) contra el Supabase LOCAL y un Resend FALSO; jamás sale un correo real.
// Por qué importa: es la única puerta que manda correo por su cuenta, sin que nadie esté mirando. Sin el secreto no hace nada; a cada clínica le llega UN solo correo aunque
// dos corridas se pisen; no se le escribe a quien ya creó un plan, a quien apagó la casilla ni a clínicas viejas o recién creadas; y si Resend falla se reintenta un número
// limitado de veces en vez de insistir para siempre o de perder el correo.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { CLAVE_SEMILLA, CLINICA_A, ANON, sql, lit, api, filasDe, entrar, nuevaClinica } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'

const SECRETO = 'secreto-falso-de-prueba'
const APP_URL = 'https://presentador.ejemplo.test'

describe('correos-clinica', () => {
  let fn, sinSecreto, sinLlave, resend, recibidos, estadoResend

  const correr = (f = fn, cabeceras = { 'x-correos-secreto': SECRETO }) => fetch(f.url, { method: 'POST', headers: cabeceras }).then(async (r) => ({ status: r.status, cuerpo: await r.json() }))
  const para = (correo) => recibidos.filter((e) => e.cuerpo.to?.includes(correo))
  const marca = (id) => sql(`select intentos::text || '|' || (enviado_en is not null)::text from public.correos_clinica where clinica_id = ${lit(id)} and tipo = 'primer_plan'`) || 'sin marca'

  /** Una clínica con su doctor, creada hace `horas`; con plan o sin casilla si se pide. */
  async function clinica({ horas = 30, plan = false, casilla = true } = {}) {
    const c = await nuevaClinica()
    const correo = sql(`select email from auth.users where id = ${lit(c.userId)}`)
    sql(`update public.clinicas set creada_en = now() - interval '${horas} hours', correos_ayuda = ${casilla} where id = ${lit(c.clinicaId)}`)
    if (plan) {
      const pac = sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(c.clinicaId)}, 'Ana Pérez') returning id`).split('\n')[0]
      sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(c.clinicaId)}, ${lit(pac)}, 'Ortodoncia')`)
    }
    return { ...c, correo }
  }

  before(async () => {
    // Las demás pruebas dejan clínicas sin planes con creada_en = now(); si la base no se reinicia, en 24 a 72 horas entrarían en la ventana. Se sacan (con la llave de servicio) las ajenas a esta prueba.
    sql(`update public.clinicas set creada_en = null where creada_en is not null`)
    recibidos = []
    estadoResend = 200
    resend = createServer((req, res) => {
      let t = ''
      req.on('data', (d) => (t += d))
      req.on('end', () => { recibidos.push({ autorizacion: req.headers.authorization, cuerpo: JSON.parse(t) }); res.writeHead(estadoResend, { 'content-type': 'application/json' }).end('{"id":"falso"}') })
    })
    await new Promise((ok) => resend.listen(0, '127.0.0.1', ok))
    const RESEND_URL = `http://127.0.0.1:${resend.address().port}/emails`
    ;[fn, sinSecreto, sinLlave] = await Promise.all([
      servir('correos-clinica', { CORREOS_SECRETO: SECRETO, RESEND_API_KEY: 're_llave_falsa', RESEND_URL, APP_URL }),
      servir('correos-clinica', { RESEND_API_KEY: 're_llave_falsa', RESEND_URL, APP_URL }),
      servir('correos-clinica', { CORREOS_SECRETO: SECRETO, RESEND_URL, APP_URL }),
    ])
  })
  after(() => { fn?.parar(); sinSecreto?.parar(); sinLlave?.parar(); resend?.close() })

  it('sin el secreto, con uno equivocado o con el método equivocado responde 401 o 405 y no reclama ni manda nada', async () => {
    const c = await clinica()
    recibidos.length = 0
    assert.equal((await correr(fn, {})).status, 401)
    assert.equal((await correr(fn, { 'x-correos-secreto': SECRETO + 'x' })).status, 401)
    assert.equal((await correr(fn, { 'x-correos-secreto': 'a' })).status, 401, 'un secreto de otro largo también se rechaza')
    assert.equal((await fetch(fn.url, { method: 'GET', headers: { 'x-correos-secreto': SECRETO } })).status, 405)
    assert.equal(recibidos.length, 0)
    assert.equal(marca(c.clinicaId), 'sin marca', 'la clínica sigue sin tocar: la puerta cerrada no gasta intentos')
  })

  it('sin el secreto configurado en la función, o sin la llave de Resend, dice que no está configurada (503) y NO gasta el intento de ninguna clínica', async () => {
    const c = await clinica()
    assert.equal((await correr(sinSecreto)).status, 503, 'sin CORREOS_SECRETO nadie entra')
    assert.equal((await correr(sinSecreto, {})).status, 503, 'ni con una cabecera vacía')
    assert.equal((await correr(sinLlave)).status, 503)
    assert.equal(marca(c.clinicaId), 'sin marca')
  })

  it('una clínica de hace 30 horas sin planes recibe UN correo al doctor que la creó, y la segunda corrida no lo repite', async () => {
    const c = await clinica()
    recibidos.length = 0
    const r1 = await correr()
    assert.equal(r1.status, 200)
    assert.equal(r1.cuerpo.ok, true)
    assert.equal(r1.cuerpo.enviados, recibidos.length, 'la respuesta cuenta lo que de verdad se mandó')
    assert.equal(para(c.correo).length, 1)
    const [e] = para(c.correo)
    assert.equal(e.autorizacion, 'Bearer re_llave_falsa')
    assert.match(e.cuerpo.subject, /Cómo crear el primer plan de Clínica de prueba/)
    assert.ok(e.cuerpo.html.includes(`href="${APP_URL}"`) && e.cuerpo.text.includes(APP_URL))
    assert.equal(marca(c.clinicaId), '1|true')
    await correr()
    assert.equal(para(c.correo).length, 1, 'la segunda corrida no manda otro')
    assert.deepEqual(Object.keys(r1.cuerpo).sort(), ['enviados', 'fallidos', 'ok'], 'solo cantidades: ni correos ni nombres')
  })

  it('dos corridas a la vez no mandan dos correos a la misma clínica', async () => {
    const c = await clinica()
    recibidos.length = 0
    await Promise.all([correr(), correr(), correr()])
    assert.equal(para(c.correo).length, 1)
    assert.equal(marca(c.clinicaId), '1|true')
  })

  it('una clínica con un plan (aunque sea uno solo) no recibe el correo: ya hizo lo que el correo enseña', async () => {
    const c = await clinica({ plan: true })
    recibidos.length = 0
    await correr()
    assert.equal(para(c.correo).length, 0)
    assert.equal(marca(c.clinicaId), 'sin marca')
  })

  it('una clínica de hace 5 horas (muy pronto), de hace 5 días (ya pasó el momento) o antigua sin fecha no reciben el correo', async () => {
    const pronto = await clinica({ horas: 5 })
    const tarde = await clinica({ horas: 24 * 5 })
    const vieja = await clinica()
    sql(`update public.clinicas set creada_en = null where id = ${lit(vieja.clinicaId)}`) // como las que ya existían antes de la migración
    recibidos.length = 0
    await correr()
    for (const c of [pronto, tarde, vieja]) { assert.equal(para(c.correo).length, 0); assert.equal(marca(c.clinicaId), 'sin marca') }
  })

  it('con la casilla "Recibir correos de ayuda para empezar" apagada no se manda; una clínica borrada tampoco', async () => {
    const apagada = await clinica({ casilla: false })
    const borrada = await clinica()
    sql(`update public.clinicas set borrado_en = now() where id = ${lit(borrada.clinicaId)}`)
    recibidos.length = 0
    await correr()
    assert.equal(para(apagada.correo).length, 0)
    assert.equal(para(borrada.correo).length, 0)
  })

  it('si Resend falla se desmarca y se reintenta en una corrida posterior, nunca antes de una hora y nunca más de 3 intentos', async () => {
    const c = await clinica()
    const d = await clinica()
    recibidos.length = 0
    const hace2h = (id) => sql(`update public.correos_clinica set ultimo_intento_en = now() - interval '2 hours' where clinica_id = ${lit(id)}`)
    estadoResend = 500
    try {
      const r = await correr()
      assert.ok(r.cuerpo.fallidos >= 2)
      assert.equal(marca(c.clinicaId), '1|false', 'quedó desmarcada para reintentar, con el intento anotado')
      await correr()
      assert.equal(para(c.correo).length, 1, 'otra corrida enseguida no insiste: falta una hora')
      for (const esperado of ['2|false', '3|false']) {
        hace2h(c.clinicaId)
        await correr()
        assert.equal(marca(c.clinicaId), esperado)
      }
      hace2h(c.clinicaId)
      await correr()
      assert.equal(marca(c.clinicaId), '3|false', 'al tercer intento se rinde')
      assert.equal(para(c.correo).length, 3)
    } finally { estadoResend = 200 }
    // Cuando Resend vuelve en un reintento, el correo sale y queda marcado (la otra clínica, que también falló al principio).
    hace2h(d.clinicaId)
    await correr()
    assert.equal(marca(d.clinicaId), '2|true')
  })

  it('el tope: la base entrega a lo más `limite` clínicas por corrida', async () => {
    await clinica({ horas: 70 })
    await clinica({ horas: 69 })
    const tomadas = sql(`select clinica from public.correos_reclamar_primer_plan(1)`).split('\n').filter(Boolean)
    assert.equal(tomadas.length, 1)
    assert.equal(sql(`select count(*) from public.correos_reclamar_primer_plan(0)`), '0')
    sql(`delete from public.correos_clinica where clinica_id = ${lit(tomadas[0])}`) // solo la prueba reclamó: no se mandó nada, que la clínica no quede marcada
  })

  it('un doctor o una asistente con sesión no leen ni escriben las marcas, ni llaman a la función de reclamo; anon tampoco', async () => {
    const c = await clinica()
    await correr()
    assert.equal(marca(c.clinicaId), '1|true')
    const asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    for (const token of [c.token, asistente, ANON]) {
      const ver = await api('GET', '/rest/v1/correos_clinica?select=*', { token })
      assert.ok(ver.status >= 400 || filasDe(ver).length === 0, 'no se ven')
      const desmarcar = await api('PATCH', `/rest/v1/correos_clinica?clinica_id=eq.${c.clinicaId}`, { token, cuerpo: { enviado_en: null } })
      assert.ok(desmarcar.status >= 400 || filasDe(desmarcar).length === 0, 'no se desmarcan')
      const marcar = await api('POST', '/rest/v1/correos_clinica', { token, cuerpo: { clinica_id: c.clinicaId, tipo: 'bienvenida' } })
      assert.ok(marcar.status >= 400, 'no se marcan')
      const reclamar = await api('POST', '/rest/v1/rpc/correos_reclamar_primer_plan', { token, cuerpo: { limite: 5 } })
      assert.ok(reclamar.status >= 400, `no se reclama: ${reclamar.status}`)
    }
    assert.equal(marca(c.clinicaId), '1|true')
    assert.equal(sql(`select count(*) from public.correos_clinica where clinica_id = ${lit(c.clinicaId)} and tipo = 'bienvenida'`), '0')
  })

  it('un doctor no puede mover la fecha de creación de su clínica desde la app (así no vuelve a entrar en la ventana del correo); la administración sí', async () => {
    const c = await clinica()
    const antes = sql(`select creada_en::text from public.clinicas where id = ${lit(c.clinicaId)}`)
    const r = await api('PATCH', `/rest/v1/clinicas?id=eq.${c.clinicaId}`, { token: c.token, cuerpo: { creada_en: new Date().toISOString() } })
    assert.ok(r.status >= 400, `debió rechazarse, dio ${r.status}`)
    assert.equal(sql(`select creada_en::text from public.clinicas where id = ${lit(c.clinicaId)}`), antes)
    const otro = await api('PATCH', `/rest/v1/clinicas?id=eq.${c.clinicaId}`, { token: c.token, cuerpo: { vigencia_dias: 45 } })
    assert.equal(otro.status, 200, 'los demás ajustes de la clínica siguen funcionando')
    sql(`update public.clinicas set creada_en = now() where id = ${lit(c.clinicaId)}`) // la administración sí puede
  })

  it('la casilla la cambia el doctor de la clínica; una asistente no, ni un doctor de otra clínica', async () => {
    const c = await clinica()
    const otra = await nuevaClinica()
    const asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    const valor = (id) => sql(`select correos_ayuda::text from public.clinicas where id = ${lit(id)}`)
    assert.equal(valor(c.clinicaId), 'true')
    const ajena = await api('PATCH', `/rest/v1/clinicas?id=eq.${c.clinicaId}`, { token: otra.token, cuerpo: { correos_ayuda: false } })
    assert.ok(ajena.status >= 400 || filasDe(ajena).length === 0)
    assert.equal(valor(c.clinicaId), 'true')
    const propia = await api('PATCH', `/rest/v1/clinicas?id=eq.${c.clinicaId}`, { token: c.token, cuerpo: { correos_ayuda: false } })
    assert.equal(propia.status, 200, JSON.stringify(propia.cuerpo))
    assert.equal(valor(c.clinicaId), 'false')
    const antes = valor(CLINICA_A) // la asistente de la clínica de la semilla no cambia la casilla de su propia clínica
    const asist = await api('PATCH', `/rest/v1/clinicas?id=eq.${CLINICA_A}`, { token: asistente, cuerpo: { correos_ayuda: false } })
    assert.ok(asist.status >= 400 || filasDe(asist).length === 0)
    assert.equal(valor(CLINICA_A), antes)
  })
})
