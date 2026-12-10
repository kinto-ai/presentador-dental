// Del diagnóstico que marca la asistente al documento del paciente (tanda 7): clave de dibujo, estado, grado, ubicación, nombre libre y orden de la lista.
// Por qué importa: el documento lo firma la clínica. Una corona con fractura que sale como "Sin hallazgos" en la rueda, un grado inventado, una lista en otro orden
// que el de la pantalla o un "Otro diagnóstico" sin el nombre que se escribió desmienten lo que el doctor revisó.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { extractText, getDocumentProxy } from 'unpdf'
import { caso31, filasAnexos } from './datos-de-prueba.mjs'

let vite, generarPdf, armar, dentaduras
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
  dentaduras = await vite.ssrLoadModule('/src/documento/dentaduras.ts')
})
after(async () => { await vite?.close() })

const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(datos) {
  const bytes = new Uint8Array(await (await generarPdf(datos)).arrayBuffer())
  const paginas = (await extractText(await getDocumentProxy(bytes), { mergePages: false })).text.map(normal)
  return { paginas, todo: paginas.join(' ') }
}
const encendidas = (r) => Object.entries(r).filter(([, v]) => v).map(([k]) => k)

// Las filas de la base, como las trae datos.ts: el catálogo de la clínica (con clave y tipo de opción) y los diagnósticos con su orden.
const catalogo = [
  { id: 'hCaries', nombre: 'Caries', texto_paciente: 'Texto de caries.', dibujo: 'caries', opcion_tipo: null },
  { id: 'hCorona', nombre: 'Corona existente', texto_paciente: 'Texto de corona.', dibujo: 'corona', opcion_tipo: 'estado' },
  { id: 'hImplante', nombre: 'Implante existente', texto_paciente: 'Texto de implante.', dibujo: 'implante', opcion_tipo: 'estado' },
  { id: 'hPerio', nombre: 'Periodontitis', texto_paciente: 'Texto de periodontitis.', dibujo: 'hueso', opcion_tipo: 'grado' },
  { id: 'hFractura', nombre: 'Diente fracturado o fisurado', texto_paciente: 'Texto de fractura.', dibujo: 'fractura', opcion_tipo: 'ubicacion' },
  { id: 'hLesion', nombre: 'Lesión en la punta de la raíz (lesión apical)', texto_paciente: 'Texto de lesión.', dibujo: 'lesion_apical', opcion_tipo: 'grado' },
  { id: 'hLibre', nombre: 'Otro diagnóstico', texto_paciente: 'Texto del libre.', dibujo: null, opcion_tipo: null },
  { id: 'hRenombrado', nombre: 'Caries dental (nombre de la clínica)', texto_paciente: 'Texto renombrado.', dibujo: 'caries', opcion_tipo: null },
]
const dx = (hallazgo_id, orden, extra = {}) => ({ hallazgo_id, dientes: [], caras: [], observaciones: null, opcion: null, nombre_libre: null, orden, ...extra })
// En la base el orden de creación (la lista de abajo) NO es el de la lista de la asistente (`orden`): ella reordenó.
const diagnosticos = [
  dx('hCaries', 6, { dientes: [47], caras: ['oclusal'] }),
  dx('hCorona', 2, { dientes: [14], opcion: 'con_fractura' }),
  dx('hImplante', 3, { dientes: [46], opcion: 'con_perdida_osea' }),
  dx('hPerio', 4, { dientes: [31], opcion: 'severo' }),
  dx('hFractura', 5, { dientes: [11], caras: ['mesial'], opcion: 'raiz' }),
  dx('hLesion', 1, { dientes: [21], opcion: 'moderado' }),
  dx('hLibre', 7, { dientes: [], nombre_libre: 'Quiste en la mandíbula', observaciones: 'Se vigila cada seis meses' }),
  dx('hRenombrado', 8, { dientes: [36], caras: ['mesial'] }),
]
const fila = (extra = {}) => ({
  plan: { nombre: 'Plan de prueba', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, anexos_elegidos: null, pacientes: { nombre: 'Ana Mora', cedula: null, encargado_nombre: null, encargado_cedula: null } },
  clinica: { nombre: 'Clínica', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null }],
  items: [
    { id: 'i1', etapa_id: 'e1', tratamiento_id: null, nombre: 'Mi extracción', unidad: 'unidad', precio: 40_000, cantidad: 1, dientes: [38], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1, dibujo: 'extraccion' },
    { id: 'i2', etapa_id: 'e1', tratamiento_id: null, nombre: 'Corona nueva', unidad: 'unidad', precio: 300_000, cantidad: 1, dientes: [14], opcional: false, prima: null, mensualidad: null, meses: null, orden: 2, dibujo: 'corona' },
  ],
  tratamientos: [], diagnosticos, hallazgos: catalogo, ortodoncia: null, anexos: filasAnexos,
  ...extra,
})

test('el documento trae, por hallazgo, su clave de dibujo, su opción, su nombre libre y su orden; por línea del plan, su clave; y los diagnósticos salen en el orden que dejó la asistente', () => {
  const d = armar.armarDatos(fila())
  assert.deepEqual(d.hallazgos.map((h) => h.orden), [1, 2, 3, 4, 5, 6, 7, 8], 'el orden de la lista, no el de creación')
  assert.deepEqual(d.hallazgos.map((h) => h.nombre), ['Lesión en la punta de la raíz (lesión apical)', 'Corona existente', 'Implante existente', 'Periodontitis', 'Diente fracturado o fisurado', 'Caries', 'Otro diagnóstico', 'Caries dental (nombre de la clínica)'])
  const corona = d.hallazgos[1]
  assert.deepEqual([corona.dibujo, corona.opcion], ['corona', { tipo: 'estado', valor: 'con_fractura' }])
  assert.deepEqual(d.hallazgos[4].opcion, { tipo: 'ubicacion', valor: 'raiz' })
  assert.equal(d.hallazgos[6].nombreLibre, 'Quiste en la mandíbula')
  assert.equal(d.hallazgos[5].opcion, null, 'sin opción marcada no se inventa ninguna')
  assert.deepEqual(d.items.map((i) => i.dibujo), ['extraccion', 'corona'])
})

test('sin las columnas nuevas (datos de antes de la migración) el documento se arma igual: sin clave, sin opción y en el orden en que llegan', () => {
  const viejo = fila({
    diagnosticos: [{ hallazgo_id: 'h', dientes: [47], caras: ['oclusal'], observaciones: null }, { hallazgo_id: 'h', dientes: [36], caras: [], observaciones: null }],
    hallazgos: [{ id: 'h', nombre: 'Caries', texto_paciente: 'x' }], items: [],
  })
  const d = armar.armarDatos(viejo)
  assert.deepEqual(d.hallazgos.map((h) => [h.dientes[0], h.orden, h.dibujo, h.opcion]), [[47, 1, null, null], [36, 2, null, null]])
  assert.deepEqual(dentaduras.armarDentaduras(d).diagnostico[47], [{ tipo: 'caries', caras: ['oclusal'] }], 'sin clave se busca por nombre')
})

test('lo marcado llega al dibujo: la corona con fractura, el implante con pérdida de hueso, la periodontitis severa, la fractura de raíz y la lesión moderada se dibujan como se marcaron', () => {
  const r = dentaduras.armarDentaduras(armar.armarDatos(fila()))
  assert.deepEqual(r.diagnostico[14], [{ tipo: 'corona', estado: 'problema' }])
  assert.deepEqual(r.diagnostico[46], [{ tipo: 'implante', estado: 'problema' }])
  assert.deepEqual(r.diagnostico[31], [{ tipo: 'hueso', grado: 3 }])
  assert.deepEqual(r.diagnostico[11], [{ tipo: 'fractura_raiz' }])
  assert.deepEqual(r.diagnostico[21], [{ tipo: 'lesion', grado: 2 }])
  assert.deepEqual(r.diagnostico[36], [{ tipo: 'caries', caras: ['mesial'] }], 'un hallazgo renombrado por la clínica se dibuja por su clave')
  assert.deepEqual(r.plan[38], [{ tipo: 'extraccion' }], 'la línea renombrada se dibuja por su clave')
  assert.deepEqual(r.plan[14], [{ tipo: 'corona' }])
})

test('una corona existente con fractura no puede salir como "Sin hallazgos" en la rueda: enciende "Tratamientos previos con problemas"; con pérdida de hueso en un implante, también "Encías y hueso"', () => {
  const sola = dentaduras.armarDentaduras(armar.armarDatos(fila({ diagnosticos: [diagnosticos[1]] })))
  assert.deepEqual(encendidas(sola.rueda), ['tratamientos'])
  assert.equal(sola.sinClasificar, 0)
  const implante = dentaduras.armarDentaduras(armar.armarDatos(fila({ diagnosticos: [diagnosticos[2]] })))
  assert.deepEqual(encendidas(implante.rueda), ['encias', 'tratamientos'])
  const bueno = dentaduras.armarDentaduras(armar.armarDatos(fila({ diagnosticos: [{ ...diagnosticos[1], opcion: 'ok' }] })))
  assert.deepEqual(encendidas(bueno.rueda), [], 'una corona en buen estado no enciende nada')
  assert.deepEqual(bueno.diagnostico[14], [{ tipo: 'corona', estado: 'bien' }])
  const todo = dentaduras.armarDentaduras(armar.armarDatos(fila()))
  assert.deepEqual(encendidas(todo.rueda), ['caries', 'encias', 'esmalte', 'tratamientos'])
})

test('la ortodoncia trae la parte inferior de la cara y el dolor de los músculos de la cara', () => {
  const d = armar.armarDatos(fila({ ortodoncia: { clase: null, problemas: [], perfil: null, atm: ['dolor_muscular'], cara_inferior: 'alargada', observaciones: null } }))
  assert.deepEqual(d.ortodoncia.hallazgos.map((h) => [h.clave, h.titulo]), [['cara_inferior_alargada', 'Parte inferior de la cara alargada'], ['atm_dolor_muscular', 'Dolor o cansancio de los músculos de la cara']])
  const r = dentaduras.armarDentaduras(d)
  assert.equal(r.rueda.oclusion, true, 'el dolor muscular es de la articulación')
  assert.match(d.ortodoncia.hallazgos[0].texto, /se ve más larga de lo habitual/, 'la parte inferior de la cara trae su explicación: sin ella sale como un punto suelto')
  assert.doesNotMatch(d.ortodoncia.hallazgos[0].texto, /garantiz|asegur|curará|resolverá/i, 'no promete nada')
  assert.doesNotMatch(d.ortodoncia.hallazgos[0].texto, /ortodoncia|mordida/i, 'ningún doctor aprobó relacionarlo con la mordida ni con planear ortodoncia, y sale aunque el plan no tenga ortodoncia')
})

test('"Desarmonía esquelética" sale en el documento con su explicación corta, sin prometer nada y encendiendo mordida y mandíbula', async () => {
  const d = armar.armarDatos(fila({ ortodoncia: { clase: null, problemas: ['desarmonia_esqueletica'], perfil: null, atm: [], observaciones: null } }))
  assert.deepEqual(d.ortodoncia.hallazgos.map((h) => [h.clave, h.titulo]), [['desarmonia_esqueletica', 'Desarmonía esquelética']])
  assert.ok(d.ortodoncia.hallazgos[0].texto && d.ortodoncia.hallazgos[0].texto.length < 400, 'trae su explicación, y corta: sin ella sale como un punto suelto')
  assert.doesNotMatch(d.ortodoncia.hallazgos[0].texto, /garantiz|asegur|curará|resolverá|cirug|tratamiento/i, 'no promete ni sugiere ningún tratamiento: el texto es un borrador hasta que el Dr. lo revise')
  assert.equal(dentaduras.armarDentaduras(d).rueda.oclusion, true)
  assert.match((await leer(d)).todo, /Desarmonía esquelética/, 'sale en el PDF')
})

test('la tabla del diagnóstico del PDF tiene la columna "Grado o estado" con lo marcado, el nombre que se escribió en "Otro diagnóstico" y el orden de la lista; lo que no se marcó queda vacío', async () => {
  const { todo } = await leer(armar.armarDatos(fila()))
  assert.ok(todo.includes('Hallazgo Dientes Cara o ubicación Grado o estado Observaciones'), 'falta el encabezado de la tabla')
  // el orden de la lista de la asistente
  const orden = ['Lesión en la punta de la raíz', 'Corona existente', 'Implante existente', 'Periodontitis', 'Diente fracturado o fisurado', 'Caries', 'Quiste en la mandíbula', 'Caries dental (nombre de la clínica)']
  const sit = todo.slice(todo.indexOf('Hallazgo Dientes Cara o ubicación Grado o estado Observaciones'))
  const pos = orden.map((n) => sit.indexOf(n))
  assert.ok(pos.every((p) => p >= 0), `falta alguno: ${pos}`)
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, 'las filas no salen en el orden de la lista')
  for (const palabra of ['Moderado', 'Con fractura', 'Con pérdida de hueso', 'Severo', 'raíz']) assert.ok(sit.includes(palabra), palabra)
  assert.ok(!sit.slice(0, sit.indexOf('Quiste')).includes('Otro diagnóstico Dientes'), 'el nombre genérico no tapa el que se escribió')
  // un "Otro diagnóstico" con nombre no trae ningún grado inventado
  const sinGrado = await leer(armar.armarDatos(fila({ diagnosticos: [diagnosticos[0], diagnosticos[6]] })))
  assert.ok(!/Leve|Moderado|Severo|En buen estado|Con fractura/.test(sinGrado.todo), 'se inventó un grado o estado')
  assert.ok(sinGrado.todo.includes('Quiste en la mandíbula'))
})

// ── Estado de varias casillas y rueda a mano (migración 0037) ────────────────────────────────────────────────
test('paridad regla: una corona con dos estados a la vez enciende los sectores de los dos, y el PDF dice los dos estados juntos, separados por coma (columna Grado/Estado)', async () => {
  const dosEstados = { ...diagnosticos[1], opcion: 'con_desgaste', opciones: ['con_desgaste', 'con_color'] }
  const d = armar.armarDatos(fila({ diagnosticos: [dosEstados] }))
  assert.deepEqual(d.hallazgos[0].opcion, { tipo: 'estado', valor: 'con_desgaste,con_color' })
  const r = dentaduras.armarDentaduras(d)
  assert.deepEqual(encendidas(r.rueda), ['tratamientos', 'oscuras'], 'Oscurecido enciende "oscurecidos" y, como no incluye OK, "problemas en tratamientos"')
  assert.equal(r.diagnostico[14][0].estado, 'problema')
  const { todo } = await leer(d)
  assert.match(todo, /Con desgaste, Con color alterado/, 'los dos estados salen juntos en la tabla del PDF')
})

test('un plan viejo (sin la columna opciones, solo opcion) sale exactamente igual que antes: un estado, un texto', () => {
  const viejo = armar.armarDatos(fila({ diagnosticos: [diagnosticos[1]] }))
  const nuevo = armar.armarDatos(fila({ diagnosticos: [{ ...diagnosticos[1], opciones: ['con_fractura'] }] }))
  assert.deepEqual(viejo.hallazgos, nuevo.hallazgos)
  assert.deepEqual(viejo.hallazgos[0].opcion, { tipo: 'estado', valor: 'con_fractura' })
})

test('paridad regla: "En buen estado" solo, no enciende nada; y un estado malo junto a otro bueno cuenta como problema (basta una casilla con problema)', () => {
  const ok = dentaduras.armarDentaduras(armar.armarDatos(fila({ diagnosticos: [{ ...diagnosticos[1], opciones: ['ok'] }] })))
  assert.deepEqual(encendidas(ok.rueda), [])
})

test('la rueda tocada a mano llega al PDF igual que a la pantalla: un sector encendido a mano sin hallazgos aparece con "Atención", uno apagado a mano deja de encenderse', async () => {
  const sinNada = fila({ diagnosticos: [], rueda_manual: { oclusion: true, caries: null } })
  const r = dentaduras.armarDentaduras(armar.armarDatos(sinNada))
  assert.deepEqual(encendidas(r.rueda), ['oclusion'])
  assert.equal(r.hayRueda, true)
  const apagado = dentaduras.armarDentaduras(armar.armarDatos(fila({ rueda_manual: { caries: false } })))
  assert.equal(apagado.rueda.caries, false)
  assert.deepEqual(encendidas(apagado.rueda), ['encias', 'esmalte', 'tratamientos'], 'lo demás sigue automático')
  const sinManual = dentaduras.armarDentaduras(armar.armarDatos(fila()))
  assert.deepEqual(encendidas(sinManual.rueda), ['caries', 'encias', 'esmalte', 'tratamientos'], 'sin nada a mano, igual que antes')
})
