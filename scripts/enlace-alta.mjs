#!/usr/bin/env node
// Genera un enlace de alta de un solo uso (vence a los 7 días) para una clínica nueva (Bloque G). Lo corre el administrador.
//   node scripts/enlace-alta.mjs "Nombre de la clínica"                 -> contra el Supabase LOCAL (el enlace apunta a http://127.0.0.1:5181)
//   node scripts/enlace-alta.mjs "Nombre de la clínica" --nube          -> contra el Supabase de la nube (el proyecto enlazado en supabase/.temp/project-ref)
//   --app-url <dirección>   a qué página lleva el enlace (por defecto, la local o la publicada)
// Por qué se niega a la nube sin --nube: el enlace deja crear una clínica con acceso a datos de salud; nadie debe generarlo en producción por descuido.
// En la nube pide la llave de servicio a la CLI de Supabase y no la muestra; también sirve SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
// En la base solo queda el hash del código: el enlace completo se muestra una vez, aquí, y no se puede recuperar.
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('..', import.meta.url))
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):/
const falla = (m) => { console.error(`Error: ${m}`); process.exit(1) }

const args = process.argv.slice(2)
const nube = args.includes('--nube')
const iUrl = args.indexOf('--app-url')
const urlApp = iUrl >= 0 ? args[iUrl + 1] : undefined
const nombre = args.filter((a, i) => !a.startsWith('--') && (iUrl < 0 || i !== iUrl + 1)).join(' ').trim()
if (!nombre || nombre.length > 120 || /[\u0000-\u001f\u007f<>]/.test(nombre)) falla('Falta el nombre de la clínica (hasta 120 letras, sin < ni >). Uso: node scripts/enlace-alta.mjs "Nombre de la clínica" [--nube]')
if (iUrl >= 0 && !/^https?:\/\/[^\s/]+\/?$/.test(urlApp ?? '')) falla('--app-url debe ser una dirección como https://ejemplo.workers.dev')

const salida = (cmd, a) => execFileSync(cmd, a, { cwd: APP, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
let url = process.env.SUPABASE_URL
if (!url) {
  if (nube) url = `https://${readFileSync(`${APP}supabase/.temp/project-ref`, 'utf8').trim()}.supabase.co`
  else { try { url = JSON.parse(salida('supabase', ['status', '-o', 'json'])).API_URL } catch { falla('No se pudo leer `supabase status`. ¿Está encendido el Supabase local? (cd app && supabase start)') } }
}
url = url.replace(/\/+$/, '')
if (!LOCAL.test(url) && !nube) falla(`La dirección ${url} no es local: este enlace crearía una clínica en la NUBE. Si es lo que quiere, agregue --nube.`)
if (LOCAL.test(url) && nube) falla('Pidió --nube pero la dirección es local. Quite --nube o la variable SUPABASE_URL.')

let llave = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!llave) {
  try {
    llave = nube
      ? JSON.parse(salida('supabase', ['projects', 'api-keys', '--project-ref', url.match(/^https:\/\/([a-z0-9]+)\./)[1], '-o', 'json'])).find((k) => k.name === 'service_role').api_key
      : JSON.parse(salida('supabase', ['status', '-o', 'json'])).SERVICE_ROLE_KEY
  } catch { falla('No se pudo obtener la llave de servicio.') }
}

const codigo = randomBytes(32).toString('base64url') // 43 caracteres, igual que el código del enlace del paciente
const hash = createHash('sha256').update(codigo).digest('hex')
const r = await fetch(`${url}/rest/v1/altas`, {
  method: 'POST',
  headers: { apikey: llave, authorization: `Bearer ${llave}`, 'content-type': 'application/json', prefer: 'return=representation' },
  body: JSON.stringify({ token_hash: hash, nombre_sugerido: nombre }),
})
if (!r.ok) falla(`No se pudo crear el enlace (${r.status}). ¿Está aplicada la migración 0025?`)
const [fila] = await r.json()

const base = (urlApp ?? (nube ? 'https://su-dominio.com' : 'http://127.0.0.1:5181')).replace(/\/+$/, '')
console.log(`${base}/alta/${codigo}`)
console.error(`Clínica: ${nombre}. Un solo uso; vence el ${new Date(fila.vence_en).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' })}.`)
