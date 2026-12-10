// Pestañas, opción por condición, orden de la lista y claves de dibujo (tanda 6). Por qué importan: la asistente arma el diagnóstico con estas reglas y lo que guarda
// llega al documento del paciente; una opción que no es del hallazgo, un orden que se pierde o un dibujo que depende del nombre dejan el documento mal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CLAVES_DIBUJO, NOMBRES_CUBIERTOS_POR_ORTODONCIA, ORTODONCIA_PESTANA, PESTANAS, TEXTO_OPCION, contarPorPestana, esClaveDibujo, hallazgosDePestana, moverA, moverPorPaso,
  nombreDelItem, opcionesDe, pestanaDe, textoOpcion, validarOpcion,
} from './pestanas.ts'
import { OPCIONES_ORTODONCIA, validarDiagnostico, lineasOrtodoncia } from './diagnostico.ts'
import { nombresHallazgosOrtodoncia } from './sugerencias.ts'
import { filasDeFabrica } from './valores.ts'

/** Lee contenido/hallazgos.md igual que el script que carga el catálogo. */
function hallazgosDelContenido() {
  const md = readFileSync(new URL('../../contenido/hallazgos.md', import.meta.url), 'utf8')
  const lista = []
  let actual = null
  for (const linea of md.split('\n')) {
    if (linea.startsWith('### ')) { actual = { nombre: linea.slice(4).trim() }; lista.push(actual); continue }
    const m = actual && /^- (\w+): (.*)$/.exec(linea)
    if (m) actual[m[1]] = m[2].trim()
  }
  return lista
}
const catalogo = hallazgosDelContenido()

test('las 8 pestañas van en el orden de la referencia y todo hallazgo del catálogo pertenece a una', () => {
  assert.deepEqual(PESTANAS.map((p) => p.texto), [
    'Caries, fracturas y desgaste', 'Encías y hueso', 'Endodoncia', 'Piezas ausentes e implantes', 'Operatoria y color', 'Rehabilitación oral', 'Ortodoncia, rostro y articulación', 'Otro',
  ])
  assert.equal(catalogo.length, 60)
  for (const h of catalogo) assert.ok(PESTANAS.some((p) => p.id === h.pestana), `${h.nombre}: pestaña ${h.pestana}`)
  // una pestaña vacía le diría a la asistente que no hay nada que marcar ahí
  for (const p of PESTANAS) assert.ok(hallazgosDePestana(catalogo.map((h, i) => ({ ...h, id: String(i) })), p.id).length > 0 || p.id === ORTODONCIA_PESTANA, p.id)
  assert.equal(pestanaDe({ pestana: null }), 'otro', 'un hallazgo que la clínica agregó sin clasificar cae en Otro')
  assert.equal(pestanaDe({ pestana: 'inventada' }), 'otro')
})

test('cada opción del catálogo es un tipo conocido con valores conocidos, y sin opción marcada no se inventa ninguna', () => {
  const conOpcion = catalogo.filter((h) => h.opcion)
  assert.ok(conOpcion.length >= 15)
  for (const h of conOpcion) {
    const [tipo, lista] = h.opcion.split(':').map((s) => s.trim())
    assert.ok(['grado', 'estado', 'ubicacion'].includes(tipo), h.nombre)
    const ids = lista.split(',').map((s) => s.trim())
    assert.ok(ids.length >= 2, h.nombre)
    for (const id of ids) assert.ok(id in TEXTO_OPCION, `${h.nombre}: ${id}`)
    const o = opcionesDe({ opcion_tipo: tipo, opciones: ids })
    assert.deepEqual(o.valores.map((v) => v.id), ids)
    assert.equal(validarOpcion({ opcion_tipo: tipo, opciones: ids }, null), null, 'la opción no es obligatoria')
    assert.equal(validarOpcion({ opcion_tipo: tipo, opciones: ids }, ids[0]), null)
    assert.equal(validarOpcion({ opcion_tipo: tipo, opciones: ids }, 'inventada'), 'Esa opción no corresponde a este hallazgo')
  }
  assert.equal(opcionesDe({ opcion_tipo: null, opciones: [] }), null, 'un hallazgo sin opción no muestra nada')
  assert.equal(validarOpcion({ opciones: [] }, 'leve'), 'Esa opción no corresponde a este hallazgo')
})

test('los cuatro tipos de opción de la referencia existen: grado, estado, ubicación y cara (la cara es la bandera usa_caras)', () => {
  const tipos = new Set(catalogo.filter((h) => h.opcion).map((h) => h.opcion.split(':')[0]))
  assert.deepEqual([...tipos].sort(), ['estado', 'grado', 'ubicacion'])
  assert.ok(catalogo.some((h) => h.usa_caras === 'sí'))
  const grado = catalogo.find((h) => h.nombre === 'Periodontitis')
  assert.equal(grado.opcion, 'grado: leve, moderado, severo')
  assert.equal(textoOpcion('severo'), 'Severo')
  assert.equal(textoOpcion(null), '')
})

test('el diagnóstico libre ("Otro") lleva nombre y deja los dientes opcionales; un hallazgo común sigue pidiendo diente', () => {
  const libre = catalogo.find((h) => h.libre === 'sí')
  assert.equal(libre.nombre, 'Otro diagnóstico')
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false, libre: true }, [], []), null)
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false, libre: true }, [11, 12], []), null)
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false, libre: true }, [19], []), 'El diente 19 no existe en la numeración FDI')
  assert.equal(validarDiagnostico({ usa_dientes: true, usa_caras: false }, [], []), 'Elija al menos un diente')
  assert.equal(nombreDelItem({ nombre_libre: '  Quiste  ' }, { nombre: 'Otro diagnóstico' }), 'Quiste')
  assert.equal(nombreDelItem({ nombre_libre: null }, { nombre: 'Caries' }), 'Caries')
  assert.equal(nombreDelItem({ nombre_libre: null }, undefined), 'Hallazgo')
})

test('la ortodoncia no repite como hallazgo suelto lo que ya cubren sus listas, y los nombres cubiertos son los que usan las sugerencias', () => {
  const O = OPCIONES_ORTODONCIA
  const todo = { clase: 'II', problemas: O.problemas.map((p) => p.id), perfil: 'convexo', atm: O.atm.map((a) => a.id), cara_inferior: 'corta' }
  for (const n of nombresHallazgosOrtodoncia(todo)) assert.ok(NOMBRES_CUBIERTOS_POR_ORTODONCIA.includes(n), n)
  const lista = catalogo.map((h, i) => ({ ...h, id: String(i) }))
  const enOrto = hallazgosDePestana(lista, ORTODONCIA_PESTANA).map((h) => h.nombre)
  for (const n of NOMBRES_CUBIERTOS_POR_ORTODONCIA) assert.ok(catalogo.some((h) => h.nombre === n), `${n} existe en el catálogo`)
  for (const n of NOMBRES_CUBIERTOS_POR_ORTODONCIA) assert.ok(!enOrto.includes(n), n)
  assert.ok(enOrto.includes('Diente rotado (giroversión)'), 'lo que sí se marca en un diente se sigue ofreciendo')
  assert.ok(lineasOrtodoncia(todo).includes('Parte inferior de la cara corta'))
})

test('contar por pestaña suma las líneas de ortodoncia a su pestaña y manda un hallazgo desconocido a Otro', () => {
  const hs = [{ id: 'a', nombre: 'Caries', pestana: 'caries_fracturas' }, { id: 'b', nombre: 'Gingivitis', pestana: 'encias_hueso' }]
  const c = contarPorPestana([{ hallazgo_id: 'a' }, { hallazgo_id: 'a' }, { hallazgo_id: 'b' }, { hallazgo_id: 'borrado' }], hs, 3)
  assert.equal(c.caries_fracturas, 2)
  assert.equal(c.encias_hueso, 1)
  assert.equal(c.ortodoncia_rostro_atm, 3)
  assert.equal(c.otro, 1)
})

test('reordenar mueve un solo elemento y no pierde ni repite ninguno (el orden que se guarda es la lista entera)', () => {
  const l = ['a', 'b', 'c', 'd']
  assert.deepEqual(moverA(l, 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moverA(l, 3, 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(moverPorPaso(l, 1, -1), ['b', 'a', 'c', 'd'])
  assert.deepEqual(moverPorPaso(l, 1, 1), ['a', 'c', 'b', 'd'])
  assert.deepEqual(moverPorPaso(l, 0, -1), l, 'el primero no sube')
  assert.deepEqual(moverPorPaso(l, 3, 1), l, 'el último no baja')
  assert.deepEqual(moverA(l, 1, 9), l)
  assert.deepEqual(l, ['a', 'b', 'c', 'd'], 'no cambia la lista original')
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) assert.deepEqual([...moverA(l, i, j)].sort(), l)
})

test('las claves de dibujo son cortas y fijas: todas las del catálogo, de Valores y de los tratamientos existen, y ninguna depende del nombre', () => {
  for (const c of CLAVES_DIBUJO) assert.match(c, /^[a-z][a-z0-9_]{0,23}$/, c)
  assert.equal(new Set(CLAVES_DIBUJO).size, CLAVES_DIBUJO.length)
  for (const h of catalogo.filter((x) => x.dibujo)) assert.ok(esClaveDibujo(h.dibujo), `${h.nombre}: ${h.dibujo}`)
  for (const clave of ['caries', 'ausente', 'corona', 'implante', 'conductos', 'restauracion']) assert.ok(esClaveDibujo(clave), clave)
  assert.equal(esClaveDibujo('Caries'), false)
  assert.equal(esClaveDibujo(null), false)
  const trat = readFileSync(new URL('../../contenido/tratamientos.md', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('- dibujo: ')).map((l) => l.slice(10).trim())
  assert.ok(trat.length >= 15)
  for (const c of trat) assert.ok(esClaveDibujo(c), `tratamientos.md: ${c}`)
  const fabrica = filasDeFabrica().filter((f) => f.dibujo)
  assert.ok(fabrica.length >= 25)
  for (const f of fabrica) assert.ok(esClaveDibujo(f.dibujo), `Valores: ${f.tipo} ${f.dibujo}`)
  assert.equal(filasDeFabrica().find((f) => f.tipo === 'Restauración' && f.subtipo === '2').dibujo, 'restauracion', 'las 5 filas de Restauración comparten la clave')
  // las condiciones de la referencia que se dibujan tienen clave: ausente, implante, corona, endodoncia, fractura, periodontitis, impactado, caries
  const clave = (n) => catalogo.find((h) => h.nombre === n)?.dibujo
  assert.deepEqual(['Diente ausente', 'Implante existente', 'Corona existente', 'Diente con tratamiento de nervio previo', 'Diente fracturado o fisurado', 'Periodontitis', 'Diente retenido o impactado', 'Caries'].map(clave),
    ['ausente', 'implante', 'corona', 'conductos', 'fractura', 'hueso', 'impactado', 'caries'])
})
