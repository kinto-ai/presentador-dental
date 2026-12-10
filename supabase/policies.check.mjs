#!/usr/bin/env node
// Pruebas de las políticas de acceso de la base (Bloque 0). Por qué importan: los datos de salud de cada clínica
// no pueden verse ni tocarse desde otra; nada se borra de verdad (el Código de Ética pide guardar 5 años) y la bitácora
// tiene que decir quién cambió qué (lo pide la norma de habilitación).
// Corre contra Supabase LOCAL (Docker) y escribe datos, nunca contra el proyecto remoto:
//   cd app && supabase start && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { CLINICA_A, DOCTOR_A, ASISTENTE_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, sumarUsuario, nuevaClinica } from './lib-prueba.mjs'

describe('base: acceso por clínica, borrado suave y bitácora', () => {
  let doctorA, asistenteA, B

  before(async () => {
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  it('un usuario lee su clínica, sus compañeros y su bitácora, y nada de otra clínica', async () => {
    const clinicas = filasDe(await api('GET', '/rest/v1/clinicas?select=id,nombre', { token: doctorA }))
    assert.deepEqual(clinicas.map((c) => c.id), [CLINICA_A])
    assert.equal(clinicas[0].nombre, 'Clínica Dental Demo')

    const miembros = filasDe(await api('GET', '/rest/v1/miembros?select=user_id,clinica_id,rol', { token: doctorA }))
    assert.deepEqual(miembros.map((m) => m.user_id).sort(), [ASISTENTE_A, DOCTOR_A].sort())
    assert.ok(miembros.every((m) => m.clinica_id === CLINICA_A))

    const bitacora = filasDe(await api('GET', '/rest/v1/bitacora?select=clinica_id', { token: doctorA }))
    assert.ok(bitacora.length > 0, 'la semilla debería haber dejado filas en la bitácora de su clínica')
    assert.ok(bitacora.every((b) => b.clinica_id === CLINICA_A))
  })

  it('sin sesión no se ve ninguna tabla', async () => {
    for (const tabla of ['clinicas', 'miembros', 'bitacora']) {
      assert.equal(filasDe(await api('GET', `/rest/v1/${tabla}?select=*`)).length, 0, tabla)
    }
  })

  it('un usuario de la clínica A no escribe filas de la clínica B', async () => {
    const nombreAntes = sql(`select nombre from public.clinicas where id = ${lit(B.clinicaId)}`)
    const cambio = await api('PATCH', `/rest/v1/clinicas?id=eq.${B.clinicaId}`, { token: doctorA, cuerpo: { nombre: 'Hackeada' } })
    assert.equal(filasDe(cambio).length, 0)
    assert.equal(sql(`select nombre from public.clinicas where id = ${lit(B.clinicaId)}`), nombreAntes)

    const meterse = await api('POST', '/rest/v1/miembros', { token: doctorA, cuerpo: { user_id: ASISTENTE_A, clinica_id: B.clinicaId, rol: 'doctor' } })
    assert.ok(meterse.status >= 400, `debió rechazarse, dio ${meterse.status}`)
    const mudarse = await api('PATCH', `/rest/v1/miembros?user_id=eq.${DOCTOR_A}`, { token: doctorA, cuerpo: { clinica_id: B.clinicaId } })
    assert.ok(mudarse.status >= 400 || filasDe(mudarse).length === 0, 'no debió dejar mudar su fila a otra clínica')
    assert.equal(sql(`select count(*) from public.miembros where user_id = ${lit(DOCTOR_A)} and clinica_id = ${lit(B.clinicaId)}`), '0')

    const bitacoraAjena = await api('GET', `/rest/v1/bitacora?clinica_id=eq.${B.clinicaId}`, { token: doctorA })
    assert.equal(filasDe(bitacoraAjena).length, 0)
    const falsa = await api('POST', '/rest/v1/bitacora', { token: doctorA, cuerpo: { clinica_id: CLINICA_A, tabla: 'clinicas', fila_id: CLINICA_A, accion: 'update' } })
    assert.ok(falsa.status >= 400, 'nadie escribe la bitácora a mano')
  })

  it('un asistente no puede darse el rol de doctor ni sumar gente a la clínica', async () => {
    const subir = await api('PATCH', `/rest/v1/miembros?user_id=eq.${ASISTENTE_A}`, { token: asistenteA, cuerpo: { rol: 'doctor' } })
    assert.ok(subir.status >= 400 || filasDe(subir).length === 0)
    assert.equal(sql(`select rol from public.miembros where user_id = ${lit(ASISTENTE_A)}`), 'asistente')
  })

  it('borrar no elimina: el usuario no puede, y un DELETE de la base solo marca borrado_en', async () => {
    const C = await nuevaClinica()
    const intento = await api('DELETE', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token: C.token })
    assert.ok(intento.status >= 400 || filasDe(intento).length === 0)
    assert.equal(sql(`select count(*) from public.clinicas where id = ${lit(C.clinicaId)}`), '1')

    sql(`delete from public.clinicas where id = ${lit(C.clinicaId)}`)
    assert.equal(sql(`select count(*) from public.clinicas where id = ${lit(C.clinicaId)}`), '1', 'la fila sigue existiendo')
    assert.notEqual(sql(`select borrado_en from public.clinicas where id = ${lit(C.clinicaId)}`), '', 'y quedó marcada con borrado_en')
  })

  it('marcar borrado_en es un update normal (lo hace un doctor) y quien está borrado pierde el acceso', async () => {
    const C = await nuevaClinica()
    const asistente = await sumarUsuario(C.clinicaId, 'asistente') // el único doctor de la clínica no puede desactivarse (0020); la prueba usa a la asistente
    const marca = await api('PATCH', `/rest/v1/miembros?user_id=eq.${asistente.userId}`, { token: C.token, cuerpo: { borrado_en: new Date().toISOString() } })
    assert.equal(filasDe(marca).length, 1)
    assert.equal(filasDe(await api('GET', '/rest/v1/clinicas?select=id', { token: asistente.token })).length, 0, 'sin membresía vigente no ve su clínica')
  })

  it('cada update deja una fila en la bitácora con antes, después y quién lo hizo', async () => {
    const C = await nuevaClinica()
    const nombreAntes = sql(`select nombre from public.clinicas where id = ${lit(C.clinicaId)}`)
    const r = await api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token: C.token, cuerpo: { nombre: 'Nombre nuevo', vigencia_dias: 45 } })
    assert.equal(filasDe(r).length, 1)

    const filas = filasDe(await api('GET', `/rest/v1/bitacora?clinica_id=eq.${C.clinicaId}&tabla=eq.clinicas&accion=eq.update`, { token: C.token }))
    assert.equal(filas.length, 1)
    assert.equal(filas[0].user_id, C.userId)
    assert.equal(filas[0].fila_id, C.clinicaId)
    assert.equal(filas[0].antes.nombre, nombreAntes)
    assert.equal(filas[0].antes.vigencia_dias, 30)
    assert.equal(filas[0].despues.nombre, 'Nombre nuevo')
    assert.equal(filas[0].despues.vigencia_dias, 45)
    assert.ok(filas[0].en)

    const alta = sql(`select count(*) from public.bitacora where clinica_id = ${lit(C.clinicaId)} and tabla = 'clinicas' and accion = 'insert' and antes is null and despues is not null`)
    assert.equal(alta, '1', 'el alta de la clínica también queda anotada')
  })

  it('la bitácora no se edita ni se borra, ni siquiera desde la base', async () => {
    assert.throws(() => sql(`update public.bitacora set accion = 'otra' where clinica_id = ${lit(CLINICA_A)}`), /bit[aá]cora/i)
    assert.throws(() => sql(`delete from public.bitacora where clinica_id = ${lit(CLINICA_A)}`), /bit[aá]cora/i)
    const r = await api('DELETE', `/rest/v1/bitacora?clinica_id=eq.${CLINICA_A}`, { token: doctorA })
    assert.ok(r.status >= 400 || filasDe(r).length === 0)
  })

  it('una clínica borrada ya no da acceso a sus miembros (ni lectura ni escritura)', async () => {
    const C = await nuevaClinica()
    assert.equal(filasDe(await api('GET', '/rest/v1/clinicas?select=id', { token: C.token })).length, 1, 'antes de borrarla sí la ve')
    sql(`update public.clinicas set borrado_en = now() where id = ${lit(C.clinicaId)}`)
    assert.equal(filasDe(await api('GET', '/rest/v1/clinicas?select=id', { token: C.token })).length, 0)
    assert.equal(filasDe(await api('GET', '/rest/v1/miembros?select=user_id', { token: C.token })).length, 0)
    assert.equal(filasDe(await api('GET', '/rest/v1/bitacora?select=id', { token: C.token })).length, 0)
    const cambio = await api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token: C.token, cuerpo: { nombre: 'Revivida' } })
    assert.equal(filasDe(cambio).length, 0)
  })

  it('nadie borra su clínica desde la app: borrado_en de clinicas solo lo cambia la administración', async () => {
    const doctor = await nuevaClinica('doctor')
    const asistente = await sumarUsuario(doctor.clinicaId, 'asistente')
    for (const quien of [asistente, doctor]) {
      const r = await api('PATCH', `/rest/v1/clinicas?id=eq.${doctor.clinicaId}`, { token: quien.token, cuerpo: { borrado_en: new Date().toISOString() } })
      assert.ok(r.status >= 400 || filasDe(r).length === 0, 'el PATCH de borrado_en debió rechazarse')
      assert.equal(sql(`select borrado_en is null from public.clinicas where id = ${lit(doctor.clinicaId)}`), 't')
      for (const q of [asistente, doctor]) {
        assert.equal(filasDe(await api('GET', '/rest/v1/clinicas?select=id', { token: q.token })).length, 1, 'la clínica sigue visible para los dos')
      }
    }
    // lo demás de la clínica lo edita el doctor (la asistente no: 0020)
    const ok = await api('PATCH', `/rest/v1/clinicas?id=eq.${doctor.clinicaId}`, { token: doctor.token, cuerpo: { correo: 'nuevo@ejemplo.test' } })
    assert.equal(filasDe(ok).length, 1)
    // y la administración (sin sesión de usuario) sí puede borrarla
    sql(`update public.clinicas set borrado_en = now() where id = ${lit(doctor.clinicaId)}`)
    assert.equal(sql(`select borrado_en is not null from public.clinicas where id = ${lit(doctor.clinicaId)}`), 't')
  })

  it('un DELETE de la base deja en la bitácora un update con borrado_en vacío antes y lleno después', async () => {
    const C = await nuevaClinica()
    sql(`delete from public.clinicas where id = ${lit(C.clinicaId)}`)
    const n = sql(`select count(*) from public.bitacora where clinica_id = ${lit(C.clinicaId)} and tabla = 'clinicas' and accion = 'update' and antes->>'borrado_en' is null and despues->>'borrado_en' is not null`)
    assert.equal(n, '1')
  })

  it('un update que no cambia nada no ensucia la bitácora', async () => {
    const C = await nuevaClinica()
    const cuenta = () => sql(`select count(*) from public.bitacora where clinica_id = ${lit(C.clinicaId)} and accion = 'update'`)
    const antes = cuenta()
    sql(`update public.clinicas set nombre = nombre where id = ${lit(C.clinicaId)}`)
    assert.equal(cuenta(), antes)
  })

  it('las funciones de acceso no las ejecuta quien no ha ingresado', () => {
    for (const f of ['public.es_miembro(uuid)', 'public.es_doctor(uuid)']) {
      assert.equal(sql(`select has_function_privilege('anon', '${f}', 'execute')`), 'f', f)
      assert.equal(sql(`select has_function_privilege('authenticated', '${f}', 'execute')`), 't', f)
    }
  })
})

// Receta por tabla: cada tabla que se sume en los bloques siguientes tiene que cumplirla, o esta prueba falla.
// Por qué: una tabla nueva sin RLS, sin borrado suave o sin bitácora es un hueco de privacidad o de auditoría que nadie ve a simple vista.
// Excepciones: cada una dice qué parte de la receta se salta y por qué. Lo que no se nombra, se exige.
const EXCEPCIONES = {
  bitacora: { sinBorradoNiTriggers: 'es solo-agregar: no se borra ni se anota a sí misma' },
  // Bloque 1: tabla común a todas las clínicas (referencia del Colegio), solo lectura para autenticados, sin clinica_id ni borrado.
  // Bloque 5 (0016): registro interno de números reservados; solo lo escribe reservar_numero, nadie lo lee desde la app, y el número queda en planes (con su bitácora).
  numeros_reservados: { sinBorradoNiTriggers: 'interna: solo reservar_numero escribe; sin permisos para la app' },
  // Bloque G (0025): enlaces de alta de clínicas nuevas; solo la llave de servicio los toca (RLS sin políticas, sin permisos para la app). Un enlace nunca se borra: queda usado o vencido.
  altas: { sinBorradoNiTriggers: 'interna: solo la llave de servicio; el enlace queda usado o vencido, no se borra' },
  // v1.3.0 (0026): historial de cada plan (envíos, aperturas, respuestas del paciente, correcciones). Solo se agrega: RLS sin política de update ni delete, y la app no tiene esos permisos.
  plan_eventos: { sinBorradoNiTriggers: 'historial: solo se agrega, nadie lo actualiza ni lo borra' },
  // Tanda 13 (0033): qué correos de acompañamiento ya salieron por clínica; solo la llave de servicio (RLS sin políticas, sin permisos para la app).
  correos_clinica: { sinBorradoNiTriggers: 'interna: solo la llave de servicio; es el registro de lo enviado, no se borra' },
  tarifas_colegio: { sinClinicaId: true, sinBorradoNiTriggers: 'tabla común de referencia, solo lectura' },
}
describe('receta por tabla de public', () => {
  const tablas = sql(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`).split('\n').filter(Boolean)
  const definiciones = (t, funcion) => sql(`select pg_get_triggerdef(g.oid) from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgrelid = 'public.${t}'::regclass and not g.tgisinternal and p.proname = '${funcion}'`).split('\n').filter(Boolean)
  const tieneColumna = (t, col) => sql(`select count(*) from information_schema.columns where table_schema = 'public' and table_name = '${t}' and column_name = '${col}'`) === '1'

  it('hay tablas que revisar', () => assert.ok(tablas.includes('clinicas') && tablas.length >= 3))
  for (const t of tablas) {
    it(`${t}: RLS activo y sin permisos para anon`, () => {
      assert.equal(sql(`select relrowsecurity from pg_class where oid = 'public.${t}'::regclass`), 't')
      for (const permiso of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) {
        assert.equal(sql(`select has_table_privilege('anon', 'public.${t}', '${permiso}')`), 'f', `anon tiene ${permiso}`)
      }
    })
    it(`${t}: clínica, borrado suave y bitácora`, () => {
      const ex = EXCEPCIONES[t] ?? {}
      if (!ex.sinClinicaId && t !== 'clinicas') assert.ok(tieneColumna(t, 'clinica_id'), 'falta clinica_id')
      if (ex.sinBorradoNiTriggers) return
      assert.ok(tieneColumna(t, 'borrado_en'), 'falta borrado_en')
      // Momento y evento importan: la bitácora va DESPUÉS de insertar/actualizar (ya con el dato final) y el borrado suave ANTES de borrar (para cancelarlo).
      assert.ok(definiciones(t, 'registrar_bitacora').some((d) => /AFTER INSERT OR UPDATE .*FOR EACH ROW/.test(d)), 'registrar_bitacora debe ser AFTER INSERT OR UPDATE, por fila')
      assert.ok(definiciones(t, 'borrar_suave').some((d) => /BEFORE DELETE .*FOR EACH ROW/.test(d)), 'borrar_suave debe ser BEFORE DELETE, por fila')
    })
  }
})

// Bloque D (0020): quién puede cambiar qué. Por qué: el precio y el catálogo salen en el presupuesto que firma el doctor; si la asistente los pudiera
// cambiar llamando directo a la API, la pantalla de solo lectura no protegería nada. La asistente sí arma pacientes y planes, y los manda a aprobar.
describe('permisos por rol: la asistente arma planes, solo el doctor cambia catálogo, ajustes y usuarios', () => {
  let doctorA, asistenteA
  const sinEfecto = (r) => r.status >= 400 || filasDe(r).length === 0
  const guid = () => crypto.randomUUID()
  before(async () => {
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('la asistente no puede cambiar un precio ni un texto del catálogo, ni crear tratamientos; el doctor sí', async () => {
    const id = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Resina simple' and borrado_en is null`)
    const antes = sql(`select precio from public.tratamientos where id = ${lit(id)}`)
    assert.ok(sinEfecto(await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: asistenteA, cuerpo: { precio: 1 } })))
    assert.ok(sinEfecto(await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: asistenteA, cuerpo: { borrado_en: new Date().toISOString() } })), 'ni borrarlo')
    assert.equal(sql(`select precio from public.tratamientos where id = ${lit(id)}`), antes, 'el precio sigue igual')
    const nuevo = { clinica_id: CLINICA_A, grupo: 'Prueba', unidad: 'unidad', precio: 1000 }
    assert.ok((await api('POST', '/rest/v1/tratamientos', { token: asistenteA, cuerpo: { ...nuevo, nombre: `Intento ${guid().slice(0, 6)}` } })).status >= 400)
    const ok = await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: doctorA, cuerpo: { precio: Number(antes) } })
    assert.equal(filasDe(ok).length, 1, 'el doctor sí edita el catálogo')
    const propia = await nuevaClinica('doctor') // el doctor crea en una clínica propia: el catálogo de la semilla lo cuentan otras pruebas
    assert.equal((await api('POST', '/rest/v1/tratamientos', { token: propia.token, cuerpo: { ...nuevo, clinica_id: propia.clinicaId, nombre: `Doctor ${guid().slice(0, 6)}` } })).status, 201)
  })

  it('la asistente no puede cambiar hallazgos, sus tratamientos sugeridos ni las tarifas ligadas; el doctor sí', async () => {
    const h = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Caries' and borrado_en is null`)
    const t = sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Resina simple' and borrado_en is null`)
    assert.ok(sinEfecto(await api('PATCH', `/rest/v1/hallazgos?id=eq.${h}`, { token: asistenteA, cuerpo: { texto_paciente: 'Cambiado por la asistente' } })))
    assert.notEqual(sql(`select texto_paciente from public.hallazgos where id = ${lit(h)}`), 'Cambiado por la asistente')
    assert.ok((await api('POST', '/rest/v1/hallazgos', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, grupo: 'Prueba', nombre: `Intento ${guid().slice(0, 6)}` } })).status >= 400)
    const vinculos = sql(`select count(*) from public.hallazgo_tratamiento where clinica_id = ${lit(CLINICA_A)}`)
    const tarifa = sql(`select codigo from public.tarifas_colegio limit 1`)
    assert.ok((await api('POST', '/rest/v1/hallazgo_tratamiento', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, hallazgo_id: h, tratamiento_id: t } })).status >= 400)
    assert.ok((await api('POST', '/rest/v1/tratamiento_tarifa', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, tratamiento_id: t, tarifa_codigo: tarifa } })).status >= 400)
    assert.ok(sinEfecto(await api('PATCH', `/rest/v1/hallazgo_tratamiento?clinica_id=eq.${CLINICA_A}`, { token: asistenteA, cuerpo: { borrado_en: new Date().toISOString() } })), 'ni quitar sugerencias')
    assert.equal(sql(`select count(*) from public.hallazgo_tratamiento where clinica_id = ${lit(CLINICA_A)}`), vinculos)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/hallazgos?id=eq.${h}`, { token: doctorA, cuerpo: { texto_paciente: sql(`select texto_paciente from public.hallazgos where id = ${lit(h)}`) } })).length, 1, 'el doctor sí')
  })

  it('la asistente no puede cambiar los ajustes de la clínica (nombre, color, impuestos, vigencia, logo); el doctor sí', async () => {
    const antes = sql(`select nombre || '|' || coalesce(texto_impuestos, '') || '|' || vigencia_dias from public.clinicas where id = ${lit(CLINICA_A)}`)
    for (const cambio of [{ nombre: 'Hackeada' }, { texto_impuestos: 'Sin impuestos' }, { vigencia_dias: 1 }, { color: '#000000' }, { logo_path: `${CLINICA_A}/logo/otro.png` }]) {
      assert.ok(sinEfecto(await api('PATCH', `/rest/v1/clinicas?id=eq.${CLINICA_A}`, { token: asistenteA, cuerpo: cambio })), JSON.stringify(cambio))
    }
    assert.equal(sql(`select nombre || '|' || coalesce(texto_impuestos, '') || '|' || vigencia_dias from public.clinicas where id = ${lit(CLINICA_A)}`), antes)
    const nombre = sql(`select nombre from public.clinicas where id = ${lit(CLINICA_A)}`)
    assert.equal(filasDe(await api('PATCH', `/rest/v1/clinicas?id=eq.${CLINICA_A}`, { token: doctorA, cuerpo: { nombre } })).length, 1)
  })

  it('la asistente no puede sumar gente, cambiar roles, nombres ni códigos del Colegio de nadie (ni los suyos)', async () => {
    assert.ok((await api('POST', '/rest/v1/miembros', { token: asistenteA, cuerpo: { user_id: DOCTOR_A, clinica_id: CLINICA_A, rol: 'asistente' } })).status >= 400)
    for (const user of [ASISTENTE_A, DOCTOR_A]) {
      assert.ok(sinEfecto(await api('PATCH', `/rest/v1/miembros?user_id=eq.${user}`, { token: asistenteA, cuerpo: { codigo_colegio: '000', nombre: 'Cambiado' } })))
    }
    assert.equal(sql(`select count(*) from public.miembros where clinica_id = ${lit(CLINICA_A)} and (nombre = 'Cambiado' or codigo_colegio = '000')`), '0')
  })

  it('la asistente sí crea pacientes, planes, etapas, líneas (también libres) y plantillas: su trabajo no se bloquea', async () => {
    const pac = await api('POST', '/rest/v1/pacientes', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })
    assert.equal(pac.status, 201)
    const plan = await api('POST', '/rest/v1/planes', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.cuerpo[0].id } })
    assert.equal(plan.status, 201)
    const etapa = await api('POST', '/rest/v1/etapas', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.cuerpo[0].id, orden: 1, nombre: 'Etapa 1' } })
    assert.equal(etapa.status, 201)
    const libre = await api('POST', '/rest/v1/items', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.cuerpo[0].id, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1, orden: 1 } })
    assert.equal(libre.status, 201, JSON.stringify(libre.cuerpo))
    const plantilla = await api('POST', '/rest/v1/plantillas', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, nombre: `Plantilla ${guid().slice(0, 6)}`, contenido: { etapas: [] } } })
    assert.equal(plantilla.status, 201)
    const aprobacion = await api('PATCH', `/rest/v1/planes?id=eq.${plan.cuerpo[0].id}`, { token: asistenteA, cuerpo: { estado: 'por_aprobar' } })
    assert.equal(filasDe(aprobacion).length, 1, 'puede mandarlo a aprobar')
    assert.ok(sinEfecto(await api('PATCH', `/rest/v1/planes?id=eq.${plan.cuerpo[0].id}`, { token: asistenteA, cuerpo: { estado: 'aprobado' } })), 'pero no aprobarlo')
  })
})
