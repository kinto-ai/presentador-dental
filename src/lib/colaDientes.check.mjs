// La cola de guardado de los dientes de una línea del plan. Por qué importa: en "por diente" cada diente es una cantidad y un precio; un toque perdido cobra de menos
// sin que nadie lo vea. Aquí se reproduce el caso exacto: toco 14 (guardado A), toco 15 (guardado B), A vuelve, toco 16 → tiene que quedar 14, 15 y 16.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearColaDientes } from './colaDientes.ts'

// Una "base" que responde cuando el test lo decide, y una "pantalla" que copia lo que llega de la base solo si la cola no está en camino (como SelectorDientes).
function montar() {
  const envios = [], respuestas = []
  let guardado = [], avisos = 0
  const pantalla = { local: [] }
  const cola = crearColaDientes({
    enviar: (lista) => new Promise((ok) => { envios.push(lista); respuestas.push((bien) => { if (bien) guardado = lista; ok(bien) }) }),
    alFallar: () => { avisos++; pantalla.local = guardado },
  })
  const tocar = (d) => { pantalla.local = pantalla.local.includes(d) ? pantalla.local.filter((x) => x !== d) : [...pantalla.local, d].sort((a, b) => a - b); return cola.encolar(pantalla.local) }
  const desdeLaBase = () => { if (!cola.enCamino()) pantalla.local = guardado } // el efecto que copia `dientes` de la base a la pantalla
  const tick = () => new Promise((r) => setImmediate(r))
  return { envios, respuestas, pantalla, tocar, desdeLaBase, tick, guardado: () => guardado, avisos: () => avisos }
}

test('toco 14, 15 y luego 16 mientras A viaja: el 15 no se pierde, y la base termina con [14, 15, 16]', async () => {
  const m = montar()
  const a = m.tocar(14)            // guardado A sale
  m.tocar(15)                      // B espera su turno
  m.respuestas[0](true); await m.tick()   // A vuelve y la pantalla intenta copiar de la base
  m.desdeLaBase()
  assert.deepEqual(m.pantalla.local, [14, 15], 'la respuesta vieja no hace volver la pantalla a [14]')
  const c = m.tocar(16)            // el toque que antes armaba la lista desde [14]
  assert.deepEqual(m.pantalla.local, [14, 15, 16])
  m.respuestas[1](true); await m.tick()
  m.respuestas[2]?.(true)
  await Promise.all([a, c])
  assert.equal(m.envios.length >= 2, true)
  assert.deepEqual(m.envios.at(-1), [14, 15, 16])
  assert.deepEqual(m.guardado(), [14, 15, 16])
  m.desdeLaBase()
  assert.deepEqual(m.pantalla.local, [14, 15, 16])
})

test('toques seguidos mientras uno viaja se juntan: solo sale el último, nunca uno viejo después de uno nuevo', async () => {
  const m = montar()
  m.tocar(14); m.tocar(15); m.tocar(16); m.tocar(17)
  m.respuestas[0](true); await m.tick()
  assert.deepEqual(m.envios, [[14], [14, 15, 16, 17]])
  m.respuestas[1](true); await m.tick()
  assert.deepEqual(m.guardado(), [14, 15, 16, 17])
})

test('si falla un guardado intermedio pero hay uno más nuevo, no se avisa ni se retrocede: el nuevo lleva todo y es el que decide', async () => {
  const m = montar()
  m.tocar(14)
  m.tocar(15)
  m.respuestas[0](false); await m.tick()      // A falla con B esperando
  assert.equal(m.avisos(), 0)
  assert.deepEqual(m.pantalla.local, [14, 15])
  m.respuestas[1](true); await m.tick()
  assert.deepEqual(m.guardado(), [14, 15])
})

test('si falla el ÚLTIMO guardado, la pantalla vuelve a lo que la base tiene y se avisa una vez', async () => {
  const m = montar()
  m.tocar(14)
  m.respuestas[0](true); await m.tick()       // [14] guardado
  m.tocar(15)
  m.respuestas[1](false); await m.tick()      // [14, 15] falla
  assert.equal(m.avisos(), 1)
  assert.deepEqual(m.pantalla.local, [14])
  assert.equal(m.pantalla.local.includes(15), false)
})

test('si fallan A y B (B es el último), se vuelve a lo guardado de antes y se avisa una vez', async () => {
  const m = montar()
  m.tocar(14); m.tocar(15)
  m.respuestas[0](false); await m.tick()
  m.respuestas[1](false); await m.tick()
  assert.equal(m.avisos(), 1)
  assert.deepEqual(m.pantalla.local, [])
})

test('la cola vacía deja de estar "en camino": la pantalla vuelve a seguir a la base (cambios de otra persona)', async () => {
  const m = montar()
  m.tocar(14)
  assert.equal(m.pantalla.local.length, 1)
  m.respuestas[0](true); await m.tick()
  await m.tick()
  m.desdeLaBase()
  assert.deepEqual(m.pantalla.local, [14])
})
