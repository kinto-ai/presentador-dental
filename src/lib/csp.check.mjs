// La política de seguridad que Cloudflare aplica a la app publicada (public/_headers). Vite no la aplica, así que en desarrollo nadie ve si está mal.
// Por qué importa: el 3-nov la versión anterior bloqueaba el WebAssembly del generador de PDF y los iframes del documento; la app publicada no habría podido
// mostrar, formalizar ni enviar ningún presupuesto (comprobado con `wrangler dev` y Chromium).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const linea = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8').split('\n').find((l) => l.trim().startsWith('Content-Security-Policy'))
const directiva = (nombre) => linea.split(':').slice(1).join(':').split(';').map((d) => d.trim()).find((d) => d.startsWith(`${nombre} `))?.split(/\s+/).slice(1) ?? []

test('script-src deja compilar WebAssembly (yoga-layout de @react-pdf) pero no permite eval de texto', () => {
  assert.ok(directiva('script-src').includes("'wasm-unsafe-eval'"))
  assert.ok(!directiva('script-src').includes("'unsafe-eval'"))
})
test('connect-src deja cargar el módulo data: de WebAssembly y hablar con Supabase', () => {
  assert.ok(directiva('connect-src').includes('data:'))
  assert.ok(directiva('connect-src').includes('https://*.supabase.co'))
})
test('frame-src deja mostrar la vista previa (blob:) y el PDF firmado de Supabase; nadie puede enmarcar la app', () => {
  assert.ok(directiva('frame-src').includes('blob:'))
  assert.ok(directiva('frame-src').includes('https://*.supabase.co'))
  assert.deepEqual(directiva('frame-ancestors'), ["'none'"])
})
