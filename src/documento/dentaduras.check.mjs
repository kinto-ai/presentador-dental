// La rueda de la portada y las dentaduras del documento (Ola 2). Por qué importa: es lo que el paciente mira primero. Una rueda verde con caries, una dentadura sana
// donde hay un implante, o un dibujo que se sale de la hoja desmienten a la clínica; y si el PDF engorda de más, el correo con el plan no llega.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { extractText, getDocumentProxy } from 'unpdf'
import { caso31, casoCariesBrackets, casoImplanteCoronaEndodoncia, casoMixto, casoNino, casoOpcionales, casoPortadaLarga, casoRenombradoYValores, casoSinCaras, casoSinDiagnostico, casoSoloOrtodoncia } from './datos-de-prueba.mjs'

let vite, generarPdf, armar, rueda
before(async () => {
  vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;({ generarPdf } = await vite.ssrLoadModule('/src/documento/generar.ts'))
  armar = await vite.ssrLoadModule('/src/documento/dentaduras.ts')
  rueda = await vite.ssrLoadModule('/src/documento/dibujos/Rueda.tsx')
})
after(async () => { await vite?.close() })

const normal = (t) => t.replace(/\s+/g, ' ')
async function leer(datos) {
  const bytes = new Uint8Array(await (await generarPdf(datos)).arrayBuffer())
  const paginas = (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text.map(normal)
  return { bytes, paginas, todo: paginas.join(' ') }
}
const luz = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }

test('lo diagnosticado y lo planeado salen del plan: caries en 47 y 36 se dibujan, la resina del plan va en esas caras y la rueda enciende caries, mordida y dientes apretados', () => {
  const r = armar.armarDentaduras(casoCariesBrackets())
  assert.deepEqual(r.diagnostico[47], [{ tipo: 'caries', caras: ['oclusal'] }])
  assert.deepEqual(r.diagnostico[36], [{ tipo: 'caries', caras: ['mesial', 'oclusal'] }])
  assert.deepEqual(r.plan[36], [{ tipo: 'restauracion', caras: ['mesial', 'oclusal'] }])
  assert.deepEqual(r.sinDibujoDiagnostico, [11]) // la mancha blanca no tiene dibujo: el diente se marca
  assert.equal(r.den, 'permanente')
  assert.deepEqual(Object.entries(r.rueda).filter(([, v]) => v).map(([k]) => k), ['caries', 'oclusion', 'posicion'])
})

test('un plan solo de ortodoncia (sin ningún diente) no trae la página de tres dentaduras, pero sí la rueda: el diagnóstico de ortodoncia también se clasifica', async () => {
  const r = armar.armarDentaduras(casoSoloOrtodoncia())
  assert.equal(r.hayDiagnostico || r.hayPlan, false)
  const { todo } = await leer(casoSoloOrtodoncia())
  assert.ok(!todo.includes('Su boca, en'))
  assert.ok(todo.toLowerCase().replace(/ /g, '').includes('sudiagnósticodeunvistazo'))
})

test('sin diagnóstico (ni hallazgos ni ortodoncia) no sale la rueda, que diría "sin hallazgos" sin base, ni la página de tres dentaduras, que mostraría una boca perfecta como "su situación actual"; el plan sí lleva su dentadura', async () => {
  const r = armar.armarDentaduras(casoSinDiagnostico())
  assert.equal(r.hayRueda, false)
  assert.equal(r.hayDiagnostico, false)
  assert.equal(r.hayPlan, true)
  const { todo, paginas } = await leer(casoSinDiagnostico())
  assert.ok(!todo.includes('Su boca, en') && !todo.includes('Sin hallazgos') && !todo.includes('Atención'))
  assert.ok(!todo.toLowerCase().replace(/ /g, '').includes('sudiagnósticodeunvistazo'))
  assert.ok(todo.includes('Qué vamos a hacer') && todo.includes('lo planeado va en azul'))
  assert.ok(paginas[1].includes('Qué vamos a hacer'), 'el plan sigue justo después de la portada')
})

test('nunca dice "Bien": sin hallazgos es "Sin hallazgos"; un hallazgo que la rueda no reconoce se dice en una línea aparte en vez de quedar en verde', async () => {
  const caso = casoRenombradoYValores()
  const r = armar.armarDentaduras(caso)
  assert.equal(r.sinClasificar, 1) // «Caries profunda (nombre de la clínica)» no está en el catálogo
  const { paginas, todo } = await leer(caso)
  assert.ok(!/\bBien\b/.test(paginas[0]))
  assert.ok(paginas[0].includes('Además hay 1 hallazgo que esta rueda no clasifica; está en el diagnóstico.'))
  assert.ok(paginas[0].includes('Sin hallazgos'))
  assert.ok(todo.length > 0)
})

test('lo agregado desde Valores se dibuja (Corona, Restauración 2 caras, Tratamiento endodóntico 2 conductos, Carilla, Apicectomía, Prótesis), con las caras solo de la caries del mismo diente; lo que no tiene dibujo marca la pieza y no inventa nada', () => {
  const r = armar.armarDentaduras(casoRenombradoYValores())
  const tipo = (p) => r.plan[p]?.map((c) => c.tipo)
  assert.deepEqual([tipo(14), tipo(47), tipo(36), tipo(11), tipo(21), tipo(25)], [['corona'], ['restauracion'], ['conductos'], ['carilla'], ['apicectomia'], ['protesis']])
  assert.deepEqual(r.plan[47][0].caras, ['oclusal'])
  assert.deepEqual(r.sinDibujoPlan, [13]) // Gingivectomía no tiene dibujo; la caries «profunda» renombrada del diagnóstico no es de ningún tratamiento y no marca el plan
  assert.deepEqual(r.sinDibujoDiagnostico, [36])
  assert.deepEqual(r.invalidasDiagnostico, [19])
})

test('un número de pieza inválido no desaparece en silencio: el texto lo lista como pieza sin dibujo', async () => {
  const { todo } = await leer(casoRenombradoYValores())
  assert.ok(todo.includes('Pieza sin dibujo: 19.') && !/revise/i.test(todo), 'el documento del paciente no le da instrucciones a la clínica')
})

test('lo opcional se dibuja aparte de lo firme y la imagen lo explica; lo firme no lleva esa explicación', async () => {
  const r = armar.armarDentaduras(casoOpcionales())
  assert.equal(r.hayOpcional, true)
  assert.deepEqual(r.plan[11], [{ tipo: 'carilla', opcional: true }])
  assert.deepEqual(r.plan[14], [{ tipo: 'corona' }])
  const { todo } = await leer(casoOpcionales())
  assert.ok(todo.includes('lo opcional, más claro y punteado') && todo.includes('y lo opcional, más claro y punteado'))
  const sin = await leer(casoCariesBrackets())
  assert.ok(!sin.todo.includes('más claro y punteado'))
})

test('sin caras marcadas no se inventan caras ni severidad: marca genérica igual en el diagnóstico y el plan, grado más leve y ningún grado dicho con palabras en el documento', async () => {
  const r = armar.armarDentaduras(casoSinCaras())
  assert.deepEqual(r.diagnostico[36], [{ tipo: 'caries_general' }])
  assert.deepEqual(r.plan[36], [{ tipo: 'restauracion_general' }])
  assert.deepEqual(r.diagnostico[37], [{ tipo: 'restauracion_general', estado: 'problema' }])
  assert.deepEqual(r.diagnostico[38], [{ tipo: 'caries', caras: ['oclusal'] }])
  assert.deepEqual(r.plan[38], [{ tipo: 'restauracion', caras: ['oclusal'] }])
  assert.equal(r.diagnostico[33][0].grado, 1)
  assert.deepEqual(r.plan[21], [{ tipo: 'restauracion_general' }]) // la reconstrucción por fractura cubre la fractura
  assert.deepEqual(r.diagnostico[21], [{ tipo: 'fractura_corona' }])
  assert.ok(!/Leve|Moderado|Severo/.test((await leer(casoSinCaras())).todo)) // la columna "Grado o estado" existe, pero sin grado marcado va vacía
})

test('las dos hojas: la portada lleva la rueda con sus 8 categorías, y las tres dentaduras caben juntas en una sola página, con su título', async () => {
  for (const hoja of ['carta', 'a4']) for (const [nombre, caso] of [['caries', casoCariesBrackets()], ['implante', casoImplanteCoronaEndodoncia()], ['niño', casoNino()], ['mixto', casoMixto()]]) {
    const c = { ...caso, clinica: { ...caso.clinica, hoja } }
    const { paginas } = await leer(c)
    for (const k of ['Dientes que faltan', 'Caries o infecciones', 'Encías y hueso de soporte', 'Esmalte gastado o dañado', 'Tratamientos previos con problemas', 'Mordida y mandíbula', 'Dientes fuera de posición', 'Dientes oscurecidos']) assert.ok(paginas[0].includes(k), `${nombre}/${hoja}: falta "${k}" en la portada`)
    const mixta = nombre === 'mixto'
    const tres = paginas.filter((p) => p.includes(mixta ? 'Su boca, en dos imágenes' : 'Su boca, en tres imágenes'))
    assert.equal(tres.length, 1, `${nombre}/${hoja}: la página de tres dentaduras no está o se repite`)
    // con dentición mixta (dos dibujos por imagen, sin dentadura sana) el contenido puede pasar a la página siguiente; en el resto caben juntas
    const donde = mixta ? paginas.slice(1, 3).join(' ') : tres[0]
    for (const t of mixta ? ['Su situación actual', 'Lo que le proponemos'] : ['Una dentadura sana', 'Su situación actual', 'Lo que le proponemos']) assert.ok(donde.includes(t), `${nombre}/${hoja}: "${t}" se fue lejos`)
    assert.equal(mixta, paginas.join(' ').includes('Dientes permanentes') && paginas.join(' ').includes('Dientes de leche'), `${nombre}/${hoja}: títulos de la dentición mixta`)
  }
})

test('cada caso pinta lo que tiene: números de la dentición que corresponde (leche en el niño) y la rueda con la cuenta de gajos en atención', async () => {
  const nino = await leer(casoNino())
  assert.ok(armar.armarDentaduras(casoNino()).den === 'temporal')
  assert.ok(nino.todo.includes('Cuidado de sus dientes de leche'))
  const implante = armar.armarDentaduras(casoImplanteCoronaEndodoncia())
  assert.deepEqual(Object.entries(implante.rueda).filter(([, v]) => v).map(([k]) => k), ['ausentes', 'caries', 'encias', 'tratamientos', 'posicion', 'oscuras'])
  assert.deepEqual(implante.plan[36].map((c) => c.tipo).sort(), ['corona', 'implante'])
  assert.equal(armar.armarDentaduras(casoMixto()).mixta, true)
})

test('la rueda se distingue también en blanco y negro: el gajo en atención es mucho más oscuro que el que no tiene hallazgos, y la lista lo dice con palabras', async () => {
  const razon = (luz(rueda.BIEN.fondo) + 0.05) / (luz(rueda.ATENCION.fondo) + 0.05)
  assert.ok(razon >= 3, `contraste ${razon.toFixed(2)}`)
  const { paginas } = await leer(casoCariesBrackets())
  assert.equal((paginas[0].match(/Atención/g) ?? []).length, 3)
  assert.equal((paginas[0].match(/Sin hallazgos/g) ?? []).length, 5)
})

test('el cierre fijo va antes de los anexos, de usted, con el contacto de la clínica, sin rayas largas y sin prometer resultados', async () => {
  const { todo } = await leer(casoCariesBrackets())
  const i = todo.indexOf('Antes de firmar'), anexo = todo.search(/A N E XO|Opciones de pago/)
  assert.ok(i > 0 && i < anexo, 'el cierre no está antes de los anexos')
  assert.ok(i < todo.indexOf('Profesional responsable') && i < todo.indexOf('Aceptación'), 'el cierre tiene que ir ANTES de la firma, para que lo ilustrativo quede dentro de lo firmado')
  const pag = (await leer(casoCariesBrackets())).paginas
  assert.ok(pag.find((p) => p.includes('Antes de firmar')).includes('Aceptación'), 'el cierre no puede quedar solo en una hoja: va con la firma')
  const cierre = todo.slice(i, i + 700)
  for (const frase of ['ilustrativas', 'puede llamar al 2556-0000 / 8888-0000', 'clinica@ejemplo.test', 'comuníquese con Clínica Dental Demo']) assert.ok(cierre.includes(frase), `falta "${frase}"`)
  assert.ok(!/garantiz|aseguramos|100 ?%|sin falla/i.test(cierre), 'promete un resultado')
  assert.ok(!todo.includes('—'), 'raya larga en el documento')
})

test('sin contacto cargado en Preferencias el cierre no deja un hueco ni dice "undefined"', async () => {
  const caso = casoCariesBrackets()
  const { todo } = await leer({ ...caso, clinica: { ...caso.clinica, telefonos: null, correo: null } })
  const cierre = todo.slice(todo.indexOf('Antes de firmar'), todo.indexOf('Antes de firmar') + 600)
  assert.ok(cierre.includes('comuníquese con Clínica Dental Demo.'))
  assert.ok(!/undefined|null/.test(cierre))
})

test('el peso: con cinco dibujos de dentadura el documento sigue siendo liviano para mandar por correo (menos de 800 KB, la plantilla de hoy pesa unos 600 KB por las fuentes)', async () => {
  for (const caso of [casoCariesBrackets(), casoImplanteCoronaEndodoncia(), casoNino()]) assert.ok((await leer(caso)).bytes.length < 800_000)
})

test('la portada cabe en UNA hoja, en carta y en A4, con logo, nombre largo de clínica, nombre del plan de dos renglones y rueda: no se pierde el profesional ni salta la rueda a la página 2', async () => {
  for (const hoja of ['carta', 'a4']) {
    const { paginas } = await leer(casoPortadaLarga(hoja))
    assert.ok(paginas[0].includes('CCD-4321') && paginas[0].includes('Dientes fuera de posición') && paginas[0].includes('Además hay'), `${hoja}: la portada se partió`)
    assert.ok(paginas[1].includes('Su boca, en tres imágenes'), `${hoja}: la página 2 no es la de las dentaduras`)
  }
})

test('dentición mixta: dos dibujos con su título, una nota de que las piezas tenues son solo referencia, y la rueda y el texto no afirman 52 dientes sanos', async () => {
  const r = armar.armarDentaduras(casoMixto())
  assert.equal(r.mixta, true)
  const { todo } = await leer(casoMixto())
  assert.ok(todo.includes('Dientes de leche') && todo.includes('Dientes permanentes'))
  assert.ok(todo.includes('aparecen solo como referencia: no indican qué dientes tiene hoy el paciente'))
  assert.ok(!todo.includes('Una dentadura sana'), 'con dentición mixta no hay dentadura sana de referencia (serían 52 dientes)')
})

test('en el dibujo del plan solo se marcan los tratamientos sin dibujo, no los hallazgos sin dibujo', () => {
  const r = armar.armarDentaduras(casoNino())
  assert.deepEqual(r.sinDibujoPlan, [84]) // Mantenedor de espacio
  assert.deepEqual(armar.armarDentaduras(casoCariesBrackets()).sinDibujoPlan, []) // la mancha blanca del 11 es del diagnóstico, no del plan
})
