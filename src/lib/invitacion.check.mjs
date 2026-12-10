// Llegada desde el enlace de invitación (Bloque D). Por qué importa: quien abre el enlace entra ya con sesión pero SIN contraseña; si la app no lo
// reconoce y lo deja pasar directo, esa persona no podría volver a ingresar nunca (no hay forma de recuperar contraseña). Y un enlace vencido tiene
// que explicarse, no mostrar un ingreso mudo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { llegadaPorEnlace, claveValida, enlaceConToken } from './invitacion.ts'

test('el enlace de invitación con sesión se reconoce; sin sesión o de otro tipo no', () => {
  assert.equal(llegadaPorEnlace('#access_token=abc&expires_in=3600&refresh_token=x&token_type=bearer&type=invite'), 'invitacion')
  assert.equal(llegadaPorEnlace('#type=invite'), null, 'sin sesión no hay nada que completar')
  assert.equal(llegadaPorEnlace('#access_token=abc&type=signup'), null)
  assert.equal(llegadaPorEnlace('#access_token=abc&type=magiclink'), null)
  assert.equal(llegadaPorEnlace('#/pacientes/123'), null, 'las rutas normales de la app no se confunden')
  assert.equal(llegadaPorEnlace(''), null)
})

test('el enlace de recuperar contraseña también pide elegir una (quien la olvidó entra con sesión pero sin saber la nueva)', () => {
  assert.equal(llegadaPorEnlace('#access_token=abc&expires_in=3600&refresh_token=x&token_type=bearer&type=recovery'), 'invitacion')
  assert.equal(llegadaPorEnlace('#type=recovery'), null, 'sin sesión no hay nada que completar')
})

test('un enlace vencido o ya usado se reconoce para explicarlo', () => {
  assert.equal(llegadaPorEnlace('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'), 'vencida')
  assert.equal(llegadaPorEnlace('#error=access_denied'), 'vencida')
})

test('el enlace nuevo del correo (?token_hash) se lee de la dirección: solo invitación o recuperación, y nunca de otra cosa (se verifica con "Continuar", no al cargar)', () => {
  assert.deepEqual(enlaceConToken('?token_hash=abc123&type=invite'), { tokenHash: 'abc123', tipo: 'invite' })
  assert.deepEqual(enlaceConToken('?type=recovery&token_hash=zz'), { tokenHash: 'zz', tipo: 'recovery' })
  assert.equal(enlaceConToken('?token_hash=abc&type=magiclink'), null, 'otros tipos no abren la pantalla de contraseña')
  assert.equal(enlaceConToken('?token_hash=&type=invite'), null)
  assert.equal(enlaceConToken('?type=invite'), null)
  assert.equal(enlaceConToken(''), null)
})

test('la contraseña propia pide 8 o más caracteres', () => {
  assert.equal(claveValida('1234567'), 'Use al menos 8 letras o números.')
  assert.equal(claveValida('12345678'), null)
})
