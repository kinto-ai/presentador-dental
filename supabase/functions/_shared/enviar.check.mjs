#!/usr/bin/env node
// Función enviar-presupuesto (Bloque 5, Tarea 5.2; Tanda 12): corre la función de verdad (Deno) contra el Supabase LOCAL y un Resend FALSO que anota lo que
// recibiría. Por qué importa: el correo lleva datos de salud a una dirección; el destinatario Y EL TEXTO los decide el servidor (con la plantilla de la clínica leída de la base,
// no lo que mande el navegador), el enlace del paciente siempre va, solo quien trabaja en esa clínica puede mandarlo, y sin la llave de Resend la función dice claramente que falta.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { CLINICA_A, CLAVE_SEMILLA, API, ANON, SERVICIO, DOCTOR_A, ASISTENTE_A, sql, lit, entrar, nuevaClinica } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'
import { validoHasta } from './vigencia.ts'
import { fechaEnCostaRica } from './correo-plantilla.ts'

const token43 = () => randomBytes(32).toString('base64url')
const numeroDe = (id) => `P-${1000 + (parseInt(id.slice(0, 6), 16) % 9000)}-${1000 + (parseInt(id.slice(9, 13), 16) % 9000)}` // con la forma P-AAAA-NNNN y casi sin choques
const PDF = Buffer.from('%PDF-1.3\n%correo de prueba\n')

describe('enviar-presupuesto', () => {
  let conLlave, sinLlave, resend, recibidos, respuestaResend, asistente, B
  const llamar = (fn, token, cuerpo) => fetch(fn.url, { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })

  const APP = 'https://clinica.ejemplo.test'
  /** Un plan con una etapa y un tratamiento de ₡1.187.000 (el correo dice el total desde las líneas), enviado hace `hace` días. */
  async function plan({ estado = 'enviado', correo = 'ana@ejemplo.cr', encargadoCorreo = null, hace = 1, pacienteBorrado = false, reporte = null } = {}) {
    const pac = sql(`insert into public.pacientes (clinica_id, nombre, correo, encargado_nombre, encargado_correo) values (${lit(CLINICA_A)}, 'Ana Pérez', ${correo ? lit(correo) : 'null'}, ${encargadoCorreo ? "'Laura Rojas'" : 'null'}, ${encargadoCorreo ? lit(encargadoCorreo) : 'null'}) returning id`).split('\n')[0]
    if (pacienteBorrado) sql(`update public.pacientes set borrado_en = now() where id = ${lit(pac)}`)
    const id = sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(CLINICA_A)}, ${lit(pac)}, 'Ortodoncia') returning id`).split('\n')[0]
    const trat = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and borrado_en is null limit 1`).split('\n')[0]
    const etapa = sql(`insert into public.etapas (clinica_id, plan_id, orden, nombre) values (${lit(CLINICA_A)}, ${lit(id)}, 1, 'Etapa 1') returning id`).split('\n')[0]
    sql(`insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, orden) values (${lit(CLINICA_A)}, ${lit(etapa)}, ${lit(trat)}, 'Ortodoncia con brackets', 'unidad', 1187000, 1)`)
    const ruta = `${CLINICA_A}/presupuestos/${id}/v1.pdf`
    const r = await fetch(`${API}/storage/v1/object/clinica-archivos/${ruta}`, { method: 'POST', headers: { authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/pdf' }, body: PDF })
    assert.equal(r.status, 200)
    sql(`update public.planes set estado = ${lit(estado)}, numero = ${lit(numeroDe(id))}, token = ${lit(token43())}, pdf_path = ${lit(ruta)}, aprobado_por = ${lit(DOCTOR_A)}, enviado_en = now() - interval '${hace} days'${reporte ? `, reporte = ${lit(JSON.stringify(reporte))}::jsonb` : ''} where id = ${lit(id)}`)
    return id
  }

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
    recibidos = []
    respuestaResend = { estado: 200, cuerpo: { id: 'falso-1' } }
    resend = createServer((req, res) => {
      let c = ''
      req.on('data', (d) => (c += d))
      req.on('end', () => {
        recibidos.push({ metodo: req.method, ruta: req.url, autorizacion: req.headers.authorization, cuerpo: JSON.parse(c) })
        res.writeHead(respuestaResend.estado, { 'content-type': 'application/json' }).end(JSON.stringify(respuestaResend.cuerpo))
      })
    })
    await new Promise((ok) => resend.listen(0, '127.0.0.1', ok))
    const url = `http://127.0.0.1:${resend.address().port}/emails`
    ;[conLlave, sinLlave] = await Promise.all([servir('enviar-presupuesto', { RESEND_API_KEY: 're_llave_falsa', RESEND_URL: url, APP_URL: `${APP}/` }), servir('enviar-presupuesto', { APP_URL: APP })])
  })
  after(() => { conLlave?.parar(); sinLlave?.parar(); resend?.close() })

  it('sin la llave de Resend responde un error claro en español y no manda nada ni marca el correo', async () => {
    const id = await plan()
    const r = await llamar(sinLlave, asistente, { planId: id })
    assert.equal(r.status, 503)
    assert.deepEqual(await r.json(), { mensaje: 'El correo no está configurado.' })
    assert.equal(sql(`select correo_enviado_en is null from public.planes where id = ${lit(id)}`), 't')
    assert.equal(recibidos.length, 0)
  })

  it('manda a Resend el cuerpo exacto: remitente de la clínica, destinatario del paciente, copia al doctor, reply_to, el texto de fábrica con el enlace del paciente y el PDF guardado', async () => {
    const id = await plan()
    recibidos.length = 0
    // La app vieja (1.3.0) manda asunto y mensaje: se ignoran, el texto lo arma la función.
    const r = await llamar(conLlave, asistente, { planId: id, asunto: 'Asunto del navegador', mensaje: 'Mensaje del navegador' })
    assert.equal(r.status, 200, await r.clone().text())
    assert.deepEqual(await r.json(), { ok: true })
    assert.equal(recibidos.length, 1)
    const [e] = recibidos
    const token = sql(`select token from public.planes where id = ${lit(id)}`)
    const hasta = fechaEnCostaRica(validoHasta(sql(`select to_char(enviado_en at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from public.planes where id = ${lit(id)}`), 30))
    assert.equal(e.metodo, 'POST')
    assert.equal(e.autorizacion, 'Bearer re_llave_falsa')
    assert.deepEqual(Object.keys(e.cuerpo).sort(), ['attachments', 'cc', 'from', 'html', 'reply_to', 'subject', 'text', 'to'])
    assert.equal(e.cuerpo.from, '"Clínica Dental Demo" <presupuestos@avisos.ejemplo.com>')
    assert.deepEqual(e.cuerpo.to, ['ana@ejemplo.cr'])
    assert.deepEqual(e.cuerpo.cc, ['doctor.prueba@ejemplo.test'])
    assert.deepEqual(e.cuerpo.reply_to, ['clinica@ejemplo.test'])
    assert.equal(e.cuerpo.subject, `Su presupuesto de tratamiento N.º ${numeroDe(id)}, Clínica Dental Demo`)
    assert.ok(e.cuerpo.text.startsWith('Hola, Ana:\n\nLe enviamos adjunto el presupuesto de su plan de tratamiento "Ortodoncia".'), e.cuerpo.text)
    for (const esperado of ['Total: ₡1.187.000', 'Incluye: Ortodoncia con brackets', `Válido hasta el ${hasta}`, `${APP}/p/${token}`]) assert.ok(e.cuerpo.text.includes(esperado), `falta "${esperado}" en: ${e.cuerpo.text}`)
    assert.ok(!e.cuerpo.text.includes('del navegador'), 'el texto que mandó el navegador no se usa')
    assert.ok(e.cuerpo.html.includes(`<a href="${APP}/p/${token}">`), 'el HTML lleva el enlace como vínculo')
    assert.deepEqual(e.cuerpo.attachments, [{ filename: `Presupuesto ${numeroDe(id)}.pdf`, content: PDF.toString('base64') }])
    assert.equal(sql(`select correo_enviado_en is not null from public.planes where id = ${lit(id)}`), 't', 'queda anotado cuándo salió el correo')
    assert.equal(sql(`select usuario_id from public.plan_eventos where plan_id = ${lit(id)} and tipo = 'envio_correo'`), ASISTENTE_A, 'el historial anota el envío a nombre de quien lo hizo (v1.3.0)')
  })

  it('la plantilla de la clínica se lee de la BASE dentro de la función: campos llenos, el enlace SIEMPRE va (aunque la plantilla no lo traiga), un campo mal escrito no sale y el asunto es una línea', async () => {
    const id = await plan()
    sql(`update public.clinicas set correo_asunto = 'Su plan {{plan}}, {{nombr}}', correo_cuerpo = 'Hola {{nombre}}, soy {{doctor}} de {{clinica}}. {{total}}' where id = ${lit(CLINICA_A)}`)
    try {
      recibidos.length = 0
      assert.equal((await llamar(conLlave, asistente, { planId: id, asunto: 'MALO', mensaje: 'MALO' })).status, 200)
      const { subject, text, html } = recibidos[0].cuerpo
      const token = sql(`select token from public.planes where id = ${lit(id)}`)
      assert.equal(subject, 'Su plan Ortodoncia,')
      assert.ok(text.startsWith('Hola Ana, soy ') && text.includes('de Clínica Dental Demo. Total: ₡1.187.000'), text)
      assert.ok(text.endsWith(`${APP}/p/${token}`), 'la plantilla no trae {{enlace}}: se agrega al final')
      assert.ok(!text.includes('{{') && !html.includes('{{'))
    } finally { sql(`update public.clinicas set correo_asunto = null, correo_cuerpo = null where id = ${lit(CLINICA_A)}`) }
  })

  it('con los precios apagados el correo no dice ningún monto, aunque la plantilla traiga {{total}}; y la moneda de la clínica se respeta cuando están prendidos', async () => {
    sql(`update public.clinicas set correo_cuerpo = 'Su plan: {{total}} {{enlace}}', moneda = 'USD' where id = ${lit(CLINICA_A)}`)
    try {
      recibidos.length = 0
      assert.equal((await llamar(conLlave, asistente, { planId: await plan() })).status, 200)
      assert.ok(recibidos[0].cuerpo.text.includes('Total: $1.187.000') && !recibidos[0].cuerpo.text.includes('₡'), recibidos[0].cuerpo.text)
      recibidos.length = 0
      assert.equal((await llamar(conLlave, asistente, { planId: await plan({ reporte: { precios: false } }) })).status, 200)
      assert.ok(!/\d\.\d{3}|[$₡]|Total/.test(recibidos[0].cuerpo.text), recibidos[0].cuerpo.text)
      sql(`update public.clinicas set correo_cuerpo = null where id = ${lit(CLINICA_A)}`)
      recibidos.length = 0
      assert.equal((await llamar(conLlave, asistente, { planId: await plan({ reporte: { precio_total: false } }) })).status, 200)
      assert.ok(!/cuesta|pagar/i.test(recibidos[0].cuerpo.text), 'R1: sin total el texto de fábrica no habla de costos')
    } finally { sql(`update public.clinicas set correo_cuerpo = null, moneda = 'CRC' where id = ${lit(CLINICA_A)}`) }
  })

  it('el destinatario lo decide el servidor: si el paciente tiene encargado va al encargado, y una dirección mandada por el navegador se ignora', async () => {
    const id = await plan({ encargadoCorreo: 'laura@ejemplo.cr' })
    recibidos.length = 0
    const r = await llamar(conLlave, asistente, { planId: id, para: 'otro@malo.test', to: ['otro@malo.test'], cc: ['otro@malo.test'] })
    assert.equal(r.status, 200)
    assert.deepEqual(recibidos[0].cuerpo.to, ['laura@ejemplo.cr'])
    assert.deepEqual(recibidos[0].cuerpo.cc, ['doctor.prueba@ejemplo.test'])
  })

  it('solo quien trabaja en la clínica del plan lo manda: sin sesión o con la clave pública 401, otra clínica 404 (no revela que existe)', async () => {
    const id = await plan()
    recibidos.length = 0
    assert.equal((await llamar(conLlave, null, { planId: id })).status, 401)
    assert.equal((await llamar(conLlave, ANON, { planId: id })).status, 401, 'la clave pública sola no es una sesión')
    const ajeno = await llamar(conLlave, B.token, { planId: id })
    assert.equal(ajeno.status, 404)
    assert.deepEqual(await ajeno.json(), { mensaje: 'No encontramos este presupuesto.' })
    assert.equal(recibidos.length, 0)
  })

  it('solo se manda un presupuesto ya enviado y vigente; con paciente sin correo explica por qué', async () => {
    recibidos.length = 0
    for (const estado of ['aprobado', 'borrador', 'rechazado']) {
      const r = await llamar(conLlave, asistente, { planId: await plan({ estado }) })
      assert.equal(r.status, 409, estado)
    }
    const vencido = await llamar(conLlave, asistente, { planId: await plan({ hace: 31 }) })
    assert.equal(vencido.status, 409)
    assert.deepEqual(await vencido.json(), { mensaje: 'Este presupuesto ya venció.' })
    const sinCorreo = await llamar(conLlave, asistente, { planId: await plan({ correo: null }) })
    assert.equal(sinCorreo.status, 422)
    assert.deepEqual(await sinCorreo.json(), { mensaje: 'Este paciente no tiene correo.' })
    assert.equal(recibidos.length, 0)
  })

  it('si el paciente del presupuesto está borrado responde un error claro en español (no un 500) y no manda nada', async () => {
    recibidos.length = 0
    const r = await llamar(conLlave, asistente, { planId: await plan({ pacienteBorrado: true }) })
    assert.equal(r.status, 404)
    assert.deepEqual(await r.json(), { mensaje: 'No encontramos al paciente de este presupuesto.' })
    assert.equal(recibidos.length, 0)
  })

  it('P3: la nota personal sale antes del cuerpo (también en la copia al doctor, que es el mismo correo), recortada y escapada; con <script> y {{enlace}} no se interpreta', async () => {
    const id = await plan()
    recibidos.length = 0
    const nota = '<script>x()</script> hola {{enlace}} ' + 'z'.repeat(600)
    assert.equal((await llamar(conLlave, asistente, { planId: id, nota })).status, 200)
    const { text, html, cc } = recibidos[0].cuerpo
    assert.ok(text.startsWith('<script>x()</script> hola {{enlace}} zzz'), text.slice(0, 80))
    assert.ok(text.indexOf('Hola, Ana:') > text.indexOf('zzz') && text.indexOf('Hola, Ana:') < 700, 'la nota va antes del cuerpo y recortada a 500')
    assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'))
    assert.deepEqual(cc, ['doctor.prueba@ejemplo.test'])
    recibidos.length = 0
    assert.equal((await llamar(conLlave, asistente, { planId: id, nota: 123 })).status, 200)
    assert.ok(recibidos[0].cuerpo.text.startsWith('Hola, Ana:'), 'una nota que no es texto se ignora')
  })

  it('solo valida el plan: el texto del navegador ya no cuenta (un asunto vacío o gigante no rompe nada porque se ignora) y un id que no es UUID da 400', async () => {
    const id = await plan()
    recibidos.length = 0
    for (const raro of [{ asunto: '', mensaje: 'M' }, { asunto: 'A'.repeat(5000), mensaje: '   ' }, { asunto: 5, mensaje: [] }]) assert.equal((await llamar(conLlave, asistente, { planId: id, ...raro })).status, 200, JSON.stringify(raro).slice(0, 40))
    assert.equal((await llamar(conLlave, asistente, { planId: 'no-es-uuid' })).status, 400)
    assert.ok(recibidos.every((c) => c.cuerpo.subject.startsWith('Su presupuesto de tratamiento')), 'el asunto siempre sale de la plantilla')
  })

  it('si Resend falla responde un error en español y NO marca el correo como enviado (se puede reintentar)', async () => {
    const id = await plan()
    respuestaResend = { estado: 422, cuerpo: { name: 'validation_error', message: 'dirección con ana@ejemplo.cr' } }
    try {
      const r = await llamar(conLlave, asistente, { planId: id })
      assert.equal(r.status, 502)
      const j = await r.json()
      assert.equal(j.mensaje, 'No se pudo enviar el correo. Intente de nuevo en unos minutos.')
      assert.ok(!JSON.stringify(j).includes('ana@ejemplo.cr'), 'el error de Resend (con datos) no vuelve al navegador')
      assert.ok(!conLlave.salida().includes('ana@ejemplo.cr'), 'ni se escribe en el registro')
      assert.equal(sql(`select correo_enviado_en is null from public.planes where id = ${lit(id)}`), 't')
      assert.equal(sql(`select count(*) from public.plan_eventos where plan_id = ${lit(id)}`), '0', 'un correo que no salió no queda en el historial')
    } finally { respuestaResend = { estado: 200, cuerpo: { id: 'falso-1' } } }
  })
})
