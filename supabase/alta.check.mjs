#!/usr/bin/env node
// Pruebas de la base para el alta de clínicas por enlace (Bloque G, migraciones 0024 y 0025). Por qué importan: el alta crea una clínica con acceso a datos de salud sin que
// nadie con sesión la pida, así que (1) nadie fuera de la llave de servicio puede tocar los enlaces ni las funciones, (2) un enlace sirve UNA vez aunque lleguen dos envíos a la vez,
// (3) si algo falla no queda una clínica a medias, y (4) la clínica nueva nace con el catálogo base y sin ver nada de las otras.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { API, SERVICIO, CLINICA_A, sql, lit, api, filasDe, nuevaClinica, cuentaSinClinica } from './lib-prueba.mjs'

const codigoNuevo = () => randomBytes(32).toString('base64url')
const hashDe = (c) => createHash('sha256').update(c).digest('hex')
/** Crea un enlace de alta directo en la base (lo que hace scripts/enlace-alta.mjs). `vence`: expresión SQL de la fecha de vencimiento. */
function crearAlta({ nombre = 'Clínica de alta de prueba', vence = "now() + interval '7 days'" } = {}) {
  const codigo = codigoNuevo()
  sql(`insert into public.altas (token_hash, nombre_sugerido, vence_en) values (${lit(hashDe(codigo))}, ${lit(nombre)}, ${vence})`)
  return codigo
}
const reservar = (codigo) => sql(`select public.alta_reservar(${lit(hashDe(codigo))})`) === 't'
/** Lo que hace la función alta-clinica: reserva el enlace y luego crea. */
const crear = (codigo, usuario, extra = {}) => (reservar(codigo), sql(`select public.alta_crear_clinica(${lit(hashDe(codigo))}, ${lit(usuario)}, ${lit(extra.nombre ?? `Alta ${randomUUID().slice(0, 8)}`)}, '2556-0000', 'Calle 1', 'clinica@ejemplo.test', 'Dra. Prueba', '12345')`))
const cuenta = (clinica, tabla) => Number(sql(`select count(*) from public.${tabla} where clinica_id = ${lit(clinica)} and borrado_en is null`))
const llamarRpc = (nombre, cuerpo, token) => fetch(`${API}/rest/v1/rpc/${nombre}`, { method: 'POST', headers: { apikey: token, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })

describe('altas: solo la llave de servicio toca los enlaces', () => {
  let usuario
  before(async () => { usuario = await nuevaClinica('doctor') })

  it('el enlace se guarda como hash: el código que viaja en el enlace no está en ninguna parte de la tabla', () => {
    const codigo = crearAlta()
    assert.equal(sql(`select count(*) from public.altas where token_hash = ${lit(hashDe(codigo))}`), '1')
    assert.equal(sql(`select count(*) from public.altas altas where altas::text like ${lit(`%${codigo}%`)}`), '0')
    assert.throws(() => sql(`insert into public.altas (token_hash, nombre_sugerido) values (${lit(codigo)}, 'x')`), /check|violates/i, 'un código en claro no cabe: la tabla exige un hash de 64 hexadecimales')
  })

  it('quien ingresó a la app (doctor de otra clínica) no ve, crea ni cambia enlaces', async () => {
    crearAlta()
    assert.equal(filasDe(await api('GET', '/rest/v1/altas?select=*', { token: usuario.token })).length, 0)
    const crea = await api('POST', '/rest/v1/altas', { token: usuario.token, cuerpo: { token_hash: hashDe(codigoNuevo()), nombre_sugerido: 'Intruso' } })
    assert.ok(crea.status >= 400, 'insertar se rechaza')
    const cambia = await api('PATCH', '/rest/v1/altas?usado_en=is.null', { token: usuario.token, cuerpo: { vence_en: '2099-01-01' } })
    assert.ok(cambia.status >= 400 || filasDe(cambia).length === 0)
    assert.equal(sql(`select count(*) from public.altas where nombre_sugerido = 'Intruso' or vence_en > now() + interval '8 days'`), '0')
  })

  it('sin sesión (clave pública) tampoco: ni leer, ni crear, ni llamar a las funciones del alta', async () => {
    assert.ok((await api('GET', '/rest/v1/altas?select=*')).status >= 400 || filasDe(await api('GET', '/rest/v1/altas?select=*')).length === 0)
    const { ANON } = await import('./lib-prueba.mjs')
    for (const [f, cuerpo] of [
      ['alta_mirar', { hash: hashDe(codigoNuevo()) }],
      ['alta_reservar', { hash: hashDe(codigoNuevo()) }],
      ['alta_soltar', { hash: hashDe(codigoNuevo()) }],
      ['alta_rechazar', { hash: hashDe(codigoNuevo()) }],
      ['alta_crear_clinica', { hash: hashDe(codigoNuevo()), usuario: randomUUID(), p_nombre: 'X', p_contacto: null, p_direccion: null, p_correo: null, p_doctor_nombre: 'X', p_codigo: null }],
      ['cargar_catalogo_base', { clinica: CLINICA_A }],
      ['cargar_valores_base', { clinica: CLINICA_A }],
    ]) {
      for (const token of [ANON, usuario.token]) {
        const r = await llamarRpc(f, cuerpo, token)
        assert.ok([401, 403, 404].includes(r.status), `${f} con ${token === ANON ? 'la clave pública' : 'una sesión'} responde ${r.status}`)
      }
    }
  })

  it('con la llave de servicio sí se pueden llamar (es la que usa la función alta-clinica)', async () => {
    const r = await llamarRpc('alta_mirar', { hash: hashDe(crearAlta({ nombre: 'Se ve con servicio' })) }, SERVICIO)
    assert.equal(r.status, 200)
    assert.equal(await r.json(), 'Se ve con servicio')
  })
})

describe('alta_crear_clinica: todo o nada', () => {
  it('un enlace válido crea la clínica con el catálogo base (mismas cuentas que la base de fábrica), los siete documentos de fábrica (0030) y al doctor, y gasta el enlace', async () => {
    const codigo = crearAlta()
    const doc = await cuentaSinClinica()
    const clinica = crear(codigo, doc.userId, { nombre: 'REA Clínica Base' })
    assert.match(clinica, /^[0-9a-f-]{36}$/)
    assert.equal(sql(`select nombre || '|' || contacto || '|' || direccion || '|' || correo from public.clinicas where id = ${lit(clinica)}`), 'REA Clínica Base|2556-0000|Calle 1|clinica@ejemplo.test')
    assert.equal(cuenta(clinica, 'hallazgos'), 60)
    assert.equal(cuenta(clinica, 'tratamientos'), 52)
    assert.equal(cuenta(clinica, 'hallazgo_tratamiento'), 99)
    assert.equal(cuenta(clinica, 'tratamiento_tarifa'), 49)
    assert.equal(sql(`select count(*) from public.tratamientos where clinica_id = ${lit(clinica)} and precio > 0 and precio_es_ejemplo`), '52', 'todos con precio de ejemplo marcado como tal')
    assert.equal(sql(`select string_agg(clave, ',' order by clave) from public.anexos where clinica_id = ${lit(clinica)}`), 'aviso-informativo,consentimiento-endodoncia,consentimiento-implantes,consentimiento-ortodoncia,garantias,opciones-pago,programa-mantenimiento')
    assert.equal(sql(`select rol || '|' || nombre || '|' || codigo_colegio from public.miembros where clinica_id = ${lit(clinica)} and user_id = ${lit(doc.userId)} and borrado_en is null`), 'doctor|Dra. Prueba|12345')
    assert.equal(sql(`select (usado_en is not null)::text || '|' || (clinica_id = ${lit(clinica)})::text from public.altas where token_hash = ${lit(hashDe(codigo))}`), 'true|true')
    assert.equal(sql(`select count(*) from public.bitacora where clinica_id = ${lit(clinica)} and tabla = 'clinicas' and accion = 'insert'`), '1', 'la creación queda en la bitácora')
  })

  it('el catálogo base de la clínica nueva tiene los mismos nombres y precios de ejemplo que el de Clínica Dental Demo recién cargado (no se copia lo que ellos editaron)', async () => {
    const clinica = crear(crearAlta(), (await cuentaSinClinica()).userId)
    const firma = (c, t) => sql(`select md5(string_agg(${t === 'h' ? 'grupo || nombre || usa_dientes || usa_caras || texto_paciente || coalesce(pestana, \'\') || coalesce(opcion_tipo, \'\') || array_to_string(opciones, \',\') || coalesce(dibujo, \'\') || libre' : 'grupo || nombre || unidad || texto_paciente'}, '|' order by nombre)) from public.${t === 'h' ? 'hallazgos' : 'tratamientos'} where clinica_id = ${lit(c)} and borrado_en is null`)
    assert.equal(firma(clinica, 'h'), firma(CLINICA_A, 'h'))
    assert.equal(firma(clinica, 't'), firma(CLINICA_A, 't'))
  })

  it('cargar el catálogo base dos veces no duplica nada (la función respeta lo que la clínica ya tiene)', async () => {
    const clinica = crear(crearAlta(), (await cuentaSinClinica()).userId)
    sql(`select public.cargar_catalogo_base(${lit(clinica)})`)
    assert.equal(cuenta(clinica, 'hallazgos'), 60)
    assert.equal(cuenta(clinica, 'tratamientos'), 52)
    assert.equal(cuenta(clinica, 'hallazgo_tratamiento'), 99)
  })

  it('dar de alta una clínica no devuelve las tarifas del Colegio a valores viejos: una tarifa ya actualizada se queda como está', async () => {
    const antes = sql(`select minimo from public.tarifas_colegio where codigo = '1.1'`)
    sql(`update public.tarifas_colegio set minimo = minimo + 1000 where codigo = '1.1'`)
    try {
      crear(crearAlta(), (await cuentaSinClinica()).userId)
      assert.equal(sql(`select minimo from public.tarifas_colegio where codigo = '1.1'`), String(Number(antes) + 1000))
    } finally { sql(`update public.tarifas_colegio set minimo = ${Number(antes)} where codigo = '1.1'`) }
  })

  it('un segundo uso del mismo enlace se rechaza y no crea nada', async () => {
    const codigo = crearAlta()
    crear(codigo, (await cuentaSinClinica()).userId)
    const otro = await cuentaSinClinica()
    const antes = sql(`select count(*) from public.clinicas`)
    assert.throws(() => crear(codigo, otro.userId), /enlace_no_disponible/)
    assert.equal(sql(`select count(*) from public.clinicas`), antes)
  })

  it('un enlace vencido, uno inventado y uno con 5 rechazos se rechazan igual', async () => {
    const doc = await cuentaSinClinica()
    const antes = sql(`select count(*) from public.clinicas`)
    assert.throws(() => crear(crearAlta({ vence: "now() - interval '1 minute'" }), doc.userId), /enlace_no_disponible/)
    assert.throws(() => crear(codigoNuevo(), doc.userId), /enlace_no_disponible/)
    const bloqueado = crearAlta()
    for (let i = 0; i < 5; i++) sql(`select public.alta_rechazar(${lit(hashDe(bloqueado))})`)
    assert.equal(sql(`select coalesce(public.alta_mirar(${lit(hashDe(bloqueado))}), 'nada')`), 'nada')
    assert.throws(() => crear(bloqueado, doc.userId), /enlace_no_disponible/)
    assert.equal(sql(`select count(*) from public.clinicas`), antes)
    assert.equal(sql(`select coalesce(public.alta_mirar(${lit(hashDe(codigoNuevo()))}), 'nada')`), 'nada')
  })

  it('si un paso falla (la cuenta no existe) se deshace TODO: ni clínica, ni catálogo, ni enlace gastado', () => {
    const codigo = crearAlta()
    const clinicasAntes = sql(`select count(*) from public.clinicas`)
    const hallazgosAntes = sql(`select count(*) from public.hallazgos`)
    assert.throws(() => crear(codigo, randomUUID(), { nombre: 'Clínica fantasma' }), /foreign key|miembros_user_id_fkey/i)
    assert.equal(sql(`select count(*) from public.clinicas`), clinicasAntes)
    assert.equal(sql(`select count(*) from public.hallazgos`), hallazgosAntes)
    assert.equal(sql(`select usado_en is null from public.altas where token_hash = ${lit(hashDe(codigo))}`), 't', 'el enlace sigue sirviendo para reintentar')
  })

  it('una cuenta que ya pertenece a una clínica no se suma a otra por esta vía', async () => {
    const codigo = crearAlta()
    const existente = await nuevaClinica('asistente')
    assert.throws(() => crear(codigo, existente.userId, { nombre: 'No debe nacer' }), /cuenta_en_uso/)
    assert.equal(sql(`select count(*) from public.clinicas where nombre = 'No debe nacer'`), '0')
    assert.equal(sql(`select usado_en is null from public.altas where token_hash = ${lit(hashDe(codigo))}`), 't')
  })

  it('dos envíos a la vez con el mismo enlace crean UNA sola clínica (el segundo espera, ve el enlace gastado y se rechaza)', async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const codigo = crearAlta()
      reservar(codigo) // los dos llaman a la transacción final con la misma reserva (lo que pasaría si la reserva vence justo entre dos envíos)
      const [a, b] = await Promise.all([cuentaSinClinica(), cuentaSinClinica()])
      const nombre = `Carrera ${randomUUID().slice(0, 8)}`
      const intentar = (u) => llamarRpc('alta_crear_clinica', { hash: hashDe(codigo), usuario: u, p_nombre: nombre, p_contacto: null, p_direccion: null, p_correo: null, p_doctor_nombre: 'Dr.', p_codigo: null }, SERVICIO)
      const [ra, rb] = await Promise.all([intentar(a.userId), intentar(b.userId)])
      assert.deepEqual([ra.status, rb.status].sort(), [200, 400], `vuelta ${vuelta}: uno pasa y el otro se rechaza`)
      assert.equal(sql(`select count(*) from public.clinicas where nombre = ${lit(nombre)}`), '1')
      assert.equal(sql(`select count(*) from public.miembros m join public.clinicas c on c.id = m.clinica_id where c.nombre = ${lit(nombre)}`), '1')
    }
  })
})

describe('alta_reservar: un solo envío a la vez puede invitar', () => {
  it('seis reservas simultáneas del mismo enlace: solo una gana; las otras reciben false (por eso no mandan correo)', async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const codigo = crearAlta()
      const rs = await Promise.all(Array.from({ length: 6 }, () => llamarRpc('alta_reservar', { hash: hashDe(codigo) }, SERVICIO).then((r) => r.json())))
      assert.equal(rs.filter((x) => x === true).length, 1, `vuelta ${vuelta}: ${JSON.stringify(rs)}`)
    }
  })

  it('soltar la reserva deja reservar de nuevo; una reserva vencida (más de 2 minutos) también', () => {
    const codigo = crearAlta()
    assert.equal(reservar(codigo), true)
    assert.equal(reservar(codigo), false)
    sql(`select public.alta_soltar(${lit(hashDe(codigo))})`)
    assert.equal(reservar(codigo), true)
    sql(`update public.altas set reservado_hasta = now() - interval '1 second' where token_hash = ${lit(hashDe(codigo))}`)
    assert.equal(reservar(codigo), true)
    assert.equal(sql(`select round(extract(epoch from reservado_hasta - now()) / 60) from public.altas where token_hash = ${lit(hashDe(codigo))}`), '2', 'la reserva dura 2 minutos')
  })

  it('no se reserva un enlace usado, vencido, bloqueado ni inventado', async () => {
    const usado = crearAlta()
    crear(usado, (await cuentaSinClinica()).userId)
    const bloqueado = crearAlta()
    for (let i = 0; i < 5; i++) sql(`select public.alta_rechazar(${lit(hashDe(bloqueado))})`)
    for (const c of [usado, bloqueado, crearAlta({ vence: "now() - interval '1 minute'" }), codigoNuevo()]) assert.equal(reservar(c), false)
  })

  it('crear la clínica sin haber reservado, o con la reserva vencida, se rechaza y no crea nada', async () => {
    const doc = await cuentaSinClinica()
    const antes = sql(`select count(*) from public.clinicas`)
    const sinReserva = crearAlta()
    const llamar = (c) => sql(`select public.alta_crear_clinica(${lit(hashDe(c))}, ${lit(doc.userId)}, 'No debe nacer', null, null, null, 'Dr.', null)`)
    assert.throws(() => llamar(sinReserva), /enlace_no_disponible/)
    const vencida = crearAlta()
    reservar(vencida)
    sql(`update public.altas set reservado_hasta = now() - interval '1 second' where token_hash = ${lit(hashDe(vencida))}`)
    assert.throws(() => llamar(vencida), /enlace_no_disponible/)
    assert.equal(sql(`select count(*) from public.clinicas`), antes)
  })
})

describe('la clínica nacida del alta no ve nada de las otras', () => {
  it('el doctor nuevo entra a SU clínica con el catálogo base y no lee filas de Clínica Dental Demo ni de otra clínica (clínicas, miembros, pacientes, planes, anexos, bitácora, catálogo)', async () => {
    const otra = await nuevaClinica('doctor')
    sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(CLINICA_A)}, 'Paciente de otra clínica')`)
    const doc = await cuentaSinClinica()
    const clinica = crear(crearAlta(), doc.userId, { nombre: 'REA Aislada' })
    const ver = async (tabla) => filasDe(await api('GET', `/rest/v1/${tabla}?select=*&limit=1000`, { token: doc.token }))
    assert.deepEqual((await ver('clinicas')).map((c) => c.id), [clinica])
    for (const tabla of ['miembros', 'hallazgos', 'tratamientos', 'hallazgo_tratamiento', 'tratamiento_tarifa', 'anexos', 'pacientes', 'planes', 'bitacora']) {
      const filas = await ver(tabla)
      assert.ok(filas.every((f) => f.clinica_id === clinica), `${tabla}: solo filas de su clínica`)
    }
    assert.equal((await ver('hallazgos')).length, 60)
    assert.equal((await ver('tratamientos')).length, 52)
    assert.equal((await ver('anexos')).length, 7)
    assert.equal((await ver('pacientes')).length, 0)
    // y no puede escribir en la ajena
    const escribe = await api('POST', '/rest/v1/hallazgos', { token: doc.token, cuerpo: { clinica_id: otra.clinicaId, grupo: 'x', nombre: 'Intruso' } })
    assert.ok(escribe.status >= 400)
    const lee = await api('GET', `/rest/v1/tratamientos?clinica_id=eq.${CLINICA_A}&select=id`, { token: doc.token })
    assert.equal(filasDe(lee).length, 0)
  })
})
