#!/usr/bin/env node
// Tandas 5 y 11 (migración 0030): "Editar descripciones" y la biblioteca de documentos. Por qué importan: lo que el doctor edita sale impreso en el papel del paciente.
// Si la asistente pudiera reescribir un texto llamando a la API, si "volver al original" volviera a algo que alguien pudo falsificar, si actualizar una clínica ya
// en uso le pisara un texto editado, le duplicara un documento o le reviviera uno que archivó, la clínica respondería por un texto que el doctor no aprobó.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CLINICA_A, sql, lit, api, filasDe, nuevaClinica, sumarUsuario } from './lib-prueba.mjs'

const CONTENIDO = (f) => readFileSync(new URL(`../contenido/${f}`, import.meta.url), 'utf8')
const DOCUMENTOS = {
  'consentimiento-ortodoncia': 'consentimiento-ortodoncia.md', 'opciones-pago': 'opciones-pago.md', 'aviso-informativo': 'aviso-informativo.md',
  'consentimiento-endodoncia': 'consentimiento-endodoncia.md', 'consentimiento-implantes': 'consentimiento-implantes.md', 'garantias': 'garantias.md', 'programa-mantenimiento': 'programa-mantenimiento.md',
}
const NUEVOS = ['aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento']
/** Los bloques `### Nombre` + `- texto: ...` de hallazgos.md y tratamientos.md. */
const bloques = (archivo) => {
  const lista = []
  let actual = null
  for (const l of CONTENIDO(archivo).split('\n')) {
    if (l.startsWith('### ')) { actual = { nombre: l.slice(4).trim() }; lista.push(actual); continue }
    const m = actual && /^- texto: (.*)$/.exec(l)
    if (m) actual.texto = m[1].trim()
  }
  return lista
}
const HALLAZGOS = bloques('hallazgos.md')
const TRATAMIENTOS = bloques('tratamientos.md')
const patch = (tabla, token, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
const idDe = (tabla, clinica, nombre) => sql(`select id from public.${tabla} where clinica_id = ${lit(clinica)} and nombre = ${lit(nombre)}`)
const huella = (c) => sql(`select md5(string_agg(x, '|' order by x)) from (
  select 'a:' || coalesce(clave, '') || titulo || md5(texto) || coalesce(borrado_en::text, '') as x from public.anexos where clinica_id = ${lit(c)}
  union all select 'h:' || nombre || md5(texto_paciente) || coalesce(texto_original, '') from public.hallazgos where clinica_id = ${lit(c)}
  union all select 't:' || nombre || md5(texto_paciente) || coalesce(texto_original, '') from public.tratamientos where clinica_id = ${lit(c)}) q`)
/** Lo que hace la versión anterior a la 0030 con una clínica: sin textos originales y sin los 5 documentos nuevos (sin disparadores: es armar el pasado, no una operación de la app). */
const volverAlPasado = (c) => sql(`set session_replication_role = replica;
  update public.hallazgos set texto_original = null where clinica_id = ${lit(c)};
  update public.tratamientos set texto_original = null where clinica_id = ${lit(c)};
  delete from public.anexos where clinica_id = ${lit(c)} and clave = any (${lit(`{${NUEVOS.join(',')}}`)}::text[])`)

describe('Editar descripciones: el texto original y quién lo cambia (0030)', () => {
  let B, asistenteB, otro
  before(async () => {
    B = await nuevaClinica('doctor')
    asistenteB = await sumarUsuario(B.clinicaId, 'asistente')
    otro = await nuevaClinica('doctor')
    sql(`select public.cargar_catalogo_base(${lit(B.clinicaId)})`)
    sql(`select public.cargar_catalogo_base(${lit(otro.clinicaId)})`)
  })

  it('una clínica nueva trae a cada hallazgo y tratamiento con su texto original, idéntico al archivo de contenido/ y al texto que lee el paciente', () => {
    assert.equal(HALLAZGOS.length, 60); assert.equal(TRATAMIENTOS.length, 52)
    for (const [tabla, lista] of [['hallazgos', HALLAZGOS], ['tratamientos', TRATAMIENTOS]]) {
      const filas = sql(`select nombre || E'\\t' || texto_original || E'\\t' || texto_paciente from public.${tabla} where clinica_id = ${lit(B.clinicaId)} and borrado_en is null`).split('\n').map((l) => l.split('\t'))
      assert.equal(filas.length, lista.length, `${tabla}: cantidad`)
      for (const [nombre, original, actual] of filas) {
        assert.equal(original, lista.find((x) => x.nombre === nombre).texto, `${tabla}: ${nombre}`)
        assert.equal(actual, original, `${tabla}: ${nombre} arranca con su texto de fábrica`)
      }
    }
  })

  it('el doctor edita el texto y lo restaura al original; la asistente lo lee (con el original) pero la base le rechaza editarlo', async () => {
    for (const [tabla, nombre] of [['hallazgos', 'Caries'], ['tratamientos', 'Resina simple']]) {
      const id = idDe(tabla, B.clinicaId, nombre)
      const original = sql(`select texto_original from public.${tabla} where id = ${lit(id)}`)
      assert.equal(filasDe(await patch(tabla, B.token, id, { texto_paciente: 'REA textos: una frase nueva del doctor.' })).length, 1)
      assert.equal(sql(`select texto_paciente from public.${tabla} where id = ${lit(id)}`), 'REA textos: una frase nueva del doctor.')
      assert.equal(sql(`select texto_original from public.${tabla} where id = ${lit(id)}`), original, 'editar no toca el original')
      const lectura = filasDe(await api('GET', `/rest/v1/${tabla}?id=eq.${id}&select=texto_paciente,texto_original`, { token: asistenteB.token }))
      assert.deepEqual(lectura, [{ texto_paciente: 'REA textos: una frase nueva del doctor.', texto_original: original }], 'la asistente lee')
      assert.equal(filasDe(await patch(tabla, asistenteB.token, id, { texto_paciente: 'De la asistente' })).length, 0, 'la asistente no edita')
      assert.equal(sql(`select texto_paciente from public.${tabla} where id = ${lit(id)}`), 'REA textos: una frase nueva del doctor.')
      // volver al original = poner de nuevo el texto original (lo que hace el botón)
      assert.equal(filasDe(await patch(tabla, B.token, id, { texto_paciente: original })).length, 1)
      assert.equal(sql(`select texto_paciente = texto_original from public.${tabla} where id = ${lit(id)}`), 't')
    }
  })

  it('nadie cambia el original desde la API (ni el doctor): "volver al original" no se puede torcer; un tratamiento que crea la clínica nace sin original', async () => {
    const id = idDe('hallazgos', B.clinicaId, 'Caries')
    const antes = sql(`select texto_original from public.hallazgos where id = ${lit(id)}`)
    const r = await patch('hallazgos', B.token, id, { texto_original: 'Un original falso' })
    assert.ok(r.status < 300, 'la columna existe: no es un error, simplemente no cambia')
    assert.equal(sql(`select texto_original from public.hallazgos where id = ${lit(id)}`), antes)
    const nuevo = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'Propios', nombre: 'REA textos propio', unidad: 'unidad', precio: 1000, texto_paciente: 'Mío', texto_original: 'Falso' } })
    assert.equal(nuevo.status, 201, JSON.stringify(nuevo.cuerpo))
    assert.equal(nuevo.cuerpo[0].texto_original, null)
  })

  it('el doctor de otra clínica no ve ni edita los textos de esta', async () => {
    const id = idDe('hallazgos', B.clinicaId, 'Caries')
    assert.equal(filasDe(await api('GET', `/rest/v1/hallazgos?id=eq.${id}`, { token: otro.token })).length, 0)
    assert.equal(filasDe(await patch('hallazgos', otro.token, id, { texto_paciente: 'Hackeado' })).length, 0)
    assert.notEqual(sql(`select texto_paciente from public.hallazgos where id = ${lit(id)}`), 'Hackeado')
  })

  it('actualizar una clínica que ya estaba en uso pone el original SOLO donde el nombre es de fábrica y no pisa lo editado; correrlo dos veces no cambia nada', () => {
    const E = B.clinicaId
    // el pasado: sin originales, con un texto editado, un hallazgo renombrado y un tratamiento propio
    volverAlPasado(E)
    sql(`update public.hallazgos set texto_paciente = 'REA textos editado de caries' where clinica_id = ${lit(E)} and nombre = 'Caries'`)
    sql(`update public.hallazgos set nombre = 'Bruxismo REA textos', texto_paciente = 'Texto del renombrado' where clinica_id = ${lit(E)} and nombre = 'Bruxismo'`)
    sql(`insert into public.tratamientos (clinica_id, grupo, nombre, unidad, precio, texto_paciente) values (${lit(E)}, 'Propios', 'REA textos propio 2', 'unidad', 1000, 'Propio')`)
    sql(`select public.actualizar_catalogo_existente(${lit(E)}); select public.cargar_anexos_de_fabrica(${lit(E)})`) // lo que corre la migración con cada clínica
    assert.equal(sql(`select texto_original from public.hallazgos where clinica_id = ${lit(E)} and nombre = 'Caries'`), HALLAZGOS.find((h) => h.nombre === 'Caries').texto, 'el original es el de fábrica aunque el texto esté editado')
    assert.equal(sql(`select texto_paciente from public.hallazgos where clinica_id = ${lit(E)} and nombre = 'Caries'`), 'REA textos editado de caries', 'su texto editado NO se pisa')
    assert.equal(sql(`select coalesce(texto_original, 'SIN') from public.hallazgos where clinica_id = ${lit(E)} and nombre = 'Bruxismo REA textos'`), 'SIN', 'un hallazgo renombrado no recibe original')
    assert.equal(sql(`select texto_paciente from public.hallazgos where clinica_id = ${lit(E)} and nombre = 'Bruxismo REA textos'`), 'Texto del renombrado')
    assert.equal(sql(`select coalesce(texto_original, 'SIN') from public.tratamientos where clinica_id = ${lit(E)} and nombre = 'REA textos propio 2'`), 'SIN', 'un tratamiento propio no tiene original')
    const una = huella(E)
    sql(`select public.actualizar_catalogo_existente(${lit(E)}); select public.cargar_anexos_de_fabrica(${lit(E)}); select public.fijar_textos_originales(${lit(E)})`)
    assert.equal(huella(E), una, 'la segunda corrida no cambia nada')
  })
})

describe('Biblioteca de documentos: los 7 de fábrica y cómo se actualizan las clínicas (0030)', () => {
  let doctor, asistente
  before(async () => {
    doctor = await nuevaClinica('doctor')
    asistente = await sumarUsuario(doctor.clinicaId, 'asistente')
  })

  it('una clínica nueva trae los 7 documentos de fábrica, idénticos a los archivos de contenido/, en el orden de siempre y con los 5 nuevos como borrador', () => {
    const filas = sql(`select clave || E'\\t' || titulo || E'\\t' || texto from public.anexos where clinica_id = ${lit(doctor.clinicaId)} and borrado_en is null order by creado_en`).split('\n').reduce((a, l) => (/^[a-z-]+\t/.test(l) ? [...a, l] : [...a.slice(0, -1), `${a.at(-1)}\n${l}`]), [])
    assert.deepEqual(filas.map((f) => f.split('\t')[0]), Object.keys(DOCUMENTOS), 'primero los dos de siempre y después los nuevos, en un orden fijo')
    for (const f of filas) {
      const [clave, , texto] = f.split('\t')
      assert.equal(texto, CONTENIDO(DOCUMENTOS[clave]).trimEnd(), `${clave} no es idéntico a contenido/${DOCUMENTOS[clave]}`)
    }
    for (const clave of NUEVOS) assert.match(sql(`select texto from public.anexos where clinica_id = ${lit(doctor.clinicaId)} and clave = ${lit(clave)}`), /BORRADOR, FALTA REVISIÓN DEL DR\./, `${clave} nace como borrador`)
  })

  it('un plan nuevo no lleva los documentos nuevos elegidos: la elección guardada es la del doctor y no hay ninguna por defecto en la base', () => {
    // Con un plan de verdad: sin planes, el conteo daba 0 aunque la base eligiera documentos por defecto y la prueba no probaba nada.
    const pac = sql(`insert into public.pacientes (clinica_id, nombre) values (${lit(doctor.clinicaId)}, 'REA textos paciente') returning id`).split('\n')[0]
    sql(`insert into public.planes (clinica_id, paciente_id, nombre) values (${lit(doctor.clinicaId)}, ${lit(pac)}, 'REA textos plan')`)
    assert.equal(sql(`select count(*) from public.planes where clinica_id = ${lit(doctor.clinicaId)}`), '1', 'el plan de prueba se creó')
    assert.equal(sql(`select count(*) from public.planes where clinica_id = ${lit(doctor.clinicaId)} and anexos_elegidos is not null`), '0')
  })

  it('solo el doctor edita, suma y archiva los documentos nuevos; la asistente los lee y la base le rechaza todo lo demás', async () => {
    const id = sql(`select id from public.anexos where clinica_id = ${lit(doctor.clinicaId)} and clave = 'garantias'`)
    assert.equal(filasDe(await api('GET', `/rest/v1/anexos?id=eq.${id}`, { token: asistente.token })).length, 1)
    assert.equal(filasDe(await patch('anexos', asistente.token, id, { texto: 'De la asistente' })).length, 0)
    assert.equal(filasDe(await patch('anexos', asistente.token, id, { borrado_en: new Date().toISOString() })).length, 0)
    assert.ok((await api('POST', '/rest/v1/anexos', { token: asistente.token, cuerpo: { clinica_id: doctor.clinicaId, titulo: 'REA textos de la asistente', texto: 'x' } })).status >= 400)
    assert.equal(filasDe(await patch('anexos', doctor.token, id, { texto: 'Garantía editada por el doctor' })).length, 1)
    assert.equal(sql(`select texto from public.anexos where id = ${lit(id)}`), 'Garantía editada por el doctor')
  })

  it('la base solo acepta las 7 claves de fábrica; una inventada no entra', async () => {
    const r = await api('POST', '/rest/v1/anexos', { token: doctor.token, cuerpo: { clinica_id: doctor.clinicaId, clave: 'inventada', titulo: 'REA textos inventada', texto: 'x' } })
    assert.ok(r.status >= 400, `debió rechazarse, dio ${r.status}`)
  })

  it('una clínica que ya estaba en uso recibe SOLO lo que le falta: no pisa un documento editado, no duplica por título y no revive uno archivado; correr de nuevo no cambia nada', async () => {
    const E = (await nuevaClinica('doctor')).clinicaId
    volverAlPasado(E) // la versión anterior: solo consentimiento de ortodoncia y opciones de pago
    sql(`update public.anexos set texto = texto || E'\\n\\nREA textos: línea del doctor' where clinica_id = ${lit(E)} and clave = 'consentimiento-ortodoncia'`)
    sql(`update public.anexos set borrado_en = now() where clinica_id = ${lit(E)} and clave = 'opciones-pago'`)
    sql(`insert into public.anexos (clinica_id, titulo, texto) values (${lit(E)}, 'Garantías', 'REA textos: garantías propias de la clínica')`)
    const editado = sql(`select texto from public.anexos where clinica_id = ${lit(E)} and clave = 'consentimiento-ortodoncia'`)

    sql(`select public.cargar_anexos_de_fabrica(${lit(E)})`)
    const claves = sql(`select coalesce(clave, 'PROPIO') from public.anexos where clinica_id = ${lit(E)} order by creado_en`).split('\n')
    assert.deepEqual(claves, ['consentimiento-ortodoncia', 'opciones-pago', 'PROPIO', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'programa-mantenimiento'], 'entran 4: el de garantías choca con el propio del mismo nombre y no se duplica')
    assert.equal(sql(`select texto from public.anexos where clinica_id = ${lit(E)} and clave = 'consentimiento-ortodoncia'`), editado, 'el editado no se pisa')
    assert.equal(sql(`select (borrado_en is not null)::text from public.anexos where clinica_id = ${lit(E)} and clave = 'opciones-pago'`), 'true', 'el archivado no revive')
    assert.equal(sql(`select count(*) from public.anexos where clinica_id = ${lit(E)} and titulo = 'Garantías'`), '1')

    // uno de los nuevos que la clínica archiva tampoco vuelve
    sql(`update public.anexos set borrado_en = now() where clinica_id = ${lit(E)} and clave = 'aviso-informativo'`)
    const una = huella(E)
    sql(`select public.cargar_anexos_de_fabrica(${lit(E)})`)
    sql(`select public.cargar_anexos_de_fabrica(${lit(E)})`)
    assert.equal(huella(E), una, 'correrlo de nuevo no cambia nada')
    assert.equal(sql(`select count(*) from public.anexos where clinica_id = ${lit(E)} and clave = 'aviso-informativo'`), '1', 'ni duplica el archivado')
  })

  it('en la clínica de la semilla (Clínica Dental Demo) están los 7 documentos y todos los textos originales', () => {
    assert.equal(sql(`select count(*) from public.anexos where clinica_id = ${lit(CLINICA_A)} and clave is not null`), '7')
    assert.equal(sql(`select count(*) from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and texto_original is not null`), '60')
    assert.equal(sql(`select count(*) from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and texto_original is not null`), '52')
  })
})
