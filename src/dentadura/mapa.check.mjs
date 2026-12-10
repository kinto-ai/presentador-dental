// Del catálogo de la app al dibujo de la dentadura y a la rueda de 8 categorías. Por qué importa: es lo que el paciente ve pintado en su plan.
// Si un hallazgo nuevo del catálogo queda sin regla, o una regla produce una condición que el dibujo no conoce, el PDF fallaría o mentiría (un diente sano donde hay caries).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { CATEGORIAS, CLAVES, HALLAZGOS, TRATAMIENTOS, categoriasDeOrtodoncia, denticionDe, dibujoDiagnostico, dibujoPlan, ruedaDe, sinClasificar, soloDenticion } from './mapa.ts'
import { filasDeFabrica, nombreLinea } from '../lib/valores.ts'
import { CLAVES_DIBUJO, TEXTO_OPCION } from '../lib/pestanas.ts'
import * as realista from './odontograma.js'
import * as plana from './odontograma-plana.js'

const catalogo = (archivo) => {
  const ruta = new URL(`../../contenido/${archivo}`, import.meta.url)
  return existsSync(ruta) ? [...readFileSync(ruta, 'utf8').matchAll(/^### (.+)$/gm)].map((m) => m[1].trim()) : null
}
const encendidas = (r) => Object.entries(r).filter(([, v]) => v).map(([k]) => k)

test('cada hallazgo y tratamiento del catálogo tiene su regla (aunque sea "sin dibujo"), y no sobran reglas de algo que ya no existe', (t) => {
  for (const [archivo, tabla] of [['hallazgos.md', HALLAZGOS], ['tratamientos.md', TRATAMIENTOS]]) {
    const nombres = catalogo(archivo)
    if (!nombres) return t.skip('la carpeta contenido/ del cliente no está en esta copia')
    assert.deepEqual(nombres.filter((n) => !(n in tabla)), [], `${archivo}: falta decidir estos`)
    const deValores = filasDeFabrica().flatMap((f) => [nombreLinea(f), ...(f.enlace ? [f.enlace] : [])]) // sin enlace la línea se llama «Tipo, subtipo»; con enlace, como su tratamiento (si la clínica lo desliga, vuelve al primero)
    assert.deepEqual(Object.keys(tabla).filter((n) => !nombres.includes(n) && !deValores.includes(n)), [], `${archivo}: reglas de nombres que ya no están en el catálogo ni en Valores`)
  }
})

test('cada fila de fábrica de Valores (src/lib/valores.ts) tiene su regla: lo que se agrega desde ahí se dibuja si tiene dibujo posible, y si no, queda dicho a propósito', () => {
  // Una fila ligada a un tratamiento (enlace) se llama como el tratamiento del catálogo; una sin enlace, «Tipo» o «Tipo, subtipo».
  const nombres = filasDeFabrica().flatMap((f) => [nombreLinea(f), ...(f.enlace ? [f.enlace] : [])]) // las dos, por si la clínica desliga la fila de su tratamiento
  assert.ok(nombres.length > 80)
  assert.deepEqual(nombres.filter((n) => !(n in TRATAMIENTOS)), [])
  const dibuja = (n) => dibujoPlan([{ nombre: n, dientes: [16] }]).mapa[16]?.[0]?.tipo
  const esperado = { 'Corona': 'corona', 'Carilla': 'carilla', 'Onlay': 'onlay', 'Puente': 'puente', 'Restauración, 2 caras': 'restauracion_general', 'Tratamiento endodóntico, 3 conductos': 'conductos', 'Retratamiento endodóntico, 1 conducto': 'conductos', 'Apicectomía': 'apicectomia', 'Regeneración ósea': 'regeneracion', 'Prótesis, Acrílico': 'protesis', 'Implante dental': 'implante', 'Exodoncia/ Extracción': 'extraccion', 'Poste radicular': 'poste' }
  for (const [n, t] of Object.entries(esperado)) assert.equal(dibuja(n), t, n)
  assert.equal(dibuja('Extracción simple'), 'extraccion') // la fila con enlace se llama como el tratamiento del catálogo
})

test('toda condición que producen las reglas existe en el dibujo, en las dos versiones, y se pinta sin error (con cada opción posible)', () => {
  const opciones = [null, ...['grado', 'estado', 'ubicacion'].flatMap((tipo) => Object.keys(TEXTO_OPCION).map((valor) => ({ tipo, valor })))]
  for (const m of [realista, plana]) {
    const ids = { diagnostico: new Set(m.listaCondiciones().diagnostico.map((x) => x.id)), plan: new Set(m.listaCondiciones().plan.map((x) => x.id)) }
    for (const [clave, r] of Object.entries(CLAVES)) {
      for (const opcion of r.dx?.dibujo ? opciones : []) for (const caras of [['oclusal'], []]) {
        const c = r.dx.dibujo({ caras, opcion })
        assert.ok(ids.diagnostico.has(c.tipo), `${clave}: el dibujo no tiene "${c.tipo}"`)
        m.construir({ diagnostico: { 16: [c] } })
      }
      for (const caras of [['oclusal'], []]) if (r.plan) {
        const c = r.plan(caras)
        assert.ok(ids.plan.has(c.tipo), `${clave}: el dibujo no tiene "${c.tipo}" en el plan`)
        m.construir({ plan: { 16: [c] } })
      }
    }
    for (const nombre of Object.keys(HALLAZGOS)) {
      const leche = nombre.includes('leche')
      for (const caras of [['oclusal'], []]) {
        const { mapa } = dibujoDiagnostico([{ nombre, dientes: [leche ? 54 : 16], caras }])
        m.construir({ denticion: leche ? 'temporal' : 'permanente', diagnostico: mapa })
      }
    }
    for (const nombre of Object.keys(TRATAMIENTOS).filter((n) => TRATAMIENTOS[n])) {
      const { mapa } = dibujoPlan([{ nombre, dientes: [16] }])
      m.construir({ plan: mapa })
    }
  }
})

test('una caries con sus caras se dibuja en esas caras, y un hallazgo sin dibujo marca el diente en vez de desaparecer', () => {
  const r = dibujoDiagnostico([{ nombre: 'Caries', dientes: [47], caras: ['oclusal', 'mesial'] }, { nombre: 'Diente con movilidad', dientes: [31], caras: [] }, { nombre: 'Gingivitis', dientes: [], caras: [] }])
  assert.deepEqual(r.mapa, { 47: [{ tipo: 'caries', caras: ['oclusal', 'mesial'] }] })
  assert.deepEqual(r.resaltar, [31])
  assert.deepEqual(r.sinDibujo, [{ nombre: 'Diente con movilidad', motivo: 'sin-dibujo' }])
})

test('un nombre que no es del catálogo (hallazgo propio de la clínica) no se inventa: queda sin dibujo, el diente se marca y no enciende ninguna categoría', () => {
  const h = [{ nombre: 'Hallazgo raro de la clínica', dientes: [21], caras: [] }]
  const r = dibujoDiagnostico(h)
  assert.deepEqual(r.mapa, {})
  assert.deepEqual(r.resaltar, [21])
  assert.equal(r.sinDibujo[0].motivo, 'sin-regla')
  assert.deepEqual(encendidas(ruedaDe(h)), [])
})

test('el catálogo se encuentra aunque la clínica lo escriba con otras mayúsculas o sin tildes', () => {
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'DIENTE  ausente', dientes: [16], caras: [] }]).mapa, { 16: [{ tipo: 'ausente' }] })
  assert.deepEqual(dibujoPlan([{ nombre: 'extraccion simple', dientes: [38] }]).mapa, { 38: [{ tipo: 'extraccion' }] })
})

test('un hallazgo enciende su categoría, y algo en buen estado (endodoncia previa) no enciende nada', () => {
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Caries' }])), ['caries'])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Diente con tratamiento de nervio previo' }])), [])
  assert.deepEqual(encendidas(ruedaDe([])), [])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Diente ausente' }, { nombre: 'Periodontitis' }, { nombre: 'Corona o puente en mal estado' }, { nombre: 'Cambio de color del diente' }])), ['ausentes', 'encias', 'tratamientos', 'oscuras'])
})

test('cada categoría se enciende con algo del catálogo (ninguna gira sola en verde para siempre)', () => {
  for (const { id } of CATEGORIAS) {
    const alguno = Object.keys(HALLAZGOS).some((nombre) => ruedaDe([{ nombre, opcion: { tipo: 'estado', valor: 'con_color' } }])[id]) || ['clase_II', 'apinamiento', 'atm_dolor', 'mordida_abierta'].some((k) => categoriasDeOrtodoncia(k).includes(id))
    assert.ok(alguno, id)
  }
})

test('lo marcado en ortodoncia enciende mordida o posición de dientes; el perfil no enciende nada', () => {
  assert.deepEqual(ruedaDe([], ['clase_II', 'apinamiento', 'mordida_abierta', 'perfil']).oclusion, true)
  assert.deepEqual(encendidas(ruedaDe([], ['clase_II', 'apinamiento', 'perfil'])), ['oclusion', 'posicion'])
  assert.deepEqual(encendidas(ruedaDe([], ['perfil'])), [])
  assert.deepEqual(encendidas(ruedaDe([], ['atm_chasquido', 'resalte', 'desvio_linea_media', 'diastema'])), ['oclusion', 'posicion'])
})

test('la resina del plan toma las caras de una caries o restauración del mismo diente; sin ellas va la marca genérica de corona, no una cara inventada', () => {
  const dx = [{ nombre: 'Caries', dientes: [47], caras: ['mesial', 'distal'] }, { nombre: 'Mancha blanca (caries incipiente)', dientes: [11], caras: ['vestibular'] }]
  const r = dibujoPlan([{ nombre: 'Resina simple', dientes: [47, 36, 11] }, { nombre: 'Resina cervical', dientes: [13] }, { nombre: 'Restauración, 2 caras', dientes: [26] }], dx)
  assert.deepEqual(r.mapa, { 47: [{ tipo: 'restauracion', caras: ['mesial', 'distal'] }], 36: [{ tipo: 'restauracion_general' }], 11: [{ tipo: 'restauracion_general' }], 13: [{ tipo: 'restauracion_general' }], 26: [{ tipo: 'restauracion_general' }] })
})

test('una restauración existente "con filtración" le pasa sus caras a la resina planeada en ese diente, porque se va a rehacer esa misma restauración', () => {
  const dx = [{ nombre: 'Restauración existente', dientes: [46], caras: ['oclusal', 'distal'], opcion: { tipo: 'estado', valor: 'con_filtracion' } }]
  assert.deepEqual(dibujoPlan([{ nombre: 'Resina simple', dientes: [46] }], dx).mapa, { 46: [{ tipo: 'restauracion', caras: ['oclusal', 'distal'] }] })
})

test('una caries o una restauración sin caras marcadas no se dibuja en una cara: el diagnóstico y el plan usan la misma marca genérica en ese diente (la resina tapa la caries)', () => {
  const dx = dibujoDiagnostico([{ nombre: 'Caries', dientes: [36], caras: [] }, { nombre: 'Restauración filtrada o en mal estado', dientes: [37], caras: [] }, { nombre: 'Caries', dientes: [38], caras: ['oclusal'] }])
  assert.deepEqual(dx.mapa, { 36: [{ tipo: 'caries_general' }], 37: [{ tipo: 'restauracion_general', estado: 'problema' }], 38: [{ tipo: 'caries', caras: ['oclusal'] }] })
  const pl = dibujoPlan([{ nombre: 'Resina simple', dientes: [36, 38] }], [{ nombre: 'Caries', dientes: [36], caras: [] }, { nombre: 'Caries', dientes: [38], caras: ['oclusal'] }])
  assert.deepEqual(pl.mapa, { 36: [{ tipo: 'restauracion_general' }], 38: [{ tipo: 'restauracion', caras: ['oclusal'] }] })
})

test('sin grado marcado no se inventa severidad: recesión, desgaste y lesión apical van en su forma más leve', () => {
  const r = dibujoDiagnostico([{ nombre: 'Recesión de encía', dientes: [33], caras: [] }, { nombre: 'Desgaste dental', dientes: [11], caras: [] }, { nombre: 'Infección en la raíz (absceso)', dientes: [21], caras: [] }])
  assert.deepEqual([r.mapa[33][0].grado, r.mapa[11][0].grado, r.mapa[21][0].grado], [1, 1, 1])
})

test('lo opcional pasa al dibujo marcado como opcional, y lo firme no', () => {
  const r = dibujoPlan([{ nombre: 'Corona', dientes: [14], opcional: true }, { nombre: 'Carilla', dientes: [11] }])
  assert.deepEqual(r.mapa, { 14: [{ tipo: 'corona', opcional: true }], 11: [{ tipo: 'carilla' }] })
})

test('un número de pieza que no existe no se dibuja ni desaparece en silencio: se devuelve para avisarlo', () => {
  const dx = dibujoDiagnostico([{ nombre: 'Caries', dientes: [19, 47], caras: ['oclusal'] }])
  assert.deepEqual(dx.invalidas, [19])
  assert.deepEqual(Object.keys(dx.mapa), ['47'])
  assert.deepEqual(dibujoPlan([{ nombre: 'Corona', dientes: [99] }]).invalidas, [99])
})

test('un tratamiento sin diente, o que no se dibuja (brackets), queda sin dibujo y lo dice', () => {
  const r = dibujoPlan([{ nombre: 'Ortodoncia con brackets metálicos', dientes: [] }, { nombre: 'Implante dental', dientes: [] }, { nombre: 'Línea libre', dientes: [11] }, { nombre: 'Corona metálica', dientes: [46] }])
  assert.deepEqual(r.mapa, { 46: [{ tipo: 'corona' }] })
  assert.deepEqual(r.sinDibujo.map((x) => x.motivo), ['sin-dibujo', 'sin-dientes', 'sin-regla'])
})

test('la misma condición no se repite en un diente, y dos caras distintas sí se dibujan las dos', () => {
  const r = dibujoDiagnostico([{ nombre: 'Diente ausente', dientes: [16], caras: [] }, { nombre: 'Diente ausente', dientes: [16], caras: [] }, { nombre: 'Caries', dientes: [26], caras: ['oclusal'] }, { nombre: 'Caries', dientes: [26], caras: ['mesial'] }])
  assert.equal(r.mapa[16].length, 1)
  assert.equal(r.mapa[26].length, 2)
})

test('la dentición sale de las piezas: leche sola es temporal, mezcla es mixta, y el dibujo no recibe piezas de la otra', () => {
  assert.equal(denticionDe([]), 'permanente')
  assert.equal(denticionDe([54, 75]), 'temporal')
  assert.equal(denticionDe([54, 16]), 'mixta')
  const mapa = { 54: [{ tipo: 'caries' }], 16: [{ tipo: 'ausente' }] }
  assert.deepEqual(Object.keys(soloDenticion(mapa, 'temporal')), ['54'])
  assert.deepEqual(Object.keys(soloDenticion(mapa, 'permanente')), ['16'])
  realista.construir({ denticion: 'temporal', diagnostico: soloDenticion(mapa, 'temporal') })
})

test('Clase I (la relación normal) no enciende nada, y placa y sarro enciende encías', () => {
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Maloclusión Clase I' }], ['clase_I'])), [])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Placa y sarro' }])), ['encias'])
  assert.equal(CATEGORIAS.find((k) => k.id === 'posicion').texto, 'Dientes fuera de posición')
})

test('la rueda cuenta los hallazgos que no sabe clasificar (renombrados, propios, o de ninguna categoría); lo normal o en buen estado no cuenta', () => {
  assert.equal(sinClasificar([{ nombre: 'Caries' }]), 0)
  assert.equal(sinClasificar([{ nombre: 'Hallazgo propio' }, { nombre: 'Caries renombrada' }]), 2)
  assert.equal(sinClasificar([{ nombre: 'Sensibilidad dental' }, { nombre: 'Perfil facial' }]), 1) // el perfil (incluso recto) es neutro
  assert.equal(sinClasificar([{ nombre: 'Maloclusión Clase I' }, { nombre: 'Diente con tratamiento de nervio previo' }], ['clase_I']), 0)
  assert.equal(sinClasificar([], ['perfil', 'clase_II']), 0)
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Reabsorción de la raíz' }])), ['caries'])
})

test('el seno maxilar solo se dibuja en piezas superiores: en una inferior el hallazgo queda sin dibujo (y el diente se marca) en vez de romper el dibujo', () => {
  const r = dibujoDiagnostico([{ nombre: 'Seno maxilar bajo (neumatizado)', dientes: [16, 46], caras: [] }])
  assert.deepEqual(r.mapa, { 16: [{ tipo: 'seno' }] })
  assert.deepEqual(r.resaltar, [46])
  realista.construir({ diagnostico: r.mapa })
})

test('lo "existente" del catálogo se dibuja en buen estado y no enciende ninguna categoría; un problema conocido (instrumento roto) sí', () => {
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Corona existente' }, { nombre: 'Implante existente' }, { nombre: 'Restauración existente' }])), [])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Instrumento roto en el conducto' }])), ['tratamientos'])
  assert.equal(sinClasificar([{ nombre: 'Corona existente' }, { nombre: 'Restauración existente' }]), 0)
})

// ── La tabla de traducción: de la clave del catálogo al dibujo y a la rueda (tanda 7) ──────────────────────────────────────────────
const clavesDelCatalogo = (archivo) => {
  const ruta = new URL(`../../contenido/${archivo}`, import.meta.url)
  return existsSync(ruta) ? [...readFileSync(ruta, 'utf8').matchAll(/^- dibujo: (\S+)$/gm)].map((m) => m[1]) : null
}

test('cobertura: toda clave que aparece en el catálogo (hallazgos, tratamientos, Valores) o en la lista de claves válidas tiene su traducción; una clave nueva sin traducir hace fallar esta prueba', (t) => {
  const deHallazgos = clavesDelCatalogo('hallazgos.md'), deTratamientos = clavesDelCatalogo('tratamientos.md')
  if (!deHallazgos || !deTratamientos) return t.skip('la carpeta contenido/ del cliente no está en esta copia')
  assert.deepEqual(CLAVES_DIBUJO.filter((k) => !(k in CLAVES)), [], 'claves válidas que el mapa no sabe traducir')
  assert.deepEqual(Object.keys(CLAVES).filter((k) => !CLAVES_DIBUJO.includes(k)), [], 'traducciones de claves que ya no son válidas')
  assert.deepEqual([...new Set(deHallazgos)].filter((k) => !CLAVES[k]?.dx), [], 'un hallazgo del catálogo con una clave que no se traduce como hallazgo ("destruido" la tiene, sin dibujo, a propósito)')
  assert.deepEqual([...new Set(deTratamientos)].filter((k) => !CLAVES[k]?.plan), [], 'un tratamiento del catálogo con una clave que no se dibuja como tratamiento')
  assert.deepEqual([...new Set(filasDeFabrica().flatMap((f) => (f.dibujo ? [f.dibujo] : [])))].filter((k) => !CLAVES[k]), [], 'una fila de Valores con una clave que el mapa no conoce')
})

test('la clave del catálogo se traduce a la condición del dibujo, aunque no se llamen igual (color es oscurecido, lesion_apical es lesion, regeneracion_osea es regeneracion)', () => {
  const dx = (dibujo, extra = {}) => dibujoDiagnostico([{ nombre: 'Nombre que puso la clínica', dientes: [16], caras: [], dibujo, ...extra }]).mapa[16]?.[0]
  const plan = (dibujo) => dibujoPlan([{ nombre: 'Nombre que puso la clínica', dientes: [16], dibujo }]).mapa[16]?.[0]
  assert.equal(dx('color').tipo, 'oscurecido')
  assert.equal(dx('lesion_apical').tipo, 'lesion')
  assert.equal(plan('regeneracion_osea').tipo, 'regeneracion')
  assert.equal(plan('extraccion').tipo, 'extraccion')
  assert.equal(dx('destruido'), undefined, 'un diente muy destruido no tiene dibujo: queda con el anillo gris')
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'x', dientes: [16], caras: [], dibujo: 'destruido' }]).resaltar, [16])
  assert.equal(dx('ferulizacion', { opcion: { tipo: 'estado', valor: 'deficiente' } }).estado, 'problema')
  assert.equal(plan('ferulizacion'), undefined, 'una ferulización planeada no se dibuja')
})

test('la clave manda sobre el nombre, y sin clave (datos de antes) se busca por nombre: un hallazgo renombrado se dibuja igual, y una clave que el mapa no conoce no rompe nada', () => {
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'Caries dental', dientes: [36], caras: ['oclusal'], dibujo: 'caries' }]).mapa, { 36: [{ tipo: 'caries', caras: ['oclusal'] }] })
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'Caries', dientes: [36], caras: ['oclusal'], dibujo: null }]).mapa, { 36: [{ tipo: 'caries', caras: ['oclusal'] }] })
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'Caries', dientes: [36], caras: ['oclusal'], dibujo: 'clave_futura' }]).mapa, { 36: [{ tipo: 'caries', caras: ['oclusal'] }] })
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Caries dental', dibujo: 'caries' }])), ['caries'], 'la rueda también se entera por la clave')
  assert.equal(sinClasificar([{ nombre: 'Caries dental', dibujo: 'caries' }]), 0)
  assert.equal(sinClasificar([{ nombre: 'Caries dental', dibujo: null }]), 1, 'sin clave y sin nombre conocido: la rueda lo dice')
  // un tratamiento renombrado: la línea del plan guardó su clave
  assert.deepEqual(dibujoPlan([{ nombre: 'Mi corona especial', dientes: [14], dibujo: 'corona' }]).mapa, { 14: [{ tipo: 'corona' }] })
})

test('estado: bueno se dibuja en buen estado y no enciende nada; cualquier otro se dibuja "con problema" y enciende "tratamientos previos con problemas" (una corona con fractura no puede salir como "Sin hallazgos")', () => {
  const corona = (valor) => ({ nombre: 'Corona existente', dibujo: 'corona', dientes: [14], caras: [], opcion: valor ? { tipo: 'estado', valor } : null })
  for (const bueno of ['ok', 'aceptable']) {
    assert.deepEqual(dibujoDiagnostico([corona(bueno)]).mapa[14], [{ tipo: 'corona', estado: 'bien' }])
    assert.deepEqual(encendidas(ruedaDe([corona(bueno)])), [])
  }
  assert.deepEqual(dibujoDiagnostico([corona(null)]).mapa[14], [{ tipo: 'corona' }], 'sin estado marcado no se inventa ninguno')
  assert.deepEqual(encendidas(ruedaDe([corona(null)])), [])
  for (const malo of ['con_fractura', 'con_filtracion', 'con_desgaste', 'poco_estetico', 'deficiente', 'no_aceptable', 'mal_posicionado']) {
    assert.deepEqual(dibujoDiagnostico([corona(malo)]).mapa[14], [{ tipo: 'corona', estado: 'problema' }], malo)
    assert.deepEqual(encendidas(ruedaDe([corona(malo)])), ['tratamientos'], malo)
  }
  assert.deepEqual(encendidas(ruedaDe([corona('con_color')])), ['tratamientos', 'oscuras'], 'cambio de color también enciende dientes oscurecidos')
  const implante = (valor) => ruedaDe([{ nombre: 'Implante existente', dibujo: 'implante', opcion: { tipo: 'estado', valor } }])
  assert.deepEqual(encendidas(implante('con_perdida_osea')), ['encias', 'tratamientos'], 'pérdida de hueso: también encías y hueso')
  assert.deepEqual(encendidas(implante('con_encia_retraida')), ['encias', 'tratamientos'])
  assert.deepEqual(encendidas(implante('mal_posicionado')), ['tratamientos'])
  assert.equal(sinClasificar([corona(null), corona('ok'), corona('con_fractura')]), 0, 'lo existente nunca cuenta como sin clasificar')
})

test('conductos y ferulización con estado malo se dibujan con problema (sin esto el dibujo fallaba con "Estado inválido") y enciende la rueda', () => {
  const endo = (valor) => ({ nombre: 'Diente con tratamiento de nervio previo', dibujo: 'conductos', dientes: [36], caras: [], opcion: { tipo: 'estado', valor } })
  assert.deepEqual(dibujoDiagnostico([endo('no_aceptable')]).mapa[36], [{ tipo: 'conductos', estado: 'problema' }])
  assert.deepEqual(dibujoDiagnostico([endo('aceptable')]).mapa[36], [{ tipo: 'conductos', estado: 'bien' }])
  assert.deepEqual(encendidas(ruedaDe([endo('no_aceptable')])), ['tratamientos'])
  const fer = { nombre: 'Dientes unidos con férula (ferulización)', dibujo: 'ferulizacion', dientes: [31, 41], caras: [], opcion: { tipo: 'estado', valor: 'deficiente' } }
  for (const m of [realista, plana]) {
    m.construir({ diagnostico: { ...dibujoDiagnostico([endo('no_aceptable')]).mapa, ...dibujoDiagnostico([fer]).mapa } })
  }
  assert.deepEqual(encendidas(ruedaDe([fer])), ['tratamientos'])
})

test('grado leve, moderado o severo se dibuja como 1, 2 o 3 (desgaste, recesión, lesión apical y pérdida de hueso); sin grado, el más leve', () => {
  for (const [dibujo, tipo] of [['desgaste', 'desgaste'], ['recesion', 'recesion'], ['lesion_apical', 'lesion'], ['hueso', 'hueso']]) {
    const g = (valor) => dibujoDiagnostico([{ nombre: 'x', dibujo, dientes: [33], caras: [], opcion: valor ? { tipo: 'grado', valor } : null }]).mapa[33][0]
    assert.deepEqual([g('leve'), g('moderado'), g('severo'), g(null)], [1, 2, 3, 1].map((grado) => ({ tipo, grado })), dibujo)
  }
})

test('ubicación raíz dibuja fractura de raíz; sin ubicación marcada o en corona, fractura de corona (no se afirma "raíz" sin que nadie lo marque)', () => {
  const f = (opcion) => dibujoDiagnostico([{ nombre: 'Diente fracturado o fisurado', dibujo: 'fractura', dientes: [11], caras: [], opcion }]).mapa[11][0].tipo
  assert.equal(f({ tipo: 'ubicacion', valor: 'raiz' }), 'fractura_raiz')
  assert.equal(f({ tipo: 'ubicacion', valor: 'corona' }), 'fractura_corona')
  assert.equal(f(null), 'fractura_corona')
})

test('los hallazgos viejos "en mal estado" se dibujan con problema y encienden la rueda, aunque no traigan opción', () => {
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'Corona o puente en mal estado', dientes: [26], caras: [] }]).mapa[26], [{ tipo: 'corona', estado: 'problema' }])
  assert.deepEqual(dibujoDiagnostico([{ nombre: 'Restauración filtrada o en mal estado', dibujo: 'restauracion_mala', dientes: [27], caras: ['oclusal'] }]).mapa[27], [{ tipo: 'restauracion', caras: ['oclusal'], estado: 'problema' }])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Renombrado', dibujo: 'corona_mala' }])), ['tratamientos'])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Diente impactado con infección' }])), ['caries', 'posicion'])
})

test('periodontitis, gingivitis y placa y sarro se pueden marcar en dientes: la periodontitis se dibuja como pérdida de hueso con su grado, las otras dos dejan el anillo gris; todas encienden encías', () => {
  const r = dibujoDiagnostico([
    { nombre: 'Periodontitis', dibujo: 'hueso', dientes: [31], caras: [], opcion: { tipo: 'grado', valor: 'severo' } },
    { nombre: 'Gingivitis', dientes: [21], caras: [] },
    { nombre: 'Placa y sarro', dientes: [], caras: [] },
  ])
  assert.deepEqual(r.mapa, { 31: [{ tipo: 'hueso', grado: 3 }] })
  assert.deepEqual(r.resaltar, [21])
  assert.deepEqual(encendidas(ruedaDe([{ nombre: 'Periodontitis' }, { nombre: 'Gingivitis' }, { nombre: 'Placa y sarro' }])), ['encias'])
})

test('la parte inferior de la cara se lista pero no enciende nada ni cuenta como "no clasificado"; el dolor de los músculos de la cara enciende mordida y mandíbula', () => {
  assert.deepEqual(encendidas(ruedaDe([], ['cara_inferior_corta', 'cara_inferior_alargada'])), [])
  assert.equal(sinClasificar([], ['cara_inferior_corta', 'perfil']), 0)
  assert.deepEqual(encendidas(ruedaDe([], ['atm_dolor_muscular'])), ['oclusion'])
})

test('la resina planeada NO toma las caras de una restauración sana: se dibujan solo las de la caries (no se le dice al paciente que se rehace algo que está bien)', () => {
  const sana = (opcion) => ({ nombre: 'Restauración existente', dientes: [46], caras: ['oclusal', 'distal'], ...(opcion ? { opcion } : {}) })
  const caries = { nombre: 'Caries', dientes: [46], caras: ['mesial'] }
  const resina = [{ nombre: 'Resina simple', dientes: [46] }]
  const solo = { 46: [{ tipo: 'restauracion', caras: ['mesial'] }] }
  assert.deepEqual(dibujoPlan(resina, [sana({ tipo: 'estado', valor: 'ok' }), caries]).mapa, solo, 'en buen estado')
  assert.deepEqual(dibujoPlan(resina, [sana({ tipo: 'estado', valor: 'aceptable' }), caries]).mapa, solo, 'aceptable')
  assert.deepEqual(dibujoPlan(resina, [sana(null), caries]).mapa, solo, 'sin estado marcado')
  assert.deepEqual(dibujoPlan(resina, [sana({ tipo: 'estado', valor: 'con_fractura' }), caries]).mapa, { 46: [{ tipo: 'restauracion', caras: ['oclusal', 'distal', 'mesial'] }] }, 'con problema sí se rehace')
})

test('una restauración existente sana y una resina planeada en el mismo diente, sin caries: la resina sale como marca genérica (sin caras) y la restauración sana no se pinta como planeada, porque rehacer algo que está bien no es lo que se planea', () => {
  const hallazgos = [{ nombre: 'Restauración existente', dibujo: 'restauracion', dientes: [36], caras: ['oclusal', 'mesial'], opcion: { tipo: 'estado', valor: 'ok' } }]
  const plan = dibujoPlan([{ nombre: 'Resina simple', dientes: [36] }], hallazgos)
  assert.deepEqual(plan.mapa[36], [{ tipo: 'restauracion_general' }], 'la resina no toma las caras de una restauración sana')
  const dx = dibujoDiagnostico(hallazgos)
  assert.deepEqual(dx.mapa[36], [{ tipo: 'restauracion', caras: ['oclusal', 'mesial'], estado: 'bien' }], 'en el diagnóstico sigue como existente y sana')
  assert.ok(!JSON.stringify(plan.mapa).includes('mesial'), 'ninguna cara de la restauración sana pasó al plan')
})

// ── Estado de varias casillas en el dibujo y la rueda (regla y §2) ───────────────────────────────
test('con varios estados juntos, uno bueno y uno malo cuentan como problema, y cada casilla suma sus sectores de la rueda (regla: Oscurecido y las que no incluyen OK)', () => {
  const corona = (valor) => ({ nombre: 'Corona existente', dibujo: 'corona', dientes: [14], caras: [], opcion: { tipo: 'estado', valor } })
  assert.equal(dibujoDiagnostico([corona('con_desgaste,con_fractura')]).mapa[14][0].estado, 'problema')
  assert.equal(dibujoDiagnostico([corona('ok')]).mapa[14][0].estado, 'bien')
  const rueda = (valor) => Object.entries(ruedaDe([corona(valor)])).filter(([, v]) => v).map(([k]) => k)
  assert.deepEqual(rueda('con_fractura,con_color'), ['tratamientos', 'oscuras'])
  assert.deepEqual(rueda('con_fractura'), ['tratamientos'])
  assert.deepEqual(rueda('ok'), [])
  const imp = (valor) => Object.entries(ruedaDe([{ nombre: 'Implante existente', dibujo: 'implante', opcion: { tipo: 'estado', valor } }])).filter(([, v]) => v).map(([k]) => k)
  assert.deepEqual(imp('mal_posicionado,con_perdida_osea'), ['encias', 'tratamientos'])
})
