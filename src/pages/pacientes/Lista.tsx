import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { coincide, crearDesactivado, crearEspera, destinatario, edadEnAnios, ESPERA_BUSQUEDA_MS, EVENTO_PACIENTE, faltaParaCrear, mezclarPaciente, ordenarPorNombre, type CambioPaciente, type Paciente } from '../../lib/pacientes'
import { traerTodas } from '../../lib/paginas'
import { buscarRepetidos, repetidosVisibles } from '../../lib/repetidos'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, Chip, tarjeta } from '../../ui'

type Repetido = Pick<Paciente, 'id' | 'nombre' | 'cedula' | 'archivado_en'> // también los archivados: si el paciente ya existía, se avisa en vez de crear otro igual

export function Lista({ seleccionado }: { seleccionado?: string }) {
  const { clinicaId, rol } = usePerfil()
  const esDoctor = rol === 'doctor'
  const [verArchivados, setVerArchivados] = useState(false)
  const [pacientes, setPacientes] = useState<Paciente[] | null | 'error'>(null)
  const [busqueda, setBusqueda] = useState('') // lo que se ve escrito
  const [consulta, setConsulta] = useState('') // lo que filtra: llega 400 ms después de la última tecla (regla)
  const [espera] = useState(() => crearEspera(ESPERA_BUSQUEDA_MS))
  const [nuevo, setNuevo] = useState<string | null>(null) // null = formulario cerrado
  const [cedula, setCedula] = useState('')
  const [repetidos, setRepetidos] = useState<Repetido[]>([]) // los que ya existen con ese nombre o cédula; vacío = sin aviso
  const [creando, setCreando] = useState(false)
  const [existentes, setExistentes] = useState<Repetido[]>([]) // se trae una vez al abrir el formulario, para avisar del repetido mientras se escribe

  useEffect(() => {
    supabase.from('pacientes').select('*').is('borrado_en', null).order('nombre')
      .then(({ data, error }) => setPacientes(error ? 'error' : ordenarPorNombre(data as Paciente[])))
    // La lista no se desmonta al abrir una ficha: la ficha avisa cada cambio guardado y aquí se mezcla en la copia local.
    const alCambiar = (e: Event) => {
      const { id, cambios } = (e as CustomEvent<CambioPaciente>).detail
      setPacientes((prev) => (Array.isArray(prev) ? mezclarPaciente(prev, id, cambios) : prev))
    }
    window.addEventListener(EVENTO_PACIENTE, alCambiar)
    return () => { espera.cancelar(); window.removeEventListener(EVENTO_PACIENTE, alCambiar) }
  }, [espera])

  async function abrirFormulario() {
    setNuevo(nuevo === null ? '' : null); setCedula(''); setRepetidos([])
    if (nuevo !== null) return
    const { data } = await traerTodas<Repetido>((d, h) => supabase.from('pacientes').select('id, nombre, cedula, archivado_en').is('borrado_en', null).order('id').range(d, h))
    if (data) setExistentes(data) // si falla, solo no hay aviso mientras se escribe: al pulsar Crear se vuelve a revisar
  }

  /** `confirmado`: ya se avisó del repetido y se eligió crearlo igual (puede haber homónimos reales: el aviso no bloquea). */
  async function crear(e: FormEvent, confirmado = false) {
    e.preventDefault()
    const nombre = (nuevo ?? '').trim()
    if (!nombre) return
    setCreando(true)
    if (!confirmado) {
      // Se pregunta de nuevo a la base (no a la lista en pantalla): otra persona pudo crearlo hace un momento.
      const { data: existentes, error: errorRepetidos } = await traerTodas<Repetido>((d, h) => supabase.from('pacientes').select('id, nombre, cedula, archivado_en').is('borrado_en', null).order('id').range(d, h))
      if (errorRepetidos || !existentes) { setCreando(false); return avisarError() }
      const encontrados = buscarRepetidos({ nombre, cedula }, existentes)
      if (encontrados.length > 0) { setRepetidos(encontrados); setCreando(false); return }
    }
    const { data, error } = await supabase.from('pacientes').insert({ clinica_id: clinicaId, nombre, cedula: cedula.trim() || null }).select('*').single()
    setCreando(false)
    if (error) return avisarError()
    // regla: al crear se agrega a la lista y queda abierto y seleccionado. Se ve aunque hubiera búsqueda o archivados puestos.
    setPacientes((prev) => (Array.isArray(prev) ? mezclarPaciente(prev, data.id, {}, data as Paciente) : prev))
    setVerArchivados(false); setBusqueda(''); setConsulta(''); espera.cancelar(); setNuevo(null)
    window.location.hash = `#/pacientes/${data.id}`
  }

  const vivos = nuevo !== null ? buscarRepetidos({ nombre: nuevo, cedula }, existentes) : []
  const activos = Array.isArray(pacientes) ? pacientes.filter((p) => !p.archivado_en) : []
  const archivados = Array.isArray(pacientes) ? pacientes.filter((p) => p.archivado_en) : []
  useEffect(() => { if (verArchivados && archivados.length === 0 && Array.isArray(pacientes)) setVerArchivados(false) }, [verArchivados, archivados.length, pacientes]) // se reactivó el último desde la ficha
  const mostrados = verArchivados ? archivados : activos
  const visibles = mostrados.filter((p) => coincide(p, consulta))

  /** Reactivar devuelve al paciente a la lista. Solo el doctor (la base lo exige). */
  async function reactivar(p: Paciente) {
    const { data, error } = await supabase.from('pacientes').update({ archivado_en: null }).eq('id', p.id).select('id')
    if (error?.message.includes('Solo un doctor')) return avisar(error.message, true)
    if (error || !data?.length) return avisarError()
    avisar('Paciente reactivado')
    setPacientes((prev) => (Array.isArray(prev) ? prev.map((x) => (x.id === p.id ? { ...x, archivado_en: null } : x)) : prev))
    if (archivados.length === 1) setVerArchivados(false) // era el último: se vuelve a la lista
  }
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold leading-tight">{verArchivados ? 'Pacientes archivados' : 'Pacientes'}</h1>
        <button className={botonSecundario} onClick={abrirFormulario}>Nuevo paciente</button>
      </div>
      {esDoctor && archivados.length > 0 && (
        <button type="button" aria-pressed={verArchivados} className="-mt-3 mb-5 inline-flex min-h-11 items-center text-sm text-secundario underline" onClick={() => setVerArchivados(!verArchivados)}>
          {verArchivados ? 'Volver a los pacientes' : `Ver archivados (${archivados.length})`}
        </button>
      )}

      {nuevo !== null && (
        <form onSubmit={crear} className={`${tarjeta} mb-6 flex flex-col gap-3 p-4 sm:p-5`}>
          <div className="flex flex-col gap-3">
            <label className="flex flex-1 flex-col gap-1.5">
              <span className="text-sm text-secundario">Nombre completo del paciente</span>
              <input autoFocus className={campo} value={nuevo} onChange={(e) => { setNuevo(e.target.value); setRepetidos([]) }} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-secundario">Cédula (opcional)</span>
              <input className={campo} value={cedula} onChange={(e) => { setCedula(e.target.value); setRepetidos([]) }} />
            </label>
          </div>
          {repetidos.length === 0 && vivos.length > 0 && (
            <div role="status" className="flex flex-col gap-2 rounded-[10px] bg-aviso-fondo px-4 py-3 text-aviso">
              <p className="font-medium">Ya existe un paciente con ese nombre o cédula:</p>
              <ul className="flex flex-col gap-1">
                {repetidosVisibles(vivos, cedula).ver.map((r) => (
                  <li key={r.id}><a href={`#/pacientes/${r.id}`} className="underline">{r.nombre}{r.cedula?.trim() && ` (cédula ${r.cedula.trim()})`}{r.archivado_en && ' · archivado'}</a></li>
                ))}
                {repetidosVisibles(vivos, cedula).mas > 0 && <li>y {repetidosVisibles(vivos, cedula).mas} más</li>}
              </ul>
              <p className="text-sm">Si es otra persona, siga y cree el paciente.</p>
            </div>
          )}
          {repetidos.length > 0 && (
            <div role="alert" className="flex flex-col gap-3 rounded-[10px] bg-aviso-fondo px-4 py-3 text-aviso">
              <p className="font-medium">Ya existe un paciente con ese nombre o cédula:</p>
              <ul className="flex flex-col gap-1">
                {repetidosVisibles(repetidos, cedula).ver.map((r) => (
                  <li key={r.id}><a href={`#/pacientes/${r.id}`} className="underline">{r.nombre}{r.cedula?.trim() && ` (cédula ${r.cedula.trim()})`}{r.archivado_en && ' · archivado'}</a></li>
                ))}
                {repetidosVisibles(repetidos, cedula).mas > 0 && <li>y {repetidosVisibles(repetidos, cedula).mas} más</li>}
              </ul>
              <div className="flex flex-col gap-2">
                <button type="button" className={botonSecundario} disabled={creando} onClick={(e) => crear(e, true)}>{creando ? 'Creando…' : 'Crear de todos modos'}</button>
                <button type="button" className={botonSecundario} onClick={() => setRepetidos([])}>Corregir datos</button>
              </div>
            </div>
          )}
          {repetidos.length === 0 && (
            <div className="flex flex-col gap-1.5">
              <button className={`${botonPrincipal} self-start`} disabled={crearDesactivado({ nombre: nuevo, creando })} aria-describedby={faltaParaCrear(nuevo) ? 'falta-nuevo' : undefined}>{creando ? 'Creando…' : 'Crear paciente'}</button>
              {faltaParaCrear(nuevo) && <p id="falta-nuevo" className="text-sm text-secundario">{faltaParaCrear(nuevo)}</p>}
            </div>
          )}
        </form>
      )}

      <input type="search" aria-label="Buscar paciente" placeholder="Buscar por nombre, cédula o correo" value={busqueda} onChange={(e) => { const v = e.target.value; setBusqueda(v); espera.programar(() => setConsulta(v)) }}
        className="mb-5 h-12 w-full rounded-full border border-campo bg-superficie px-5 text-[1.05rem] outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" />

      {pacientes === 'error' ? (
        <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los pacientes. Revise su internet e intente de nuevo.</p>
      ) : !pacientes ? null : mostrados.length === 0 ? (
        <p className="text-secundario">{verArchivados ? 'No hay pacientes archivados.' : 'Todavía no hay pacientes. Cree el primero con "Nuevo paciente".'}</p>
      ) : visibles.length === 0 ? (
        <p className="text-secundario">No encontramos pacientes con "{consulta.trim()}".</p>
      ) : (
        <ul className={`${tarjeta} divide-y divide-linea`}>
          {visibles.map((p) => {
            const edad = edadEnAnios(p.nacimiento)
            const contacto = destinatario(p)
            return (
              <li key={p.id}>
                <a href={`#/pacientes/${p.id}`} aria-current={p.id === seleccionado ? 'page' : undefined}
                  className={`flex min-h-11 flex-col gap-0.5 px-4 py-3 hover:bg-black/[0.02] ${p.id === seleccionado ? 'bg-info-fondo shadow-[inset_3px_0_0_var(--color-accion)]' : ''}`}>
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words font-medium">{p.nombre}</span>
                    {!p.consentimiento_firmado_en && <Chip tono="aviso">Falta consentimiento</Chip>}
                  </span>
                  <span className="text-sm text-secundario">
                    {[edad !== null && `${edad} años`, p.encargado_nombre?.trim() && `encargado: ${p.encargado_nombre.trim()}`, contacto.telefono ?? contacto.correo ?? 'Sin contacto'].filter(Boolean).join(' · ')}
                  </span>
                </a>
                {verArchivados && (
                  <div className="px-4 pb-3"><button type="button" className={botonSecundario} onClick={() => void reactivar(p)}>Reactivar</button></div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
