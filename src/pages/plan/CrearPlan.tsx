import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { coincide, revisarTelefono } from '../../lib/pacientes'
import { buscarRepetidos, repetidosVisibles } from '../../lib/repetidos'
import { traerTodas } from '../../lib/paginas'
import { motivoPasoNombre, motivoPasoPaciente, nombreSugerido } from '../../lib/asistente'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, tarjeta } from '../../ui'

/** `archivado_en`: los archivados se traen solo para avisar del repetido; nunca se ofrecen al buscar ni para crearles un plan. */
type Persona = { id: string; nombre: string; cedula: string | null; archivado_en?: string | null }

const correoMal = (v: string) => (v.trim() && !/^\S+@\S+\.\S+$/.test(v) ? 'Revise el correo: parece incompleto.' : null)

/** Dos pasos antes del diagnóstico: elegir o crear al paciente, y ponerle nombre al plan. El plan queda guardado al crearlo. */
export function CrearPlan({ pacienteInicial }: { pacienteInicial?: string }) {
  const { clinicaId } = usePerfil()
  const [paso, setPaso] = useState<1 | 2>(1)
  const [pacientes, setPacientes] = useState<Persona[] | null | 'error'>(null)
  const [busqueda, setBusqueda] = useState('')
  const [paciente, setPaciente] = useState<Persona | null>(null)
  const [creandoPaciente, setCreandoPaciente] = useState(false)
  const [formulario, setFormulario] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [cedula, setCedula] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const [errorCampo, setErrorCampo] = useState('')
  const [repetidos, setRepetidos] = useState<Persona[]>([])
  const [nombre, setNombre] = useState('')
  const [nombreTocado, setNombreTocado] = useState(false)
  const [creando, setCreando] = useState(false)

  useEffect(() => {
    traerTodas<Persona>((d, h) => supabase.from('pacientes').select('id, nombre, cedula, archivado_en').is('borrado_en', null).order('nombre').order('id').range(d, h) as unknown as PromiseLike<{ data: Persona[] | null; error: unknown }>)
      .then(({ data, error }) => setPacientes(error || !data ? 'error' : data))
  }, [])

  useEffect(() => {
    if (!pacienteInicial) return
    supabase.from('pacientes').select('id, nombre, cedula').eq('id', pacienteInicial).is('borrado_en', null).is('archivado_en', null).maybeSingle()
      .then(({ data }) => { if (data) { setPaciente(data as Persona); setPaso(2) } })
  }, [pacienteInicial])

  useEffect(() => {
    if (paciente && !nombreTocado) setNombre(nombreSugerido(paciente.nombre, new Date()))
  }, [paciente, nombreTocado])

  function elegir(p: Persona) {
    setPaciente(p)
    setFormulario(false)
    setRepetidos([])
    setPaso(2)
  }

  async function crearPaciente(e: FormEvent, confirmado = false) {
    e.preventDefault()
    const limpio = nombreNuevo.trim()
    if (!limpio) return
    const tel = revisarTelefono(telefono)
    const mail = correoMal(correo)
    if (tel || mail) return setErrorCampo(tel ?? mail ?? '')
    setErrorCampo('')
    setCreandoPaciente(true)
    if (!confirmado) {
      const { data, error } = await traerTodas<Persona>((d, h) => supabase.from('pacientes').select('id, nombre, cedula, archivado_en').is('borrado_en', null).order('id').range(d, h) as unknown as PromiseLike<{ data: Persona[] | null; error: unknown }>)
      if (error || !data) { setCreandoPaciente(false); return avisarError() }
      const encontrados = buscarRepetidos({ nombre: limpio, cedula }, data)
      if (encontrados.length > 0) { setRepetidos(encontrados); setCreandoPaciente(false); return }
    }
    const { data, error } = await supabase.from('pacientes').insert({
      clinica_id: clinicaId, nombre: limpio, cedula: cedula.trim() || null, telefono: telefono.trim() || null, correo: correo.trim() || null,
    }).select('id, nombre, cedula').single()
    setCreandoPaciente(false)
    if (error || !data) return avisarError()
    const creado = data as Persona
    setPacientes((prev) => (Array.isArray(prev) ? [...prev, creado].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : [creado]))
    elegir(creado)
  }

  async function crearPlan(e: FormEvent) {
    e.preventDefault()
    if (!paciente || !nombre.trim()) return
    setCreando(true)
    const { data, error } = await supabase.from('planes').insert({ clinica_id: clinicaId, paciente_id: paciente.id, nombre: nombre.trim() }).select('id').single()
    setCreando(false)
    if (error || !data) return avisarError()
    avisar('Plan de tratamiento creado')
    window.location.hash = `#/planes/${data.id}/diagnostico`
  }

  const coincidencias = Array.isArray(pacientes) ? pacientes.filter((p) => !p.archivado_en && busqueda.trim() && coincide(p, busqueda)).slice(0, 8) : []
  // Aviso mientras se escribe, con la lista que ya se trajo al abrir (sin consulta por tecla). No bloquea: puede haber homónimos.
  const vivos = formulario && Array.isArray(pacientes) ? buscarRepetidos({ nombre: nombreNuevo, cedula }, pacientes) : []
  const faltaPaciente = motivoPasoPaciente(!!paciente)
  const faltaNombre = motivoPasoNombre(nombre)

  return (
    <>
      <a href="#/planes" className="text-sm text-secundario">← Planes</a>
      <h1 className="mt-2 mb-8 text-3xl font-semibold leading-tight">Crear plan de tratamiento</h1>

      <ol aria-label="Pasos" className="mb-8 flex flex-col gap-4">
        <li className="flex items-start gap-3" aria-current={paso === 1 ? 'step' : undefined}>
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium ${paso === 1 ? 'bg-accion text-white' : 'bg-black/5'}`}>1</span>
          <span className="pt-1">
            <span className="font-medium">Paciente</span>
            {paso === 2 && paciente && (
              <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-secundario">
                <span>{paciente.nombre}{paciente.cedula?.trim() ? ` · cédula ${paciente.cedula.trim()}` : ''}</span>
                <button type="button" className="underline" onClick={() => setPaso(1)}>Cambiar</button>
              </span>
            )}
          </span>
        </li>
        <li className="flex items-center gap-3" aria-current={paso === 2 ? 'step' : undefined}>
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium ${paso === 2 ? 'bg-accion text-white' : 'bg-black/5'}`}>2</span>
          <span className="font-medium">Nombre del plan</span>
        </li>
      </ol>

      {paso === 1 ? (
        <section className={`${tarjeta} flex flex-col gap-4 p-5 sm:p-6`} aria-label="Elegir paciente">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Buscar paciente</span>
            <input autoFocus className={campo} type="search" placeholder="Nombre o cédula" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </label>
          {paciente && (
            <p className="text-sm text-secundario">Elegido: {paciente.nombre}{paciente.cedula?.trim() ? ` · cédula ${paciente.cedula.trim()}` : ''}.</p>
          )}
          {pacientes === 'error' ? (
            <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">No pudimos cargar los pacientes. Revise su internet e intente de nuevo.</p>
          ) : busqueda.trim() && coincidencias.length === 0 && pacientes ? (
            <p className="text-sm text-secundario">No encontramos pacientes con «{busqueda.trim()}».</p>
          ) : (
            <ul className="flex flex-col">
              {coincidencias.map((p) => (
                <li key={p.id}>
                  <button type="button" className="flex w-full flex-col items-start rounded-[10px] px-3 py-2 text-left hover:bg-black/[0.03]" onClick={() => elegir(p)}>
                    <span className="font-medium">{p.nombre}</span>
                    {p.cedula?.trim() && <span className="text-sm text-secundario">Cédula {p.cedula.trim()}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!formulario ? (
            <button type="button" className={`${botonSecundario} self-start`} onClick={() => { setFormulario(true); setRepetidos([]); setErrorCampo('') }}>Crear nuevo paciente</button>
          ) : (
            <form onSubmit={crearPaciente} className="flex flex-col gap-3 rounded-[10px] border border-linea p-4">
              <p className="text-sm text-secundario">El encargado y el consentimiento se completan después, en la ficha.</p>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm text-secundario">Nombre completo del paciente</span>
                <input autoFocus className={campo} value={nombreNuevo} onChange={(e) => { setNombreNuevo(e.target.value); setRepetidos([]); setErrorCampo('') }} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm text-secundario">Cédula (opcional)</span>
                <input className={campo} value={cedula} onChange={(e) => { setCedula(e.target.value); setRepetidos([]); setErrorCampo('') }} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm text-secundario">Teléfono (opcional)</span>
                <input className={campo} type="tel" value={telefono} onChange={(e) => { setTelefono(e.target.value); setErrorCampo('') }} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm text-secundario">Correo (opcional)</span>
                <input className={campo} type="email" value={correo} onChange={(e) => { setCorreo(e.target.value); setErrorCampo('') }} />
              </label>
              {errorCampo && <p role="alert" className="text-sm text-alerta">{errorCampo}</p>}
              {repetidos.length > 0 && (
                <div role="alert" className="flex flex-col gap-3 rounded-[10px] bg-aviso-fondo px-4 py-3 text-aviso">
                  <p className="font-medium">Ya existe un paciente con ese nombre o cédula:</p>
                  <ul className="flex flex-col gap-2">
                    {repetidosVisibles(repetidos, cedula).ver.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{r.nombre}{r.cedula?.trim() && ` (cédula ${r.cedula.trim()})`}{r.archivado_en && ' · archivado'}</span>
                        {r.archivado_en
                          ? <a className={botonSecundario} href={`#/pacientes/${r.id}`}>Ver ficha</a>
                          : <button type="button" className={botonSecundario} onClick={() => elegir(r)}>Usar este paciente</button>}
                      </li>
                    ))}
                    {repetidosVisibles(repetidos, cedula).mas > 0 && <li>y {repetidosVisibles(repetidos, cedula).mas} más</li>}
                  </ul>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button type="button" className={botonSecundario} disabled={creandoPaciente} onClick={(e) => crearPaciente(e, true)}>{creandoPaciente ? 'Creando…' : 'Crear de todos modos'}</button>
                    <button type="button" className={botonSecundario} onClick={() => setRepetidos([])}>Corregir datos</button>
                  </div>
                </div>
              )}
              {repetidos.length === 0 && vivos.length > 0 && (
                <div role="status" className="flex flex-col gap-2 rounded-[10px] bg-aviso-fondo px-4 py-3 text-aviso">
                  <p className="font-medium">Ya existe un paciente con ese nombre o cédula:</p>
                  <ul className="flex flex-col gap-2">
                    {repetidosVisibles(vivos, cedula).ver.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{r.nombre}{r.cedula?.trim() && ` (cédula ${r.cedula.trim()})`}{r.archivado_en && ' · archivado'}</span>
                        {r.archivado_en
                          ? <a className={botonSecundario} href={`#/pacientes/${r.id}`}>Ver ficha</a>
                          : <button type="button" className={botonSecundario} onClick={() => elegir(r)}>Usar este paciente</button>}
                      </li>
                    ))}
                    {repetidosVisibles(vivos, cedula).mas > 0 && <li>y {repetidosVisibles(vivos, cedula).mas} más</li>}
                  </ul>
                  <p className="text-sm">Si es otra persona, siga y cree el paciente.</p>
                </div>
              )}
              {repetidos.length === 0 && (
                <div className="flex flex-wrap gap-2">
                  <button className={botonPrincipal} disabled={creandoPaciente || !nombreNuevo.trim()}>{creandoPaciente ? 'Creando…' : 'Crear paciente'}</button>
                  <button type="button" className={botonSecundario} onClick={() => setFormulario(false)}>Cancelar</button>
                </div>
              )}
            </form>
          )}

          <div className="flex flex-col items-start gap-2">
            <button type="button" className={botonPrincipal} disabled={!!faltaPaciente} onClick={() => setPaso(2)}>Siguiente</button>
            {faltaPaciente && <p className="text-sm text-secundario">{faltaPaciente}</p>}
          </div>
        </section>
      ) : (
        <form onSubmit={crearPlan} className={`${tarjeta} flex flex-col gap-4 p-5 sm:p-6`} aria-label="Nombre del plan">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Nombre del plan</span>
            <input autoFocus className={campo} value={nombre} onChange={(e) => { setNombre(e.target.value); setNombreTocado(true) }} />
          </label>
          <p className="text-sm text-secundario">Puede repetir un nombre que ya exista. El plan se guarda al crearlo y se abre el diagnóstico.</p>
          <div className="flex flex-col items-start gap-2">
            <button className={botonPrincipal} disabled={creando || !!faltaNombre}>{creando ? 'Creando…' : 'Crear plan de tratamiento'}</button>
            {faltaNombre && <p className="text-sm text-secundario">{faltaNombre}</p>}
          </div>
        </form>
      )}
    </>
  )
}
