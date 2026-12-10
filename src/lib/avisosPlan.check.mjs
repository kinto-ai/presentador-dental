// Avisos suaves del paso Plan. Por qué importan: el dibujo del documento muestra lo que se planeó tal cual, así que un tratamiento sobre un diente que falta
// (o un implante sobre un diente sano) saldría dibujado sin que nadie lo note. Nunca bloquean: puede ser correcto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisosDeLineas } from './avisosPlan.ts'

const ausente = (dientes) => ({ nombre: 'Diente ausente', dientes, caras: [] })
const linea = (id, nombre, dientes) => ({ id, nombre, dientes })

test('un tratamiento sobre un diente marcado ausente avisa, porque el dibujo lo pinta sobre un hueco', () => {
  const a = avisosDeLineas([linea('a', 'Corona metálica', [16])], [ausente([16])])
  assert.match(a.get('a')[0], /El diente 16 figura como ausente/)
})

test('sobre un diente ausente un implante, un puente o una prótesis es lo normal y no avisa; tampoco la corona que va sobre ese implante', () => {
  const l = [linea('i', 'Implante dental', [16]), linea('c', 'Corona sobre implante', [16]), linea('p', 'Prótesis parcial removible', [26])]
  assert.equal(avisosDeLineas(l, [ausente([16, 26])]).size, 0)
})

test('un implante sobre un diente presente y sin extracción planeada avisa; con la extracción en el plan, o con el diente ausente, no', () => {
  const imp = linea('i', 'Implante dental', [36])
  assert.match(avisosDeLineas([imp], []).get('i')[0], /no figura como ausente ni tiene una extracción/)
  assert.equal(avisosDeLineas([imp, linea('e', 'Extracción simple', [36])], []).has('i'), false)
  assert.equal(avisosDeLineas([imp], [ausente([36])]).size, 0)
})

test('una extracción y otro tratamiento en el mismo diente avisa; extracción más implante o resina en otro diente, no', () => {
  const ex = linea('e', 'Extracción simple', [46])
  assert.match(avisosDeLineas([ex, linea('r', 'Resina simple', [46])], []).get('e')[0], /una extracción y otro tratamiento a la vez/)
  assert.equal(avisosDeLineas([ex, linea('i', 'Implante dental', [46]), linea('c', 'Corona sobre implante', [46])], [ausente([46])]).size, 0)
  assert.equal(avisosDeLineas([ex, linea('r', 'Resina simple', [47])], []).size, 0)
})

test('una línea que no se dibuja en un diente (consulta, ortodoncia, línea libre) nunca avisa', () => {
  assert.equal(avisosDeLineas([linea('x', 'Consulta diagnóstica', [16]), linea('y', 'Ortodoncia con brackets metálicos', [16]), linea('z', 'Algo libre', [16])], [ausente([16])]).size, 0)
})

test('la regeneración ósea con una extracción en el mismo diente, o sobre un diente ausente, no avisa (es la preservación del alvéolo); otro tratamiento con la extracción sí', () => {
  const regen = linea('r', 'Regeneración ósea', [36])
  assert.equal(avisosDeLineas([regen, linea('e', 'Extracción simple', [36])], []).size, 0, 'con extracción en el mismo diente')
  assert.equal(avisosDeLineas([regen], [ausente([36])]).size, 0, 'sobre un diente ausente')
  assert.ok(avisosDeLineas([linea('c', 'Corona metálica', [36]), linea('e', 'Extracción simple', [36])], []).has('e'), 'una corona con extracción en el mismo diente sigue avisando')
})
