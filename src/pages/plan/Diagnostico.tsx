import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { marcarFallo, quitarFallo } from '../../lib/guardado'
import { usePerfil } from '../../sesion'
import { edadEnAnios, sinTildes } from '../../lib/pacientes'
import { CARAS, admiteVarias, alternarOpcion, esAvisoDeCaras, etiquetaCaras, dienteOpcional, faltaParaAgregar, etiquetaDientes, lineasOrtodoncia, opcionDeLista, usaCaras, validarDiagnostico, validarOpciones, type Ortodoncia as Orto } from '../../lib/diagnostico'
import { ruedaDe, type CategoriaId } from '../../dentadura/mapa'
import { alternarSector, manualDeFila, soltarApagadosPorAlta, type ManualRueda } from '../../dentadura/rueda'
import { crearColaOrden } from '../../lib/colaOrden'
import { NOMBRES_CUBIERTOS_POR_ORTODONCIA, ORTODONCIA_PESTANA, PESTANAS, contarPorPestana, hallazgosDePestana, moverPorPaso, nombreDelItem, opcionesDe, pestanaDe, textoOpcion, type PestanaId } from '../../lib/pestanas'
import { avisar, avisarError, botonPrincipal, botonSecundario, CampoGuardado, Chip, esIdInvalido, PlanNoExiste, tarjeta } from '../../ui'
import { DentaduraConDenticion } from '../../dentadura/DentaduraConDenticion'
import { DentaduraVista, RuedaPantalla } from '../../dentadura/VistaDentaduras'
import { armarVista } from '../../dentadura/vista'
import { hallazgosDeOrtodoncia } from '../../documento/armar'
import { Ortodoncia, type CambiosOrtodoncia } from '../../components/Ortodoncia'
import { PasosPlan } from '../../components/PasosPlan'
import { Icono } from '../../iconos'
import type { Hallazgo } from '../catalogo/tipos'
import { estadoVisible } from '../../lib/enviar'
import { listaDientes } from '../../lib/nomenclatura'
import { avisoCortoVolvioABorrador, textoVolvioABorrador, volveraABorrador, type EstadoPrevio } from '../../lib/volvioABorrador'
import { ESTADOS, ESTADOS_CERRADOS, type Diagnostico as DxBase, type Plan } from './tipos'

/** El diagnóstico con todas las opciones marcadas (migración 0037); `opcion` es la copia de la primera que mantiene la base. */
type Dx = DxBase & { opciones: string[] }

const ORTO_VACIA = { clase: null, problemas: [], perfil: null, cara_inferior: null, atm: [], observaciones: null }
const COLUMNAS_DX = 'id, hallazgo_id, dientes, caras, opcion, opciones, nombre_libre, orden, observaciones, nota_interna'
const COLUMNAS_HALLAZGO = 'id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana, opcion_tipo, opciones, libre, dibujo, dientes_opcionales, caras_opcionales'
/** En el celular las pestañas se desplazan dentro de su franja: la elegida se centra una sola vez, sin mover la página ni pelear con el dedo. */
function centrarSiEsNueva(el: HTMLElement | null, activa: boolean) {
  if (!el) return
  if (!activa) { delete el.dataset.visto; return }
  if (el.dataset.visto === 'si') return
  el.dataset.visto = 'si'
  const franja = el.parentElement
  if (franja) franja.scrollLeft = el.offsetLeft - (franja.clientWidth - el.offsetWidth) / 2
}
/** La pestaña que va primero: no es una condición que se marca, es la vista de todo lo diagnosticado (la rueda y la dentadura). */
const RESUMEN = 'resumen'
type PestanaVista = PestanaId | typeof RESUMEN
const TABS: { id: PestanaVista; texto: string }[] = [{ id: RESUMEN, texto: 'Resumen 360' }, ...PESTANAS]

/** Botón redondo de 44 px con un ícono de línea (igual que en Etapas del Plan). */
const botonIcono = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-secundario transition-colors hover:bg-texto/[0.06] hover:text-texto disabled:opacity-30 disabled:hover:bg-transparent'

const chip = (activo: boolean) => `h-10 rounded-full border px-4 text-[0.9rem] ${activo ? 'border-accion bg-accion text-white' : 'border-linea bg-superficie'}`

export function Diagnostico({ planId }: { planId: string }) {
  const { clinicaId } = usePerfil()
  const [plan, setPlan] = useState<Plan | null | 'error' | 'no-existe'>(null)
  const [hallazgos, setHallazgos] = useState<Hallazgo[]>([])
  const [dx, setDx] = useState<Dx[]>([])
  // La lista siempre al día, también dentro de un toque que ocurre antes de que React vuelva a pintar (dos toques seguidos) y para la cola de guardado.
  const dxRef = useRef<Dx[]>([])
  const cambiarDx = (cambio: (l: Dx[]) => Dx[]) => { const nueva = cambio(dxRef.current); dxRef.current = nueva; setDx(nueva) }
  const [orto, setOrto] = useState<Orto | null>(null)
  const [pestana, setPestana] = useState<PestanaVista>('caries_fracturas')
  const [elegido, setElegido] = useState<string | null>(null)
  const [elegidas, setElegidas] = useState<number[]>([]) // las piezas tocadas en la dentadura (permanentes y de leche, juntas)
  const [caras, setCaras] = useState<string[]>([])
  const [opciones, setOpciones] = useState<string[]>([]) // lo marcado en Grado, Estado o Ubicación (varias casillas en algunos hallazgos)
  const [manual, setManual] = useState<ManualRueda>({}) // los sectores de la rueda que se encendieron o apagaron a mano (dentadura/rueda.ts)
  const [nombreLibre, setNombreLibre] = useState('')
  const [notaLibre, setNotaLibre] = useState('')
  const [problema, setProblema] = useState('')
  const [agregando, setAgregando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [volvioABorrador, setVolvioABorrador] = useState<EstadoPrevio | null>(null)
  const [arrastrando, setArrastrando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [detalles, setDetalles] = useState<Set<string>>(new Set()) // los hallazgos con el detalle abierto (solo de la pantalla; el orden y los datos no cambian)
  const alternarDetalle = (id: string) => setDetalles((a) => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n })
  const clave = useRef({}) // un "Agregar" que falló deja la selección sin guardar: se avisa antes de salir
  useEffect(() => () => quitarFallo(clave.current), [])

  useEffect(() => {
    setPlan(null)
    Promise.all([
      supabase.from('planes').select('id, paciente_id, nombre, estado, version, enviado_en, vigencia_dias, pacientes(nombre, nacimiento)').eq('id', planId).is('borrado_en', null).maybeSingle(),
      supabase.from('hallazgos').select(COLUMNAS_HALLAZGO).is('borrado_en', null),
      supabase.from('diagnosticos').select(COLUMNAS_DX).eq('plan_id', planId).is('borrado_en', null).order('orden').order('creado_en'),
      supabase.from('ortodoncia').select('*').eq('plan_id', planId).is('borrado_en', null).maybeSingle(),
      supabase.from('rueda_manual').select('*').eq('plan_id', planId).is('borrado_en', null).maybeSingle(),
    ]).then(([p, h, d, o, r]) => {
      if (esIdInvalido(p.error)) return setPlan('no-existe')
      if (p.error || h.error || d.error || o.error || r.error) return setPlan('error')
      if (!p.data) return setPlan('no-existe')
      const lista = h.data as Hallazgo[]
      setHallazgos(lista)
      dxRef.current = d.data as Dx[]
      setDx(d.data as Dx[])
      setOrto(o.data as Orto | null)
      setManual(manualDeFila(r.data))
      confirmada.current = o.data as Orto | null
      setElegido((actual) => actual ?? lista.find((x) => x.nombre === 'Caries')?.id ?? null)
      setPlan(p.data as unknown as Plan)
    })
  }, [planId])

  // Editar el diagnóstico o la ortodoncia de un plan por aprobar o aprobado lo devuelve a borrador (lo hace la base, migración 0012; aquí se refleja
  // en pantalla, igual que alEditar en Plan.tsx). Los textos (notas) también cuentan: la base compara la fila entera.
  function alEditar() {
    if (typeof plan === 'object' && !!plan && volveraABorrador(plan.estado)) {
      setVolvioABorrador(plan.estado)
      avisar(avisoCortoVolvioABorrador(plan.estado))
    }
    setPlan((p) => (p && typeof p === 'object' && (p.estado === 'por_aprobar' || p.estado === 'aprobado') ? { ...p, estado: 'borrador' } : p))
  }

  // Ortodoncia: cada toque se guarda solo. Un toque tras otro se guardan en orden; si uno falla, ese toque vuelve a como estaba.
  const cola = useRef<Promise<unknown>>(Promise.resolve())
  const confirmada = useRef<Orto | null>(null) // lo último que la base confirmó

  function cambiarOrto(cambios: CambiosOrtodoncia): Promise<boolean> {
    const esTexto = 'observaciones' in cambios
    // El texto se muestra cuando se confirma (el campo ya conserva lo escrito); los toques se ven al instante.
    if (!esTexto) setOrto((o) => ({ ...(o ?? ({ id: '', plan_id: planId, ...ORTO_VACIA } as Orto)), ...cambios }))
    const tarea = cola.current.then(async () => {
      const { data, error } = await supabase.from('ortodoncia').upsert({ clinica_id: clinicaId, plan_id: planId, borrado_en: null, ...cambios }, { onConflict: 'plan_id' }).select().single()
      if (error) {
        avisarError()
        const previa = confirmada.current
        setOrto((o) => (o ? { ...o, ...Object.fromEntries(Object.keys(cambios).map((k) => [k, previa ? previa[k as keyof Orto] : ORTO_VACIA[k as keyof typeof ORTO_VACIA]])) } : o))
        return false
      }
      confirmada.current = data as Orto
      alEditar()
      // lo confirmado trae todo, pero los toques que aún están en la cola se siguen viendo
      setOrto((o) => ({ ...(data as Orto), ...Object.fromEntries(Object.keys(ORTO_VACIA).filter((k) => o && !(k in cambios)).map((k) => [k, o![k as keyof Orto]])) }))
      avisar('Guardado')
      return true
    })
    cola.current = tarea.catch(() => false)
    return tarea
  }

  // Reordenar: se ve al instante y se guarda la lista entera de una vez (la base la rechaza si no es exactamente la del plan). La cola (lib/colaOrden.ts) guarda siempre
  // la ÚLTIMA lista, ajusta la lista a los diagnósticos que hay (agregar o quitar con un reorden en curso no da el error falso) y, si algo falla, recarga lo que quedó
  // en la base una sola vez, después de vaciarse.
  const planIdActual = useRef(planId)
  planIdActual.current = planId
  const alEditarActual = useRef(alEditar)
  alEditarActual.current = alEditar
  const colaOrden = useRef(crearColaOrden({
    idsVivos: () => dxRef.current.map((x) => x.id),
    enviar: async (ids) => {
      const { error } = await supabase.rpc('reordenar_diagnosticos', { plan: planIdActual.current, ids })
      if (error) return false
      alEditarActual.current()
      avisar('Guardado')
      return true
    },
    recargar: async () => {
      const { data } = await supabase.from('diagnosticos').select(COLUMNAS_DX).eq('plan_id', planIdActual.current).is('borrado_en', null).order('orden').order('creado_en')
      if (!data) return false
      dxRef.current = data as Dx[]; setDx(data as Dx[])
      return true
    },
    guardadoFallo: avisarError,
    recargaFallo: () => avisar('No pudimos volver a leer el orden guardado: lo que ve puede no ser lo que quedó. Recargue la página.', true),
  }))
  const enfocar = useRef<string | null>(null) // el botón que se tocó: tras mover la fila, el foco vuelve a él (para seguir moviendo con el teclado)
  useEffect(() => {
    if (!enfocar.current) return
    const [id, paso] = enfocar.current.split(':')
    enfocar.current = null
    const boton = document.querySelector<HTMLButtonElement>(`[data-mover="${id}:${paso}"]:not(:disabled)`) ?? document.querySelector<HTMLButtonElement>(`[data-mover="${id}:${paso === 'sube' ? 'baja' : 'sube'}"]:not(:disabled)`)
    boton?.focus()
  }, [dx])

  function reordenar(nuevo: Dx[]) {
    dxRef.current = nuevo
    setDx(nuevo)
    void colaOrden.current.encolar(nuevo.map((x) => x.id))
  }
  const moverFila = (id: string, paso: -1 | 1) => {
    enfocar.current = `${id}:${paso === -1 ? 'sube' : 'baja'}`
    reordenar(moverPorPaso(dxRef.current, dxRef.current.findIndex((x) => x.id === id), paso))
  }
  function soltarSobre(destino: string) {
    const origen = arrastrando
    setArrastrando(null)
    setSobre(null)
    if (!origen || origen === destino) return
    const desde = dxRef.current.findIndex((x) => x.id === origen)
    const hasta = dxRef.current.findIndex((x) => x.id === destino)
    const copia = [...dxRef.current]
    copia.splice(hasta, 0, ...copia.splice(desde, 1))
    reordenar(copia)
  }

  // Lo diagnosticado, traducido a lo que dibujan la dentadura y la rueda: la misma lógica que usa el PDF (dentadura/vista.ts), así que muestran lo mismo.
  // Se recalcula con cada cambio de la lista, y por eso el dibujo se actualiza al instante al agregar o quitar un ítem.
  const vista = useMemo(() => {
    const porId = new Map(hallazgos.map((h) => [h.id, h]))
    const entradas = dx.flatMap((d) => {
      const h = porId.get(d.hallazgo_id)
      return h ? [{ nombre: h.nombre, dientes: d.dientes, caras: d.caras, dibujo: h.dibujo ?? null, opcion: opcionDeLista(h.opcion_tipo, d.opciones) }] : []
    })
    return armarVista(entradas, [], hallazgosDeOrtodoncia(orto, []).map((o) => o.clave), manual)
  }, [dx, hallazgos, orto, manual])

  if (plan === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar el plan. Revise su internet e intente de nuevo.</p>
  if (plan === 'no-existe') return <PlanNoExiste />
  if (!plan) return null

  const hallazgo = hallazgos.find((h) => h.id === elegido) ?? null
  const nombreDe = new Map(hallazgos.map((h) => [h.id, h]))
  const dientesElegidos = [...elegidas].sort((a, b) => a - b)
  const edad = edadEnAnios(plan.pacientes?.nacimiento ?? null)
  const q = sinTildes(busqueda.trim())
  const lineasOrto = lineasOrtodoncia(orto)
  const cerrado = ESTADOS_CERRADOS.includes(plan.estado)
  const cuenta = contarPorPestana(dx, hallazgos, lineasOrto.length)
  const enListado = pestana === RESUMEN ? [] : hallazgosDePestana(hallazgos, pestana)
  const resultados = q ? hallazgos.filter((h) => sinTildes(h.nombre).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : []
  const pedida = hallazgo ? opcionesDe(hallazgo) : null
  // Lo que el sistema de referencia exige por condición: mientras falte algo, Agregar queda gris y la línea de abajo dice qué.
  const falta = faltaParaAgregar(hallazgo, hallazgo?.usa_dientes ? dientesElegidos : [], hallazgo && usaCaras(hallazgo) ? caras : [], opciones, nombreLibre)
  const verOdontograma = pestana === RESUMEN ? false : pestana !== ORTODONCIA_PESTANA || !!(hallazgo && hallazgo.usa_dientes && pestanaDe(hallazgo) === ORTODONCIA_PESTANA)

  function cambiarPestana(id: PestanaVista) {
    if (id === pestana) return
    setPestana(id)
    setElegido(null) // se elige una condición de esta pestaña; las piezas marcadas se conservan
    setOpciones([])
    setCaras([])
    setNombreLibre('')
    setNotaLibre('')
    setProblema('')
  }

  function teclaPestana(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -i : e.key === 'End' ? TABS.length - 1 - i : 0
    if (!paso) return
    e.preventDefault()
    const destino = TABS[(i + paso + TABS.length) % TABS.length].id
    cambiarPestana(destino)
    requestAnimationFrame(() => document.getElementById(`pestana-${destino}`)?.focus())
  }

  function elegir(h: Hallazgo) {
    if (NOMBRES_CUBIERTOS_POR_ORTODONCIA.includes(h.nombre)) { setPestana(ORTODONCIA_PESTANA); setBusqueda(''); return } // ese se marca en las listas de ortodoncia
    if (q) { setPestana(pestanaDe(h)); setBusqueda('') }
    setElegido(h.id)
    setProblema('')
    setOpciones([])
    setNombreLibre('')
    setNotaLibre('')
    if (!usaCaras(h)) setCaras([])
  }

  function limpiar() {
    quitarFallo(clave.current)
    setElegidas([])
    setCaras([])
    setOpciones([])
    setNombreLibre('')
    setNotaLibre('')
    setProblema('')
  }

  async function agregar() {
    if (!hallazgo) return setProblema('Elija una condición')
    const dientes = hallazgo.usa_dientes ? dientesElegidos : []
    const carasElegidas = usaCaras(hallazgo) ? CARAS.map((c) => c.id).filter((c) => caras.includes(c)) : []
    const aviso = faltaParaAgregar(hallazgo, dientes, carasElegidas, opciones, nombreLibre) ?? validarDiagnostico(hallazgo, dientes, carasElegidas) ?? validarOpciones(hallazgo, opciones)
    if (aviso) return setProblema(aviso)
    setProblema('')
    setAgregando(true)
    const { data, error } = await supabase.from('diagnosticos').insert({
      clinica_id: clinicaId, plan_id: planId, hallazgo_id: hallazgo.id, dientes, caras: carasElegidas, opciones,
      nombre_libre: hallazgo.libre ? nombreLibre.trim() : null, observaciones: hallazgo.libre && notaLibre.trim() ? notaLibre.trim() : null,
    }).select(COLUMNAS_DX).single()
    setAgregando(false)
    if (error) { marcarFallo(clave.current); return avisarError() } // la selección se conserva para reintentar
    quitarFallo(clave.current)
    cambiarDx((l) => [...l, data as Dx]) // la base lo pone al final de la lista
    alEditar()
    void soltarApagados(hallazgo)
    // un hallazgo sin dientes no toca la selección de dientes que ya se había hecho para otro
    if (hallazgo.usa_dientes) limpiar()
    else { setCaras([]); setOpciones([]); setProblema('') }
    setNombreLibre('')
    setNotaLibre('')
    avisar('Guardado')
  }

  async function quitar(id: string) {
    const ok = await guardar('diagnosticos', id, { borrado_en: new Date().toISOString() })
    if (ok) { cambiarDx((l) => l.filter((x) => x.id !== id)); alEditar() }
  }

  // Cambiar lo marcado en un ítem ya agregado: se ve al instante y, si no se pudo guardar, vuelve a como estaba. Un toque tras otro parte siempre de lo último que se ve (dxRef).
  async function cambiarOpciones(d: Dx, nuevas: string[]) {
    const antes = dxRef.current.find((x) => x.id === d.id)?.opciones ?? d.opciones
    const poner = (opciones: string[]) => cambiarDx((l) => l.map((x) => (x.id === d.id ? { ...x, opciones, opcion: opciones[0] ?? null } : x)))
    poner(nuevas)
    const r = await guardar('diagnosticos', d.id, { opciones: nuevas })
    if (r) alEditar(); else poner(antes)
  }

  // Cada alta vuelve a encender sus sectores (regla): los que estaban apagados a mano y el hallazgo nuevo enciende vuelven a automático, en pantalla y en la base.
  async function soltarApagados(h: Hallazgo) {
    const enciende = ruedaDe([{ nombre: h.nombre, dibujo: h.dibujo ?? null, opcion: opcionDeLista(h.opcion_tipo, opciones) }])
    const { manual: nuevo, soltados } = soltarApagadosPorAlta(manual, enciende)
    if (soltados.length === 0) return
    setManual(nuevo)
    const { error } = await supabase.from('rueda_manual').upsert({ clinica_id: clinicaId, plan_id: planId, borrado_en: null, ...Object.fromEntries(soltados.map((id) => [id, null])) }, { onConflict: 'plan_id' })
    if (error) { setManual(manual); avisarError() }
  }

  // Rueda 360 a mano: al tocar un sector se guarda el estado contrario del que se ve, o vacío (automático) si ese estado es el que dan los hallazgos (dentadura/rueda.ts).
  async function alternarRueda(id: CategoriaId) {
    const nuevo = alternarSector(vista.ruedaAuto, manual, id)
    const antes = manual[id] ?? null
    setManual((m) => ({ ...m, [id]: nuevo }))
    const { error } = await supabase.from('rueda_manual').upsert({ clinica_id: clinicaId, plan_id: planId, borrado_en: null, [id]: nuevo }, { onConflict: 'plan_id' })
    if (error) { setManual((m) => ({ ...m, [id]: antes })); return avisarError() }
    alEditar()
    avisar('Guardado')
  }

  const alternarCara = (id: string) => { setProblema(''); setCaras((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id])) }
  const resumen = !hallazgo ? 'Elija una condición'
    : hallazgo.libre ? `${nombreLibre.trim() || 'Otro diagnóstico'}${dientesElegidos.length ? ` en ${listaDientes(dientesElegidos)}` : ''}`
    : hallazgo.usa_dientes ? (dientesElegidos.length ? `${hallazgo.nombre} en ${listaDientes(dientesElegidos)}${opciones.length ? ` · ${textoOpcion(opciones.join(',')).toLowerCase()}` : ''}` : dienteOpcional(hallazgo) ? `${hallazgo.nombre}${opciones.length ? ` · ${textoOpcion(opciones.join(',')).toLowerCase()}` : ''}: con o sin dientes marcados` : 'Toque los dientes y luego Agregar')
    : `${hallazgo.nombre}: no se marca en dientes`

  return (
    <>
      <a href={`#/pacientes/${plan.paciente_id}`} className="text-sm text-secundario">← {plan.pacientes?.nombre ?? 'Paciente'}</a>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-4">
        <div className="min-w-0">
          <p className="text-secundario">{plan.pacientes?.nombre}{edad !== null && ` · ${edad} años`}</p>
          <h1 className="text-3xl font-semibold leading-tight">{plan.nombre}</h1>
        </div>
        <Chip tono={ESTADOS[estadoVisible(plan)].tono}>{ESTADOS[estadoVisible(plan)].texto}</Chip>
        <PasosPlan planId={plan.id} activo="diagnostico" disponibles={['diagnostico', 'plan', 'documento']} />
      </div>

      {volvioABorrador && plan.estado === 'borrador' && <p role="status" className="mt-6 rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">{textoVolvioABorrador(volvioABorrador)}</p>}
      {cerrado && <p role="status" className="mt-6 rounded-[12px] border border-linea bg-superficie px-4 py-3.5">Este plan ya se envió y el diagnóstico no se puede editar. Para cambiarlo, cree una versión nueva en el paso Plan.</p>}
      <div>
      <div className="mt-5 max-w-md" inert={cerrado}>
        <CampoGuardado etiqueta="Nombre del plan" requerido valor={plan.nombre}
          onGuardar={async (v) => {
            const r = await guardar('planes', plan.id, { nombre: v })
            if (r) { setPlan((p) => (p && typeof p === 'object' ? { ...p, nombre: v ?? p.nombre } : p)); alEditar() } // la base cuenta el nombre como cambio de contenido
            return !!r
          }} />
      </div>

      <div role="tablist" aria-label="Áreas del diagnóstico" inert={cerrado} className="vidrio mt-6 flex max-w-full gap-1 overflow-x-auto rounded-[28px] p-1.5 sm:sticky sm:top-[calc(var(--alto-encabezado)+8px)] sm:z-[5] sm:flex-wrap sm:overflow-visible">
        {TABS.map((p, i) => (
          <button key={p.id} id={`pestana-${p.id}`} type="button" role="tab" aria-selected={pestana === p.id} aria-controls="panel-diagnostico" tabIndex={pestana === p.id ? 0 : -1}
            onClick={() => cambiarPestana(p.id)} onKeyDown={(e) => teclaPestana(e, i)}
            ref={(el) => centrarSiEsNueva(el, pestana === p.id)}
            className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[0.9rem] font-semibold whitespace-nowrap transition duration-100 active:scale-[0.97] ${pestana === p.id ? 'bg-accion text-white shadow-[0_3px_8px_rgba(0,60,170,0.28)]' : 'text-[#26262A] hover:bg-white/50'}`}>
            {p.texto}
            {p.id !== RESUMEN && cuenta[p.id] > 0 && <span className={`num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.75rem] ${pestana === p.id ? 'bg-white/25' : 'bg-black/10'}`} aria-label={`${cuenta[p.id]} en esta área`}>{cuenta[p.id]}</span>}
          </button>
        ))}
      </div>

      {pestana === RESUMEN && (
        <div id="panel-diagnostico" role="tabpanel" aria-labelledby="pestana-resumen" inert={cerrado} className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
          <section className={`${tarjeta} min-w-0 p-4 sm:p-5`} aria-label="Rueda del diagnóstico">
            <h2 className="mb-4 text-lg font-semibold">El diagnóstico de un vistazo</h2>
            <RuedaPantalla vista={vista} onAlternar={alternarRueda} />
          </section>
          <section className={`${tarjeta} min-w-0 p-4 sm:p-5`} aria-label="Dentadura con lo diagnosticado">
            <h2 className="mb-4 text-lg font-semibold">Lo diagnosticado en la boca</h2>
            {vista.hayDiagnostico
              ? <DentaduraVista vista={vista} modo="diagnostico" />
              : <p className="rounded-[12px] border border-linea bg-superficie px-4 py-3.5 text-secundario" role="status">Todavía no hay hallazgos con dientes que dibujar. Elija una condición en otra pestaña, toque los dientes y use Agregar.</p>}
            {vista.sinDibujoDiagnostico.length > 0 && <p className="mt-3 text-sm text-secundario">El anillo gris punteado marca un diente con algo que no tiene dibujo en esta imagen.</p>}
          </section>
        </div>
      )}
      {pestana !== RESUMEN && (
      <div id="panel-diagnostico" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="mt-5 grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)] ancho:grid-cols-[240px_minmax(0,1fr)_320px]">
        <aside inert={cerrado} className={`${tarjeta} p-4 lg:col-start-1 lg:row-start-1 lg:row-span-3 ancho:row-span-2`} aria-label="Condiciones">
          <input type="search" aria-label="Buscar condición" placeholder="Buscar condición" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            className="mb-2 h-10 w-full rounded-full border border-campo bg-superficie px-4 outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" />
          <div className="max-h-72 overflow-y-auto lg:max-h-[34rem]">
            {q ? (
              <>
                {resultados.length === 0 && <p className="px-2 py-3 text-secundario">No hay condiciones con "{busqueda.trim()}".</p>}
                {resultados.map((h) => (
                  <button key={h.id} type="button" onClick={() => elegir(h)} className="flex w-full flex-col rounded-[10px] px-3 py-2.5 text-left hover:bg-black/5">
                    <span>{h.nombre}</span>
                    <span className="text-sm text-secundario">{PESTANAS.find((p) => p.id === pestanaDe(h))?.texto}</span>
                  </button>
                ))}
              </>
            ) : (
              <>
                {enListado.length === 0 && <p className="px-2 py-3 text-secundario">{pestana === ORTODONCIA_PESTANA ? 'Las mordidas, el perfil y la articulación se marcan en las listas de al lado.' : 'No hay condiciones en esta área.'}</p>}
                {enListado.map((h) => (
                  <button key={h.id} type="button" aria-pressed={h.id === elegido} onClick={() => elegir(h)}
                    className={`flex w-full rounded-[10px] px-3 py-2.5 text-left ${h.id === elegido ? 'bg-accion text-white' : 'hover:bg-black/5'}`}>{h.nombre}</button>
                ))}
              </>
            )}
          </div>
        </aside>

        <section inert={cerrado} className={`${tarjeta} min-w-0 p-4 sm:p-5 max-lg:order-2 lg:col-start-2 lg:row-start-1 ${verOdontograma ? '' : 'hidden'}`} aria-label="Odontograma">
          {hallazgo && (
            <div className="mb-4 flex flex-col gap-4 border-b border-linea pb-4">
              <h2 className="text-lg font-semibold leading-snug">{hallazgo.nombre}</h2>
              {hallazgo.libre && (
                <div className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm text-secundario">Nombre del diagnóstico</span>
                    <input value={nombreLibre} maxLength={120} onChange={(e) => { setNombreLibre(e.target.value); setProblema('') }} className="h-11 w-full rounded-[12px] border border-campo bg-superficie px-3 outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm text-secundario">Observaciones (salen en el documento; los dientes son opcionales)</span>
                    <textarea value={notaLibre} rows={2} onChange={(e) => setNotaLibre(e.target.value)} className="min-h-16 w-full rounded-[12px] border border-campo bg-superficie px-3 py-2.5 leading-relaxed outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" />
                  </label>
                </div>
              )}
              {pedida && (
                <div role="group" aria-label={pedida.titulo}>
                  <p className="text-sm text-secundario">{pedida.titulo}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {pedida.valores.map((v) => (
                      <button key={v.id} type="button" aria-pressed={opciones.includes(v.id)} onClick={() => { setProblema(''); setOpciones(alternarOpcion(hallazgo, opciones, v.id)) }} className={chip(opciones.includes(v.id))}>{v.texto}</button>
                    ))}
                  </div>
                </div>
              )}
              {usaCaras(hallazgo) && (
                <div role="group" aria-label="Caras del diente">
                  <p className="text-sm text-secundario">Cara del diente{hallazgo.caras_opcionales ? ' (opcional)' : ''}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {CARAS.map((c) => (
                      <button key={c.id} type="button" aria-pressed={caras.includes(c.id)} onClick={() => alternarCara(c.id)} className={chip(caras.includes(c.id))}>{c.texto}</button>
                    ))}
                  </div>
                  {problema && esAvisoDeCaras(problema) && <p role="alert" className="mt-2 text-sm text-alerta">{problema}</p>}
                </div>
              )}
            </div>
          )}
          {/* Un hallazgo que no se marca en dientes no deja el dibujo a la vista con la selección de otro: se esconde (sin desmontarlo, la selección se conserva para el siguiente). */}
          <div className={hallazgo && !hallazgo.usa_dientes ? 'hidden' : ''}>
            <DentaduraConDenticion diagnostico={vista.diagnostico} sinDibujo={vista.sinDibujoDiagnostico} seleccion={elegidas} onCambiar={(d) => { setElegidas(d); setProblema('') }} />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-48 text-secundario" role="status">{resumen}</p>
            <button type="button" className={botonSecundario} onClick={limpiar}>Limpiar</button>
            <button type="button" className={`${botonPrincipal} disabled:bg-black/[0.08] disabled:text-secundario disabled:opacity-100`} onClick={agregar} disabled={agregando || falta !== null} aria-describedby={falta && hallazgo ? 'falta-agregar' : undefined}>{agregando ? 'Agregando…' : 'Agregar'}</button>
          </div>
          {/* Siempre en la página y vacía cuando no falta nada: así el lector de pantalla anuncia el cambio de "Falta elegir la cara" a "Falta elegir el estado" (el botón gris no recibe foco). */}
          <p id="falta-agregar" role="status" className={`text-sm text-secundario ${falta && hallazgo ? 'mt-2' : ''}`}>{falta && hallazgo ? falta : ''}</p>
          {problema && !(hallazgo && usaCaras(hallazgo) && esAvisoDeCaras(problema)) && <p role="alert" className="mt-3 text-sm text-alerta">{problema}</p>}
        </section>

        <aside className={`${tarjeta} min-w-0 p-5 max-lg:order-3 lg:col-start-2 lg:row-start-2 ancho:col-start-3 ancho:row-start-1 ancho:row-span-2`} aria-label="Encontrado">
          <h2 className="text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">Encontrado ({dx.length + lineasOrto.length})</h2>
          {dx.length === 0 && lineasOrto.length === 0 && <p className="mt-3 text-secundario">Todavía no hay nada. Elija una condición, toque los dientes y use Agregar.</p>}
          {dx.length > 1 && <p className="mt-2 text-sm text-secundario">El orden de esta lista es el del documento. Arrastre una fila o abra su detalle para usar las flechas.</p>}
          <ul className="mt-2 divide-y divide-linea">
            {dx.map((d, i) => {
              const h = nombreDe.get(d.hallazgo_id)
              const nombre = nombreDelItem(d, h)
              const pide = h ? opcionesDe(h) : null
              const detalle = [textoOpcion(d.opciones.join(',')), etiquetaDientes(d.dientes), etiquetaCaras(d.caras) && `cara ${etiquetaCaras(d.caras)}`].filter(Boolean).join(' · ')
              // Dos ítems iguales (la misma caries en dos dientes, o el mismo hallazgo dos veces) se distinguen por sus dientes y por su lugar en la lista.
              const quien = `${nombre}${detalle ? `, ${detalle}` : ''}, posición ${i + 1} de ${dx.length}`
              const conNotas = !!(d.observaciones || d.nota_interna)
              const abierto = detalles.has(d.id)
              const idDetalle = `detalle-dx-${d.id}`
              return (
                <li key={d.id} draggable={!cerrado} onDragStart={(e) => { if (cerrado) { e.preventDefault(); return } setArrastrando(d.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.id) }}
                  onDragOver={(e) => { if (arrastrando) { e.preventDefault(); setSobre(d.id) } }} onDragLeave={() => setSobre((s) => (s === d.id ? null : s))}
                  onDrop={(e) => { e.preventDefault(); soltarSobre(d.id) }} onDragEnd={() => { setArrastrando(null); setSobre(null) }}
                  className={`py-1 ${arrastrando === d.id ? 'opacity-40' : ''} ${sobre === d.id && arrastrando !== d.id ? 'bg-info-fondo' : ''}`}>
                  {/* Una línea: lo que se mira (nombre, dientes, si tiene notas). Lo que se edita (opciones, notas, mover, quitar) vive en el detalle. */}
                  <div className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-x-1 sm:grid-cols-[20px_minmax(0,1fr)_44px]">
                    <span aria-hidden="true" title="Arrastre para cambiar el orden" className="hidden cursor-grab select-none place-items-center text-terciario sm:grid"><Icono nombre="asa" className="size-[18px]" /></span>
                    <div className="min-w-0 py-1">
                      <p className="break-words font-medium">{nombre}</p>
                      {detalle && <p className="text-[13px] leading-[18px] text-secundario">{detalle}</p>}
                      {conNotas && <p className="flex items-center gap-1.5 text-[13px] leading-[18px] text-terciario"><span className="punto" aria-hidden="true" />Con notas</p>}
                    </div>
                    {/* Fuera de lo deshabilitado: en un plan enviado el detalle se sigue pudiendo abrir para leerlo. */}
                    <button type="button" aria-expanded={abierto} aria-controls={idDetalle} data-detalle={d.id} aria-label={`Detalle de ${quien}${conNotas ? ', con notas' : ''}`} onClick={() => alternarDetalle(d.id)} className={botonIcono}>
                      <Icono nombre="abajo" className={`size-[18px] transition-transform ${abierto ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                  {/* Oculto, no desmontado: una nota escrita sin guardar no se pierde al cerrar. */}
                  <div id={idDetalle} className={`${abierto ? 'flex' : 'hidden'} mb-2 flex-col gap-3 rounded-[14px] bg-fondo p-3`}>
                    <fieldset disabled={cerrado} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
                      {pide && h && (
                        <div role="group" aria-label={`${pide.titulo} de ${nombre}`}>
                          <p className="text-sm text-secundario">{pide.titulo}{admiteVarias(h) ? ' (puede marcar varios)' : ''}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {pide.valores.map((v) => (
                              <button key={v.id} type="button" aria-pressed={d.opciones.includes(v.id)} className={chip(d.opciones.includes(v.id))} onClick={() => cambiarOpciones(d, alternarOpcion(h, d.opciones, v.id))}>{v.texto}</button>
                            ))}
                          </div>
                        </div>
                      )}
                      <CampoGuardado etiqueta="Nota para el paciente (sale en el documento)" multilinea compacto valor={d.observaciones}
                        onGuardar={async (v) => {
                          const r = await guardar('diagnosticos', d.id, { observaciones: v })
                          if (r) { cambiarDx((l) => l.map((x) => (x.id === d.id ? { ...x, observaciones: v } : x))); alEditar() }
                          return !!r
                        }} />
                      <CampoGuardado etiqueta="Nota interna (no sale en el documento)" multilinea compacto valor={d.nota_interna}
                        onGuardar={async (v) => {
                          const r = await guardar('diagnosticos', d.id, { nota_interna: v })
                          if (r) { cambiarDx((l) => l.map((x) => (x.id === d.id ? { ...x, nota_interna: v } : x))); alEditar() }
                          return !!r
                        }} />
                      <div className="flex items-center gap-1">
                        <button type="button" data-mover={`${d.id}:sube`} disabled={i === 0} onClick={() => moverFila(d.id, -1)} aria-label={`Subir ${quien}`} className={botonIcono}><Icono nombre="arriba" className="size-[18px]" /></button>
                        <button type="button" data-mover={`${d.id}:baja`} disabled={i === dx.length - 1} onClick={() => moverFila(d.id, 1)} aria-label={`Bajar ${quien}`} className={botonIcono}><Icono nombre="abajo" className="size-[18px]" /></button>
                        <span className="flex-1" />
                        <button type="button" onClick={() => quitar(d.id)} aria-label={`Quitar ${quien}`} className="quitar inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-secundario transition-colors disabled:opacity-30"><Icono nombre="basurero" className="size-[18px]" />Quitar</button>
                      </div>
                    </fieldset>
                  </div>
                </li>
              )
            })}
          </ul>
          {lineasOrto.length > 0 && (
            <section aria-label="Mordida, rostro y articulación" className={`flex flex-col gap-2 ${dx.length > 0 ? 'mt-4 border-t border-linea pt-4' : 'mt-3'}`}>
              <h3 className="font-medium">Mordida, rostro y articulación</h3>
              <p className="text-sm text-secundario">Van en su propia sección del documento, aparte de esta lista: no se ordenan ni se quitan desde aquí.</p>
              <ul className="divide-y divide-linea">
                {lineasOrto.map((t) => <li key={t} className="py-2 text-sm">{t}</li>)}
              </ul>
              {pestana !== ORTODONCIA_PESTANA && <button type="button" className={`${botonSecundario} self-start`} disabled={cerrado} onClick={() => cambiarPestana(ORTODONCIA_PESTANA)}>Cambiarlos en su pestaña</button>}
            </section>
          )}
        </aside>

        {pestana === ORTODONCIA_PESTANA && (
          <div inert={cerrado} className={`min-w-0 max-lg:order-1 lg:col-start-2 ${verOdontograma ? 'lg:row-start-3 ancho:row-start-2' : 'lg:row-start-1'}`}>
            <Ortodoncia valor={orto} onCambio={cambiarOrto} />
          </div>
        )}
      </div>
      )}
      </div>
    </>
  )
}
