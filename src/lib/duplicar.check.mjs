import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicarPlan, itemParaInsertar, nombreDeCopia, planParaInsertar } from './duplicar.ts'

const origen = {
  clinica_id: 'cli', paciente_id: 'pac', nombre: 'Plan REA Caso A', vigencia_dias: 30,
  descuento_nombre: 'Pago de contado', descuento_tipo: 'porcentaje', descuento_valor: 10, anexos_elegidos: ['anexo-1'],
}

test('el nombre de la copia siempre agrega (copia), también si ya era una copia', () => {
  assert.equal(nombreDeCopia('Plan REA Caso A'), 'Plan REA Caso A (copia)')
  assert.equal(nombreDeCopia('  Plan REA Caso A (copia)  '), 'Plan REA Caso A (copia) (copia)')
  assert.equal(nombreDeCopia('   '), 'Plan de tratamiento (copia)')
})

test('lo que se inserta conserva descuento, vigencia, paciente y anexos, y no lleva estado ni número', () => {
  const fila = planParaInsertar(origen)
  assert.equal(fila.nombre, 'Plan REA Caso A (copia)')
  assert.equal(fila.paciente_id, 'pac')
  assert.equal(fila.vigencia_dias, 30)
  assert.equal(fila.descuento_valor, 10)
  assert.deepEqual(fila.anexos_elegidos, ['anexo-1'])
  assert.equal('estado' in fila, false)
  assert.equal('numero' in fila, false)
  assert.equal('token' in fila, false)
  assert.equal('aprobado_en' in fila, false)
  assert.equal('enviado_en' in fila, false)
})

test('un anexo vacío se copia vacío (no vuelve a la elección de fábrica) y null se queda null', () => {
  assert.deepEqual(planParaInsertar({ ...origen, anexos_elegidos: [] }).anexos_elegidos, [])
  assert.equal(planParaInsertar({ ...origen, anexos_elegidos: null }).anexos_elegidos, null)
})

test('la línea copiada conserva dientes, cuotas, descuento, nota y la línea libre', () => {
  const item = itemParaInsertar({
    etapa_id: 'e1', tratamiento_id: null, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1,
    dientes: [47], opcional: true, prima: 4000, mensualidad: 50000, meses: 24, orden: 2,
    descuento_nombre: 'Contado', descuento_tipo: 'monto', descuento_valor: 5000, nota: 'Incluye controles',
  }, 'e-nueva', 'cli')
  assert.equal(item.etapa_id, 'e-nueva')
  assert.equal(item.tratamiento_id, null)
  assert.deepEqual(item.dientes, [47])
  assert.equal(item.meses, 24)
  assert.equal(item.nota, 'Incluye controles')
  assert.equal(item.opcional, true)
})

test('la copia conserva el texto del total (es del plan) pero no la fecha de realización de cada línea (era una fecha de aquel plan)', () => {
  assert.equal(planParaInsertar({ ...origen, texto_total: 'Inversión en su sonrisa' }).texto_total, 'Inversión en su sonrisa')
  assert.equal(planParaInsertar(origen).texto_total, null, 'un plan de antes de la migración no trae la columna: queda sin texto, no "undefined"')
  const item = itemParaInsertar({
    etapa_id: 'e1', tratamiento_id: null, nombre: 'Valoración', unidad: 'unidad', precio: 25000, cantidad: 1, dientes: [], opcional: false, prima: null, mensualidad: null, meses: null, orden: 1,
    descuento_nombre: null, descuento_tipo: null, descuento_valor: null, nota: null, dibujo: null, fecha_realizacion: '2027-03-12',
  }, 'e-nueva', 'cli')
  assert.equal('fecha_realizacion' in item, false)
})

const plan = () => ({ data: origen, error: null })
const etapas = () => ({ data: [{ id: 'e1', orden: 1, nombre: 'Etapa 1', descripcion: null, descuento_nombre: null, descuento_tipo: null, descuento_valor: null }], error: null })
const items = () => ({
  data: [{
    etapa_id: 'e1', tratamiento_id: 't1', nombre: 'Resina', unidad: 'diente', precio: 30000, cantidad: 1, dientes: [47], opcional: false,
    prima: null, mensualidad: null, meses: null, orden: 1, descuento_nombre: null, descuento_tipo: null, descuento_valor: null, nota: null,
  }],
  error: null,
})
const diagnosticos = () => ({
  data: [{ hallazgo_id: 'h1', dientes: [47], caras: ['oclusal'], observaciones: 'Caries', nota_interna: 'resina', creado_en: '2026-11-01T00:00:00Z' }],
  error: null,
})
const ortodoncia = () => ({ data: { clase: 'II', problemas: ['apinamiento'], perfil: null, atm: [], observaciones: null }, error: null })

function cliente(parcial = {}) {
  const llamadas = { items: 0, diag: 0, orto: 0, archivados: [] }
  const base = {
    plan, etapas, items: async () => { llamadas.items += 1; return items() }, diagnosticos, ortodoncia,
    fotos: async () => ({ data: parcial.fotos ?? [], error: null }),
    insertarFotos: async (filas) => { llamadas.fotosFilas = filas; return { data: null, error: parcial.fallaFotos ? { m: 1 } : null } },
    insertarPlan: async (fila) => ({ data: { id: 'nuevo', nombre: fila.nombre }, error: null }),
    insertarEtapa: async () => ({ data: { id: 'e-nueva' }, error: null }),
    insertarItems: async (filas) => { llamadas.itemsFilas = filas; return { data: null, error: parcial.fallaItems ? { m: 1 } : null } },
    insertarDiagnosticos: async (filas) => { llamadas.diagFilas = filas; return { data: null, error: null } },
    insertarOrtodoncia: async (fila) => { llamadas.ortoFila = fila; return { data: null, error: null } },
    archivar: async (id) => { llamadas.archivados.push(id); return { data: null, error: null } },
    ...parcial.cliente,
  }
  return { cliente: base, llamadas }
}

test('duplicar copia diagnóstico, pieza, nota interna, cuotas ausentes y ortodoncia, y deja el plan en el id nuevo', async () => {
  const { cliente: c, llamadas } = cliente()
  const r = await duplicarPlan(c, 'p1')
  assert.deepEqual(r, { ok: true, id: 'nuevo', nombre: 'Plan REA Caso A (copia)' })
  assert.equal(llamadas.itemsFilas[0].dientes[0], 47)
  assert.equal(llamadas.itemsFilas[0].etapa_id, 'e-nueva')
  assert.equal(llamadas.diagFilas[0].nota_interna, 'resina')
  assert.equal(llamadas.diagFilas[0].creado_en, '2026-11-01T00:00:00Z')
  assert.equal(llamadas.ortoFila.clase, 'II')
  assert.deepEqual(llamadas.archivados, [])
})

test('si fallan los ítems, archiva el plan nuevo para no dejarlo a medias', async () => {
  const { cliente: c, llamadas } = cliente({ fallaItems: true })
  const r = await duplicarPlan(c, 'p1')
  assert.deepEqual(r, { ok: false })
  assert.deepEqual(llamadas.archivados, ['nuevo'])
})

test('si falla un paso y tampoco se pudo archivar la copia, avisa que quedó incompleta para que la persona la archive a mano', async () => {
  const { cliente: c } = cliente({ fallaItems: true, cliente: { archivar: async () => ({ data: null, error: { m: 1 } }) } })
  assert.deepEqual(await duplicarPlan(c, 'p1'), { ok: false, incompleta: true })
})

test('sin ortodoncia no inserta esa fila; un plan que no existe no crea nada', async () => {
  const { cliente: c, llamadas } = cliente()
  c.ortodoncia = async () => ({ data: null, error: null })
  const r = await duplicarPlan(c, 'p1')
  assert.equal(r.ok, true)
  assert.equal(llamadas.ortoFila, undefined)

  const vacio = cliente()
  vacio.cliente.plan = async () => ({ data: null, error: null })
  vacio.cliente.insertarPlan = async () => { throw new Error('no debía crear') }
  assert.deepEqual(await duplicarPlan(vacio.cliente, 'no'), { ok: false })
})

test('duplicar copia cómo se ve el documento (interruptores, color, formato de fotos) y las fotos, que apuntan al mismo archivo privado: la copia es el mismo caso con otro nombre', async () => {
  const conReporte = { ...origen, reporte: { precios: false }, color_documento: '#1D5BBF', fotos_formato: 'juego_clinico', fotos_titulo: 'Fotos de inicio' }
  const fila = planParaInsertar(conReporte)
  assert.deepEqual(fila.reporte, { precios: false })
  assert.equal(fila.color_documento, '#1D5BBF')
  assert.equal(fila.fotos_formato, 'juego_clinico')
  assert.equal(fila.fotos_titulo, 'Fotos de inicio')
  const vacia = planParaInsertar(origen)
  assert.deepEqual([vacia.reporte, vacia.color_documento, vacia.fotos_formato, vacia.fotos_titulo], [{}, null, null, null], 'un plan de antes de la migración no trae las columnas: queda como siempre')
  const { cliente: c, llamadas } = cliente({ fotos: [{ casilla: 0, ruta: 'cli/plan/a.jpg', descripcion: 'Antes' }, { casilla: 3, ruta: 'cli/plan/b.jpg', descripcion: null }] })
  const r = await duplicarPlan(c, 'p1')
  assert.equal(r.ok, true)
  assert.deepEqual(llamadas.fotosFilas.map((f) => [f.plan_id, f.casilla, f.ruta, f.descripcion]), [['nuevo', 0, 'cli/plan/a.jpg', 'Antes'], ['nuevo', 3, 'cli/plan/b.jpg', null]])
})

test('si las fotos no se pueden copiar, la copia a medias se archiva (nunca queda un plan sin las fotos del caso)', async () => {
  const { cliente: c, llamadas } = cliente({ fotos: [{ casilla: 0, ruta: 'cli/plan/a.jpg', descripcion: null }], fallaFotos: true })
  assert.deepEqual(await duplicarPlan(c, 'p1'), { ok: false })
  assert.deepEqual(llamadas.archivados, ['nuevo'])
})

test('duplicar copia todos los estados marcados (regla) y la rueda 360 tocada a mano (§2): sin esto la copia perdería un estado o apagaría un sector sin avisar', async () => {
  const rueda = { ausentes: null, caries: false, encias: null, esmalte: null, tratamientos: null, oclusion: true, posicion: null, oscuras: null }
  let insertada
  const { cliente: c, llamadas } = cliente({ cliente: {
    diagnosticos: async () => ({ data: [{ hallazgo_id: 'h1', dientes: [14], caras: [], observaciones: null, nota_interna: null, opcion: 'con_desgaste', opciones: ['con_desgaste', 'con_fractura'], nombre_libre: null, orden: 1, creado_en: '2026-11-01T00:00:00Z' }], error: null }),
    ruedaManual: async () => ({ data: rueda, error: null }),
    insertarRueda: async (fila) => { insertada = fila; return { data: null, error: null } },
  } })
  assert.equal((await duplicarPlan(c, 'p1')).ok, true)
  assert.deepEqual(llamadas.diagFilas[0].opciones, ['con_desgaste', 'con_fractura'])
  assert.deepEqual([insertada.plan_id, insertada.oclusion, insertada.caries, insertada.encias], ['nuevo', true, false, null])
})

test('un plan viejo (diagnóstico con solo `opcion`) se copia como lista de uno', async () => {
  const { cliente: c, llamadas } = cliente({ cliente: { diagnosticos: async () => ({ data: [{ hallazgo_id: 'h1', dientes: [], caras: [], observaciones: null, nota_interna: null, opcion: 'severo', nombre_libre: null, orden: 1, creado_en: 'x' }], error: null }) } })
  await duplicarPlan(c, 'p1')
  assert.deepEqual(llamadas.diagFilas[0].opciones, ['severo'])
})
