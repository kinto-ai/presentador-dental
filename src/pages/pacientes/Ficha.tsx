import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { guardar, rutaArchivo, verArchivo } from '../../lib/db'
import { usePerfil } from '../../sesion'
import { aBorrador, avisarPacienteCambiado, avisoActualizado, cambiosParaGuardar, guardarDesactivado, mensajeFalloGuardado, primerCampoConError, edadEnAnios, hayCambios, revisarBorrador, type Borrador, type CampoFicha as NombreCampo, type ErroresFicha, type Paciente } from '../../lib/pacientes'
import { formatearFecha } from '../../lib/montos'
import { Planes } from './Planes'
import { CampoFicha } from './CampoFicha'
import { Icono } from '../../iconos'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, Chip, tarjeta, useAvisoSiHayPendiente } from '../../ui'

/** yyyy-mm-dd de hoy en la hora de la clínica (no en UTC, que de noche ya es "mañana"). */
const hoyISO = () => {
  const h = new Date()
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`
}

function MarcarFirmado({ paciente, onListo }: { paciente: Paciente; onListo: (cambios: Partial<Paciente>) => void }) {
  const { clinicaId } = usePerfil()
  const [fecha, setFecha] = useState(hoyISO())
  const [foto, setFoto] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function confirmar(e: FormEvent) {
    e.preventDefault()
    if (!fecha || fecha > hoyISO()) return setError('Escriba la fecha en que el paciente firmó (no puede ser futura).')
    setError('')
    setEnviando(true)
    const cambios: Record<string, unknown> = { consentimiento_firmado_en: new Date(`${fecha}T12:00:00`).toISOString() }
    if (foto) {
      const ruta = rutaArchivo(clinicaId, 'consentimientos', paciente.id, foto)
      const { error: falla } = await supabase.storage.from('clinica-archivos').upload(ruta, foto, { contentType: foto.type })
      if (falla) { setEnviando(false); return avisarError() }
      cambios.consentimiento_archivo = ruta
    }
    const nueva = await guardar<Paciente>('pacientes', paciente.id, cambios)
    setEnviando(false)
    if (nueva) onListo(cambios as Partial<Paciente>)
  }

  return (
    <form onSubmit={confirmar} className="mt-4 flex flex-col gap-4 rounded-[10px] border border-linea p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Fecha en que firmó</span>
        <input type="date" className={`${campo} sm:w-56`} max={hoyISO()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Foto o PDF del documento firmado (opcional)</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} className="text-sm" />
      </label>
      {error && <p role="alert" className="text-sm text-alerta">{error}</p>}
      <button className={`${botonPrincipal} self-start`} disabled={enviando}>{enviando ? 'Guardando…' : 'Confirmar firmado'}</button>
    </form>
  )
}

/** Sección que se abre y se cierra. El cuerpo se oculta sin desmontarlo: lo escrito sin guardar sigue ahí al plegarla. `abrir` la abre cada vez que cambia a un número mayor que 0: cada Guardar con error en la sección la vuelve a abrir, aunque se haya plegado sin corregir. */
function Plegable({ etiqueta, titulo, pista, marca, inicial, abrir = 0, children }: { etiqueta: string; titulo: string; pista?: string; marca?: ReactNode; inicial: boolean; abrir?: number; children: ReactNode }) {
  const id = useId()
  const [abierta, setAbierta] = useState(inicial || abrir > 0)
  const [vistoAbrir, setVistoAbrir] = useState(abrir)
  if (abrir !== vistoAbrir) { setVistoAbrir(abrir); if (abrir > 0) setAbierta(true) } // ajuste en el mismo pintado: el campo ya es visible cuando se le da el foco
  return (
    <section className={tarjeta} aria-label={etiqueta}>
      <h2>
        <button type="button" aria-expanded={abierta} aria-controls={id} onClick={() => setAbierta((a) => !a)}
          className="flex min-h-14 w-full items-center gap-3 rounded-tarjeta px-5 py-2 text-left transition-colors hover:bg-texto/[0.03] sm:px-6">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-lg font-semibold">{titulo}</span>
            {marca}
            {pista && <span className="min-w-0 max-w-full truncate text-sm font-normal text-secundario">{pista}</span>}
          </span>
          <Icono nombre="abajo" className={`size-[18px] shrink-0 text-secundario transition-transform ${abierta ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      <div id={id} hidden={!abierta} className="flex flex-col gap-5 px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </section>
  )
}

export function Ficha({ pacienteId }: { pacienteId: string }) {
  const [paciente, setPaciente] = useState<Paciente | null | 'error' | 'no-existe'>(null)

  useEffect(() => {
    setPaciente(null)
    supabase.from('pacientes').select('*').eq('id', pacienteId).is('borrado_en', null).maybeSingle()
      .then(({ data, error }) => setPaciente(error ? 'error' : data ? (data as Paciente) : 'no-existe'))
  }, [pacienteId])

  if (paciente === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar el paciente. Revise su internet e intente de nuevo.</p>
  if (paciente === 'no-existe') return <><p className="text-secundario">No encontramos a este paciente.</p><a className="mt-4 inline-block underline" href="#/pacientes">Volver a pacientes</a></>
  if (!paciente) return <p role="status" className="text-secundario">Cargando…</p>
  const aplicar = (cambios: Partial<Paciente>) => {
    setPaciente((p) => (p && p !== 'error' && p !== 'no-existe' ? { ...p, ...cambios } : p))
    avisarPacienteCambiado(pacienteId, cambios) // la lista (que no se desmonta) mezcla el cambio en su copia
  }
  return <FichaCargada paciente={paciente} aplicar={aplicar} />
}

const CAMPOS_ENCARGADO = ['encargado_nombre', 'encargado_cedula', 'encargado_telefono', 'encargado_correo'] as const
const primeraLinea = (t: string) => t.split('\n').find((l) => l.trim())?.trim() ?? ''

const IconoCerrar = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
)

function FichaCargada({ paciente, aplicar }: { paciente: Paciente; aplicar: (cambios: Partial<Paciente>) => void }) {
  const pacienteId = paciente.id
  const esDoctor = usePerfil().rol === 'doctor'
  const idFormulario = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const guardado = aBorrador(paciente)
  const [borrador, setBorrador] = useState<Borrador>(guardado)
  const [errores, setErrores] = useState<ErroresFicha>({})
  const [guardando, setGuardando] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const abierta = useRef(true) // false cuando la ficha ya se cerró o se cambió de paciente
  useEffect(() => { abierta.current = true; return () => { abierta.current = false } }, [])
  // Con algo sin guardar, cambiar de paciente, cerrar la ficha, irse de la pantalla o cerrar la pestaña pregunta antes (guardado.ts + useRuta).
  const [intento, setIntento] = useState(0) // cuántas veces Guardar encontró un error: reabre la sección plegada que lo tiene
  const sucio = hayCambios(guardado, borrador)
  useAvisoSiHayPendiente(sucio)

  const escribir = (c: NombreCampo) => (v: string) => { setBorrador((b) => ({ ...b, [c]: v })); setErrores((e) => ({ ...e, [c]: undefined })) }

  /** Guardar siempre está activo (el sistema de referencia, regla): se valida al tocarlo y el error sale junto al campo. */
  async function guardarFicha(e: FormEvent) {
    e.preventDefault()
    const problemas = revisarBorrador(borrador)
    const primero = primerCampoConError(problemas)
    flushSync(() => { setErrores(problemas); if (primero) setIntento((n) => n + 1) }) // una sección plegada con error se abre en este mismo pintado, para poder darle el foco
    if (primero) { formulario.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus(); return }
    const cambios = cambiosParaGuardar(guardado, borrador)
    if (Object.keys(cambios).length) {
      setGuardando(true)
      const nueva = await guardar<Paciente>('pacientes', pacienteId, cambios, true)
      setGuardando(false)
      if (!nueva) return avisar(mensajeFalloGuardado(paciente.nombre, abierta.current), true) // lo escrito se queda en la ficha y sigue marcado como pendiente
      aplicar(cambios as Partial<Paciente>) // solo lo enviado: la respuesta puede traer otros campos más viejos que lo que se está escribiendo
    }
    avisar(avisoActualizado(borrador.nombre, abierta.current))
  }

  const sinGuardarEn = (cs: readonly NombreCampo[]) => cs.some((c) => borrador[c] !== guardado[c])
  const edad = edadEnAnios(paciente.nacimiento)
  const firmado = paciente.consentimiento_firmado_en
  const archivado = !!paciente.archivado_en

  /** Archivar solo oculta al paciente (sus planes y enlaces no se tocan) y reactivar lo devuelve. Solo el doctor: la base lo exige. */
  async function marcarArchivado(archivado_en: string | null) {
    const { data, error } = await supabase.from('pacientes').update({ archivado_en }).eq('id', pacienteId).select('id')
    if (error?.message.includes('Solo un doctor')) return avisar(error.message, true)
    if (error || !data?.length) return avisarError()
    avisar(archivado_en ? 'Paciente archivado' : 'Paciente reactivado')
    aplicar({ archivado_en })
  }

  /** Eliminar oculta al paciente en toda la app y elimina sus planes sin enviar. Con un plan enviado la base lo frena y se sugiere archivar. */
  async function eliminarPaciente() {
    if (!window.confirm(`¿Eliminar a «${paciente.nombre}»? Desaparece de la app junto con sus planes sin enviar. Esto no se deshace desde la app. Si tiene planes enviados no se puede eliminar: archívelo.`)) return
    const borrado_en = new Date().toISOString()
    const { data, error } = await supabase.from('pacientes').update({ borrado_en }).eq('id', pacienteId).select('id')
    if (error?.message.includes('Solo un doctor') || error?.message.includes('planes enviados')) return avisar(error.message, true)
    if (error || !data?.length) return avisarError()
    avisar('Paciente eliminado')
    avisarPacienteCambiado(pacienteId, { borrado_en })
    window.location.hash = '#/pacientes'
  }

  async function abrirFoto(ruta: string) {
    // La ventana se abre ANTES del await: Safari del iPhone bloquea window.open si llega después de una espera.
    const ventana = window.open('', '_blank')
    const url = await verArchivo(ruta)
    if (url && ventana) { ventana.opener = null; ventana.location.href = url; return }
    ventana?.close()
    avisar(url ? 'El navegador bloqueó la ventana. Permítala e intente de nuevo.' : 'No se pudo abrir el archivo.', true)
  }

  const f = (c: NombreCampo, etiqueta: string, extra: { tipo?: string; multilinea?: boolean; ayuda?: string } = {}) => (
    <CampoFicha nombre={c} etiqueta={etiqueta} valor={borrador[c]} onCambio={escribir(c)} error={errores[c]} {...extra} />
  )

  return (
    <>
      <a href="#/pacientes" className="mb-2 inline-flex min-h-11 items-center text-sm text-secundario md:hidden">← Pacientes</a>
      <div className={`${tarjeta} sticky top-[calc(var(--alto-encabezado)+0.5rem)] z-10 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5 lg:max-w-2xl`}>
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="truncate text-2xl font-semibold leading-tight">{paciente.nombre}</h1>
          {edad !== null && <p className="text-sm text-secundario">{edad} años</p>}
        </div>
        {sucio && <Chip tono="aviso">Sin guardar</Chip>}
        {sucio && <button type="button" className={botonSecundario} onClick={() => { setBorrador(guardado); setErrores({}) }}>Descartar</button>}
        <button type="submit" form={idFormulario} className={botonPrincipal} disabled={guardarDesactivado({ guardando })}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <a href="#/pacientes" aria-label="Cerrar la ficha" className="hidden size-11 items-center justify-center rounded-full text-secundario hover:bg-black/[0.06] active:bg-black/[0.1] md:inline-flex"><IconoCerrar /></a>
      </div>
      {archivado && (
        <p role="status" className="mt-4 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
          Paciente archivado: no aparece en la lista ni se le pueden crear planes. Sus planes y enlaces siguen como estaban.{!esDoctor && ' Pida al doctor que lo reactive.'}
        </p>
      )}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:max-w-2xl">
        <Planes pacienteId={paciente.id} archivado={archivado} />

        <Plegable etiqueta="Consentimiento de datos" titulo="Consentimiento de datos" inicial={!firmado}
          marca={firmado ? <Chip tono="exito">Firmado el {formatearFecha(new Date(firmado))}</Chip> : <Chip tono="aviso">Falta la firma</Chip>}>
          {!firmado && (
            <p role="status" className="rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
              Falta el consentimiento de datos firmado. No impide armar el plan, pero la clínica debe tenerlo.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <a className={botonPrincipal} href={`#/pacientes/${paciente.id}/consentimiento`}>Imprimir consentimiento de datos</a>
            <button className={botonSecundario} onClick={() => setAbierto(!abierto)}>{firmado ? 'Cambiar fecha o foto…' : 'Registrar firma…'}</button>
            {paciente.consentimiento_archivo && <button className={botonSecundario} onClick={() => abrirFoto(paciente.consentimiento_archivo!)}>Ver documento firmado</button>}
          </div>
          {abierto && <MarcarFirmado paciente={paciente} onListo={(cambios) => { aplicar(cambios); setAbierto(false) }} />}
        </Plegable>

        <form id={idFormulario} ref={formulario} onSubmit={guardarFicha} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <section className={`${tarjeta} flex flex-col gap-5 p-5 sm:p-6`} aria-label="Datos del paciente">
            <h2 className="text-lg font-semibold">Datos del paciente</h2>
            {f('nombre', 'Nombre completo')}
            {f('cedula', 'Cédula')}
            {f('nacimiento', 'Fecha de nacimiento', { tipo: 'date' })}
            {f('telefono', 'Teléfono', { tipo: 'tel' })}
            {f('correo', 'Correo', { tipo: 'email' })}
          </section>

          <Plegable etiqueta="Notas del paciente" titulo="Notas" inicial={!!paciente.notas?.trim()} abrir={errores.notas ? intento : 0}
            pista={primeraLinea(borrador.notas) || 'Sin notas'} marca={sinGuardarEn(['notas']) && <Chip tono="aviso">Sin guardar</Chip>}>
            <p className="-mt-2 text-sm text-secundario">Solo para la clínica: no salen en el documento, el correo ni el enlace del paciente.</p>
            {f('notas', 'Notas internas', { multilinea: true })}
          </Plegable>

          <Plegable etiqueta="Encargado" titulo="Encargado" inicial={CAMPOS_ENCARGADO.some((c) => !!paciente[c]?.trim())} abrir={CAMPOS_ENCARGADO.some((c) => !!errores[c]) ? intento : 0}
            pista={borrador.encargado_nombre.trim() || 'Sin encargado'} marca={sinGuardarEn(CAMPOS_ENCARGADO) && <Chip tono="aviso">Sin guardar</Chip>}>
            <p className="-mt-2 text-sm text-secundario">Solo si el paciente es menor de edad. Si escribe el nombre, el plan se envía al encargado y es quien firma.</p>
            {f('encargado_nombre', 'Nombre del encargado')}
            {f('encargado_cedula', 'Cédula del encargado')}
            {f('encargado_telefono', 'Teléfono del encargado', { tipo: 'tel' })}
            {f('encargado_correo', 'Correo del encargado', { tipo: 'email' })}
          </Plegable>
          <button className={`${botonPrincipal} self-start`} disabled={guardarDesactivado({ guardando })}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </form>

        {esDoctor && (
          <Plegable etiqueta="Archivar o eliminar" titulo="Archivar o eliminar" inicial={false} pista={archivado ? 'Paciente archivado' : undefined}>
            <div className="flex flex-col gap-3" role="group" aria-label="Archivar paciente">
              <h3 className="text-base font-semibold">{archivado ? 'Paciente archivado' : 'Archivar paciente'}</h3>
              <p className="text-sm text-secundario">
                {archivado ? 'Reactivarlo lo devuelve a la lista y permite crearle planes.' : 'Deja de verse en la lista y al crear planes. No se borra: sus planes, el historial y el consentimiento siguen guardados.'}
              </p>
              {archivado
                ? <button type="button" className={`${botonSecundario} self-start`} onClick={() => void marcarArchivado(null)}>Reactivar paciente</button>
                : <button type="button" className={`${botonSecundario} self-start`}
                    onClick={() => { if (window.confirm(`¿Archivar a «${paciente.nombre}»? Deja de aparecer en la lista de pacientes y no se le podrán crear planes. Sus planes y los enlaces ya enviados siguen igual. Después se puede reactivar.`)) void marcarArchivado(new Date().toISOString()) }}>Archivar paciente</button>}
            </div>
            <div className="flex flex-col gap-3 border-t border-linea pt-5" role="group" aria-label="Eliminar paciente">
              <h3 className="text-base font-semibold">Eliminar paciente</h3>
              <p className="text-sm text-secundario">Para un paciente repetido o de prueba. Desaparece de la app junto con sus planes sin enviar. Si ya tiene planes enviados, archívelo.</p>
              <button type="button" className={`${botonSecundario} self-start text-alerta!`} onClick={() => void eliminarPaciente()}>Eliminar paciente</button>
            </div>
          </Plegable>
        )}
      </div>
    </>
  )
}
