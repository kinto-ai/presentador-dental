// Precios por tipo y subtipo (tanda 4). El plan toma el precio del subtipo elegido; si falta, dice "Sin precio" y no inventa un monto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  arbol, buscarParaElPlan, conPrecioEfectivo, GRUPO_SIN_ESPECIALIDAD, opcionesPorEspecialidad, filasDeFabrica, lineaAlElegir, nombreLinea, pendientesDeGuardar, precioValido, textoDePrecio,
} from './valores.ts'

const fabrica = filasDeFabrica()
const metal = fabrica.find((f) => f.subtipo === 'Brackets metálicos')
const ceramica = fabrica.find((f) => f.subtipo === 'Brackets cerámicos')

const TRATAMIENTOS = [
  { id: 't-metal', grupo: 'Ortodoncia', nombre: 'Ortodoncia con brackets metálicos', unidad: 'cuotas', precio: 1_300_000 },
  { id: 't-ceramica', grupo: 'Ortodoncia', nombre: 'Ortodoncia con brackets estéticos', unidad: 'cuotas', precio: 1_685_000 },
  { id: 't-resina', grupo: 'Restauraciones', nombre: 'Resina simple', unidad: 'diente', precio: 50_000 },
  { id: 't-placa', grupo: 'Función', nombre: 'Placa de descanso (miorrelajante)', unidad: 'unidad', precio: 145_000 },
]

/** Filas como las guarda la base (las ligadas sin precio propio) y luego con el precio efectivo, como las usa la app. */
function filasConPrecio(catalogo = TRATAMIENTOS) {
  const porNombre = new Map(TRATAMIENTOS.map((t) => [t.nombre, t]))
  const crudas = fabrica.map((f) => {
    const t = f.enlace ? porNombre.get(f.enlace) : undefined
    return { ...f, id: f.orden, tratamientoId: t?.id ?? null, precio: null, unidad: t?.unidad ?? f.unidad }
  })
  return conPrecioEfectivo(crudas, catalogo.map((t) => ({ id: t.id, precio: t.precio, precio_es_ejemplo: true })))
}

test('la lista de fábrica trae los tipos del recorrido, con subtipos, y brackets metálicos no es lo mismo que cerámicos', () => {
  const tipos = arbol(filasConPrecio()).map((t) => t.tipo)
  assert.equal(tipos[0], 'Ajustes oclusales')
  assert.equal(tipos.at(-1), 'Tratamiento endodóntico')
  assert.ok(tipos.indexOf('Aparatos fijos') < tipos.indexOf('Blanqueamiento externo'))
  assert.equal(new Set(tipos).size, tipos.length, 'cada tipo aparece una sola vez')
  const aparatos = arbol(filasConPrecio()).find((t) => t.tipo === 'Aparatos fijos')
  assert.deepEqual(aparatos.subtipos.map((s) => s.subtipo), ['Brackets', 'Brackets metálicos', 'Brackets cerámicos'])
  assert.equal(metal.enlace, 'Ortodoncia con brackets metálicos')
  assert.equal(ceramica.enlace, 'Ortodoncia con brackets estéticos')
  assert.notEqual(metal.enlace, ceramica.enlace)
  const desdentados = arbol(filasConPrecio()).find((t) => t.tipo === 'Implante en desdentados')
  assert.equal(desdentados.subtipos.length, 14)
  assert.equal(desdentados.subtipos[0].eje, 'Tipo')
  assert.equal(arbol(filasConPrecio()).find((t) => t.tipo === 'Restauración').subtipos[0].eje, 'Número de caras')
  assert.equal(arbol(filasConPrecio()).find((t) => t.tipo === 'Prótesis').subtipos[0].eje, 'Material')
  assert.equal(arbol(filasConPrecio()).find((t) => t.tipo === 'Tratamiento endodóntico').subtipos[0].eje, 'Conductos')
})

test('sin precio se lee así, y un precio se ve en colones', () => {
  assert.equal(textoDePrecio(null), 'Sin precio')
  assert.equal(textoDePrecio(1_200_000), '₡1.200.000')
})

test('el precio guardado es mayor que cero; vacío significa sin precio; el negativo no se acepta', () => {
  assert.deepEqual(precioValido(''), { ok: true, precio: null })
  assert.deepEqual(precioValido('  '), { ok: true, precio: null })
  assert.deepEqual(precioValido('1600000'), { ok: true, precio: 1_600_000 })
  assert.deepEqual(precioValido('₡1.600.000'), { ok: true, precio: 1_600_000 })
  assert.equal(precioValido('0').ok, false)
  assert.equal(precioValido('-500').ok, false)
  assert.match(precioValido('-500').error, /negativ/i)
  assert.equal(precioValido('1000000000000').ok, false)
})

test('al elegir un subtipo ligado el plan usa el precio del catálogo (un solo lugar), y cambia cuando el catálogo cambia', () => {
  const nuevo = TRATAMIENTOS.map((t) => (t.id === 't-ceramica' ? { ...t, precio: 1_600_000 } : t))
  const filas = filasConPrecio(nuevo)
  const ceramicaFila = filas.find((f) => f.subtipo === 'Brackets cerámicos')
  assert.equal(filasConPrecio().find((f) => f.subtipo === 'Brackets cerámicos').precio, 1_685_000, 'antes del cambio, el precio de siempre')
  const opciones = buscarParaElPlan('cerámicos', filas, TRATAMIENTOS)
  assert.equal(opciones.length, 1)
  assert.equal(opciones[0].titulo, 'Brackets cerámicos')
  assert.equal(opciones[0].detalle, 'Aparatos fijos')
  assert.equal(opciones[0].precio, 1_600_000)
  const linea = lineaAlElegir(opciones[0])
  assert.equal(linea.ok, true)
  assert.equal(linea.linea.precio, 1_600_000)
  assert.equal(linea.linea.nombre, 'Ortodoncia con brackets estéticos')
  assert.equal(linea.linea.tratamientoId, 't-ceramica')
  assert.equal(linea.linea.unidad, 'cuotas')
  assert.equal(ceramicaFila.precio, 1_600_000)
})

test('brackets ofrece los tres subtipos y no agrega el tipo como si tuviera un solo precio', () => {
  const titulos = buscarParaElPlan('brackets', filasConPrecio(), TRATAMIENTOS).map((o) => o.titulo)
  assert.deepEqual(titulos, ['Brackets', 'Brackets metálicos', 'Brackets cerámicos'])
})

test('un subtipo sin precio no inventa el monto del catálogo ni se puede agregar', () => {
  const generico = buscarParaElPlan('brackets', filasConPrecio(), TRATAMIENTOS).find((o) => o.titulo === 'Brackets')
  assert.equal(generico.precio, null)
  assert.equal(textoDePrecio(generico.precio), 'Sin precio')
  const linea = lineaAlElegir(generico)
  assert.deepEqual(linea, { ok: false, motivo: 'sin-precio' })
})

test('un tratamiento del catálogo que no está en Valores se sigue pudiendo buscar', () => {
  const r = buscarParaElPlan('placa', filasConPrecio(), TRATAMIENTOS)
  assert.equal(r.length, 1)
  assert.equal(r[0].titulo, 'Placa de descanso (miorrelajante)')
  assert.equal(r[0].precio, 145_000)
  assert.equal(lineaAlElegir(r[0]).linea.tratamientoId, 't-placa')
})

test('una fila ligada nunca usa un precio propio crudo, y la marca de ejemplo viene del catálogo; sin enlace, el precio es el suyo', () => {
  const crudas = [
    { id: 1, tipo: 'A', subtipo: null, eje: null, orden: 1, unidad: 'unidad', precio: 999, tratamientoId: 't-resina' },
    { id: 2, tipo: 'B', subtipo: null, eje: null, orden: 2, unidad: 'unidad', precio: 70_000, tratamientoId: null },
    { id: 3, tipo: 'C', subtipo: null, eje: null, orden: 3, unidad: 'unidad', precio: null, tratamientoId: 't-cero' },
    { id: 4, tipo: 'D', subtipo: null, eje: null, orden: 4, unidad: 'unidad', precio: null, tratamientoId: 't-borrado' },
  ]
  const r = conPrecioEfectivo(crudas, [{ id: 't-resina', precio: 50_000, precio_es_ejemplo: true }, { id: 't-cero', precio: 0, precio_es_ejemplo: false }])
  assert.deepEqual(r.map((f) => [f.precio, f.esEjemplo]), [[50_000, true], [70_000, false], [null, false], [null, false]])
})

test('una fila ligada a un tratamiento ARCHIVADO se marca archivada y sin precio: la pantalla la deja solo para leer en vez de aceptar una edición que la base no puede aplicar', () => {
  const crudas = [
    { id: 1, tipo: 'A', subtipo: null, eje: null, orden: 1, unidad: 'unidad', precio: null, tratamientoId: 't-archivado' },
    { id: 2, tipo: 'B', subtipo: null, eje: null, orden: 2, unidad: 'unidad', precio: null, tratamientoId: 't-vivo' },
    { id: 3, tipo: 'C', subtipo: null, eje: null, orden: 3, unidad: 'unidad', precio: 5, tratamientoId: null },
  ]
  const r = conPrecioEfectivo(crudas, [{ id: 't-archivado', precio: 90_000, precio_es_ejemplo: true, borrado_en: '2026-11-15T00:00:00Z' }, { id: 't-vivo', precio: 70_000, precio_es_ejemplo: false, borrado_en: null }])
  assert.deepEqual(r.map((f) => [f.precio, f.esEjemplo, f.archivado]), [[null, false, true], [70_000, false, false], [5, false, false]])
  assert.equal(r[0].precioArchivado, 90_000, 'la fila archivada guarda el precio que tenía para mostrarlo atenuado, sin que se pueda agregar a un plan (su precio efectivo sigue null)')
})

test('el nombre de la línea de una fila sin enlace lo lee el paciente: sin raya larga ni número suelto', () => {
  assert.equal(nombreLinea({ tipo: 'Restauración', subtipo: '2', eje: 'Número de caras' }), 'Restauración, 2 caras')
  assert.equal(nombreLinea({ tipo: 'Restauración', subtipo: '1', eje: 'Número de caras' }), 'Restauración, 1 cara')
  assert.equal(nombreLinea({ tipo: 'Tratamiento endodóntico', subtipo: '2', eje: 'Conductos' }), 'Tratamiento endodóntico, 2 conductos')
  assert.equal(nombreLinea({ tipo: 'Tratamiento endodóntico', subtipo: '1', eje: 'Conductos' }), 'Tratamiento endodóntico, 1 conducto')
  assert.equal(nombreLinea({ tipo: 'Prótesis', subtipo: 'Acrílico', eje: 'Material' }), 'Prótesis, Acrílico')
  assert.equal(nombreLinea({ tipo: 'Corona', subtipo: null, eje: null }), 'Corona')
  // En el buscador del plan el subtipo también se lee entero: un «2» suelto no le dice nada al doctor.
  const opcion = buscarParaElPlan('restauración', filasConPrecio(), TRATAMIENTOS).find((o) => o.titulo === '2 caras')
  assert.equal(opcion.nombreLinea, 'Restauración, 2 caras')
})

test('los 4 enlaces que no eran el mismo tratamiento se quitaron (flúor y endodoncia 1, 2 y 3) hasta confirmarlos con el doctor', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/0027_valores.sql', import.meta.url), 'utf8')
  assert.equal(fabrica.find((f) => f.tipo === 'Aplicación de flúor tópico').enlace, null)
  for (const f of fabrica.filter((f) => f.tipo === 'Tratamiento endodóntico')) assert.equal(f.enlace, null, `endodoncia ${f.subtipo}`)
  assert.ok(!/Limpieza con flúor|Endodoncia en (diente anterior|premolar|molar)/.test(sql))
  assert.equal(fabrica.find((f) => f.tipo === 'Restauración' && f.subtipo === '1').enlace, 'Resina simple', 'los demás enlaces se quedan')
})

test('guardar solo manda las filas cuyo precio cambió', () => {
  const filas = filasConPrecio()
  const metalFila = filas.find((f) => f.subtipo === 'Brackets metálicos')
  const borrador = { [metalFila.id]: 1_250_000, [filas[0].id]: filas[0].precio }
  const pendientes = pendientesDeGuardar(filas, borrador)
  assert.deepEqual(pendientes, [{ id: metalFila.id, precio: 1_250_000, tratamientoId: 't-metal' }])
})

test('la migración siembra los mismos tipos y subtipos, y solo el doctor edita el precio', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/0027_valores.sql', import.meta.url), 'utf8').replaceAll('null::text', 'null')
  for (const f of fabrica) {
    const celda = (s) => (s == null ? 'null' : `'${s}'`)
    const fragmento = `(${celda(f.tipo)}, ${celda(f.subtipo)}, ${celda(f.eje)}, ${f.orden},`
    assert.ok(sql.includes(fragmento), fragmento)
  }
  assert.match(sql, /precio is null or \(precio > 0/)
  assert.match(sql, /valores_editar[\s\S]*es_doctor\(clinica_id\)/)
  assert.match(sql, /cargar_valores_base/)
  assert.match(sql, /check \(tratamiento_id is null or precio is null\)/, 'una fila ligada no guarda precio propio')
})

test('la clave de dibujo de la fila (o la del tratamiento ligado) viaja a la línea del plan, venga de Valores o del catálogo', () => {
  const restauracion = buscarParaElPlan('restauración', filasConPrecio(), TRATAMIENTOS).find((o) => o.titulo === '1 cara') // la única con precio: enlaza a Resina simple
  assert.equal(restauracion.dibujo, 'restauracion')
  assert.equal(lineaAlElegir(restauracion).linea.dibujo, 'restauracion')
  // sin clave en Valores se usa la del tratamiento del catálogo; sin ninguna, null (no se inventa un dibujo)
  const catalogo = [...TRATAMIENTOS.map((t) => (t.id === 't-placa' ? { ...t, dibujo: 'placa' } : t))]
  const placa = buscarParaElPlan('placa', filasConPrecio(), catalogo)[0]
  assert.equal(placa.dibujo, 'placa')
  assert.equal(lineaAlElegir(placa).linea.dibujo, 'placa')
  const sin = buscarParaElPlan('resina simple', [], TRATAMIENTOS).find((o) => o.clave === 'cat:t-resina')
  assert.equal(sin.dibujo, null)
  assert.equal(lineaAlElegir(sin).linea.dibujo, null)
  // la fila de fábrica de un tipo sin dibujo (Ajustes oclusales) no trae clave
  assert.equal(fabrica.find((f) => f.tipo === 'Ajustes oclusales').dibujo, null)
})

test('la migración 0029 siembra la misma lista de Valores con su clave de dibujo y la lleva a las clínicas que ya existían', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/0029_diagnostico_por_pestanas.sql', import.meta.url), 'utf8')
  for (const f of fabrica) {
    const celda = (s) => (s == null ? 'null::text' : `'${s}'`)
    assert.ok(sql.includes(`(${celda(f.tipo)}, ${celda(f.subtipo)}, ${celda(f.eje)}, ${f.orden}, '${f.unidad}', ${celda(f.enlace)}, ${celda(f.dibujo)})`), `${f.tipo} ${f.subtipo}`)
  }
  assert.match(sql, /x\.dibujo is null/, 'una fila que ya tiene clave no se pisa')
})

test('las pestañas de especialidad usan el grupo del catálogo, no inventan otro, y lo que no tiene tratamiento va a la última pestaña', () => {
  const porGrupo = opcionesPorEspecialidad(filasConPrecio(), TRATAMIENTOS)
  const nombres = porGrupo.map((g) => g.grupo)
  assert.deepEqual(nombres.filter((n) => n !== GRUPO_SIN_ESPECIALIDAD).sort(), ['Función', 'Ortodoncia', 'Restauraciones'], 'solo los grupos que ya tiene el catálogo')
  assert.equal(nombres.at(-1), GRUPO_SIN_ESPECIALIDAD)
  const orto = porGrupo.find((g) => g.grupo === 'Ortodoncia').opciones.map((o) => o.titulo)
  assert.ok(orto.includes('Brackets metálicos') && orto.includes('Brackets cerámicos'), 'las filas de Valores ligadas caen en el grupo de su tratamiento')
  assert.ok(porGrupo.every((g) => g.opciones.length > 0), 'no hay pestañas vacías')
})

test('mirar por pestañas y buscar ofrecen lo mismo: ninguna opción desaparece ni se repite, y el precio es el mismo', () => {
  const filas = filasConPrecio()
  const porGrupo = opcionesPorEspecialidad(filas, TRATAMIENTOS).flatMap((g) => g.opciones)
  assert.equal(new Set(porGrupo.map((o) => o.clave)).size, porGrupo.length, 'sin repetidas')
  const buscada = buscarParaElPlan('placa', filas, TRATAMIENTOS)[0]
  const enPestana = porGrupo.find((o) => o.clave === buscada.clave)
  assert.deepEqual([enPestana.precio, enPestana.nombreLinea, enPestana.tratamientoId], [buscada.precio, buscada.nombreLinea, buscada.tratamientoId], 'agregar desde una pestaña pone el mismo precio que desde el buscador')
  assert.equal(enPestana.grupo, 'Función')
})
