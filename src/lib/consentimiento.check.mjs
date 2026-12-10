// Texto del consentimiento de datos que se imprime (Bloque 1, Ley 8968). Por qué importa: es un documento que el paciente
// firma; no puede salir con marcadores {{...}} sin llenar, con las notas internas para el Dr., ni con la versión equivocada.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { armarConsentimiento } from './consentimiento.ts'

const md = readFileSync(new URL('../contenido/consentimiento-datos.md', import.meta.url), 'utf8')
const clinica = { clinica_nombre: 'Clínica Dental Demo', clinica_direccion: 'San José, Cartago', clinica_telefonos: '2556-0000', clinica_correo: 'clinica@ejemplo.test' }
const paciente = { paciente_nombre: 'Mateo Prueba Solís', paciente_cedula: '1-1111-2222', fecha: '2 de noviembre de 2026' }

test('la versión del paciente llena todos los marcadores y deja sus datos', () => {
  const t = armarConsentimiento(md, { ...clinica, ...paciente }, false)
  assert.ok(!/\{\{/.test(t), 'quedó un marcador sin llenar')
  assert.match(t, /Clínica Dental Demo/)
  assert.match(t, /Mateo Prueba Solís/)
  assert.match(t, /2 de noviembre de 2026/)
  assert.match(t, /## 7\. Su autorización/)
})

test('no se imprimen las notas internas para el Dr., pero sí el aviso de borrador (todavía no está revisado)', () => {
  const t = armarConsentimiento(md, { ...clinica, ...paciente }, false)
  assert.ok(!/Notas para el Dr/.test(t))
  assert.match(t, /BORRADOR, FALTA REVISIÓN DEL DR\./)
})

test('la versión del encargado trae al encargado, los apartados 1 a 6 y no la autorización del propio paciente', () => {
  const t = armarConsentimiento(md, { ...clinica, ...paciente, encargado_nombre: 'Laura Rojas', encargado_cedula: '2-3333-4444' }, true)
  assert.ok(!/\{\{/.test(t))
  assert.match(t, /Laura Rojas/)
  assert.match(t, /## 6\. Cuánto tiempo los conservamos/)
  assert.ok(!/## 7\. Su autorización/.test(t))
  assert.match(t, /Persona encargada/)
  assert.ok(!/Versión para el encargado/.test(t))
  assert.equal((t.match(/^Fecha:/gm) ?? []).length, 2, 'la fecha sale una vez en los datos del encargado y una en la firma, sin repetirse arriba')
})

test('un dato que falta se ve como una línea en blanco para llenar a mano, no como "undefined" ni vacío', () => {
  const t = armarConsentimiento(md, { clinica_nombre: 'Clínica X', paciente_nombre: 'Ana', fecha: '2 de noviembre de 2026' }, false)
  assert.ok(!/undefined|null/.test(t))
  assert.match(t, /Teléfonos: _{4,}/)
})
