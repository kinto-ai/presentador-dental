// De las filas de la base al documento: reúne lo que lleva el PDF del presupuesto. Es lógica pura (la prueba presupuesto.check.mjs); datos.ts es quien trae las filas.
import { nombresHallazgosOrtodoncia } from '../lib/sugerencias'
import { OPCIONES_ORTODONCIA, caraInferiorConocida, opcionDeLista, perfilConocido, type Ortodoncia } from '../lib/diagnostico'
import { manualDeFila } from '../dentadura/rueda'
import { descuentoDe, itemParaCalculo, type EtapaFila, type ItemFila } from '../pages/plan/tipos'
import type { AnexoDocumento, DatosPresupuesto, HallazgoOrtodoncia } from './tipos'
import { armarReporte, type CasillaFoto } from './reporte'

export type Filas = {
  plan: {
    nombre: string; numero: string | null; enviado_en: string | null; vigencia_dias: number; aprobado_por: string | null
    descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null
    /** Migración 0031; sin ella (datos de antes) el total se llama "Total". */
    texto_total?: string | null
    /** Migración 0032; sin ella (datos de antes) todo entra, con el color de la clínica y sin fotos. */
    reporte?: unknown; color_documento?: string | null; fotos_formato?: string | null; fotos_titulo?: string | null
    /** Los anexos que eligió la clínica para este plan (ids); null = la elección por defecto. */
    anexos_elegidos: string[] | null
    pacientes: { nombre: string; cedula: string | null; encargado_nombre: string | null; encargado_cedula: string | null }
  }
  clinica: { id?: string; nombre: string; direccion: string | null; contacto: string | null; correo: string | null; color: string | null; texto_impuestos: string | null; hoja?: string; nomenclatura?: string; moneda?: string }
  logo: string | null
  doctores: { user_id: string; nombre: string | null; codigo_colegio: string | null }[]
  etapas: EtapaFila[]
  items: ItemFila[]
  tratamientos: { id: string; grupo: string; texto_paciente: string | null }[]
  diagnosticos: { hallazgo_id: string; dientes: number[]; caras: string[]; observaciones: string | null; opcion?: string | null; /** Migración 0037: todas las opciones marcadas; sin ella (datos de antes) vale `opcion`. */ opciones?: string[] | null; nombre_libre?: string | null; orden?: number }[]
  /** `dibujo` y `opcion_tipo` salen de la migración 0029: sin ellos (datos de antes) el dibujo busca por nombre y no hay opción. */
  hallazgos: { id: string; nombre: string; texto_paciente: string | null; dibujo?: string | null; opcion_tipo?: 'grado' | 'estado' | 'ubicacion' | null }[]
  ortodoncia: (Pick<Ortodoncia, 'clase' | 'problemas' | 'perfil' | 'atm' | 'observaciones'> & { cara_inferior?: Ortodoncia['cara_inferior'] }) | null
  /** Migración 0037: los sectores de la rueda 360 tocados a mano (una columna por sector; vacío = automático). Sin fila o sin esto (datos de antes), todo automático. */
  rueda_manual?: Record<string, unknown> | null
  /** Los anexos vigentes (sin archivar), del más antiguo al más nuevo. */
  anexos: Omit<AnexoDocumento, 'elegido'>[]
  /** Las fotos de la página de fotos, ya como dato (data:), por casilla. */
  fotos?: (CasillaFoto & { casilla: number })[]
}

const limpio = (v: string | null | undefined) => v?.trim() || null

/** Lo que falta cargar en Preferencias para que el documento salga completo (logo y contacto), con el nombre que ve la clínica. Vacío si no falta nada. */
export function faltaEnPreferencias(c: Pick<DatosPresupuesto['clinica'], 'logo' | 'telefonos' | 'direccion' | 'correo'>): string[] {
  return [!c.logo && 'el logo', !c.telefonos && 'el teléfono', !c.direccion && 'la dirección', !c.correo && 'el correo'].filter((x): x is string => !!x)
}

/** Fecha del documento más los días de vigencia, contados por calendario (no por 24 horas: un cambio de hora no mueve el día). */
export const sumarDias = (desde: Date, dias: number) => new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + dias)

/** La parte inferior de la cara no está en el catálogo de hallazgos (ni se puede cambiar desde Descripciones): su explicación es esta, corta y sin prometer nada. */
const TEXTO_CARA_INFERIOR = {
  corta: 'La parte inferior de la cara es la zona que va desde la base de la nariz hasta el mentón. En su caso se ve más corta de lo habitual.',
  alargada: 'La parte inferior de la cara es la zona que va desde la base de la nariz hasta el mentón. En su caso se ve más larga de lo habitual.',
} as const

/**
 * BORRADOR, FALTA REVISIÓN DEL DR. La desarmonía esquelética no está en el catálogo de hallazgos (como la parte inferior de la cara): su explicación es esta, corta y sin prometer nada.
 * Quien la quiera cambiar la edita aquí hasta que el Dr. la apruebe o la reescriba.
 */
const TEXTO_DESARMONIA_ESQUELETICA = 'La desarmonía esquelética significa que el hueso de la mandíbula de arriba y el de abajo no guardan una proporción o una posición equilibrada entre sí. Es una descripción de cómo están sus huesos, y su doctor le explicará en la consulta qué significa en su caso.'

/** Cada cosa marcada en ortodoncia, con su texto del catálogo. Los textos repetidos (tres señales de ATM comparten uno) salen una sola vez. */
export function hallazgosDeOrtodoncia(o: Filas['ortodoncia'], catalogo: Filas['hallazgos']): HallazgoOrtodoncia[] {
  if (!o) return []
  const O = OPCIONES_ORTODONCIA
  const perfil = perfilConocido(o.perfil) // un valor viejo (el "recto" de antes de la migración 0036) cuenta como Normal: no se imprime
  const cara = caraInferiorConocida(o.cara_inferior)
  const marcados: { clave: string; titulo: string; texto?: string; deCatalogo: Pick<Ortodoncia, 'clase' | 'problemas' | 'perfil' | 'atm'> }[] = [
    ...(o.clase ? [{ clave: `clase_${o.clase}`, titulo: `Maloclusión ${O.clase.find((c) => c.id === o.clase)?.texto}`, deCatalogo: { clase: o.clase, problemas: [], perfil: null, atm: [] } }] : []),
    ...O.problemas.filter((p) => o.problemas.includes(p.id)).map((p) => ({ clave: p.id as string, titulo: p.texto as string, ...(p.id === 'desarmonia_esqueletica' ? { texto: TEXTO_DESARMONIA_ESQUELETICA } : {}), deCatalogo: { clase: null, problemas: [p.id], perfil: null, atm: [] } })),
    ...(perfil ? [{ clave: 'perfil', titulo: `Perfil ${O.perfil.find((p) => p.id === perfil)?.texto.toLowerCase()}`, deCatalogo: { clase: null, problemas: [], perfil, atm: [] } }] : []),
        ...(cara ? [{ clave: `cara_inferior_${cara}`, titulo: `Parte inferior de la cara ${O.caraInferior.find((c) => c.id === cara)?.texto.toLowerCase()}`, texto: TEXTO_CARA_INFERIOR[cara], deCatalogo: { clase: null, problemas: [], perfil: null, atm: [] } }] : []),
    ...O.atm.filter((a) => o.atm.includes(a.id)).map((a) => ({ clave: `atm_${a.id}`, titulo: a.texto as string, deCatalogo: { clase: null, problemas: [], perfil: null, atm: [a.id] } })),
  ]
  const yaDichos = new Set<string>()
  return marcados.map((m) => {
    const nombre = nombresHallazgosOrtodoncia(m.deCatalogo)[0]
    const texto = limpio(catalogo.find((h) => h.nombre === nombre)?.texto_paciente)
    const repetido = !!nombre && yaDichos.has(nombre)
    if (nombre) yaDichos.add(nombre)
    return { clave: m.clave, titulo: m.titulo, texto: m.texto ?? (repetido ? null : texto) }
  })
}

export function armarDatos(f: Filas, ahora = new Date()): DatosPresupuesto {
  const fecha = f.plan.enviado_en ? new Date(f.plan.enviado_en) : ahora
  const ordenEtapa = (id: string) => f.etapas.find((e) => e.id === id)?.orden ?? 0
  const tratamiento = (id: string | null) => (id ? f.tratamientos.find((t) => t.id === id) : undefined) // una línea libre no tiene tratamiento
  const doctor = f.doctores.find((d) => d.user_id === f.plan.aprobado_por) ?? f.doctores[0]
  const encargado = limpio(f.plan.pacientes.encargado_nombre)
  const tieneOrtodoncia = f.items.some((i) => i.unidad === 'cuotas' || tratamiento(i.tratamiento_id)?.grupo === 'Ortodoncia')
  const orto = hallazgosDeOrtodoncia(f.ortodoncia, f.hallazgos)
  return {
    clinica: {
      id: f.clinica.id, nombre: f.clinica.nombre, direccion: limpio(f.clinica.direccion), telefonos: limpio(f.clinica.contacto), correo: limpio(f.clinica.correo),
      color: f.clinica.color, logo: f.logo, textoImpuestos: limpio(f.clinica.texto_impuestos), hoja: f.clinica.hoja === 'a4' ? 'a4' : 'carta', nomenclatura: f.clinica.nomenclatura, moneda: f.clinica.moneda,
    },
    profesional: { nombre: limpio(doctor?.nombre) ?? '________________', codigo: limpio(doctor?.codigo_colegio) },
    paciente: { nombre: f.plan.pacientes.nombre, cedula: limpio(f.plan.pacientes.cedula) },
    encargado: encargado ? { nombre: encargado, cedula: limpio(f.plan.pacientes.encargado_cedula) } : null,
    plan: { nombre: f.plan.nombre, numero: limpio(f.plan.numero), fecha, vencimiento: sumarDias(fecha, f.plan.vigencia_dias), textoTotal: limpio(f.plan.texto_total) },
    // En el orden de la lista de la asistente (`orden`); sin él (datos de antes), el orden en que llegan.
    hallazgos: f.diagnosticos.flatMap((d, n) => {
      const h = f.hallazgos.find((x) => x.id === d.hallazgo_id)
      // Una opción solo cuenta si el hallazgo dice de qué tipo es; si no, no se inventa. Con varias marcadas (estado de varias casillas, regla) viajan juntas por coma:
      // la columna "Grado/Estado" del PDF las muestra todas (textoOpcion) y el dibujo y la rueda las leen una por una (valoresDe).
      return h ? [{ nombre: h.nombre, nombreLibre: limpio(d.nombre_libre), texto: limpio(h.texto_paciente), dientes: d.dientes, caras: d.caras, observaciones: limpio(d.observaciones),
        dibujo: limpio(h.dibujo), opcion: opcionDeLista(h.opcion_tipo, d.opciones?.length ? d.opciones : d.opcion ? [d.opcion] : []), orden: d.orden ?? n + 1 }] : []
    }).sort((a, b) => a.orden - b.orden),
    ortodoncia: f.ortodoncia && (orto.length > 0 || limpio(f.ortodoncia.observaciones)) ? { clase: f.ortodoncia.clase, hallazgos: orto, observaciones: limpio(f.ortodoncia.observaciones) } : null,
    etapas: f.etapas.map((e) => ({ id: e.id, orden: e.orden, nombre: e.nombre, descripcion: limpio(e.descripcion), descuento: descuentoDe(e) })),
    items: [...f.items].sort((a, b) => (ordenEtapa(a.etapa_id) - ordenEtapa(b.etapa_id)) || (a.orden - b.orden)).map((i) => ({ ...itemParaCalculo(i), nombre: i.nombre, dientes: i.dientes, texto: limpio(tratamiento(i.tratamiento_id)?.texto_paciente), nota: limpio(i.nota), dibujo: limpio(i.dibujo), fecha: limpio(i.fecha_realizacion) })),
    descuentoPlan: descuentoDe(f.plan),
    // Si el plan guardó su elección, esa manda: un anexo archivado desde entonces ya no está en `f.anexos` (se ignora) y uno nuevo no se cuela.
    // Sin elección guardada, por defecto: el consentimiento si el plan tiene ortodoncia y las opciones de pago; los anexos propios, solo si se marcan.
    anexos: f.anexos.map((a) => ({ ...a, elegido: f.plan.anexos_elegidos ? f.plan.anexos_elegidos.includes(a.id) : a.clave === 'opciones-pago' || (a.clave === 'consentimiento-ortodoncia' && tieneOrtodoncia) })),
    reporte: armarReporte(f.plan, f.fotos),
    ruedaManual: manualDeFila(f.rueda_manual),
  }
}

