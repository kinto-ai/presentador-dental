// Aviso de paciente repetido (v1.1.0). Por qué importa: con dos fichas del mismo paciente el plan se arma en la equivocada y el
// presupuesto sale con datos de otra; pero hay homónimos reales, así que la prueba cuida los dos lados: avisar de verdad y no avisar de más.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscarRepetidos, cedulaComparable, nombreComparable, repetidosVisibles } from './repetidos.ts'

const maria = { id: '1', nombre: 'María José Núñez', cedula: '1-2345-6789' }
const pedro = { id: '2', nombre: 'Pedro Gómez', cedula: null }

test('el mismo nombre avisa aunque cambien mayúsculas, tildes y espacios de más', () => {
  assert.deepEqual(buscarRepetidos({ nombre: '  MARIA   jose nunez ', cedula: null }, [maria, pedro]), [maria])
})

test('la misma cédula avisa aunque se escriba con guiones, espacios o sin nada, y aunque el nombre sea otro', () => {
  for (const c of ['123456789', '1 2345 6789', ' 1-2345-6789 ', '1.2345.6789']) {
    assert.deepEqual(buscarRepetidos({ nombre: 'Otra Persona', cedula: c }, [maria, pedro]), [maria], c)
  }
})

test('dos cédulas vacías no son "la misma cédula": un paciente sin cédula no avisa contra todos los que tampoco la tienen', () => {
  assert.deepEqual(buscarRepetidos({ nombre: 'Juan Solo', cedula: '' }, [pedro, { id: '3', nombre: 'Ana', cedula: '' }]), [])
  assert.deepEqual(buscarRepetidos({ nombre: 'Juan Solo', cedula: '  - ' }, [pedro]), [])
})

test('un nombre parecido pero distinto no avisa (no es el mismo paciente)', () => {
  assert.deepEqual(buscarRepetidos({ nombre: 'María José Núñez Mora', cedula: null }, [maria]), [])
  assert.deepEqual(buscarRepetidos({ nombre: 'María Núñez', cedula: null }, [maria]), [])
})

test('si coinciden nombre y cédula con el mismo paciente, sale una sola vez; con dos pacientes distintos, salen los dos', () => {
  const otro = { id: '4', nombre: 'Otro Nombre', cedula: '123456789' }
  assert.deepEqual(buscarRepetidos({ nombre: 'maria jose nunez', cedula: '1-2345-6789' }, [maria]), [maria])
  assert.deepEqual(buscarRepetidos({ nombre: 'maria jose nunez', cedula: '1-2345-6789' }, [maria, otro]), [maria, otro])
})

test('un nombre vacío no avisa contra nadie', () => {
  assert.deepEqual(buscarRepetidos({ nombre: '   ', cedula: null }, [{ id: '5', nombre: ' ', cedula: null }]), [])
})

test('las formas comparables', () => {
  assert.equal(nombreComparable('  Ñandú   PÉREZ '), 'nandu perez')
  assert.equal(cedulaComparable(null), '')
  assert.equal(cedulaComparable('1-0234 0567'), '102340567')
})

test('con 50 homónimos el aviso muestra 5 y dice cuántos más hay, porque si no el botón Crear queda a miles de píxeles', () => {
  const muchos = Array.from({ length: 50 }, (_, i) => ({ id: String(i), nombre: 'Ana Mora', cedula: null }))
  const { ver, mas } = repetidosVisibles(muchos)
  assert.equal(ver.length, 5)
  assert.equal(mas, 45)
  assert.deepEqual(repetidosVisibles(muchos.slice(0, 3)), { ver: muchos.slice(0, 3), mas: 0 })
})

test('6 homónimos con el de la misma cédula en el último lugar: ese sale entre los 5 visibles, porque es el repetido real', () => {
  const lista = Array.from({ length: 6 }, (_, i) => ({ id: String(i), nombre: 'Ana Mora', cedula: i === 5 ? '1-2345-6789' : null }))
  const { ver, mas } = repetidosVisibles(lista, '1.2345.6789')
  assert.equal(ver.length, 5)
  assert.equal(mas, 1)
  assert.equal(ver[0].id, '5')
})
