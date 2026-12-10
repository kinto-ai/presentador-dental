// Quién recibe el presupuesto (Bloque 1). Por qué importa: si el paciente es menor, el envío y la firma van al encargado
// (spec §9, "Menores de edad"); mandarle el plan al menor, o un correo vacío a nadie, es el error que esta prueba evita.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { destinatario, edadEnAnios, coincide, revisarTelefono } from './pacientes.ts'

const paciente = { nombre: 'Valeria Prueba Rojas', correo: 'valeria@ejemplo.test', telefono: '8888-0000', encargado_nombre: null, encargado_correo: null, encargado_telefono: null, cedula: '1-2345-6789' }

test('sin encargado, el destinatario es el paciente', () => {
  assert.deepEqual(destinatario(paciente), { nombre: 'Valeria Prueba Rojas', correo: 'valeria@ejemplo.test', telefono: '8888-0000' })
})

test('con encargado, el destinatario es el encargado y no el menor', () => {
  const d = destinatario({ ...paciente, encargado_nombre: 'Laura Rojas', encargado_correo: 'laura@ejemplo.test', encargado_telefono: '7777-0000' })
  assert.deepEqual(d, { nombre: 'Laura Rojas', correo: 'laura@ejemplo.test', telefono: '7777-0000' })
})

test('un correo vacío o con solo espacios devuelve null (para que "Enviar por correo" se deshabilite)', () => {
  assert.equal(destinatario({ ...paciente, correo: '' }).correo, null)
  assert.equal(destinatario({ ...paciente, correo: '   ' }).correo, null)
  assert.equal(destinatario({ ...paciente, correo: null }).correo, null)
  assert.equal(destinatario({ ...paciente, encargado_nombre: 'Laura Rojas', encargado_correo: '' }).correo, null)
})

test('si hay encargado pero sin correo, no se cae al correo del menor', () => {
  const d = destinatario({ ...paciente, encargado_nombre: 'Laura Rojas', encargado_correo: null })
  assert.equal(d.correo, null)
})

test('un encargado con solo espacios en el nombre no cuenta como encargado', () => {
  assert.equal(destinatario({ ...paciente, encargado_nombre: '   ' }).nombre, 'Valeria Prueba Rojas')
})

test('la edad cuenta los años cumplidos (el consentimiento cambia a los 18)', () => {
  const hoy = new Date(2026, 10, 2)
  assert.equal(edadEnAnios('2011-11-02', hoy), 15)
  assert.equal(edadEnAnios('2011-11-03', hoy), 14)
  assert.equal(edadEnAnios(null, hoy), null)
})

test('el buscador ignora tildes y mayúsculas y encuentra por cédula sin guiones', () => {
  const p = { ...paciente, nombre: 'María José Núñez' }
  assert.ok(coincide(p, 'maria jose'))
  assert.ok(coincide(p, 'NUNEZ'))
  assert.ok(coincide(p, '123456789'))
  assert.ok(coincide(p, '1-2345'))
  assert.ok(!coincide(p, 'pedro'))
  assert.ok(coincide(p, ''))
})

test('el buscador también encuentra por correo: es lo que la asistente tiene a mano cuando el paciente escribe', () => {
  const p = { ...paciente, nombre: 'María José Núñez', correo: 'Majo.Nunez@ejemplo.cr' }
  assert.ok(coincide(p, 'majo.nunez@'))
  assert.ok(coincide(p, 'ejemplo.cr'))
  assert.ok(!coincide({ ...p, correo: null }, 'ejemplo.cr'))
})

test('una búsqueda con letras es por nombre aunque lleve un dígito: "ana 1" no encuentra a todos los de cédula que traen un 1', () => {
  const pedro = { ...paciente, nombre: 'Pedro Gómez', cedula: '1-2345-6789' }
  assert.ok(!coincide(pedro, 'ana 1'))
  assert.ok(!coincide(pedro, 'a1'))
  assert.ok(coincide({ ...paciente, nombre: 'Ana 1 Mora', cedula: null }, 'ana 1'))
  assert.ok(coincide(pedro, '2345-6789'), 'una cédula con guiones sigue funcionando')
  assert.ok(coincide(pedro, '1 2345'), 'y con espacios')
})

test('revisarTelefono: un teléfono con letras o incompleto avisa; vacío y números de otros países sirven (WhatsApp necesita un número completo)', () => {
  assert.equal(revisarTelefono('abc'), 'Escriba el teléfono solo con números.')
  assert.equal(revisarTelefono('8765-4321'), null)
  assert.equal(revisarTelefono('+1 305 555 0100'), null)
  assert.equal(revisarTelefono('8765'), 'El teléfono parece incompleto: 8 dígitos para Costa Rica, o + y el código del país.')
  assert.equal(revisarTelefono(''), null, 'el teléfono es opcional')
})

// ---- Paridad con el sistema de referencia (bloques C y E) ----
import { aBorrador, hayCambios, revisarBorrador, cambiosParaGuardar, crearEspera, ESPERA_BUSQUEDA_MS, ordenarPorNombre, CAMPOS_FICHA } from './pacientes.ts'
import { mock } from 'node:test'

const guardado = aBorrador({ ...Object.fromEntries(CAMPOS_FICHA.map((c) => [c, null])), nombre: 'Ana Mora', correo: 'ana@ejemplo.cr' })

test('regla: solo el nombre es obligatorio; una ficha con todo lo demás vacío se puede guardar (no se exige correo, teléfono ni cédula)', () => {
  assert.deepEqual(revisarBorrador(guardado), {})
  assert.deepEqual(Object.keys(revisarBorrador({ ...guardado, nombre: '   ' })), ['nombre'])
})

test('regla: Guardar está siempre activo y el error sale al tocarlo, junto al campo (el nombre vacío devuelve el error de ese campo)', () => {
  assert.match(revisarBorrador({ ...guardado, nombre: '' }).nombre, /nombre/i)
})

test('nuestro extra sobre §10 (el sistema de referencia no valida formato): un correo o teléfono escrito a medias se avisa, pero vacío nunca bloquea', () => {
  assert.ok(revisarBorrador({ ...guardado, correo: 'ana@' }).correo)
  assert.ok(revisarBorrador({ ...guardado, telefono: '12' }).telefono)
  assert.deepEqual(revisarBorrador({ ...guardado, correo: '', telefono: '', encargado_correo: '' }), {})
})

test('cambios sin guardar: igual a lo guardado (aunque con espacios al borde) no cuenta, para no preguntar por nada al salir', () => {
  assert.equal(hayCambios(guardado, guardado), false)
  assert.equal(hayCambios(guardado, { ...guardado, nombre: ' Ana Mora ' }), false)
  assert.equal(hayCambios(guardado, { ...guardado, notas: 'llamar el lunes' }), true)
})

test('al guardar se envían solo los campos que cambiaron y vacío es null: no se pisa lo que otra persona editó en otros campos', () => {
  assert.deepEqual(cambiosParaGuardar(guardado, { ...guardado, notas: ' hola ', correo: '' }), { notas: 'hola', correo: null })
  assert.deepEqual(cambiosParaGuardar(guardado, guardado), {})
})

test('regla / §10: el buscador espera 400 ms y solo corre la última escritura (no una consulta por tecla)', () => {
  assert.equal(ESPERA_BUSQUEDA_MS, 400)
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const visto = []
    const e = crearEspera(ESPERA_BUSQUEDA_MS)
    e.programar(() => visto.push('a')); mock.timers.tick(300)
    e.programar(() => visto.push('ab')); mock.timers.tick(399)
    assert.deepEqual(visto, [])
    mock.timers.tick(1)
    assert.deepEqual(visto, ['ab'])
    e.programar(() => visto.push('x')); e.cancelar(); mock.timers.tick(1000)
    assert.deepEqual(visto, ['ab'], 'cancelar (al cerrar la pantalla) evita actualizar algo que ya no existe')
  } finally { mock.timers.reset() }
})

test('regla: búsqueda "contiene" por correo; el sistema de referencia nunca encuentra un correo con mayúsculas (defecto), aquí sí', () => {
  assert.ok(coincide({ nombre: 'Ana', cedula: null, correo: 'Ana.Mora@Ejemplo.CR' }, 'ana.mora@ejemplo'))
  assert.ok(coincide({ nombre: 'Ana Mora', cedula: null }, 'a mo'), 'contiene, no prefijo')
})

test('regla: la lista va por nombre ascendente sin importar mayúsculas ni tildes', () => {
  const l = [{ nombre: 'zoe' }, { nombre: 'Álvaro' }, { nombre: 'beatriz' }, { nombre: 'Ana' }]
  assert.deepEqual(ordenarPorNombre(l).map((p) => p.nombre), ['Álvaro', 'Ana', 'beatriz', 'zoe'])
})

// ---- Revisión: lista viva, botones y avisos ----
import { mezclarPaciente, guardarDesactivado, AVISO_PACIENTE_ACTUALIZADO, crearDesactivado, faltaParaCrear, primerCampoConError, mensajeFalloGuardado, avisoActualizado } from './pacientes.ts'

const lista = [{ id: '1', nombre: 'Ana', archivado_en: null, consentimiento_firmado_en: null }, { id: '2', nombre: 'Zoe', archivado_en: null, consentimiento_firmado_en: null }]

test('regla ("al crear se agrega a la lista, queda abierto y seleccionado"): un paciente nuevo entra a la lista ya ordenada, porque la lista no se vuelve a cargar', () => {
  const nuevo = { id: '3', nombre: 'Marta', archivado_en: null, consentimiento_firmado_en: null }
  assert.deepEqual(mezclarPaciente(lista, '3', {}, nuevo).map((p) => p.id), ['1', '3', '2'])
})

test('regla ("actualizar deja el panel abierto"): lo guardado en la ficha se refleja en la lista (nombre reordena, archivar y consentimiento cambian la fila)', () => {
  assert.deepEqual(mezclarPaciente(lista, '1', { nombre: 'Zzz' }).map((p) => p.id), ['2', '1'])
  assert.ok(mezclarPaciente(lista, '2', { archivado_en: '2026-11-17' })[1].archivado_en)
  assert.ok(mezclarPaciente(lista, '1', { consentimiento_firmado_en: '2026-11-17' })[0].consentimiento_firmado_en)
  assert.equal(mezclarPaciente(lista, '9', { nombre: 'x' }), lista, 'un id que no está en la lista no cambia nada')
  assert.equal(lista[0].nombre, 'Ana', 'no muta la lista recibida')
})

test('eliminar: el paciente eliminado en la ficha sale de la lista al momento, porque la lista no se vuelve a cargar', () => {
  assert.deepEqual(mezclarPaciente(lista, '1', { borrado_en: '2026-11-18' }).map((p) => p.id), ['2'])
  assert.equal(lista.length, 2, 'no muta la lista recibida')
})

test('regla: Guardar de un paciente existente está activo con y sin cambios; solo se apaga mientras guarda (para no guardar dos veces)', () => {
  assert.equal(guardarDesactivado({ guardando: false }), false)
  assert.equal(guardarDesactivado({ guardando: true }), true)
  assert.equal(AVISO_PACIENTE_ACTUALIZADO, 'Paciente actualizado')
})

test('revisión (tercera pasada, "Paciente nuevo"): Guardar está gris hasta escribir el nombre y se dice qué falta (accesibilidad)', () => {
  assert.equal(crearDesactivado({ nombre: '', creando: false }), true)
  assert.equal(crearDesactivado({ nombre: '   ', creando: false }), true)
  assert.equal(crearDesactivado({ nombre: 'Ana', creando: false }), false)
  assert.equal(crearDesactivado({ nombre: 'Ana', creando: true }), true)
  assert.equal(faltaParaCrear(' '), 'Falta: el nombre')
  assert.equal(faltaParaCrear('Ana'), null)
})

test('el foco tras Guardar va al primer error en el orden de la pantalla, no en el orden en que se revisó (el correo está antes que el teléfono del encargado)', () => {
  assert.equal(primerCampoConError(revisarBorrador({ ...guardado, encargado_telefono: '12', correo: 'x@' })), 'correo')
  assert.equal(primerCampoConError({}), undefined)
})

test('un guardado que falla con la ficha cerrada nombra al paciente: si no, parece del que está abierto', () => {
  assert.match(mensajeFalloGuardado('Ana Mora', false), /guardar a Ana Mora/)
  assert.doesNotMatch(mensajeFalloGuardado('Ana Mora', true), /Ana/)
  assert.equal(avisoActualizado('Ana Mora', true), 'Paciente actualizado')
  assert.match(avisoActualizado('Ana Mora', false), /Ana Mora/)
})
