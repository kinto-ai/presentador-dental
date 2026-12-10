// La pantalla de contenido del documento (tanda 9): los cuatro pasos, los interruptores con nombre, la paleta y las casillas de fotos. Por qué importa: la asistente y el doctor
// la usan con teclado, con lector de pantalla y con el dedo; un interruptor sin nombre o sin estado no se puede usar sin ver la pantalla, y un sub-interruptor de precios visible con
// los precios apagados haría creer que se puede tocar algo que no tiene efecto. Se dibuja en el servidor (sin navegador) y se lee el HTML.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

let vite, Contenido, reporte
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  Contenido = (await vite.ssrLoadModule('/src/pages/plan/ContenidoDocumento.tsx')).ContenidoDocumento
  reporte = await vite.ssrLoadModule('/src/documento/reporte.ts')
})
after(async () => { await vite?.close() })

const acciones = Object.fromEntries(['onOpcion', 'onAnexo', 'onColor', 'onFormato', 'onTitulo', 'onFoto', 'onLeyenda', 'onQuitar'].map((k) => [k, () => {}]))
const html = (rep, extra = {}) => renderToStaticMarkup(createElement(Contenido, { rep, anexos: [{ id: 'a1', clave: 'garantias', titulo: 'Garantías', texto: 'x', elegido: true }], colorClinica: '#2AA9A6', montosEscritos: [], subiendo: null, acciones, ...extra }))
const base = () => ({ ...reporte.REPORTE_POR_DEFECTO, opciones: reporte.opcionesDe({}) })

test('cada interruptor es un role="switch" con su estado (aria-checked) y su nombre es el título, no la ayuda', () => {
  const h = html(base())
  const botones = [...h.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => m[0])
  assert.equal(botones.length, reporte.INTERRUPTORES.length, 'con los precios prendidos se ven los nueve')
  for (const b of botones) {
    assert.match(b, /aria-checked="true"/)
    const id = /aria-labelledby="([^"]+)"/.exec(b)?.[1]
    assert.ok(id, 'sin aria-labelledby')
    const titulo = new RegExp(`id="${id.replace(/:/g, ':')}"[^>]*>([^<]+)<`).exec(h)?.[1]
    assert.ok(reporte.INTERRUPTORES.some((i) => i.titulo === titulo), `el nombre «${titulo}» no es un título de interruptor`)
  }
})

test('con los precios apagados no se ven los tres sub-interruptores y se explica qué pasa; con uno apagado, el estado lo dice', () => {
  const rep = { ...base(), opciones: reporte.opcionesDe({ precios: false, rueda: false }) }
  const h = html(rep)
  assert.equal([...h.matchAll(/role="switch"/g)].length, 6)
  assert.ok(h.includes('sin ningún monto'))
  assert.match(h, /aria-checked="false"/)
  assert.ok(!h.includes('Total del plan') && !h.includes('Subtotal de cada etapa'))
})

test('si un anexo elegido trae montos escritos a mano y los precios están apagados, se avisa cuál', () => {
  const rep = { ...base(), opciones: reporte.opcionesDe({ precios: false }) }
  const h = html(rep, { montosEscritos: ['el anexo «Garantías»', 'la nota de «Corona»'] })
  assert.ok(h.includes('el anexo «Garantías», la nota de «Corona»') && h.includes('montos escritos a mano'))
  assert.ok(!html(rep).includes('montos escritos a mano'))
})

test('hay cuatro pasos con botón que dice si está abierto; la paleta tiene el color de la clínica, los 10 fijos y el color libre; el formato de fotos tiene sus cuatro opciones y "sin página"', () => {
  const h = html(base())
  assert.equal([...h.matchAll(/aria-expanded="(true|false)"/g)].length, 4)
  assert.equal([...h.matchAll(/aria-expanded="true"/g)].length, 1, 'solo el primer paso empieza abierto')
  assert.equal([...h.matchAll(/type="radio"[^>]*aria-label="/g)].length, 11, 'color de la clínica + 10')
  for (const c of reporte.PALETA) assert.ok(h.includes(`aria-label="${c.nombre}"`), c.nombre)
  assert.ok(h.includes('type="color"') && h.includes('Código del color'))
  assert.equal([...h.matchAll(/name="[^"]*f"/g)].length, 5, 'sin página + 4 formatos')
  assert.ok(h.includes('Sin página de fotos'))
})

test('con un formato elegido salen sus casillas con botón de subir y, si hay foto, su descripción y el botón de quitar', () => {
  const rep = { ...base(), fotos: { ...base().fotos, formato: 'diseno_sonrisa', casillas: [{ id: 'f0', ruta: 'c/p/0.jpg', dato: 'data:image/jpeg;base64,AA==', descripcion: 'Antes' }, null, null, null, null, null, null] } }
  const h = html(rep)
  for (const t of ['Retrato antes', 'Retrato con el diseño', 'Sonrisa antes', 'Sonrisa con el diseño']) assert.ok(h.includes(t), t)
  assert.equal([...h.matchAll(/>(Subir foto|Cambiar foto)</g)].length, 4)
  assert.equal([...h.matchAll(/>Quitar</g)].length, 1)
  assert.ok(h.includes('accept="image/jpeg,image/png,image/webp"'))
  assert.ok(h.includes('Descripción de la foto: Retrato antes'))
})
