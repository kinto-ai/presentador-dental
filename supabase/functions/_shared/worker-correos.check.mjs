// El cron del Worker (tanda 13), con fetch falso: nunca sale una llamada de verdad. Por qué importa: lleva el secreto compartido a la función que manda correos; solo puede ir a una
// dirección https, sin seguir redirecciones a otro sitio, y sin las variables no hace nada (ni rompe el Worker que sirve la app).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../../../worker/index.ts'

async function correr(env) {
  const llamadas = []
  const original = globalThis.fetch, err = console.error, log = console.log
  globalThis.fetch = async (url, init) => { llamadas.push({ url, init }); return new Response('{}', { status: 200 }) }
  console.error = () => {}; console.log = () => {}
  try { await worker.scheduled({}, env) } finally { globalThis.fetch = original; console.error = err; console.log = log }
  return llamadas
}

test('con las dos variables y una dirección https llama una vez, con el secreto en la cabecera, POST y sin seguir redirecciones', async () => {
  const [l] = await correr({ CORREOS_URL: 'https://abc.supabase.co/functions/v1/correos-clinica', CORREOS_SECRETO: 's-falso' })
  assert.equal(l.url, 'https://abc.supabase.co/functions/v1/correos-clinica')
  assert.equal(l.init.method, 'POST')
  assert.equal(l.init.headers['x-correos-secreto'], 's-falso')
  assert.equal(l.init.redirect, 'error')
})

test('sin una de las variables, o con una dirección que no es https, no llama a nadie: el secreto no sale', async () => {
  assert.equal((await correr({ CORREOS_SECRETO: 's' })).length, 0)
  assert.equal((await correr({ CORREOS_URL: 'https://x.test/f' })).length, 0)
  assert.equal((await correr({ CORREOS_URL: 'http://x.test/f', CORREOS_SECRETO: 's' })).length, 0)
  assert.equal((await correr({ CORREOS_URL: 'ftp://x.test/f', CORREOS_SECRETO: 's' })).length, 0)
})

test('si la llamada falla el cron no lanza (no tumba nada)', async () => {
  const original = globalThis.fetch, err = console.error
  globalThis.fetch = async () => { throw new TypeError('sin red') }; console.error = () => {}
  try { await worker.scheduled({}, { CORREOS_URL: 'https://x.test/f', CORREOS_SECRETO: 's' }) } finally { globalThis.fetch = original; console.error = err }
})

const assets = (tipo) => ({ fetch: async () => new Response('x', { status: 200, headers: { 'content-type': tipo } }) })
test('en el dominio: una ruta de la app sale tal cual, un archivo inexistente (la app responde HTML) da 404 y un archivo real sale', async () => {
  assert.equal((await worker.fetch(new Request('https://presentador.ejemplo.com/p/abc'), { ASSETS: assets('text/html') })).status, 200)
  assert.equal((await worker.fetch(new Request('https://presentador.ejemplo.com/assets/no-existe.js'), { ASSETS: assets('text/html') })).status, 404)
  assert.equal((await worker.fetch(new Request('https://presentador.ejemplo.com/assets/app.js'), { ASSETS: assets('text/javascript') })).status, 200)
})
