// Ayudas compartidas por las pruebas contra el Supabase LOCAL (Docker). No es una prueba: no termina en .check.mjs.
// Escribe datos, así que se niega a correr contra cualquier dirección que no sea local.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('..', import.meta.url))
const CONTENEDOR = 'supabase_db_presentador_dental'

// Datos de la semilla local (supabase/seed.sql)
export const CLINICA_A = 'a0000000-0000-4000-8000-000000000001'
export const DOCTOR_A = 'd0000000-0000-4000-8000-0000000000d1'
export const ASISTENTE_A = 'd0000000-0000-4000-8000-0000000000a1'
export const CLAVE_SEMILLA = 'prueba-local-2026'

let ESTADO
try {
  ESTADO = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { cwd: APP, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
} catch {
  console.error('No se pudo leer `supabase status`. ¿Está encendido el Supabase local? (cd app && supabase start)')
  process.exit(1)
}
export const API = ESTADO.API_URL
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API)) {
  console.error(`Esta prueba escribe datos y solo corre contra el Supabase local; la dirección es ${API}`)
  process.exit(1)
}
export const ANON = ESTADO.ANON_KEY
export const SERVICIO = ESTADO.SERVICE_ROLE_KEY

/** SQL como superusuario (sin RLS). Devuelve el texto de psql. */
export const sql = (q) => execFileSync('docker', ['exec', '-i', CONTENEDOR, 'psql', '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
export const lit = (v) => `'${String(v).replace(/'/g, "''")}'`

/** Llamada a la API REST como el usuario del token (o sin sesión). */
export async function api(metodo, ruta, { token = ANON, cuerpo, prefer = 'return=representation' } = {}) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const texto = await r.text()
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null }
}
/** Lo que se devolvió son filas (y cuántas); un error o una respuesta vacía cuentan 0. */
export const filasDe = (r) => (Array.isArray(r.cuerpo) ? r.cuerpo : [])

export async function entrar(correo, clave) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: correo, password: clave }) })
  const j = await r.json()
  assert.ok(j.access_token, `no se pudo entrar como ${correo}: ${j.msg ?? j.error_description ?? r.status}`)
  return j.access_token
}

/** Un usuario nuevo (API de administración) sumado a una clínica con ese rol; devuelve su id y su token. */
export async function sumarUsuario(clinicaId, rol) {
  const correo = `prueba-${randomBytes(4).toString('hex')}@ejemplo.test`
  const clave = randomBytes(12).toString('hex')
  const r = await fetch(`${API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ email: correo, password: clave, email_confirm: true }) })
  const usuario = await r.json()
  assert.ok(usuario.id, `no se creó el usuario de prueba: ${JSON.stringify(usuario)}`)
  sql(`insert into public.miembros (user_id, clinica_id, rol, nombre) values (${lit(usuario.id)}, ${lit(clinicaId)}, ${lit(rol)}, 'Usuario de prueba')`)
  return { userId: usuario.id, token: await entrar(correo, clave) }
}

/** Una cuenta de Auth ya confirmada y con contraseña pero SIN clínica (el caso de quien acaba de aceptar una invitación). Devuelve su id, correo, clave y un token. */
export async function cuentaSinClinica() {
  const correo = `prueba-${randomBytes(4).toString('hex')}@ejemplo.test`
  const clave = randomBytes(12).toString('hex')
  const r = await fetch(`${API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ email: correo, password: clave, email_confirm: true }) })
  const usuario = await r.json()
  assert.ok(usuario.id, `no se creó la cuenta de prueba: ${JSON.stringify(usuario)}`)
  return { userId: usuario.id, correo, clave, token: await entrar(correo, clave) }
}

/** Una clínica nueva con un usuario propio (rol doctor por defecto). */
export async function nuevaClinica(rol = 'doctor') {
  const clinicaId = randomUUID()
  sql(`insert into public.clinicas (id, nombre) values (${lit(clinicaId)}, ${lit(`Clínica de prueba ${clinicaId.slice(0, 8)}`)})`)
  return { clinicaId, ...(await sumarUsuario(clinicaId, rol)) }
}


/** Lo que lleva un plan al pasar a enviado (la base lo exige): el número reservado para él, un enlace nuevo y la ruta de su PDF. El plan debe estar aprobado. */
export async function camposDeEnvio(token, planId, clinicaId = CLINICA_A) {
  const r = await api('POST', '/rest/v1/rpc/reservar_numero', { token, cuerpo: { plan: planId } })
  assert.equal(typeof r.cuerpo, 'string', `no se pudo reservar el número: ${JSON.stringify(r.cuerpo)}`)
  return { numero: r.cuerpo, token: randomBytes(32).toString('base64url'), pdf_path: `${clinicaId}/presupuestos/${planId}/v1.pdf` }
}
