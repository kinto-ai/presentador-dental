// Un plan guardado con perfil "recto" (antes de la migración 0036) no debe imprimir "Perfil undefined" ni "Perfil recto": Normal no es un hallazgo.
// Por qué importa: entre subir la app y correr la migración, el documento que recibe el paciente no puede salir con una línea rota.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

let vite, armar
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
})
after(async () => { await vite?.close() })

test('un perfil "recto" viejo se trata como Normal: no sale en el documento (y uno cóncavo sí)', () => {
  const base = { clase: null, problemas: [], atm: [], observaciones: null }
  assert.deepEqual(armar.hallazgosDeOrtodoncia({ ...base, perfil: 'recto', cara_inferior: 'normal' }, []), [])
  assert.deepEqual(armar.hallazgosDeOrtodoncia({ ...base, perfil: 'concavo' }, []).map((h) => h.titulo), ['Perfil cóncavo'])
})
