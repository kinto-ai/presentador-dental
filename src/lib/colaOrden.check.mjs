// La cola que guarda el orden de la lista del diagnóstico. Por qué importa: la asistente reordena con dos toques seguidos y, si la red falla, la pantalla no puede
// quedar distinta de lo guardado sin avisar: el documento que firma la clínica sale en el orden guardado, no en el que ella cree haber dejado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ajustarALosVivos, crearColaOrden } from './colaOrden.ts'

// Una "base" falsa: guarda la última lista recibida y deja decidir cuándo y cómo responde cada envío.
function entorno({ vivos = ['a', 'b', 'c'] } = {}) {
  const e = { vivos: [...vivos], base: [...vivos], enviadas: [], recargas: 0, pantalla: null, esperas: [], fallar: () => false }
  const cola = crearColaOrden({
    idsVivos: () => e.vivos,
    enviar: (ids) => new Promise((resolver) => {
      const n = e.enviadas.length
      e.enviadas.push(ids)
      const terminar = () => {
        // la base rechaza una lista que no es exactamente la de sus diagnósticos, como la función reordenar_diagnosticos
        const coincide = [...ids].sort().join() === [...e.vivosEnBase ?? e.vivos].sort().join()
        const ok = coincide && !e.fallar(n)
        if (ok) e.base = [...ids]
        resolver(ok)
      }
      e.esperas.push(terminar)
      if (!e.manual) terminar()
    }),
    recargar: async () => { e.recargas++; e.pantalla = [...e.base]; return true },
    recargaFallo: () => { e.recargaFallo = (e.recargaFallo ?? 0) + 1 },
  })
  return { e, cola }
}

test('toques seguidos: solo se guarda la ÚLTIMA lista, nunca una intermedia que llegue después y la pise', async () => {
  const { e, cola } = entorno()
  e.manual = true
  const t1 = cola.encolar(['b', 'a', 'c'])
  cola.encolar(['b', 'c', 'a']) // llega mientras la primera viaja
  const t3 = cola.encolar(['c', 'b', 'a']) // y otra más: la anterior no se manda nunca
  e.esperas.shift()() // termina la primera
  await new Promise((r) => setImmediate(r))
  e.esperas.shift()() // termina la que quedó
  await Promise.all([t1, t3])
  assert.deepEqual(e.enviadas, [['b', 'a', 'c'], ['c', 'b', 'a']])
  assert.deepEqual(e.base, ['c', 'b', 'a'], 'queda guardada la última')
  assert.equal(e.recargas, 0)
})

test('si el guardado falla, la pantalla se recarga con lo que quedó en la base, UNA vez y solo cuando la cola ya se vació', async () => {
  const { e, cola } = entorno()
  e.manual = true
  e.fallar = () => true
  const t = cola.encolar(['b', 'a', 'c'])
  cola.encolar(['c', 'a', 'b'])
  e.esperas.shift()() // falla el primero; todavía hay uno pendiente: no se recarga aún
  await new Promise((r) => setImmediate(r))
  assert.equal(e.recargas, 0, 'recargar en medio pisaría el toque que sigue')
  e.esperas.shift()() // falla el último
  await t
  assert.equal(e.recargas, 1)
  assert.deepEqual(e.pantalla, ['a', 'b', 'c'], 'la pantalla vuelve a lo guardado de verdad')
})

test('una racha que falla se recarga; la siguiente, que guarda bien, no necesita recargar', async () => {
  const { e, cola } = entorno()
  e.fallar = (n) => n === 0
  await cola.encolar(['b', 'a', 'c'])
  await cola.encolar(['c', 'b', 'a'])
  assert.deepEqual(e.base, ['c', 'b', 'a'])
  assert.equal(e.recargas, 1)
  assert.deepEqual(e.pantalla, ['a', 'b', 'c'], 'la primera racha falló y se recargó con lo que había; la segunda guardó bien y no recargó')
})

test('agregar un diagnóstico mientras el orden se guarda no da el error falso "La lista no coincide": la lista se ajusta a los que hay y el nuevo va al final', async () => {
  const { e, cola } = entorno()
  e.vivos = ['a', 'b', 'c', 'd'] // la asistente agregó "d" justo antes de que se mande la lista que pidió con 3
  e.vivosEnBase = ['a', 'b', 'c', 'd']
  await cola.encolar(['c', 'b', 'a'])
  assert.deepEqual(e.enviadas, [['c', 'b', 'a', 'd']])
  assert.deepEqual(e.base, ['c', 'b', 'a', 'd'])
  assert.equal(e.recargas, 0, 'no hubo error')
})

test('quitar un diagnóstico mientras se guarda tampoco falla: el quitado sale de la lista', async () => {
  const { e, cola } = entorno()
  e.vivos = ['a', 'c']; e.vivosEnBase = ['a', 'c']
  await cola.encolar(['c', 'b', 'a'])
  assert.deepEqual(e.base, ['c', 'a'])
  assert.equal(e.recargas, 0)
})

test('si el diagnóstico apareció mientras la lista ya viajaba (la base la rechazó), se reintenta una vez con la lista ajustada en vez de dar el error falso', async () => {
  const { e, cola } = entorno()
  e.manual = true
  const t = cola.encolar(['c', 'b', 'a'])
  e.vivos = ['a', 'b', 'c', 'd']; e.vivosEnBase = ['a', 'b', 'c', 'd'] // en la base ya está "d", y la lista enviada no lo trae
  e.esperas.shift()() // la base la rechaza
  await new Promise((r) => setImmediate(r))
  e.esperas.shift()() // el reintento sí
  await t
  assert.deepEqual(e.enviadas, [['c', 'b', 'a'], ['c', 'b', 'a', 'd']])
  assert.deepEqual(e.base, ['c', 'b', 'a', 'd'])
  assert.equal(e.recargas, 0)
})

test('un toque que llega mientras se recarga tras un fallo se guarda y la pantalla se vuelve a igualar con la base al final', async () => {
  const e = { vivos: ['a', 'b'], base: ['a', 'b'], recargas: 0, enviadas: [] }
  let cola, soltarRecarga
  cola = crearColaOrden({
    idsVivos: () => e.vivos,
    enviar: async (ids) => { e.enviadas.push(ids); if (e.enviadas.length === 1) return false; e.base = [...ids]; return true },
    recargar: () => new Promise((r) => { e.recargas++; soltarRecarga = () => r(true) }),
    recargaFallo: () => {},
  })
  const t = cola.encolar(['b', 'a'])
  await new Promise((r) => setImmediate(r))
  cola.encolar(['b', 'a']) // llega durante la recarga
  soltarRecarga()
  await new Promise((r) => setImmediate(r))
  soltarRecarga()
  await t
  assert.equal(e.recargas, 2, 'se recargó otra vez al final para que la pantalla quede como la base')
  assert.deepEqual(e.base, ['b', 'a'])
})

test('ajustarALosVivos conserva el orden pedido, descarta lo que ya no existe y suma lo nuevo al final', () => {
  assert.deepEqual(ajustarALosVivos(['c', 'x', 'a'], ['a', 'b', 'c']), ['c', 'a', 'b'])
  assert.deepEqual(ajustarALosVivos([], ['a']), ['a'])
})

test('el primer toque falla y el siguiente guarda bien en la misma racha: no se recarga ni se avisa error, porque lo que quedó guardado es la última lista', async () => {
  const { e, cola } = entorno()
  e.manual = true
  e.fallar = (n) => n === 0
  const t = cola.encolar(['b', 'a', 'c'])
  cola.encolar(['c', 'b', 'a']) // llega mientras el primero viaja: la misma racha
  e.esperas.shift()() // falla el primero
  await new Promise((r) => setImmediate(r))
  e.esperas.shift()() // este guarda bien
  await t
  assert.deepEqual(e.base, ['c', 'b', 'a'])
  assert.equal(e.recargas, 0, 'recargar daría un aviso de error aunque todo quedó guardado')
})

test('si la recarga falla (devuelve false o lanza) la persona se entera y la cola no se cae ni queda colgada', async () => {
  for (const falla of [async () => false, async () => { throw new Error('sin internet') }]) {
    let avisos = 0
    const cola = crearColaOrden({ idsVivos: () => ['a', 'b'], enviar: async () => false, recargar: falla, recargaFallo: () => { avisos++ } })
    await cola.encolar(['b', 'a'])
    assert.equal(avisos, 1, 'sin este aviso la pantalla queda distinta de la base y nadie lo sabe')
  }
})

test('el aviso de error sale una sola vez y solo si el último guardado falló; si un toque llega durante la recarga y guarda bien, no queda un error con todo ya guardado', async () => {
  const e = { vivos: ['a', 'b'], base: ['a', 'b'], enviadas: [], errores: 0 }
  let soltarRecarga
  const cola = crearColaOrden({
    idsVivos: () => e.vivos,
    enviar: async (ids) => { e.enviadas.push(ids); if (e.enviadas.length === 1) return false; e.base = [...ids]; return true },
    recargar: () => new Promise((r) => { soltarRecarga = () => r(true) }),
    recargaFallo: () => {},
    guardadoFallo: () => { e.errores++ },
  })
  const t = cola.encolar(['b', 'a'])
  await new Promise((r) => setImmediate(r))
  cola.encolar(['b', 'a']) // llega durante la recarga del fallo
  soltarRecarga()
  await new Promise((r) => setImmediate(r))
  soltarRecarga()
  await t
  assert.deepEqual(e.base, ['b', 'a'])
  assert.equal(e.errores, 0, 'todo quedó guardado: avisar error sería falso')
  let errores = 0
  await crearColaOrden({ idsVivos: () => ['a', 'b'], enviar: async () => false, recargar: async () => true, recargaFallo: () => {}, guardadoFallo: () => { errores++ } }).encolar(['b', 'a'])
  assert.equal(errores, 1, 'si de verdad no se guardó, el aviso sale una vez')
})
