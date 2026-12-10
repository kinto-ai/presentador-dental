// Reglas del diagnóstico (Bloque 2). Por qué importan: lo que se marca aquí alimenta las sugerencias y el precio del plan; un diente que no
// existe (el 19, el 56) o una caries sin cara dejan un presupuesto mal armado que el paciente luego ve.
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { esDienteFDI, validarDiagnostico, etiquetaDientes, etiquetaCaras, CARAS, OPCIONES_ORTODONCIA, lineasOrtodoncia, usaCaras, faltaParaAgregar, perfilConocido } from './diagnostico.ts'

const rango = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

test('solo son dientes los de la numeración FDI: permanentes 11-18, 21-28, 31-38, 41-48 y de leche 51-55, 61-65, 71-75, 81-85', () => {
  const validos = [...rango(11, 18), ...rango(21, 28), ...rango(31, 38), ...rango(41, 48), ...rango(51, 55), ...rango(61, 65), ...rango(71, 75), ...rango(81, 85)]
  for (let n = -1; n <= 100; n++) assert.equal(esDienteFDI(n), validos.includes(n), `diente ${n}`)
  assert.equal(esDienteFDI(11.5), false)
  assert.equal(esDienteFDI(Number.NaN), false)
  assert.equal(esDienteFDI('11'), false, 'el número tiene que ser número')
})

test('un hallazgo que usa caras no se guarda sin caras y avisa "Elija al menos una cara"', () => {
  const caries = { usa_dientes: true, usa_caras: true }
  assert.equal(validarDiagnostico(caries, [47], []), 'Elija al menos una cara')
  assert.equal(validarDiagnostico(caries, [47], ['oclusal']), null)
  assert.equal(validarDiagnostico(caries, [36, 47], ['oclusal', 'mesial']), null)
})

test('un hallazgo de dientes no se guarda sin dientes; uno sin dientes (encías, mordida) se guarda sin marcar ninguno', () => {
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false }, [], []), 'Elija al menos un diente')
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: true }, [], []), 'Elija al menos un diente', 'primero el diente, después la cara')
  assert.equal(validarDiagnostico({ usa_dientes: false, usa_caras: false }, [], []), null)
  assert.equal(validarDiagnostico({ usa_dientes: false, usa_caras: false }, [11], []), 'Este hallazgo no se marca en dientes')
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false }, [11], ['mesial']), 'Este hallazgo no usa caras')
})

test('un diente fuera de la numeración FDI o una cara que no existe no se guardan', () => {
  const caries = { usa_dientes: true, usa_caras: true }
  assert.equal(validarDiagnostico(caries, [19], ['oclusal']), 'El diente 19 no existe en la numeración FDI')
  assert.equal(validarDiagnostico(caries, [47, 56], ['oclusal']), 'El diente 56 no existe en la numeración FDI')
  assert.equal(validarDiagnostico(caries, [55, 85], ['oclusal']), null, 'los de leche sí')
  assert.equal(validarDiagnostico(caries, [47], ['cuello']), 'Esa cara no existe')
})

test('las caras son las cinco del diente, con nombres que entiende la asistente', () => {
  assert.deepEqual(CARAS.map((c) => c.id), ['oclusal', 'mesial', 'distal', 'vestibular', 'lingual'])
  assert.equal(CARAS.find((c) => c.id === 'oclusal').texto, 'Oclusal o incisal')
  assert.equal(CARAS.find((c) => c.id === 'lingual').texto, 'Lingual o palatina')
})

test('las etiquetas de la lista salen en orden y en singular o plural', () => {
  assert.equal(etiquetaDientes([47]), 'Diente 47')
  assert.equal(etiquetaDientes([47, 36, 11]), 'Dientes 11, 36, 47')
  assert.equal(etiquetaDientes([]), '')
  assert.equal(etiquetaCaras(['distal', 'oclusal']), 'oclusal, distal', 'en el orden del diente, no el de captura')
  assert.equal(etiquetaCaras([]), '')
})

test('ortodoncia: las opciones son las del spec y la lista "Encontrado" resume lo marcado', () => {
  assert.deepEqual(OPCIONES_ORTODONCIA.clase.map((o) => o.id), ['I', 'II', 'III'])
  assert.deepEqual(OPCIONES_ORTODONCIA.problemas.map((o) => o.id), ['apinamiento', 'diastema', 'mordida_abierta', 'mordida_profunda', 'mordida_cruzada_anterior', 'mordida_cruzada_posterior', 'resalte', 'desvio_linea_media', 'desarmonia_esqueletica'])
  assert.deepEqual(OPCIONES_ORTODONCIA.perfil.map((o) => o.id), ['convexo', 'concavo'], '"Normal" es el valor vacío, no una opción guardada: "Recto" desapareció (migración 0036)')
  assert.deepEqual(OPCIONES_ORTODONCIA.atm.map((o) => o.id), ['bruxismo', 'chasquido', 'dolor', 'apertura_limitada', 'dolor_muscular'])
  assert.deepEqual(OPCIONES_ORTODONCIA.caraInferior.map((o) => o.id), ['corta', 'alargada']) // la referencia pide parte inferior de la cara y disfunción muscular (tanda 6)
  assert.deepEqual(lineasOrtodoncia(null), [])
  assert.deepEqual(lineasOrtodoncia({ clase: null, problemas: [], perfil: null, atm: [] }), [])
  assert.deepEqual(
    lineasOrtodoncia({ clase: 'II', problemas: ['diastema', 'apinamiento'], perfil: 'convexo', atm: ['bruxismo'] }),
    ['Maloclusión Clase II', 'Apiñamiento', 'Diastema', 'Perfil convexo', 'Bruxismo'],
  )
  assert.deepEqual(lineasOrtodoncia({ clase: null, problemas: [], perfil: 'concavo', cara_inferior: 'alargada', atm: ['dolor_muscular'] }), ['Perfil cóncavo', 'Parte inferior de la cara alargada', 'Dolor o cansancio de los músculos de la cara'])
  // Un valor viejo que ya no existe ("recto", antes de la migración 0036) cuenta como Normal: no se imprime "Perfil recto".
  assert.equal(perfilConocido('recto'), null)
  assert.deepEqual(lineasOrtodoncia({ clase: null, problemas: [], perfil: 'recto', cara_inferior: 'normal', atm: [] }), [])
  // Normal (perfil y parte inferior vacíos) no es un hallazgo: no sale en "Encontrado" ni enciende nada.
  assert.deepEqual(lineasOrtodoncia({ clase: null, problemas: [], perfil: null, cara_inferior: null, atm: [] }), [])
})

test('un hallazgo sin dientes no usa caras aunque la bandera diga que sí: no se guardan caras sueltas', () => {
  const raro = { usa_dientes: false, usa_caras: true }
  assert.equal(usaCaras(raro), false)
  assert.equal(usaCaras({ usa_dientes: true, usa_caras: true }), true)
  assert.equal(usaCaras({ usa_dientes: true, usa_caras: false }), false)
  assert.equal(validarDiagnostico(raro, [], []), null, 'no pide caras')
  assert.equal(validarDiagnostico(raro, [], ['oclusal']), 'Este hallazgo no usa caras', 'y no las deja pasar')
})

test('periodontitis, gingivitis y placa y sarro se marcan con o sin dientes; desgaste y fractura no exigen cara; el resto sigue pidiéndolos', async () => {
  const { validarDiagnostico, esAvisoDeCaras } = await import('./diagnostico.ts')
  const perio = { usa_dientes: true, usa_caras: false, dientes_opcionales: true }
  assert.equal(validarDiagnostico(perio, [], []), null, 'sin dientes')
  assert.equal(validarDiagnostico(perio, [31], []), null, 'con dientes')
  assert.match(validarDiagnostico(perio, [19], []), /no existe/, 'un diente que no existe se avisa igual')
  const desgaste = { usa_dientes: true, usa_caras: true, caras_opcionales: true }
  assert.equal(validarDiagnostico(desgaste, [11], []), null, 'sin cara')
  assert.equal(validarDiagnostico(desgaste, [11], ['mesial']), null, 'con cara')
  assert.match(validarDiagnostico(desgaste, [], []), /al menos un diente/, 'los dientes siguen siendo obligatorios')
  assert.match(validarDiagnostico({ usa_dientes: true, usa_caras: true }, [36], []), /al menos una cara/, 'la caries sí exige cara')
  assert.equal(esAvisoDeCaras('Elija al menos una cara'), true)
  assert.equal(esAvisoDeCaras('Elija al menos un diente'), false)
})

// Paridad con el sistema de referencia (revisión 17-nov-2026 y análisis del código, secciones 1.2 y 15): qué exige cada condición para encender "Agregar".
const base = { usa_dientes: true, usa_caras: false }
const caries = { ...base, usa_caras: true, nombre: 'Caries', dibujo: 'caries' }
const conGrado = (nombre, extra = {}) => ({ ...base, nombre, opcion_tipo: 'grado', opciones: ['leve', 'moderado', 'severo'], ...extra })
const conEstado = (nombre, dibujo, opciones = ['ok', 'deficiente']) => ({ ...base, nombre, dibujo, opcion_tipo: 'estado', opciones })

test('sin condición elegida no se puede agregar (igual que el sistema de referencia, revisión 17-nov)', () => {
  assert.equal(faltaParaAgregar(null, [], [], null), 'Falta elegir una condición.')
})

test('caries con diente y sin cara no se puede agregar; con cara sí (igual que el sistema de referencia: diente más al menos una cara, revisión 17-nov)', () => {
  assert.equal(faltaParaAgregar(caries, [47], [], null), 'Falta elegir la cara.')
  assert.equal(faltaParaAgregar(caries, [], [], null), 'Falta elegir el diente y la cara.')
  assert.equal(faltaParaAgregar(caries, [47], ['oclusal'], null), null)
})

test('fractura pide diente y ubicación, y no cara: ahora la ubicación es obligatoria (el sistema de referencia: diente más ubicación)', () => {
  const fractura = { ...base, usa_caras: true, caras_opcionales: true, nombre: 'Diente fracturado o fisurado', opcion_tipo: 'ubicacion', opciones: ['corona', 'raiz'] }
  assert.equal(faltaParaAgregar(fractura, [11], [], null), 'Falta elegir la ubicación.')
  assert.equal(faltaParaAgregar(fractura, [11], [], 'raiz'), null)
})

test('desgaste, movilidad, recesión y lesión apical piden diente y grado (el sistema de referencia: hasTeethSelected más grado, código sección 1.2)', () => {
  for (const nombre of ['Desgaste dental', 'Diente con movilidad', 'Recesión de encía', 'Lesión en la punta de la raíz (lesión apical)']) {
    assert.equal(faltaParaAgregar(conGrado(nombre), [11], [], null), 'Falta elegir el grado.', nombre)
    assert.equal(faltaParaAgregar(conGrado(nombre), [], [], 'leve'), 'Falta elegir el diente.', nombre)
    assert.equal(faltaParaAgregar(conGrado(nombre), [11], [], 'leve'), null, nombre)
  }
})

test('gingivitis y placa NO exigen diente: alcanza el grado (el sistema de referencia código sección 15.1: validate solo revisa el grado)', () => {
  for (const nombre of ['Gingivitis', 'Placa y sarro']) {
    const h = conGrado(nombre, { dientes_opcionales: true })
    assert.equal(faltaParaAgregar(h, [], [], null), 'Falta elegir el grado.', `${nombre} sin nada`)
    assert.equal(faltaParaAgregar(h, [], [], 'moderado'), null, `${nombre} sin diente y con grado`)
    assert.equal(faltaParaAgregar(h, [11], [], 'moderado'), null, `${nombre} con diente`)
  }
})

test('periodontitis SÍ exige diente aunque la base la deje sin dientes (el sistema de referencia: hasTeethSelected más grado, código sección 1.2)', () => {
  const perio = conGrado('Periodontitis', { dientes_opcionales: true, dibujo: 'hueso' })
  assert.equal(faltaParaAgregar(perio, [], [], 'leve'), 'Falta elegir el diente.')
  assert.equal(faltaParaAgregar(perio, [31], [], 'leve'), null)
})

test('tratamiento endodóntico, implante, poste, corona, carilla y onlay piden diente y estado (el sistema de referencia: diente más estado)', () => {
  const lista = [
    conEstado('Diente con tratamiento de nervio previo', 'conductos', ['aceptable', 'no_aceptable']),
    conEstado('Implante existente', 'implante', ['ok', 'mal_posicionado']),
    conEstado('Poste dentro de la raíz', 'poste'), conEstado('Corona existente', 'corona'), conEstado('Carilla existente', 'carilla'), conEstado('Onlay existente', 'onlay'),
  ]
  for (const h of lista) {
    assert.equal(faltaParaAgregar(h, [11], [], null), 'Falta elegir el estado.', h.nombre)
    assert.equal(faltaParaAgregar(h, [11], [], 'ok'), null, h.nombre)
  }
})

test('restauración existente pide diente, cara y estado (el sistema de referencia: diente más cara más estado)', () => {
  const h = { ...conEstado('Restauración existente', 'restauracion'), usa_caras: true }
  assert.equal(faltaParaAgregar(h, [11], [], null), 'Falta elegir la cara y el estado.')
  assert.equal(faltaParaAgregar(h, [11], ['mesial'], 'ok'), null)
})

test('ferulización, puente y prótesis piden dos dientes o más, de la misma mandíbula (el sistema de referencia: validate con mínimo 2 y sameJaw)', () => {
  for (const [nombre, dibujo] of [['Dientes unidos con férula (ferulización)', 'ferulizacion'], ['Puente existente', 'puente'], ['Prótesis existente', 'protesis']]) {
    const h = conEstado(nombre, dibujo)
    assert.equal(faltaParaAgregar(h, [11], [], 'ok'), 'Falta elegir al menos dos dientes.', `${nombre} con un diente`)
    assert.equal(faltaParaAgregar(h, [11, 31], [], 'ok'), 'Los dientes tienen que ser de la misma mandíbula.', `${nombre} arriba y abajo`)
    assert.equal(faltaParaAgregar(h, [11, 12], [], 'ok'), null, nombre)
    assert.equal(faltaParaAgregar(h, [51, 52], [], 'ok'), null, `${nombre} en dientes de leche (arriba)`)
  }
})

test('seno maxilar solo en los dientes de su zona: con 16 o 26 sí, con 21 no (el sistema de referencia: large-sinus valida la lista, revisión 17-nov)', () => {
  const seno = { ...base, nombre: 'Seno maxilar bajo (neumatizado)', dibujo: 'seno' }
  assert.equal(faltaParaAgregar(seno, [], [], null), 'Falta elegir el diente.')
  assert.equal(faltaParaAgregar(seno, [16], [], null), null)
  assert.equal(faltaParaAgregar(seno, [26, 27], [], null), null)
  assert.match(faltaParaAgregar(seno, [21], [], null), /seno maxilar/)
})

test('condiciones de solo diente (necrosis, ausente, impactado, sonrisa gingival...) piden el diente, como el sistema de referencia', () => {
  const necrosis = { ...base, nombre: 'Nervio sin vida (necrosis pulpar)', dibujo: 'necrosis' }
  assert.equal(faltaParaAgregar(necrosis, [], [], null), 'Falta elegir el diente.')
  assert.equal(faltaParaAgregar(necrosis, [36], [], null), null)
})

test('un hallazgo que el sistema de referencia no tiene queda como antes: sin opción ni cara obligadas, solo el diente si se marca en dientes', () => {
  const sensibilidad = { ...base, nombre: 'Sensibilidad dental' }
  assert.equal(faltaParaAgregar(sensibilidad, [11], [], null), null, 'sin opción ni cara')
  assert.equal(faltaParaAgregar(sensibilidad, [], [], null), 'Falta elegir el diente.')
  assert.equal(faltaParaAgregar({ usa_dientes: false, usa_caras: false, nombre: 'Sonrisa gingival' }, [], [], null), null, 'sin dientes no pide dientes')
})

test('"Otro" pide el nombre y no pide dientes (el sistema de referencia: Otro con nombre; las piezas son opcionales)', () => {
  const otro = { usa_dientes: true, usa_caras: false, libre: true, nombre: 'Otro diagnóstico' }
  assert.equal(faltaParaAgregar(otro, [], [], null, '  '), 'Falta escribir el nombre del diagnóstico.')
  assert.equal(faltaParaAgregar(otro, [], [], null, 'Quiste'), null)
})

test('el seno maxilar acepta también los dientes de leche de su zona (extra nuestro: el sistema de referencia no tiene dientes de leche)', () => {
  const seno = { usa_dientes: true, usa_caras: false, nombre: 'Seno maxilar bajo (neumatizado)', dibujo: 'seno' }
  assert.equal(faltaParaAgregar(seno, [54, 64], [], null), null)
  assert.match(faltaParaAgregar(seno, [51], [], null), /seno maxilar/)
})

// Contra el catálogo REAL (migración 0029, lo que se carga en cada clínica): si alguien cambia una bandera (diente o cara opcional, la opción que pide)
// o agrega un hallazgo, esta prueba se rompe y obliga a decidir qué exige el sistema de referencia. Qué se espera, por nombre, con la selección vacía:
const D = 'Falta elegir el diente.'
const ESPERADO = {
  'Caries': 'Falta elegir el diente y la cara.', 'Mancha blanca (caries incipiente)': 'Falta elegir el diente y la cara.',
  'Restauración filtrada o en mal estado': 'Falta elegir el diente y la cara.', 'Caries en diente de leche': 'Falta elegir el diente y la cara.',
  'Diente fracturado o fisurado': 'Falta elegir el diente y la ubicación.', 'Desgaste dental': 'Falta elegir el diente y el grado.',
  'Diente con movilidad': 'Falta elegir el diente y el grado.', 'Recesión de encía': 'Falta elegir el diente y el grado.',
  'Lesión en la punta de la raíz (lesión apical)': 'Falta elegir el diente y el grado.', 'Periodontitis': 'Falta elegir el diente y el grado.',
  'Placa y sarro': 'Falta elegir el grado.', 'Gingivitis': 'Falta elegir el grado.',
  'Diente con tratamiento de nervio previo': 'Falta elegir el diente y el estado.', 'Implante existente': 'Falta elegir el diente y el estado.',
  'Poste dentro de la raíz': 'Falta elegir el diente y el estado.', 'Carilla existente': 'Falta elegir el diente y el estado.',
  'Corona existente': 'Falta elegir el diente y el estado.', 'Onlay existente': 'Falta elegir el diente y el estado.',
  'Restauración existente': 'Falta elegir el diente, la cara y el estado.', 'Reabsorción de la raíz': 'Falta elegir el diente y la ubicación.',
  'Dientes unidos con férula (ferulización)': 'Falta elegir al menos dos dientes y el estado.', 'Puente existente': 'Falta elegir al menos dos dientes y el estado.',
  'Prótesis existente': 'Falta elegir al menos dos dientes y el estado.',
  'Otro diagnóstico': 'Falta escribir el nombre del diagnóstico.',
  // Sin equivalente en el sistema de referencia (o sin dientes): quedan como antes, solo el diente cuando se marcan en dientes.
  'Desgaste en el cuello del diente': D, 'Sensibilidad dental': D, 'Cambio de color del diente': D, 'Nervio inflamado (pulpitis)': D, 'Nervio sin vida (necrosis pulpar)': D,
  'Infección en la raíz (absceso)': D, 'Raíz remanente': D, 'Corona o puente en mal estado': D, 'Diente ausente': D, 'Diente retenido o impactado': D, 'Tercer molar (muela del juicio)': D,
  'Diente de más (supernumerario)': D, 'Diente rotado (giroversión)': D, 'Dientes pequeños o de forma irregular': D, 'Diente muy destruido': D, 'Agrandamiento de la encía (hiperplasia gingival)': D,
  'Seno maxilar bajo (neumatizado)': D, 'Instrumento roto en el conducto': D, 'Diente impactado con infección': D,
  'Sonrisa gingival': null, 'Apiñamiento dental': null, 'Espacios entre dientes (diastema)': null, 'Maloclusión Clase I': null, 'Maloclusión Clase II': null, 'Maloclusión Clase III': null,
  'Mordida abierta': null, 'Mordida profunda': null, 'Mordida cruzada anterior': null, 'Mordida cruzada posterior': null, 'Resalte aumentado': null, 'Desvío de la línea media': null,
  'Bruxismo': null, 'Trastorno de la articulación (ATM)': null, 'Perfil facial': null, 'Pérdida de volumen o líneas de expresión': null, 'Lesión en tejidos blandos': null,
}

function catalogoReal() {
  const sql = readFileSync(new URL('../../supabase/migrations/0029_diagnostico_por_pestanas.sql', import.meta.url), 'utf8')
  const fila = /^\s+\('((?:[^']|'')+)', '((?:[^']|'')+)', (true|false), (true|false), '(?:[^']|'')*', '\w+'::text, (null::text|'\w+'), (?:'\{\}'::text\[\]|array\[([^\]]*)\]::text\[\]), (null::text|'\w+'), (true|false), (true|false), (true|false)\)/gm
  const porNombre = new Map()
  for (const m of sql.matchAll(fila)) {
    porNombre.set(m[2], {
      nombre: m[2], usa_dientes: m[3] === 'true', usa_caras: m[4] === 'true', opcion_tipo: m[5] === 'null::text' ? null : m[5].slice(1, -1),
      opciones: m[6] ? [...m[6].matchAll(/'(\w+)'/g)].map((x) => x[1]) : [], dibujo: m[7] === 'null::text' ? null : m[7].slice(1, -1),
      libre: m[8] === 'true', dientes_opcionales: m[9] === 'true', caras_opcionales: m[10] === 'true',
    })
  }
  return porNombre
}

test('cada hallazgo del catálogo real exige lo que el sistema de referencia exige (revisión 17-nov y código secciones 1.2 y 15): un cambio de banderas o un hallazgo nuevo rompe esta prueba', () => {
  const catalogo = catalogoReal()
  assert.ok(catalogo.size >= 55, `se leyeron ${catalogo.size} hallazgos del catálogo`)
  assert.deepEqual([...catalogo.keys()].sort(), Object.keys(ESPERADO).sort(), 'hallazgo nuevo o renombrado: decidir qué exige')
  for (const [nombre, h] of catalogo) assert.equal(faltaParaAgregar(h, [], [], null), ESPERADO[nombre], nombre)
})

// ── Estado de varias casillas (regla) ──────────────────────────────────────────────────────────────
import { alternarOpcion, admiteVarias, validarOpciones, opcionDeLista, DIBUJOS_DE_VARIAS_OPCIONES } from './diagnostico.ts'
import { textoOpcion } from './pestanas.ts'

const SEIS = ['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']
const estadoDe = (dibujo, opciones = SEIS) => ({ dibujo, opcion_tipo: 'estado', opciones })

test('paridad regla: Restauración, Carilla, Corona, Onlay, Puente, Prótesis e Implante admiten varios estados a la vez, y Reabsorción radicular Externa e Interna juntas', () => {
  for (const d of ['restauracion', 'carilla', 'corona', 'onlay', 'puente', 'protesis', 'implante']) assert.equal(admiteVarias(estadoDe(d)), true, d)
  assert.equal(admiteVarias({ dibujo: 'reabsorcion', opcion_tipo: 'ubicacion', opciones: ['externo', 'interno'] }), true)
  assert.deepEqual(DIBUJOS_DE_VARIAS_OPCIONES.length, 8)
})

test('el resto de los hallazgos sigue con una sola opción (grado, ubicación, Aceptable o No aceptable...): tocar otra reemplaza, volver a tocar la quita', () => {
  const grado = { dibujo: 'desgaste', opcion_tipo: 'grado', opciones: ['leve', 'moderado', 'severo'] }
  assert.equal(admiteVarias(grado), false)
  assert.deepEqual(alternarOpcion(grado, ['leve'], 'severo'), ['severo'])
  assert.deepEqual(alternarOpcion(grado, ['severo'], 'severo'), [])
  const fractura = { dibujo: 'fractura', opcion_tipo: 'ubicacion', opciones: ['corona', 'raiz'] }
  assert.deepEqual(alternarOpcion(fractura, ['corona'], 'raiz'), ['raiz'])
})

test('paridad regla (toggleOption): tocar OK borra los demás estados y tocar cualquier otro borra OK; se pueden sumar varios', () => {
  const corona = estadoDe('corona')
  assert.deepEqual(alternarOpcion(corona, ['con_desgaste', 'con_fractura'], 'ok'), ['ok'])
  assert.deepEqual(alternarOpcion(corona, ['ok'], 'con_fractura'), ['con_fractura'])
  assert.deepEqual(alternarOpcion(corona, ['con_fractura'], 'con_desgaste'), ['con_desgaste', 'con_fractura'], 'en el orden del catálogo, no en el que se tocaron')
  assert.deepEqual(alternarOpcion(corona, ['con_desgaste', 'con_fractura'], 'con_desgaste'), ['con_fractura'], 'volver a tocar uno lo quita')
  assert.deepEqual(alternarOpcion(corona, ['ok'], 'ok'), [], 'y OK también se desmarca')
})

test('paridad regla: Implante tiene OK excluyente con sus otras tres casillas', () => {
  const imp = estadoDe('implante', ['ok', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida'])
  assert.deepEqual(alternarOpcion(imp, ['mal_posicionado', 'con_perdida_osea'], 'ok'), ['ok'])
  assert.deepEqual(alternarOpcion(imp, ['ok'], 'con_encia_retraida'), ['con_encia_retraida'])
})

test('paridad regla: Agregar sigue pidiendo al menos un estado donde el sistema de referencia lo pide, con varios marcados ya se enciende', () => {
  const h = { ...estadoDe('corona'), nombre: 'Corona existente', usa_dientes: true, usa_caras: false }
  assert.equal(faltaParaAgregar(h, [14], [], []), 'Falta elegir el estado.')
  assert.equal(faltaParaAgregar(h, [14], [], ['con_desgaste', 'con_fractura']), null)
})

test('lo guardado se valida igual que en la base: una opción ajena, repetida, varias donde solo cabe una, u OK con otra, se rechazan', () => {
  const corona = estadoDe('corona')
  assert.equal(validarOpciones(corona, ['con_desgaste', 'con_fractura']), null)
  assert.equal(validarOpciones(corona, []), null, 'sin marcar no se inventa nada')
  assert.match(validarOpciones(corona, ['leve']), /no corresponde/)
  assert.match(validarOpciones(corona, ['ok', 'con_fractura']), /no se combina/)
  assert.match(validarOpciones(corona, ['con_fractura', 'con_fractura']), /repetir/)
  assert.match(validarOpciones({ dibujo: 'desgaste', opcion_tipo: 'grado', opciones: ['leve', 'severo'] }, ['leve', 'severo']), /una sola/)
})

test('el PDF y el dibujo reciben lo marcado junto por coma y el texto dice todos los estados separados por coma; sin nada marcado no se inventa uno', () => {
  assert.deepEqual(opcionDeLista('estado', ['con_desgaste', 'con_color']), { tipo: 'estado', valor: 'con_desgaste,con_color' })
  assert.equal(opcionDeLista('estado', []), null)
  assert.equal(opcionDeLista(null, ['ok']), null)
  assert.equal(textoOpcion('con_desgaste,con_color'), 'Con desgaste, Con color alterado')
  assert.equal(textoOpcion('severo'), 'Severo', 'una sola opción: el mismo texto de siempre')
  assert.equal(textoOpcion(null), '')
})
