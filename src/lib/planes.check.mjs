// Lista de todos los planes (v1.1.0). Por qué importa: un plan aceptado o rechazado desaparece de Inicio; esta lista es la única forma de
// encontrarlo sin entrar paciente por paciente, así que el filtro por estado y la búsqueda por número tienen que ser exactos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conRespuestas, fechaDelPlan, filtrarPlanes, ordenarPlanes } from './planes.ts'

const AHORA = Date.parse('2026-11-03T12:00:00Z')
const base = { nombre: 'Plan de tratamiento', numero: null, version: 1, creado_en: '2026-10-01T10:00:00Z', enviado_en: null, aceptado_en: null, vigencia_dias: 30 }
const filas = [
  { ...base, id: 'a', estado: 'borrador', pacientes: { nombre: 'María José Núñez' } },
  { ...base, id: 'b', estado: 'enviado', numero: 'P-2026-0001', enviado_en: '2026-10-20T10:00:00Z', pacientes: { nombre: 'Pedro Gómez' } },
  { ...base, id: 'c', estado: 'aceptado', numero: 'P-2026-0002', enviado_en: '2026-10-05T10:00:00Z', aceptado_en: '2026-10-08T10:00:00Z', pacientes: { nombre: 'Ana Mora' } },
  { ...base, id: 'd', estado: 'enviado', numero: 'P-2026-0003', enviado_en: '2026-08-01T10:00:00Z', pacientes: { nombre: 'Luis Vega' } },
  { ...base, id: 'e', estado: 'rechazado', numero: 'P-2026-0004', enviado_en: '2026-10-02T10:00:00Z', pacientes: null },
]
const ids = (r) => r.map((f) => f.id)

test('"todos" devuelve todo, ordenado por la fecha que se muestra (la más reciente primero) para que los aceptados del mes queden juntos', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', '   ', AHORA)), ['b', 'c', 'e', 'a', 'd'])
})

test('el filtro usa el estado que se ve: un enviado cuya vigencia ya pasó cuenta como vencido, no como enviado', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'enviado', '', AHORA)), ['b'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'vencido', '', AHORA)), ['d'])
})

test('cada estado filtra solo sus planes', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'borrador', '', AHORA)), ['a'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'aceptado', '', AHORA)), ['c'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'rechazado', '', AHORA)), ['e'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'aprobado', '', AHORA)), [])
})

test('busca por nombre del paciente sin distinguir mayúsculas ni tildes', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', 'maria jose', AHORA)), ['a'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', 'NUÑEZ', AHORA)), ['a'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', 'gomez', AHORA)), ['b'])
})

test('busca también por el nombre del plan: la columna está a la vista y es por lo que la clínica lo recuerda', () => {
  const conNombre = [...filas, { ...base, id: 'z', nombre: 'Rehabilitación superior', estado: 'borrador', pacientes: { nombre: 'Ana Mora' } }]
  assert.deepEqual(ids(filtrarPlanes(conNombre, 'todos', 'rehabilitacion', AHORA)), ['z'])
})

test('busca por número de presupuesto, completo o parcial', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', 'P-2026-0002', AHORA)), ['c'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', 'p-2026-0003', AHORA)), ['d'])
  assert.deepEqual(ids(filtrarPlanes(filas, 'todos', '0004', AHORA)), ['e'])
})

test('estado y búsqueda se combinan; un plan sin paciente ni número no rompe la búsqueda', () => {
  assert.deepEqual(ids(filtrarPlanes(filas, 'aceptado', 'gomez', AHORA)), [])
  assert.deepEqual(ids(filtrarPlanes(filas, 'borrador', 'maria', AHORA)), ['a'])
  assert.deepEqual(ids(filtrarPlanes([{ ...base, id: 'x', estado: 'borrador', pacientes: null }], 'todos', 'zzz', AHORA)), [])
})

test('la fecha mostrada depende del estado: aceptado, enviado o creado', () => {
  const por = (id) => fechaDelPlan(filas.find((f) => f.id === id), AHORA)
  assert.deepEqual(por('a'), { etiqueta: 'Creado', fecha: '2026-10-01T10:00:00Z' })
  assert.deepEqual(por('b'), { etiqueta: 'Enviado', fecha: '2026-10-20T10:00:00Z' })
  assert.deepEqual(por('c'), { etiqueta: 'Aceptado', fecha: '2026-10-08T10:00:00Z' })
  assert.deepEqual(por('d'), { etiqueta: 'Enviado', fecha: '2026-08-01T10:00:00Z' })
})

test('conRespuestas pega a cada plan lo último que tocó el paciente (para el "Respondió" de la lista); sin respuesta queda null', () => {
  const r = conRespuestas(filas.slice(0, 3), [{ plan_id: 'b', tipo: 'paciente_acepta' }])
  assert.deepEqual(r.map((f) => f.respuesta), [null, 'acepta', null])
  assert.equal(conRespuestas(filas.slice(0, 1), [{ plan_id: 'a', tipo: 'paciente_agendar' }])[0].respuesta, 'agendar')
})

test('ordenar por fecha usa la misma que muestra la lista (enviado, aceptado o creado), no siempre la de creación, y el sentido se invierte', () => {
  const distintos = [
    { ...base, id: 'tarde', nombre: 'Zeta', estado: 'borrador', creado_en: '2026-11-02T00:00:00Z', pacientes: { nombre: 'Ana' } },
    { ...base, id: 'temprano', nombre: 'Alfa', creado_en: '2026-01-01T00:00:00Z', enviado_en: '2026-12-01T00:00:00Z', estado: 'enviado', vigencia_dias: 365, pacientes: { nombre: 'Zoe' } },
  ]
  assert.deepEqual(ids(ordenarPlanes(distintos, 'fecha', 'desc', AHORA)), ['temprano', 'tarde'], 'el enviado en diciembre va primero aunque se creó en enero')
  assert.deepEqual(ids(ordenarPlanes(distintos, 'fecha', 'asc', AHORA)), ['tarde', 'temprano'])
})

test('ordenar por nombre o paciente ignora mayúsculas y tildes; un empate se desempata por id', () => {
  const lista = [
    { ...base, id: 'b', nombre: 'Órtesis', pacientes: { nombre: 'núñez' } },
    { ...base, id: 'a', nombre: 'ortesis', pacientes: { nombre: 'Nunez' } },
  ]
  assert.deepEqual(ids(ordenarPlanes(lista, 'nombre', 'asc')), ['a', 'b'])
  assert.deepEqual(ids(ordenarPlanes(lista, 'paciente', 'asc')), ['a', 'b'])
  assert.deepEqual(ids(ordenarPlanes([{ ...base, id: 'z', pacientes: null }, { ...base, id: 'a', pacientes: { nombre: 'Ana' } }], 'paciente', 'asc')), ['z', 'a'])
})
