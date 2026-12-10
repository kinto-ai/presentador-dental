// La barra del editor de Documentos. Por qué importa: cada botón escribe el formato que el PDF imprime. Si un botón dejara asteriscos sueltos, o una "lista numerada"
// que el PDF no reconoce, el paciente leería "**Importante**" tal cual en su papel. Por eso cada prueba pasa el resultado por el mismo lector del PDF (bloques y partes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aplicarFormato } from './editor-formato.ts'
import { bloques, partes, sinMarcas } from '../documento/markdown.ts'

const sel = (texto, marca, accion) => {
  const desde = texto.indexOf(marca)
  return aplicarFormato(texto, desde, desde + marca.length, accion)
}

test('negrita: envuelve lo seleccionado, y el PDF lo lee como negrita sin asteriscos', () => {
  const r = sel('Venga en ayunas hoy', 'en ayunas', 'negrita')
  assert.equal(r.texto, 'Venga **en ayunas** hoy')
  assert.deepEqual(partes(r.texto), [{ t: 'Venga ' }, { t: 'en ayunas', negrita: true }, { t: ' hoy' }])
  assert.equal(r.texto.slice(r.desde, r.hasta), '**en ayunas**', 'queda seleccionado')
})

test('cursiva: el PDF lo lee como cursiva (la cursiva sí se imprime en cursiva desde esta tanda)', () => {
  const r = sel('Dr. Ejemplo y su equipo', 'su equipo', 'cursiva')
  assert.equal(r.texto, 'Dr. Ejemplo y *su equipo*')
  assert.deepEqual(partes(r.texto).at(-1), { t: 'su equipo', cursiva: true })
})

test('el botón es un interruptor: aplicarlo dos veces deja el texto como estaba, con la palabra seleccionada o con las marcas dentro de la selección', () => {
  for (const accion of ['negrita', 'cursiva']) {
    const una = sel('Venga en ayunas hoy', 'en ayunas', accion)
    const dos = aplicarFormato(una.texto, una.desde, una.hasta, accion)
    assert.equal(dos.texto, 'Venga en ayunas hoy', accion)
    // seleccionando solo la palabra (sin las marcas), también se apaga
    const marca = accion === 'negrita' ? '**' : '*'
    const solo = sel(`Venga ${marca}en ayunas${marca} hoy`, 'en ayunas', accion)
    assert.equal(solo.texto, 'Venga en ayunas hoy', `${accion} con la palabra sola`)
  }
})

test('cursiva sobre una palabra que ya está en negrita no la convierte en cursiva ni deja asteriscos sueltos que se impriman', () => {
  const r = sel('Venga **en ayunas** hoy', 'en ayunas', 'cursiva')
  const texto = partes(r.texto).map((p) => p.t).join('')
  assert.equal(texto, 'Venga en ayunas hoy', `salió ${JSON.stringify(partes(r.texto))}`)
  assert.ok(partes(r.texto).some((p) => p.negrita), 'sigue en negrita (la negrita con cursiva sale en negrita)')
})

test('sin nada seleccionado, deja el hueco listo para escribir con "texto" seleccionado', () => {
  const r = aplicarFormato('Hola ', 5, 5, 'negrita')
  assert.equal(r.texto, 'Hola **texto**')
  assert.equal(r.texto.slice(r.desde, r.hasta), 'texto')
})

test('una selección de varias líneas pone la marca en cada línea (el PDF no lee negrita que cruce un salto de línea)', () => {
  const r = aplicarFormato('Primera línea\nSegunda línea', 0, 'Primera línea\nSegunda línea'.length, 'negrita')
  assert.equal(r.texto, '**Primera línea**\n**Segunda línea**')
  assert.ok(partes('**Primera línea**').every((p) => p.negrita))
})

test('los espacios de los bordes de la selección quedan fuera de la marca ("** hola**" no se lee como negrita)', () => {
  const r = aplicarFormato('uno dos tres', 3, 8, 'negrita') // " dos "
  assert.equal(r.texto, 'uno **dos** tres')
})

test('título: la línea pasa a "## " y el PDF la lee como subtítulo; otra vez la deja normal', () => {
  const r = aplicarFormato('Cuidados\nNo coma duro', 2, 2, 'titulo')
  assert.equal(r.texto, '## Cuidados\nNo coma duro')
  assert.deepEqual(bloques(r.texto).map((b) => b.tipo), ['h2', 'p'])
  assert.equal(aplicarFormato(r.texto, 3, 3, 'titulo').texto, 'Cuidados\nNo coma duro')
})

test('viñetas: cada línea elegida se vuelve "- " y el PDF las lee como lista; las líneas en blanco no se tocan; otra vez la quita', () => {
  const base = 'Traiga:\n\nsu cédula\nsus radiografías'
  const r = aplicarFormato(base, base.indexOf('su cédula'), base.length, 'viñetas')
  assert.equal(r.texto, 'Traiga:\n\n- su cédula\n- sus radiografías')
  assert.deepEqual(bloques(r.texto).map((b) => b.tipo), ['p', 'li', 'li'])
  assert.equal(aplicarFormato(r.texto, r.desde, r.hasta, 'viñetas').texto, base)
})

test('lista numerada: numera 1, 2, 3 y el PDF la lee como lista numerada con esos números; cambiar de viñetas a números no deja las dos marcas', () => {
  const base = 'Lave\nSeque\nGuarde'
  const r = aplicarFormato(base, 0, base.length, 'numerada')
  assert.equal(r.texto, '1. Lave\n2. Seque\n3. Guarde')
  assert.deepEqual(bloques(r.texto).map((b) => [b.tipo, b.numero]), [['ol', 1], ['ol', 2], ['ol', 3]])
  const conVinetas = aplicarFormato(base, 0, base.length, 'viñetas')
  assert.equal(aplicarFormato(conVinetas.texto, conVinetas.desde, conVinetas.hasta, 'numerada').texto, '1. Lave\n2. Seque\n3. Guarde')
  assert.equal(aplicarFormato(r.texto, r.desde, r.hasta, 'numerada').texto, base)
})

test('una línea que ya es título pasa a lista sin quedar con las dos marcas ("- ## Pasos" se imprimiría con los símbolos)', () => {
  const r = aplicarFormato('## Pasos\nuno', 0, 12, 'viñetas')
  assert.equal(r.texto, '- Pasos\n- uno')
})

// Lo que escribe la barra tiene que leerse igual en la vista previa y en el papel: la marca de bloque (título, viñeta, número) va AFUERA de la negrita o la cursiva.
test('negrita o cursiva sobre una línea con marca de bloque deja la marca afuera, y el PDF la lee como título, viñeta o número sin símbolos', () => {
  const casos = [
    ['## Título', 'negrita', '## **Título**', 'h2'], ['## Título', 'cursiva', '## *Título*', 'h2'],
    ['- ítem', 'negrita', '- **ítem**', 'li'], ['- ítem', 'cursiva', '- *ítem*', 'li'],
    ['1. Uno', 'negrita', '1. **Uno**', 'ol'], ['1. Uno', 'cursiva', '1. *Uno*', 'ol'],
  ]
  for (const [entrada, accion, esperado, tipo] of casos) {
    const r = aplicarFormato(entrada, 0, entrada.length, accion)
    assert.equal(r.texto, esperado, `${accion} sobre «${entrada}»`)
    assert.equal(bloques(r.texto)[0].tipo, tipo)
    assert.equal(sinMarcas(bloques(r.texto)[0].texto), entrada.replace(/^(## |- |\d\. )/, ''), 'el texto sale limpio')
    // y apagarlo devuelve la línea original
    assert.equal(aplicarFormato(r.texto, r.desde, r.hasta, accion).texto, entrada, `apagar ${accion}`)
  }
})

test('título o lista sobre texto que ya está en negrita deja la marca de bloque afuera; sobre varias líneas, cada una con la suya', () => {
  assert.equal(aplicarFormato('**Importante**', 0, 14, 'titulo').texto, '## **Importante**')
  assert.equal(aplicarFormato('*uno*\n**dos**', 0, 13, 'viñetas').texto, '- *uno*\n- **dos**')
  assert.equal(aplicarFormato('**uno**\n**dos**', 0, 15, 'numerada').texto, '1. **uno**\n2. **dos**')
  const multi = aplicarFormato('- uno\n- dos', 0, 11, 'negrita')
  assert.equal(multi.texto, '- **uno**\n- **dos**')
})

test('una selección que empieza a media línea no trata un "- " del texto como viñeta; sin selección, el hueco va después de la marca de bloque', () => {
  const t = 'Pague a plazos - hoy'
  const r = aplicarFormato(t, t.indexOf('- hoy'), t.length, 'negrita')
  assert.equal(r.texto, 'Pague a plazos **- hoy**')
  const cursor = aplicarFormato('## ', 0, 0, 'negrita')
  assert.equal(cursor.texto, '## **texto**', 'cursor al inicio de una línea con título: no se pone la negrita antes del ##')
})

// Por qué importa: lo natural es ir a un renglón nuevo, tocar "Lista" y escribir. Antes el botón no hacía nada en un renglón vacío y la tecla siguiente
// caía en otro lugar del texto ("punto B" quedaba "unto Bp"): el documento que firma el paciente salía con letras cambiadas de sitio.
test('lista, lista numerada o título en un renglón vacío ponen la marca y dejan el cursor después de ella, listo para escribir', () => {
  const texto = 'Indicaciones:\n'
  for (const [accion, marca] of [['viñetas', '- '], ['numerada', '1. '], ['titulo', '## ']]) {
    const r = aplicarFormato(texto, texto.length, texto.length, accion)
    assert.equal(r.texto, texto + marca, accion)
    assert.deepEqual([r.desde, r.hasta], [texto.length + marca.length, texto.length + marca.length], accion)
  }
  const vacio = aplicarFormato('', 0, 0, 'viñetas')
  assert.deepEqual(vacio, { texto: '- ', desde: 2, hasta: 2 })
  assert.equal(bloques('- punto B')[0].tipo, bloques(aplicarFormato('', 0, 0, 'viñetas').texto + 'punto B')[0].tipo)
})
