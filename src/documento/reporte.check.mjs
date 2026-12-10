// Interruptores, color y fotos del documento (tanda 9). Por qué importa: la clínica apaga los precios para mandar solo el diagnóstico, o pinta el documento con su color,
// y el paciente recibe exactamente eso. Un ₡ suelto con los precios apagados, un interruptor que no llega al papel o una foto del paciente que no sale (o sale en otro plan)
// desmienten lo que el doctor revisó en la vista previa. Se arma el PDF de verdad (react-pdf a través de Vite) y se lee su texto.
process.env.TZ = 'America/Costa_Rica'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { extractText, getDocumentProxy } from 'unpdf'
import { logoDePrueba } from './datos-de-prueba.mjs'
import { resumenCorreo } from '../lib/enviar.ts'
import * as reporte from './reporte.ts'
import * as colores from './color.ts'
import { calcularPlan } from '../lib/totales.ts'
import { formatearMonto } from '../lib/montos.ts'

let vite, generarPdf, armar, anexos
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
  anexos = await vite.ssrLoadModule('/src/documento/anexos.ts')
})
after(async () => { await vite?.close() })

const fabrica = (f) => readFileSync(new URL(`../contenido/${f}`, import.meta.url), 'utf8')
const SIN = { descuento_nombre: null, descuento_tipo: null, descuento_valor: null }
const filasAnexos = [
  { id: 'a1', clave: 'consentimiento-ortodoncia', titulo: 'Consentimiento de ortodoncia', texto: fabrica('consentimiento-ortodoncia.md') },
  { id: 'a2', clave: 'opciones-pago', titulo: 'Opciones de pago', texto: fabrica('opciones-pago.md') },
  { id: 'a3', clave: 'programa-mantenimiento', titulo: 'Programa de mantenimiento', texto: fabrica('programa-mantenimiento.md') },
]
/** Un plan con todo lo que lleva dinero: cuotas con nota, descuento de línea, de etapa y del plan, un opcional, cantidad por diente y una fecha. */
const fila = (extra = {}, planExtra = {}) => ({
  plan: { nombre: 'Ortodoncia con brackets', numero: '0001', enviado_en: null, vigencia_dias: 30, aprobado_por: 'u1', ...SIN, descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 5,
    anexos_elegidos: ['a1', 'a2', 'a3'], pacientes: { nombre: 'Íñigo Peña Muñoz', cedula: '1-1111-2222', encargado_nombre: null, encargado_cedula: null }, ...planExtra },
  clinica: { nombre: 'Clínica de prueba', direccion: 'San José', contacto: '2222-3333', correo: 'c@ejemplo.test', color: '#2AA9A6', texto_impuestos: null }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Corrección', descripcion: null, ...SIN, descuento_nombre: 'Promoción de etapa', descuento_tipo: 'monto', descuento_valor: 10_000 }, { id: 'e2', orden: 2, nombre: 'Estética', descripcion: null, ...SIN }],
  items: [
    { id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Ortodoncia con brackets metálicos', unidad: 'cuotas', precio: 1_200_000, cantidad: 1, dientes: [], opcional: false, prima: 300_000, mensualidad: 50_000, meses: 18, orden: 1, nota: 'Incluye controles', ...SIN, descuento_nombre: 'Descuento de línea', descuento_tipo: 'porcentaje', descuento_valor: 10 },
    { id: 'i2', etapa_id: 'e1', tratamiento_id: 't2', nombre: 'Resina oclusal', unidad: 'diente', precio: 30_000, cantidad: 2, dientes: [47, 36], opcional: false, prima: null, mensualidad: null, meses: null, orden: 2, nota: null, fecha_realizacion: '2027-03-12', ...SIN },
    { id: 'i3', etapa_id: 'e2', tratamiento_id: 't3', nombre: 'Blanqueamiento dental', unidad: 'unidad', precio: 150_000, cantidad: 1, dientes: [], opcional: true, prima: null, mensualidad: null, meses: null, orden: 1, nota: null, ...SIN },
  ],
  tratamientos: [{ id: 't1', grupo: 'Ortodoncia', texto_paciente: 'Los brackets mueven los dientes poco a poco.' }, { id: 't2', grupo: 'Restauraciones', texto_paciente: 'La resina repara el diente.' }, { id: 't3', grupo: 'Estética', texto_paciente: null }],
  diagnosticos: [{ hallazgo_id: 'h1', dientes: [47], caras: ['oclusal'], observaciones: null }],
  hallazgos: [{ id: 'h1', nombre: 'Caries', texto_paciente: 'Una caries es una zona del diente desgastada por bacterias.' }], ortodoncia: null, anexos: filasAnexos,
  ...extra,
})
const normal = (t) => t.replace(/\s+/g, ' ')
/** El texto de un título en mayúsculas con letra espaciada sale del PDF como «S U D I A G…»: se compara sin espacios ni mayúsculas. */
const tiene = (todo, marca) => todo.toLowerCase().replace(/\s/g, '').includes(marca.toLowerCase().replace(/\s/g, ''))
async function leer(datos) {
  const bytes = new Uint8Array(await (await generarPdf(datos)).arrayBuffer())
  const paginas = (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text.map(normal)
  return { bytes, paginas, todo: paginas.join(' ') }
}
const con = (opciones, extra = {}, planExtra = {}) => armar.armarDatos(fila(extra, { reporte: opciones, ...planExtra }), new Date(2026, 10, 2))
/** Sin anexos elegidos: los anexos de pago llevan montos propios y solo dependen del interruptor general. */
const sinAnexos = (opciones) => con(opciones, {}, { anexos_elegidos: [] })

// ── los interruptores ──────────────────────────────────────────────────────────────────────────────────────────────────
test('un plan sin nada guardado sale con todo prendido: ningún plan existente cambia su documento al llegar esta función', () => {
  const todo = reporte.opcionesDe(undefined)
  assert.ok(Object.values(todo).every((v) => v === true) && Object.keys(todo).length === reporte.INTERRUPTORES.length)
  assert.deepEqual(reporte.opcionesDe({}), todo)
  assert.deepEqual(reporte.opcionesDe({ precios: false, rareza: false, fechas: 'no', rueda: null }), { ...todo, precios: false }, 'lo que no es verdadero o falso se ignora (vale prendido), y una clave desconocida no entra')
  assert.deepEqual(reporte.opcionesDe([true, false]), todo)
})

test('con los precios prendidos el documento trae montos; con el interruptor general apagado NO queda ningún ₡ en todo el papel (líneas, subtotales, descuentos, total, cuotas y anexos)', async () => {
  const prendido = await leer(con({}))
  assert.ok((prendido.todo.match(/₡/g) ?? []).length > 15, 'el caso de prueba tiene que traer muchos montos para que esta prueba valga')
  for (const clave of ['Descuento de línea', 'Promoción de etapa', 'Subtotal de la etapa', 'Pago de contado', 'Prima', 'mensualidades']) assert.ok(prendido.todo.includes(clave), `con precios prendidos falta «${clave}»`)
  const apagado = await leer(con({ precios: false }))
  assert.ok(!apagado.todo.includes('₡'), `quedó un monto suelto: ${apagado.todo.match(/.{40}₡.{30}/)?.[0]}`)
  for (const clave of ['Descuento de línea', 'Promoción de etapa', 'Subtotal de la etapa', 'prima de', 'Total', 'impuesto al valor agregado', '1.200.000', '300.000']) assert.ok(!apagado.todo.includes(clave), `con precios apagados sigue saliendo «${clave}»`)
  assert.ok(apagado.todo.includes('Ortodoncia con brackets metálicos') && apagado.todo.includes('OPCIONAL'), 'los tratamientos y lo opcional siguen: solo se van los montos')
  assert.ok(apagado.todo.includes('Este es el plan por etapas.') && !apagado.todo.includes('lo que cuesta'), 'el texto de la sección no promete precios que no hay')
  assert.ok(!apagado.paginas.some((p) => p.includes('Opciones de pago') && p.includes('Pago de contado')), 'el anexo de opciones de pago habla solo de montos: sin precios no sale')
  assert.ok(apagado.paginas.some((p) => p.includes('Programa de mantenimiento')), 'los demás anexos siguen')
  assert.ok(!apagado.todo.includes('con un total de'), 'la línea del anexo que nombraba el monto total se quitó entera')
})

test('los tres interruptores de abajo apagan cada parte por separado y dejan las otras', async () => {
  const sinItems = (await leer(sinAnexos({ precios_items: false }))).todo
  assert.ok(!sinItems.includes('Descuento de línea') && !sinItems.includes('300.000') && !sinItems.includes('1.200.000') && !sinItems.includes('prima de'), 'la fila ya no lleva su precio, su descuento ni la prima (ni la caja del total las repite)')
  assert.ok(sinItems.includes('Subtotal de la etapa') && sinItems.includes('Promoción de etapa') && sinItems.includes('Total'), 'los subtotales y el total siguen')
  const sinFases = (await leer(sinAnexos({ precios_fases: false }))).todo
  assert.ok(!sinFases.includes('Subtotal de la etapa') && sinFases.includes('Descuento de línea'), 'sin subtotales, con la fila intacta')
  assert.ok(sinFases.includes('Promoción de etapa'), 'el total ya resta el descuento de la etapa: la línea del descuento sale mientras salga el total, aunque no haya subtotal (si no, las cuentas no dan)')
  const sinFasesNiTotal = (await leer(sinAnexos({ precios_fases: false, precio_total: false }))).todo
  assert.ok(!sinFasesNiTotal.includes('Promoción de etapa'), 'sin subtotales ni total, el descuento de etapa tampoco sale')
  const sinTotal = (await leer(sinAnexos({ precio_total: false }))).todo
  assert.ok(!/Total de contado|Total en cuotas|El primer monto no incluye/.test(sinTotal) && !sinTotal.includes('sobre todo el plan') && sinTotal.includes('Subtotal de la etapa'), 'sin la caja del total ni el descuento del plan')
  const soloTotal = (await leer(sinAnexos({ precios_items: false, precios_fases: false }))).todo
  assert.ok(soloTotal.includes('Total') && soloTotal.includes('₡'), 'solo el total sigue')
})

test('cada interruptor de contenido llega al papel: rueda, las tres dentaduras, diagnóstico, qué es cada tratamiento y fechas', async () => {
  const base = (await leer(con({}))).todo
  const marcas = { rueda: 'Su diagnóstico de un vistazo', tres_dentaduras: 'Su boca, en tres imágenes', diagnostico: 'Qué tiene, explicado', descripciones: 'Qué es cada tratamiento' }
  for (const [id, marca] of Object.entries(marcas)) {
    assert.ok(tiene(base, marca), `el caso base tiene que traer «${marca}»`)
    assert.ok(!tiene((await leer(con({ [id]: false }))).todo, marca), `apagar ${id} no quitó «${marca}»`)
  }
  assert.ok(!(await leer(con({ diagnostico: false }))).todo.includes('Su situación hoy'), 'sin diagnóstico no sale la situación de hoy')
  assert.ok(base.includes('Fecha de realización'), 'con fechas prendidas se ve la fecha que se puso en el tratamiento')
  assert.ok(!(await leer(con({ fechas: false }))).todo.includes('Fecha de realización'), 'con fechas apagadas no sale')
})

test('el resumen del correo respeta los precios: con el total apagado no dice ningún monto (el correo no puede revelar lo que el documento calla)', () => {
  const hoy = new Date(2026, 10, 2)
  assert.ok(resumenCorreo(con({}), hoy, 30).includes('₡'))
  for (const apagado of [{ precios: false }, { precio_total: false }]) {
    const r = resumenCorreo(con(apagado), hoy, 30)
    assert.ok(!r.includes('₡') && !r.includes('Total') && r.includes('Válido hasta') && r.includes('Incluye'), r)
  }
})

test('armarAnexo quita la línea que nombra el monto total cuando va sin precios (monto_total en null) y no toca los anexos que nadie llamó así', () => {
  const md = 'Hola.\nEl total es {{monto_total}}.\nAdiós {{paciente_nombre}}.'
  assert.equal(anexos.armarAnexo(md, { monto_total: null, paciente_nombre: 'Ana' }, false), 'Hola.\nAdiós Ana.')
  assert.equal(anexos.armarAnexo(md, { monto_total: '₡5', paciente_nombre: 'Ana' }, false), 'Hola.\nEl total es ₡5.\nAdiós Ana.')
  assert.equal(anexos.armarAnexo(md, { paciente_nombre: 'Ana' }, false), 'Hola.\nEl total es ________________.\nAdiós Ana.', 'sin el dato (no null) todo sigue como antes de esta función')
})

// ── el color ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('los 10 colores fijos son distintos, de 6 dígitos y se leen sobre blanco con contraste AA (4,5): ninguno necesita aclarar ni oscurecer', () => {
  assert.equal(reporte.PALETA.length, 10)
  assert.equal(new Set(reporte.PALETA.map((c) => c.hex)).size, 10)
  assert.equal(new Set(reporte.PALETA.map((c) => c.nombre)).size, 10)
  for (const c of reporte.PALETA) {
    assert.ok(reporte.esHex(c.hex), c.nombre)
    assert.ok(colores.contrasteConBlanco(c.hex) >= 4.5, `${c.nombre} ${c.hex} contraste ${colores.contrasteConBlanco(c.hex).toFixed(2)}`)
    assert.equal(colores.colorLegible(c.hex), c.hex, `${c.nombre} se usa tal cual para el texto`)
  }
})

test('el color libre: solo vale #RRGGBB; uno claro se usa en las franjas pero el texto de los títulos usa una versión más oscura que sí se lee', () => {
  for (const mal of ['#FFF', 'FFE066', '#GGE066', '#FFE0660', '', null, 5, '#ffe06']) assert.equal(reporte.esHex(mal), false, String(mal))
  assert.equal(reporte.colorGuardable('#ffe066'), '#FFE066')
  assert.equal(reporte.colorGuardable('rojo'), null)
  const claro = '#FFE066'
  assert.ok(colores.contrasteConBlanco(claro) < 4.5)
  const texto = colores.colorLegible(claro)
  assert.ok(colores.contrasteConBlanco(texto) >= 4.5, `el texto quedó con contraste ${colores.contrasteConBlanco(texto).toFixed(2)}`)
  assert.equal(colores.colorClinica(claro), claro, 'la franja conserva el color elegido')
})

const colorEnPapel = async (datos) => {
  const crudo = Buffer.from((await generarPdf(datos).then((b) => b.arrayBuffer()))).toString('latin1')
  const textos = []
  for (const m of crudo.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) { try { textos.push(inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1')) } catch { /* no es contenido */ } }
  return textos.join('\n')
}
// El PDF escribe cada color como tres fracciones de 0 a 1 y «scn» (0.4156862… 0.2470588… 0.6274509… scn): se busca por los primeros decimales.
const rgb = (hex) => [1, 3, 5].map((i) => String(parseInt(hex.slice(i, i + 2), 16) / 255).slice(0, 5))
const pinta = (contenido, hex) => { const [r, g, b] = rgb(hex); return new RegExp(`(^|\\s)${r.replace('.', '\\.')}\\d* ${g.replace('.', '\\.')}\\d* ${b.replace('.', '\\.')}\\d* scn`).test(contenido) }

test('el color del plan pinta el papel; sin color propio sale el de la clínica; uno claro pinta la franja con su color y los títulos con el oscurecido', async () => {
  const delPlan = await colorEnPapel(con({}, {}, { color_documento: '#6A3FA0' }))
  assert.ok(pinta(delPlan, '#6A3FA0'), 'el color elegido no llegó a la franja')
  assert.ok(!pinta(delPlan, '#2AA9A6'), 'el color de la clínica no tiene por qué salir si el plan eligió otro')
  const deLaClinica = await colorEnPapel(con({}))
  assert.ok(pinta(deLaClinica, '#2AA9A6'), 'sin color propio el documento sale como siempre, con el de la clínica')
  const claro = await colorEnPapel(con({}, {}, { color_documento: '#FFE066' }))
  assert.ok(pinta(claro, '#FFE066'), 'la franja usa el color libre tal cual')
  assert.ok(pinta(claro, colores.colorLegible('#FFE066')), 'los títulos usan la versión oscura')
})

// ── fotos ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const foto = (n, extra = {}) => ({ casilla: n, id: `f${n}`, ruta: `c/p/${n}.jpg`, dato: logoDePrueba(), descripcion: null, ...extra })

test('la reducción deja el lado mayor en 1600 px, no agranda y nunca da cero', () => {
  assert.deepEqual(reporte.tamanoReducido(4000, 3000), { ancho: 1600, alto: 1200 })
  assert.deepEqual(reporte.tamanoReducido(3000, 4000), { ancho: 1200, alto: 1600 })
  assert.deepEqual(reporte.tamanoReducido(800, 600), { ancho: 800, alto: 600 })
  assert.deepEqual(reporte.tamanoReducido(100000, 1), { ancho: 1600, alto: 1 })
})

test('los cuatro formatos tienen las casillas que se vieron (3, 6, 7 y 4) y el de diseño de sonrisa aclara que es una simulación', () => {
  assert.deepEqual(reporte.FORMATOS_FOTOS.map((f) => [f.id, f.casillas.length]), [['tres_columna', 3], ['seis_dos_columnas', 6], ['juego_clinico', 7], ['diseno_sonrisa', 4]])
  assert.ok(reporte.FORMATOS_FOTOS.find((f) => f.id === 'diseno_sonrisa').nota.includes('simulación'))
  assert.ok(reporte.MAX_CASILLAS >= Math.max(...reporte.FORMATOS_FOTOS.map((f) => f.casillas.length)))
})

test('sin fotos la página no sale (aunque el formato esté elegido); con una foto sale una página más, para cada uno de los cuatro formatos', async () => {
  const sin = await leer(con({}))
  const soloFormato = await leer(armar.armarDatos(fila({}, { fotos_formato: 'juego_clinico' }), new Date(2026, 10, 2)))
  assert.equal(soloFormato.paginas.length, sin.paginas.length, 'un formato sin fotos agregó una página vacía')
  for (const f of reporte.FORMATOS_FOTOS) {
    const llenas = f.casillas.map((_, n) => foto(n))
    const una = await leer(armar.armarDatos(fila({ fotos: [foto(0)] }, { fotos_formato: f.id, fotos_titulo: 'Fotos de inicio' }), new Date(2026, 10, 2)))
    const todas = await leer(armar.armarDatos(fila({ fotos: llenas }, { fotos_formato: f.id, fotos_titulo: 'Fotos de inicio' }), new Date(2026, 10, 2)))
    assert.equal(una.paginas.length, sin.paginas.length + 1, `${f.id}: una foto debe sumar exactamente una página`)
    assert.equal(todas.paginas.length, sin.paginas.length + 1, `${f.id}: con todas las casillas llenas la página no puede desbordar a otra`)
    assert.ok(todas.paginas.some((p) => p.includes('Fotos de inicio')), `${f.id}: falta el título`)
    if (f.nota) assert.ok(todas.todo.includes('simulación'))
    else assert.ok(!todas.todo.includes('simulación'))
    if (f.casillas[0].leyenda) assert.ok(todas.todo.includes(f.casillas[0].leyenda), `${f.id}: falta la leyenda de fábrica`)
  }
})

test('una descripción escrita reemplaza la leyenda de fábrica, y las fotos de casillas que el formato no tiene no salen (ni abren una página)', async () => {
  const escrita = await leer(armar.armarDatos(fila({ fotos: [foto(0, { descripcion: 'Antes de empezar' })] }, { fotos_formato: 'juego_clinico' }), new Date(2026, 10, 2)))
  assert.ok(escrita.todo.includes('Antes de empezar') && !escrita.todo.includes('Retrato de frente'))
  const fuera = armar.armarDatos(fila({ fotos: [foto(5)] }, { fotos_formato: 'tres_columna' }), new Date(2026, 10, 2))
  assert.equal(reporte.hayPaginaDeFotos(fuera.reporte.fotos), false, 'la casilla 5 no existe en tres fotos')
  assert.equal((await leer(fuera)).paginas.length, (await leer(con({}))).paginas.length)
})

test('armarReporte: formato o color inválidos se ignoran (nunca rompen el documento) y el título vacío vuelve al de fábrica', () => {
  const r = reporte.armarReporte({ reporte: { precios: false }, color_documento: 'azul', fotos_formato: 'collage', fotos_titulo: '  ' })
  assert.equal(r.opciones.precios, false)
  assert.equal(r.color, null)
  assert.equal(r.fotos.formato, null)
  assert.equal(r.fotos.titulo, reporte.TITULO_FOTOS)
  assert.equal(r.fotos.casillas.length, reporte.MAX_CASILLAS)
  assert.equal(armar.armarDatos(fila(), new Date(2026, 10, 2)).reporte.fotos.formato, null, 'un plan de antes de la migración (sin las columnas) no tiene página de fotos')
})

test('con "Total del plan" apagado el monto del total no aparece en NINGUNA página: ni en el anexo de opciones de pago ni en la línea {{monto_total}} de los demás anexos', async () => {
  const d = con({})
  const total = calcularPlan(d.etapas, d.items, d.descuentoPlan).neto
  const monto = formatearMonto(total.min)
  const con_ = await leer(d)
  assert.ok(con_.todo.includes(monto), 'con todo prendido el total sale (la prueba tiene que poder verlo)')
  assert.ok(con_.paginas.some((p) => p.includes('Opciones de pago') && p.includes(monto)), 'y sale también en el anexo de pago')
  const sin = await leer(con({ precio_total: false }))
  for (const [n, p] of sin.paginas.entries()) assert.ok(!p.includes(monto) && !p.includes(formatearMonto(total.max)), `el total aparece en la página ${n + 1}`)
  assert.ok(!sin.paginas.some((p) => p.includes('Opciones de pago')), 'el anexo de pago habla del total y de las cuotas: sin el total no sale')
  assert.ok(sin.todo.includes('Programa de mantenimiento') && !sin.todo.includes('con un total de'), 'los demás anexos siguen, sin la línea del total')
})

test('con los precios apagados la portada y la aceptación tampoco hablan de dinero; con precios siguen igual que siempre', async () => {
  const con_ = (await leer(con({}))).todo
  assert.ok(con_.includes('cuánto cuesta y cómo se puede pagar') && con_.includes('Acepto este plan de tratamiento y su presupuesto'))
  const sin = (await leer(con({ precios: false }))).todo
  assert.ok(!sin.includes('cuánto cuesta') && !sin.includes('cómo se puede pagar') && !sin.includes('y su presupuesto'), 'quedó una frase sobre dinero')
  assert.ok(sin.includes('qué le recomendamos hacer. Léalo con calma') && sin.includes('Acepto este plan de tratamiento, y entiendo'))
})

test('el aviso de montos escritos a mano mira anexos, notas de línea y descripciones de etapa, y reconoce ₡, $, CRC, colón(es) y dólar(es); sin falsos avisos con texto sin dinero', () => {
  for (const t of ['₡5.000', 'cuesta $20', 'CRC 5000', 'cinco mil colones', 'un colón', 'diez dólares', '20 dólar']) assert.equal(reporte.traeMonto(t), true, t)
  for (const t of ['Incluye controles', null, '', 'Dr. Colombo', 'Escrito a mano $'.replace('$', '')]) assert.equal(reporte.traeMonto(t), false, String(t))
  const lugares = reporte.montosEscritosAMano({
    anexos: [{ clave: null, titulo: 'Garantías', texto: 'vale 50 dólares', elegido: true }, { clave: null, titulo: 'No elegido', texto: '₡1', elegido: false }, { clave: 'opciones-pago', titulo: 'Pago', texto: '₡1', elegido: true }],
    items: [{ nombre: 'Corona', nota: 'Son ₡5.000 aparte' }, { nombre: 'Resina', nota: null }], etapas: [{ nombre: 'Primera', descripcion: 'En colones' }, { nombre: 'Segunda', descripcion: null }],
  })
  assert.deepEqual(lugares, ['el anexo «Garantías»', 'la nota de «Corona»', 'la descripción de la etapa «Primera»'])
})

test('regresión: un plan sin reporte, sin color y sin fotos sale IGUAL que el mismo plan con todos los interruptores prendidos a propósito y el color de la clínica (ningún plan existente cambia)', async () => {
  const ahora = new Date(2026, 10, 2)
  const viejo = fila()
  delete viejo.plan.reporte; delete viejo.plan.color_documento; delete viejo.plan.fotos_formato; delete viejo.plan.fotos_titulo
  const explicito = fila({}, { reporte: Object.fromEntries(reporte.INTERRUPTORES.map((i) => [i.id, true])), color_documento: '#2AA9A6', fotos_formato: null })
  const a = await leer(armar.armarDatos(viejo, ahora))
  const b = await leer(armar.armarDatos(explicito, ahora))
  assert.equal(a.paginas.length, b.paginas.length)
  assert.deepEqual(a.paginas, b.paginas)
  assert.ok(pinta(await colorEnPapel(armar.armarDatos(viejo, ahora)), '#2AA9A6'))
})

test('cambiar a un formato con menos casillas con las 7 fotos del juego clínico ya cargadas NO rompe el documento: salen solo las casillas del formato elegido (las demás siguen guardadas)', async () => {
  const siete = Array.from({ length: 7 }, (_, n) => foto(n))
  const sin = await leer(con({}))
  for (const f of reporte.FORMATOS_FOTOS) {
    const r = await leer(armar.armarDatos(fila({ fotos: siete }, { fotos_formato: f.id }), new Date(2026, 10, 2)))
    assert.equal(r.paginas.length, sin.paginas.length + 1, `${f.id}: con las 7 fotos guardadas y este formato sale una página de fotos, sin romper`)
  }
})

// ── la vigencia sin precios ────────────────────────────────────────────────────────────────────────────────────────────
test('con los precios apagados, Condiciones y Aceptación hablan de "este plan": ni "presupuesto" ni "precios" en la vigencia; con precios prendidos el texto no cambia', async () => {
  const apagado = (await leer(con({ precios: false }))).todo
  const desde = apagado.slice(apagado.indexOf('Condiciones'))
  assert.ok(desde.includes('Este plan es válido hasta el 2 de diciembre de 2026'), 'dice "este plan es válido hasta"')
  assert.ok(!/Este presupuesto es válido/.test(desde), 'ya no dice "este presupuesto es válido"')
  assert.ok(!/los precios y las condiciones pueden cambiar/.test(apagado), 'ya no habla de precios que no hay')
  const aceptacion = desde.slice(desde.indexOf('Aceptación'), desde.indexOf('Paciente:', desde.indexOf('Aceptación')))
  assert.ok(aceptacion.includes('Acepto este plan de tratamiento, y entiendo') && aceptacion.includes('Este plan es válido hasta el 2 de diciembre de 2026') && !/presupuesto/i.test(aceptacion), `la aceptación sigue hablando de presupuesto: ${aceptacion.slice(0, 300)}`)

  const prendido = (await leer(con({}))).todo
  assert.ok(prendido.includes('Este presupuesto es válido hasta el 2 de diciembre de 2026') && /los precios y las condiciones pueden cambiar/.test(prendido), 'con precios el texto es el de siempre')
  assert.ok(prendido.includes('Acepto este plan de tratamiento y su presupuesto'))
})

test('P5: el aviso de "monto escrito a mano" reconoce también el símbolo y el código de la moneda de la clínica (€, £, EUR, MXN), no solo ₡ y $', async () => {
  const { traeMonto } = await import('./reporte.ts')
  for (const t of ['Cuesta €500', '£20 al mes', 'son 300 EUR', 'Total 1000 MXN', '₡5.000', 'US$ 30']) assert.equal(traeMonto(t, t.includes('MXN') ? 'MXN' : 'EUR'), true, t)
  for (const t of ['Sin montos aquí', 'Un diseño europeo', null, '']) assert.equal(traeMonto(t, 'EUR'), false, String(t))
  assert.equal(traeMonto('Total 1000 MXN', 'EUR'), false, 'MXN no es la moneda de la clínica ni un símbolo conocido')
})
