#!/usr/bin/env node
// Función alta-clinica (Bloque G): corre la función de verdad (Deno) contra el Supabase LOCAL; el correo de la invitación lo atrapa el buzón de prueba (Mailpit) y nunca sale a internet.
// Por qué importa: es la única puerta SIN sesión que crea clínicas y cuentas con acceso a datos de salud. Un enlace sirve una vez aunque lleguen dos envíos a la vez, un correo que ya
// tiene cuenta nunca se suma a la clínica nueva sin su dueño, y si algo falla a la mitad no queda una clínica sin doctor ni una cuenta huérfana.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { API, ANON, sql, lit, nuevaClinica, cuentaSinClinica } from '../../lib-prueba.mjs'
import { servir } from './lib-funciones.mjs'

const BUZON = 'http://127.0.0.1:56324'
const APP_URL = 'http://127.0.0.1:5181'
const hashDe = (c) => createHash('sha256').update(c).digest('hex')
const correoNuevo = () => `prueba+alta-${randomBytes(4).toString('hex')}@ejemplo.test` // solo direcciones de ejemplo, aunque aquí no salga nada
const cuentas = (correo) => Number(sql(`select count(*) from auth.users where lower(email) = ${lit(correo.toLowerCase())}`))
const clinicasLlamadas = (nombre) => Number(sql(`select count(*) from public.clinicas where nombre = ${lit(nombre)}`))
const nombreUnico = () => `REA Alta ${randomBytes(4).toString('hex')}`

function crearAlta({ nombre = 'Clínica sugerida', vence = "now() + interval '7 days'" } = {}) {
  const codigo = randomBytes(32).toString('base64url')
  sql(`insert into public.altas (token_hash, nombre_sugerido, vence_en) values (${lit(hashDe(codigo))}, ${lit(nombre)}, ${vence})`)
  return codigo
}
const filaAlta = (codigo) => sql(`select (usado_en is not null)::text || '|' || rechazos from public.altas where token_hash = ${lit(hashDe(codigo))}`)

/** Los correos que el buzón de prueba tiene para esa dirección (más nuevo primero), con su texto. */
async function correosPara(correo, esperados = 1) {
  for (let i = 0; i < 40; i++) {
    const lista = await (await fetch(`${BUZON}/api/v1/search?query=${encodeURIComponent(`to:${correo}`)}`)).json()
    if (lista.messages.length >= esperados) return Promise.all(lista.messages.map(async (m) => (await fetch(`${BUZON}/api/v1/message/${m.ID}`)).json()))
    await new Promise((ok) => setTimeout(ok, 100))
  }
  return []
}

describe('alta-clinica', () => {
  let fn, sinUrl
  const datos = (extra = {}) => ({ nombre: nombreUnico(), telefono: '2556-0000 / 8888-0000', direccion: 'San José, 100 m al sur', correo: 'clinica@ejemplo.test', doctorNombre: 'Dra. Alta', doctorCorreo: correoNuevo(), codigoColegio: ' 4567 ', ...extra })
  const ver = (codigo, f = fn) => fetch(`${f.url}?t=${codigo}`).then(async (r) => ({ status: r.status, cuerpo: await r.json() }))
  const enviar = (codigo, d, f = fn) => fetch(f.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: codigo, ...d }) }).then(async (r) => ({ status: r.status, cuerpo: await r.json() }))

  before(async () => { ;[fn, sinUrl] = await Promise.all([servir('alta-clinica', { APP_URL }), servir('alta-clinica', {})]) })
  after(() => { fn?.parar(); sinUrl?.parar() })

  it('GET: un enlace válido devuelve el nombre sugerido; uno inventado, vencido o ya usado dan EXACTAMENTE la misma respuesta (no se puede averiguar cuál es cuál)', async () => {
    const ok = await ver(crearAlta({ nombre: 'Clínica Dental Sugerida' }))
    assert.deepEqual(ok.cuerpo, { estado: 'ok', nombre: 'Clínica Dental Sugerida' })
    const usado = crearAlta()
    sql(`update public.altas set usado_en = now() where token_hash = ${lit(hashDe(usado))}`)
    const respuestas = []
    for (const c of [randomBytes(32).toString('base64url'), crearAlta({ vence: "now() - interval '1 second'" }), usado, 'corto', '<script>']) respuestas.push(JSON.stringify(await ver(c)))
    assert.equal(new Set(respuestas).size, 1)
    assert.equal(respuestas[0], '{"status":200,"cuerpo":{"estado":"no_disponible"}}')
  })

  it('un enlace válido crea la clínica con su catálogo base y anexos, suma al doctor, gasta el enlace y le llega la invitación al doctor', async () => {
    const codigo = crearAlta()
    const d = datos()
    const r = await enviar(codigo, d)
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.deepEqual(r.cuerpo, { ok: true })
    const clinica = sql(`select id from public.clinicas where nombre = ${lit(d.nombre)}`)
    assert.equal(sql(`select contacto || '|' || direccion || '|' || correo from public.clinicas where id = ${lit(clinica)}`), `${d.telefono}|${d.direccion}|${d.correo}`)
    const n = (t) => sql(`select count(*) from public.${t} where clinica_id = ${lit(clinica)} and borrado_en is null`)
    assert.deepEqual([n('hallazgos'), n('tratamientos'), n('hallazgo_tratamiento'), n('tratamiento_tarifa'), n('anexos')], ['60', '52', '99', '49', '7'])
    assert.equal(sql(`select m.rol || '|' || m.nombre || '|' || m.codigo_colegio || '|' || u.email from public.miembros m join auth.users u on u.id = m.user_id where m.clinica_id = ${lit(clinica)}`), `doctor|${d.doctorNombre}|4567|${d.doctorCorreo}`)
    assert.equal(filaAlta(codigo), 'true|0')
    const [mail] = await correosPara(d.doctorCorreo)
    assert.ok(mail, 'llegó un correo al buzón de prueba')
    assert.match(mail.Text, /token_hash=\S+&type=invite/)
    assert.ok(mail.Text.includes(`a usar Presentador Dental en ${d.nombre}.`), `el correo dice a qué clínica lo invitan: ${mail.Text}`)
    assert.match(mail.Text, /\(\s*http:\/\/127\.0\.0\.1:5181\?token_hash=/, 'el enlace vuelve a la app, no al dominio de la base')
    // la clínica nueva todavía no tiene quién pueda entrar hasta que el doctor abra el enlace: la guardia del último doctor lo sabe
    assert.equal(sql(`select (u.email_confirmed_at is null)::text from auth.users u where lower(u.email) = ${lit(d.doctorCorreo)}`), 'true')
  })

  it('el segundo uso del mismo enlace se rechaza (410) y no crea clínica, cuenta ni correo', async () => {
    const codigo = crearAlta()
    assert.equal((await enviar(codigo, datos())).status, 200)
    const otra = datos()
    const r = await enviar(codigo, otra)
    assert.equal(r.status, 410)
    assert.deepEqual(r.cuerpo, { estado: 'no_disponible' })
    assert.equal(clinicasLlamadas(otra.nombre), 0)
    assert.equal(cuentas(otra.doctorCorreo), 0)
    assert.equal((await correosPara(otra.doctorCorreo)).length, 0)
  })

  it('un enlace vencido o inventado se rechaza (410) sin crear nada ni mandar correo', async () => {
    for (const codigo of [crearAlta({ vence: "now() - interval '1 minute'" }), randomBytes(32).toString('base64url'), 'no-es-un-codigo']) {
      const d = datos()
      const r = await enviar(codigo, d)
      assert.equal(r.status, 410)
      assert.equal(clinicasLlamadas(d.nombre), 0)
      assert.equal(cuentas(d.doctorCorreo), 0)
    }
  })

  it('dos envíos a la vez con el mismo enlace crean UNA sola clínica, y la cuenta del que perdió no queda huérfana', async () => {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const codigo = crearAlta()
      const a = datos(), b = datos()
      const [ra, rb] = await Promise.all([enviar(codigo, a), enviar(codigo, b)])
      assert.deepEqual([ra.status, rb.status].sort(), [200, 410], `vuelta ${vuelta}: ${JSON.stringify([ra.cuerpo, rb.cuerpo])}`)
      const [ganador, perdedor] = ra.status === 200 ? [a, b] : [b, a]
      assert.equal(clinicasLlamadas(ganador.nombre), 1)
      assert.equal(clinicasLlamadas(perdedor.nombre), 0)
      assert.equal(cuentas(ganador.doctorCorreo), 1)
      assert.equal(cuentas(perdedor.doctorCorreo), 0, 'la cuenta creada por el envío perdedor se borró')
    }
  })

  it('dos envíos a la vez con el mismo enlace Y el mismo correo del doctor: una clínica, y la cuenta del ganador sigue ahí', async () => {
    const codigo = crearAlta()
    const correo = correoNuevo()
    const a = datos({ doctorCorreo: correo }), b = datos({ doctorCorreo: correo })
    const rs = await Promise.all([enviar(codigo, a), enviar(codigo, b)])
    assert.equal(rs.filter((r) => r.status === 200).length, 1, JSON.stringify(rs.map((r) => r.cuerpo)))
    assert.equal(clinicasLlamadas(a.nombre) + clinicasLlamadas(b.nombre), 1)
    assert.equal(cuentas(correo), 1)
    assert.equal(sql(`select count(*) from public.miembros m join auth.users u on u.id = m.user_id where lower(u.email) = ${lit(correo)}`), '1', 'la cuenta del ganador sigue con su clínica')
  })

  it('seis envíos a la vez con el mismo enlace y correos distintos: UNA sola invitación en el buzón, UNA clínica, y los otros cinco reciben "enlace que no sirve" sin cuenta ni correo', async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const codigo = crearAlta()
      const envios = Array.from({ length: 6 }, () => datos())
      const rs = await Promise.all(envios.map((d) => enviar(codigo, d)))
      assert.equal(rs.filter((r) => r.status === 200).length, 1, `vuelta ${vuelta}: ${JSON.stringify(rs.map((r) => r.status))}`)
      assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 410 && r.cuerpo.estado === 'no_disponible'), 'los otros reciben la misma respuesta de enlace que no sirve')
      assert.equal(envios.filter((d) => clinicasLlamadas(d.nombre) === 1).length, 1)
      assert.equal(envios.filter((d) => cuentas(d.doctorCorreo) === 1).length, 1, 'una sola cuenta creada')
      let correos = 0
      for (const d of envios) correos += (await (await fetch(`${BUZON}/api/v1/search?query=${encodeURIComponent(`to:${d.doctorCorreo}`)}`)).json()).messages.length
      assert.equal(correos, 1, 'una sola invitación en el buzón (el correo sale antes de responder, así que ya está todo)')
    }
  })

  it('mientras otro envío tiene reservado el enlace, un segundo recibe 410 sin cuenta ni correo; cuando la reserva vence, el enlace vuelve a servir', async () => {
    const codigo = crearAlta()
    sql(`update public.altas set reservado_hasta = now() + interval '2 minutes' where token_hash = ${lit(hashDe(codigo))}`)
    const d = datos()
    assert.equal((await enviar(codigo, d)).status, 410)
    assert.equal(cuentas(d.doctorCorreo), 0)
    assert.equal(clinicasLlamadas(d.nombre), 0)
    sql(`update public.altas set reservado_hasta = now() - interval '1 second' where token_hash = ${lit(hashDe(codigo))}`)
    assert.equal((await enviar(codigo, d)).status, 200)
  })

  it('un correo que ya tiene una cuenta en uso NO se suma: 409, nada creado, ningún correo, y el enlace sigue sirviendo; tras 5 intentos así el enlace se bloquea', async () => {
    const codigo = crearAlta()
    const ajena = await nuevaClinica('doctor') // cuenta con clínica
    const suelta = await cuentaSinClinica() // cuenta confirmada sin clínica (también es "en uso": su dueño no aceptó nada)
    const correoDe = (id) => sql(`select email from auth.users where id = ${lit(id)}`)
    for (const id of [ajena.userId, suelta.userId]) {
      const d = datos({ doctorCorreo: correoDe(id).toUpperCase() }) // mayúsculas: el correo se compara sin importar cómo se escriba
      const clinicasAntes = sql(`select count(*) from public.clinicas`)
      const r = await enviar(codigo, d)
      assert.equal(r.status, 409)
      assert.match(r.cuerpo.mensaje, /no se puede usar/)
      assert.ok(!/cuenta|existe|registrad/i.test(r.cuerpo.mensaje), 'el mensaje no dice si el correo tiene cuenta')
      assert.equal(sql(`select count(*) from public.clinicas`), clinicasAntes)
      assert.equal(sql(`select count(*) from public.miembros where user_id = ${lit(id)}`), id === ajena.userId ? '1' : '0', 'su pertenencia no cambió')
      assert.equal((await correosPara(correoDe(id).toLowerCase())).length, 0, 'no se le mandó nada')
    }
    assert.equal(filaAlta(codigo), 'false|2')
    assert.equal(sql(`select reservado_hasta is null from public.altas where token_hash = ${lit(hashDe(codigo))}`), 't', 'el 409 soltó la reserva')
    for (let i = 0; i < 3; i++) await enviar(codigo, datos({ doctorCorreo: correoDe(ajena.userId) }))
    assert.equal(filaAlta(codigo), 'false|5')
    const bueno = datos()
    assert.equal((await enviar(codigo, bueno)).status, 410, 'con 5 rechazos el enlace ya no sirve ni para un correo bueno')
    assert.equal(clinicasLlamadas(bueno.nombre), 0)
  })

  it('después de un 409 (correo con cuenta) la reserva queda suelta y un envío correcto con el mismo enlace funciona enseguida', async () => {
    const codigo = crearAlta()
    const ajena = await nuevaClinica('doctor')
    const r409 = await enviar(codigo, datos({ doctorCorreo: sql(`select email from auth.users where id = ${lit(ajena.userId)}`) }))
    assert.equal(r409.status, 409)
    const bueno = datos()
    assert.equal((await enviar(codigo, bueno)).status, 200)
    assert.equal(clinicasLlamadas(bueno.nombre), 1)
  })

  it('una invitación vieja que nunca se abrió (cuenta sin confirmar y sin clínica) sí se reutiliza: se le manda el enlace de nuevo', async () => {
    const correo = correoNuevo()
    const primera = crearAlta()
    const d1 = datos({ doctorCorreo: correo })
    // la invitación que quedó sin abrir: la cuenta la creó Auth con una invitación de verdad y no tiene clínica
    const { API, SERVICIO } = await import('../../lib-prueba.mjs')
    const vieja = await fetch(`${API}/auth/v1/invite`, { method: 'POST', headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ email: correo }) })
    assert.equal(vieja.status, 200)
    const idViejo = (await vieja.json()).id
    const r = await enviar(primera, d1)
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(cuentas(correo), 1)
    assert.equal(sql(`select m.user_id::text from public.miembros m join auth.users u on u.id = m.user_id where lower(u.email) = ${lit(correo)}`), idViejo, 'es la misma cuenta, ahora con su clínica')
    assert.ok((await correosPara(correo, 2)).length >= 2, 'recibió la invitación de nuevo')
  })

  it('datos malos (correo sin forma, HTML, vacíos, demasiado largos, varios correos) se rechazan con un mensaje claro y no gastan el enlace ni crean cuenta', async () => {
    const codigo = crearAlta()
    const largo = 'a'.repeat(300)
    const malos = [
      { doctorCorreo: 'no-es-un-correo' }, { doctorCorreo: 'a@b.cr, c@d.cr' }, { doctorCorreo: '' }, { correo: 'sin-arroba' },
      { nombre: '   ' }, { nombre: '<b>Clínica</b>' }, { nombre: largo }, { telefono: 'x'.repeat(61) }, { direccion: '<script>alert(1)</script>' },
      { doctorNombre: '' }, { doctorNombre: 'Dr.\nBcc: otro@x.cr' }, { codigoColegio: 'c'.repeat(41) }, { nombre: 42 },
    ]
    for (const malo of malos) {
      const d = datos(malo)
      const r = await enviar(codigo, d)
      assert.equal(r.status, 400, JSON.stringify(malo))
      assert.ok(r.cuerpo.mensaje)
      assert.equal(cuentas(d.doctorCorreo), 0)
    }
    assert.equal(filaAlta(codigo), 'false|0')
    assert.equal(sql(`select reservado_hasta is null from public.altas where token_hash = ${lit(hashDe(codigo))}`), 't', 'los datos malos se rechazan antes de reservar')
    const noJson = await fetch(fn.url, { method: 'POST', body: 'esto no es json' })
    assert.equal(noJson.status, 410)
    const grande = await fetch(fn.url, { method: 'POST', body: JSON.stringify({ token: codigo, nombre: 'x'.repeat(20000) }) })
    assert.equal(grande.status, 413)
    assert.equal((await enviar(codigo, datos())).status, 200, 'después de tanto dato malo el enlace todavía sirve')
  })

  it('sin APP_URL responde 503 en vez de mandar una invitación que no lleva a ninguna parte, y no crea nada', async () => {
    const codigo = crearAlta()
    const d = datos()
    assert.equal((await enviar(codigo, d, sinUrl)).status, 503)
    assert.equal(clinicasLlamadas(d.nombre), 0)
    assert.equal(cuentas(d.doctorCorreo), 0)
    assert.equal(filaAlta(codigo), 'false|0')
  })

  it('si la base falla DESPUÉS de invitar, no queda clínica ni cuenta huérfana y el enlace sigue sirviendo para reintentar', async () => {
    const codigo = crearAlta()
    const d = datos({ nombre: 'FALLA-PRUEBA-ALTA' })
    sql(`create function public.prueba_alta_falla() returns trigger language plpgsql as $$ begin if new.nombre = 'FALLA-PRUEBA-ALTA' then raise exception 'falla de prueba'; end if; return new; end $$`)
    sql(`create trigger prueba_alta_falla before insert on public.clinicas for each row execute function public.prueba_alta_falla()`)
    try {
      const r = await enviar(codigo, d)
      assert.equal(r.status, 500)
      assert.equal(clinicasLlamadas('FALLA-PRUEBA-ALTA'), 0)
      assert.equal(cuentas(d.doctorCorreo), 0, 'la cuenta recién creada se borró')
      assert.equal(filaAlta(codigo), 'false|0')
    } finally {
      sql(`drop trigger prueba_alta_falla on public.clinicas`)
      sql(`drop function public.prueba_alta_falla()`)
    }
    assert.equal((await enviar(codigo, datos())).status, 200, 'el reintento funciona')
  })

  it('el doctor abre la invitación, elige su contraseña y entra: ve su clínica con el catálogo base', async () => {
    const codigo = crearAlta()
    const d = datos()
    assert.equal((await enviar(codigo, d)).status, 200)
    const [mail] = await correosPara(d.doctorCorreo)
    // El enlace nuevo apunta a la app (?token_hash=...&type=invite); la app lo verifica al tocar "Continuar", aquí se hace lo mismo contra Auth.
    const enlace = mail.Text.match(/https?:\/\/\S+token_hash=\S+/)[0].replace(/[)>\]]+$/, '')
    assert.ok(enlace.startsWith(APP_URL), `el enlace termina en la app: ${enlace}`)
    const { searchParams } = new URL(enlace)
    const verificada = await fetch(`${API}/auth/v1/verify`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ type: searchParams.get('type'), token_hash: searchParams.get('token_hash') }) })
    assert.equal(verificada.status, 200)
    const acceso = (await verificada.json()).access_token
    assert.ok(acceso, 'el enlace trae la sesión')
    const clave = randomBytes(10).toString('hex')
    assert.equal((await fetch(`${API}/auth/v1/user`, { method: 'PUT', headers: { apikey: ANON, authorization: `Bearer ${acceso}`, 'content-type': 'application/json' }, body: JSON.stringify({ password: clave }) })).status, 200)
    const r = await fetch(`${API}/rest/v1/hallazgos?select=id&borrado_en=is.null`, { headers: { apikey: ANON, authorization: `Bearer ${acceso}`, prefer: 'count=exact' } })
    assert.equal((await r.json()).length, 60)
    const yo = await (await fetch(`${API}/rest/v1/miembros?select=rol,clinicas(nombre)`, { headers: { apikey: ANON, authorization: `Bearer ${acceso}` } })).json()
    assert.equal(yo.length, 1)
    assert.equal(yo[0].rol, 'doctor')
    assert.equal(yo[0].clinicas.nombre, d.nombre)
  })
})
