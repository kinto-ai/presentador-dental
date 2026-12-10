// Autoprueba del dibujo de la dentadura (las dos versiones, con la misma interfaz). Por qué importa: un dato mal escrito no debe desaparecer callado del dibujo
// (un diente "sano" donde hay caries), y el PDF solo sabe pintar ciertos elementos SVG: si aparece otro, el documento entero falla.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as realista from './odontograma.js'
import * as plana from './odontograma-plana.js'
import { CASO, PLAN, LECHE_DX, LECHE_PLAN } from './casos.mjs'

const PERMITIDOS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline'])
const recorrer = (n) => { assert.ok(PERMITIDOS.has(n.t), `elemento no soportado por react-pdf: ${n.t}`); n.h.forEach(recorrer) }
const usadas = (m) => new Set(Object.values(m).flat().map((c) => (typeof c === 'string' ? c : c.tipo)))

for (const [nombre, m] of [['realista', realista], ['plana', plana]]) {
  test(`${nombre}: el caso de ejemplo usa todas las condiciones y se dibuja con permanente y con leche`, () => {
    const a = m.construir({ diagnostico: CASO, plan: PLAN, detalle: true, seleccion: [13, 23] })
    m.construir({ denticion: 'temporal', diagnostico: LECHE_DX, plan: LECHE_PLAN })
    const l = m.listaCondiciones()
    assert.deepEqual(l.diagnostico.map((c) => c.id).filter((id) => !usadas(CASO).has(id)), [])
    assert.deepEqual(l.plan.map((c) => c.id).filter((id) => !usadas(PLAN).has(id)), [])
    assert.ok(a.ancho > 0 && a.alto > 0 && a.zonas.length === 32)
  })
  test(`${nombre}: solo usa elementos que react-pdf sabe dibujar`, () => {
    m.construir({ diagnostico: CASO, plan: PLAN, detalle: true }).nodos.forEach(recorrer)
  })
  test(`${nombre}: lo desconocido lanza error en vez de ignorarse`, () => {
    for (const mal of [{ diagnostico: { 47: ['nada'] } }, { diagnostico: { 19: ['caries'] } }, { diagnostico: { 46: ['seno'] } }, { diagnostico: { 46: [{ tipo: 'hueso', grado: 4 }] } },
      { plan: { 11: [{ tipo: 'restauracion', caras: ['arriba'] }] } }, { diagnostico: { 11: [{ tipo: 'caries', estado: 'problema' }] } }, { seleccion: [99] }, { vista: 'arriba' }]) {
      assert.throws(() => m.construir(mal), undefined, JSON.stringify(mal))
    }
  })
}

test('las dos versiones se cambian una por otra: mismas medidas y mismas zonas táctiles', () => {
  const e = { diagnostico: CASO, plan: PLAN }
  const a = realista.construir(e), b = plana.construir(e)
  assert.equal(a.ancho, b.ancho)
  assert.equal(a.alto, b.alto)
  assert.deepEqual(a.zonas, b.zonas)
})

const JSON_ = (a) => JSON.stringify(a.nodos)
for (const [nombre, m] of [['realista', realista], ['plana', plana]]) {
  test(`${nombre}: lo opcional del plan se dibuja distinto de lo firme (más claro y punteado), para que el paciente no lo tome por decidido`, () => {
    const firme = JSON_(m.construir({ plan: { 46: [{ tipo: 'corona' }] } }))
    const opc = JSON_(m.construir({ plan: { 46: [{ tipo: 'corona', opcional: true }] } }))
    assert.notEqual(firme, opc)
    assert.ok(opc.includes('"strokeDasharray":"3,2"') && !firme.includes('"strokeDasharray":"3,2"'))
  })
  test(`${nombre}: lo planeado sobre una pieza impactada gira con ella (la X de la extracción no queda fuera del diente)`, () => {
    const t = JSON_(m.construir({ diagnostico: { 48: ['impactado'] }, plan: { 48: ['extraccion'] } }))
    const plan = JSON.parse(t).flatMap(function r(n) { return [n, ...n.h.flatMap(r)] }).find((n) => n.meta?.condicion === 'extraccion')
    assert.match(plan.a.transform, /rotate/)
  })
  test(`${nombre}: sinDibujo pone un anillo gris punteado, atenuadas baja la opacidad y sinCordales quita la columna solo si ninguna pieza lleva algo`, () => {
    assert.ok(JSON_(m.construir({ sinDibujo: [16] })).includes('"capa":"sin-dibujo"'))
    assert.ok(JSON_(m.construir({ atenuadas: [16] })).includes('"opacity":0.38'))
    const todas = m.construir({}), sin = m.construir({ sinCordales: true }), con = m.construir({ sinCordales: true, diagnostico: { 48: ['impactado'] } })
    assert.ok(sin.ancho < todas.ancho && sin.zonas.length === 28)
    assert.ok(con.zonas.length === 30 && con.zonas.some((z) => z.pieza === 48) && !con.zonas.some((z) => z.pieza === 28))
    const g = (e) => m.construir({ denticion: 'temporal', ...e })
    assert.equal(g({ sinCordales: true }).zonas.length, 20)
  })
}

for (const [nombre, m] of [['realista', realista], ['plana', plana]]) {
  test(`${nombre}: una resina o restauración sin cara es un parche chico, no una corona entera (el paciente no debe ver un tratamiento más grande que el cotizado), y la caries sin cara es una mancha chica, distinta del diente oscurecido`, () => {
    const ancho = m.construir({}).zonas[0].ancho
    const hallar = (e, cond) => JSON.parse(JSON.stringify(m.construir(e).nodos)).flatMap(function r(n) { return [n, ...n.h.flatMap(r)] }).filter((n) => n.meta?.condicion === cond)
    for (const [e, cond] of [[{ plan: { 46: ['restauracion_general'] } }, 'restauracion_general'], [{ diagnostico: { 46: ['restauracion_general'] } }, 'restauracion_general']]) {
      const [g] = hallar(e, cond)
      const hoja = g.h[0]
      assert.equal(hoja.t, 'rect')
      assert.ok(hoja.a.width < 0.5 * ancho && hoja.a.height < 0.4 * ancho, `${cond} ocupa ${hoja.a.width}x${hoja.a.height}`)
    }
    const [c] = hallar({ diagnostico: { 46: ['caries_general'] } }, 'caries_general')
    assert.equal(c.h[0].t, 'ellipse')
    assert.ok(c.h[0].a.rx * 2 < 0.4 * ancho)
    const [o] = hallar({ diagnostico: { 46: ['oscurecido'] } }, 'oscurecido')
    assert.equal(o.h[0].t, 'path') // el oscurecido tiñe toda la corona
  })
}
test('el seno maxilar no es de la familia del azul (lo planeado es azul y no debe leerse como planeado)', () => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  for (const k of ['seno', 'senoBorde']) { const [r, , b] = rgb(realista.TEMA[k]); assert.ok(b < r + 10 && b <= 0xa0 || b < r, `${k} azulado`) }
})
