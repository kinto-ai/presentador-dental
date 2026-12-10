// De lo que la app ya tiene (hallazgos y tratamientos del catálogo, lo marcado en ortodoncia) a lo que dibuja la dentadura y a la rueda de 8 categorías.
// Todo son funciones puras (la prueba es mapa.check.mjs). Regla de fondo: lo que no tiene un dibujo o una categoría claros NO se inventa;
// queda sin dibujo y se devuelve en `sinDibujo` para que se vea qué falta. Nada de esto sabe de PDF: la pantalla de diagnóstico lo puede usar igual.
import type { Cara, Condicion, Denticion, MapaCondiciones } from './odontograma.js'

/** Lo que eligió quien diagnosticó: un grado (leve, moderado, severo), un estado (en buen estado, con filtración...) o una ubicación (corona, raíz). */
export type Opcion = { tipo: 'grado' | 'estado' | 'ubicacion'; valor: string }
/** `dibujo` es la clave fija del catálogo (la que no cambia si la clínica renombra el hallazgo); sin ella se busca por nombre (datos de antes). */
export type HallazgoEntrada = { nombre: string; dientes: number[]; caras: string[]; dibujo?: string | null; opcion?: Opcion | null }
export type TratamientoEntrada = { nombre: string; dientes: number[]; dibujo?: string | null }

// ── las 8 categorías de la rueda (nombres propios, en el orden en que se dibujan) ─────────────────
export const CATEGORIAS = [
  { id: 'ausentes', texto: 'Dientes que faltan' },
  { id: 'caries', texto: 'Caries o infecciones' },
  { id: 'encias', texto: 'Encías y hueso de soporte' },
  { id: 'esmalte', texto: 'Esmalte gastado o dañado' },
  { id: 'tratamientos', texto: 'Tratamientos previos con problemas' },
  { id: 'oclusion', texto: 'Mordida y mandíbula' },
  { id: 'posicion', texto: 'Dientes fuera de posición' },
  { id: 'oscuras', texto: 'Dientes oscurecidos' },
] as const
export type CategoriaId = (typeof CATEGORIAS)[number]['id']

// ── UNA SOLA TABLA: de la clave del catálogo a lo que se dibuja y a lo que enciende en la rueda ─────
// La clave (`hallazgos.dibujo`, `tratamientos.dibujo`, `items.dibujo`) es corta y fija: el documento no depende del nombre que la clínica le ponga a algo.
// `dx`: el hallazgo en el diagnóstico (lo que existe hoy). `plan`: el tratamiento planeado (azul). Una clave sin `dx` no se dibuja como hallazgo; sin `plan`, tampoco como tratamiento.
// Regla de fondo: lo que no tiene un dibujo o una categoría claros NO se inventa; queda sin dibujo y se devuelve en `sinDibujo` para que se vea qué falta.
type Ctx = { caras: Cara[]; opcion: Opcion | null }
type ReglaDx = {
  /** Sin esta función, el hallazgo no tiene dibujo (el diente se marca con el anillo gris). */
  dibujo?: (x: Ctx) => Condicion
  /** Qué gajos de la rueda enciende (depende del estado: algo en buen estado no enciende nada). */
  cats: (x: Ctx) => CategoriaId[]
  /** No enciende nada y está bien así (un tratamiento previo en buen estado, la mordida Clase I): no cuenta como hallazgo sin clasificar. */
  neutro?: boolean
  /** En cuáles piezas se puede dibujar (el seno maxilar solo en las superiores; en otra pieza el hallazgo queda sin dibujo). */
  piezas?: (pieza: number) => boolean
}
type ReglaClave = { dx?: ReglaDx; plan?: (caras: Cara[]) => Condicion }
const superior = (p: number) => [1, 2, 5, 6].includes(Math.floor(p / 10))
const cond = (tipo: string, extra: Record<string, unknown> = {}) => ({ tipo, ...extra }) as Condicion
// Sin cara marcada no se inventa una: va la marca genérica de la corona (`<tipo>_general`), que el plan usa también para taparla.
const conCaras = (tipo: string, caras: Cara[], extra: Record<string, unknown> = {}) => (caras.length > 0 ? cond(tipo, { caras, ...extra }) : cond(`${tipo}_general`, extra))
const resina = (caras: Cara[]) => (caras.length > 0 ? cond('restauracion', { caras }) : cond('restauracion_general'))
const siempre = (...cats: CategoriaId[]) => () => cats

const GRADO: Record<string, 1 | 2 | 3> = { leve: 1, moderado: 2, severo: 3 }
/** Grado leve, moderado o severo como 1, 2 o 3. Sin grado marcado no se inventa severidad: va el más leve (el dibujo no lo dice en palabras). */
const gradoDe = (o: Opcion | null): 1 | 2 | 3 => (o?.tipo === 'grado' ? GRADO[o.valor] : undefined) ?? 1
const conGrado = (tipo: string) => (x: Ctx) => cond(tipo, { grado: gradoDe(x.opcion) })

/** Estado de un tratamiento existente: "en buen estado" y "aceptable" son buenos; cualquier otro es "con problema". Sin estado marcado, ninguno (no se inventa). */
const BUENOS = ['ok', 'aceptable']
/** `valor` trae todas las opciones marcadas juntas por coma ("con_desgaste,con_fractura"): el estado de varias casillas (regla). */
export const valoresDe = (o: Opcion | null): string[] => (o?.valor ? o.valor.split(',') : [])
/** Bien solo si todo lo marcado es bueno; basta una casilla con problema para que sea "problema". */
const estadoDe = (o: Opcion | null): 'bien' | 'problema' | undefined => (o?.tipo === 'estado' ? (valoresDe(o).every((v) => BUENOS.includes(v)) ? 'bien' : 'problema') : undefined)
const conEstado = (tipo: string) => (x: Ctx) => { const estado = estadoDe(x.opcion); return cond(tipo, estado ? { estado } : {}) }
/** Un estado con problema enciende "Tratamientos previos con problemas"; con pérdida de hueso o encía retraída, también "Encías y hueso"; con cambio de color, también "Dientes oscurecidos". */
const catsDeEstado = (x: Ctx): CategoriaId[] => {
  if (estadoDe(x.opcion) !== 'problema') return []
  const v = valoresDe(x.opcion) // con varias casillas, cada una suma sus sectores (regla: "Oscurecido" enciende oscurecidos y las que no incluyen OK, problemas en tratamientos)
  return ['tratamientos', ...(v.includes('con_perdida_osea') || v.includes('con_encia_retraida') ? ['encias' as const] : []), ...(v.includes('con_color') ? ['oscuras' as const] : [])]
}
/** Un tratamiento que ya existe: en buen estado no enciende nada (neutro); con problema, lo de arriba. */
const existente = (tipo: string, plan?: ReglaClave['plan']): ReglaClave => ({ dx: { dibujo: conEstado(tipo), cats: catsDeEstado, neutro: true }, plan })
const planUnico = (tipo: string) => () => cond(tipo)

export const CLAVES: Record<string, ReglaClave> = {
  caries: { dx: { dibujo: (x) => conCaras('caries', x.caras), cats: siempre('caries') } },
  // Ubicación raíz dibuja fractura de raíz; sin ubicación marcada, corona genérica (no se afirma "raíz").
  fractura: { dx: { dibujo: (x) => cond(x.opcion?.tipo === 'ubicacion' && x.opcion.valor === 'raiz' ? 'fractura_raiz' : 'fractura_corona'), cats: siempre('esmalte') } },
  destruido: { dx: { cats: siempre('esmalte') } }, // el dibujo no tiene cómo mostrar un diente muy destruido: queda con el anillo gris
  desgaste: { dx: { dibujo: conGrado('desgaste'), cats: siempre('esmalte') } },
  color: { dx: { dibujo: () => cond('oscurecido'), cats: siempre('oscuras') } },
  necrosis: { dx: { dibujo: () => cond('necrosis'), cats: siempre('caries') } },
  conductos: existente('conductos', planUnico('conductos')),
  lesion_apical: { dx: { dibujo: conGrado('lesion'), cats: siempre('caries') } },
  instrumento: { dx: { dibujo: () => cond('instrumento'), cats: siempre('tratamientos') } },
  reabsorcion: { dx: { dibujo: () => cond('reabsorcion'), cats: siempre('caries') } },
  restauracion: { dx: { dibujo: (x) => conCaras('restauracion', x.caras, estadoDe(x.opcion) ? { estado: estadoDe(x.opcion) } : {}), cats: catsDeEstado, neutro: true }, plan: resina },
  // Hallazgos de antes que ya dicen "en mal estado" en su nombre: no traen opción, así que la clave lleva el estado.
  restauracion_mala: { dx: { dibujo: (x) => conCaras('restauracion', x.caras, { estado: 'problema' }), cats: siempre('tratamientos') } },
  corona_mala: { dx: { dibujo: () => cond('corona', { estado: 'problema' }), cats: siempre('tratamientos') } },
  poste: existente('poste', planUnico('poste')),
  ferulizacion: existente('ferulizacion'), // como tratamiento planeado no se dibuja
  carilla: existente('carilla', planUnico('carilla')),
  corona: existente('corona', planUnico('corona')),
  onlay: existente('onlay', planUnico('onlay')),
  puente: existente('puente', planUnico('puente')),
  protesis: existente('protesis', planUnico('protesis')),
  implante: existente('implante', planUnico('implante')),
  ausente: { dx: { dibujo: () => cond('ausente'), cats: siempre('ausentes') } },
  impactado: { dx: { dibujo: () => cond('impactado'), cats: siempre('posicion') } },
  impactado_infectado: { dx: { dibujo: () => cond('impactado'), cats: siempre('posicion', 'caries') } },
  recesion: { dx: { dibujo: conGrado('recesion'), cats: siempre('encias') } },
  hueso: { dx: { dibujo: conGrado('hueso'), cats: siempre('encias') } },
  sonrisa_gingival: { dx: { dibujo: () => cond('sonrisa_gingival'), cats: siempre('encias') } },
  hiperplasia: { dx: { dibujo: () => cond('hiperplasia'), cats: siempre('encias') } },
  seno: { dx: { dibujo: () => cond('seno'), cats: siempre(), piezas: superior } },
  // Solo como tratamiento planeado:
  apicectomia: { plan: planUnico('apicectomia') },
  blanqueamiento: { plan: planUnico('blanqueamiento') },
  regeneracion_osea: { plan: planUnico('regeneracion') },
  extraccion: { plan: planUnico('extraccion') },
}

// ── respaldo por NOMBRE (datos de antes de las claves, o hallazgos y tratamientos que no tienen clave) ───────────────────────────────
// Un hallazgo con `clave` toma todo de CLAVES; uno sin ella solo trae sus categorías. Lo que no está aquí no se clasifica ni se dibuja.
type ReglaNombre = { clave?: string; cats?: CategoriaId[]; neutro?: boolean }
export const HALLAZGOS: Record<string, ReglaNombre> = {
  'Caries': { clave: 'caries' },
  'Mancha blanca (caries incipiente)': { cats: ['caries'] },
  'Restauración filtrada o en mal estado': { clave: 'restauracion_mala' },
  'Diente fracturado o fisurado': { clave: 'fractura' },
  'Desgaste dental': { clave: 'desgaste' },
  'Desgaste en el cuello del diente': { cats: ['esmalte'] },
  'Sensibilidad dental': { cats: [] },
  'Cambio de color del diente': { clave: 'color' },
  'Nervio inflamado (pulpitis)': { cats: ['caries'] },
  'Nervio sin vida (necrosis pulpar)': { clave: 'necrosis' },
  'Infección en la raíz (absceso)': { clave: 'lesion_apical' },
  'Diente con tratamiento de nervio previo': { clave: 'conductos' },
  'Raíz remanente': { cats: ['caries'] },
  'Diente con movilidad': { cats: ['encias'] },
  'Corona o puente en mal estado': { clave: 'corona_mala' },
  'Caries en diente de leche': { clave: 'caries' },
  'Diente ausente': { clave: 'ausente' },
  'Diente retenido o impactado': { clave: 'impactado' },
  'Tercer molar (muela del juicio)': { cats: [] },
  'Diente de más (supernumerario)': { cats: [] },
  'Placa y sarro': { cats: ['encias'] },
  'Gingivitis': { cats: ['encias'] },
  'Periodontitis': { clave: 'hueso' },
  'Recesión de encía': { clave: 'recesion' },
  'Sonrisa gingival': { clave: 'sonrisa_gingival' },
  'Apiñamiento dental': { cats: ['posicion'] },
  'Espacios entre dientes (diastema)': { cats: ['posicion'] },
  'Diente rotado (giroversión)': { cats: ['posicion'] },
  'Maloclusión Clase I': { cats: [], neutro: true }, // la relación normal entre las arcadas: no es un problema
  'Maloclusión Clase II': { cats: ['oclusion'] },
  'Maloclusión Clase III': { cats: ['oclusion'] },
  'Mordida abierta': { cats: ['oclusion'] },
  'Mordida profunda': { cats: ['oclusion'] },
  'Mordida cruzada anterior': { cats: ['oclusion'] },
  'Mordida cruzada posterior': { cats: ['oclusion'] },
  'Resalte aumentado': { cats: ['oclusion'] },
  'Desvío de la línea media': { cats: ['oclusion'] },
  'Bruxismo': { cats: ['oclusion'] },
  'Trastorno de la articulación (ATM)': { cats: ['oclusion'] },
  'Perfil facial': { cats: [], neutro: true }, // incluso "recto", que es lo normal: no es un problema ni queda sin clasificar
  'Dientes pequeños o de forma irregular': { cats: [] },
  'Pérdida de volumen o líneas de expresión': { cats: [] },
  'Lesión en tejidos blandos': { cats: [] },
  'Diente muy destruido': { clave: 'destruido' },
  'Agrandamiento de la encía (hiperplasia gingival)': { clave: 'hiperplasia' },
  'Seno maxilar bajo (neumatizado)': { clave: 'seno' },
  'Lesión en la punta de la raíz (lesión apical)': { clave: 'lesion_apical' },
  'Instrumento roto en el conducto': { clave: 'instrumento' },
  'Reabsorción de la raíz': { clave: 'reabsorcion' },
  'Implante existente': { clave: 'implante' },
  'Diente impactado con infección': { clave: 'impactado_infectado' },
  'Restauración existente': { clave: 'restauracion' },
  'Poste dentro de la raíz': { clave: 'poste' },
  'Dientes unidos con férula (ferulización)': { clave: 'ferulizacion' },
  'Carilla existente': { clave: 'carilla' },
  'Corona existente': { clave: 'corona' },
  'Onlay existente': { clave: 'onlay' },
  'Puente existente': { clave: 'puente' },
  'Prótesis existente': { clave: 'protesis' },
  'Otro diagnóstico': { cats: [] },
}

/** Lo marcado en la sección de ortodoncia (la `clave` de HallazgoOrtodoncia) y la categoría que enciende. El perfil y la parte inferior de la cara no encienden ninguna. */
export function categoriasDeOrtodoncia(clave: string): CategoriaId[] {
  if (clave === 'clase_I') return [] // Clase I es la relación normal
  if (/^clase_|^mordida_|^atm_/.test(clave) || clave === 'resalte' || clave === 'desvio_linea_media' || clave === 'desarmonia_esqueletica') return ['oclusion']
  if (clave === 'apinamiento' || clave === 'diastema') return ['posicion']
  return []
}
/** Lo de ortodoncia que no enciende nada y está bien así (no es un problema que clasificar): el perfil y la parte inferior de la cara. */
const ortodonciaNeutra = (k: string) => k === 'clase_I' || k === 'perfil' || k.startsWith('cara_inferior_')

// ── (b) tratamiento del catálogo por NOMBRE -> clave (respaldo) ──────────────────────────────────
// `null` = sin dibujo a propósito (no se hace sobre un diente, o la dentadura no tiene cómo mostrarlo). Los brackets y alineadores no se dibujan.
/** Las líneas que se agregan desde Valores (src/lib/valores.ts) y no están ligadas a un tratamiento del catálogo se llaman «Tipo» o «Tipo, subtipo» (2 caras, 3 conductos, Acrílico). */
const unoVarios = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
function desdeValores(): Record<string, string | null> {
  const caras = (tipo: string, clave: string) => Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${tipo}, ${unoVarios(n, 'cara', 'caras')}`, clave]))
  const conductos = (tipo: string) => Object.fromEntries([1, 2, 3, 4].map((n) => [`${tipo}, ${unoVarios(n, 'conducto', 'conductos')}`, 'conductos']))
  const sinDibujo = ['Ajustes oclusales', 'Alargamiento coronario', 'Alineadores invisibles', 'Aparato de corrección removible', 'Aparatos fijos, Brackets', 'Aparatos fijos, Brackets metálicos', 'Aparatos fijos, Brackets cerámicos', 'Destartraje (limpieza)', 'Destartraje y Pulido radicular', 'Aparatos fijos linguales', 'Aplicación de flúor tópico',
    'Asesoramiento de comportamiento y manejo del estrés', 'Cirugía plástica periodontal', 'Contención de ortodoncia', 'Elevación de seno maxilar', 'Eliminación de bolsas periodontales', 'Ferulización', 'Gingivectomía',
    'Gingivectomía con láser', 'Guía quirúrgica', 'Injerto de encía', 'Instrucciones de higiene oral', 'Mini-implantes de anclaje', 'Montaje de modelos en articulador', 'Ortodoncia cosmética', 'Ortodoncia Interceptiva', 'Otro',
    'Plano oclusal', 'Remoción de implante', 'Remoción de puente/ prótesis existente', 'Tracción ortodóncica',
    ...['Cerámica', 'Acrílico'].flatMap((m) => [2, 3, 4, 5, 6, 7, 8].map((n) => `Implante en desdentados, ${m} ${n} implantes`))]
  return {
    ...Object.fromEntries(sinDibujo.map((n) => [n, null])),
    'Apicectomía': 'apicectomia', 'Blanqueamiento externo': 'blanqueamiento', 'Exodoncia/ Extracción': 'extraccion', 'Exodoncia/ Extracción de tercer molar': 'extraccion', 'Implante': 'implante', 'Poste radicular': 'poste', 'Blanqueamiento interno': 'blanqueamiento', 'Carilla': 'carilla', 'Corona': 'corona', 'Corona provisional': 'corona', 'Onlay': 'onlay',
    'Prótesis, Acrílico': 'protesis', 'Prótesis, cromo cobalto': 'protesis', 'Puente': 'puente', 'Puente adhesivo': 'puente', 'Puente provisional': 'puente', 'Regeneración ósea': 'regeneracion_osea',
    ...caras('Reconstrucción del núcleo', 'restauracion'), ...caras('Restauración', 'restauracion'), ...caras('Restauración provisional', 'restauracion'),
    ...conductos('Retratamiento endodóntico'), ...conductos('Retratamiento endodóntico con remoción de instrumento'), ...conductos('Tratamiento endodóntico'),
  }
}
export const TRATAMIENTOS: Record<string, string | null> = {
  'Consulta diagnóstica': null, 'Radiografía': null, 'Radiografía panorámica': null, 'Estudio de ortodoncia': null, 'Fotografías clínicas': null,
  'Limpieza con flúor': null, 'Limpieza con raspado': null, 'Sellante de fosas y fisuras': null, 'Raspado y alisado radicular': null, 'Cirugía periodontal': null,
  'Resina simple': 'restauracion', 'Resina compleja': 'restauracion', 'Resina cervical': 'restauracion', 'Reconstrucción por fractura': 'restauracion', 'Provisional': null,
  'Endodoncia en diente anterior': 'conductos', 'Endodoncia en premolar': 'conductos', 'Endodoncia en molar': 'conductos', 'Retratamiento de endodoncia': 'conductos',
  'Pulpotomía': null, 'Poste y muñón': 'poste',
  'Corona de porcelana o zirconio': 'corona', 'Corona de metal y porcelana': 'corona', 'Corona metálica': 'corona',
  'Prótesis parcial removible': 'protesis', 'Prótesis total (dentadura completa)': 'protesis',
  'Implante dental': 'implante', 'Corona sobre implante': 'corona', 'Sobredentadura sobre implantes': null,
  'Extracción simple': 'extraccion', 'Extracción compleja': 'extraccion', 'Extracción de muela del juicio': 'extraccion', 'Exposición de diente retenido': null,
  'Ortodoncia con brackets metálicos': null, 'Ortodoncia con brackets estéticos': null, 'Alineadores transparentes (hasta 12)': null, 'Alineadores transparentes (hasta 25)': null,
  'Control mensual de ortodoncia': null, 'Retenedor fijo': null, 'Retenedor removible': null, 'Remoción de aparatos de ortodoncia': null,
  'Blanqueamiento en consultorio': 'blanqueamiento', 'Blanqueamiento en casa': 'blanqueamiento',
  'Carilla de resina directa': 'carilla', 'Carilla de resina indirecta': 'carilla', 'Carilla de porcelana': 'carilla',
  'Diseño de sonrisa': null, 'Toxina botulínica': null, 'Ácido hialurónico (relleno)': null,
  'Corona de acero para diente de leche': 'corona', 'Mantenedor de espacio': null,
  'Placa de descanso (miorrelajante)': null,
  ...desdeValores(),
}

// El catálogo es editable por la clínica: se busca sin importar mayúsculas, tildes ni espacios de más.
const clave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const buscar = <T,>(tabla: Record<string, T>, nombre: string): { hay: boolean; valor?: T } => {
  const k = clave(nombre)
  const hallado = Object.keys(tabla).find((n) => clave(n) === k)
  return hallado ? { hay: true, valor: tabla[hallado] } : { hay: false }
}

// ── dentición ────────────────────────────────────────────────────────────────────────────────────
const esPermanente = (p: number) => Number.isInteger(p) && p >= 11 && p <= 48 && p % 10 >= 1 && p % 10 <= 8
const esLeche = (p: number) => Number.isInteger(p) && p >= 51 && p <= 85 && p % 10 >= 1 && p % 10 <= 5
/** Qué dentición hay que dibujar según las piezas que trae el plan. Sin piezas, permanente (la dentadura de un adulto). */
export function denticionDe(piezas: number[]): Denticion | 'mixta' {
  const leche = piezas.some(esLeche), perm = piezas.some(esPermanente)
  return leche && perm ? 'mixta' : leche ? 'temporal' : 'permanente'
}
/** Deja solo las piezas de una dentición (el dibujo falla si recibe una pieza que no existe en ella). */
export function soloDenticion(mapa: MapaCondiciones, den: Denticion): MapaCondiciones {
  const ok = den === 'temporal' ? esLeche : esPermanente
  return Object.fromEntries(Object.entries(mapa).filter(([p]) => ok(Number(p))))
}
export const piezasDe = (mapa: MapaCondiciones) => Object.keys(mapa).map(Number)
/** De una lista de piezas, las que son de esa dentición. */
export const piezasEn = (piezas: number[], den: Denticion) => piezas.filter(den === 'temporal' ? esLeche : esPermanente)

// ── funciones que usa el documento ───────────────────────────────────────────────────────────────
const CARAS: Cara[] = ['vestibular', 'mesial', 'distal', 'oclusal', 'lingual']
const carasValidas = (caras: string[]) => caras.filter((x): x is Cara => (CARAS as string[]).includes(x))
/** Un número de pieza que existe en la numeración FDI (permanente o de leche). */
export const esValida = (p: number) => esPermanente(p) || esLeche(p)
const valida = esValida
function agregar(mapa: MapaCondiciones, pieza: number, cond: Condicion) {
  const lista = (mapa[pieza] ??= [])
  if (!lista.some((x) => JSON.stringify(x) === JSON.stringify(cond))) lista.push(cond)
}

export type SinDibujo = { nombre: string; motivo: 'sin-regla' | 'sin-dibujo' | 'sin-dientes' }

/** La regla de un hallazgo: PRIMERO por su clave de dibujo y, si no trae una que el mapa conozca (datos de antes), por su nombre. `undefined`: ni una ni otra lo reconocen. */
function reglaDx(h: { nombre: string; dibujo?: string | null }): { clave?: string; regla: ReglaDx } | undefined {
  if (h.dibujo && h.dibujo in CLAVES) return { clave: h.dibujo, regla: CLAVES[h.dibujo].dx ?? { cats: siempre() } } // una clave solo de plan (extracción) en un hallazgo: sin dibujo y sin categoría
  const r = buscar(HALLAZGOS, h.nombre).valor
  if (!r) return undefined
  if (r.clave) return { clave: r.clave, regla: CLAVES[r.clave].dx ?? { cats: siempre() } }
  return { regla: { cats: siempre(...(r.cats ?? [])), neutro: r.neutro } }
}
/** La clave de dibujo a la que se reduce un hallazgo (por su clave fija o, sin ella, por su nombre); undefined si el mapa no lo reconoce. */
export const claveDeHallazgo = (h: { nombre: string; dibujo?: string | null }): string | undefined => reglaDx(h)?.clave
/** Lo mismo para una línea del plan; undefined si no se dibuja sobre un diente (consulta, ortodoncia...) o no se reconoce. */
export const claveDeTratamiento = (it: { nombre: string; dibujo?: string | null }): string | undefined =>
  (it.dibujo && it.dibujo in CLAVES ? it.dibujo : buscar(TRATAMIENTOS, it.nombre).valor) ?? undefined
const ctxDe = (h: { caras?: string[]; opcion?: Opcion | null }): Ctx => ({ caras: carasValidas(h.caras ?? []), opcion: h.opcion ?? null })

/**
 * Lo diagnosticado como condiciones del dibujo. `resaltar` son las piezas de hallazgos que existen pero no tienen dibujo (anillo gris en la imagen).
 * `sinDibujo` lista cada hallazgo (una vez) que no pudo dibujarse, con el motivo. `invalidas` son números que no existen en la numeración: no se dibujan, pero se avisan.
 */
export function dibujoDiagnostico(hallazgos: HallazgoEntrada[]): { mapa: MapaCondiciones; resaltar: number[]; sinDibujo: SinDibujo[]; invalidas: number[] } {
  const mapa: MapaCondiciones = {}, resaltar = new Set<number>(), sin = new Map<string, SinDibujo>(), invalidas = new Set<number>()
  for (const h of hallazgos) {
    const dientes = h.dientes.filter((d) => valida(d) || (invalidas.add(d), false))
    const r = reglaDx(h)
    if (!r) { sin.set(h.nombre, { nombre: h.nombre, motivo: 'sin-regla' }); dientes.forEach((d) => resaltar.add(d)); continue }
    if (!r.regla.dibujo) { if (dientes.length > 0) { sin.set(h.nombre, { nombre: h.nombre, motivo: 'sin-dibujo' }); dientes.forEach((d) => resaltar.add(d)) } continue }
    if (dientes.length === 0) { if (h.dientes.length === 0) sin.set(h.nombre, { nombre: h.nombre, motivo: 'sin-dientes' }); continue }
    for (const d of dientes) {
      if (r.regla.piezas && !r.regla.piezas(d)) { sin.set(h.nombre, { nombre: h.nombre, motivo: 'sin-dibujo' }); resaltar.add(d); continue }
      agregar(mapa, d, r.regla.dibujo(ctxDe(h)))
    }
  }
  return { mapa, resaltar: [...resaltar].filter((d) => !mapa[d]), sinDibujo: [...sin.values()], invalidas: [...invalidas] }
}

/** Los hallazgos de los que el plan puede tomar las caras de un diente: una caries, una restauración en mal estado o una restauración existente CON problema (con filtración, fractura,
 *  desgaste...). Una restauración en buen estado, o sin estado marcado, no: rehacerla no es lo que se planea, y dibujarla le diría al paciente que se va a tocar algo que está bien. */
const CON_CARAS = ['caries', 'restauracion_mala']
const aportaCaras = (h: HallazgoEntrada) => { const k = reglaDx(h)?.clave ?? ''; return CON_CARAS.includes(k) || (k === 'restauracion' && estadoDe(h.opcion ?? null) === 'problema') }
/**
 * Lo planeado como condiciones del dibujo (azul). Una resina toma las caras que una caries o restauración del mismo diente ya marcó; sin ellas, la marca genérica de corona
 * (la misma que usó el diagnóstico). `opcional` se pasa al dibujo, que lo hace más claro y punteado. La línea se reconoce por su clave y, sin ella, por su nombre.
 */
export function dibujoPlan(items: (TratamientoEntrada & { opcional?: boolean })[], hallazgos: HallazgoEntrada[] = []): { mapa: MapaCondiciones; sinDibujo: SinDibujo[]; invalidas: number[] } {
  const mapa: MapaCondiciones = {}, sin = new Map<string, SinDibujo>(), invalidas = new Set<number>()
  const carasDe = (d: number) => [...new Set(hallazgos.filter((h) => h.dientes.includes(d) && aportaCaras(h)).flatMap((h) => carasValidas(h.caras)))]
  for (const it of items) {
    const dientes = it.dientes.filter((d) => valida(d) || (invalidas.add(d), false))
    const k = it.dibujo && it.dibujo in CLAVES ? { hay: true, valor: it.dibujo as string | null } : buscar(TRATAMIENTOS, it.nombre)
    if (!k.hay) { sin.set(it.nombre, { nombre: it.nombre, motivo: 'sin-regla' }); continue }
    const dibujar = k.valor ? CLAVES[k.valor]?.plan : undefined
    if (!dibujar) { sin.set(it.nombre, { nombre: it.nombre, motivo: 'sin-dibujo' }); continue }
    if (it.dientes.length === 0) { sin.set(it.nombre, { nombre: it.nombre, motivo: 'sin-dientes' }); continue }
    for (const d of dientes) {
      const c = dibujar(carasDe(d))
      agregar(mapa, d, it.opcional && typeof c !== 'string' ? { ...c, opcional: true } : c)
    }
  }
  return { mapa, sinDibujo: [...sin.values()], invalidas: [...invalidas] }
}

type HallazgoDeRueda = { nombre: string; dibujo?: string | null; opcion?: Opcion | null }
/** Qué gajos de la rueda están en atención: un hallazgo problema enciende su categoría; algo en buen estado no la enciende. */
export function ruedaDe(hallazgos: HallazgoDeRueda[], clavesOrtodoncia: string[] = []): Record<CategoriaId, boolean> {
  const rueda = Object.fromEntries(CATEGORIAS.map((k) => [k.id, false])) as Record<CategoriaId, boolean>
  for (const h of hallazgos) reglaDx(h)?.regla.cats(ctxDe(h)).forEach((k) => { rueda[k] = true })
  for (const k of clavesOrtodoncia) categoriasDeOrtodoncia(k).forEach((x) => { rueda[x] = true })
  return rueda
}

/** Cuántos hallazgos la rueda no sabe clasificar (renombrados sin clave, propios de la clínica, o que no son de ninguna de las 8 categorías): la rueda lo dice en vez de dejar todo en verde. */
export function sinClasificar(hallazgos: HallazgoDeRueda[], clavesOrtodoncia: string[] = []): number {
  const deTabla = hallazgos.filter((h) => { const r = reglaDx(h); return !r || (r.regla.cats(ctxDe(h)).length === 0 && !r.regla.neutro) }).length
  return deTabla + clavesOrtodoncia.filter((k) => !ortodonciaNeutra(k) && categoriasDeOrtodoncia(k).length === 0).length
}
