// La rueda 360 a mano (regla). Por qué importa: la clínica enciende o apaga un sector tocándolo y eso tiene que verse igual en la pantalla y en el PDF;
// y a diferencia de el sistema de referencia (que nunca la apaga sola, ni al borrar el hallazgo) lo automático se recalcula en lo que nadie tocó.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alternarSector, hayManual, manualDeFila, ruedaEfectiva, soltarApagadosPorAlta } from './rueda.ts'
import { armarVista } from './vista.ts'
import { CATEGORIAS, ruedaDe } from './mapa.ts'

const apagada = Object.fromEntries(CATEGORIAS.map((k) => [k.id, false]))
const caries = { nombre: 'Caries', dibujo: 'caries', dientes: [16], caras: ['oclusal'], opcion: null }

test('paridad regla: la rueda tiene 8 sectores de dos estados y se enciende sola al agregar un hallazgo', () => {
  assert.equal(CATEGORIAS.length, 8)
  assert.equal(armarVista([caries], []).rueda.caries, true)
  assert.equal(armarVista([], [], []).rueda.caries, false)
})

test('paridad regla: un sector se puede encender a mano sin ningún hallazgo (y el PDF lo imprime: hayRueda)', () => {
  const v = armarVista([], [], [], { oclusion: true })
  assert.equal(v.rueda.oclusion, true)
  assert.equal(v.hayRueda, true, 'sin hallazgos pero con un sector a mano, la rueda sale')
  assert.equal(armarVista([], [], [], {}).hayRueda, false, 'sin nada, no sale (como antes)')
})

test('paridad regla: un sector se puede apagar a mano aunque un hallazgo lo encienda, y lo tocado a mano manda', () => {
  const v = armarVista([caries], [], [], { caries: false })
  assert.equal(v.ruedaAuto.caries, true, 'lo automático sigue diciendo que hay caries')
  assert.equal(v.rueda.caries, false, 'pero lo que se ve y se imprime es lo apagado a mano')
})

test('NO se copia la falla de el sistema de referencia: al borrar el hallazgo, el sector que nadie tocó se apaga solo (se recalcula)', () => {
  assert.equal(armarVista([caries], []).rueda.caries, true)
  assert.equal(armarVista([], []).rueda.caries, false)
  // y uno encendido a mano se queda encendido aunque se borre el hallazgo: lo tocado manda hasta que se vuelve a tocar
  assert.equal(armarVista([], [], [], { caries: true }).rueda.caries, true)
})

test('tocar un sector pasa al estado contrario del que se ve; si ese es el que da lo automático, se suelta (null) y vuelve a seguir los hallazgos', () => {
  assert.equal(alternarSector(apagada, {}, 'caries'), true, 'apagado y sin hallazgo: se enciende a mano')
  assert.equal(alternarSector(apagada, { caries: true }, 'caries'), null, 'vuelve a tocarlo: coincide con lo automático, se suelta')
  const hay = { ...apagada, caries: true }
  assert.equal(alternarSector(hay, {}, 'caries'), false, 'encendido por un hallazgo: se apaga a mano')
  assert.equal(alternarSector(hay, { caries: false }, 'caries'), null, 'vuelve a tocarlo: se suelta')
})

test('lo guardado vacío (null) o con otra cosa que verdadero/falso cuenta como automático: un plan viejo, o una fila a medias, no cambia la rueda', () => {
  assert.deepEqual(manualDeFila(null), {})
  assert.deepEqual(manualDeFila({ caries: null, encias: 'si', oscuras: false, ausentes: true }), { oscuras: false, ausentes: true })
  assert.equal(hayManual({}), false)
  assert.equal(hayManual({ caries: null }), false)
  assert.equal(hayManual({ caries: false }), false, 'apagar a mano no cuenta: sin hallazgos la rueda no sale con las 8 áreas en "Sin hallazgos"')
  assert.deepEqual(ruedaEfectiva({ ...apagada, caries: true }, { caries: null }), { ...apagada, caries: true })
})

test('el PDF de un plan sin nada a mano sale igual que antes: la rueda efectiva es la automática', () => {
  const v = armarVista([caries], [], [])
  assert.deepEqual(v.rueda, v.ruedaAuto)
})

test('paridad regla (cada alta vuelve a encender el sector): agregar un hallazgo suelta los sectores apagados a mano que ese hallazgo enciende; los encendidos a mano y los que no toca se quedan', () => {
  const enciende = ruedaDe([caries])
  const r = soltarApagadosPorAlta({ caries: false, encias: false, oclusion: true }, enciende)
  assert.deepEqual(r.soltados, ['caries'])
  assert.deepEqual(r.manual, { caries: null, encias: false, oclusion: true })
  // y en la rueda que se ve: la segunda caries enciende el sector que estaba apagado
  assert.equal(armarVista([caries, { ...caries, dientes: [17] }], [], [], r.manual).rueda.caries, true)
  assert.deepEqual(soltarApagadosPorAlta({}, enciende), { manual: {}, soltados: [] })
})

test('un sector apagado a mano que SÍ tiene hallazgos hoy se distingue de uno sin hallazgos: la vista trae lo automático para decirlo', () => {
  const v = armarVista([caries], [], [], { caries: false })
  assert.deepEqual([v.rueda.caries, v.ruedaAuto.caries], [false, true])
})
