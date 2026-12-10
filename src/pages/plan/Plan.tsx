import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { usePerfil } from '../../sesion'
import { edadEnAnios, sinTildes } from '../../lib/pacientes'
import { formatearMonto, rangoTexto } from '../../lib/montos'
import { calcularPlan, calcularPlanEnCuotas, cuotasPorDefecto, MESES_POR_DEFECTO, PRIMA_PCT_POR_DEFECTO, repartirPrecioTotal, type Descuento } from '../../lib/totales'
import { mover, paso } from '../../lib/orden'
import { crearColaOrden } from '../../lib/colaOrden'
import { conOrden, nombreDeEtapa, pasoEtapa } from '../../lib/etapasOrden'
import { rotuloTotal } from '../../lib/fechaYTotal'
import { hallazgosDeOrtodoncia, sugerir, type ItemSugerido } from '../../lib/sugerencias'
import { hallazgosDeOrtodoncia as marcasDeOrtodoncia } from '../../documento/armar'
import { armarVista } from '../../dentadura/vista'
import { etiquetaDientes, opcionDeLista, type Ortodoncia } from '../../lib/diagnostico'
import { avisosDeLineas } from '../../lib/avisosPlan'
import { avisoCortoVolvioABorrador, volveraABorrador, type EstadoPrevio } from '../../lib/volvioABorrador'
import { revisarTarifas } from '../../lib/tarifaMinima'
import { esColones } from '../../../supabase/functions/_shared/moneda.ts'
import { contenidoDePlan } from '../../lib/plantillas'
import { avisar, avisarError, BarraAbajo, botonPrincipal, botonSecundario, esIdInvalido, PlanNoExiste, tarjeta } from '../../ui'
import { Icono } from '../../iconos'
import { PasosPlan } from '../../components/PasosPlan'
import type { Tratamiento } from '../catalogo/tipos'
import { buscarParaElPlan, conPrecioEfectivo, lineaAlElegir, opcionesPorEspecialidad, precioParaPlan, type FilaValor } from '../../lib/valores'
import { EtapaTarjeta, type Arrastre } from './Etapas'
import { ListaDelPlan } from './ListaDelPlan'
import { useArrastreEtapas } from './useArrastreEtapas'
import { LineaLibre, type NuevaLinea } from './LineaLibre'
import { noSePuedeAgregar, sugerenciaSinPrecio, type PorQueNo } from './agregar'
import { cuotasDelPlan, Resumen } from './Resumen'
import { AsiQuedaElPlan } from './AsiQueda'
import { PanelAprobacion, textoAlerta, type EstadoAprobacion } from './Aprobar'
import { GuardarPlantilla } from '../plantillas/GuardarPlantilla'
import { estadoVisible } from '../../lib/enviar'
import {
  COLUMNAS_ETAPA, COLUMNAS_ITEM, descuentoDe, ESTADOS, ESTADOS_CERRADOS, etapaParaCalculo, itemParaCalculo,
  type DescuentoFila, type EtapaFila, type ItemFila, type Plan,
} from './tipos'

type PlanCargado = Plan & DescuentoFila & { confirmo_bajo_minimo: boolean; aprobado_por: string | null; aprobado_en: string | null; contenido_version: number; texto_total: string | null }
type Relacion = { hallazgo_id: string; tratamiento_id: string }
type Catalogo = { tratamientos: Tratamiento[]; relaciones: Relacion[]; hallazgos: { id: string; nombre: string; dibujo: string | null; opcion_tipo: 'grado' | 'estado' | 'ubicacion' | null }[]; diagnosticos: { hallazgo_id: string; dientes: number[]; caras: string[]; opcion: string | null; opciones?: string[] | null }[]; orto: Ortodoncia | null; mapeo: Record<string, string[]>; tarifas: Record<string, { minimo: number }> }

/** Lo que se agrega al plan: un tratamiento del catálogo o (tratamientoId null) una línea libre. */
type Linea = Omit<ItemSugerido, 'tratamientoId'> & { tratamientoId: string | null; nota?: string | null }

const porTratamiento = (filas: { tratamiento_id: string; tarifa_codigo: string }[]) =>
  filas.reduce<Record<string, string[]>>((m, f) => ({ ...m, [f.tratamiento_id]: [...(m[f.tratamiento_id] ?? []), f.tarifa_codigo] }), {})

export function PlanPantalla({ planId }: { planId: string }) {
  const { clinicaId, rol } = usePerfil()
  const esDoctor = rol === 'doctor'
  const [plan, setPlan] = useState<PlanCargado | null | 'error' | 'no-existe'>(null)
  const [etapas, setEtapas] = useState<EtapaFila[]>([])
  const [items, setItems] = useState<ItemFila[]>([])
  const [cat, setCat] = useState<Catalogo>({ tratamientos: [], relaciones: [], hallazgos: [], diagnosticos: [], orto: null, mapeo: {}, tarifas: {} })
  const [valores, setValores] = useState<FilaValor[]>([])
  const [reparto, setReparto] = useState({ primaPct: PRIMA_PCT_POR_DEFECTO, meses: MESES_POR_DEFECTO }) // lo que la clínica eligió en Preferencias para repartir las cuotas
  const [destino, setDestino] = useState<string>('')
  const [busqueda, setBusqueda] = useState('')
  const [descartadas, setDescartadas] = useState<string[]>([])
  const [volvioABorrador, setVolvioABorrador] = useState<EstadoPrevio | null>(null)
  const arrastrando = useRef<string | null>(null)
  const cola = useRef<Promise<unknown>>(Promise.resolve())
  const [versionando, setVersionando] = useState(false)
  const [especialidad, setEspecialidad] = useState('') // pestaña elegida al agregar tratamientos ('' = la primera)
  const [anuncio, setAnuncio] = useState('') // lo que oye quien usa lector de pantalla al mover una etapa
  const [abierta, setAbierta] = useState<string | null>(null) // la etapa desplegada (una sola a la vez): solo estado de la pantalla, no se guarda
  const [sobreArrastre, setSobreArrastre] = useState<string | null>(null) // etapa plegada que se abrió un momento porque se arrastra una línea por encima
  const yaAbrioLaPrimera = useRef(false)
  const planIdRef = useRef(planId)
  planIdRef.current = planId
  const etapasRef = useRef<EtapaFila[]>([])
  etapasRef.current = etapas
  const itemsRef = useRef<ItemFila[]>([])
  itemsRef.current = items
  const agregando = useRef(new Set<string>()) // lo que ya se pidió agregar y sigue viajando
  const alEditarRef = useRef<(cambios: number) => void>(() => {})
  const enfocarEtapa = useRef<string | null>(null) // el botón de etapa que se tocó: tras moverla el foco vuelve a él (para seguir moviendo con el teclado)
  const versionLocal = useRef(0) // versión del contenido que esta pantalla ha visto: la de la última carga más lo que ella misma editó
  const conciliar = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(conciliar.current), [])
  const enCurso = useRef(0) // guardados propios que todavía no terminan
  const recargarAlTerminar = useRef(false) // un guardado falló: se vuelve a leer la base cuando no quede ninguno en camino (leerla antes pisaría ediciones propias que aún no llegan)
  const terminoGuardado = () => {
    enCurso.current--
    if (enCurso.current === 0 && recargarAlTerminar.current) { recargarAlTerminar.current = false; void cargar() }
  }
  const iniciados = useRef(0) // cuántos guardados propios han empezado (para saber si uno empezó mientras se comparaba)
  /** Todo guardado propio se envuelve con esto: mientras haya uno en camino no se compara la versión con la base (con internet lenta daba un falso "Otra persona cambió este plan"). */
  const propio = <A extends unknown[], R>(guardado: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    enCurso.current++
    iniciados.current++
    try { return await guardado(...a) } finally { terminoGuardado() }
  }

  // Orden de las etapas: se ve al instante y se guarda la lista entera de una vez. La cola (lib/colaOrden.ts) guarda siempre la ÚLTIMA lista (toques seguidos no dejan
  // la pantalla distinta de la base) y, si algo falla, vuelve a leer lo que de verdad quedó, una sola vez y después de vaciarse.
  const colaEtapas = useRef(crearColaOrden({
    idsVivos: () => etapasRef.current.map((e) => e.id),
    enviar: async (ids) => {
      const { data, error } = await supabase.rpc('reordenar_etapas', { plan: planIdRef.current, ids })
      if (error) return false
      if (typeof data === 'number' && data > 0) alEditarRef.current(data) // la base sube contenido_version una vez por cada etapa que cambió de lugar
      avisar('Guardado')
      return true
    },
    recargar: async () => {
      const { data, error } = await supabase.from('etapas').select(COLUMNAS_ETAPA).eq('plan_id', planIdRef.current).is('borrado_en', null).order('orden')
      if (error || !data) return false
      setEtapas(data as EtapaFila[])
      return true
    },
    guardadoFallo: avisarError,
    recargaFallo: () => avisar('No pudimos volver a leer el orden guardado: lo que ve puede no ser lo que quedó. Recargue la página.', true),
  }))
  function reordenarEtapas(nuevos: string[]) {
    const enOrden = conOrden(etapasRef.current, nuevos)
    etapasRef.current = enOrden
    setEtapas(enOrden)
    enCurso.current++ // cuenta como "en camino" desde que se pide, no desde que le toca a la cola
    iniciados.current++
    void colaEtapas.current.encolar(nuevos).finally(terminoGuardado)
  }
  function moverEtapaUnLugar(id: string, delta: -1 | 1) {
    const ids = [...etapasRef.current].sort((a, b) => a.orden - b.orden).map((e) => e.id)
    const nuevos = pasoEtapa(ids, id, delta)
    if (nuevos === ids) return
    enfocarEtapa.current = `${id}:${delta === -1 ? 'sube' : 'baja'}`
    const e = etapasRef.current.find((x) => x.id === id)
    setAnuncio(`${e ? nombreDeEtapa(e.nombre, nuevos.indexOf(id) + 1) : 'La etapa'} ahora es la etapa ${nuevos.indexOf(id) + 1} de ${nuevos.length}.`)
    reordenarEtapas(nuevos)
  }
  const cerradoAhora = !!plan && typeof plan === 'object' && ESTADOS_CERRADOS.includes(plan.estado)
  const arrastreEtapas = useArrastreEtapas({
    ids: etapas.slice().sort((a, b) => a.orden - b.orden).map((e) => e.id),
    bloqueado: cerradoAhora,
    alSoltar: (nuevos, id) => {
      setAnuncio(`${nombreDeEtapa(etapasRef.current.find((x) => x.id === id)?.nombre ?? 'La etapa', nuevos.indexOf(id) + 1)} ahora es la etapa ${nuevos.indexOf(id) + 1} de ${nuevos.length}.`)
      reordenarEtapas(nuevos)
    },
  })
  useEffect(() => {
    if (!enfocarEtapa.current) return
    const [id, paso] = enfocarEtapa.current.split(':')
    enfocarEtapa.current = null
    const boton = document.querySelector<HTMLButtonElement>(`[data-mover-etapa="${id}:${paso}"]:not(:disabled)`) ?? document.querySelector<HTMLButtonElement>(`[data-mover-etapa="${id}:${paso === 'sube' ? 'baja' : 'sube'}"]:not(:disabled)`)
    boton?.focus()
  }, [etapas])

  const cargar = useCallback(async () => {
    const [p, e, i, t, r, h, d, o, tt, tc, cl, val] = await Promise.all([
      supabase.from('planes').select('id, paciente_id, nombre, estado, version, enviado_en, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor, texto_total, confirmo_bajo_minimo, aprobado_por, aprobado_en, contenido_version, pacientes(nombre, nacimiento)').eq('id', planId).is('borrado_en', null).maybeSingle(),
      supabase.from('etapas').select(COLUMNAS_ETAPA).eq('plan_id', planId).is('borrado_en', null).order('orden'),
      supabase.from('items').select(`${COLUMNAS_ITEM}, etapas!inner(plan_id)`).eq('etapas.plan_id', planId).is('borrado_en', null).order('orden'),
      supabase.from('tratamientos').select('id, grupo, nombre, unidad, precio, precio_es_ejemplo, texto_paciente, dibujo').is('borrado_en', null),
      supabase.from('hallazgo_tratamiento').select('hallazgo_id, tratamiento_id').is('borrado_en', null),
      supabase.from('hallazgos').select('id, nombre, dibujo, opcion_tipo').is('borrado_en', null),
      supabase.from('diagnosticos').select('hallazgo_id, dientes, caras, opcion, opciones').eq('plan_id', planId).is('borrado_en', null),
      supabase.from('ortodoncia').select('*').eq('plan_id', planId).is('borrado_en', null).maybeSingle(),
      supabase.from('tratamiento_tarifa').select('tratamiento_id, tarifa_codigo').is('borrado_en', null),
      supabase.from('tarifas_colegio').select('codigo, minimo'),
      supabase.from('clinicas').select('prima_cuotas_pct, meses_cuotas').eq('id', clinicaId).single(),
      supabase.from('valores').select('id, tipo, subtipo, eje, orden, unidad, precio, tratamiento_id, dibujo').is('borrado_en', null).order('orden'),
    ])
    if (esIdInvalido(p.error)) return setPlan('no-existe')
    if (p.error || e.error || i.error || t.error || r.error || h.error || d.error || o.error || tt.error || tc.error || cl.error || val.error) return setPlan('error')
    if (!p.data) return setPlan('no-existe')
    setReparto({ primaPct: cl.data.prima_cuotas_pct, meses: cl.data.meses_cuotas })
    setEtapas(e.data as EtapaFila[])
    setItems((i.data as unknown as (ItemFila & { etapas?: unknown })[]).map(({ etapas: _unida, ...fila }) => fila))
    setCat({ tratamientos: t.data as Tratamiento[], relaciones: r.data as Relacion[], hallazgos: h.data as Catalogo['hallazgos'], diagnosticos: d.data as Catalogo['diagnosticos'], orto: o.data as Ortodoncia | null, mapeo: porTratamiento(tt.data as { tratamiento_id: string; tarifa_codigo: string }[]), tarifas: Object.fromEntries((tc.data as { codigo: string; minimo: number }[]).map((x) => [x.codigo, { minimo: x.minimo }])) })
    // El precio de una fila ligada es el del catálogo (ya cargado arriba): así el resto del paso Plan recibe siempre el precio correcto.
    setValores(conPrecioEfectivo((val.data as { id: string; tipo: string; subtipo: string | null; eje: string | null; orden: number; unidad: FilaValor['unidad']; precio: number | null; tratamiento_id: string | null; dibujo: string | null }[]).map((f) => ({
      id: f.id, tipo: f.tipo, subtipo: f.subtipo, eje: f.eje, orden: f.orden, unidad: f.unidad, precio: f.precio, tratamientoId: f.tratamiento_id, dibujo: f.dibujo,
    })), t.data as Tratamiento[]))
    versionLocal.current = (p.data as unknown as PlanCargado).contenido_version
    setPlan(p.data as unknown as PlanCargado)
  }, [planId, clinicaId])

  useEffect(() => { setPlan(null); void cargar() }, [cargar])

  const ordenadas = useMemo(() => [...etapas].sort((a, b) => a.orden - b.orden), [etapas])
  // Al entrar se abre la primera etapa (una sola vez: después manda quien usa la pantalla).
  useEffect(() => {
    if (yaAbrioLaPrimera.current || ordenadas.length === 0) return
    yaAbrioLaPrimera.current = true
    setAbierta(ordenadas[0].id)
  }, [ordenadas])
  const porEspecialidad = useMemo(() => opcionesPorEspecialidad(valores, cat.tratamientos), [valores, cat.tratamientos])
  const calculo = useMemo(
    () => calcularPlan(etapas.map(etapaParaCalculo), items.map(itemParaCalculo), plan && typeof plan === 'object' ? descuentoDe(plan) : null),
    [etapas, items, plan],
  )
  const enCuotas = useMemo(
    () => calcularPlanEnCuotas(etapas.map(etapaParaCalculo), items.map(itemParaCalculo), plan && typeof plan === 'object' ? descuentoDe(plan) : null),
    [etapas, items, plan],
  )
  const sugerencias = useMemo(() => {
    const { relaciones, diagnosticos, hallazgos, orto } = cat
    const tratamientos = cat.tratamientos.flatMap((t) => {
      const precio = precioParaPlan(t.id, t.precio, valores)
      return [{ ...t, precio: precio ?? 0 }] // sin precio no se esconde: se muestra en gris con su porqué
    })
    return sugerir(
      diagnosticos.map((d) => ({ hallazgoId: d.hallazgo_id, dientes: d.dientes })),
      relaciones.map((r) => ({ hallazgoId: r.hallazgo_id, tratamientoId: r.tratamiento_id })),
      tratamientos,
      { hallazgosOrtodoncia: hallazgosDeOrtodoncia(orto, hallazgos), yaAgregados: items.flatMap((i) => i.tratamiento_id ?? []) },
    ).filter((s) => !descartadas.includes(s.tratamientoId))
  }, [cat, items, descartadas, valores])

  // Lo diagnosticado y lo planeado, traducido a lo que dibuja la dentadura (la misma lógica del PDF): se recalcula con cada cambio de las líneas.
  const dx = useMemo(() => {
    const porId = new Map(cat.hallazgos.map((h) => [h.id, h]))
    return cat.diagnosticos.flatMap((d) => {
      const h = porId.get(d.hallazgo_id)
      return h ? [{ nombre: h.nombre, dientes: d.dientes, caras: d.caras, dibujo: h.dibujo, opcion: opcionDeLista(h.opcion_tipo, d.opciones?.length ? d.opciones : d.opcion ? [d.opcion] : []) }] : []
    })
  }, [cat])
  const vista = useMemo(
    () => armarVista(dx, items.map((i) => ({ nombre: i.nombre, dientes: i.dientes, opcional: i.opcional, dibujo: i.dibujo ?? null })), marcasDeOrtodoncia(cat.orto, []).map((o) => o.clave)),
    [dx, cat.orto, items],
  )
  const avisosPorItem = useMemo(() => avisosDeLineas(items.map((i) => ({ id: i.id, nombre: i.nombre, dibujo: i.dibujo ?? null, dientes: i.dientes })), dx), [dx, items])

  // La tarifa mínima del Colegio es de Costa Rica y está en colones: con otra moneda no se compara ni se avisa (los números no serían comparables).
  const alertas = useMemo(
    () => !esColones() ? [] : revisarTarifas(etapas.map(etapaParaCalculo), items.map((i) => ({ ...itemParaCalculo(i), tratamientoId: i.tratamiento_id, nombre: i.nombre })), cat.mapeo, cat.tarifas, plan && typeof plan === 'object' ? descuentoDe(plan) : null),
    [etapas, items, plan, cat.mapeo, cat.tarifas],
  )

  if (plan === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar el plan. Revise su internet e intente de nuevo.</p>
  if (plan === 'no-existe') return <div className="hoja"><PlanNoExiste /></div> // esta pantalla arma su propia hoja: sin ella el texto quedaría oscuro sobre la foto
  if (!plan) return null

  const cerrado = ESTADOS_CERRADOS.includes(plan.estado)
  const alertasPorItem = new Map(alertas.map((a) => [a.itemId, textoAlerta(a, items.find((i) => i.id === a.itemId)?.unidad ?? 'unidad')]))
  const edad = edadEnAnios(plan.pacientes?.nacimiento ?? null)
  const etapaDestino = ordenadas.find((e) => e.id === destino) ?? ordenadas[ordenadas.length - 1]
  const q = sinTildes(busqueda.trim())
  const encontrados = q ? buscarParaElPlan(busqueda, valores, cat.tratamientos) : []

  // Tocar etapas, ítems o descuentos de un plan por aprobar o aprobado lo devuelve a borrador (lo hace la base; aquí se refleja en pantalla).
  // `cambios` es cuántas filas tocó la edición propia: la base sube contenido_version una vez por fila. Un momento después se compara con la
  // base: si la versión no es exactamente la que esta pantalla espera, alguien más cambió el plan y se vuelve a leer todo (no se copia la versión).
  function alEditar(cambios = 1) {
    versionLocal.current += cambios
    const vista = versionLocal.current
    programarConciliacion()
    if (typeof plan === 'object' && !!plan && volveraABorrador(plan.estado)) {
      setVolvioABorrador(plan.estado)
      avisar(avisoCortoVolvioABorrador(plan.estado)) // en celular el aviso largo queda dentro de "Ver resumen"
    }
    setPlan((p) => (p && typeof p === 'object'
      ? { ...p, contenido_version: vista, ...(p.estado === 'por_aprobar' || p.estado === 'aprobado' ? { estado: 'borrador' as const, aprobado_por: null, aprobado_en: null, confirmo_bajo_minimo: false } : {}) }
      : p))
  }

  alEditarRef.current = alEditar

  function programarConciliacion() {
    window.clearTimeout(conciliar.current)
    conciliar.current = window.setTimeout(() => void conciliarVersion(), 400)
  }

  async function conciliarVersion() {
    if (enCurso.current > 0) return programarConciliacion()
    const marca = iniciados.current
    const { data } = await supabase.from('planes').select('contenido_version').eq('id', planId).maybeSingle()
    if (enCurso.current > 0 || iniciados.current !== marca) return programarConciliacion() // un guardado propio empezó mientras se leía: esta lectura ya no sirve
    if (!data || (data as { contenido_version: number }).contenido_version === versionLocal.current) return
    await cargar()
    avisar('Otra persona cambió este plan: se actualizó la pantalla.')
  }

  // Etapas e ítems se leen de las refs y se actualizan ahí al instante: dos pedidos seguidos (doble clic, o dos "Agregar" rápidos) no pueden ver la lista vieja
  // y sacar el mismo orden. Con la lista del render, dos clics en un plan sin etapas creaban dos etapas con orden 1 y Duplicar las devolvía al revés.
  const crearEtapa = propio(async (): Promise<EtapaFila | null> => {
    const orden = Math.max(0, ...etapasRef.current.map((e) => e.orden)) + 1
    const { data, error } = await supabase.from('etapas').insert({ clinica_id: clinicaId, plan_id: planId, orden, nombre: `Etapa ${etapasRef.current.length + 1}` }).select(COLUMNAS_ETAPA).single()
    if (error) { avisarError(); return null }
    etapasRef.current = [...etapasRef.current, data as EtapaFila]
    setEtapas((l) => [...l, data as EtapaFila])
    setAbierta((data as EtapaFila).id)
    alEditar()
    return data as EtapaFila
  })

  /** Un agregado a la vez, en el orden en que se pidieron; el mismo pedido repetido mientras viaja (doble clic) no se agrega dos veces. */
  const agregar = (s: Linea): Promise<boolean> => {
    const clave = `${s.tratamientoId}|${s.nombre}|${s.dientes.join(',')}` // clave interna, nadie la lee: no pasa por la numeración de la clínica
    if (agregando.current.has(clave)) return Promise.resolve(false)
    agregando.current.add(clave)
    const r = cola.current.then(() => agregarUna(s)).finally(() => agregando.current.delete(clave))
    cola.current = r.catch(() => {})
    return r
  }
  const agregarUna = propio(async (s: Linea): Promise<boolean> => {
    const enOrden = [...etapasRef.current].sort((a, b) => a.orden - b.orden)
    const etapa = enOrden.find((e) => e.id === destino) ?? enOrden[enOrden.length - 1] ?? (await crearEtapa())
    if (!etapa) return false
    const c = s.unidad === 'cuotas' ? cuotasPorDefecto(s.precio, reparto.meses, reparto.primaPct) : null
    const orden = Math.max(0, ...itemsRef.current.filter((i) => i.etapa_id === etapa.id).map((i) => i.orden)) + 1
    // El ítem guarda su propio precio y nombre: lo que cambie el catálogo después no mueve este presupuesto.
    const { data, error } = await supabase.from('items').insert({
      clinica_id: clinicaId, etapa_id: etapa.id, tratamiento_id: s.tratamientoId, nombre: s.nombre, unidad: s.unidad, precio: s.precio, cantidad: s.cantidad,
      dientes: s.dientes, opcional: false, prima: c?.prima ?? null, mensualidad: c?.mensualidad ?? null, meses: c?.meses ?? null, orden, nota: s.nota ?? null,
      dibujo: s.dibujo ?? null, // clave fija: el dibujo no depende del nombre que la clínica le ponga
    }).select(COLUMNAS_ITEM).single()
    if (error) { avisarError(); return false }
    itemsRef.current = [...itemsRef.current, data as ItemFila]
    setItems((l) => [...l, data as ItemFila])
    setAbierta(etapa.id) // se abre la etapa donde cayó, para verlo
    alEditar()
    avisar('Guardado')
    return true
  })

  async function agregarDelCatalogo(o: (typeof encontrados)[number]) {
    const linea = lineaAlElegir(o)
    if (!linea.ok) return // la fila sin precio ya viene deshabilitada; esto es solo el cinturón
    if (await agregar(linea.linea)) setBusqueda('')
  }

  const agregarLibre = (l: NuevaLinea) => agregar({ tratamientoId: null, nombre: l.nombre, unidad: l.unidad, precio: l.precio, cantidad: l.cantidad, dientes: [], nota: l.nota })

  const cambiarItem = propio(async (id: string, cambios: Partial<ItemFila>, silencioso?: boolean) => {
    const r = await guardar('items', id, cambios, silencioso)
    if (r) { setItems((l) => l.map((i) => (i.id === id ? { ...i, ...cambios } : i))); alEditar() }
    return !!r
  })

  /** "Precio total" de una línea de cuotas: la prima y la mensualidad salen solas (prima de la clínica; meses de la línea, o los de la clínica si no tiene) y se pueden retocar después. */
  const repartirItem = (id: string, total: number) => cambiarItem(id, repartirPrecioTotal(total, items.find((i) => i.id === id)?.meses, reparto))

  const quitarItem = propio(async (id: string) => {
    if (await guardar('items', id, { borrado_en: new Date().toISOString() })) { setItems((l) => l.filter((i) => i.id !== id)); alEditar() }
  })

  const cambiarEtapa = propio(async (id: string, cambios: Partial<EtapaFila>) => {
    const r = await guardar('etapas', id, cambios)
    if (r) { setEtapas((l) => l.map((e) => (e.id === id ? { ...e, ...cambios } : e))); alEditar() }
    return !!r
  })

  const quitarEtapa = propio(async (e: EtapaFila) => {
    const n = items.filter((i) => i.etapa_id === e.id).length
    if (n > 0 && !window.confirm(`Esta etapa tiene ${n} tratamiento${n === 1 ? '' : 's'}. ¿Quitarla de todos modos?`)) return
    const ahora = new Date().toISOString()
    const a = await supabase.from('items').update({ borrado_en: ahora }).eq('etapa_id', e.id).is('borrado_en', null)
    const b = a.error ? a : await supabase.from('etapas').update({ borrado_en: ahora }).eq('id', e.id)
    if (b.error) { avisarError(); recargarAlTerminar.current = true; return }
    setEtapas((l) => l.filter((x) => x.id !== e.id))
    setItems((l) => l.filter((i) => i.etapa_id !== e.id))
    alEditar(n + 1) // un cambio por ítem quitado y uno por la etapa
    avisar('Guardado')
  })

  async function nuevaVersion() {
    setVersionando(true)
    const { data, error } = await supabase.rpc('nueva_version', { plan_id: planId })
    setVersionando(false)
    if (error?.message.includes('archivado')) return avisar(error.message, true) // paciente archivado: la base explica qué hacer
    if (error) return avisarError()
    window.location.hash = `#/planes/${data as string}/plan`
  }

  const guardarDescuentoPlan = propio(async (d: Descuento) => {
    const cambios = { descuento_nombre: d?.nombre ?? null, descuento_tipo: d?.tipo ?? null, descuento_valor: d?.valor ?? null }
    const r = await guardar('planes', planId, cambios)
    if (r) { setPlan((p) => (p && typeof p === 'object' ? { ...p, ...cambios } : p)); alEditar() }
    return !!r
  })

  const guardarTextoTotal = propio(async (texto: string | null) => {
    const r = await guardar('planes', planId, { texto_total: texto })
    if (r) { setPlan((p) => (p && typeof p === 'object' ? { ...p, texto_total: texto } : p)); alEditar() }
    return !!r
  })

  // Mover ítems: se ve al instante y se guarda en orden; si falla, se vuelve a leer lo que la base tiene.
  function reubicar(nuevos: ItemFila[]) {
    const cambiados = nuevos.filter((n) => { const v = items.find((a) => a.id === n.id); return v && (v.etapa_id !== n.etapa_id || v.orden !== n.orden) })
    if (cambiados.length === 0) return
    setItems(nuevos)
    enCurso.current++ // cuenta como "en camino" desde que se pide, no desde que le toca a la cola
    iniciados.current++
    cola.current = cola.current.then(async () => {
      const res = await Promise.all(cambiados.map((c) => supabase.from('items').update({ etapa_id: c.etapa_id, orden: c.orden }).eq('id', c.id)))
      if (res.some((r) => r.error)) { avisarError(); recargarAlTerminar.current = true } else { avisar('Guardado'); alEditar(cambiados.length) } // se concilia después de guardar
    }).finally(terminoGuardado)
  }
  const arrastre: Arrastre = {
    iniciar: (id) => { arrastrando.current = id },
    hay: () => arrastrando.current !== null,
    soltar: (etapaId, antesDe) => { const id = arrastrando.current; arrastrando.current = null; setSobreArrastre(null); if (id) { setAbierta(etapaId); reubicar(mover(items, id, etapaId, antesDe)) } },
    terminar: () => { arrastrando.current = null; setSobreArrastre(null) },
  }
  /** La marca azul del arrastre: antes de la etapa que le toca el lugar, o después de la última si cae al final. */
  const marcaDeDestino = (id: string): 'antes' | 'despues' | null => {
    if (arrastreEtapas.arrastrando === null || arrastreEtapas.destino === null || id === arrastreEtapas.arrastrando) return null
    const otras = ordenadas.filter((x) => x.id !== arrastreEtapas.arrastrando)
    const i = otras.findIndex((x) => x.id === id)
    return i === arrastreEtapas.destino ? 'antes' : arrastreEtapas.destino === otras.length && i === otras.length - 1 ? 'despues' : null
  }
  const grupoActivo = porEspecialidad.find((g) => g.grupo === especialidad) // sin elegir ninguna, la lista no se dibuja
  function teclaEspecialidad(ev: KeyboardEvent<HTMLButtonElement>, i: number) {
    const paso = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : ev.key === 'Home' ? -i : ev.key === 'End' ? porEspecialidad.length - 1 - i : 0
    if (!paso) return
    ev.preventDefault()
    const destino = (i + paso + porEspecialidad.length) % porEspecialidad.length
    setEspecialidad(porEspecialidad[destino].grupo)
    requestAnimationFrame(() => document.getElementById(`especialidad-${destino}`)?.focus())
  }
  const porQueNo = (id: string, no: PorQueNo) => (
    <p id={id} className="shrink-0 text-sm text-aviso">{no.enlace ? <a href={no.enlace.href} className="font-medium underline">{no.enlace.texto}</a> : no.texto}</p>
  )
  const filaDeOpcion = (t: (typeof encontrados)[number]) => {
    const no = noSePuedeAgregar(t, esDoctor)
    return (
      <li key={t.clave} className="flex flex-wrap items-center justify-between gap-x-3">
        <button type="button" disabled={!!no} aria-describedby={no ? `sin-precio-${t.clave}` : undefined} onClick={() => agregarDelCatalogo(t)}
          className="flex min-h-12 min-w-0 flex-1 basis-60 items-center justify-between gap-3 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50">
          <span className="min-w-0"><span className="block break-words font-medium">{t.titulo}</span><span className="block text-sm text-secundario">{t.detalle}</span></span>
          <span className="num shrink-0 text-secundario">{t.precio == null || t.precio <= 0 ? 'Sin precio' : formatearMonto(t.precio)}</span>
        </button>
        {no && porQueNo(`sin-precio-${t.clave}`, no)}
      </li>
    )
  }
  const preciosCatalogo = new Map(cat.tratamientos.flatMap((t) => {
    const precio = precioParaPlan(t.id, t.precio, valores)
    return precio == null ? [] : [[t.id, precio] as const]
  }))
  const acciones = { cambiar: cambiarItem, repartir: repartirItem, quitar: quitarItem, mover: (id: string, delta: -1 | 1) => {
    const nuevos = paso(items, ordenadas.map((e) => e.id), id, delta)
    const movido = nuevos.find((i) => i.id === id)
    if (movido) setAbierta(movido.etapa_id) // si pasó a otra etapa, esa se abre: el tratamiento no se pierde de vista
    reubicar(nuevos)
    // Al cruzar de etapa la línea se vuelve a montar y la etapa de origen se pliega con el foco adentro: el foco vuelve al botón de detalle de la línea movida.
    if (movido && movido.etapa_id !== items.find((i) => i.id === id)?.etapa_id) requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-detalle="${id}"]`)?.focus()))
  } }

  const estado = ESTADOS[estadoVisible(plan)]
  // Insignia de vidrio fino sobre la foto; el punto naranja solo cuando el estado pide atención.
  const insignia = (texto: string, atencion = false) => (
    <span className="vidrio inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold">{atencion && <span className="punto" aria-hidden="true" />}{texto}</span>
  )

  return (
    <>
      {/* Encabezado directo sobre la foto: volver con el nombre y la edad en una línea, y debajo el título del plan con su estado. */}
      <header className="sobre-foto flex flex-col gap-1.5 pb-6 pt-4">
        <p className="flex items-center gap-1.5 text-[15px] text-white/78">
          <a href={`#/pacientes/${plan.paciente_id}`} className="-my-1.5 -ml-1.5 inline-flex h-11 items-center gap-0.5 rounded-full pl-1.5 pr-3 font-semibold text-white transition-colors hover:bg-white/15"><Icono nombre="volver" className="size-[18px]" />{plan.pacientes?.nombre ?? 'Paciente'}</a>
          {edad !== null && <span>{edad} años</span>}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <h1 style={{ letterSpacing: '-0.018em' }} className="text-[34px] font-semibold leading-10">{plan.nombre}</h1>
          {insignia(estado.texto, estado.tono === 'aviso' || estado.tono === 'alerta')}
          {plan.version > 1 && insignia(`Versión ${plan.version}`)}
        </div>
      </header>

      <p role="status" aria-live="polite" className="sr-only">{anuncio}</p>
      <div className="grid items-start gap-6 pb-[calc(var(--barra-abajo,0px)+1.5rem)] lg:grid-cols-[minmax(0,1fr)_384px] lg:pb-0">
        {/* La hoja de trabajo es solo esta columna: el resumen flota aparte, en vidrio. */}
        <div className="hoja min-w-0 p-0">
          <div className="flex border-b border-linea px-4 sm:px-8"><PasosPlan alaIzquierda planId={plan.id} activo="plan" disponibles={['diagnostico', 'plan', 'documento']} /></div>
          <div className="flex min-w-0 flex-col gap-5 px-4 pb-8 pt-5 sm:px-8">
            {cerrado && (
              <div className={`${tarjeta} flex flex-wrap items-center justify-between gap-3 px-4 py-3.5`} role="status">
                <p className="min-w-0 flex-1 basis-64">Este plan ya se envió y no se puede editar. Para cambiar un precio o un tratamiento, cree una versión nueva: la actual queda guardada tal como se envió.</p>
                <button type="button" className={botonPrincipal} disabled={versionando} onClick={nuevaVersion}>{versionando ? 'Creando…' : 'Crear versión nueva'}</button>
              </div>
            )}

            <AsiQuedaElPlan vista={vista} />

            {!cerrado && sugerencias.length > 0 && (
              <section className={`${tarjeta} p-4 sm:p-5`} aria-label="Sugerencias del diagnóstico">
                <h2 className="text-xl font-semibold leading-[26px]">El diagnóstico sugiere</h2>
                <ul className="mt-2 divide-y divide-linea">
                  {sugerencias.map((s) => {
                    const no = sugerenciaSinPrecio(s.precio, valores.some((f) => f.tratamientoId === s.tratamientoId), esDoctor)
                    return (
                      <li key={s.tratamientoId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                        <div className={`min-w-0 flex-1 basis-48 ${no ? 'opacity-50' : ''}`}>
                          <p className="font-semibold">{s.nombre}</p>
                          <p className="num text-[13px] leading-[18px] text-terciario">{[s.dientes.length > 0 && etiquetaDientes(s.dientes), s.cantidad > 1 && `${s.cantidad} unidades`, no ? 'Sin precio' : formatearMonto(s.precio)].filter(Boolean).join(' · ')}</p>
                        </div>
                        {no && porQueNo(`sin-precio-sug-${s.tratamientoId}`, no)}
                        <button type="button" className={`${botonSecundario} h-9`} onClick={() => setDescartadas((d) => [...d, s.tratamientoId])}>Descartar</button>
                        <button type="button" className="accion-texto inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:opacity-40 disabled:hover:bg-transparent" disabled={!!no} aria-describedby={no ? `sin-precio-sug-${s.tratamientoId}` : undefined} onClick={() => agregar(s)}><Icono nombre="crear" className="size-[18px]" />Agregar</button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            {!cerrado && <section className="flex flex-col gap-3 border-t border-linea pt-5" aria-label="Agregar tratamiento">
              <h2 className="text-xl font-semibold leading-[26px]">Agregar tratamiento</h2>
              <div className="flex flex-wrap gap-3">
                <span className="relative min-w-60 flex-1 basis-80">
                  <Icono nombre="buscar" className="pointer-events-none absolute left-4 top-3.5 size-5 text-terciario" />
                  <input type="search" aria-label="Buscar tratamiento" placeholder="Buscar tratamiento" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
                    className="h-12 w-full rounded-full border border-campo bg-superficie pl-[46px] pr-4 outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)]" />
                </span>
                {ordenadas.length > 1 && (
                  <label className="relative flex h-12 min-w-56 flex-1 basis-64 items-center rounded-full border border-campo bg-superficie pl-[18px] text-sm text-terciario focus-within:border-accion focus-within:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] sm:max-w-72">Agregar a
                    <select className="h-11 min-w-0 flex-1 appearance-none rounded-full border-0 bg-transparent pl-2 pr-10 text-[15px] font-semibold text-texto outline-none" value={etapaDestino?.id ?? ''} onChange={(e) => setDestino(e.target.value)}>
                      {ordenadas.map((e, n) => <option key={e.id} value={e.id}>{nombreDeEtapa(e.nombre, n + 1)}</option>)}
                    </select>
                    <Icono nombre="abajo" className="pointer-events-none absolute right-4 top-3.5 size-[18px]" />
                  </label>
                )}
              </div>
              {q ? (
                <ul className="divide-y divide-linea" aria-label="Resultados de todas las especialidades">
                  {encontrados.length === 0 && <li className="py-3 text-secundario">No hay tratamientos con "{busqueda.trim()}".</li>}
                  {encontrados.map(filaDeOpcion)}
                </ul>
              ) : porEspecialidad.length > 0 && (
                <>
                  {/* Pastillas grises de filtro: la lista de una especialidad se abre al tocarla (otra vez la cierra); entrando no se dibuja ninguna. */}
                  <div role="tablist" aria-label="Especialidades" className="-my-0.5 flex flex-wrap gap-x-2">
                    {porEspecialidad.map((g, i) => {
                      const activa = g.grupo === grupoActivo?.grupo
                      return (
                        <button key={g.grupo} id={`especialidad-${i}`} type="button" role="tab" aria-selected={activa} aria-controls={activa ? 'panel-especialidad' : undefined} tabIndex={activa || (!grupoActivo && i === 0) ? 0 : -1}
                          onClick={() => setEspecialidad(activa ? '' : g.grupo)} onKeyDown={(ev) => teclaEspecialidad(ev, i)}
                          className="group flex h-11 items-center">
                          <span className={`flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium whitespace-nowrap transition-colors group-active:scale-[0.97] ${activa ? 'bg-accion-tinte text-accion' : 'bg-texto/[0.06] text-secundario group-hover:bg-texto/[0.11]'}`}>
                            {g.grupo}
                            <span className={`num font-normal ${activa ? 'text-accion' : 'text-terciario'}`} aria-label={`${g.opciones.length} tratamientos`}>{g.opciones.length}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {grupoActivo && (
                    <ul id="panel-especialidad" role="tabpanel" aria-labelledby={`especialidad-${porEspecialidad.indexOf(grupoActivo)}`} className="max-h-80 divide-y divide-linea overflow-y-auto">
                      {grupoActivo.opciones.map(filaDeOpcion)}
                    </ul>
                  )}
                </>
              )}
              <LineaLibre onAgregar={agregarLibre} />
            </section>}

            {ordenadas.map((e, n) => {
              const t = calculo.etapas.find((x) => x.etapaId === e.id)
              return (
                <EtapaTarjeta key={e.id} etapa={e} numero={n + 1} items={items.filter((i) => i.etapa_id === e.id).sort((a, b) => a.orden - b.orden)}
                  subtotal={t?.neto ?? { min: 0, max: 0 }} bruto={t?.bruto ?? { min: 0, max: 0 }} primeraEnPlan={n === 0} ultimaEnPlan={n === ordenadas.length - 1}
                  acciones={acciones} situacion={vista} alertas={alertasPorItem} avisos={avisosPorItem} precios={preciosCatalogo} arrastre={arrastre} cambiarEtapa={cambiarEtapa} quitarEtapa={quitarEtapa}
                  soloLectura={cerrado} abierta={abierta === e.id || sobreArrastre === e.id} alAlternar={() => setAbierta((a) => (a === e.id ? null : e.id))} alPasarArrastrando={() => setSobreArrastre(e.id)}
                  mover={ordenadas.length > 1 && !cerrado ? {
                    total: ordenadas.length, puedeSubir: n > 0, puedeBajar: n < ordenadas.length - 1,
                    subir: () => moverEtapaUnLugar(e.id, -1), bajar: () => moverEtapaUnLugar(e.id, 1),
                    empezarArrastre: (ev) => arrastreEtapas.iniciar(ev, e.id), arrastrando: arrastreEtapas.arrastrando === e.id,
                    marca: marcaDeDestino(e.id),
                  } : undefined} />
              )
            })}
            {ordenadas.length === 0 && <p className="text-secundario">Todavía no hay tratamientos. Agregue uno de las sugerencias o búsquelo arriba; el plan arma su primera etapa solo.</p>}
            {!cerrado && <button type="button" className={`${botonSecundario} gap-2 self-start`} onClick={crearEtapa}><Icono nombre="crear" className="size-[18px]" />Nueva etapa</button>}
          </div>
        </div>

        <Resumen etapas={etapas} totales={calculo.etapas} bruto={calculo.bruto} neto={calculo.neto} enCuotas={enCuotas} descuentoPlan={descuentoDe(plan)} onGuardarDescuentoPlan={guardarDescuentoPlan} textoTotal={plan.texto_total} onGuardarTextoTotal={guardarTextoTotal} cuotas={cuotasDelPlan(items)} bloqueado={cerrado}
          esquina={<GuardarPlantilla nombreSugerido={plan.nombre} contenido={contenidoDePlan(etapas.map((e) => ({ ...e, descuento: descuentoDe(e) })), items, descuentoDe(plan))} />}
          lista={<ListaDelPlan etapas={ordenadas} items={items} alIr={(id) => { const it = items.find((x) => x.id === id); if (it) setAbierta(it.etapa_id) }} />}>
          <PanelAprobacion plan={plan} esDoctor={esDoctor} alertas={alertas} hayItems={items.length > 0} volvioABorrador={volvioABorrador}
            onCambio={(c: Partial<EstadoAprobacion>) => { if (c.contenido_version !== undefined) versionLocal.current = c.contenido_version; setVolvioABorrador(null); setPlan((p) => (p && typeof p === 'object' ? { ...p, ...c } as PlanCargado : p)) }}
            onDesactualizado={() => { void cargar(); avisar('El plan cambió mientras lo revisaba. Revise de nuevo antes de aprobar.', true) }} />
        </Resumen>
      </div>

      <BarraAbajo oculta="lg:hidden">
        <div className="min-w-0"><p className="truncate text-xs font-medium text-secundario">{rotuloTotal(plan.texto_total, false)}</p><p className="num font-semibold leading-tight max-sm:text-sm">{rangoTexto(calculo.neto)}</p></div>
        <button type="button" className={`${botonSecundario} shrink-0`} onClick={() => document.getElementById('resumen')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>Ver resumen</button>
      </BarraAbajo>
    </>
  )
}
