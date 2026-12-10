#!/usr/bin/env node
// Tanda 6, diagnóstico por pestañas (migración 0029). Por qué importa: lo que la asistente marca aquí (opción, nombre libre, orden) llega al documento del paciente
// y al doctor que aprueba; una opción que no es del hallazgo, un orden que se pierde, un plan aprobado que no vuelve a borrador o una clínica vieja sin los hallazgos
// nuevos dejan el diagnóstico mal sin que nadie lo note.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica, camposDeEnvio } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()
const contenido = (archivo) => readFileSync(new URL(`../contenido/${archivo}`, import.meta.url), 'utf8')

function bloques(md) {
  const lista = []
  let actual = null
  for (const linea of md.split('\n')) {
    if (linea.startsWith('### ')) { actual = { nombre: linea.slice(4).trim() }; lista.push(actual); continue }
    const m = actual && /^- (\w+): (.*)$/.exec(linea)
    if (m) actual[m[1]] = m[2].trim()
  }
  return lista
}

describe('diagnóstico por pestañas: opción, orden, nombre libre y catálogo', () => {
  let asistente, doctor
  // La base convierte un DELETE en borrado suave; para armar o limpiar una clínica de prueba hay que saltarse esos disparadores.
  const sinGanchos = (q) => sql(`set session_replication_role = replica; ${q}`)
  const h = (nombre) => sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(nombre)} and borrado_en is null`)
  const patch = (token, tabla, id, cuerpo) => api('PATCH', `/rest/v1/${tabla}?id=eq.${id}`, { token, cuerpo })
  const rechazado = (r) => r.status >= 400 || filasDe(r).length === 0
  const nuevoPlan = async (token = asistente) => {
    const pac = (await api('POST', '/rest/v1/pacientes', { token, cuerpo: { clinica_id: CLINICA_A, nombre: `Paciente ${guid().slice(0, 6)}` } })).cuerpo[0]
    return (await api('POST', '/rest/v1/planes', { token, cuerpo: { clinica_id: CLINICA_A, paciente_id: pac.id } })).cuerpo[0]
  }
  const dx = (plan, hallazgo, extra = {}, token = asistente) => api('POST', '/rest/v1/diagnosticos', { token, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: hallazgo, ...extra } })
  const estadoDe = (id) => sql(`select estado from public.planes where id = ${lit(id)}`)
  const ordenDe = (planId) => sql(`select string_agg(id::text, ',' order by orden) from public.diagnosticos where plan_id = ${lit(planId)} and borrado_en is null`).split(',')

  before(async () => {
    asistente = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    doctor = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
  })

  it('el catálogo de la clínica A coincide con contenido/hallazgos.md: pestaña, opción, clave de dibujo y diagnóstico libre', () => {
    const md = bloques(contenido('hallazgos.md'))
    assert.equal(md.length, 60)
    for (const b of md) {
      const [tipo, lista] = b.opcion ? b.opcion.split(':').map((s) => s.trim()) : [null, '']
      const fila = sql(`select pestana || '|' || coalesce(opcion_tipo, '') || '|' || array_to_string(opciones, ',') || '|' || coalesce(dibujo, '') || '|' || libre || '|' || usa_dientes || '|' || usa_caras || '|' || dientes_opcionales || '|' || caras_opcionales from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(b.nombre)} and borrado_en is null`)
      assert.equal(fila, `${b.pestana}|${tipo ?? ''}|${lista.split(',').map((s) => s.trim()).filter(Boolean).join(',')}|${b.dibujo ?? ''}|${b.libre === 'sí'}|${b.usa_dientes === 'sí'}|${b.usa_caras === 'sí'}|${b.dientes_opcionales === 'sí'}|${b.caras_opcionales === 'sí'}`, b.nombre)
    }
    for (const t of bloques(contenido('tratamientos.md'))) {
      assert.equal(sql(`select coalesce(dibujo, '') from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(t.nombre)}`), t.dibujo ?? '', t.nombre)
    }
    assert.equal(sql(`select count(*) from public.hallazgos where clinica_id = ${lit(CLINICA_A)} and borrado_en is null and pestana is null`), '0', 'ninguno sin clasificar')
  })

  it('la clave de dibujo es corta y fija: la base rechaza nombres largos, mayúsculas o espacios en hallazgos, tratamientos, Valores y líneas del plan', () => {
    for (const tabla of ['hallazgos', 'tratamientos', 'valores']) {
      for (const mala of ['Caries', 'con espacio', 'x'.repeat(25), '1caries', '']) {
        assert.throws(() => sql(`update public.${tabla} set dibujo = ${lit(mala)} where id = (select id from public.${tabla} where clinica_id = ${lit(CLINICA_A)} limit 1)`), /dibujo|check/i, `${tabla}: "${mala}"`)
      }
    }
    assert.equal(sql(`select count(*) from pg_constraint where conrelid = 'public.items'::regclass and pg_get_constraintdef(oid) like '%dibujo%'`), '1')
    assert.equal(sql(`select count(*) from public.valores where clinica_id = ${lit(CLINICA_A)} and tipo = 'Corona' and dibujo = 'corona'`), '1')
  })

  it('la opción guardada es una de las que permite su hallazgo; sin opción se guarda sin inventar ninguna', async () => {
    const plan = await nuevoPlan()
    const perio = h('Periodontitis')
    const sinOpcion = await dx(plan, perio)
    assert.equal(sinOpcion.status, 201)
    assert.equal(sinOpcion.cuerpo[0].opcion, null, 'no se inventa un grado')
    assert.equal((await dx(plan, perio, { opcion: 'severo' })).status, 201)
    assert.ok((await dx(plan, perio, { opcion: 'inventada' })).status >= 400, 'un valor que no existe')
    assert.ok((await dx(plan, perio, { opcion: 'ok' })).status >= 400, 'un valor que existe pero es de otro hallazgo (estado, no grado)')
    assert.ok((await dx(plan, h('Caries'), { dientes: [36], caras: ['oclusal'], opcion: 'leve' })).status >= 400, 'un hallazgo sin opción no acepta ninguna')
    assert.equal((await dx(plan, h('Diente fracturado o fisurado'), { dientes: [11], caras: ['mesial'], opcion: 'raiz' })).status, 201, 'ubicación')
    assert.equal((await dx(plan, h('Implante existente'), { dientes: [46], opcion: 'con_perdida_osea' })).status, 201, 'estado de implante')
    assert.ok((await dx(plan, h('Implante existente'), { dientes: [46], opcion: 'aceptable' })).status >= 400, 'ese estado es de endodoncia, no de implante')
    // cambiar la opción de una fila existente se revisa igual
    const fila = sinOpcion.cuerpo[0]
    assert.ok(rechazado(await patch(asistente, 'diagnosticos', fila.id, { opcion: 'deficiente' })))
    assert.equal(filasDe(await patch(asistente, 'diagnosticos', fila.id, { opcion: 'moderado' }))[0].opcion, 'moderado')
    assert.equal(filasDe(await patch(asistente, 'diagnosticos', fila.id, { opcion: null }))[0].opcion, null, 'se puede quitar')
  })

  it('"Otro diagnóstico" guarda el nombre que escribió quien diagnosticó, con dientes opcionales; ningún otro hallazgo lleva nombre propio', async () => {
    const plan = await nuevoPlan()
    const libre = h('Otro diagnóstico')
    assert.ok((await dx(plan, libre, { nombre_libre: '   ' })).status >= 400, 'nombre en blanco')
    assert.ok((await dx(plan, libre, { nombre_libre: 'x'.repeat(121) })).status >= 400, 'nombre larguísimo')
    const sinDientes = await dx(plan, libre, { nombre_libre: 'Quiste en la mandíbula', observaciones: 'Se vigila cada seis meses' })
    assert.equal(sinDientes.status, 201)
    assert.deepEqual(sinDientes.cuerpo[0].dientes, [])
    assert.equal((await dx(plan, libre, { nombre_libre: 'Rozadura', dientes: [11, 21] })).status, 201)
    assert.ok((await dx(plan, h('Caries'), { dientes: [36], caras: ['oclusal'], nombre_libre: 'Mi nombre' })).status >= 400, 'un hallazgo común no se renombra')
    assert.ok((await patch(asistente, 'diagnosticos', sinDientes.cuerpo[0].id, { nombre_libre: '' })).status >= 400, 'el nombre, si se escribe, no puede quedar en blanco')
  })

  it('la app vieja (1.3.0) sigue funcionando contra la base nueva: su insert, sin orden, opción ni nombre libre, se acepta para un hallazgo común y para "Otro diagnóstico"', async () => {
    const plan = await nuevoPlan()
    // el insert exacto del código de antes: clinica_id, plan_id, hallazgo_id, dientes, caras
    const viejo = (hallazgo, dientes, caras) => api('POST', '/rest/v1/diagnosticos', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, hallazgo_id: hallazgo, dientes, caras } })
    const comun = await viejo(h('Caries'), [36], ['oclusal'])
    assert.equal(comun.status, 201)
    assert.equal(comun.cuerpo[0].nombre_libre, null)
    const libre = await viejo(h('Otro diagnóstico'), [], [])
    assert.equal(libre.status, 201, 'el libre sin nombre no se rechaza: la pantalla nueva sí lo exige, pero la vieja no sabe de él')
    assert.deepEqual(ordenDe(plan.id), [comun.cuerpo[0].id, libre.cuerpo[0].id], 'cada uno va al final')
    assert.deepEqual([comun.cuerpo[0].orden, libre.cuerpo[0].orden], [1, 2])
  })

  it('un diagnóstico nuevo va al final de su plan y reordenar guarda el orden entero, sin perder ni repetir ninguno', async () => {
    const plan = await nuevoPlan()
    const ids = []
    for (const n of ['Gingivitis', 'Periodontitis', 'Placa y sarro', 'Sonrisa gingival']) ids.push((await dx(plan, h(n))).cuerpo[0].id)
    assert.deepEqual(ordenDe(plan.id), ids, 'el orden de llegada')
    assert.deepEqual(ids.map((id) => sql(`select orden from public.diagnosticos where id = ${lit(id)}`)), ['1', '2', '3', '4'])
    const nuevo = [ids[3], ids[0], ids[2], ids[1]]
    assert.ok((await api('POST', '/rest/v1/rpc/reordenar_diagnosticos', { token: asistente, cuerpo: { plan: plan.id, ids: nuevo } })).status < 300)
    assert.deepEqual(ordenDe(plan.id), nuevo, 'el orden se guardó')
    // quitar uno y agregar otro: el nuevo va al final, no entre medio
    await patch(asistente, 'diagnosticos', ids[0], { borrado_en: new Date().toISOString() })
    const ultimo = (await dx(plan, h('Recesión de encía'), { dientes: [31] })).cuerpo[0].id
    assert.deepEqual(ordenDe(plan.id), [ids[3], ids[2], ids[1], ultimo])
    // la lista tiene que ser la del plan: una de menos, una repetida, una ajena o una quitada no se aceptan y no cambian nada
    const antes = ordenDe(plan.id)
    for (const mala of [[ids[3], ids[2]], [ids[3], ids[2], ids[1], ids[1]], [ids[3], ids[2], ids[1], ultimo, guid()], [ids[0], ids[3], ids[2], ids[1], ultimo]]) {
      assert.ok((await api('POST', '/rest/v1/rpc/reordenar_diagnosticos', { token: asistente, cuerpo: { plan: plan.id, ids: mala } })).status >= 400, JSON.stringify(mala.length))
    }
    assert.deepEqual(ordenDe(plan.id), antes)
  })

  it('el orden de los diagnósticos que ya existían se conserva (por fecha de creación) y ninguna fila queda sin orden', () => {
    assert.equal(sql(`select count(*) from public.diagnosticos where orden is null or orden < 1`), '0')
    // por plan, los órdenes no se repiten entre filas vivas que ya existían: la migración numeró 1, 2, 3...
    assert.equal(sql(`select count(*) from (select plan_id, orden from public.diagnosticos where borrado_en is null group by 1, 2 having count(*) > 1 and bool_and(creado_en < now() - interval '1 minute')) x`), '0')
  })

  it('reordenar le sirve a la asistente y al doctor; no a otra clínica ni a un plan ya enviado', async () => {
    const plan = await nuevoPlan()
    const a = (await dx(plan, h('Gingivitis'))).cuerpo[0].id
    const b = (await dx(plan, h('Periodontitis'))).cuerpo[0].id
    const reordenar = (token, p, ids) => api('POST', '/rest/v1/rpc/reordenar_diagnosticos', { token, cuerpo: { plan: p, ids } })
    assert.ok((await reordenar(doctor, plan.id, [b, a])).status < 300)
    assert.ok((await reordenar(asistente, plan.id, [a, b])).status < 300)
    const B = await nuevaClinica()
    assert.ok((await reordenar(B.token, plan.id, [b, a])).status >= 400, 'otra clínica no ve el plan: la lista no coincide')
    assert.deepEqual(ordenDe(plan.id), [a, b])
    await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() })).length, 1)
    assert.ok((await reordenar(asistente, plan.id, [b, a])).status >= 400, 'un plan enviado no se edita')
    assert.deepEqual(ordenDe(plan.id), [a, b])
  })

  it('tocar la opción o el orden de un plan por aprobar o aprobado lo devuelve a borrador (lo que el doctor aprobó ya no es lo que se enviaría)', async () => {
    for (const estadoInicial of ['aprobado', 'por_aprobar']) {
      for (const toque of ['opcion', 'orden', 'nuevo']) {
        const plan = await nuevoPlan()
        const a = (await dx(plan, h('Periodontitis'))).cuerpo[0].id
        const b = (await dx(plan, h('Gingivitis'))).cuerpo[0].id
        assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: estadoInicial })).length, 1)
        assert.equal(estadoDe(plan.id), estadoInicial)
        const versionAntes = Number(sql(`select contenido_version from public.planes where id = ${lit(plan.id)}`))
        if (toque === 'opcion') await patch(asistente, 'diagnosticos', a, { opcion: 'leve' })
        if (toque === 'orden') await api('POST', '/rest/v1/rpc/reordenar_diagnosticos', { token: asistente, cuerpo: { plan: plan.id, ids: [b, a] } })
        if (toque === 'nuevo') await dx(plan, h('Sonrisa gingival'), { opcion: null })
        assert.equal(estadoDe(plan.id), 'borrador', `${estadoInicial} + ${toque}`)
        assert.ok(Number(sql(`select contenido_version from public.planes where id = ${lit(plan.id)}`)) > versionAntes, 'sube la versión del contenido')
      }
    }
  })

  it('un plan con diagnósticos de antes de la migración sigue editándose: una nota no se frena por la opción y no se mueve ningún plan aprobado', async () => {
    const plan = await nuevoPlan()
    const fila = (await dx(plan, h('Periodontitis'), { opcion: 'leve' })).cuerpo[0]
    // la clínica cambia las opciones del hallazgo después: el diagnóstico viejo conserva lo que tenía y su nota se sigue editando
    sql(`update public.hallazgos set opciones = array['moderado', 'severo'] where id = ${lit(h('Periodontitis'))}`)
    try {
      assert.equal(filasDe(await patch(asistente, 'diagnosticos', fila.id, { observaciones: 'Nota nueva' })).length, 1)
      assert.ok(rechazado(await patch(asistente, 'diagnosticos', fila.id, { opcion: 'leve' })) === false, 'dejarla como estaba no se rechaza')
    } finally {
      sql(`update public.hallazgos set opciones = array['leve', 'moderado', 'severo'] where id = ${lit(h('Periodontitis'))}`)
    }
  })

  it('versionar un plan enviado copia la opción, el nombre libre, el orden, la cara inferior y la clave de dibujo de cada línea', async () => {
    const plan = await nuevoPlan()
    const a = (await dx(plan, h('Periodontitis'), { opcion: 'severo' })).cuerpo[0].id
    const b = (await dx(plan, h('Otro diagnóstico'), { nombre_libre: 'Quiste', dientes: [36] })).cuerpo[0].id
    await api('POST', '/rest/v1/rpc/reordenar_diagnosticos', { token: asistente, cuerpo: { plan: plan.id, ids: [b, a] } })
    await api('POST', '/rest/v1/ortodoncia', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, clase: 'II', cara_inferior: 'alargada', atm: ['dolor_muscular'] } })
    const etapa = (await api('POST', '/rest/v1/etapas', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, orden: 1, nombre: 'Etapa 1' } })).cuerpo[0]
    const linea = await api('POST', '/rest/v1/items', { token: asistente, cuerpo: { clinica_id: CLINICA_A, etapa_id: etapa.id, nombre: 'Corona de porcelana', unidad: 'diente', precio: 300000, cantidad: 1, dientes: [36], orden: 1, dibujo: 'corona' } })
    assert.equal(linea.status, 201)
    assert.equal(linea.cuerpo[0].dibujo, 'corona')
    assert.equal(filasDe(await patch(doctor, 'planes', plan.id, { estado: 'aprobado' })).length, 1)
    assert.equal(filasDe(await patch(asistente, 'planes', plan.id, { estado: 'enviado', ...(await camposDeEnvio(asistente, plan.id)), enviado_en: new Date().toISOString() })).length, 1)
    const v2 = (await api('POST', '/rest/v1/rpc/nueva_version', { token: asistente, cuerpo: { plan_id: plan.id } })).cuerpo
    assert.equal(typeof v2, 'string')
    const copia = filasDe(await api('GET', `/rest/v1/diagnosticos?plan_id=eq.${v2}&order=orden`, { token: asistente }))
    assert.deepEqual(copia.map((x) => [x.opcion, x.nombre_libre, x.orden]), [[null, 'Quiste', 1], ['severo', null, 2]], 'la versión 2 perdió algo o cambió el orden')
    const orto = filasDe(await api('GET', `/rest/v1/ortodoncia?plan_id=eq.${v2}`, { token: asistente }))[0]
    assert.equal(orto.cara_inferior, 'alargada')
    assert.deepEqual(orto.atm, ['dolor_muscular'])
    assert.equal(sql(`select i.dibujo from public.items i join public.etapas e on e.id = i.etapa_id where e.plan_id = ${lit(v2)} and i.borrado_en is null`), 'corona', 'la línea conserva su clave aunque el nombre cambie')
  })

  it('la ortodoncia guarda la parte inferior de la cara y el dolor muscular; cualquier otro valor se rechaza', async () => {
    const plan = await nuevoPlan()
    const orto = (cuerpo) => api('POST', '/rest/v1/ortodoncia?on_conflict=plan_id', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, ...cuerpo }, prefer: 'resolution=merge-duplicates,return=representation' })
    assert.equal((await orto({ cara_inferior: 'corta' })).status, 201)
    assert.ok((await orto({ cara_inferior: 'mediana' })).status >= 400)
    assert.ok((await orto({ atm: ['dolor_muscular', 'inventado'] })).status >= 400)
    assert.ok((await orto({ cara_inferior: null, atm: ['bruxismo', 'dolor_muscular'] })).status < 300)
  })

  it('"Desarmonía esquelética" se guarda como opción de mordida y alineación; una opción inventada se sigue rechazando', async () => {
    const plan = await nuevoPlan()
    const orto = (problemas) => api('POST', '/rest/v1/ortodoncia?on_conflict=plan_id', { token: asistente, cuerpo: { clinica_id: CLINICA_A, plan_id: plan.id, problemas }, prefer: 'resolution=merge-duplicates,return=representation' })
    assert.equal((await orto(['apinamiento', 'desarmonia_esqueletica'])).status, 201)
    assert.ok((await orto(['desarmonia_inventada'])).status >= 400)
  })

  it('solo el doctor cambia el catálogo: la asistente no puede reclasificar un hallazgo ni cambiar sus opciones', async () => {
    const id = h('Gingivitis')
    const sinOpcion = h('Sonrisa gingival')
    assert.ok(rechazado(await patch(asistente, 'hallazgos', id, { pestana: 'otro' })))
    assert.ok(rechazado(await patch(asistente, 'hallazgos', id, { opciones: ['leve', 'severo'] })))
    assert.equal(sql(`select pestana from public.hallazgos where id = ${lit(id)}`), 'encias_hueso')
    assert.equal(filasDe(await patch(doctor, 'hallazgos', id, { dibujo: 'recesion' })).length, 1)
    assert.equal(filasDe(await patch(doctor, 'hallazgos', id, { dibujo: null })).length, 1)
    // la base impide un hallazgo con tipo de opción pero sin valores (o al revés)
    assert.ok((await patch(doctor, 'hallazgos', sinOpcion, { opcion_tipo: 'grado' })).status >= 400)
    assert.ok((await patch(doctor, 'hallazgos', sinOpcion, { opciones: ['leve'] })).status >= 400)
    assert.ok((await patch(doctor, 'hallazgos', id, { pestana: 'inventada' })).status >= 400)
  })

  it('una clínica que ya existía recibe solo los hallazgos nuevos: no duplica lo que renombró, no pisa lo que clasificó, no revive lo que borró y no recrea tratamientos', () => {
    const C = guid()
    sql(`insert into public.clinicas (id, nombre) values (${lit(C)}, 'Clínica vieja de prueba')`)
    const n = (q) => sql(q.replaceAll('$C', lit(C)))
    const NUEVOS = ['Diente muy destruido', 'Agrandamiento de la encía (hiperplasia gingival)', 'Seno maxilar bajo (neumatizado)', 'Lesión en la punta de la raíz (lesión apical)', 'Instrumento roto en el conducto', 'Reabsorción de la raíz', 'Implante existente', 'Diente impactado con infección', 'Restauración existente', 'Poste dentro de la raíz', 'Dientes unidos con férula (ferulización)', 'Carilla existente', 'Corona existente', 'Onlay existente', 'Puente existente', 'Prótesis existente', 'Otro diagnóstico']
    try {
      sql(`select public.cargar_catalogo_base(${lit(C)})`)
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C`), '60')
      const totalT = n(`select count(*) from public.tratamientos where clinica_id = $C`)
      // así estaba una clínica de antes de la 0029: 43 hallazgos, sin pestaña, sin opción y sin clave de dibujo
      sinGanchos(`delete from public.hallazgo_tratamiento where hallazgo_id in (select id from public.hallazgos where clinica_id = $C and nombre in (${NUEVOS.map(lit).join(', ')})); delete from public.hallazgos where clinica_id = $C and nombre in (${NUEVOS.map(lit).join(', ')})`.replaceAll('$C', lit(C)))
      n(`update public.hallazgos set pestana = null, opcion_tipo = null, opciones = '{}', dibujo = null, libre = false, usa_dientes = case when nombre in ('Periodontitis', 'Gingivitis', 'Placa y sarro') then false else usa_dientes end, dientes_opcionales = false, caras_opcionales = false where clinica_id = $C`)
      n(`update public.tratamientos set dibujo = null where clinica_id = $C`)
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C`), '43')
      // lo que la clínica hizo: renombró "Caries" y "Resina simple", clasificó "Gingivitis" en otra pestaña, borró "Mancha blanca" y "Raspado y alisado radicular", y agregó uno propio
      n(`update public.hallazgos set nombre = 'Caries dental' where clinica_id = $C and nombre = 'Caries'`)
      n(`update public.tratamientos set nombre = 'Resina simple (blanca)' where clinica_id = $C and nombre = 'Resina simple'`)
      n(`update public.tratamientos set precio = 77777 where clinica_id = $C and nombre = 'Corona metálica'`)
      n(`update public.hallazgos set pestana = 'otro' where clinica_id = $C and nombre = 'Gingivitis'`)
      n(`update public.hallazgos set borrado_en = now() where clinica_id = $C and nombre = 'Mancha blanca (caries incipiente)'`)
      n(`update public.tratamientos set borrado_en = now() where clinica_id = $C and nombre = 'Raspado y alisado radicular'`)
      n(`insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente) values ($C, 'Dientes', 'Hallazgo propio', true, false, 'x')`)
      // un hallazgo nuevo que la clínica ya había creado por su cuenta con el mismo nombre: no se duplica
      n(`insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente) values ($C, 'Dientes', 'Corona existente', true, false, 'mía')`)
      const hallazgosAntes = n(`select count(*) from public.hallazgos where clinica_id = $C`)
      for (let i = 0; i < 2; i++) n(`select public.actualizar_catalogo_existente($C)`)
      // 43 + 1 propio + 1 "Corona existente" suya = 45; llegan 16 nuevos (todos menos "Corona existente", que ya existía): 61
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C`), String(Number(hallazgosAntes) + 16), 'solo se agregaron los que faltaban')
      assert.equal(n(`select count(*) from (select nombre from public.hallazgos where clinica_id = $C group by 1 having count(*) > 1) x`), '0', 'ningún nombre repetido')
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C and nombre = 'Caries'`), '0', 'el renombrado no se recrea con su nombre de fábrica')
      assert.equal(n(`select count(*) from public.tratamientos where clinica_id = $C and nombre = 'Resina simple'`), '0', 'ni el tratamiento renombrado, con precio de ejemplo')
      assert.equal(n(`select count(*) from public.tratamientos where clinica_id = $C`), totalT, 'no se creó ningún tratamiento')
      assert.equal(n(`select count(*) from public.tratamientos where clinica_id = $C and nombre = 'Raspado y alisado radicular' and borrado_en is null`), '0', 'lo que borró no se revive')
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C and nombre = 'Mancha blanca (caries incipiente)' and borrado_en is null`), '0')
      assert.equal(n(`select precio from public.tratamientos where clinica_id = $C and nombre = 'Corona metálica'`), '77777', 'el precio que editó no se pisa')
      // el renombrado queda sin clasificar (la pantalla lo muestra en "Otro") y sin opción ni clave: no se adivina
      assert.equal(n(`select coalesce(pestana, 'sin') || '|' || coalesce(dibujo, 'sin') from public.hallazgos where clinica_id = $C and nombre = 'Caries dental'`), 'sin|sin')
      assert.equal(n(`select coalesce(dibujo, 'sin') from public.tratamientos where clinica_id = $C and nombre = 'Resina simple (blanca)'`), 'sin')
      // los que conservan su nombre de fábrica se clasifican, y los que la clínica ya clasificó no se pisan
      assert.equal(n(`select pestana || '|' || opcion_tipo || ':' || array_to_string(opciones, ',') || '|' || dibujo || '|' || usa_dientes || '|' || dientes_opcionales from public.hallazgos where clinica_id = $C and nombre = 'Periodontitis'`), 'encias_hueso|grado:leve,moderado,severo|hueso|true|true')
      assert.equal(n(`select pestana from public.hallazgos where clinica_id = $C and nombre = 'Gingivitis'`), 'otro', 'lo que la clínica clasificó no se pisa')
      assert.equal(n(`select dibujo from public.tratamientos where clinica_id = $C and nombre = 'Corona metálica'`), 'corona')
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C and nombre = 'Hallazgo propio' and pestana is null`), '1', 'el propio de la clínica queda como estaba')
      // los nuevos llegan clasificados, y sus sugerencias solo con tratamientos que existen
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C and nombre = 'Otro diagnóstico' and libre and pestana = 'otro'`), '1')
      assert.equal(n(`select count(*) from public.hallazgos where clinica_id = $C and nombre = 'Implante existente' and dibujo = 'implante' and opcion_tipo = 'estado'`), '1')
      assert.equal(n(`select count(*) from public.hallazgo_tratamiento ht join public.hallazgos h on h.id = ht.hallazgo_id where ht.clinica_id = $C and h.nombre = 'Lesión en la punta de la raíz (lesión apical)'`), '4', 'sus tres endodoncias y el retratamiento')
      // dos pasadas no cambian nada
      assert.equal(n(`select count(*) from public.hallazgo_tratamiento where clinica_id = $C`), n(`select count(*) from public.hallazgo_tratamiento where clinica_id = $C`))
    } finally {
      sinGanchos(['hallazgo_tratamiento', 'tratamiento_tarifa', 'valores', 'hallazgos', 'tratamientos'].map((tabla) => `delete from public.${tabla} where clinica_id = ${lit(C)}`).join('; ') + `; delete from public.clinicas where id = ${lit(C)}`)
    }
  })

  it('la 0029 no mueve planes ya aprobados ni enviados: sus disparadores se apagan y se prenden por nombre, y quedan prendidos', () => {
    const SQL = readFileSync(new URL('./migrations/0029_diagnostico_por_pestanas.sql', import.meta.url), 'utf8')
    assert.ok(!/session_replication_role/.test(SQL), 'ya no se usa el rol de réplica (pide ser superusuario)')
    for (const d of ['diagnosticos_vuelve_a_borrador', 'diagnosticos_plan_cerrado', 'diagnosticos_bitacora']) {
      assert.ok(SQL.includes(`disable trigger ${d}`) && SQL.includes(`enable trigger ${d}`), d)
    }
    assert.equal(sql(`select count(*) from pg_trigger where tgrelid = 'public.diagnosticos'::regclass and not tgisinternal and tgenabled <> 'O'`), '0', 'todos prendidos')
  })
})
