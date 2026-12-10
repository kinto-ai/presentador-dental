// El PDF que recibe el paciente (Bloque 4). Por qué importa: es lo que lo distingue de una hoja tipo cuenta por cobrar. Si sale con una letra rota,
// un monto sin el símbolo, una fila partida entre páginas o un texto en inglés de fábrica, la clínica tiene que desmentir su propio presupuesto.
// Los números son los del caso real del 2-nov (brackets con descuento de contado, contención y blanqueamiento opcional): ₡1.187.000 a ₡1.337.000.
// Se arma el PDF de verdad (react-pdf, a través de Vite porque el dibujo es JSX), se le saca el texto con unpdf y se miran las posiciones.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { anexosDe, filasAnexos, caso31, clinica, item, plan12 } from './datos-de-prueba.mjs'
import { formatearMonto } from '../lib/montos.ts'
import { extractText, getDocumentProxy } from 'unpdf'

let vite
let generarPdf
let color
let anexos
let md
let armar
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  color = await vite.ssrLoadModule('/src/documento/color.ts')
  anexos = await vite.ssrLoadModule('/src/documento/anexos.ts')
  md = await vite.ssrLoadModule('/src/documento/markdown.ts')
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
})
after(async () => { await vite?.close() })

const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(datos) {
  const blob = await generarPdf(datos)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const crudo = Buffer.from(bytes).toString('latin1')
  const paginas = (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text.map(normal)
  return { bytes, crudo, paginas, todo: paginas.join(' ') }
}

// ── lo que dice el papel ─────────────────────────────────────────────────────────────────
test('el caso de la prueba real sale completo: nombre con tildes y ñ, montos en rango, descuento con nombre, vencimiento y código del profesional', async () => {
  const { bytes, todo } = await leer(caso31())
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-')
  for (const esperado of ['Íñigo Peña Muñoz', '₡1.187.000', '₡1.337.000', 'Pago de contado', '2 de diciembre de 2026', 'CCD-4321', 'Dr. Juan Pérez', 'Clínica Dental Demo', '2 de noviembre de 2026', 'Ortodoncia con brackets']) {
    assert.ok(todo.includes(esperado), `falta "${esperado}" en el documento`)
  }
})

test('el descuento, los subtotales y las cuotas de ortodoncia salen con sus montos exactos', async () => {
  const { todo } = await leer(caso31())
  for (const esperado of ['₡1.107.000', '₡80.000 a ₡230.000', '-₡123.000', 'Prima', '₡300.000', '18 mensualidades', '₡50.000', 'OPCIONAL']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
})

test('la fuente va incrustada: sin ella los ₡, las tildes y la ñ saldrían como cuadros o con otra letra', async () => {
  const { crudo } = await leer(caso31())
  assert.match(crudo, /DMSans/)
})

test('ningún texto de fábrica en inglés, ningún marcador sin llenar, ninguna nota interna ni raya larga', async () => {
  const { todo } = await leer(caso31({ encargado: { nombre: 'Laura Rojas', cedula: '2-2222-3333' } }))
  for (const malo of ['Dear', 'Treatment', 'TYPE', 'Patient Name', 'Total Amount', 'Invoice', 'undefined', 'null', 'NaN', '{{', '}}']) assert.ok(!todo.includes(malo), `aparece "${malo}"`)
  assert.ok(!/estado:/i.test(todo), 'se coló una línea "estado:" de las opciones de pago')
  assert.ok(!todo.includes('Notas para el Dr'), 'se coló la nota interna del consentimiento')
  assert.ok(!todo.includes('—'), 'hay una raya larga')
})

test('el texto de impuestos es el de la clínica; si no hay, la nota fija', async () => {
  const fija = 'Los montos indicados no incluyen el impuesto al valor agregado, que se aplicará por aparte cuando corresponda conforme a la legislación vigente.'
  assert.ok((await leer(caso31())).todo.includes(fija), 'sin texto de la clínica debe salir la nota fija')
  const propio = 'Impuesto de ventas incluido en todos los montos de este presupuesto.'
  const { todo } = await leer(caso31({ clinica: { ...clinica, textoImpuestos: propio } }))
  assert.ok(todo.includes(propio))
  assert.ok(!todo.includes('no incluyen el impuesto al valor agregado'), 'con texto propio no debe salir además la nota fija')
})

test('el consentimiento de ortodoncia es un anexo solo si se elige; en un adulto no lleva las líneas del encargado y en un menor sí', async () => {
  const adulto = (await leer(caso31())).todo
  assert.ok(adulto.includes('Consentimiento informado para tratamiento de ortodoncia'))
  assert.ok(!adulto.includes('Persona encargada'), 'un adulto no tiene encargado')
  assert.ok(!adulto.includes('Cédula del encargado'))
  assert.ok(adulto.includes('Íñigo Peña Muñoz'))
  const menor = (await leer(caso31({ encargado: { nombre: 'Laura Rojas Vega', cedula: '2-2222-3333' } }))).todo
  assert.ok(menor.includes('Persona encargada') && menor.includes('Laura Rojas Vega') && menor.includes('2-2222-3333'))
  const sin = (await leer(caso31({ anexos: anexosDe({ consentimiento: false }) }))).todo
  assert.ok(!sin.includes('Consentimiento informado para tratamiento de ortodoncia'))
})

test('las opciones de pago se llenan con el plan (cuotas y total) y no muestran la nota interna "a confirmar"', async () => {
  const { todo } = await leer(caso31())
  assert.ok(todo.includes('Opciones de pago'))
  assert.ok(todo.includes('prima de ₡300.000 y 18 mensualidades de ₡50.000'), 'las cuotas del plan no se llenaron')
  assert.ok(todo.includes('Puede pagar el total de su tratamiento, ₡1.187.000 a ₡1.337.000'), 'el total del plan no se llenó')
  assert.ok(!todo.includes('a confirmar con el Dr'))
  const sin = (await leer(caso31({ anexos: anexosDe({ consentimiento: false, pago: false }) }))).todo
  assert.ok(!sin.includes('Opciones de pago'))
})

test('un plan sin diagnóstico ni ortodoncia ni textos igual sale, sin secciones vacías', async () => {
  const { todo, paginas } = await leer(caso31({ hallazgos: [], ortodoncia: null, items: caso31().items.map((i) => ({ ...i, texto: null })), anexos: anexosDe({ consentimiento: false, pago: false }) }))
  assert.ok(todo.includes('Qué vamos a hacer'))
  for (const titulo of ['Su situación hoy', 'Qué tiene, explicado', 'Qué es cada tratamiento']) assert.ok(!todo.includes(titulo), `sección vacía: ${titulo}`)
  for (const [i, p] of paginas.entries()) assert.ok(p.length > 80, `la página ${i + 1} está casi vacía`)
})

test('un monto de 8 cifras y un plan de 12 tratamientos pasan de página sin partir ninguna fila ni dejar páginas vacías', async () => {
  const datos = plan12()
  const { bytes, paginas, todo } = await leer(datos)
  assert.ok(todo.includes('₡12.345.678'), 'el monto de 8 cifras no salió completo')
  assert.ok(paginas.length >= 3, `se esperaba un documento de varias páginas y salieron ${paginas.length}`)
  for (const [i, p] of paginas.entries()) assert.ok(p.length > 80, `la página ${i + 1} está casi vacía`)

  // Posición de cada texto: una fila es el nombre (que ocupa varias líneas) y su monto; todo tiene que quedar en una sola página y el monto a la altura de la primera línea.
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  const textos = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent()
    for (const t of items) if (t.str.trim()) textos.push({ pagina: n, y: t.transform[5], str: t.str })
  }
  const buscar = (s) => textos.filter((t) => t.str.includes(s))
  const paginasDeFilas = new Set()
  for (const i of datos.items) {
    const n = i.id.slice(1)
    const inicio = buscar(`Servicio ${n}`), fin = buscar(`FIN${n}`), monto = buscar(`₡${i.precio.toLocaleString('es-CR').replace(/[\s  ,]/g, '.')}`)
    assert.equal(inicio.length, 1, `"Servicio ${n}" debe aparecer una vez`)
    assert.equal(fin.length, 1, `"FIN${n}" debe aparecer una vez`)
    assert.ok(monto.length >= 1, `falta el monto del servicio ${n}`)
    assert.equal(fin[0].pagina, inicio[0].pagina, `la fila ${n} se partió: empieza en la página ${inicio[0].pagina} y termina en la ${fin[0].pagina}`)
    assert.ok(monto.some((m) => m.pagina === inicio[0].pagina && Math.abs(m.y - inicio[0].y) < 6), `el monto de la fila ${n} no está a la altura de su nombre`)
    paginasDeFilas.add(inicio[0].pagina)
  }
  assert.ok(paginasDeFilas.size >= 2, 'la prueba no sirve si toda la tabla cabe en una página: alargar el plan')
})

test('cada hoja con contenido lleva su pie con "Página n de N" (con `bottom` react-pdf lo perdía en silencio)', async () => {
  const { paginas } = await leer(caso31())
  for (let n = 2; n <= paginas.length; n++) assert.ok(paginas[n - 1].includes(`Página ${n} de ${paginas.length}`), `la página ${n} no tiene su pie`)
  assert.ok(!paginas[0].includes('Página 1 de'), 'la portada no lleva pie')
})

test('el logo (PNG) entra al documento', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const conLogo = await leer(caso31({ clinica: { ...clinica, logo: png } }))
  const sinLogo = await leer(caso31())
  assert.ok(conLogo.bytes.length > sinLogo.bytes.length, 'el logo no se incrustó')
  assert.ok(conLogo.todo.includes('Íñigo Peña Muñoz'))
})

// ── piezas puras ─────────────────────────────────────────────────────────────────────────
test('el color de la clínica se oscurece hasta leerse sobre blanco (un amarillo claro no puede ser letra de título)', () => {
  const contraste = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
  }
  for (const hex of ['#FFE066', '#2AA9A6', '#8B7BC8', '#000000', '#FFFFFF']) assert.ok(contraste(color.colorLegible(hex)) >= 4.5, `${hex} no se lee`)
  assert.equal(color.colorLegible('#000000'), '#000000')
  assert.equal(color.colorLegible(null), color.colorLegible('#2AA9A6'), 'sin color se usa el turquesa de la clínica de ejemplo')
  assert.equal(color.colorLegible('rojo'), color.colorLegible(null), 'un color inválido no rompe el documento')
  assert.match(color.colorSuave('#2AA9A6'), /^#[0-9A-F]{6}$/)
})

test('el consentimiento de ortodoncia quita la nota para el Dr., conserva el aviso de borrador y llena o quita lo del encargado', () => {
  const base = readFileSync(new URL('../contenido/consentimiento-ortodoncia.md', import.meta.url), 'utf8')
  const datos = { clinica_nombre: 'Clínica Prueba', paciente_nombre: 'Íñigo Peña Muñoz', profesional_nombre: 'Dr. M', profesional_codigo: '77', tratamiento_nombre: 'Brackets', fecha: '2 de noviembre de 2026' }
  const adulto = anexos.armarAnexo(base, datos, false)
  assert.ok(!adulto.includes('Notas para el Dr'))
  assert.ok(adulto.includes('BORRADOR, FALTA REVISIÓN DEL DR.'), 'todavía no está revisado: el aviso se queda')
  assert.ok(!adulto.includes('{{') && adulto.includes('Íñigo Peña Muñoz') && adulto.includes('código del Colegio 77'))
  assert.ok(!adulto.includes('Persona encargada') && !adulto.includes('Cédula del encargado'))
  const menor = anexos.armarAnexo(base, { ...datos, encargado_nombre: 'Laura Rojas', encargado_cedula: '2-2222-3333' }, true)
  assert.ok(menor.includes('Persona encargada (solo si el paciente es menor de edad): Laura Rojas') && menor.includes('2-2222-3333'))
  assert.equal(anexos.armarAnexo('Cuidados\n\nNo morder duro.', datos, false), 'Cuidados\n\nNo morder duro.', 'un texto sin línea --- sale completo')
})

test('las opciones de pago se leen del archivo sin la línea "estado" y se llenan con los montos del plan', () => {
  const base = readFileSync(new URL('../contenido/opciones-pago.md', import.meta.url), 'utf8')
  const lista = anexos.opcionesDePago(base)
  assert.deepEqual(lista.map((o) => o.nombre), ['Pago de contado', 'Ortodoncia en cuotas', 'Qué incluye cada pago', 'Lo que se cobra por aparte', 'El precio puede cambiar', 'Vigencia del presupuesto', 'Impuestos'])
  assert.ok(lista.every((o) => o.texto && !/estado/i.test(o.texto)))
  assert.equal(anexos.llenar('Total {{monto_total}} y {{otro}}', { monto_total: '₡5' }), 'Total ₡5 y ________________')
})

test('el markdown del consentimiento se separa en bloques con negrita y listas', () => {
  const b = md.bloques('# Título\n\nUna línea\nOtra línea con **negrita**.\n\n- uno\n- dos\n\n## Sub\n\n> aviso')
  assert.deepEqual(b.map((x) => x.tipo), ['h1', 'p', 'li', 'li', 'h2', 'nota'])
  assert.equal(b[1].texto, 'Una línea\nOtra línea con **negrita**.')
  assert.deepEqual(md.partes('a **b** c *d*'), [{ t: 'a ' }, { t: 'b', negrita: true }, { t: ' c ' }, { t: 'd', cursiva: true }])
})

test('un hallazgo marcado en dos dientes se explica una sola vez, con los dos dientes', async () => {
  const caries = caso31().hallazgos[0]
  const { todo } = await leer(caso31({ hallazgos: [caries, { ...caries, dientes: [36], caras: ['mesial', 'distal'], observaciones: null }] }))
  assert.equal(todo.split(caries.texto).length - 1, 1, 'el texto de la caries salió más de una vez')
  assert.ok(todo.includes('diente 47, cara oclusal; diente 36, caras mesial y distal'))
})

test('un diagnóstico libre llamado "Caries" no se junta con la Caries del catálogo, en ningún orden, porque cada una lleva su propio texto', async () => {
  const caries = caso31().hallazgos[0]
  const libre = { nombre: 'Otro diagnóstico', nombreLibre: 'Caries', texto: 'Un diagnóstico que no aparece en la lista.', dientes: [36], caras: [], observaciones: null }
  const real = { ...caries, dientes: [46], caras: ['oclusal'], observaciones: null }
  for (const hallazgos of [[libre, real], [real, libre]]) {
    const { todo } = await leer(caso31({ hallazgos }))
    assert.equal(todo.split(caries.texto).length - 1, 1, 'el texto de la caries real debe salir una vez')
    assert.equal(todo.split(libre.texto).length - 1, 1, 'el texto del diagnóstico libre debe salir una vez')
    assert.ok(todo.includes('anotado por el dentista'), 'el libre con el mismo nombre se marca para distinguirlo')
    assert.ok(!todo.includes('Caries (diente 36; diente 46'), 'no se junta en un solo bloque')
  }
})

test('las filas de la base se convierten en el documento: vigencia, encargado, profesional que aprobó, ortodoncia y textos sin repetir', () => {
  const fila = (extra = {}) => ({
    plan: { nombre: 'Plan', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: 'u2', descuento_nombre: null, descuento_tipo: null, descuento_valor: null, pacientes: { nombre: 'Mateo Solís', cedula: null, encargado_nombre: ' Laura Rojas ', encargado_cedula: '2-2222-3333' } },
    clinica: { nombre: 'Clínica', direccion: null, contacto: ' ', correo: null, color: null, texto_impuestos: '' }, logo: null,
    doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }, { user_id: 'u2', nombre: 'Dra. Dos', codigo_colegio: ' 22 ' }],
    etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa', descripcion: ' ', descuento_nombre: null, descuento_tipo: null, descuento_valor: null }],
    items: [{ id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Brackets', unidad: 'cuotas', precio: 1_200_000, cantidad: 1, dientes: [], opcional: false, prima: 300_000, mensualidad: 50_000, meses: 18, orden: 1 }],
    tratamientos: [{ id: 't1', grupo: 'Ortodoncia', texto_paciente: 'Texto del tratamiento' }],
    diagnosticos: [],
    hallazgos: [{ id: 'h1', nombre: 'Trastorno de la articulación (ATM)', texto_paciente: 'Texto ATM' }, { id: 'h2', nombre: 'Maloclusión Clase II', texto_paciente: 'Texto clase II' }],
    ortodoncia: { clase: 'II', problemas: [], perfil: null, atm: ['chasquido', 'dolor'], observaciones: null },
    anexos: [{ id: 'a1', clave: 'consentimiento-ortodoncia', titulo: 'C', texto: 'x' }, { id: 'a2', clave: 'opciones-pago', titulo: 'P', texto: 'x' }, { id: 'a3', clave: null, titulo: 'Propio', texto: 'x' }],
    ...extra,
  })
  const d = armar.armarDatos(fila(), new Date(2026, 10, 2))
  assert.equal(d.plan.vencimiento.getTime(), new Date(2026, 11, 2).getTime(), 'la vigencia son 30 días desde la fecha del documento')
  assert.deepEqual(d.encargado, { nombre: 'Laura Rojas', cedula: '2-2222-3333' })
  assert.deepEqual(d.profesional, { nombre: 'Dra. Dos', codigo: '22' }, 'firma quien aprobó el plan')
  assert.deepEqual(d.ortodoncia.hallazgos.map((h) => [h.clave, h.texto]), [['clase_II', 'Texto clase II'], ['atm_chasquido', 'Texto ATM'], ['atm_dolor', null]])
  assert.equal(d.items[0].texto, 'Texto del tratamiento')
  assert.equal(d.clinica.telefonos, null, 'un campo en blanco no se imprime')
  assert.equal(d.etapas[0].descripcion, null)
  assert.deepEqual(d.anexos.map((a) => [a.clave, a.elegido]), [['consentimiento-ortodoncia', true], ['opciones-pago', true], [null, false]], 'un plan con ortodoncia lleva el consentimiento por defecto y un anexo propio no va hasta que se marca')
  const sin = armar.armarDatos(fila({ plan: { ...fila().plan, aprobado_por: null, enviado_en: '2026-12-20T15:00:00Z', pacientes: { nombre: 'Ana', cedula: null, encargado_nombre: null, encargado_cedula: null } }, items: [{ ...fila().items[0], unidad: 'unidad' }], tratamientos: [{ id: 't1', grupo: 'Restauraciones', texto_paciente: null }] }))
  assert.equal(sin.encargado, null)
  assert.equal(sin.profesional.nombre, 'Dr. Uno', 'sin aprobación firma el primer doctor de la clínica')
  assert.equal(sin.plan.fecha.toISOString(), '2026-12-20T15:00:00.000Z', 'un plan enviado conserva la fecha de envío')
  assert.equal(sin.plan.vencimiento.getMonth(), 0, '20 de diciembre más 30 días cae en enero')
  assert.deepEqual(sin.anexos.map((a) => a.elegido), [false, true, false])
})

test('si la última etapa tiene un solo tratamiento, ese tratamiento, el subtotal y el total quedan en la misma página (con cualquier largo de lo anterior)', async () => {
  const sueltos = []
  for (let n = 1; n <= 14; n++) {
    const previos = Array.from({ length: n }, (_, i) => item(`p${i}`, 'e1', `Previo ${i + 1} de ${n} con un nombre bastante largo para que ocupe dos líneas dentro de la tabla del presupuesto de prueba`, 100_000 + i))
    const ultimo = item('u', 'e2', 'ULTIMO tratamiento', 7_654_321)
    const total = previos.reduce((s, i) => s + i.precio, 0) + ultimo.precio
    const datos = caso31({
      etapas: [{ id: 'e1', orden: 1, nombre: 'Primera', descripcion: null, descuento: null }, { id: 'e2', orden: 2, nombre: 'Última', descripcion: null, descuento: null }],
      items: [...previos, ultimo], anexos: anexosDe({ consentimiento: false, pago: false }),
    })
    const { bytes } = await leer(datos)
    const pdf = await getDocumentProxy(new Uint8Array(bytes))
    const paginaDe = async (texto) => {
      for (let p = 1; p <= pdf.numPages; p++) if ((await (await pdf.getPage(p)).getTextContent()).items.some((t) => t.str.includes(texto))) return p
      return null
    }
    const [pItem, pTotal] = [await paginaDe('ULTIMO tratamiento'), await paginaDe(formatearMonto(total))]
    if (pItem !== pTotal) sueltos.push(`${n} tratamientos antes: el último está en la página ${pItem} y el total en la ${pTotal}`)
  }
  assert.deepEqual(sueltos, [], 'el total quedó solo en otra página')
})

test('sin ningún doctor en la clínica, la firma lleva una línea para completar a mano (como el código)', () => {
  const base = { plan: { nombre: 'P', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, pacientes: { nombre: 'Ana', cedula: null, encargado_nombre: null, encargado_cedula: null } }, clinica: { nombre: 'C', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null, doctores: [], etapas: [], items: [], tratamientos: [], diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: filasAnexos }
  assert.deepEqual(armar.armarDatos(base).profesional, { nombre: '________________', codigo: null })
  assert.equal(armar.armarDatos({ ...base, doctores: [{ user_id: 'u', nombre: '  ', codigo_colegio: null }] }).profesional.nombre, '________________')
})

test('una etapa con el nombre de fábrica "Etapa 2" se rotula "Etapa 2", no "Etapa 2: Etapa 2" (la asistente casi nunca la renombra); un nombre propio sí va después de los dos puntos', async () => {
  const base = caso31()
  const etapas = [{ ...base.etapas[0], nombre: 'Etapa 1' }, { ...base.etapas[1], nombre: 'Contención y estética' }]
  const { todo } = await leer(caso31({ etapas }))
  assert.ok(!todo.includes('Etapa 1: Etapa 1'), 'repite el nombre de fábrica')
  assert.ok(todo.includes('Etapa 1 Ortodoncia con brackets') || /Etapa 1(?!:)/.test(todo), 'falta el rótulo "Etapa 1"')
  assert.ok(todo.includes('Etapa 2: Contención y estética'), 'un nombre propio debe seguir saliendo con los dos puntos')
})

// ── Bloque A (v1.1.0): nota interna, contacto de la clínica y siguiente paso ─────────────────────
const filaConNotas = (clinicaExtra = {}) => ({
  plan: { nombre: 'Plan', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, pacientes: { nombre: 'Mateo Solís', cedula: null, encargado_nombre: null, encargado_cedula: null } },
  clinica: { nombre: 'Clínica', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null, ...clinicaExtra }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null }],
  items: [{ id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Resina simple', unidad: 'unidad', precio: 30_000, cantidad: 1, dientes: [47], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1 }],
  tratamientos: [{ id: 't1', grupo: 'Restauraciones', texto_paciente: null }],
  diagnosticos: [{ hallazgo_id: 'h1', dientes: [47], caras: ['oclusal'], observaciones: 'Caries en la muela de abajo a la derecha', nota_interna: 'resina por favor' }],
  hallazgos: [{ id: 'h1', nombre: 'Caries', texto_paciente: 'Una caries es una zona del diente desgastada por bacterias.' }],
  ortodoncia: null, anexos: filasAnexos,
})

test('la nota interna del diagnóstico nunca llega al PDF y la nota para el paciente sí: una indicación clínica franca ("resina por favor") no es para el paciente', async () => {
  const datos = armar.armarDatos(filaConNotas())
  assert.ok(!JSON.stringify(datos).includes('resina por favor'), 'la nota interna se coló en los datos del documento')
  const { todo, crudo } = await leer(datos)
  assert.ok(todo.includes('Caries en la muela de abajo a la derecha'), 'falta la nota para el paciente')
  assert.ok(!todo.includes('resina por favor') && !crudo.includes('resina por favor'), 'la nota interna salió en el PDF')
})

test('lo único que lee el documento de la base es la lista de columnas de datos.ts: si alguien le suma nota_interna, la nota interna viajaría al PDF', () => {
  const fuente = readFileSync(new URL('./datos.ts', import.meta.url), 'utf8')
  const diagnosticos = /from\('diagnosticos'\)\.select\('([^']*)'/.exec(fuente)?.[1]
  assert.ok(diagnosticos, 'no se encontró la consulta de diagnósticos')
  assert.ok(!diagnosticos.includes('nota_interna'), 'datos.ts lee la nota interna')
  assert.ok(diagnosticos.includes('observaciones'), 'la nota para el paciente debe seguir leyéndose')
})

test('con el contacto vacío no sale ninguna línea "Teléfonos:", "Correo:" ni "Dirección:" (ni el consentimiento ni el cierre); con el contacto cargado salen todas', async () => {
  const vacio = await leer(caso31({ clinica: { ...clinica, telefonos: null, direccion: null, correo: null } }))
  for (const etiqueta of ['Teléfonos:', 'Correo:', 'Dirección:']) assert.ok(!vacio.todo.includes(etiqueta), `sale "${etiqueta}" sin dato`)
  assert.ok(vacio.todo.includes('Cómo aceptar su plan'), 'el siguiente paso sale aunque no haya contacto')

  const lleno = await leer(caso31())
  for (const esperado of ['Teléfonos: 2556-0000 / 8888-0000', 'Correo: clinica@ejemplo.test', 'Dirección: Avenida Central, San José']) {
    // una vez en la portada o el consentimiento y otra en el cierre: el paciente ve a quién llamar en el momento de decidir
    assert.ok(lleno.todo.split(esperado).length - 1 >= 1, `falta "${esperado}"`)
  }
  const cierre = lleno.todo.slice(lleno.todo.indexOf('Cómo aceptar su plan'))
  assert.ok(cierre.includes('Teléfonos: 2556-0000 / 8888-0000') && cierre.includes('Correo: clinica@ejemplo.test') && cierre.includes('Dirección: Avenida Central'), 'el cierre no trae los datos de la clínica')
})

test('"Cómo aceptar su plan" dice hasta cuándo vale el presupuesto y cómo aceptar, y con solo un dato cargado imprime solo ese', async () => {
  const { todo } = await leer(caso31({ clinica: { ...clinica, telefonos: '2556-0000', direccion: null, correo: null }, anexos: anexosDe({ consentimiento: false, pago: false }) }))
  const cierre = todo.slice(todo.indexOf('Cómo aceptar su plan'))
  assert.ok(cierre.includes('firmar la aceptación') && cierre.includes('válido hasta el 2 de diciembre de 2026'))
  assert.ok(cierre.includes('Teléfonos: 2556-0000') && !cierre.includes('Correo:') && !cierre.includes('Dirección:'))
})

test('el consentimiento quita la línea de contacto que la clínica no cargó (no "Teléfonos: ________") y conserva la que sí', () => {
  const base = readFileSync(new URL('../contenido/consentimiento-ortodoncia.md', import.meta.url), 'utf8')
  const datos = { clinica_nombre: 'Clínica Prueba', clinica_direccion: 'San José', clinica_telefonos: null, clinica_correo: '  ', paciente_nombre: 'Ana', profesional_nombre: 'Dr. M', profesional_codigo: '77', tratamiento_nombre: 'Brackets', fecha: '2 de noviembre de 2026' }
  const texto = anexos.armarAnexo(base, datos, false)
  assert.ok(texto.includes('San José') && !texto.includes('Teléfonos:') && !texto.includes('Correo:'))
  assert.ok(anexos.armarAnexo(base, { ...datos, clinica_telefonos: '2556-0000' }, false).includes('Teléfonos: 2556-0000'))
})

test('el aviso de preferencias incompletas nombra exactamente lo que falta (logo, teléfono, dirección, correo) y no dice nada si no falta nada', () => {
  assert.deepEqual(armar.faltaEnPreferencias({ logo: null, telefonos: null, direccion: null, correo: null }), ['el logo', 'el teléfono', 'la dirección', 'el correo'])
  assert.deepEqual(armar.faltaEnPreferencias({ logo: 'data:image/png;base64,AA', telefonos: '2556-0000', direccion: null, correo: 'c@ejemplo.test' }), ['la dirección'])
  assert.deepEqual(armar.faltaEnPreferencias({ logo: 'data:image/png;base64,AA', telefonos: '2556-0000', direccion: 'San José', correo: 'c@ejemplo.test' }), [])
  // armarDatos ya recorta los espacios: una clínica con el teléfono en blanco ("  ") cuenta como sin teléfono
  assert.deepEqual(armar.faltaEnPreferencias(armar.armarDatos(filaConNotas({ contacto: '  ', direccion: 'San José', correo: 'c@ejemplo.test' })).clinica), ['el logo', 'el teléfono'])
})

// ── Bloque C (v1.1.0): descuento por línea, nota por línea y línea libre ─────────────────────────
const contado10 = { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }
const SIN_DESC = { descuento_nombre: null, descuento_tipo: null, descuento_valor: null }
/** El caso A del Bloque C como lo entrega la base: 10% solo en la línea de brackets (no en la etapa), con nota; resina oclusal 47, retenedor y blanqueamiento opcional. */
const filaCasoA = (extraBrackets = {}, extra = {}) => ({
  plan: { nombre: 'Ortodoncia con brackets', numero: '0001', enviado_en: null, vigencia_dias: 30, aprobado_por: 'u1', ...SIN_DESC, pacientes: { nombre: 'Íñigo Peña Muñoz', cedula: '1-1111-2222', encargado_nombre: null, encargado_cedula: null } },
  clinica: { nombre: 'Clínica', direccion: 'San José', contacto: '2222-3333', correo: 'c@ejemplo.test', color: '#2AA9A6', texto_impuestos: null }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Corrección', descripcion: null, ...SIN_DESC }, { id: 'e2', orden: 2, nombre: 'Estética', descripcion: null, ...SIN_DESC }],
  items: [
    { id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Ortodoncia con brackets metálicos', unidad: 'cuotas', precio: 1_200_000, cantidad: 1, dientes: [], opcional: false, prima: 300_000, mensualidad: 50_000, meses: 18, orden: 1, nota: 'Incluye 24 controles mensuales', descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10, ...extraBrackets },
    { id: 'i2', etapa_id: 'e1', tratamiento_id: 't2', nombre: 'Resina oclusal', unidad: 'diente', precio: 30_000, cantidad: 1, dientes: [47], opcional: false, prima: null, mensualidad: null, meses: null, orden: 2, nota: null, ...SIN_DESC },
    { id: 'i3', etapa_id: 'e2', tratamiento_id: 't3', nombre: 'Retenedor fijo', unidad: 'unidad', precio: 80_000, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1, nota: null, ...SIN_DESC },
    { id: 'i4', etapa_id: 'e2', tratamiento_id: 't4', nombre: 'Blanqueamiento dental', unidad: 'unidad', precio: 150_000, cantidad: 1, dientes: [], opcional: true, prima: null, mensualidad: null, meses: null, orden: 2, nota: null, ...SIN_DESC },
  ],
  tratamientos: [{ id: 't1', grupo: 'Ortodoncia', texto_paciente: null }, { id: 't2', grupo: 'Restauraciones', texto_paciente: null }, { id: 't3', grupo: 'Ortodoncia', texto_paciente: null }, { id: 't4', grupo: 'Estética', texto_paciente: null }],
  diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: filasAnexos,
  ...extra,
})

test('descuento de 10% solo en la línea de brackets en cuotas: el PDF muestra ₡1.200.000 en cuotas, el descuento, ₡1.080.000 de contado, y los totales se pueden reconstruir sin ninguna cifra suelta', async () => {
  const datos = armar.armarDatos(filaCasoA(), new Date(2026, 10, 3))
  const { todo } = await leer(datos)
  for (const esperado of [
    'Prima ₡300.000 y 18 mensualidades de ₡50.000', '₡1.200.000', 'Descuento: Pago de contado (10%)', '-₡120.000', 'Precio de contado', '₡1.080.000',
    '₡1.110.000', // subtotal de la etapa 1: 1.080.000 de contado + 30.000 de la resina
    '₡80.000 a ₡230.000', '₡1.190.000 a ₡1.340.000', // total: 1.110.000 + (80.000 a 230.000)
    'suman ₡1.200.000', 'Total de contado', 'Los descuentos no cambian la prima ni las mensualidades; en cuotas se rebajan solo del resto del plan.',
    'Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡300.000 y 18 mensualidades de ₡50.000) + resto del plan ₡110.000 a ₡260.000 = ₡1.310.000 a ₡1.460.000.', // 1.200.000 de cuotas + resto (30.000 de la resina + 80.000 a 230.000)
  ]) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.equal(todo.split('Descuento: ').length - 1, 1, 'el descuento de la línea sale una sola vez: la etapa y el plan no tienen descuento')
  assert.ok(!todo.includes('Subtotal de la etapa ₡1.230.000'), 'el subtotal no puede ser el bruto')
  const calculo = (await vite.ssrLoadModule('/src/lib/totales.ts')).calcularPlan(datos.etapas, datos.items, datos.descuentoPlan)
  assert.deepEqual(calculo.neto, { min: 1_190_000, max: 1_340_000 }, 'el PDF y la pantalla usan calcularPlan: mismo total')
})

test('la prima y las mensualidades no cambian con el descuento de línea: son las mismas con y sin descuento', async () => {
  const con = (await leer(armar.armarDatos(filaCasoA()))).todo
  const sin = (await leer(armar.armarDatos(filaCasoA({ descuento_nombre: null, descuento_tipo: null, descuento_valor: null })))).todo
  for (const t of [con, sin]) assert.ok(t.includes('Prima ₡300.000 y 18 mensualidades de ₡50.000'))
  assert.ok(!sin.includes('Descuento:') && !sin.includes('Precio de contado') && !sin.includes('Los descuentos no cambian') && !sin.includes('Total de contado'), 'sin descuento no sale nada de lo del descuento')
  assert.ok(sin.includes('₡1.230.000') && sin.includes('₡1.310.000 a ₡1.460.000'), 'sin descuento el total es el de siempre')
})

test('descuento de línea y de etapa a la vez: la fila de la etapa muestra solo lo que quita la etapa (sobre las líneas ya descontadas), no lo cuenta dos veces', async () => {
  const fila = filaCasoA({}, { etapas: [{ id: 'e1', orden: 1, nombre: 'Corrección', descripcion: null, descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10 }, { id: 'e2', orden: 2, nombre: 'Estética', descripcion: null, ...SIN_DESC }] })
  const { todo } = await leer(armar.armarDatos(fila))
  // líneas: 1.080.000 + 30.000 = 1.110.000; la etapa quita 10% = 111.000; queda 999.000
  for (const esperado of ['-₡120.000', '-₡111.000', '₡999.000', '₡1.079.000 a ₡1.229.000']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
})

test('un descuento de línea que no es de cuotas muestra el precio, lo que se descuenta y lo que queda', async () => {
  const fila = filaCasoA({}, {})
  fila.items[1] = { ...fila.items[1], precio: 50_000, cantidad: 2, descuento_nombre: 'Cortesía', descuento_tipo: 'monto', descuento_valor: 10_000 }
  const { todo } = await leer(armar.armarDatos(fila))
  for (const esperado of ['2 × ₡50.000', '₡100.000', 'Descuento: Cortesía', '-₡10.000', 'Con descuento', '₡90.000']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.equal(todo.split('Los descuentos no cambian la prima').length - 1, 1, 'la aclaración de que el descuento no baja las cuotas sale una vez, por el 10% de los brackets en cuotas')
  assert.ok(todo.includes('Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡300.000 y 18 mensualidades de ₡50.000) + resto del plan ₡170.000 a ₡320.000 = ₡1.370.000 a ₡1.520.000.'), 'en cuotas los brackets valen 1.200.000 enteros; la resina (2 × 50.000 menos ₡10.000 = 90.000) sí lleva su descuento: 1.200.000 + 90.000 + 80.000 de retenedor, y 150.000 más con el blanqueamiento')
})

test('la nota de la línea sale en el PDF junto a ella; una nota en blanco no deja nada', async () => {
  const { paginas } = await leer(armar.armarDatos(filaCasoA()))
  const pagina = paginas.find((p) => p.includes('Incluye 24 controles mensuales'))
  assert.ok(pagina && pagina.includes('Ortodoncia con brackets metálicos'), 'la nota debe estar en la misma página que su línea')
  const datos = armar.armarDatos(filaCasoA({ nota: '   ' }))
  assert.equal(datos.items[0].nota, null)
})

test('el anexo de pago solo promete el detalle de lo que incluye cada pago si la línea de cuotas trae nota; sin nota no lo promete, y lo que se cobra por aparte sale igual', async () => {
  const con = (await leer(armar.armarDatos(filaCasoA()))).todo
  assert.ok(con.includes('Qué incluye cada pago') && con.includes('Su plan indica lo que incluyen la prima y las mensualidades. Incluye 24 controles mensuales.'), 'con nota, el anexo repite lo que incluye')
  const sin = (await leer(armar.armarDatos(filaCasoA({ nota: null })))).todo
  assert.ok(!sin.includes('Qué incluye cada pago'), 'sin nota el anexo prometería un detalle que el plan no trae')
  assert.ok(!sin.includes('Su plan detalla'), 'el texto viejo que prometía el detalle ya no existe')
  for (const t of [con, sin]) assert.ok(t.includes('se cobran por aparte'), 'lo que se cobra por aparte debe seguir saliendo')
  assert.ok(!sin.includes('{{') && !con.includes('{{'), 'ningún marcador sin llenar')
})

test('una línea libre (sin tratamiento del catálogo) sale en el PDF con su nombre, precio y nota, sin romper la explicación de cada tratamiento', async () => {
  const fila = filaCasoA()
  fila.items.push({ id: 'i5', etapa_id: 'e1', tratamiento_id: null, nombre: 'Valoración', unidad: 'unidad', precio: 25_000, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden: 3, nota: 'Se descuenta si inicia el tratamiento', ...SIN_DESC })
  fila.tratamientos = [{ id: 't1', grupo: 'Ortodoncia', texto_paciente: 'Los brackets mueven los dientes poco a poco.' }, ...fila.tratamientos.slice(1)]
  const datos = armar.armarDatos(fila)
  const libre = datos.items.find((i) => i.nombre === 'Valoración')
  assert.deepEqual([libre.texto, libre.nota], [null, 'Se descuenta si inicia el tratamiento'])
  const { todo } = await leer(datos)
  for (const esperado of ['Valoración', '₡25.000', 'Se descuenta si inicia el tratamiento', 'Qué es cada tratamiento', 'Los brackets mueven los dientes poco a poco.']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.equal(todo.split('Valoración').length - 1, 1, 'la línea libre no tiene explicación aparte: sale solo en la tabla')
  assert.ok(!todo.includes('undefined') && !todo.includes('null'))
  // el total suma la línea libre: 1.110.000 + 25.000 en la etapa 1
  assert.ok(todo.includes('₡1.135.000'))
})

test('un plan hecho solo de líneas libres (sin ningún tratamiento del catálogo) también sale: valoración ₡25.000 más limpieza', async () => {
  const linea = (id, nombre, precio, orden) => ({ id, etapa_id: 'e1', tratamiento_id: null, nombre, unidad: 'unidad', precio, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden, nota: null, ...SIN_DESC })
  const fila = filaCasoA({}, { items: [linea('a', 'Valoración', 25_000, 1), linea('b', 'Limpieza dental', 40_000, 2)], tratamientos: [] })
  const { todo } = await leer(armar.armarDatos(fila))
  for (const esperado of ['Valoración', 'Limpieza dental', '₡65.000']) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  assert.ok(!todo.includes('Qué es cada tratamiento'), 'sin textos del catálogo no hay sección vacía')
})

// ── v1.1.1: total en cuotas y notas por diente ───────────────────────────────────────────────────
const lineaContado = { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }
const casoA = (cambios = {}) => caso31({
  etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento: null }],
  items: [
    item('i1', 'e1', 'Ortodoncia con brackets metálicos', 1_200_000, { unidad: 'cuotas', cuotas: { prima: 300_000, mensualidad: 50_000, meses: 18 }, descuento: lineaContado }),
    item('i2', 'e1', 'Resina simple', 50_000, { unidad: 'diente', dientes: [47] }),
    item('i3', 'e1', 'Blanqueamiento dental', 150_000, { opcional: true }),
  ],
  anexos: anexosDe({ consentimiento: false, pago: false }),
  ...cambios,
})

test('con ortodoncia en cuotas y descuento en la línea, el PDF dice también cuánto paga en total quien elige cuotas (caso A: contado ₡1.130.000 a ₡1.280.000, en cuotas ₡1.250.000 a ₡1.400.000), con la misma cuenta de totales.ts', async () => {
  const { todo } = await leer(casoA())
  assert.ok(todo.includes('Total de contado') && todo.includes('₡1.130.000 a ₡1.280.000'), 'el total de contado no cambia')
  assert.ok(todo.includes('Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡300.000 y 18 mensualidades de ₡50.000) + resto del plan ₡50.000 a ₡200.000 = ₡1.250.000 a ₡1.400.000.'), 'falta el total en cuotas con su suma')
  assert.ok(todo.includes('Los descuentos no cambian la prima ni las mensualidades; en cuotas se rebajan solo del resto del plan.'))
  const sinOpcional = await leer(casoA({ items: casoA().items.slice(0, 2) }))
  assert.ok(sinOpcional.todo.includes('Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡300.000 y 18 mensualidades de ₡50.000) + resto del plan ₡50.000 = ₡1.250.000.') && sinOpcional.todo.includes('₡1.130.000'), 'sin opcionales es una sola cifra, igual a ₡1.200.000 de cuotas + ₡50.000 de la resina')
})

test('sin ningún descuento que llegue a la línea de cuotas, o sin cuotas, el PDF no agrega el total en cuotas (contado y cuotas serían la misma cifra)', async () => {
  const sinDescuento = await leer(casoA({ items: casoA().items.map((i) => ({ ...i, descuento: null })) }))
  assert.ok(!sinDescuento.todo.includes('Si elige pagar la ortodoncia en cuotas') && !sinDescuento.todo.includes('Total de contado'))
  const sinCuotas = await leer(casoA({ items: [item('i2', 'e1', 'Resina simple', 50_000, { descuento: lineaContado })] }))
  assert.ok(!sinCuotas.todo.includes('Si elige pagar la ortodoncia en cuotas'))
})

test('un descuento de etapa o de plan que alcanza la línea de cuotas también separa el contado del total en cuotas: la regla es una sola para todo descuento', async () => {
  const etapaConDescuento = casoA({ etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento: lineaContado }], items: casoA().items.map((i) => ({ ...i, descuento: null })) })
  const { todo } = await leer(etapaConDescuento)
  // contado: (1.200.000 + 50.000) -10% = 1.125.000, con el opcional (1.400.000) -10% = 1.260.000
  // en cuotas: 1.200.000 + 50.000 -10% = 1.245.000, con el opcional 1.200.000 + 200.000 -10% = 1.380.000
  assert.ok(todo.includes('₡1.125.000 a ₡1.260.000'), 'contado con el 10% de la etapa sobre todo')
  assert.ok(todo.includes('Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡300.000 y 18 mensualidades de ₡50.000) + resto del plan ₡45.000 a ₡180.000 = ₡1.245.000 a ₡1.380.000.'), 'las cuotas no bajan: solo el resto lleva el 10%')
})

// Caso A de la 1.2.0 (bloque F): brackets en cuotas con precio total ₡1.200.000 repartido con los valores de fábrica (20% y 24 meses: prima ₡240.000 y 24 de ₡40.000),
// 10% de contado en la línea, resina oclusal 47 de ₡50.000, blanqueamiento opcional de ₡150.000 y un descuento de plan de ₡20.000.
const casoAF = (cambios = {}) => casoA({
  items: [
    item('i1', 'e1', 'Ortodoncia con brackets metálicos', 1_200_000, { unidad: 'cuotas', cuotas: { prima: 240_000, mensualidad: 40_000, meses: 24 }, descuento: lineaContado }),
    item('i2', 'e1', 'Resina oclusal', 50_000, { unidad: 'diente', dientes: [47] }),
    item('i3', 'e1', 'Blanqueamiento dental', 150_000, { opcional: true }),
  ],
  descuentoPlan: { nombre: 'Descuento por referido', tipo: 'monto', valor: 20_000 },
  ...cambios,
})

test('caso A con descuento de línea y de plan: contado ₡1.110.000 a ₡1.260.000, en cuotas ₡1.230.000 a ₡1.380.000, y cada cifra se puede reconstruir en el papel', async () => {
  const { todo } = await leer(casoAF())
  // contado: brackets 1.200.000 - 120.000 = 1.080.000; + resina 50.000 = 1.130.000; plan -20.000 = 1.110.000 (con el blanqueamiento 1.260.000)
  // en cuotas: brackets 1.200.000 enteros + resina 50.000 - 20.000 del plan = 1.230.000 (con el blanqueamiento 1.380.000)
  for (const esperado of [
    'Prima ₡240.000 y 24 mensualidades de ₡40.000', 'Descuento: Pago de contado (10%)', '-₡120.000', '₡1.080.000', 'Subtotal de la etapa ₡1.130.000 a ₡1.280.000',
    'Descuento: Descuento por referido, sobre todo el plan', '-₡20.000', 'Total de contado ₡1.110.000 a ₡1.260.000',
    'Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡240.000 y 24 mensualidades de ₡40.000) + resto del plan ₡30.000 a ₡180.000 = ₡1.230.000 a ₡1.380.000.',
  ]) assert.ok(todo.includes(esperado), `falta "${esperado}"`)
  const t = await vite.ssrLoadModule('/src/lib/totales.ts')
  const d = casoAF()
  assert.deepEqual(t.calcularPlan(d.etapas, d.items, d.descuentoPlan).neto, { min: 1_110_000, max: 1_260_000 })
  assert.deepEqual(t.calcularPlanEnCuotas(d.etapas, d.items, d.descuentoPlan).neto, { min: 1_230_000, max: 1_380_000 })
})

test('el paciente puede reconstruir el total en cuotas con lo escrito en el PDF: con 10% de plan sobre brackets + resina, ₡1.200.000 + ₡45.000 = ₡1.245.000 (el 10% solo rebaja la resina)', async () => {
  const datos = casoAF({
    items: casoAF().items.slice(0, 2).map((i) => ({ ...i, descuento: null })),
    descuentoPlan: { nombre: 'Descuento de plan', tipo: 'porcentaje', valor: 10 },
  })
  const { todo } = await leer(datos)
  const frase = todo.match(/Si elige pagar la ortodoncia en cuotas: (.*?)\. Los descuentos no cambian/)
  assert.ok(frase, 'falta la frase del total en cuotas')
  const monto = (t) => Number(t.replace(/\./g, ''))
  const sumandos = [...frase[1].split(' = ')[0].matchAll(/(?:brackets metálicos|resto del plan) ₡([\d.]+)/g)].map((m) => monto(m[1]))
  const total = monto(frase[1].split(' = ')[1].replace('₡', ''))
  assert.deepEqual(sumandos, [1_200_000, 45_000], 'la ortodoncia entera y la resina con su 10% (50.000 menos 5.000)')
  assert.equal(sumandos.reduce((a, b) => a + b, 0), total, 'la suma escrita da el total')
  assert.equal(total, 1_245_000)
  assert.ok(todo.includes('Total de contado ₡1.125.000'), 'de contado el 10% sí baja todo: 1.250.000 menos 125.000')
})

test('si el descuento de plan es un monto mayor que el resto, el desglose lo dice sin inventar un "resto": ₡1.200.000 = ₡1.200.000', async () => {
  const datos = casoAF({
    items: casoAF().items.slice(0, 2).map((i) => ({ ...i, descuento: null })),
    descuentoPlan: { nombre: 'Descuento de plan', tipo: 'monto', valor: 100_000 },
  })
  const { todo } = await leer(datos)
  assert.ok(todo.includes('Si elige pagar la ortodoncia en cuotas: Ortodoncia con brackets metálicos ₡1.200.000 (prima ₡240.000 y 24 mensualidades de ₡40.000) = ₡1.200.000.'), 'sin resto, la ortodoncia sola es el total')
  assert.ok(todo.includes('Total de contado ₡1.150.000'), 'de contado: 1.250.000 menos 100.000')
})

// ── v1.2.0: tamaño de hoja ───────────────────────────────────────────────────────────────────────
const LETTER = [612, 792], A4 = [595.28, 841.89]
async function medidas(bytes) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  const paginas = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n)
    const [, , ancho, alto] = pagina.view
    const { items } = await pagina.getTextContent()
    paginas.push({ ancho, alto, textos: items.filter((t) => t.str.trim()).map((t) => ({ x: t.transform[4], y: t.transform[5], ancho: t.width, str: t.str })) })
  }
  return paginas
}

test('sin dato de hoja, o con carta, el PDF sale en carta (612 x 792) y con A4 sale en A4 (595 x 842): es la elección de la clínica', async () => {
  for (const [hoja, [ancho, alto]] of [[undefined, LETTER], ['carta', LETTER], ['a4', A4]]) {
    const { bytes } = await leer(casoAF({ clinica: { ...clinica, hoja } }))
    const paginas = await medidas(bytes)
    for (const p of paginas) assert.ok(Math.abs(p.ancho - ancho) < 0.5 && Math.abs(p.alto - alto) < 0.5, `hoja ${hoja}: página de ${p.ancho} x ${p.alto}`)
  }
})

test('en A4 nada se corta: ningún texto pasa los márgenes, el pie "Página n de N" está dentro de la hoja y las filas siguen enteras, también en un plan largo de varias páginas', async () => {
  for (const datos of [casoAF({ clinica: { ...clinica, hoja: 'a4' } }), { ...plan12(), clinica: { ...clinica, hoja: 'a4' } }]) {
    const { bytes, paginas: textos } = await leer(datos)
    const paginas = await medidas(bytes)
    assert.ok(paginas.length >= 3, 'hacen falta varias páginas para probar portada, contenido y anexos')
    for (const [i, p] of paginas.entries()) {
      const margen = (p.ancho - 516) / 2
      for (const t of p.textos) {
        assert.ok(t.x >= margen - 1, `página ${i + 1}: "${t.str}" empieza antes del margen izquierdo (${t.x})`)
        assert.ok(t.x + t.ancho <= p.ancho - margen + 1, `página ${i + 1}: "${t.str}" pasa el margen derecho (${t.x + t.ancho})`)
        assert.ok(t.y > 0 && t.y < p.alto, `página ${i + 1}: "${t.str}" quedó fuera de la hoja (${t.y})`)
      }
      if (i > 0) {
        assert.ok(textos[i].includes(`Página ${i + 1} de ${paginas.length}`), `la página ${i + 1} no tiene su pie`)
        const pie = p.textos.find((t) => t.str.startsWith('Página '))
        assert.ok(pie && pie.y > 10 && pie.y < 60, `el pie de la página ${i + 1} debe ir cerca del borde de abajo de la A4 (y=${pie?.y})`)
      }
    }
  }
})

test('armarDatos pasa la hoja de la clínica: a4 es a4 y cualquier otra cosa (vacío, dato raro) es carta', () => {
  const fila = filaCasoA()
  for (const [hoja, esperado] of [['a4', 'a4'], ['carta', 'carta'], [undefined, 'carta'], ['legal', 'carta']]) {
    assert.equal(armar.armarDatos({ ...fila, clinica: { ...fila.clinica, hoja } }).clinica.hoja, esperado)
  }
})

test('la observación de un hallazgo va en su fila de la tabla del diagnóstico y no se repite como nota aparte (como el PDF de el sistema de referencia, pdfB-03: una fila por hallazgo con su Observaciones); la nota interna sigue sin salir', async () => {
  const fila = filaConNotas()
  fila.diagnosticos = [
    { hallazgo_id: 'h1', dientes: [36], caras: ['oclusal'], observaciones: 'Caries en la muela de abajo a la izquierda', nota_interna: 'SECRETA-36' },
    { hallazgo_id: 'h1', dientes: [15], caras: ['mesial'], observaciones: 'Caries en la muela de arriba a la derecha', nota_interna: 'SECRETA-15' },
  ]
  const { todo, crudo } = await leer(armar.armarDatos(fila))
  const sit = todo.slice(todo.indexOf('Hallazgo Dientes Cara o ubicación Grado o estado Observaciones'))
  assert.ok(sit.includes('Caries en la muela de abajo a la izquierda') && sit.includes('Caries en la muela de arriba a la derecha'), 'cada observación va en la tabla')
  for (const nota of ['Caries en la muela de abajo a la izquierda', 'Caries en la muela de arriba a la derecha']) assert.equal(todo.split(nota).length - 1, 1, `la observación sale una sola vez: ${nota}`)
  assert.ok(!todo.includes('Nota de la clínica'), 'ya no sale la "Nota de la clínica" de los hallazgos de la tabla')
  assert.ok(!todo.includes('SECRETA') && !crudo.includes('SECRETA'), 'salió una nota interna')
})

test('una fila de la tabla junta los dientes ("15, 36") y su observación sale una vez; un diente sin observación deja la celda en blanco, sin guiones ni texto inventado', async () => {
  const fila = filaConNotas()
  fila.diagnosticos = [
    { hallazgo_id: 'h1', dientes: [36, 15], caras: [], observaciones: ' Sensible al frío ', nota_interna: null },
    { hallazgo_id: 'h1', dientes: [24], caras: [], observaciones: null, nota_interna: null },
  ]
  const { todo } = await leer(armar.armarDatos(fila))
  assert.ok(/15, 36\s+Sensible al frío/.test(todo), 'los dientes van juntos y ordenados, con su observación')
  assert.equal(todo.split('Sensible al frío').length - 1, 1)
  assert.ok(!/ [-–] /.test(todo.slice(todo.indexOf('Hallazgo Dientes'), todo.indexOf('Hallazgo Dientes') + 300)), 'las celdas vacías no llevan guiones')
})

test('una observación de ~4.000 caracteres no se pierde: la fila se parte entre páginas y la última palabra sale en el PDF (con filas cortas antes, que no se enciman)', async () => {
  const larga = Array.from({ length: 500 }, (_, i) => `palabra${i}`).join(' ') + ' FINALISIMO'
  const hs = ['Caries', 'Gingivitis', 'Pieza ausente'].map((nombre, i) => ({ nombre, texto: null, dientes: [11 + i], caras: [], observaciones: `Corta ${i}` }))
  const { todo } = await leer(caso31({ hallazgos: [...hs, { nombre: 'Diente rotado (giroversión)', texto: null, dientes: [21], caras: [], observaciones: larga }], ortodoncia: null }))
  const plano = todo.replace(/\s+/g, ' ')
  assert.ok(plano.includes('FINALISIMO') && plano.includes('palabra250'), 'el final de la observación se perdió')
  for (const c of ['Corta 0', 'Corta 1', 'Corta 2']) assert.equal(plano.split(c).length - 1, 1, c)
})

test('la nota para el paciente de un diagnóstico sin texto en el catálogo sale igual en el PDF, porque si no la clínica la escribe y el paciente nunca la lee', async () => {
  const sinTexto = { nombre: 'Diente rotado (giroversión)', texto: null, dientes: [21], caras: [], observaciones: 'Conviene revisarlo en el próximo control' }
  const { todo } = await leer(caso31({ hallazgos: [sinTexto], ortodoncia: null }))
  assert.ok(todo.includes('Conviene revisarlo en el próximo control'), 'la nota se perdió porque el hallazgo no tiene texto')
  assert.ok(!todo.includes('Qué tiene, explicado'), 'sin texto del catálogo no hay explicación aparte: la nota ya va en la tabla')
})

test('una línea "por diente" con 2 dientes y cantidad 1 dice "1 ×" junto al precio, porque sin eso se lee como si el precio cubriera los dos dientes', async () => {
  const fila = item('c1', 'e1', 'Corona', 320_000, { unidad: 'diente', dientes: [16, 55], cantidad: 1 })
  const { todo } = await leer(caso31({ hallazgos: [], ortodoncia: null, items: [fila], anexos: anexosDe({ consentimiento: false, pago: false }) }))
  assert.ok(todo.includes('1 × ₡320.000'), 'falta la cantidad: ' + todo.slice(0, 600))
  const igual = await leer(caso31({ hallazgos: [], ortodoncia: null, items: [{ ...fila, cantidad: 2 }], anexos: anexosDe({ consentimiento: false, pago: false }) }))
  assert.ok(igual.todo.includes('2 × ₡320.000'))
})

test('un servicio que no es "por diente" (blanqueamiento) con 6 dientes y cantidad 1 no dice "1 ×": se cobra una vez, y "1 ×" lo haría leer como cobro por diente', async () => {
  const fila = item('b1', 'e1', 'Blanqueamiento en consultorio', 150_000, { unidad: 'unidad', dientes: [13, 12, 11, 21, 22, 23], cantidad: 1 })
  const { todo } = await leer(caso31({ hallazgos: [], ortodoncia: null, items: [fila], anexos: anexosDe({ consentimiento: false, pago: false }) }))
  assert.ok(todo.includes('Blanqueamiento en consultorio') && !todo.includes('1 × ₡150.000'), 'imprimió la cantidad en un servicio por unidad')
  const dos = await leer(caso31({ hallazgos: [], ortodoncia: null, items: [{ ...fila, cantidad: 2 }], anexos: anexosDe({ consentimiento: false, pago: false }) }))
  assert.ok(dos.todo.includes('2 × ₡150.000'), 'cantidad mayor que 1 se muestra siempre')
})

// ── Tanda 8: fecha de realización, texto del total y orden de las etapas ─────────────────────────
test('la fecha de realización sale junto a su línea; sin fecha (vacía o inválida) el PDF no dice nada, y el total no cambia', async () => {
  const con = filaCasoA({ fecha_realizacion: '2027-03-12' })
  const { todo, paginas } = await leer(armar.armarDatos(con))
  assert.ok(paginas.some((p) => p.includes('Fecha de realización: 12 de marzo de 2027') && p.includes('Ortodoncia con brackets metálicos')), 'la fecha va en la misma página que su línea')
  assert.equal(todo.split('Fecha de realización').length - 1, 1, 'solo la línea con fecha la dice')
  const sin = (await leer(armar.armarDatos(filaCasoA({ fecha_realizacion: null })))).todo
  const malaF = (await leer(armar.armarDatos(filaCasoA({ fecha_realizacion: '2027-02-30' })))).todo
  for (const t of [sin, malaF]) assert.ok(!t.includes('Fecha de realización'), 'vacía = no sale nada')
  for (const esperado of ['₡1.190.000 a ₡1.340.000', '₡1.110.000']) assert.ok(todo.includes(esperado) && sin.includes(esperado), `la fecha no mueve ${esperado}`)
})

test('el texto del total personalizado reemplaza solo la palabra "Total": el monto es el mismo con y sin él, y con dos totales no se confunden', async () => {
  const sinDesc = (extra = {}) => filaCasoA({ descuento_nombre: null, descuento_tipo: null, descuento_valor: null }, extra)
  const base = armar.armarDatos(sinDesc())
  assert.equal(base.plan.textoTotal, null)
  const fila = sinDesc(); fila.plan = { ...fila.plan, texto_total: '  Inversión en su sonrisa ' }
  const datos = armar.armarDatos(fila)
  assert.equal(datos.plan.textoTotal, 'Inversión en su sonrisa')
  const { todo } = await leer(datos)
  assert.ok(todo.includes('Inversión en su sonrisa') && todo.includes('₡1.310.000 a ₡1.460.000'))
  const conCuotasDesc = filaCasoA(); conCuotasDesc.plan = { ...conCuotasDesc.plan, texto_total: 'Inversión en su sonrisa' }
  assert.ok((await leer(armar.armarDatos(conCuotasDesc))).todo.includes('Inversión en su sonrisa (de contado)'), 'con total de contado y de cuotas, el personalizado dice cuál es')
  const calculo = (await vite.ssrLoadModule('/src/lib/totales.ts')).calcularPlan
  assert.deepEqual(calculo(datos.etapas, datos.items, datos.descuentoPlan).neto, calculo(base.etapas, base.items, base.descuentoPlan).neto, 'el texto nunca toca el número')
})

test('al mover una etapa entera, el PDF la muestra en su lugar nuevo con sus líneas, y el total es el mismo', async () => {
  const fila = filaCasoA({}, { etapas: [{ id: 'e1', orden: 2, nombre: 'Corrección', descripcion: null, ...SIN_DESC }, { id: 'e2', orden: 1, nombre: 'Estética', descripcion: null, ...SIN_DESC }] })
  const datos = armar.armarDatos(fila)
  const { todo } = await leer(datos)
  assert.ok(todo.indexOf('Etapa 1: Estética') >= 0 && todo.indexOf('Etapa 1: Estética') < todo.indexOf('Etapa 2: Corrección'), 'la etapa que subió es la 1')
  assert.ok(todo.indexOf('Blanqueamiento dental') < todo.indexOf('Ortodoncia con brackets metálicos'), 'sus líneas viajan con ella')
  const calculo = (await vite.ssrLoadModule('/src/lib/totales.ts')).calcularPlan
  assert.deepEqual(calculo(datos.etapas, datos.items, datos.descuentoPlan).neto, { min: 1_190_000, max: 1_340_000 })
})

// ── Preferencias de la clínica en el papel (Tanda 12) ─────────────────────────────────────────────────────────────────
test('con numeración Universal, el papel nombra los dientes con ella (el 47 de la base es el 31) y dice cuál usa; con FDI sale como siempre', async () => {
  const fdi = await leer(caso31())
  assert.ok(fdi.todo.includes('diente 47') && !fdi.todo.includes('diente 31'), 'FDI: el diente 47, como siempre')
  assert.ok(!fdi.todo.includes('Los dientes llevan la numeración'), 'P4: con FDI el papel de la clínica es el de siempre: sin frase nueva')
  const uni = await leer(caso31({ clinica: { ...clinica, nomenclatura: 'Universal' } }))
  assert.ok(uni.todo.includes('diente 31') && !uni.todo.includes('diente 47'), `Universal: salió ${uni.todo.match(/diente \d+/g)}`)
  assert.ok(uni.todo.includes('Los dientes llevan la numeración Universal (americana).'))
  assert.ok(!(await leer(caso31())).todo.includes('Universal'), 'después de un papel en Universal, el siguiente vuelve a lo que dice su clínica (nada se queda pegado)')
})

test('con otra moneda, todo monto del papel lleva su símbolo y sus decimales y no queda ningún ₡; elegirla no convierte: la misma cifra', async () => {
  const usd = await leer(caso31({ clinica: { ...clinica, moneda: 'USD' } }))
  assert.ok(!/,00\b/.test(usd.todo), 'P1: sin centavos en dólares')
  assert.ok(!usd.todo.includes('₡'), `quedó un colón: ${usd.todo.match(/.{30}₡.{20}/)?.[0]}`)
  for (const esperado of ['$1.187.000', '$1.337.000', '$300.000', '-$123.000']) assert.ok(usd.todo.includes(esperado), `falta "${esperado}"`)
  const crc = await leer(caso31())
  assert.ok(crc.todo.includes('₡1.187.000') && !crc.todo.includes('$1.187.000'), 'con colones sale como siempre')
})

test('con otra moneda el papel no trae lo propio de Costa Rica: ni la nota de impuestos de fábrica; si la clínica escribió la suya, sale', async () => {
  assert.ok((await leer(caso31())).todo.includes('impuesto al valor agregado'))
  const euros = await leer(caso31({ clinica: { ...clinica, moneda: 'EUR' } }))
  assert.ok(!euros.todo.includes('impuesto al valor agregado'), 'la nota de fábrica es de Costa Rica')
  assert.ok(euros.todo.includes('€1.187.000'))
  const propia = await leer(caso31({ clinica: { ...clinica, moneda: 'EUR', textoImpuestos: 'IVA incluido según la ley local.' } }))
  assert.ok(propia.todo.includes('IVA incluido según la ley local.'))
})
