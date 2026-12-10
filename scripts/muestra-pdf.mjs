#!/usr/bin/env node
// Arma el PDF de muestra (el caso real del 2-nov, o el plan largo con `--largo`) para mirarlo a ojo página por página.
//   node scripts/muestra-pdf.mjs <carpeta-de-salida> [--largo]   -> <carpeta>/muestra.pdf (o muestra-larga.pdf) y, si hay pdftoppm, una imagen por página.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import { caso31, plan12 } from '../src/documento/datos-de-prueba.mjs'

const salida = resolve(process.argv[2] ?? '.')
const largo = process.argv.includes('--largo')
mkdirSync(salida, { recursive: true })
const vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
try {
  const { generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts')
  const blob = await generarPdf(largo ? plan12() : caso31())
  const nombre = largo ? 'muestra-larga' : 'muestra'
  writeFileSync(resolve(salida, `${nombre}.pdf`), Buffer.from(await blob.arrayBuffer()))
  try { execFileSync('pdftoppm', ['-png', '-r', '80', resolve(salida, `${nombre}.pdf`), resolve(salida, nombre)]) } catch { console.log('Sin pdftoppm: solo el PDF.') }
  console.log(`${resolve(salida, nombre)}.pdf`)
} finally {
  await vite.close()
}
