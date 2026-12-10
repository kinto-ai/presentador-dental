// Duplicar un plan: una copia independiente en borrador, con el mismo diagnóstico, etapas, cuotas,
// descuentos, notas y anexos. No copia aprobación, número, enlace ni envíos: eso es de aquel plan.
// Las columnas son las mismas que copia nueva_version (0022), salvo version y plan_anterior_id:
// una copia no es una versión del plan enviado.

export type DescuentoTipo = 'porcentaje' | 'monto' | null

export type PlanOrigen = {
  clinica_id: string
  paciente_id: string
  nombre: string
  vigencia_dias: number
  descuento_nombre: string | null
  descuento_tipo: DescuentoTipo
  descuento_valor: number | null
  anexos_elegidos: string[] | null
  texto_total?: string | null
  /** Migración 0032: interruptores, color y formato de la página de fotos. */
  reporte?: unknown
  color_documento?: string | null
  fotos_formato?: string | null
  fotos_titulo?: string | null
}

export type PlanNuevo = {
  clinica_id: string
  paciente_id: string
  nombre: string
  vigencia_dias: number
  descuento_nombre: string | null
  descuento_tipo: DescuentoTipo
  descuento_valor: number | null
  anexos_elegidos: string[] | null
  texto_total?: string | null
  /** Migración 0032: interruptores, color y formato de la página de fotos. */
  reporte?: unknown
  color_documento?: string | null
  fotos_formato?: string | null
  fotos_titulo?: string | null
}

export type EtapaOrigen = {
  id: string
  orden: number
  nombre: string
  descripcion: string | null
  descuento_nombre: string | null
  descuento_tipo: DescuentoTipo
  descuento_valor: number | null
}

export type ItemOrigen = {
  etapa_id: string
  tratamiento_id: string | null
  nombre: string
  unidad: string
  precio: number
  cantidad: number
  dientes: number[]
  opcional: boolean
  prima: number | null
  mensualidad: number | null
  meses: number | null
  orden: number
  descuento_nombre: string | null
  descuento_tipo: DescuentoTipo
  descuento_valor: number | null
  nota: string | null
  dibujo: string | null
}

export type DiagnosticoOrigen = {
  hallazgo_id: string
  dientes: number[]
  caras: string[]
  observaciones: string | null
  nota_interna: string | null
  opcion: string | null
  /** Migración 0037: todas las opciones marcadas (estado de varias casillas). Sin ella vale `opcion`. */
  opciones?: string[] | null
  nombre_libre: string | null
  orden: number
  creado_en: string
}

export type OrtodonciaOrigen = {
  clase: string | null
  problemas: string[]
  perfil: string | null
  atm: string[]
  cara_inferior: string | null
  observaciones: string | null
}

type Resultado<T> = { data: T | null; error: unknown }

/** Una foto del paciente (su archivo privado se comparte: la copia apunta al mismo archivo). */
export type FotoOrigen = { casilla: number; ruta: string; descripcion: string | null }

/** Los sectores de la rueda 360 tocados a mano (migración 0037): true, false o null (automático) por sector. */
export type RuedaManualOrigen = Record<'ausentes' | 'caries' | 'encias' | 'esmalte' | 'tratamientos' | 'oclusion' | 'posicion' | 'oscuras', boolean | null>

export type ClienteDuplicar = {
  plan: (id: string) => Promise<Resultado<PlanOrigen>>
  etapas: (planId: string) => Promise<Resultado<EtapaOrigen[]>>
  items: (etapaIds: string[]) => Promise<Resultado<ItemOrigen[]>>
  diagnosticos: (planId: string) => Promise<Resultado<DiagnosticoOrigen[]>>
  ortodoncia: (planId: string) => Promise<Resultado<OrtodonciaOrigen | null>>
  fotos: (planId: string) => Promise<Resultado<FotoOrigen[]>>
  insertarPlan: (fila: PlanNuevo) => Promise<Resultado<{ id: string }>>
  insertarEtapa: (fila: ReturnType<typeof etapaParaInsertar>) => Promise<Resultado<{ id: string }>>
  insertarItems: (filas: ReturnType<typeof itemParaInsertar>[]) => Promise<Resultado<unknown>>
  insertarDiagnosticos: (filas: ReturnType<typeof diagnosticoParaInsertar>[]) => Promise<Resultado<unknown>>
  insertarOrtodoncia: (fila: ReturnType<typeof ortodonciaParaInsertar>) => Promise<Resultado<unknown>>
  insertarFotos: (filas: ReturnType<typeof fotoParaInsertar>[]) => Promise<Resultado<unknown>>
  /** Opcionales: un cliente sin ellos (la prueba de antes) copia el plan sin la rueda a mano. */
  ruedaManual?: (planId: string) => Promise<Resultado<RuedaManualOrigen | null>>
  insertarRueda?: (fila: RuedaManualOrigen & { clinica_id: string; plan_id: string }) => Promise<Resultado<unknown>>
  archivar: (id: string) => Promise<Resultado<unknown>>
}

/** Siempre se agrega «(copia)», también si el plan ya era una copia: los nombres repetidos se aceptan. */
export function nombreDeCopia(nombre: string): string {
  const limpio = nombre.trim().replace(/\s+/g, ' ')
  return `${limpio || 'Plan de tratamiento'} (copia)`
}

/** Lo que se inserta. Sin estado, número, token ni aprobación: la base obliga a que un plan nuevo nazca en borrador. */
export function planParaInsertar(origen: PlanOrigen): PlanNuevo {
  return {
    clinica_id: origen.clinica_id,
    paciente_id: origen.paciente_id,
    nombre: nombreDeCopia(origen.nombre),
    vigencia_dias: origen.vigencia_dias,
    descuento_nombre: origen.descuento_nombre,
    descuento_tipo: origen.descuento_tipo,
    descuento_valor: origen.descuento_valor,
    anexos_elegidos: origen.anexos_elegidos,
    texto_total: origen.texto_total ?? null, // el rótulo del total es de la clínica y viaja con el plan; la fecha de cada línea no (ver itemParaInsertar)
    // Cómo se ve el documento viaja con el plan: interruptores, color y formato de fotos (un plan de antes de la migración no trae las columnas: queda como siempre).
    reporte: origen.reporte ?? {},
    color_documento: origen.color_documento ?? null,
    fotos_formato: origen.fotos_formato ?? null,
    fotos_titulo: origen.fotos_titulo ?? null,
  }
}

export function etapaParaInsertar(e: EtapaOrigen, planId: string, clinicaId: string) {
  return {
    clinica_id: clinicaId, plan_id: planId, orden: e.orden, nombre: e.nombre, descripcion: e.descripcion,
    descuento_nombre: e.descuento_nombre, descuento_tipo: e.descuento_tipo, descuento_valor: e.descuento_valor,
  }
}

export function itemParaInsertar(i: ItemOrigen, etapaId: string, clinicaId: string) {
  return {
    clinica_id: clinicaId, etapa_id: etapaId, tratamiento_id: i.tratamiento_id, nombre: i.nombre, unidad: i.unidad,
    precio: i.precio, cantidad: i.cantidad, dientes: i.dientes, opcional: i.opcional,
    prima: i.prima, mensualidad: i.mensualidad, meses: i.meses, orden: i.orden,
    descuento_nombre: i.descuento_nombre, descuento_tipo: i.descuento_tipo, descuento_valor: i.descuento_valor, nota: i.nota, dibujo: i.dibujo,
  }
}

export function diagnosticoParaInsertar(d: DiagnosticoOrigen, planId: string, clinicaId: string) {
  return {
    clinica_id: clinicaId, plan_id: planId, hallazgo_id: d.hallazgo_id, dientes: d.dientes, caras: d.caras,
    observaciones: d.observaciones, nota_interna: d.nota_interna, opciones: d.opciones?.length ? d.opciones : d.opcion ? [d.opcion] : [], nombre_libre: d.nombre_libre, orden: d.orden, creado_en: d.creado_en,
  }
}

export function ortodonciaParaInsertar(o: OrtodonciaOrigen, planId: string, clinicaId: string) {
  return {
    clinica_id: clinicaId, plan_id: planId, clase: o.clase, problemas: o.problemas, perfil: o.perfil, atm: o.atm, cara_inferior: o.cara_inferior, observaciones: o.observaciones,
  }
}

export function fotoParaInsertar(f: FotoOrigen, planId: string, clinicaId: string) {
  return { clinica_id: clinicaId, plan_id: planId, casilla: f.casilla, ruta: f.ruta, descripcion: f.descripcion }
}

/** Copia el plan. Si algo falla a mitad de camino, archiva lo que alcanzó a crear para no dejar un plan a medias. */
export async function duplicarPlan(c: ClienteDuplicar, planId: string): Promise<{ ok: true; id: string; nombre: string } | { ok: false; incompleta?: true; motivo?: string }> {
  const plan = await c.plan(planId)
  if (plan.error || !plan.data) return { ok: false }
  const [etapas, diagnosticos, ortodoncia, fotos] = await Promise.all([c.etapas(planId), c.diagnosticos(planId), c.ortodoncia(planId), c.fotos(planId)])
  if (etapas.error || !etapas.data || diagnosticos.error || !diagnosticos.data || ortodoncia.error || fotos.error || !fotos.data) return { ok: false }
  const items = etapas.data.length > 0 ? await c.items(etapas.data.map((e) => e.id)) : { data: [] as ItemOrigen[], error: null }
  if (items.error || !items.data) return { ok: false }

  const fila = planParaInsertar(plan.data)
  const nuevo = await c.insertarPlan(fila)
  if (nuevo.error || !nuevo.data) {
    const mensaje = (nuevo.error as { message?: string } | null)?.message
    return mensaje?.includes('archivado') ? { ok: false, motivo: mensaje } : { ok: false } // paciente archivado: la base explica qué hacer
  }
  const id = nuevo.data.id
  const clinicaId = plan.data.clinica_id
  // Si ni archivar la copia a medias funcionó, queda un plan incompleto en la lista: la pantalla se lo dice a la persona.
  const deshacer = async (): Promise<{ ok: false; incompleta?: true }> => {
    const { error } = await c.archivar(id)
    return error ? { ok: false, incompleta: true } : { ok: false }
  }

  const nuevoDe = new Map<string, string>()
  for (const e of [...etapas.data].sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))) {
    const creada = await c.insertarEtapa(etapaParaInsertar(e, id, clinicaId))
    if (creada.error || !creada.data) return deshacer()
    nuevoDe.set(e.id, creada.data.id)
  }
  if (items.data.some((i) => !nuevoDe.has(i.etapa_id))) return deshacer()
  const filasItems = items.data.map((i) => itemParaInsertar(i, nuevoDe.get(i.etapa_id)!, clinicaId))
  if (filasItems.length > 0 && (await c.insertarItems(filasItems)).error) return deshacer()
  const filasDiag = diagnosticos.data.map((d) => diagnosticoParaInsertar(d, id, clinicaId))
  if (filasDiag.length > 0 && (await c.insertarDiagnosticos(filasDiag)).error) return deshacer()
  if (ortodoncia.data && (await c.insertarOrtodoncia(ortodonciaParaInsertar(ortodoncia.data, id, clinicaId))).error) return deshacer()
  const filasFotos = fotos.data.map((f) => fotoParaInsertar(f, id, clinicaId))
  if (filasFotos.length > 0 && (await c.insertarFotos(filasFotos)).error) return deshacer()
  // La rueda 360 tocada a mano pasa a la copia: sin esto la copia volvería a lo automático y los sectores encendidos a mano se apagarían sin avisar.
  const rueda = c.ruedaManual ? await c.ruedaManual(planId) : null
  if (rueda?.error) return deshacer()
  if (rueda?.data && c.insertarRueda && (await c.insertarRueda({ ...rueda.data, clinica_id: clinicaId, plan_id: id })).error) return deshacer()
  return { ok: true, id, nombre: fila.nombre }
}

type Desde = { from: (tabla: string) => any }

const una = async <T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<Resultado<T>> => {
  const { data, error } = await q
  return { data, error }
}

/** Adapta el cliente de Supabase a las lecturas e inserts de la copia. No selecciona columnas de aprobación ni de envío. */
export function clienteSupabase(supabase: Desde): ClienteDuplicar {
  return {
    plan: (id) => una(supabase.from('planes').select('clinica_id, paciente_id, nombre, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor, anexos_elegidos, texto_total, reporte, color_documento, fotos_formato, fotos_titulo').eq('id', id).is('borrado_en', null).maybeSingle()),
    etapas: (planId) => una(supabase.from('etapas').select('id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor').eq('plan_id', planId).is('borrado_en', null).order('orden')),
    items: (ids) => una(supabase.from('items').select('etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo').in('etapa_id', ids).is('borrado_en', null)),
    diagnosticos: (planId) => una(supabase.from('diagnosticos').select('hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, opciones, nombre_libre, orden, creado_en').eq('plan_id', planId).is('borrado_en', null)),
    ortodoncia: (planId) => una(supabase.from('ortodoncia').select('clase, problemas, perfil, atm, cara_inferior, observaciones').eq('plan_id', planId).is('borrado_en', null).maybeSingle()),
    fotos: (planId) => una(supabase.from('plan_fotos').select('casilla, ruta, descripcion').eq('plan_id', planId).is('borrado_en', null)),
    insertarFotos: (filas) => una(supabase.from('plan_fotos').insert(filas)),
    ruedaManual: (planId) => una(supabase.from('rueda_manual').select('ausentes, caries, encias, esmalte, tratamientos, oclusion, posicion, oscuras').eq('plan_id', planId).is('borrado_en', null).maybeSingle()),
    insertarRueda: (fila) => una(supabase.from('rueda_manual').insert(fila)),
    insertarPlan: (fila) => una(supabase.from('planes').insert(fila).select('id').single()),
    insertarEtapa: (fila) => una(supabase.from('etapas').insert(fila).select('id').single()),
    insertarItems: (filas) => una(supabase.from('items').insert(filas)),
    insertarDiagnosticos: (filas) => una(supabase.from('diagnosticos').insert(filas)),
    insertarOrtodoncia: (fila) => una(supabase.from('ortodoncia').insert(fila)),
    archivar: async (id) => {
      const { error } = await supabase.from('planes').update({ borrado_en: new Date().toISOString() }).eq('id', id)
      return { data: null, error }
    },
  }
}
