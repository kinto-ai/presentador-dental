#!/usr/bin/env node
// Prueba de punta a punta del envío contra un Supabase REAL o el local: crea un paciente inventado con un correo de prueba, un plan, lo aprueba (doctor),
// lo envía como lo hace la app (número, PDF de muestra, enlace) y llama a enviar-presupuesto. Imprime el enlace público y el asunto para buscar el correo.
//   Remoto (usuarios PRUEBA_ de ../.env):  node scripts/prueba-envio.mjs prueba+prueba@ejemplo.test
//   Local (usuarios de la semilla):         node scripts/prueba-envio.mjs --local ana@ejemplo.test
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { caso31 } from '../src/documento/datos-de-prueba.mjs'

const local = process.argv.includes('--local')
const correo = process.argv.filter((a) => !a.startsWith('--')).at(-1)
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo ?? '')) { console.error('Falta el correo de destino.'); process.exit(1) }

let url, anon, email, clave
if (local) {
  const L = await import('../supabase/lib-prueba.mjs')
  ;[url, anon, email, clave] = [L.API, L.ANON, 'doctor.prueba@ejemplo.test', L.CLAVE_SEMILLA]
} else {
  const env = Object.fromEntries(readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
  ;[url, anon, email, clave] = [env.VITE_SUPABASE_URL, env.VITE_SUPABASE_CLAVE_PUBLICA, env.PRUEBA_DOCTOR_CORREO, env.PRUEBA_DOCTOR_CLAVE]
}
if (!url || !anon || !email || !clave) { console.error('Faltan datos en ../.env (VITE_SUPABASE_URL, VITE_SUPABASE_CLAVE_PUBLICA, PRUEBA_DOCTOR_CORREO, PRUEBA_DOCTOR_CLAVE).'); process.exit(1) }

const sesion = await (await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ email, password: clave }) })).json()
if (!sesion.access_token) { console.error('No se pudo ingresar con el doctor de prueba.'); process.exit(1) }
const cabeceras = { apikey: anon, authorization: `Bearer ${sesion.access_token}`, 'content-type': 'application/json', prefer: 'return=representation' }
const rest = async (metodo, ruta, cuerpo) => {
  const r = await fetch(`${url}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) })
  const t = await r.text()
  if (!r.ok) { console.error(`${metodo} ${ruta} -> ${r.status} ${t.slice(0, 200)}`); process.exit(1) }
  return t ? JSON.parse(t) : null
}

const { clinica_id: clinicaId } = (await rest('GET', `/rest/v1/miembros?select=clinica_id&user_id=eq.${sesion.user.id}&borrado_en=is.null`))[0]
const trat = (await rest('GET', `/rest/v1/tratamientos?select=id,nombre&clinica_id=eq.${clinicaId}&borrado_en=is.null&limit=1`))[0]
const [pac] = await rest('POST', '/rest/v1/pacientes', { clinica_id: clinicaId, nombre: 'Paciente de Prueba Envío', cedula: '0-0000-0000', correo })
const [plan] = await rest('POST', '/rest/v1/planes', { clinica_id: clinicaId, paciente_id: pac.id, nombre: 'Prueba de envío' })
const [etapa] = await rest('POST', '/rest/v1/etapas', { clinica_id: clinicaId, plan_id: plan.id, orden: 1, nombre: 'Etapa 1' })
await rest('POST', '/rest/v1/items', { clinica_id: clinicaId, etapa_id: etapa.id, tratamiento_id: trat.id, nombre: trat.nombre, unidad: 'unidad', precio: 25000, cantidad: 1, orden: 1 })
const [aprobado] = await rest('PATCH', `/rest/v1/planes?id=eq.${plan.id}`, { estado: 'aprobado' })
const numero = await rest('POST', '/rest/v1/rpc/reservar_numero', { plan: plan.id })

const vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
let blob
try {
  const { sumarDias } = await vite.ssrLoadModule('/src/documento/armar.ts')
  const fecha = new Date() // como la app: el PDF se arma antes de marcar el envío, con la fecha de hoy
  const datosPlan = { ...caso31().plan, nombre: plan.nombre, numero, fecha, vencimiento: sumarDias(fecha, plan.vigencia_dias) }
  blob = await (await vite.ssrLoadModule('/src/documento/generar.ts')).generarPdf(caso31({ plan: datosPlan, paciente: { nombre: pac.nombre, cedula: pac.cedula } }))
} finally { await vite.close() }
const ruta = `${clinicaId}/presupuestos/${plan.id}/v1.pdf`
const subida = await fetch(`${url}/storage/v1/object/clinica-archivos/${ruta}`, { method: 'POST', headers: { apikey: anon, authorization: cabeceras.authorization, 'content-type': 'application/pdf' }, body: Buffer.from(await blob.arrayBuffer()) })
if (!subida.ok) { console.error(`No se subió el PDF: ${subida.status}`); process.exit(1) }
const token = randomBytes(32).toString('base64url')
const enviado = await rest('PATCH', `/rest/v1/planes?id=eq.${plan.id}&estado=eq.aprobado&contenido_version=eq.${aprobado.contenido_version}`, { estado: 'enviado', numero, token, pdf_path: ruta })
if (enviado.length !== 1) { console.error('El plan no pasó a enviado.'); process.exit(1) }

const asunto = `Su presupuesto de tratamiento N.º ${numero}, Prueba de envío`
const r = await fetch(`${process.env.URL_FUNCIONES ?? url}/functions/v1/enviar-presupuesto`, { method: 'POST', headers: { apikey: anon, authorization: cabeceras.authorization, 'content-type': 'application/json' }, body: JSON.stringify({ planId: plan.id, asunto, mensaje: 'Hola:\n\nEsta es una prueba del envío del presupuesto. No requiere ninguna acción.\n\nSaludos' }) })
console.log(`correo -> ${r.status} ${await r.text()}`)
console.log(`plan ${plan.id}, número ${numero}`)
console.log(`enlace público (ruta): /p/${token}`)
console.log(`asunto para buscar: ${asunto}`)
