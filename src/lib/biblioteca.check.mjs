// La biblioteca de Documentos: grupos, estado y buscador. Por qué importa: el doctor encuentra un documento por lo que recuerda de él (una palabra del texto, sin tildes),
// y el aviso «Borrador» tiene que ser la MISMA regla que frena el envío de un plan: si dijera «Listo» y el envío se frenara igual, la pantalla mentiría.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agruparDocumentos, buscarDocumentos, esBorrador, estaEditadoDocumento, grupoDe, GRUPOS, nombreLibre } from './biblioteca.ts'
import { anexosConBorrador } from '../documento/anexos.ts'

const CLAVES = ['consentimiento-ortodoncia', 'opciones-pago', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento']
const fabrica = (clave) => readFileSync(new URL(`../contenido/${clave}.md`, import.meta.url), 'utf8')
const docs = CLAVES.map((clave, i) => ({ id: `d${i}`, clave, titulo: clave, texto: fabrica(clave) }))

test('cada documento de fábrica cae en un grupo claro, y lo que escribe la clínica va en "Propios"', () => {
  assert.deepEqual(CLAVES.map(grupoDe), ['Consentimientos', 'Pagos y garantías', 'Información', 'Consentimientos', 'Consentimientos', 'Pagos y garantías', 'Información'])
  assert.equal(grupoDe(null), 'Propios de la clínica')
  assert.equal(grupoDe('clave-que-no-existe'), 'Propios de la clínica', 'una clave desconocida no se pierde de la lista')
})

test('agrupar respeta el orden de los grupos, ordena por nombre en español y no muestra grupos vacíos', () => {
  const g = agruparDocumentos([{ clave: null, titulo: 'Zeta' }, { clave: 'garantias', titulo: 'Garantías' }, { clave: null, titulo: 'Ángel' }, { clave: 'consentimiento-implantes', titulo: 'Implantes' }])
  assert.deepEqual(g.map(([n, l]) => [n, l.map((d) => d.titulo)]), [['Consentimientos', ['Implantes']], ['Pagos y garantías', ['Garantías']], ['Propios de la clínica', ['Ángel', 'Zeta']]])
  assert.deepEqual(agruparDocumentos([]), [])
  assert.ok(GRUPOS.includes(grupoDe('aviso-informativo')))
})

test('"Borrador" es la misma regla que frena el envío: los 7 de fábrica dicen borrador, quitar el aviso lo deja listo, y las notas de arriba de --- no cuentan', () => {
  for (const d of docs) assert.equal(esBorrador(d.texto), true, `${d.titulo} nace como borrador`)
  for (const d of docs.filter((x) => x.clave !== 'opciones-pago')) {
    const sinAviso = d.texto.split('\n').filter((l) => !l.startsWith('> **BORRADOR')).join('\n')
    assert.equal(esBorrador(sinAviso), false, `${d.titulo} sin su aviso ya está listo`)
    // y es exactamente lo que decide el envío
    assert.deepEqual(anexosConBorrador([{ id: 'x', clave: d.clave, titulo: d.titulo, texto: d.texto, elegido: true }], {}, false), [d.titulo])
    assert.deepEqual(anexosConBorrador([{ id: 'x', clave: d.clave, titulo: d.titulo, texto: sinAviso, elegido: true }], {}, false), [])
  }
})

test('el buscador encuentra por el título o por una palabra del texto, sin importar tildes ni mayúsculas, y pide TODAS las palabras', () => {
  const lista = [{ titulo: 'Garantías', texto: 'Cobertura de los tratamientos' }, { titulo: 'Aviso informativo', texto: 'Sus datos personales' }, { titulo: 'Consentimiento de implantes', texto: 'Cirugía y hueso' }]
  assert.deepEqual(buscarDocumentos(lista, 'garantias').map((d) => d.titulo), ['Garantías'], 'sin tilde encuentra "Garantías"')
  assert.deepEqual(buscarDocumentos(lista, 'CIRUGIA').map((d) => d.titulo), ['Consentimiento de implantes'], 'por el texto, en mayúsculas')
  assert.deepEqual(buscarDocumentos(lista, 'datos aviso').map((d) => d.titulo), ['Aviso informativo'], 'las palabras en cualquier orden')
  assert.deepEqual(buscarDocumentos(lista, 'datos cirugía'), [], 'si falta una palabra, no sale')
  assert.equal(buscarDocumentos(lista, '   ').length, 3, 'sin búsqueda salen todos')
})

test('buscar en los documentos de verdad: "endodoncia" trae el consentimiento de endodoncia; "mantenimiento" el programa; una palabra que está en todos no recorta', () => {
  assert.ok(buscarDocumentos(docs, 'endodoncia').some((d) => d.clave === 'consentimiento-endodoncia'))
  assert.ok(buscarDocumentos(docs, 'mantenimiento').some((d) => d.clave === 'programa-mantenimiento'))
  assert.equal(buscarDocumentos(docs, 'paciente').length >= 5, true)
})

test('"editado" compara con el texto de fábrica sin los espacios de los bordes; un documento propio no tiene texto de fábrica', () => {
  assert.equal(estaEditadoDocumento('Hola\n', 'Hola'), false)
  assert.equal(estaEditadoDocumento('Hola mundo', 'Hola'), true)
  assert.equal(estaEditadoDocumento('Hola', undefined), false)
})

test('reactivar un documento archivado cuyo nombre ya usa otro activo le da un nombre libre: archivado no se puede renombrar y sin esto no habría salida', () => {
  const lista = [{ titulo: 'Garantías', borrado_en: null }, { titulo: 'garantías (2)', borrado_en: null }, { titulo: 'Garantías (3)', borrado_en: '2026-11-01' }]
  assert.equal(nombreLibre('Consentimiento', lista), 'Consentimiento', 'sin choque no cambia')
  assert.equal(nombreLibre('Garantías', lista), 'Garantías (3)', 'salta los activos y no cuenta los archivados (la base solo rechaza dos ACTIVOS iguales)')
})

test('Duplicar sigue dando "(copia)", "(copia 2)"... con el mismo ayudante', () => {
  const lista = [{ titulo: 'Aviso', borrado_en: null }, { titulo: 'Aviso (copia)', borrado_en: null }]
  assert.equal(nombreLibre('Aviso', lista, 'copia'), 'Aviso (copia 2)')
  assert.equal(nombreLibre('Otro', lista, 'copia'), 'Otro (copia)')
})
