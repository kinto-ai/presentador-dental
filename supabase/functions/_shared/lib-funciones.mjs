// Ayuda de las pruebas de Edge Functions: levanta una función con Deno contra el Supabase LOCAL y devuelve su dirección. No es una prueba (no termina en .check.mjs).
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { API, ANON, SERVICIO } from '../../lib-prueba.mjs'

try { execFileSync('deno', ['--version'], { stdio: 'ignore' }) } catch { console.error('Falta Deno (brew install deno): las pruebas de las funciones corren la función de verdad.'); process.exit(1) }

const libre = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })

/** Corre `supabase/functions/<nombre>/index.ts` en un puerto libre, con las variables que le da Supabase en la nube (y las extra). */
export async function servir(nombre, extra = {}) {
  const puerto = await libre()
  const archivo = fileURLToPath(new URL(`../${nombre}/index.ts`, import.meta.url))
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${puerto}`, SUPABASE_URL: API, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICIO, ...extra }
  const proceso = spawn('deno', ['run', '--allow-net', '--allow-env', '--allow-read', '--no-prompt', archivo], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let salida = ''
  proceso.stdout.on('data', (d) => (salida += d))
  proceso.stderr.on('data', (d) => (salida += d))
  await new Promise((ok, mal) => {
    const reloj = setTimeout(() => mal(new Error(`la función ${nombre} no arrancó en 90 s:\n${salida}`)), 90_000)
    const mirar = setInterval(() => {
      if (/Listening on/.test(salida)) { clearTimeout(reloj); clearInterval(mirar); ok() }
    }, 100)
    proceso.on('exit', (c) => { clearTimeout(reloj); clearInterval(mirar); mal(new Error(`la función ${nombre} se cerró (${c}):\n${salida}`)) })
  })
  return { url: `http://127.0.0.1:${puerto}`, parar: () => proceso.kill('SIGKILL'), salida: () => salida }
}
