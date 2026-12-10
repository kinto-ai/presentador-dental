#!/usr/bin/env node
// Pruebas de catálogos y archivos (Bloque 1). Por qué importan: el precio que ve la asistente es del catálogo de SU
// clínica y no puede tocarse ni leerse desde otra; los datos de los pacientes son datos de salud (Ley 8968); y los archivos
// (logo, consentimiento firmado) viven en Storage, que tiene sus propias reglas.
// Corre contra Supabase LOCAL (Docker), con la semilla del catálogo: cd app && supabase db reset && npm test
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { API, ANON, CLINICA_A, CLAVE_SEMILLA, sql, lit, api, filasDe, entrar, nuevaClinica } from './lib-prueba.mjs'

const guid = () => crypto.randomUUID()

/** Sube un archivo a Storage como el usuario del token. */
async function subir(token, ruta, contenido = 'x', tipo = 'image/png') {
  const r = await fetch(`${API}/storage/v1/object/clinica-archivos/${ruta}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': tipo }, body: contenido })
  return { status: r.status, cuerpo: await r.text() }
}
async function bajar(token, ruta) {
  const r = await fetch(`${API}/storage/v1/object/authenticated/clinica-archivos/${ruta}`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } })
  return { status: r.status, cuerpo: await r.text() }
}

describe('catálogo: cada clínica ve y edita solo el suyo', () => {
  let doctorA, asistenteA, B

  before(async () => {
    doctorA = await entrar('doctor.prueba@ejemplo.test', CLAVE_SEMILLA)
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  it('la semilla trae el catálogo aprobado completo para Clínica Dental Demo (60 hallazgos, 52 tratamientos, 149 tarifas, 49 equivalencias)', async () => {
    const hallazgos = filasDe(await api('GET', '/rest/v1/hallazgos?select=id,usa_caras&borrado_en=is.null', { token: asistenteA }))
    const tratamientos = filasDe(await api('GET', '/rest/v1/tratamientos?select=id,precio,precio_es_ejemplo&borrado_en=is.null', { token: asistenteA }))
    const tarifas = filasDe(await api('GET', '/rest/v1/tarifas_colegio?select=codigo', { token: asistenteA }))
    const equivalencias = filasDe(await api('GET', '/rest/v1/tratamiento_tarifa?select=id&borrado_en=is.null', { token: asistenteA }))
    assert.equal(hallazgos.length, 60)
    assert.equal(tratamientos.length, 52)
    assert.equal(tarifas.length, 149)
    assert.equal(equivalencias.length, 49)
    assert.ok(tratamientos.every((t) => t.precio > 0 && t.precio_es_ejemplo === true), 'todos con precio de ejemplo marcado como tal')
    assert.ok(hallazgos.some((h) => h.usa_caras))
  })

  it('las tarifas con "+" (ortodoncia sumada) y el equivalente de brackets metálicos están bien cargados', async () => {
    const t = filasDe(await api('GET', '/rest/v1/tarifas_colegio?codigo=eq.10.10%2B24x10.1&select=*', { token: asistenteA }))
    assert.equal(t.length, 1)
    assert.equal(t[0].minimo, 1084000)
    assert.equal(t[0].unidad, 'cuotas')
    const e = filasDe(await api('GET', '/rest/v1/tratamiento_tarifa?select=tarifa_codigo,tratamientos!inner(nombre)&tratamientos.nombre=eq.Ortodoncia con brackets metálicos', { token: asistenteA }))
    assert.deepEqual(e.map((x) => x.tarifa_codigo), ['10.10+24x10.1'])
    const sin = filasDe(await api('GET', '/rest/v1/tratamiento_tarifa?select=id,tratamientos!inner(nombre)&tratamientos.nombre=eq.Diseño de sonrisa', { token: asistenteA }))
    assert.equal(sin.length, 0, 'sin equivalente en la tabla del Colegio no se inventa uno')
  })

  it('los textos del paciente no traen guiones largos ni la clave "estado" de los archivos de contenido', () => {
    for (const tabla of ['hallazgos', 'tratamientos']) {
      assert.equal(sql(`select count(*) from public.${tabla} where clinica_id = ${lit(CLINICA_A)} and (texto_paciente ~ '—' or nombre ~ '—' or texto_paciente ~* '^estado:')`), '0', tabla)
      assert.equal(sql(`select count(*) from public.${tabla} where clinica_id = ${lit(CLINICA_A)} and length(texto_paciente) < 100`), '0', `cada fila de ${tabla} trae su párrafo`)
    }
  })

  it('hay sugerencias hallazgo a tratamiento solo para lo obvio (caries lleva resina; diseño de sonrisa no sale de ningún hallazgo)', () => {
    const cuenta = (h, t) => sql(`select count(*) from public.hallazgo_tratamiento ht join public.hallazgos h on h.id = ht.hallazgo_id join public.tratamientos t on t.id = ht.tratamiento_id where ht.clinica_id = ${lit(CLINICA_A)} and h.nombre = ${lit(h)} and t.nombre = ${lit(t)}`)
    assert.equal(cuenta('Caries', 'Resina simple'), '1')
    assert.equal(cuenta('Caries', 'Diseño de sonrisa'), '0')
    assert.ok(Number(sql(`select count(*) from public.hallazgo_tratamiento where clinica_id = ${lit(CLINICA_A)}`)) > 20)
  })

  it('una clínica nueva no ve el catálogo de otra', async () => {
    for (const tabla of ['hallazgos', 'tratamientos', 'hallazgo_tratamiento', 'tratamiento_tarifa']) {
      const r = await api('GET', `/rest/v1/${tabla}?select=id`, { token: B.token })
      assert.equal(r.status, 200, `${tabla} debe existir y responder`)
      assert.equal(filasDe(r).length, 0, tabla)
    }
  })

  it('sin sesión no se ve ningún catálogo ni tarifa', async () => {
    for (const tabla of ['hallazgos', 'tratamientos', 'hallazgo_tratamiento', 'tratamiento_tarifa', 'tarifas_colegio', 'pacientes']) {
      assert.equal(filasDe(await api('GET', `/rest/v1/${tabla}?select=*`)).length, 0, tabla)
    }
  })

  it('un usuario de A no crea ni cambia nada en el catálogo de B', async () => {
    const miTrat = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: 'Tratamiento de B', unidad: 'unidad', precio: 10000 } })
    assert.equal(miTrat.status, 201)
    const idB = miTrat.cuerpo[0].id

    const intruso = await api('POST', '/rest/v1/tratamientos', { token: asistenteA, cuerpo: { clinica_id: B.clinicaId, grupo: 'X', nombre: 'Colado', unidad: 'unidad', precio: 1 } })
    assert.ok(intruso.status >= 400, `debió rechazarse, dio ${intruso.status}`)
    const cambio = await api('PATCH', `/rest/v1/tratamientos?id=eq.${idB}`, { token: asistenteA, cuerpo: { precio: 1 } })
    assert.equal(filasDe(cambio).length, 0)
    assert.equal(sql(`select precio from public.tratamientos where id = ${lit(idB)}`), '10000')
    const mudar = await api('PATCH', `/rest/v1/tratamientos?id=eq.${idB}`, { token: B.token, cuerpo: { clinica_id: CLINICA_A } })
    assert.ok(mudar.status >= 400 || filasDe(mudar).length === 0, 'tampoco se puede regalar una fila a otra clínica')
  })

  it('cambiar un precio lo quita de "ejemplo", deja bitácora con antes y después, y cambiar el texto no lo toca', async () => {
    const r = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: 'Resina de prueba', unidad: 'diente', precio: 40000 } })
    const id = r.cuerpo[0].id
    assert.equal(r.cuerpo[0].precio_es_ejemplo, true, 'un precio que nadie ha tocado es de ejemplo')

    const texto = await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: B.token, cuerpo: { texto_paciente: 'Nuevo texto' } })
    assert.equal(texto.cuerpo[0].precio_es_ejemplo, true, 'editar el texto no vuelve real el precio')

    const precio = await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: B.token, cuerpo: { precio: 45000 } })
    assert.equal(precio.cuerpo[0].precio, 45000)
    assert.equal(precio.cuerpo[0].precio_es_ejemplo, false)

    const forzar = await api('PATCH', `/rest/v1/tratamientos?id=eq.${id}`, { token: B.token, cuerpo: { precio: 46000, precio_es_ejemplo: true } })
    assert.equal(forzar.cuerpo[0].precio_es_ejemplo, false, 'cambiar el precio siempre lo deja como real')

    const filas = filasDe(await api('GET', `/rest/v1/bitacora?tabla=eq.tratamientos&fila_id=eq.${id}&accion=eq.update&order=id`, { token: B.token }))
    const cambioPrecio = filas.find((f) => f.antes.precio === 40000 && f.despues.precio === 45000)
    assert.ok(cambioPrecio, 'el cambio de 40000 a 45000 quedó anotado')
    assert.equal(cambioPrecio.user_id, B.userId)
  })

  it('"Usar este precio" deja el monto como está y solo quita la marca de ejemplo', async () => {
    const r = await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: 'Precio aceptado', unidad: 'unidad', precio: 33000 } })
    assert.equal(r.cuerpo[0].precio_es_ejemplo, true)
    const usar = await api('PATCH', `/rest/v1/tratamientos?id=eq.${r.cuerpo[0].id}`, { token: B.token, cuerpo: { precio_es_ejemplo: false } })
    assert.equal(usar.cuerpo[0].precio, 33000)
    assert.equal(usar.cuerpo[0].precio_es_ejemplo, false)
  })

  it('el logo solo puede apuntar a la carpeta de la propia clínica (si no, "ver logo" firmaría archivos ajenos) y el color debe ser #RRGGBB', async () => {
    const C = await nuevaClinica()
    const cambiar = (cuerpo) => api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token: C.token, cuerpo })
    for (const ruta of [`${CLINICA_A}/logo/robado.png`, 'logo.png', `${C.clinicaId}logo.png`]) {
      assert.ok((await cambiar({ logo_path: ruta })).status >= 400, `debió rechazar ${ruta}`)
    }
    assert.equal(filasDe(await cambiar({ logo_path: `${C.clinicaId}/logo/mio.png` })).length, 1)
    assert.equal(filasDe(await cambiar({ logo_path: null })).length, 1)
    for (const color of ['rojo', '#12345', '#GGGGGG', '2AA9A6', 'red; x']) {
      assert.ok((await cambiar({ color })).status >= 400, `debió rechazar ${color}`)
    }
    assert.equal(filasDe(await cambiar({ color: '#2aa9a6' })).length, 1)
    assert.equal(filasDe(await cambiar({ color: '#8B7BC8' })).length, 1)
  })

  it('volver a correr la carga no revive lo que la clínica borró ni pisa sus precios', () => {
    const carga = readFileSync(fileURLToPath(new URL('./catalogo.sql', import.meta.url)), 'utf8')
    const id = (nombre) => sql(`select id from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = ${lit(nombre)} and borrado_en is null`)
    const pulpotomia = id('Pulpotomía')
    const resina = id('Resina simple')
    const precioOriginal = sql(`select precio from public.tratamientos where id = ${lit(resina)}`)
    try {
      sql(`update public.tratamientos set borrado_en = now() where id = ${lit(pulpotomia)}`)
      sql(`update public.tratamientos set precio = 99999 where id = ${lit(resina)}`)
      sql(carga)
      assert.equal(sql(`select count(*) from public.tratamientos where clinica_id = ${lit(CLINICA_A)} and nombre = 'Pulpotomía'`), '1', 'no se creó otra Pulpotomía')
      assert.equal(sql(`select borrado_en is not null from public.tratamientos where id = ${lit(pulpotomia)}`), 't', 'sigue borrada')
      assert.equal(sql(`select precio from public.tratamientos where id = ${lit(resina)}`), '99999', 'el precio de la clínica sigue')
    } finally {
      sql(`update public.tratamientos set borrado_en = null where id = ${lit(pulpotomia)}`)
      sql(`update public.tratamientos set precio = ${precioOriginal} where id = ${lit(resina)}`)
      sql(`update public.tratamientos set precio_es_ejemplo = true where id = ${lit(resina)}`)
    }
  })

  it('un precio negativo, una unidad inventada o un nombre repetido se rechazan', async () => {
    const base = { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: 'Único', unidad: 'unidad', precio: 1000 }
    assert.equal((await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: base })).status, 201)
    assert.ok((await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { ...base, nombre: 'Negativo', precio: -5 } })).status >= 400)
    assert.ok((await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { ...base, nombre: 'Rara', unidad: 'metro' } })).status >= 400)
    assert.ok((await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: base })).status >= 400, 'dos tratamientos con el mismo nombre confunden al armar el plan')
  })

  it('nada se borra: el usuario no puede DELETE, borrado_en lo oculta y el nombre se puede volver a usar', async () => {
    const base = { clinica_id: B.clinicaId, grupo: 'Prueba', nombre: 'Para borrar', unidad: 'unidad', precio: 1000 }
    const id = (await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: base })).cuerpo[0].id
    const del = await api('DELETE', `/rest/v1/tratamientos?id=eq.${id}`, { token: B.token })
    assert.ok(del.status >= 400 || filasDe(del).length === 0)
    assert.equal(sql(`select count(*) from public.tratamientos where id = ${lit(id)}`), '1')
    sql(`delete from public.tratamientos where id = ${lit(id)}`)
    assert.notEqual(sql(`select borrado_en from public.tratamientos where id = ${lit(id)}`), '', 'un DELETE de la base solo marca borrado_en')
    assert.equal((await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: base })).status, 201)
  })

  it('las sugerencias y las equivalencias no pueden cruzar clínicas (una fila de A no apunta a un tratamiento de B)', async () => {
    const tB = (await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'P', nombre: 'Trat cruce', unidad: 'unidad', precio: 1 } })).cuerpo[0].id
    const hA = sql(`select id from public.hallazgos where clinica_id = ${lit(CLINICA_A)} limit 1`)
    const cruce = await api('POST', '/rest/v1/hallazgo_tratamiento', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, hallazgo_id: hA, tratamiento_id: tB } })
    assert.ok(cruce.status >= 400, `debió rechazarse, dio ${cruce.status}`)
    const cruce2 = await api('POST', '/rest/v1/tratamiento_tarifa', { token: asistenteA, cuerpo: { clinica_id: CLINICA_A, tratamiento_id: tB, tarifa_codigo: '1.1' } })
    assert.ok(cruce2.status >= 400)
  })

  it('agregar y quitar una sugerencia funciona con borrado suave (quitar es marcar borrado_en; volver a agregar la revive)', async () => {
    const h = (await api('POST', '/rest/v1/hallazgos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'P', nombre: 'Hallazgo B', texto_paciente: 'x' } })).cuerpo[0].id
    const t = (await api('POST', '/rest/v1/tratamientos', { token: B.token, cuerpo: { clinica_id: B.clinicaId, grupo: 'P', nombre: 'Trat sugerido', unidad: 'unidad', precio: 1 } })).cuerpo[0].id
    const fila = { clinica_id: B.clinicaId, hallazgo_id: h, tratamiento_id: t }
    const alta = await api('POST', '/rest/v1/hallazgo_tratamiento', { token: B.token, cuerpo: fila })
    assert.equal(alta.status, 201)
    const quitar = await api('PATCH', `/rest/v1/hallazgo_tratamiento?id=eq.${alta.cuerpo[0].id}`, { token: B.token, cuerpo: { borrado_en: new Date().toISOString() } })
    assert.equal(filasDe(quitar).length, 1)
    const revivir = await api('POST', '/rest/v1/hallazgo_tratamiento?on_conflict=hallazgo_id,tratamiento_id', { token: B.token, cuerpo: { ...fila, borrado_en: null }, prefer: 'resolution=merge-duplicates,return=representation' })
    assert.ok([200, 201].includes(revivir.status), `dio ${revivir.status}`)
    assert.equal(revivir.cuerpo[0].id, alta.cuerpo[0].id, 'es la misma fila, no un duplicado')
    assert.equal(sql(`select count(*) from public.hallazgo_tratamiento where hallazgo_id = ${lit(h)} and borrado_en is null`), '1')
  })

  it('las tarifas del Colegio son de lectura para quien ingresó y de nadie más para escribir', async () => {
    assert.equal(filasDe(await api('GET', '/rest/v1/tarifas_colegio?select=codigo&limit=5', { token: B.token })).length, 5, 'las ve cualquier clínica')
    const nueva = await api('POST', '/rest/v1/tarifas_colegio', { token: doctorA, cuerpo: { codigo: 'X.1', descripcion: 'Falsa', unidad: 'unidad', minimo: 1, vigente_desde: '2026-01-01' } })
    assert.ok(nueva.status >= 400)
    const cambio = await api('PATCH', '/rest/v1/tarifas_colegio?codigo=eq.1.1', { token: doctorA, cuerpo: { minimo: 1 } })
    assert.ok(cambio.status >= 400 || filasDe(cambio).length === 0)
    const borrar = await api('DELETE', '/rest/v1/tarifas_colegio?codigo=eq.1.1', { token: doctorA })
    assert.ok(borrar.status >= 400 || filasDe(borrar).length === 0)
    assert.equal(sql(`select minimo from public.tarifas_colegio where codigo = '1.1'`), '48000')
  })

  it('la asistente puede completar los datos de contacto de la clínica (dirección y teléfonos del consentimiento)', async () => {
    const C = await nuevaClinica()
    const r = await api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token: C.token, cuerpo: { direccion: 'San José', contacto: '2556-0000', color: '#2AA9A6', texto_impuestos: 'IVA aparte', vigencia_dias: 20 } })
    assert.equal(filasDe(r).length, 1)
    assert.equal(r.cuerpo[0].direccion, 'San José')
  })
})

describe('archivos: bucket privado y primer tramo de la ruta = clínica', () => {
  let asistenteA, B

  before(async () => {
    asistenteA = await entrar('asistente.prueba@ejemplo.test', CLAVE_SEMILLA)
    B = await nuevaClinica()
  })

  it('el bucket existe, es privado y solo admite imágenes y PDF (nada con scripts, como SVG)', () => {
    assert.equal(sql(`select public from storage.buckets where id = 'clinica-archivos'`), 'f')
    const tipos = sql(`select array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'clinica-archivos'`)
    assert.ok(tipos.includes('image/png') && tipos.includes('application/pdf'))
    assert.ok(!tipos.includes('svg') && !tipos.includes('html'))
  })

  it('cada clínica sube y lee en su carpeta', async () => {
    const ruta = `${CLINICA_A}/pruebas/${guid()}.png`
    assert.equal((await subir(asistenteA, ruta)).status, 200)
    const leido = await bajar(asistenteA, ruta)
    assert.equal(leido.status, 200)
    assert.equal(leido.cuerpo, 'x')
  })

  it('un usuario de B no lee ni sube en la carpeta de A, ni A en la de B', async () => {
    const rutaA = `${CLINICA_A}/pruebas/${guid()}.png`
    assert.equal((await subir(asistenteA, rutaA, 'secreto')).status, 200)
    const lee = await bajar(B.token, rutaA)
    assert.ok(lee.status >= 400 && !lee.cuerpo.includes('secreto'), `B no debió leer: ${lee.status}`)
    const sube = await subir(B.token, `${CLINICA_A}/pruebas/${guid()}.png`)
    assert.ok(sube.status >= 400, `B no debió subir en A: ${sube.status}`)
    const subeA = await subir(asistenteA, `${B.clinicaId}/pruebas/${guid()}.png`)
    assert.ok(subeA.status >= 400, `A no debió subir en B: ${subeA.status}`)
    assert.equal((await subir(B.token, `${B.clinicaId}/pruebas/${guid()}.png`)).status, 200, 'B sí sube en lo suyo')
  })

  it('sin sesión no se lee nada, y una ruta que no empieza con una clínica real se rechaza', async () => {
    const ruta = `${CLINICA_A}/pruebas/${guid()}.png`
    await subir(asistenteA, ruta, 'privado')
    const anon = await bajar(ANON, ruta)
    assert.ok(anon.status >= 400 && !anon.cuerpo.includes('privado'))
    assert.ok((await subir(asistenteA, `suelto-${guid()}.png`)).status >= 400)
    assert.ok((await subir(asistenteA, `no-es-uuid/${guid()}.png`)).status >= 400)
    assert.ok((await subir(asistenteA, `${CLINICA_A}/malo.svg`, '<svg/>', 'image/svg+xml')).status >= 400, 'SVG no se admite')
  })
})
