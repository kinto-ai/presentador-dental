import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

// Datos de prueba del documento, compartidos por presupuesto.check.mjs y scripts/muestra-pdf.mjs: el caso real del 2-nov (Tarea 3.1) y un plan largo de 12 tratamientos.
const fabrica = (f) => readFileSync(new URL(`../contenido/${f}`, import.meta.url), 'utf8')
/** Los anexos de fábrica como los trae la base (con su texto) y cuáles van; `propios` suma anexos de la clínica. */
export const anexosDe = ({ consentimiento = true, pago = true, propios = [] } = {}) => [
  { id: 'a1', clave: 'consentimiento-ortodoncia', titulo: 'Consentimiento de ortodoncia', texto: fabrica('consentimiento-ortodoncia.md'), elegido: consentimiento },
  { id: 'a2', clave: 'opciones-pago', titulo: 'Opciones de pago', texto: fabrica('opciones-pago.md'), elegido: pago },
  ...propios,
]
/** Los mismos anexos como llegan de la base a armarDatos (sin `elegido`: eso lo decide armarDatos). */
export const filasAnexos = anexosDe().map(({ elegido: _e, ...a }) => a)
const contado = { nombre: 'Pago de contado', tipo: 'porcentaje', valor: 10 }
export const clinica = { nombre: 'Clínica Dental Demo', direccion: 'Avenida Central, San José', telefonos: '2556-0000 / 8888-0000', correo: 'clinica@ejemplo.test', color: '#2AA9A6', logo: null, textoImpuestos: null }
const profesional = { nombre: 'Dr. Juan Pérez', codigo: 'CCD-4321' }
const plan = { nombre: 'Ortodoncia con brackets', numero: '0001', fecha: new Date(2026, 10, 2), vencimiento: new Date(2026, 11, 2) }
export const item = (id, etapaId, nombre, precio, extra = {}) => ({ id, etapaId, nombre, unidad: 'unidad', precio, cantidad: 1, opcional: false, dientes: [], texto: null, ...extra })

/** El caso de la Tarea 3.1 más un paciente con tildes y ñ. */
export function caso31(cambios = {}) {
  return {
    clinica, profesional, plan,
    paciente: { nombre: 'Íñigo Peña Muñoz', cedula: '1-1111-2222' },
    encargado: null,
    hallazgos: [{ nombre: 'Caries', texto: 'Una caries es una zona del diente que se fue desgastando por las bacterias.', dientes: [47], caras: ['oclusal'], observaciones: 'Sensible al frío' }],
    ortodoncia: {
      clase: 'II',
      hallazgos: [
        { clave: 'clase_II', titulo: 'Maloclusión Clase II', texto: 'Los dientes de arriba quedan más adelante que los de abajo al morder.' },
        { clave: 'apinamiento', titulo: 'Apiñamiento', texto: 'Algunos dientes no tienen espacio y se montan unos sobre otros.' },
        { clave: 'mordida_abierta', titulo: 'Mordida abierta', texto: 'Al cerrar, los dientes de adelante no se tocan.' },
        { clave: 'mordida_cruzada_posterior', titulo: 'Mordida cruzada posterior', texto: 'Los dientes de atrás de arriba muerden por dentro de los de abajo.' },
        { clave: 'perfil', titulo: 'Perfil convexo', texto: 'Su perfil de lado es un poco curvo hacia afuera.' },
      ],
      observaciones: null,
    },
    etapas: [
      { id: 'e1', orden: 1, nombre: 'Corrección con brackets', descripcion: 'Colocación de brackets y controles mensuales durante unos 18 meses.', descuento: contado },
      { id: 'e2', orden: 2, nombre: 'Contención y estética', descripcion: null, descuento: null },
    ],
    items: [
      item('i1', 'e1', 'Ortodoncia con brackets metálicos', 1_200_000, { unidad: 'cuotas', cuotas: { prima: 300_000, mensualidad: 50_000, meses: 18 }, texto: 'Los brackets son piezas pequeñas que se pegan a los dientes y, con un alambre, los mueven poco a poco.' }),
      item('i2', 'e1', 'Resina simple', 30_000, { unidad: 'diente', dientes: [47], texto: 'La resina es un material del color del diente que reconstruye la parte dañada.' }),
      item('i3', 'e2', 'Retenedor fijo', 80_000, { texto: 'El retenedor mantiene los dientes en su nueva posición al terminar.' }),
      item('i4', 'e2', 'Blanqueamiento dental', 150_000, { opcional: true, texto: 'El blanqueamiento aclara el color de los dientes.' }),
    ],
    descuentoPlan: null,
    anexos: anexosDe(),
    ...cambios,
  }
}

/** Un plan largo: 12 tratamientos con nombres de dos líneas y un monto de 8 cifras, para que la tabla pase de página. */
export function plan12() {
  const larga = 'con una descripción bastante larga para que el nombre ocupe más de una línea dentro de la tabla del presupuesto'
  const etapas = [1, 2, 3].map((n) => ({ id: `e${n}`, orden: n, nombre: `Etapa ${n} de prueba`, descripcion: `Descripción de la etapa ${n} que también ocupa su lugar en la página.`, descuento: null }))
  const items = Array.from({ length: 12 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0')
    return item(`x${n}`, `e${Math.floor(i / 4) + 1}`, `Servicio ${n} ${larga} FIN${n}`, i === 11 ? 12_345_678 : 100_000 + i * 7_777)
  })
  return caso31({ items, etapas, hallazgos: caso31().hallazgos.concat(Array.from({ length: 3 }, (_, i) => ({ nombre: `Hallazgo extra ${i}`, texto: 'Texto de relleno para empujar la tabla hacia el final de la página. '.repeat(3), dientes: [], caras: [], observaciones: null }))), anexos: anexosDe({ consentimiento: false, pago: false }) })
}


const sin = (nombre, dientes = [], caras = [], texto = null, observaciones = null) => ({ nombre, texto, dientes, caras, observaciones })
const una = (etapaItems, nombre = 'Etapa única') => ({ etapas: [{ id: 'e1', orden: 1, nombre, descripcion: null, descuento: null }], items: etapaItems })

/** Caries y ortodoncia con brackets (la rueda enciende caries, mordida y dientes apretados; los brackets no se dibujan). */
export function casoCariesBrackets() {
  const base = caso31()
  return caso31({
    hallazgos: [sin('Caries', [47], ['oclusal'], base.hallazgos[0].texto, 'Sensible al frío'), sin('Caries', [36], ['mesial', 'oclusal']), sin('Mancha blanca (caries incipiente)', [11], ['vestibular'])],
    items: [...base.items.slice(0, 2), item('i2b', 'e1', 'Resina simple', 30_000, { unidad: 'diente', dientes: [36] }), ...base.items.slice(2)],
  })
}

/** Pieza ausente con implante y corona, una endodoncia con su corona y una muela del juicio retenida. Sin ortodoncia. */
export function casoImplanteCoronaEndodoncia() {
  return caso31({
    paciente: { nombre: 'Marcela Quesada Vargas', cedula: '3-0444-0555' },
    plan: { nombre: 'Rehabilitación', numero: '0002', fecha: new Date(2026, 10, 9), vencimiento: new Date(2026, 11, 9) },
    ortodoncia: null,
    hallazgos: [
      sin('Diente ausente', [36], [], 'Falta una pieza.'), sin('Nervio sin vida (necrosis pulpar)', [21]), sin('Cambio de color del diente', [21]), sin('Infección en la raíz (absceso)', [21]),
      sin('Corona o puente en mal estado', [14]), sin('Recesión de encía', [33]), sin('Diente retenido o impactado', [48]), sin('Diente con tratamiento de nervio previo', [46]),
    ],
    ...una([
      item('a1', 'e1', 'Implante dental', 650_000, { dientes: [36] }), item('a2', 'e1', 'Corona sobre implante', 380_000, { dientes: [36] }),
      item('a3', 'e1', 'Endodoncia en diente anterior', 180_000, { dientes: [21] }), item('a4', 'e1', 'Corona de porcelana o zirconio', 320_000, { unidad: 'diente', dientes: [21] }),
      item('a5', 'e1', 'Corona de porcelana o zirconio', 320_000, { unidad: 'diente', dientes: [14] }), item('a6', 'e1', 'Extracción de muela del juicio', 90_000, { dientes: [48] }),
    ], 'Rehabilitación'),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** Un niño con dientes de leche: encargado, caries, un diente perdido antes de tiempo y un tratamiento que el dibujo no muestra. */
export function casoNino() {
  return caso31({
    paciente: { nombre: 'Mateo Rojas Jiménez', cedula: null },
    encargado: { nombre: 'Laura Jiménez Mora', cedula: '1-0999-0888' },
    plan: { nombre: 'Cuidado de sus dientes de leche', numero: '0003', fecha: new Date(2026, 10, 9), vencimiento: new Date(2026, 11, 9) },
    ortodoncia: null,
    hallazgos: [sin('Caries en diente de leche', [54], ['oclusal', 'distal']), sin('Caries en diente de leche', [75], ['oclusal']), sin('Diente ausente', [84]), sin('Cambio de color del diente', [52])],
    ...una([
      item('n1', 'e1', 'Resina simple', 25_000, { unidad: 'diente', dientes: [54] }), item('n2', 'e1', 'Corona de acero para diente de leche', 45_000, { unidad: 'diente', dientes: [75] }),
      item('n3', 'e1', 'Mantenedor de espacio', 60_000, { dientes: [84] }), item('n4', 'e1', 'Limpieza con flúor', 20_000),
    ], 'Cuidado'),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** Dentición mixta: un niño con piezas de leche y permanentes en el mismo plan. */
export function casoMixto() {
  return caso31({
    ortodoncia: null,
    hallazgos: [sin('Caries en diente de leche', [65], ['oclusal']), sin('Caries', [16], ['oclusal']), sin('Diente rotado (giroversión)', [21])],
    ...una([item('m1', 'e1', 'Resina simple', 25_000, { unidad: 'diente', dientes: [65, 16] })]),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** Un logo de verdad (PNG de 380x112 en el color de la clínica) como lo trae logoComoDato: texto data:. */
export function logoDePrueba() {
  const w = 380, h = 112, fila = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [0x2a, 0xa9, 0xa6, 0xff]).flat())])
  const crudo = deflateSync(Buffer.concat(Array.from({ length: h }, () => fila)))
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0 }
  const trozo = (tipo, datos) => { const b = Buffer.concat([Buffer.from(tipo), datos]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(datos.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]) }
  const cab = Buffer.alloc(13); cab.writeUInt32BE(w, 0); cab.writeUInt32BE(h, 4); cab[8] = 8; cab[9] = 6
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', crudo), trozo('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}

/** Sin ningún diagnóstico (ni hallazgos ni ortodoncia): solo un plan con tratamientos en dientes. */
export function casoSinDiagnostico() {
  return caso31({ hallazgos: [], ortodoncia: null, ...una([item('s1', 'e1', 'Corona', 300_000, { dientes: [14] }), item('s2', 'e1', 'Resina simple', 30_000, { unidad: 'diente', dientes: [36] })]), anexos: anexosDe({ consentimiento: false }) })
}

/** Solo ortodoncia: sin ningún diente en hallazgos ni en tratamientos. */
export function casoSoloOrtodoncia() {
  const base = caso31()
  return caso31({ hallazgos: [], items: base.items.filter((i) => i.dientes.length === 0) })
}

/** Un hallazgo renombrado por la clínica, uno que no existe, líneas agregadas desde Valores (nombres «Tipo, subtipo») y un número de pieza inválido. */
export function casoRenombradoYValores() {
  return caso31({
    ortodoncia: null,
    hallazgos: [sin('Caries', [47], ['oclusal']), sin('Caries profunda (nombre de la clínica)', [36]), sin('Placa y sarro'), sin('Caries', [19], ['oclusal'])],
    ...una([
      item('v1', 'e1', 'Corona', 300_000, { dientes: [14] }), item('v2', 'e1', 'Restauración, 2 caras', 45_000, { unidad: 'diente', dientes: [47] }),
      item('v3', 'e1', 'Tratamiento endodóntico, 2 conductos', 150_000, { unidad: 'diente', dientes: [36] }), item('v4', 'e1', 'Carilla', 250_000, { dientes: [11] }),
      item('v5', 'e1', 'Apicectomía', 120_000, { dientes: [21] }), item('v6', 'e1', 'Prótesis, Acrílico', 400_000, { dientes: [25] }), item('v7', 'e1', 'Gingivectomía', 80_000, { dientes: [13] }),
    ]),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** Tratamientos opcionales junto a los firmes. */
export function casoOpcionales() {
  return caso31({
    ortodoncia: null, hallazgos: [sin('Caries', [47], ['oclusal'])],
    ...una([item('o1', 'e1', 'Corona', 300_000, { dientes: [14] }), item('o2', 'e1', 'Carilla', 250_000, { dientes: [11], opcional: true }), item('o3', 'e1', 'Blanqueamiento externo', 150_000, { dientes: [21], opcional: true })]),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** Caries y restauración sin caras marcadas, y su resina. */
export function casoSinCaras() {
  return caso31({
    ortodoncia: null,
    hallazgos: [sin('Caries', [36]), sin('Restauración filtrada o en mal estado', [37]), sin('Caries', [38], ['oclusal']), sin('Hallazgo propio de la clínica', [11]), sin('Recesión de encía', [33]), sin('Diente fracturado o fisurado', [21])],
    ...una([item('c1', 'e1', 'Resina simple', 30_000, { unidad: 'diente', dientes: [36, 38] }), item('c2', 'e1', 'Resina simple', 30_000, { unidad: 'diente', dientes: [37] }), item('c3', 'e1', 'Reconstrucción por fractura', 60_000, { dientes: [21] }), item('c4', 'e1', 'Corona de porcelana o zirconio', 300_000, { dientes: [14] })]),
    anexos: anexosDe({ consentimiento: false }),
  })
}

/** La portada más exigente: logo, nombre largo de la clínica, nombre del plan de dos renglones, encargado y varios hallazgos. En la hoja que se pida. */
export function casoPortadaLarga(hoja = 'carta') {
  const base = casoCariesBrackets()
  return {
    ...base,
    clinica: { ...clinica, hoja, logo: logoDePrueba(), nombre: 'Clínica Dental Integral Doctores Pérez, Rodríguez y Asociados de San José' },
    plan: { ...base.plan, nombre: 'Rehabilitación completa de la sonrisa con ortodoncia, implantes y blanqueamiento' },
    encargado: { nombre: 'Laura Jiménez Mora', cedula: '1-0999-0888' },
    hallazgos: [...base.hallazgos, { nombre: 'Hallazgo propio de la clínica', texto: null, dientes: [], caras: [], observaciones: null }, { nombre: 'Diente ausente', texto: null, dientes: [26], caras: [], observaciones: null }],
  }
}
