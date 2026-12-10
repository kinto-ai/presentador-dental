#!/usr/bin/env node
// Enlace público del presupuesto (Bloque 5, Tarea 5.1). Por qué importa: es la puerta del sistema que se abre SIN sesión y trae datos de salud.
// Un enlace vencido, inventado o de un plan borrado no puede entregar ni un dato del paciente, y quien lo prueba no debe poder distinguir
// "no existe" de "venció" (si no, se puede ir averiguando qué enlaces existen). Corre la función de verdad (Deno) contra el Supabase LOCAL:
//   cd app && supabase db reset && npm test      (necesita Deno y la primera vez baja supabase-js)
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { CLINICA_A, DOCTOR_A, ASISTENTE_A, API, SERVICIO, sql, lit } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'
import { crearToken } from '../../../src/lib/token.ts'
import { venceEn, estaVencido, validoHasta } from './vigencia.ts'

const token43 = () => randomBytes(32).toString('base64url')
const numeroDe = (id) => `P-${1000 + (parseInt(id.slice(0, 6), 16) % 9000)}-${1000 + (parseInt(id.slice(9, 13), 16) % 9000)}` // con la forma P-AAAA-NNNN y casi sin choques
const NO_DISPONIBLE = '{"estado":"no_disponible"}'

describe('token del enlace', () => {
  it('son 32 bytes en base64url (43 caracteres sin relleno) y no se repiten', () => {
    const vistos = new Set()
    for (let i = 0; i < 2000; i++) {
      const t = crearToken()
      assert.match(t, /^[A-Za-z0-9_-]{43}$/)
      vistos.add(t)
    }
    assert.equal(vistos.size, 2000)
  })
})

describe('vigencia: el enlace vence al final del día de "válido hasta" (hora de Costa Rica), el mismo día que imprime el PDF', () => {
  const iso = (t) => new Date(t).toISOString()
  it('enviado a mediodía el 2-nov con 30 días: sirve todo el 2-dic y vence a la medianoche de Costa Rica', () => {
    const envio = '2026-11-02T18:00:00Z' // 12:00 en Costa Rica
    const medianoche = Date.parse('2026-12-03T06:00:00Z') // 00:00 del 3-dic en Costa Rica (UTC-6)
    assert.equal(venceEn(envio, 30), medianoche)
    assert.equal(estaVencido(envio, 30, medianoche - 1), false, 'el último segundo del 2-dic todavía sirve')
    assert.equal(estaVencido(envio, 30, medianoche), true)
    assert.equal(estaVencido(envio, 30, Date.parse('2026-12-02T23:00:00Z') ), false, 'las 17:00 del 2-dic: el PDF dice "válido hasta el 2 de diciembre", sirve')
  })
  it('por qué: con 24 h exactas el enlace moría el 2-dic a las 12:00 aunque el PDF dijera "hasta el 2 de diciembre"', () => {
    assert.equal(estaVencido('2026-11-02T18:00:00Z', 30, Date.parse('2026-12-02T18:00:00Z')), false)
  })
  it('enviado a las 23:30 de Costa Rica (05:30 UTC del día siguiente) cuenta como ese día de Costa Rica, no como el siguiente', () => {
    const envio = '2026-11-03T05:30:00Z' // 2-nov 23:30 en Costa Rica
    assert.equal(venceEn(envio, 30), Date.parse('2026-12-03T06:00:00Z'))
    assert.equal(iso(validoHasta(envio, 30)), '2026-12-03T05:59:59.999Z') // 2-dic 23:59:59 en Costa Rica
  })
  it('enviado a las 00:00 de Costa Rica ya es el día nuevo', () => {
    assert.equal(venceEn('2026-11-03T06:00:00Z', 30), Date.parse('2026-12-04T06:00:00Z'))
  })
  it('un día de vigencia vence a la medianoche de mañana', () => {
    assert.equal(venceEn('2026-11-02T18:00:00Z', 1), Date.parse('2026-11-04T06:00:00Z'))
  })
})

describe('presupuesto-publico: la página del paciente, sin sesión', () => {
  let fn
  const paciente = { nombre: 'Íñigo Peña Muñoz', cedula: '1-1111-2222' }

  /** Un plan ya enviado con su PDF en Storage; `cambios` ajusta columnas (hechas como administración, igual que el paso de enviar). */
  async function planEnviado({ estado = 'enviado', hace = 1, vigencia = 30, borrado = false, sinPdf = false, pacienteBorrado = false, pacienteArchivado = false } = {}) {
    const pac = sql(`insert into public.pacientes (clinica_id, nombre, cedula) values (${lit(CLINICA_A)}, ${lit(paciente.nombre)}, ${lit(paciente.cedula)}) returning id`).split('\n')[0]
    if (pacienteBorrado) sql(`update public.pacientes set borrado_en = now() where id = ${lit(pac)}`)
    const plan = sql(`insert into public.planes (clinica_id, paciente_id, nombre, vigencia_dias) values (${lit(CLINICA_A)}, ${lit(pac)}, 'Ortodoncia con brackets', ${vigencia}) returning id`).split('\n')[0]
    if (pacienteArchivado) sql(`update public.pacientes set archivado_en = now() where id = ${lit(pac)}`) // después del plan: a uno archivado ya no se le crean
    const token = token43()
    const ruta = `${CLINICA_A}/presupuestos/${plan}/v1.pdf`
    const r = await fetch(`${API}/storage/v1/object/clinica-archivos/${ruta}`, { method: 'POST', headers: { authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/pdf' }, body: Buffer.from('%PDF-1.3\n%presupuesto de prueba\n') })
    assert.equal(r.status, 200, 'no se pudo subir el PDF de prueba')
    sql(`update public.planes set estado = ${lit(estado)}, numero = ${lit(numeroDe(plan))}, token = ${lit(token)}, pdf_path = ${sinPdf ? 'null' : lit(ruta)}, aprobado_por = ${lit(DOCTOR_A)}, enviado_en = now() - interval '${hace} days', borrado_en = ${borrado ? 'now()' : 'null'} where id = ${lit(plan)}`)
    return { plan, token }
  }
  const pedir = (t, init) => fetch(`${fn.url}/${t === undefined ? '' : `?t=${encodeURIComponent(t)}`}`, init)

  before(async () => { fn = await servir('presupuesto-publico') })
  after(() => fn?.parar())

  it('un enlace vigente entrega la dirección firmada del PDF (10 minutos) y el PDF se baja sin ninguna sesión', async () => {
    const { token } = await planEnviado()
    const r = await pedir(token)
    assert.equal(r.status, 200)
    const j = await r.json()
    assert.equal(j.estado, 'ok')
    assert.deepEqual(Object.keys(j).sort(), ['aceptado', 'clinica', 'descargaUrl', 'estado', 'numero', 'pdfUrl', 'respuesta', 'whatsappClinica'])
    const pdf = await fetch(j.pdfUrl)
    assert.equal(pdf.status, 200)
    assert.match(await pdf.text(), /^%PDF-1\.3/)
    const descarga = await fetch(j.descargaUrl)
    assert.match(descarga.headers.get('content-disposition') ?? '', /attachment/, 'el botón Descargar baja el archivo en vez de abrirlo')
    const exp = JSON.parse(Buffer.from(new URL(j.pdfUrl).searchParams.get('token').split('.')[1], 'base64url')).exp
    const quedan = exp - Date.now() / 1000
    assert.ok(quedan > 540 && quedan <= 601, `la dirección debía durar 10 minutos y dura ${Math.round(quedan)} s`)
  })

  it('la respuesta no se guarda en ningún lado, se puede leer desde la página de la clínica y no manda el enlace como referencia', async () => {
    const { token } = await planEnviado()
    const r = await pedir(token)
    assert.match(r.headers.get('cache-control') ?? '', /no-store/)
    assert.equal(r.headers.get('access-control-allow-origin'), '*')
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  })

  it('un presupuesto aceptado sigue abriéndose mientras esté vigente', async () => {
    const { token } = await planEnviado({ estado: 'aceptado' })
    assert.equal((await (await pedir(token)).json()).estado, 'ok')
  })

  it('archivar al paciente solo lo oculta: el enlace que ya se le envió sigue abriéndose (borrarlo, en cambio, lo apaga)', async () => {
    const { token } = await planEnviado({ pacienteArchivado: true })
    assert.equal((await (await pedir(token)).json()).estado, 'ok')
  })

  it('Review Focus 4: inexistente, vencido, borrado, rechazado o sin PDF dan EXACTAMENTE la misma respuesta, sin nombre, cédula ni montos', async () => {
    const casos = {
      inexistente: token43(),
      'forma rara': 'no-es-un-token',
      vacío: '',
      vencido: (await planEnviado({ hace: 31 })).token,
      'vencido por vigencia corta': (await planEnviado({ hace: 3, vigencia: 2 })).token,
      'aceptado pero vencido': (await planEnviado({ estado: 'aceptado', hace: 40 })).token,
      borrado: (await planEnviado({ borrado: true })).token,
      rechazado: (await planEnviado({ estado: 'rechazado' })).token,
      'sin enviar (aprobado)': (await planEnviado({ estado: 'aprobado' })).token,
      'sin PDF': (await planEnviado({ sinPdf: true })).token,
      'paciente borrado': (await planEnviado({ pacienteBorrado: true })).token,
    }
    const cuerpos = {}
    for (const [caso, t] of Object.entries(casos)) {
      const r = await pedir(t)
      assert.equal(r.status, 200, caso)
      cuerpos[caso] = await r.text()
    }
    for (const [caso, cuerpo] of Object.entries(cuerpos)) {
      assert.equal(cuerpo, NO_DISPONIBLE, `${caso}: la respuesta debía ser la misma para todos`)
      for (const dato of [paciente.nombre, 'Íñigo', paciente.cedula, '₡', 'Ortodoncia', 'P-2026']) assert.ok(!cuerpo.includes(dato), `${caso}: la respuesta trae "${dato}"`)
    }
    assert.equal((await pedir(undefined)).status, 200)
    assert.equal(await (await pedir(undefined)).text(), NO_DISPONIBLE, 'sin el parámetro t')
  })

  it('un pdf_path con ".." (aunque llegara a la base) no firma el archivo de otro plan: la función repite la forma exacta antes de firmar', async () => {
    const otro = await planEnviado()
    const { plan, token } = await planEnviado()
    const def = sql(`select pg_get_constraintdef(oid) from pg_constraint where conname = 'planes_pdf_en_su_carpeta'`)
    sql('alter table public.planes drop constraint planes_pdf_en_su_carpeta') // sin el candado de la base, para probar el de la función
    try {
      for (const mala of [`${CLINICA_A}/presupuestos/${plan}/../${otro.plan}/v1.pdf`, `${CLINICA_A}/presupuestos/${plan}/../../../${CLINICA_A}/presupuestos/${otro.plan}/v1.pdf`, `${CLINICA_A}/presupuestos/${plan}/v1.pdf/../../${otro.plan}/v1.pdf`, `${CLINICA_A}/presupuestos/${otro.plan}/v1.pdf`]) {
        sql(`update public.planes set pdf_path = ${lit(mala)} where id = ${lit(plan)}`)
        assert.equal(await (await pedir(token)).text(), NO_DISPONIBLE, mala)
      }
      sql(`update public.planes set pdf_path = ${lit(`${CLINICA_A}/presupuestos/${plan}/v1.pdf`)} where id = ${lit(plan)}`)
      assert.equal((await (await pedir(token)).json()).estado, 'ok', 'la ruta buena sigue sirviendo')
    } finally {
      sql(`update public.planes set pdf_path = ${lit(`${CLINICA_A}/presupuestos/${plan}/v1.pdf`)} where id = ${lit(plan)}`)
      sql(`alter table public.planes add constraint planes_pdf_en_su_carpeta ${def}`)
    }
  })

  it('un token con la forma de otro plan no abre nada: cambiar un carácter da "no disponible"', async () => {
    const { token } = await planEnviado()
    const cambiado = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
    assert.equal(await (await pedir(cambiado)).text(), NO_DISPONIBLE)
  })

  it('solo GET y POST: otro método no devuelve nada del paciente, y un POST sin una respuesta válida tampoco', async () => {
    const { token } = await planEnviado()
    const r = await pedir(token, { method: 'PUT' })
    assert.equal(r.status, 405)
    assert.equal(await r.text(), NO_DISPONIBLE)
    const sinCuerpo = await pedir(token, { method: 'POST' })
    assert.equal(await sinCuerpo.text(), NO_DISPONIBLE)
  })

  // ---- v1.3.0: aperturas y respuestas del paciente ----
  const eventos = (plan, tipo) => Number(sql(`select count(*) from public.plan_eventos where plan_id = ${lit(plan)}${tipo ? ` and tipo = ${lit(tipo)}` : ''}`))
  const responder = (url, t, respuesta) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t, respuesta }) })

  describe('aperturas y respuestas', () => {
    let conCorreo, resend, recibidos, respuestaResend
    before(async () => {
      recibidos = []
      respuestaResend = { estado: 200, cuerpo: { id: 'falso-1' } }
      resend = createServer((req, res) => {
        let c = ''
        req.on('data', (d) => (c += d))
        req.on('end', () => {
          recibidos.push({ autorizacion: req.headers.authorization, cuerpo: JSON.parse(c) })
          res.writeHead(respuestaResend.estado, { 'content-type': 'application/json' }).end(JSON.stringify(respuestaResend.cuerpo))
        })
      })
      await new Promise((ok) => resend.listen(0, '127.0.0.1', ok))
      conCorreo = await servir('presupuesto-publico', { RESEND_API_KEY: 're_llave_falsa', RESEND_URL: `http://127.0.0.1:${resend.address().port}/emails`, APP_URL: 'https://app.ejemplo.cr' })
    })
    after(() => { conCorreo?.parar(); resend?.close() })
    const pedirCon = (t) => fetch(`${conCorreo.url}/?t=${encodeURIComponent(t)}`)

    it('un GET anota "abierto" y dos seguidos anotan uno solo (una apertura cada 30 minutos como máximo)', async () => {
      const { plan, token } = await planEnviado()
      await pedirCon(token)
      await pedirCon(token)
      assert.equal(eventos(plan, 'abierto'), 1)
      sql(`update public.plan_eventos set creado_en = now() - interval '31 minutes' where plan_id = ${lit(plan)}`)
      await pedirCon(token)
      assert.equal(eventos(plan, 'abierto'), 2, 'pasados 30 minutos cuenta otra')
    })

    it('un GET trae el nombre de la clínica, el número, el WhatsApp de la clínica (el primer teléfono que sirva), la respuesta y si ya está aceptado', async () => {
      const { plan, token } = await planEnviado()
      const antes = await (await pedirCon(token)).json()
      assert.equal(antes.clinica, 'Clínica Dental Demo')
      assert.equal(antes.numero, sql(`select numero from public.planes where id = ${lit(plan)}`))
      assert.equal(antes.whatsappClinica, null, 'la clínica de la semilla no tiene teléfonos')
      assert.equal(antes.respuesta, null)
      assert.equal(antes.aceptado, false)
      sql(`update public.clinicas set contacto = 'sin número / 123 / 2556-0000 / 8888-0000' where id = ${lit(CLINICA_A)}`)
      try { assert.equal((await (await pedirCon(token)).json()).whatsappClinica, '50625560000') } finally { sql(`update public.clinicas set contacto = '' where id = ${lit(CLINICA_A)}`) }
    })

    it('un plan ya "aceptado" por la clínica trae aceptado: true (la página no muestra botones)', async () => {
      const { token } = await planEnviado({ estado: 'aceptado' })
      const j = await (await pedirCon(token)).json()
      assert.equal(j.estado, 'ok')
      assert.equal(j.aceptado, true)
    })

    it('un POST "acepta" anota una marca y manda UN correo al doctor que aprobó; tres seguidos dejan un evento y una llamada', async () => {
      const { plan, token } = await planEnviado()
      recibidos.length = 0
      for (let i = 0; i < 3; i++) {
        const r = await responder(conCorreo.url, token, 'acepta')
        assert.equal(r.status, 200)
        assert.deepEqual(await r.json(), { estado: 'ok' })
      }
      assert.equal(eventos(plan, 'paciente_acepta'), 1)
      assert.equal(recibidos.length, 1)
      const [{ autorizacion, cuerpo }] = recibidos
      assert.equal(autorizacion, 'Bearer re_llave_falsa')
      assert.deepEqual(cuerpo.to, ['doctor.prueba@ejemplo.test'])
      assert.match(cuerpo.subject, /^Íñigo dice que acepta el presupuesto N\.º P-\d{4}-\d{4}$/)
      assert.match(cuerpo.text, new RegExp(`https://app\\.ejemplo\\.cr/#/planes/${plan}/documento`))
    })

    // Por qué importa: el aviso lleva el nombre del paciente; quien ya no trabaja en la clínica no debe recibirlo.
    it('si quien aprobó ya no es un doctor activo de la clínica (desactivado o con otro rol), el aviso va al correo de la clínica y no a esa persona', async () => {
      // La base no deja desactivar al único doctor; se prueba el mismo camino con alguien que no es doctor activo: la asistente de la semilla.
      const { plan, token } = await planEnviado()
      sql(`update public.planes set aprobado_por = ${lit(ASISTENTE_A)} where id = ${lit(plan)}`)
      recibidos.length = 0
      assert.equal((await responder(conCorreo.url, token, 'acepta')).status, 200)
      assert.equal(recibidos.length, 1)
      assert.deepEqual(recibidos[0].cuerpo.to, [sql(`select correo from public.clinicas where id = ${lit(CLINICA_A)}`)])
      assert.ok(!recibidos[0].cuerpo.to.includes('asistente.prueba@ejemplo.test'))
    })

    it('"respuesta" vale lo último que tocó (cada tipo anota y avisa por su cuenta), y un botón distinto no repite el aviso del mismo tipo', async () => {
      const { plan, token } = await planEnviado()
      recibidos.length = 0
      await responder(conCorreo.url, token, 'acepta')
      assert.equal((await (await pedirCon(token)).json()).respuesta, 'acepta')
      await responder(conCorreo.url, token, 'dudas')
      assert.equal((await (await pedirCon(token)).json()).respuesta, 'dudas')
      assert.equal(eventos(plan, 'paciente_dudas'), 1)
      assert.equal(recibidos.length, 2, 'un correo por tipo de respuesta')
    })

    it('si el mismo tipo ya se avisó en las últimas 24 horas, la marca nueva se anota pero no manda otro correo al doctor', async () => {
      const { plan, token } = await planEnviado()
      sql(`insert into public.plan_eventos (clinica_id, plan_id, tipo, creado_en) values (${lit(CLINICA_A)}, ${lit(plan)}, 'paciente_acepta', now() - interval '3 hours')`)
      recibidos.length = 0
      await responder(conCorreo.url, token, 'acepta')
      assert.equal(eventos(plan, 'paciente_acepta'), 2)
      assert.equal(recibidos.length, 0)
      sql(`update public.plan_eventos set creado_en = now() - interval '25 hours' where plan_id = ${lit(plan)} and tipo = 'paciente_acepta'`)
      await responder(conCorreo.url, token, 'acepta')
      assert.equal(recibidos.length, 1, 'pasado un día vuelve a avisar')
    })

    it('Review Focus 1: un enlace inventado, vencido, borrado, rechazado, aceptado o sin PDF responde lo mismo en POST que en GET y no anota ni manda nada', async () => {
      const casos = {
        inventado: token43(),
        vencido: (await planEnviado({ hace: 31 })).token,
        borrado: (await planEnviado({ borrado: true })).token,
        rechazado: (await planEnviado({ estado: 'rechazado' })).token,
        aceptado: (await planEnviado({ estado: 'aceptado' })).token,
        'sin PDF': (await planEnviado({ sinPdf: true })).token,
        'forma rara': 'no-es-un-token',
      }
      recibidos.length = 0
      const antes = Number(sql('select count(*) from public.plan_eventos'))
      for (const [caso, t] of Object.entries(casos)) {
        const post = await responder(conCorreo.url, t, 'acepta')
        assert.equal(await post.text(), NO_DISPONIBLE, `${caso}: POST`)
        if (caso !== 'aceptado') assert.equal(await (await pedirCon(t)).text(), NO_DISPONIBLE, `${caso}: GET`)
      }
      const buena = await planEnviado()
      for (const mala of [undefined, '', 'borrar', 'ACEPTA', 5, null]) assert.equal(await (await responder(conCorreo.url, buena.token, mala)).text(), NO_DISPONIBLE, `respuesta ${String(mala)}`)
      assert.equal(Number(sql('select count(*) from public.plan_eventos')), antes, 'ni un evento nuevo (el GET del aceptado no entra: ese sí abre)')
      assert.equal(recibidos.length, 0)
    })

    it('sin la llave de Resend o sin APP_URL anota igual y responde ok, sin mandar correo ni fallar', async () => {
      const { plan, token } = await planEnviado()
      const r = await responder(fn.url, token, 'agendar')
      assert.deepEqual(await r.json(), { estado: 'ok' })
      assert.equal(eventos(plan, 'paciente_agendar'), 1)
      const sinApp = await servir('presupuesto-publico', { RESEND_API_KEY: 're_llave_falsa', RESEND_URL: `http://127.0.0.1:${resend.address().port}/emails` })
      try {
        recibidos.length = 0
        const otro = await planEnviado()
        assert.deepEqual(await (await responder(sinApp.url, otro.token, 'acepta')).json(), { estado: 'ok' })
        assert.equal(eventos(otro.plan, 'paciente_acepta'), 1)
        assert.equal(recibidos.length, 0)
      } finally { sinApp.parar() }
    })

    it('si Resend falla el paciente igual ve "ok" (su respuesta quedó anotada) y el registro no trae datos', async () => {
      const { plan, token } = await planEnviado()
      respuestaResend = { estado: 422, cuerpo: { name: 'validation_error', message: 'dirección con doctor.prueba@ejemplo.test' } }
      try {
        const r = await responder(conCorreo.url, token, 'acepta')
        assert.deepEqual(await r.json(), { estado: 'ok' })
        assert.equal(eventos(plan, 'paciente_acepta'), 1)
        assert.ok(!conCorreo.salida().includes('doctor.prueba@ejemplo.test'))
        assert.ok(!conCorreo.salida().includes('Íñigo'))
      } finally { respuestaResend = { estado: 200, cuerpo: { id: 'falso-1' } } }
    })

    it('CORS: la página del paciente (otro dominio) puede hacer POST con content-type', async () => {
      const r = await fetch(conCorreo.url, { method: 'OPTIONS' })
      assert.equal(r.status, 204)
      assert.match(r.headers.get('access-control-allow-methods') ?? '', /GET, POST, OPTIONS/)
      assert.match(r.headers.get('access-control-allow-headers') ?? '', /content-type/i)
    })
  })
})
