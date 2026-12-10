// Guardado al salir del campo (Bloque 1, ronda 1). Por qué importa: la asistente escribe un precio o un dato de salud y sale del campo;
// si la red falla, lo escrito NO puede volver al valor viejo en silencio (creería que quedó guardado), y una respuesta lenta no puede
// pisar lo que sigue escribiendo ni volver a guardar el valor viejo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { salirDelCampo, salirDelPrecio, crearCerrojo, limpiarMonto, MENSAJE_NEGATIVO, MENSAJE_FALLO, marcarFallo, quitarFallo, hayFallos, MENSAJE_SALIR, pendienteTrasSalir, pendienteTrasEscribir } from './guardado.ts'

const espera = (ms) => new Promise((r) => setTimeout(r, ms))

test('si el guardado falla, se conserva lo escrito, se marca el error y el siguiente intento reintenta', async () => {
  const falla = async () => false
  const r = await salirDelCampo({ texto: ' Laura Rojas ', valor: 'Laura', onGuardar: falla })
  assert.equal(r.tipo, 'fallo')
  assert.equal(r.texto, 'Laura Rojas', 'no vuelve a "Laura"')
  assert.equal(r.error, 'No se guardó. Revise su internet; se reintenta al salir del campo.')
  assert.equal(r.error, MENSAJE_FALLO)
  // el valor guardado sigue siendo el viejo, así que al salir otra vez (sin tocar nada) se reintenta y ahora sí guarda
  let guardado = null
  const r2 = await salirDelCampo({ texto: r.texto, valor: 'Laura', onGuardar: async (v) => { guardado = v; return true } })
  assert.equal(r2.tipo, 'guardado')
  assert.equal(guardado, 'Laura Rojas')
})

test('una excepción de red también cuenta como fallo y no se pierde el texto', async () => {
  const r = await salirDelCampo({ texto: 'x', valor: null, onGuardar: async () => { throw new Error('sin red') } })
  assert.equal(r.tipo, 'fallo')
  assert.equal(r.texto, 'x')
})

test('sin cambios no se guarda; vacío se guarda como null; un dato obligatorio vacío no se guarda', async () => {
  let llamadas = 0
  const cuenta = async () => { llamadas++; return true }
  assert.equal((await salirDelCampo({ texto: ' igual ', valor: 'igual', onGuardar: cuenta })).tipo, 'sin-cambio')
  assert.equal((await salirDelCampo({ texto: '', valor: null, onGuardar: cuenta })).tipo, 'sin-cambio')
  assert.equal((await salirDelCampo({ texto: '', valor: 'Algo', requerido: true, onGuardar: cuenta })).tipo, 'invalido')
  assert.equal(llamadas, 0)
  let recibido
  await salirDelCampo({ texto: '  ', valor: 'Algo', onGuardar: async (v) => { recibido = v; return true } })
  assert.equal(recibido, null)
})

test('un valor que no pasa la validación no se guarda y dice por qué', async () => {
  let llamadas = 0
  const r = await salirDelCampo({ texto: 'malo', valor: null, validar: () => 'Revise el correo', onGuardar: async () => { llamadas++; return true } })
  assert.deepEqual([r.tipo, r.error, llamadas], ['invalido', 'Revise el correo', 0])
})

test('precio: falla, se conserva lo escrito; guarda bien al reintentar; igual al guardado no hace nada', async () => {
  const falla = await salirDelPrecio({ texto: '82500', valor: 75000, onGuardar: async () => false })
  assert.deepEqual([falla.tipo, falla.error], ['fallo', MENSAJE_FALLO])
  const ok = await salirDelPrecio({ texto: '82500', valor: 75000, onGuardar: async (n) => n === 82500 })
  assert.equal(ok.tipo, 'guardado')
  assert.equal((await salirDelPrecio({ texto: '75000', valor: 75000, onGuardar: async () => { throw new Error('no debía guardar') } })).tipo, 'sin-cambio')
})

test('precio vacío o de más de 9 cifras no se guarda', async () => {
  const nunca = async () => { throw new Error('no debía guardar') }
  assert.equal((await salirDelPrecio({ texto: '', valor: 1000, onGuardar: nunca })).tipo, 'invalido')
  assert.equal((await salirDelPrecio({ texto: '1000000000', valor: 1000, onGuardar: nunca })).tipo, 'invalido')
  assert.equal((await salirDelPrecio({ texto: '999999999', valor: 1000, onGuardar: async () => true })).tipo, 'guardado')
})

test('mientras hay un guardado en curso, salir otra vez no lanza un segundo guardado con el valor viejo; el último valor se revisa al terminar', async () => {
  const cerrojo = crearCerrojo()
  let base = 75000 // lo guardado en la base
  let escrito = '82500' // lo que hay en el campo
  const guardados = []
  const onGuardar = async (n) => { guardados.push(n); await espera(30); base = n; return true }
  const salir = () => cerrojo.correr(async () => { await salirDelPrecio({ texto: escrito, valor: base, onGuardar }) })

  const primero = salir()           // sale del campo, respuesta lenta
  const segundo = salir()           // vuelve a entrar y sale sin tocar antes de la respuesta
  await Promise.all([primero, segundo])
  assert.deepEqual(guardados, [82500], 'un solo guardado, y no el precio viejo')

  escrito = '90000'                 // escribe más y sale mientras responde otro guardado
  const tercero = salir()
  escrito = '91000'
  const cuarto = salir()
  await Promise.all([tercero, cuarto])
  assert.deepEqual(guardados, [82500, 90000, 91000], 'lo último escrito termina guardado, sin pisarse')
})

test('si el guardado en curso lanza un error, el cerrojo se libera', async () => {
  const cerrojo = crearCerrojo()
  await assert.rejects(cerrojo.correr(async () => { throw new Error('x') }))
  let corrio = false
  await cerrojo.correr(async () => { corrio = true })
  assert.ok(corrio)
})

// Aviso antes de salir (Bloque 2, pendiente que dejó el Bloque 1). Por qué importa: con un guardado fallido lo escrito solo existe en la pantalla;
// irse (cerrar la pestaña, el menú, "atrás") lo pierde sin que la asistente lo sepa.
test('mientras algún campo tenga un guardado fallido se avisa antes de salir; al guardarse o desaparecer el campo, ya no', () => {
  const a = {}
  const b = {}
  assert.equal(hayFallos(), false)
  marcarFallo(a)
  assert.equal(hayFallos(), true)
  marcarFallo(b)
  marcarFallo(b) // el mismo campo dos veces cuenta una
  quitarFallo(a)
  assert.equal(hayFallos(), true, 'el otro campo sigue fallido')
  quitarFallo(b)
  assert.equal(hayFallos(), false)
  quitarFallo(b) // quitar de más no rompe
  assert.equal(hayFallos(), false)
  assert.match(MENSAJE_SALIR, /no se guard/i)
})

// Ronda de arreglos 1 del Bloque 2. Por qué importa: el aviso sigue al TEXTO SIN GUARDAR, no al mensaje de error. Si tras un fallo la
// asistente escribe una letra más (el mensaje rojo desaparece), irse sigue perdiendo lo escrito y tiene que seguir avisando.
test('fallo, después escribir, sigue avisando; solo deja de avisar al guardarse o al volver al texto ya guardado', () => {
  const campo = {}
  let pendiente = pendienteTrasSalir('fallo')
  assert.equal(pendiente, true)
  pendiente ? marcarFallo(campo) : quitarFallo(campo)
  assert.equal(hayFallos(), true)
  // escribe una letra más: el error rojo se borra, pero el texto sigue sin guardarse
  pendiente = pendienteTrasEscribir(pendiente, 'Laura Rojas S', 'Laura')
  assert.equal(pendiente, true, 'sigue avisando')
  // borra lo escrito hasta dejar exactamente lo guardado: ya no hay nada que perder
  pendiente = pendienteTrasEscribir(pendiente, 'Laura', 'Laura')
  assert.equal(pendiente, false)
  pendiente ? marcarFallo(campo) : quitarFallo(campo)
  assert.equal(hayFallos(), false)
  // lo guardado vacío (null) y el campo vacío también cuentan como iguales
  assert.equal(pendienteTrasEscribir(true, '  ', null), false)
})

test('un dato que no pasó la validación también queda pendiente; guardar bien o no tener cambios lo libera', () => {
  assert.equal(pendienteTrasSalir('invalido'), true)
  assert.equal(pendienteTrasSalir('guardado'), false)
  assert.equal(pendienteTrasSalir('sin-cambio'), false)
  assert.equal(pendienteTrasEscribir(false, 'nuevo', 'viejo'), false, 'escribir sin haber fallado no marca nada: el guardado al salir se encarga')
})

test('una cantidad o los meses no pueden quedar en menos de su mínimo (un ítem de 0 unidades o 0 meses no es un presupuesto)', async () => {
  const nunca = async () => { throw new Error('no debía guardar') }
  const r = await salirDelPrecio({ texto: '0', valor: 2, minimo: 1, onGuardar: nunca })
  assert.equal(r.tipo, 'invalido')
  assert.equal(r.error, 'Escriba 1 o más.')
  assert.equal((await salirDelPrecio({ texto: '3', valor: 2, minimo: 1, onGuardar: async (n) => n === 3 })).tipo, 'guardado')
  assert.equal((await salirDelPrecio({ texto: '0', valor: 5000, onGuardar: async () => true })).tipo, 'guardado', 'sin mínimo, un precio de 0 sigue valiendo')
})

test('limpiarMonto avisa del signo menos en vez de guardar "-5000" como 5000 (un monto negativo es un error de tipeo, no un descuento)', () => {
  assert.deepEqual(limpiarMonto('-5000'), { texto: '-5000', negativo: true }, 'el signo queda a la vista para que se vea qué corregir')
  // Tecla por tecla (el campo vuelve a pasar lo que ya muestra): el aviso tiene que seguir hasta que se borre el "-".
  assert.deepEqual(limpiarMonto('-'), { texto: '-', negativo: true })
  assert.deepEqual(limpiarMonto('-5'), { texto: '-5', negativo: true })
  assert.deepEqual(limpiarMonto('5'), { texto: '5', negativo: false }, 'al borrar el signo, el aviso se va')
  assert.deepEqual(limpiarMonto('₡ 1.200.000'), { texto: '1200000', negativo: false }, 'un monto pegado con símbolo y puntos sigue limpiándose como hoy')
  assert.equal(limpiarMonto('-1.200.000').negativo, true)
  assert.equal(limpiarMonto('1200-').negativo, false, 'un guion después de los dígitos no es un signo')
  assert.equal(MENSAJE_NEGATIVO, 'No se permiten montos negativos.')
})

// ── P1: los montos son enteros en toda la app ──────────────────────────────────────────────────────────────────────────
import { MENSAJE_CENTAVOS, problemaDeMonto } from './guardado.ts'
import { precioValido } from './valores.ts'
import { fijarMoneda } from '../../supabase/functions/_shared/moneda.ts'
test('P1: "49.99" y "49,9" NO se guardan (antes quedaban en 4999) y avisan, en dólares y en colones; "1.500" es 1500; teclear "19.000" en colones no avisa', () => {
  try {
    fijarMoneda('USD')
    for (const malo of ['49.99', '49,9', '1.5']) {
      const r = limpiarMonto(malo); assert.equal(r.negativo, true, malo); assert.equal(problemaDeMonto(r.texto), MENSAJE_CENTAVOS, malo)
      assert.deepEqual(precioValido(malo), { ok: false, error: 'Escriba el monto sin centavos.' }, malo)
    }
    assert.deepEqual(limpiarMonto('1.500'), { texto: '1500', negativo: false })
    assert.deepEqual(precioValido('1.500'), { ok: true, precio: 1500 })
    assert.equal(problemaDeMonto('-5'), MENSAJE_NEGATIVO)
    fijarMoneda('CRC')
    assert.deepEqual(limpiarMonto('1.500'), { texto: '1500', negativo: false })
    // Con colones, lo que llega de golpe (pegado) con centavos tampoco se guarda: "1500.50" quedaba en ₡150.050. Al teclear, el punto se quita en cada pulsación y nunca avisa.
    assert.deepEqual(limpiarMonto('1500.50'), { texto: '1500.50', negativo: true }); assert.equal(problemaDeMonto('1500.50'), MENSAJE_CENTAVOS)
    for (const tecleando of ['1', '19', '19.', '190', '1900', '19000']) assert.equal(limpiarMonto(tecleando).negativo, false, tecleando)
    assert.deepEqual(limpiarMonto('19.'), { texto: '19', negativo: false })
    assert.deepEqual(precioValido('49.99'), { ok: false, error: 'Escriba el monto sin centavos.' }, 'en Valores el precio llega ya escrito entero: "1500.50" no puede guardarse como 150.050')
    assert.deepEqual(precioValido('1.500'), { ok: true, precio: 1500 })
  } finally { fijarMoneda('CRC') }
})
