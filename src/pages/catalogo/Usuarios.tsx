import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { esCorreo } from '../../../supabase/functions/_shared/correo.ts'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, CampoGuardado, Chip, tarjeta } from '../../ui'

type Rol = 'doctor' | 'asistente'
type Miembro = { user_id: string; nombre: string | null; correo: string; rol: Rol; codigo_colegio: string | null; borrado_en: string | null; pendiente: boolean }
const ROLES: [Rol, string][] = [['doctor', 'Doctor'], ['asistente', 'Asistente']]

/** Usuarios (solo el doctor). Los permisos y las guardias (nunca sin un doctor activo) las exige la base; aquí solo se muestra su mensaje. */
export function Usuarios() {
  const { clinicaId, userId } = usePerfil()
  const [lista, setLista] = useState<Miembro[] | null | 'error'>(null)
  const [problema, setProblema] = useState<{ id: string; texto: string } | null>(null)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('miembros_con_correo', { clinica: clinicaId })
    setLista(error ? 'error' : (data as Miembro[]))
  }, [clinicaId])
  useEffect(() => { cargar() }, [cargar])

  if (lista === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los usuarios. Revise su internet e intente de nuevo.</p>
  if (!lista) return null

  /** Cambia una fila de `miembros`. Si la base la rechaza por una guardia (P0001), se muestra su mensaje bajo esa persona. */
  async function cambiar(m: Miembro, cambios: Partial<Pick<Miembro, 'nombre' | 'rol' | 'codigo_colegio' | 'borrado_en'>>): Promise<boolean> {
    const { data, error } = await supabase.from('miembros').update(cambios).eq('user_id', m.user_id).eq('clinica_id', clinicaId).select('user_id')
    if (error || !data?.length) {
      if (error?.code === 'P0001') setProblema({ id: m.user_id, texto: error.message })
      else avisarError()
      return false
    }
    setProblema(null)
    avisar('Guardado')
    setLista((l) => (l as Miembro[]).map((x) => (x.user_id === m.user_id ? { ...x, ...cambios } : x)))
    // Quien se quita el rol o se desactiva a sí mismo cambia de permisos: se recarga para que la pantalla refleje lo nuevo.
    if (m.user_id === userId && (cambios.rol === 'asistente' || cambios.borrado_en)) window.setTimeout(() => window.location.reload(), 900)
    return true
  }

  const activos = lista.filter((m) => !m.borrado_en)
  const inactivos = lista.filter((m) => m.borrado_en)
  return (
    <div className="grid gap-5 sm:max-w-xl">
      <p className="text-secundario">Las personas que usan el presentador en la clínica. El doctor cambia precios, tratamientos, documentos, preferencias y usuarios; la asistente arma pacientes y planes y los manda a aprobar.</p>
      <Invitar onInvitado={cargar} />
      <ul className={`${tarjeta} divide-y divide-linea`}>
        {[...activos, ...inactivos].map((m) => {
          const desactivado = !!m.borrado_en
          return (
            <li key={m.user_id} className="flex flex-col gap-4 p-4 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{m.nombre || 'Sin nombre'}{m.user_id === userId && <span className="font-normal text-secundario"> (usted)</span>}</p>
                  <p className="break-all text-sm text-secundario">{m.correo}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  {desactivado ? <Chip tono="alerta">Desactivado</Chip> : m.pendiente ? <Chip tono="aviso">Invitación pendiente</Chip> : null}
                </div>
              </div>
              <fieldset disabled={desactivado} className="grid min-w-0 gap-4">
                <CampoGuardado etiqueta="Nombre" requerido valor={m.nombre} onGuardar={(nombre) => cambiar(m, { nombre })} />
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm text-secundario">Rol</span>
                  <select className={campo} value={m.rol} aria-label={`Rol de ${m.nombre ?? m.correo}`} onChange={(e) => cambiar(m, { rol: e.target.value as Rol })}>
                    {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                {m.rol === 'doctor' && (
                  <CampoGuardado etiqueta="Código del Colegio" valor={m.codigo_colegio} onGuardar={(codigo_colegio) => cambiar(m, { codigo_colegio })}
                    ayuda="Sale en el documento del paciente, junto al nombre del profesional responsable." />
                )}
              </fieldset>
              {problema?.id === m.user_id && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{problema.texto}</p>}
              <div>
                {desactivado
                  ? <button type="button" className={botonSecundario} onClick={() => cambiar(m, { borrado_en: null })}>Reactivar</button>
                  : <button type="button" className={botonSecundario} onClick={() => { if (window.confirm(`¿Desactivar a ${m.nombre || m.correo}? Ya no podrá ingresar. Después se puede reactivar.`)) cambiar(m, { borrado_en: new Date().toISOString() }) }}>Desactivar</button>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Invitar({ onInvitado }: { onInvitado: () => void }) {
  const { clinicaId } = usePerfil()
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [correo, setCorreo] = useState('')
  const [rol, setRol] = useState<Rol>('asistente')
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function invitar(e: FormEvent) {
    e.preventDefault()
    // Mismo criterio y mismos textos que la función invitar-miembro; el aviso del navegador (type="email") sale en inglés, por eso el formulario va con noValidate.
    if (!nombre.trim() || nombre.trim().length > 120) return setError('Escriba el nombre (hasta 120 letras).')
    if (!esCorreo(correo.trim())) return setError('Revise el correo: parece incompleto.')
    setEnviando(true)
    setError('')
    const { data, error: fallo } = await supabase.functions.invoke('invitar-miembro', { body: { clinicaId, correo: correo.trim(), nombre: nombre.trim(), rol, codigoColegio: codigo.trim() } })
    setEnviando(false)
    if (fallo) {
      let texto = 'No se pudo invitar. Revise su internet e intente de nuevo.'
      try {
        const j = await (fallo as { context?: Response }).context?.json()
        if (typeof j?.mensaje === 'string') texto = j.mensaje
      } catch { /* se queda el mensaje general */ }
      return setError(texto)
    }
    avisar(data?.reenviada ? 'Invitación reenviada.' : 'Invitación enviada. Le llega un correo para elegir su contraseña.')
    setNombre(''); setCorreo(''); setRol('asistente'); setCodigo(''); setAbierto(false)
    onInvitado()
  }

  if (!abierto) return <div><button type="button" className={botonPrincipal} onClick={() => setAbierto(true)}>Invitar a alguien</button></div>
  return (
    <form onSubmit={invitar} noValidate className="flex flex-col gap-3 rounded-[12px] border border-linea bg-superficie p-4 sm:p-6" aria-label="Invitar a alguien">
      <h2 className="text-lg font-semibold">Invitar a alguien</h2>
      <p className="text-sm text-secundario">Le llega un correo con un enlace para elegir su propia contraseña. Usted no la conoce.</p>
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Nombre</span>
        <input className={campo} required value={nombre} onChange={(e) => { setNombre(e.target.value); setError('') }} /></label>
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Correo</span>
        <input className={campo} type="email" required autoComplete="off" value={correo} onChange={(e) => { setCorreo(e.target.value); setError('') }} /></label>
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Rol</span>
        <select className={campo} value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      {rol === 'doctor' && (
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Código del Colegio (opcional)</span>
          <input className={campo} value={codigo} onChange={(e) => setCodigo(e.target.value)} /></label>
      )}
      {error && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={botonSecundario} onClick={() => { setAbierto(false); setError('') }}>Cancelar</button>
        <button className={botonPrincipal} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar invitación'}</button>
      </div>
    </form>
  )
}
