// Genera los PDF de muestra con dentaduras y rueda, y una imagen por página, para mirarlos a ojo.
//   node src/documento/muestras-dentaduras.mjs <carpeta-de-salida> [antes|nombre ...]
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'
import * as datos from './datos-de-prueba.mjs'

const casos = {
  'sin-diagnostico': datos.casoSinDiagnostico, 'solo-ortodoncia': datos.casoSoloOrtodoncia, 'renombrado-y-valores': datos.casoRenombradoYValores, opcionales: datos.casoOpcionales, 'sin-caras': datos.casoSinCaras,
  'portada-carta': () => datos.casoPortadaLarga('carta'), 'portada-a4': () => datos.casoPortadaLarga('a4'),
  'caries-brackets': datos.casoCariesBrackets, 'implante-corona-endodoncia': datos.casoImplanteCoronaEndodoncia, 'nino-dientes-de-leche': datos.casoNino, mixto: datos.casoMixto }
const salida = resolve(process.argv[2] ?? '.')
const pedidos = process.argv.slice(3).length > 0 ? process.argv.slice(3) : Object.keys(casos).filter((n) => ['caries-brackets', 'implante-corona-endodoncia', 'nino-dientes-de-leche'].includes(n))
mkdirSync(salida, { recursive: true })
const vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
try {
  const { generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts')
  for (const n of pedidos) {
    const ruta = resolve(salida, `${n}.pdf`)
    writeFileSync(ruta, Buffer.from(await (await generarPdf(casos[n]())).arrayBuffer()))
    try { execFileSync('pdftoppm', ['-png', '-r', '80', ruta, resolve(salida, n)]) } catch { console.log('Sin pdftoppm: solo el PDF.') }
    console.log(ruta)
  }
} finally { await vite.close() }
