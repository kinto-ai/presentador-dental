// Editar descripciones llega al papel. Por qué importa: el doctor edita el texto de un diagnóstico o de un tratamiento esperando que el paciente lea ESA frase; si el PDF
// siguiera usando otra copia, o si «Volver al texto original» no devolviera el de fábrica, la clínica entregaría algo distinto de lo que revisó.
// Se arma el PDF de verdad (react-pdf a través de Vite) y se le saca el texto con unpdf.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { extractText, getDocumentProxy } from 'unpdf'
import { textoParaRestaurar } from '../lib/descripciones.ts'

let vite, generarPdf, armar
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
})
after(async () => { await vite?.close() })

const ORIGINAL_CARIES = 'Una caries es una zona del diente desgastada por las bacterias de la placa.'
const ORIGINAL_RESINA = 'La resina es un material del color del diente con el que se reconstruye la parte dañada.'
/** Las filas tal como las lee la base: el texto que lee el paciente y su original de fábrica. */
const catalogo = { caries: { texto_paciente: ORIGINAL_CARIES, texto_original: ORIGINAL_CARIES }, resina: { texto_paciente: ORIGINAL_RESINA, texto_original: ORIGINAL_RESINA } }

const fila = (c) => ({
  plan: { nombre: 'Plan', numero: null, enviado_en: null, vigencia_dias: 30, aprobado_por: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, pacientes: { nombre: 'Mateo Solís', cedula: null, encargado_nombre: null, encargado_cedula: null } },
  clinica: { nombre: 'Clínica', direccion: null, contacto: null, correo: null, color: null, texto_impuestos: null }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null }],
  items: [{ id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Resina simple', unidad: 'unidad', precio: 30_000, cantidad: 1, dientes: [47], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1 }],
  tratamientos: [{ id: 't1', grupo: 'Restauraciones', texto_paciente: c.resina.texto_paciente }],
  diagnosticos: [{ hallazgo_id: 'h1', dientes: [47], caras: ['oclusal'], observaciones: null, nota_interna: null }],
  hallazgos: [{ id: 'h1', nombre: 'Caries', texto_paciente: c.caries.texto_paciente }],
  ortodoncia: null, anexos: [],
})
const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(c) {
  const blob = await generarPdf(armar.armarDatos(fila(c)))
  return normal((await extractText(await getDocumentProxy(new Uint8Array(await blob.arrayBuffer())), { mergePages: true })).text)
}

test('un texto de diagnóstico y uno de tratamiento editados salen en el PDF en lugar del de fábrica', async () => {
  const editado = { caries: { ...catalogo.caries, texto_paciente: 'REA textos: una caries es un hueco en el diente que conviene tapar pronto.' }, resina: { ...catalogo.resina, texto_paciente: 'REA textos: la resina es el relleno del color de su diente.' } }
  const pdf = await leer(editado)
  assert.ok(pdf.includes('REA textos: una caries es un hueco en el diente que conviene tapar pronto.'), 'falta el diagnóstico editado')
  assert.ok(pdf.includes('REA textos: la resina es el relleno del color de su diente.'), 'falta el tratamiento editado')
  assert.ok(!pdf.includes(ORIGINAL_CARIES) && !pdf.includes(ORIGINAL_RESINA), 'el texto de fábrica no debe salir junto al editado')
})

test('al volver al texto original, el PDF vuelve a decir el de fábrica', async () => {
  let c = { caries: { ...catalogo.caries, texto_paciente: 'REA textos: editado.' }, resina: { ...catalogo.resina, texto_paciente: 'REA textos: editado.' } }
  for (const k of ['caries', 'resina']) {
    const original = textoParaRestaurar(c[k])
    assert.ok(original, `${k}: hay a qué volver`)
    c = { ...c, [k]: { ...c[k], texto_paciente: original } }
  }
  const pdf = await leer(c)
  assert.ok(pdf.includes(ORIGINAL_CARIES) && pdf.includes(ORIGINAL_RESINA))
  assert.ok(!pdf.includes('REA textos'))
})

test('un texto vaciado a propósito no deja un hueco ni la palabra "null" en el papel', async () => {
  const pdf = await leer({ caries: { ...catalogo.caries, texto_paciente: '' }, resina: { ...catalogo.resina, texto_paciente: '' } })
  assert.ok(!pdf.includes('null') && !pdf.includes('undefined'))
  assert.ok(pdf.includes('Caries') && pdf.includes('Resina simple'))
})
