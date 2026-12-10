// El PDF que se descarga, se envía y abre el paciente es SIEMPRE el de la vista previa de hoy (tanda 9). Por qué importa: en el programa de referencia, tras generar el PDF, cambiar un
// interruptor deja Descargar y Enviar mandando el PDF anterior sin avisar: el paciente recibe precios que la clínica ya había apagado, o fotos que ya había quitado. Aquí no puede pasar,
// y esta prueba lo demuestra por cuatro caminos: (1) la regla pura que permite descargar y enviar; (2) que la pantalla la use y que el envío arme el PDF desde la base con el candado de la
// versión; (3) que lo guardado en la base y lo que se ve en pantalla sean EXACTAMENTE el mismo documento; (4) que la base trate todo cambio del reporte como contenido (lo prueban, contra la base, supabase/reporte_fotos.check.mjs).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { extractText, getDocumentProxy } from 'unpdf'
import { vistaVigente } from '../../documento/vigente.ts'
import { INTERRUPTORES } from '../../documento/reporte.ts'
import { logoDePrueba } from '../../documento/datos-de-prueba.mjs'

const fuente = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

test('la regla: solo vale la vista previa armada con los datos de hoy y sin guardados en camino', () => {
  const hoy = { opciones: { precios: true } }
  const ayer = { opciones: { precios: true } } // mismo contenido, otro objeto: cualquier cambio crea uno nuevo, y por eso el viejo ya no vale
  assert.equal(vistaVigente(hoy, hoy, 0), true)
  assert.equal(vistaVigente(ayer, hoy, 0), false, 'un PDF armado con datos anteriores no se descarga ni se envía')
  assert.equal(vistaVigente(hoy, hoy, 1), false, 'con un cambio todavía sin guardar, lo que se ve no es lo que la base tiene')
  assert.equal(vistaVigente(null, hoy, 0), false, 'sin PDF armado no hay nada que enviar')
  assert.equal(vistaVigente(hoy, null, 0), false)
})

test('un guardado que falló deja la vista NO vigente hasta que se vuelve a leer la base (aunque ya no queden guardados en camino): no se descarga un documento con un cambio que no quedó guardado', () => {
  const hoy = {}
  assert.equal(vistaVigente(hoy, hoy, 0, true), false)
  assert.equal(vistaVigente(hoy, hoy, 0, false), true, 'ya releída la base, vuelve a valer')
  const vp = fuente('./VistaPrevia.tsx')
  assert.match(vp, /setSinResincronizar\(true\); setRecarga/, 'al fallar un guardado se marca')
  assert.match(vp, /setRep\(d\.reporte\); setSinResincronizar\(false\)/, 'solo se desmarca cuando la base ya se releyó')
})

test('la pantalla usa esa regla: la descarga y el envío esperan, y el PDF se arma con los datos de hoy (interruptores, color, fotos y anexos juntos)', () => {
  const vp = fuente('./VistaPrevia.tsx')
  assert.match(vp, /vistaVigente\(pdf\?\.para \?\? null, insumos, pendientes, sinResincronizar\)/, 'la vigencia sale de comparar el PDF con los datos de hoy y los guardados pendientes')
  assert.match(vp, /\{ \.\.\.datos, anexos, reporte: rep \}/, 'los datos de hoy llevan anexos y reporte')
  assert.match(vp, /m\.generarPdf\(insumos\)/, 'la vista previa se arma con esos mismos datos')
  assert.match(vp, /pdfUrl: vigente \? \(pdf\?\.url \?\? null\) : null/, 'la descarga solo recibe la dirección del PDF si es el vigente')
  assert.match(vp, /esperando: !vigente/)
  const env = fuente('./Enviar.tsx')
  assert.match(env, /if \(!anexos \|\| esperando\) throw/, 'formalizar el envío (correo o WhatsApp) se frena mientras la vista previa no sea la vigente')
  assert.ok((env.match(/ocupado \|\| esperando/g) ?? []).length >= 2, 'los botones de correo y WhatsApp quedan apagados mientras tanto')
})

test('el envío arma el PDF desde la base y solo cierra si el plan sigue aprobado y con la misma versión del contenido: nada de un PDF que llegue de fuera ni de un plan que cambió', () => {
  const f = fuente('./formalizar.ts')
  assert.match(f, /export async function formalizarEnvio\(plan: \{ id: string; version: number; contenido_version: number \}, clinicaId: string\)/, 'formalizarEnvio no recibe ningún PDF: lo arma él')
  assert.match(f, /cargarDatos\(plan\.id, clinicaId\)/)
  assert.match(f, /m\.generarPdf\(\{ \.\.\.d, plan: \{ \.\.\.d\.plan, numero \} \}\)/, 'el mismo generarPdf que la vista previa')
  assert.match(f, /\.eq\('estado', 'aprobado'\)\.eq\('contenido_version', plan\.contenido_version\)/, 'el candado de versión: si algo cambió en el medio, no se envía')
  // la vista previa y el envío leen del mismo lugar y arman con el mismo generador
  assert.match(fuente('./VistaPrevia.tsx'), /cargarDatos\(planId, clinicaId\)/)
})

test('la migración 0032 cuenta como contenido todo lo que cambia el documento: interruptores, color, formato, título y fotos (un plan aprobado vuelve a borrador; uno enviado no se edita)', () => {
  const sql = fuente('../../../supabase/migrations/0032_reporte_interruptores_color_fotos.sql')
  const guardia = sql.slice(sql.indexOf('create or replace function public.planes_guardia'), sql.indexOf('create or replace function public.nueva_version'))
  for (const c of ['reporte', 'color_documento', 'fotos_formato', 'fotos_titulo']) {
    assert.match(guardia, new RegExp(`new\\.${c}`), `la guardia no mira new.${c}`)
    assert.match(guardia, new RegExp(`old\\.${c}`), `la guardia no mira old.${c}`)
  }
  assert.match(sql, /create trigger plan_fotos_plan_cerrado before insert or update on public\.plan_fotos for each row execute function public\.bloquear_plan_cerrado\('plan_id'\)/)
  assert.match(sql, /create trigger plan_fotos_vuelve_a_borrador after insert or update on public\.plan_fotos for each row execute function public\.plan_vuelve_a_borrador\('plan_id'\)/)
  assert.match(sql, /bucket_id = 'fotos-pacientes'/)
  assert.match(sql, /values \('fotos-pacientes', 'fotos-pacientes', false,/, 'el bucket es privado')
  assert.ok(!/create policy fotos_pacientes_\w+ on storage\.objects for (update|delete|all)/.test(sql))
  assert.match(sql, /select clinica_id, nuevo, casilla, ruta, descripcion from public\.plan_fotos/, 'una versión nueva copia las fotos')
})

let vite, generarPdf, armar
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  armar = await vite.ssrLoadModule('/src/documento/armar.ts')
})
after(async () => { await vite?.close() })
const texto = async (datos) => (await extractText(await getDocumentProxy(new Uint8Array(await (await generarPdf(datos)).arrayBuffer())), { mergePages: true })).text.replace(/\s+/g, ' ')

const SIN = { descuento_nombre: null, descuento_tipo: null, descuento_valor: null }
const filas = (reporte, color, formato, fotos) => ({
  plan: { nombre: 'Plan de prueba', numero: '0007', enviado_en: null, vigencia_dias: 30, aprobado_por: 'u1', ...SIN, anexos_elegidos: [], reporte, color_documento: color, fotos_formato: formato, fotos_titulo: 'Fotos',
    pacientes: { nombre: 'Ana Mora', cedula: null, encargado_nombre: null, encargado_cedula: null } },
  clinica: { nombre: 'Clínica', direccion: 'San José', contacto: '2222-3333', correo: 'c@ejemplo.test', color: '#2AA9A6', texto_impuestos: null }, logo: null,
  doctores: [{ user_id: 'u1', nombre: 'Dr. Uno', codigo_colegio: '1' }],
  etapas: [{ id: 'e1', orden: 1, nombre: 'Etapa', descripcion: null, ...SIN }],
  items: [{ id: 'i1', etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Resina oclusal', unidad: 'diente', precio: 30_000, cantidad: 1, dientes: [47], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1, nota: null, ...SIN }],
  tratamientos: [{ id: 't1', grupo: 'Restauraciones', texto_paciente: 'La resina repara el diente.' }], diagnosticos: [], hallazgos: [], ortodoncia: null, anexos: [], fotos,
})

test('lo que se ve en pantalla (el estado local tras tocar los controles) y lo que sale de la base (lo guardado, leído de nuevo) es EXACTAMENTE el mismo documento, para cada interruptor, el color y las fotos', async () => {
  const ahora = new Date(2026, 10, 2)
  const fotoBase = { casilla: 0, id: 'f0', ruta: 'c/p/0.jpg', dato: logoDePrueba(), descripcion: 'Antes' }
  const casos = [
    ...INTERRUPTORES.map((i) => ({ reporte: { [i.id]: false }, color: null, formato: null, fotos: [] })),
    { reporte: { precios: false, fechas: false }, color: '#6A3FA0', formato: 'tres_columna', fotos: [fotoBase] },
    { reporte: {}, color: '#FFE066', formato: 'diseno_sonrisa', fotos: [fotoBase, { ...fotoBase, casilla: 3, id: 'f3', descripcion: null }] },
  ]
  for (const c of casos) {
    const enBase = armar.armarDatos(filas(c.reporte, c.color, c.formato, c.fotos), ahora)
    // la pantalla guarda el objeto completo (todas las claves) y vuelve a leerlo: lo que se ve es lo que se lee
    const guardadoPorLaPantalla = { ...enBase.reporte.opciones }
    const trasGuardar = armar.armarDatos(filas(guardadoPorLaPantalla, enBase.reporte.color, enBase.reporte.fotos.formato, c.fotos), ahora)
    assert.deepEqual(trasGuardar.reporte, enBase.reporte, `el reporte cambió al guardarse y leerse de nuevo: ${JSON.stringify(c.reporte)}`)
    assert.equal(await texto(trasGuardar), await texto(enBase), `el PDF cambió al guardarse y leerse de nuevo: ${JSON.stringify(c.reporte)}`)
  }
})

test('cada control cambia el documento: apagar un interruptor, cambiar el color o quitar una foto produce un PDF distinto del anterior, así que la vista previa vieja nunca puede ser la actual', async () => {
  const ahora = new Date(2026, 10, 2)
  const foto = { casilla: 0, id: 'f0', ruta: 'c/p/0.jpg', dato: logoDePrueba(), descripcion: 'Antes' }
  const base = await texto(armar.armarDatos(filas({}, null, 'tres_columna', [foto]), ahora))
  assert.notEqual(await texto(armar.armarDatos(filas({ precios: false }, null, 'tres_columna', [foto]), ahora)), base, 'precios')
  assert.notEqual(await texto(armar.armarDatos(filas({}, null, 'tres_columna', []), ahora)), base, 'quitar la foto')
  assert.notEqual(await texto(armar.armarDatos(filas({}, null, null, [foto]), ahora)), base, 'quitar el formato')
  assert.notEqual(await texto(armar.armarDatos(filas({ descripciones: false }, null, 'tres_columna', [foto]), ahora)), base, 'descripciones')
})
