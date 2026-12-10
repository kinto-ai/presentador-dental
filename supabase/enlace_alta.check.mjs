#!/usr/bin/env node
// Script scripts/enlace-alta.mjs (Bloque G). Por qué importa: lo corre el administrador cuando necesita un enlace, y el enlace deja crear una clínica con acceso a datos de salud.
// Tiene que (1) negarse a tocar la nube si nadie escribió --nube, (2) guardar solo el hash del código, y (3) generar un código que la función alta-clinica reconozca.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { API, SERVICIO, sql, lit } from './lib-prueba.mjs'
import { servir } from './functions/_shared/lib-funciones.mjs'

const SCRIPT = fileURLToPath(new URL('../scripts/enlace-alta.mjs', import.meta.url))
const correr = (args, env = {}) => spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } })
const altasConNombre = (n) => Number(sql(`select count(*) from public.altas where nombre_sugerido = ${lit(n)}`))

describe('enlace-alta.mjs', () => {
  let fn
  before(async () => { fn = await servir('alta-clinica', { APP_URL: 'http://127.0.0.1:5181' }) })
  after(() => fn?.parar())

  it('contra el Supabase local crea un enlace de un solo uso que vence a los 7 días y guarda solo el hash del código; la función lo reconoce', async () => {
    const nombre = `REA Script ${Date.now()}`
    const r = correr([nombre])
    assert.equal(r.status, 0, r.stderr)
    const enlace = r.stdout.trim()
    const codigo = enlace.match(/^http:\/\/127\.0\.0\.1:5181\/alta\/([A-Za-z0-9_-]{43})$/)?.[1]
    assert.ok(codigo, `forma del enlace: ${enlace}`)
    assert.equal(sql(`select vence_en - creado_en || '|' || (usado_en is null)::text || '|' || (token_hash = ${lit(createHash('sha256').update(codigo).digest('hex'))})::text from public.altas where nombre_sugerido = ${lit(nombre)}`), '7 days|true|true')
    assert.equal(sql(`select count(*) from public.altas a where a::text like ${lit(`%${codigo}%`)}`), '0', 'el código no está en la tabla')
    assert.deepEqual(await (await fetch(`${fn.url}?t=${codigo}`)).json(), { estado: 'ok', nombre })
  })

  it('--app-url cambia a dónde lleva el enlace (sin tocar la base)', () => {
    const r = correr([`REA Script url ${Date.now()}`, '--app-url', 'https://ejemplo.workers.dev/'])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout.trim(), /^https:\/\/ejemplo\.workers\.dev\/alta\/[A-Za-z0-9_-]{43}$/)
  })

  it('se niega a correr contra la nube si no se escribe --nube: sale con error, dice cómo, y no crea nada', () => {
    const nombre = `REA Nube ${Date.now()}`
    const r = correr([nombre], { SUPABASE_URL: 'https://abcdefghij.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'llave-falsa' })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /NUBE.*--nube/)
    assert.equal(r.stdout, '')
    assert.equal(altasConNombre(nombre), 0)
  })

  it('--nube con una dirección local también se niega (no es lo que se pidió), y un nombre vacío o con HTML no genera nada', () => {
    const nombre = `REA Contradiccion ${Date.now()}`
    const r = correr([nombre, '--nube'], { SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: SERVICIO })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /--nube/)
    assert.equal(altasConNombre(nombre), 0)
    for (const malo of [[], ['   '], ['<b>x</b>'], ['x'.repeat(121)]]) assert.notEqual(correr(malo).status, 0, JSON.stringify(malo))
  })
})
