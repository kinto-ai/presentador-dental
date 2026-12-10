// Tabla del diagnóstico en el PDF: filas con una observación larga (abierto de la tanda 1). Por qué importa: si la fila se parte y el nombre del hallazgo queda en la página
// de abajo, la primera página muestra dientes y grado de algo que no dice qué es, y el paciente no sabe de qué le hablan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { caso31 } from './datos-de-prueba.mjs'
import { extractText, getDocumentProxy } from 'unpdf'

let vite
let generarPdf
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
})
after(async () => { await vite?.close() })

test('una fila con observación larga que se parte entre páginas deja el nombre del hallazgo en el PRIMER tramo, junto al comienzo de la observación; con cualquier cantidad de filas cortas antes y observaciones de varios tamaños', async () => {
  for (const cortas of [0, 3, 6, 10]) for (const palabras of [150, 500]) {
    const larga = Array.from({ length: palabras }, (_, i) => `palabra${i}`).join(' ') + ' FINALISIMO'
    const hs = Array.from({ length: cortas }, (_, i) => ({ nombre: 'Caries', texto: null, dientes: [11 + i], caras: [], observaciones: `Corta ${i}` }))
    const d = caso31({ hallazgos: [...hs, { nombre: 'Diente rotado (giroversión)', texto: null, dientes: [21], caras: [], observaciones: larga }], ortodoncia: null })
    const paginas = (await extractText(await getDocumentProxy(new Uint8Array(await (await generarPdf(d)).arrayBuffer())), { mergePages: false })).text
    const donde = (x) => paginas.findIndex((t) => t.includes(x))
    assert.equal(donde('giroversión'), donde('palabra0 '), `con ${cortas} filas cortas y ${palabras} palabras el nombre quedó lejos del comienzo de su observación`)
    assert.ok(donde('FINALISIMO') >= donde('palabra0 '), 'la observación no se pierde')
  }
})
