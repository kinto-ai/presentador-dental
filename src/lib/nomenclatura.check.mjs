// Nomenclatura dentaria (Tanda 12). Por qué importa: en un papel clínico, un número de diente equivocado es un error grave (se opera o se factura la pieza equivocada).
// En la base los dientes siguen siendo FDI; esta función es la ÚNICA que los traduce a Universal, y la tabla completa se fija aquí contra la tabla estándar de la ADA.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { esNomenclatura, fijarNomenclatura, listaDientes, nombreDiente, nomenclaturaActiva, ordenarDientes, universalDe } from './nomenclatura.ts'
import { etiquetaDientes } from './diagnostico.ts'
import { PIEZAS } from '../dentadura/odontograma.js'
import * as plana from '../dentadura/odontograma-plana.js'

const PERMANENTES = [
  ...[18, 17, 16, 15, 14, 13, 12, 11].map((f, i) => [f, String(1 + i)]), ...[21, 22, 23, 24, 25, 26, 27, 28].map((f, i) => [f, String(9 + i)]),
  ...[38, 37, 36, 35, 34, 33, 32, 31].map((f, i) => [f, String(17 + i)]), ...[41, 42, 43, 44, 45, 46, 47, 48].map((f, i) => [f, String(25 + i)]),
]
const LECHE = [
  ...[55, 54, 53, 52, 51].map((f, i) => [f, 'ABCDE'[i]]), ...[61, 62, 63, 64, 65].map((f, i) => [f, 'FGHIJ'[i]]),
  ...[75, 74, 73, 72, 71].map((f, i) => [f, 'KLMNO'[i]]), ...[81, 82, 83, 84, 85].map((f, i) => [f, 'PQRST'[i]]),
]

test('los 32 permanentes van del 1 al 32 (el 18 es el 1, el 11 es el 8, el 21 es el 9, el 38 es el 17, el 48 es el 32)', () => {
  assert.equal(PERMANENTES.length, 32)
  for (const [fdi, uni] of PERMANENTES) assert.equal(universalDe(fdi), uni, `FDI ${fdi}`)
  assert.deepEqual(new Set(PERMANENTES.map(([, u]) => u)).size, 32, 'ninguno se repite')
  assert.deepEqual(PERMANENTES.map(([, u]) => Number(u)).sort((a, b) => a - b), Array.from({ length: 32 }, (_, i) => i + 1))
})

test('los 20 de leche van de la A a la T (el 55 es la A, el 51 la E, el 61 la F, el 75 la K, el 81 la P, el 85 la T)', () => {
  assert.equal(LECHE.length, 20)
  for (const [fdi, uni] of LECHE) assert.equal(universalDe(fdi), uni, `FDI ${fdi}`)
  assert.equal(LECHE.map(([, u]) => u).sort().join(''), 'ABCDEFGHIJKLMNOPQRST')
})

test('un número que no es diente no se inventa: sigue como viene', () => {
  for (const malo of [0, 9, 19, 29, 49, 56, 66, 76, 86, 90, 100, 1.5]) assert.equal(universalDe(malo), null)
  assert.equal(nombreDiente(56, 'Universal'), '56')
})

test('el dibujo de la dentadura (odontograma) usa la MISMA tabla: no hay dos versiones que puedan discrepar en pantalla y en PDF', () => {
  for (const modulo of [{ PIEZAS }, plana]) {
    const todas = [...modulo.PIEZAS.permanente, ...modulo.PIEZAS.temporal]
    assert.equal(todas.length, 52)
    for (const p of todas) assert.equal(p.universal, universalDe(p.fdi), `la pieza ${p.fdi} se dibuja como ${p.universal}`)
  }
})

test('con FDI nada cambia, y con Universal una lista sale en el orden en que la lee quien la ve (1 a 32, y después A a T)', () => {
  assert.equal(listaDientes([47, 36, 11], 'FDI'), '11, 36, 47')
  assert.equal(listaDientes([47, 36, 11], 'Universal'), '8, 19, 31')
  assert.equal(listaDientes([16, 26, 36, 46], 'Universal'), '3, 14, 19, 30')
  assert.equal(listaDientes([85, 55, 16], 'Universal'), '3, A, T', 'los de leche van después de los permanentes')
  assert.deepEqual(ordenarDientes([48, 18], 'Universal'), [18, 48])
})

test('la nomenclatura activa vale para todo lo que no dice la suya (etiquetas de la línea del plan y del diagnóstico) y un valor raro vuelve a FDI', () => {
  try {
    fijarNomenclatura('Universal')
    assert.equal(nomenclaturaActiva(), 'Universal')
    assert.equal(etiquetaDientes([16]), 'Diente 3')
    assert.equal(etiquetaDientes([16, 11]), 'Dientes 3, 8')
    fijarNomenclatura('algo raro')
    assert.equal(nomenclaturaActiva(), 'FDI')
    assert.equal(etiquetaDientes([16]), 'Diente 16')
  } finally { fijarNomenclatura('FDI') }
  assert.ok(esNomenclatura('FDI') && esNomenclatura('Universal') && !esNomenclatura('fdi') && !esNomenclatura(null))
})

// ── guardia: ningún lugar escribe el número de un diente por su cuenta ───────────────────────────────────────────────────
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const fuentes = (dir) => readdirSync(dir).flatMap((n) => { const r = join(dir, n); return statSync(r).isDirectory() ? fuentes(r) : /\.(tsx?|js)$/.test(n) && !/\.check\.|\.d\.ts$/.test(n) ? [r] : [] })
const SIN_PASAR_POR_LA_FUNCION = [
  /\b(dientes|piezas|dientesElegidos|sobreAusente|presentes|tambien|invalidas\w*)\.join\(/, // una lista de dientes escrita a mano
  /\bDiente \$\{(z\.)?pieza\}/, // un nombre accesible con el número FDI pelado
  /String\((d|p|pieza|diente)\.(id|fdi)\)/, // un número bajo cada pieza del dibujo
]
test('guardia: todo texto con números de dientes sale de listaDientes / nombreDiente (si esta prueba falla, un diente saldría en FDI con la clínica en Universal)', () => {
  const malos = []
  for (const archivo of fuentes(fileURLToPath(new URL('..', import.meta.url)))) {
    if (/nomenclatura\.ts$|odontograma(-plana)?\.js$/.test(archivo)) continue // la función misma y el dibujo, que tiene su prueba de tabla
    readFileSync(archivo, 'utf8').split('\n').forEach((linea, i) => { if (SIN_PASAR_POR_LA_FUNCION.some((r) => r.test(linea) && !/dientes\.join\(','\)/.test(linea))) malos.push(`${archivo.split('/src/')[1]}:${i + 1}: ${linea.trim().slice(0, 110)}`) })
  }
  assert.deepEqual(malos, [])
})
