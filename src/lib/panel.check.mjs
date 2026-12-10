// Armado del panel de Inicio (ronda de arreglos 1 del Bloque 5). Por qué importa: "vencido" no se escribe en la base, así que los enviados viejos se
// acumulan; el panel tiene que mostrar lo reciente y contar bien aunque haya cientos de planes vencidos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { armarPanel, desdeEnviados } from './panel.ts'

const DIA = 86_400_000
const ahora = Date.parse('2026-11-10T12:00:00Z')
const enviado = (id, hace, vigencia = 30, estado = 'enviado') => ({ id, nombre: id, estado, enviado_en: new Date(ahora - hace * DIA).toISOString(), vigencia_dias: vigencia, pacientes: { nombre: id } })

test('cuenta por aprobar aparte, y de los enviados solo los vigentes; "vencen esta semana" son los que vencen en 7 días o menos, el más cercano primero', () => {
  const p = armarPanel({ porAprobar: [{ id: 'a' }, { id: 'b' }], enviados: [enviado('reciente', 2), enviado('por-vencer-tarde', 25), enviado('por-vencer-ya', 28), enviado('vencido', 31), enviado('vencido-hoy', 31), enviado('corta', 4, 5)] }, ahora)
  assert.equal(p.porAprobar, 2)
  assert.deepEqual(p.sinRespuesta.map((f) => f.id).sort(), ['corta', 'por-vencer-tarde', 'por-vencer-ya', 'reciente'])
  assert.deepEqual(p.porVencer.map((f) => f.id), ['corta', 'por-vencer-ya', 'por-vencer-tarde'])
})

// Por qué importa: el paciente que tocó "Acepto el plan" espera que la clínica lo llame. Si el panel lo deja en "Enviados sin respuesta", nadie lo ve como urgente.
// Y si el plan vence antes de que la clínica lo atienda, el paciente ya dijo que sí: no puede desaparecer del panel.
test('un plan cuyo paciente ya respondió sale en "respondieron" con lo que dijo, aunque haya vencido, y no cuenta como "sin respuesta" ni como "vence esta semana"', () => {
  const p = armarPanel({ porAprobar: [], enviados: [enviado('callado', 2), enviado('acepto', 3), enviado('dudas-por-vencer', 28), enviado('vencido-que-respondio', 40)],
    respuestas: [{ plan_id: 'acepto', tipo: 'paciente_acepta' }, { plan_id: 'dudas-por-vencer', tipo: 'paciente_dudas' }, { plan_id: 'vencido-que-respondio', tipo: 'paciente_agendar' }] }, ahora)
  assert.deepEqual(p.respondieron.map((f) => [f.id, f.respuesta]), [['acepto', 'dice que acepta'], ['dudas-por-vencer', 'tiene dudas'], ['vencido-que-respondio', 'quiere agendar']])
  assert.deepEqual(p.sinRespuesta.map((f) => f.id), ['callado'])
  assert.deepEqual(p.porVencer, [])
})

test('con 300 planes viejos vencidos y 3 recientes el panel muestra los 3 recientes', () => {
  const viejos = Array.from({ length: 300 }, (_, i) => enviado(`viejo-${i}`, 60 + i))
  const p = armarPanel({ porAprobar: [], enviados: [...viejos, enviado('r1', 1), enviado('r2', 3), enviado('r3', 10)] }, ahora)
  assert.deepEqual(p.sinRespuesta.map((f) => f.id).sort(), ['r1', 'r2', 'r3'])
})

test('la consulta pide solo lo enviado desde hace menos que la vigencia máxima (365 días): lo de antes ya venció seguro', () => {
  assert.equal(desdeEnviados(ahora), new Date(ahora - 365 * DIA).toISOString())
})

test('la fecha de "vence el ..." del panel es el último día válido (el que dice el PDF), no la medianoche siguiente', async () => {
  const { diaDeVencimiento } = await import('./panel.ts')
  const { validoHasta } = await import('../../supabase/functions/_shared/vigencia.ts')
  const f = { enviado_en: '2026-11-02T18:00:00Z', vigencia_dias: 30 } // 12:00 del 2-nov en Costa Rica: válido hasta el 2 de diciembre
  assert.equal(diaDeVencimiento(f).getTime(), validoHasta(f.enviado_en, f.vigencia_dias).getTime())
  assert.equal(new Date(diaDeVencimiento(f).getTime() - 6 * 3_600_000).toISOString().slice(0, 10), '2026-12-02')
})
