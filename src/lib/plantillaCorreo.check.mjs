// Editor de la plantilla del correo. Por qué importa: es texto que la clínica escribe y el paciente recibe a nombre de ella; un campo mal pegado o un guardado que rompe el
// texto de fábrica la deja mal con sus pacientes. Todo lo que decide el editor (dónde cae el campo, qué se guarda, qué se avisa) se prueba aquí, sin pantalla.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisoDeCamposQueSeQuitan, esDeFabrica, insertarCampo, paraGuardar, problemaDeLaPlantilla } from './plantillaCorreo.ts'
import { ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA, MAX_ASUNTO, MAX_CUERPO } from '../../supabase/functions/_shared/correo-plantilla.ts'

test('el botón de un campo lo pone donde está el cursor, reemplaza lo seleccionado y deja el cursor justo después', () => {
  assert.deepEqual(insertarCampo('Hola, !', 6, 6, 'nombre', 100), { texto: 'Hola, {{nombre}}!', cursor: 16 })
  assert.deepEqual(insertarCampo('Hola, XXX!', 6, 9, 'paciente', 100), { texto: 'Hola, {{paciente}}!', cursor: 18 })
  assert.deepEqual(insertarCampo('', 0, 0, 'enlace', 100), { texto: '{{enlace}}', cursor: 10 })
  assert.deepEqual(insertarCampo('abc', 99, 120, 'plan', 100), { texto: 'abc{{plan}}', cursor: 11 }, 'un cursor fuera de rango cae al final')
})

test('un campo que ya no cabe en el largo máximo no se inserta (el texto no se corta a la mitad)', () => {
  assert.equal(insertarCampo('a'.repeat(195), 195, 195, 'nombre', MAX_ASUNTO), null)
  assert.ok(insertarCampo('a'.repeat(180), 180, 180, 'nombre', MAX_ASUNTO))
})

test('lo vacío o igual al texto de fábrica se guarda como "usar el de fábrica" (null); lo demás se guarda recortado, y el asunto en una sola línea', () => {
  assert.deepEqual(paraGuardar(ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA), { correo_asunto: null, correo_cuerpo: null })
  assert.deepEqual(paraGuardar('  ', '\n'), { correo_asunto: null, correo_cuerpo: null })
  assert.deepEqual(paraGuardar(`${ASUNTO_DE_FABRICA}\r\n`, CUERPO_DE_FABRICA.replace(/\n/g, '\r\n')), { correo_asunto: null, correo_cuerpo: null }, 'saltos de Windows también')
  assert.deepEqual(paraGuardar(' Su plan \n Bcc: x@y.z ', ' Hola {{nombre}} '), { correo_asunto: 'Su plan Bcc: x@y.z', correo_cuerpo: 'Hola {{nombre}}' })
  assert.deepEqual(paraGuardar('Propio', CUERPO_DE_FABRICA), { correo_asunto: 'Propio', correo_cuerpo: null }, 'cada parte por su lado')
  assert.equal(esDeFabrica(ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA), true); assert.equal(esDeFabrica('Otro', CUERPO_DE_FABRICA), false)
})

test('el largo máximo impide guardar; un campo mal escrito NO (se quita y se avisa, para que la clínica no pierda lo que escribió)', () => {
  assert.match(problemaDeLaPlantilla('a'.repeat(MAX_ASUNTO + 1), 'x'), /asunto.*200/)
  assert.match(problemaDeLaPlantilla('x', 'a'.repeat(MAX_CUERPO + 1)), /mensaje.*4000/)
  assert.equal(problemaDeLaPlantilla('x', '{{nombr}}'), null)
  assert.equal(problemaDeLaPlantilla('a'.repeat(MAX_ASUNTO), 'a'.repeat(MAX_CUERPO)), null)
})

test('el aviso nombra cada campo mal escrito una vez, en singular o plural, y no sale si todo está bien', () => {
  assert.equal(avisoDeCamposQueSeQuitan(ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA), null)
  assert.match(avisoDeCamposQueSeQuitan('{{nombr}}', 'Hola'), /^Este campo no existe o está mal escrito y no saldrá en el correo del paciente: \{\{nombr\}\}\./)
  const dos = avisoDeCamposQueSeQuitan('{{nombr}}', '{{nombr}} {{ plan }}')
  assert.match(dos, /^Estos campos no existen/); assert.equal(dos.split('{{nombr}}').length - 1, 1, 'sin repetir'); assert.ok(dos.includes('{{ plan }}'))
  assert.ok(!dos.includes('—'))
})
