import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { formatearFecha } from '../../lib/montos'
import { destinatario } from '../../lib/pacientes'
import { datosDelCorreo, direccionLocal, enlaceWhatsapp, estadoVisible, mensajeWhatsapp, motivoSinCorreo, motivoSinWhatsapp } from '../../lib/enviar'
import { montosVisibles, reporteDe } from '../../documento/reporte'
import { armarCorreoDelPaciente, MAX_NOTA, valoresDelCorreo } from '../../../supabase/functions/_shared/correo-plantilla.ts'
import { URL_PUBLICA } from '../../lib/urlPublica'
import { armarHistorial, type Evento } from '../../lib/eventos'
import { respuestasVigentes, type Respuesta } from '../../../supabase/functions/_shared/respuestas.ts'
import { validoHasta } from '../../../supabase/functions/_shared/vigencia.ts'
import type { DatosPresupuesto } from '../../documento/tipos'
import { avisar, botonPrincipal, botonSecundario, Chip, tarjeta } from '../../ui'
import { ErrorEnvio, formalizarEnvio, mandarCorreo } from './formalizar'
import { ESTADOS, type Plan } from './tipos'

export type PlanDocumento = Plan & {
  contenido_version: number
  numero: string | null
  token: string | null
  pdf_path: string | null
  enviado_en: string | null
  vigencia_dias: number
  aceptado_en: string | null
  aceptado_archivo: string | null
  correo_enviado_en: string | null
  pacientes: (Plan['pacientes'] & { correo: string | null; telefono: string | null; encargado_nombre: string | null; encargado_correo: string | null; encargado_telefono: string | null }) | null
}
export const COLUMNAS_DOCUMENTO = 'id, paciente_id, nombre, estado, version, contenido_version, numero, token, pdf_path, enviado_en, vigencia_dias, aceptado_en, aceptado_archivo, correo_enviado_en, pacientes(nombre, nacimiento, correo, telefono, encargado_nombre, encargado_correo, encargado_telefono)'

const mensajeDe = (e: unknown) => (e instanceof ErrorEnvio ? e.message : 'Algo salió mal. Revise su internet e intente de nuevo.')
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const TIPOS_FIRMADO: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

/** El PDF que ya recibió el paciente (el guardado al enviar, no uno nuevo), dentro de la pantalla; en celular, un botón. */
export function PdfEnviado({ ruta }: { ruta: string }) {
  const [url, setUrl] = useState<string | null | 'error'>(null)
  useEffect(() => {
    supabase.storage.from('clinica-archivos').createSignedUrl(ruta, 3600).then(({ data, error }) => setUrl(error || !data ? 'error' : data.signedUrl))
  }, [ruta])
  return (
    <div className={`${tarjeta} overflow-hidden`}>
      {url === 'error' ? <p role="alert" className="m-4 rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos abrir el documento enviado. Recargue la página e intente de nuevo.</p>
        : !url ? <p className="p-6 text-secundario">Abriendo el documento…</p> : (
          <>
            <iframe title="Documento enviado" src={url} className="h-[calc(100dvh-200px)] min-h-[560px] w-full border-0 block max-lg:hidden" />
            <div className="flex flex-col items-start gap-3 p-5 lg:hidden">
              <p className="text-secundario">Este es el documento que recibió el paciente.</p>
              <a href={url} target="_blank" rel="noreferrer" className={botonPrincipal}>Ver PDF</a>
            </div>
          </>
        )}
    </div>
  )
}

/**
 * Panel de envío (Documento): correo, WhatsApp y descarga; y, ya enviado, el seguimiento (aceptado o rechazado).
 * Enviar por cualquiera de los dos caminos deja el plan "enviado" (se bloquea y recibe número y enlace); el correo y WhatsApp se pueden repetir.
 */
export function PanelEnvio({ plan, onCambio, anexos, pdfLocal, bloqueo, datos, esperando = false, alDescargar }: {
  /** Justo antes de descargar la vista local: devuelve false si el plan cambió en otra ventana (entonces no se descarga el documento viejo). */
  alDescargar?: () => Promise<boolean>
  plan: PlanDocumento
  onCambio: (cambios: Partial<PlanDocumento>) => void
  /** Anexos elegidos en la vista previa (solo antes de enviar). */
  anexos?: DatosPresupuesto['anexos'] | null
  /** Dirección del PDF armado en la vista previa, para descargarlo antes de enviar. */
  pdfLocal?: string | null
  /** Si trae texto, el envío por correo y WhatsApp queda apagado y se muestra este motivo (p. ej. un anexo que aún dice borrador). */
  bloqueo?: string | null
  /** Los datos del plan, para la vista del correo. Sin ellos no se muestra la vista (el correo sale igual: lo arma la función). */
  datos?: DatosPresupuesto | null
  /** La vista previa todavía no es la de los datos de hoy, o queda un cambio por guardar: no se envía ni se descarga hasta que lo sea (vigente.ts). */
  esperando?: boolean
}) {
  const { clinicaId, clinicaNombre, userId, rol } = usePerfil()
  const [ocupado, setOcupado] = useState(false)
  const [refresco, setRefresco] = useState(0) // sube cuando hay un evento nuevo que el historial debe leer
  // La plantilla del correo es de la clínica (Preferencias); la función la lee de la base al mandar. Aquí solo se lee para mostrarle a la persona qué va a recibir el paciente.
  const [nota, setNota] = useState('')
  const [plantilla, setPlantilla] = useState<{ correo_asunto: string | null; correo_cuerpo: string | null } | null>(null)
  useEffect(() => {
    supabase.from('clinicas').select('correo_asunto, correo_cuerpo').eq('id', clinicaId).single().then(({ data }) => setPlantilla((data as typeof plantilla) ?? { correo_asunto: null, correo_cuerpo: null }))
  }, [clinicaId])
  if (!plan.pacientes) return null

  const dest = destinatario(plan.pacientes)
  const deEncargado = !!plan.pacientes.encargado_nombre?.trim()
  const visible = estadoVisible(plan)
  const sinCorreo = motivoSinCorreo(dest, deEncargado)
  const sinWhatsapp = motivoSinWhatsapp(dest, deEncargado)
  const aprobado = plan.estado === 'aprobado'
  const vigente = plan.estado === 'enviado' && visible === 'enviado'
  const enlace = plan.token ? `${URL_PUBLICA}/p/${plan.token}` : null
  // Lo que recibirá el paciente: la misma plantilla y las mismas cuentas que usa la función. Antes de enviar todavía no hay número ni enlace: se muestran como quedarán.
  const correoVista = datos && plantilla ? armarCorreoDelPaciente({
    asuntoPlantilla: plantilla.correo_asunto, cuerpoPlantilla: plantilla.correo_cuerpo, conPrecios: montosVisibles(reporteDe(datos).opciones).total, nota,
    valores: valoresDelCorreo({ ...datosDelCorreo(datos, { destinatario: dest.nombre, enviadoEn: plan.enviado_en ? new Date(plan.enviado_en) : new Date(), vigenciaDias: plan.vigencia_dias, enlace: enlace ?? `${URL_PUBLICA}/p/…` }), numero: plan.numero ?? datos.plan.numero ?? '(se asigna al enviar)' }),
  }) : null
  const hrefWhatsapp = enlace && dest.telefono && !sinWhatsapp && !bloqueo ? enlaceWhatsapp(dest.telefono, mensajeWhatsapp({ destinatario: dest.nombre, paciente: plan.pacientes.nombre, clinica: clinicaNombre, enlace })) : null

  async function correr(trabajo: () => Promise<void>) {
    setOcupado(true)
    try { await trabajo() } catch (e) { avisar(mensajeDe(e), true) } finally { setOcupado(false) }
  }
  /** Deja el plan enviado (si aún está aprobado) y devuelve el plan ya enviado. */
  async function asegurarEnviado(): Promise<PlanDocumento> {
    if (!aprobado) return plan
    if (!anexos || esperando) throw new ErrorEnvio('Espere a que termine de actualizarse el documento.')
    const e = await formalizarEnvio(plan, clinicaId)
    onCambio(e)
    return { ...plan, ...e }
  }
  /** Anota en el historial que se abrió WhatsApp (la base solo lo admite en un plan ya enviado). Si falla, el envío sigue. */
  const anotarWhatsapp = (planId: string) => {
    supabase.from('plan_eventos').insert({ clinica_id: clinicaId, plan_id: planId, tipo: 'envio_whatsapp', usuario_id: userId }).then(({ error }) => {
      if (error) console.error('[envio] no se anotó el WhatsApp en el historial:', error.code)
      else setRefresco((n) => n + 1)
    })
  }
  const correo = () => correr(async () => {
    const p = await asegurarEnviado()
    // El asunto sin editar lleva el número, que recién se reservó al enviar.
    try { await mandarCorreo(p.id, nota) } catch (e) { throw new ErrorEnvio(aprobado ? `El presupuesto quedó enviado, pero el correo no salió: ${mensajeDe(e)}` : mensajeDe(e)) }
    onCambio({ correo_enviado_en: new Date().toISOString() })
    setRefresco((n) => n + 1) // la función anotó el envío en el historial
    avisar('Correo enviado')
  })
  const whatsapp = () => correr(async () => {
    const p = await asegurarEnviado()
    const url = enlaceWhatsapp(dest.telefono!, mensajeWhatsapp({ destinatario: dest.nombre, paciente: plan.pacientes!.nombre, clinica: clinicaNombre, enlace: `${URL_PUBLICA}/p/${p.token}` }))
    anotarWhatsapp(p.id)
    // Tras armar el PDF el navegador puede bloquear la ventana nueva; entonces el botón ya es un enlace directo (el plan quedó enviado).
    if (!window.open(url, '_blank', 'noopener')) avisar('Presupuesto enviado. Toque "Enviar por WhatsApp" para abrirlo.')
  })
  const descargar = () => correr(async () => {
    if (!plan.pdf_path) return
    const { data, error } = await supabase.storage.from('clinica-archivos').createSignedUrl(plan.pdf_path, 60, { download: `Presupuesto ${plan.numero ?? ''}.pdf`.replace(' .pdf', '.pdf') })
    if (error || !data) throw new ErrorEnvio('No se pudo descargar el documento. Revise su internet e intente de nuevo.')
    window.location.assign(data.signedUrl)
  })

  return (
    <aside aria-label="Envío" className={`${tarjeta} flex flex-col gap-4 p-5 sm:p-6`}>
      <div>
        <h2 className="text-lg font-semibold">Enviar a {dest.nombre}</h2>
        {deEncargado && <p className="text-sm text-secundario">Encargado de {plan.pacientes.nombre}</p>}
        {dest.correo?.trim() && <p className="text-sm text-secundario">Correo: {dest.correo.trim()}</p>}
        {dest.telefono?.trim() && <p className="text-sm text-secundario">WhatsApp: {dest.telefono.trim()}</p>}
      </div>

      {plan.estado === 'borrador' || plan.estado === 'por_aprobar' ? (
        <p className="text-secundario">El doctor tiene que aprobar el plan antes de enviarlo.</p>
      ) : (
        <>
          {plan.enviado_en && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-secundario">
              <Chip tono={ESTADOS[visible].tono}>{ESTADOS[visible].texto}</Chip>
              <span>{plan.numero && `N.º ${plan.numero} · `}enviado el {formatearFecha(new Date(plan.enviado_en))} · vence el {formatearFecha(validoHasta(plan.enviado_en, plan.vigencia_dias))}</span>
            </p>
          )}

          {(aprobado || vigente) ? (
            <>
              {direccionLocal(URL_PUBLICA) && (
                <p role="alert" className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">{plan.token ? 'El enlace ya está armado con una dirección local que el paciente no puede abrir.' : 'El enlace se armará con una dirección local que el paciente no puede abrir.'} Envíe desde la dirección pública de la clínica.</p>
              )}
              <label className="flex flex-col gap-1.5"><span className="text-sm text-secundario">Nota personal para este paciente (opcional)</span>
                <textarea className="min-h-20 w-full rounded-[10px] border border-campo bg-superficie px-3 py-2.5 leading-relaxed outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" value={nota} maxLength={MAX_NOTA} onChange={(e) => setNota(e.target.value)} />
                <span className="num text-sm text-secundario">Sale como un párrafo al inicio del correo. {nota.length} de {MAX_NOTA} letras.</span></label>
              {correoVista && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm text-secundario">Correo que recibirá el paciente</span>
                  <div className="rounded-[10px] border border-linea bg-superficie px-3 py-2.5 text-sm">
                    <p className="font-semibold">{correoVista.asunto}</p>
                    <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-line break-words leading-relaxed">{correoVista.texto}</p>
                  </div>
                  <span className="text-sm text-secundario">El texto sale de la plantilla de la clínica. {rol === 'doctor' ? <a href="#/preferencias" className="underline">Cambiar la plantilla en Preferencias</a> : 'Para cambiarlo, pídaselo al doctor.'}</span>
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <button type="button" className={`${botonPrincipal} h-12`} disabled={ocupado || esperando || !!bloqueo || !!sinCorreo} onClick={correo}>
                  {ocupado ? 'Enviando…' : plan.correo_enviado_en ? 'Reenviar correo' : 'Enviar por correo'}
                </button>
                {sinCorreo && <p className="text-sm text-secundario">{sinCorreo}.</p>}
                {plan.correo_enviado_en && <p className="text-sm text-secundario">Correo enviado el {formatearFecha(new Date(plan.correo_enviado_en))}.</p>}
              </div>
              <div className="flex flex-col gap-1.5">
                {hrefWhatsapp ? (
                  <a className={`${botonSecundario} h-12`} href={hrefWhatsapp} target="_blank" rel="noopener noreferrer" onClick={() => anotarWhatsapp(plan.id)}>Enviar por WhatsApp</a>
                ) : (
                  <button type="button" className={`${botonSecundario} h-12`} disabled={ocupado || esperando || !!bloqueo || !!sinWhatsapp} onClick={whatsapp}>Enviar por WhatsApp</button>
                )}
                {sinWhatsapp && <p className="text-sm text-secundario">{sinWhatsapp}.</p>}
              </div>
              {bloqueo && <p className="text-sm text-aviso">{bloqueo}</p>}
              {esperando && <p role="status" className="text-sm text-secundario">Se está actualizando el documento. Cuando termine podrá enviarlo o descargarlo.</p>}
            </>
          ) : plan.estado === 'enviado' && (
            <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">Este presupuesto ya venció y el enlace dejó de abrirse. Para enviarlo de nuevo, cree una versión nueva del plan.</p>
          )}

          {plan.pdf_path ? (
            <button type="button" className={`${botonSecundario} h-12`} disabled={ocupado} onClick={descargar}>Descargar PDF</button>
          ) : pdfLocal ? (
            <a className={`${botonSecundario} h-12`} href={pdfLocal} download={`Presupuesto ${plan.pacientes.nombre}.pdf`}
              onClick={alDescargar ? (e) => { e.preventDefault(); const a = e.currentTarget; void alDescargar().then((vigente) => { if (vigente) { const b = document.createElement('a'); b.href = a.href; b.download = a.download; b.click() } }) } : undefined}>Descargar PDF</a>
          ) : esperando && <button type="button" className={`${botonSecundario} h-12`} disabled>Descargar PDF</button>}
          {aprobado && <p className="text-sm text-secundario">Al enviar, el plan queda bloqueado: para cambiarlo después se crea una versión nueva.</p>}
        </>
      )}

      {plan.enviado_en && <Seguimiento plan={plan} onCambio={onCambio} refresco={refresco} />}
    </aside>
  )
}

const TEXTO_RESPUESTA: Record<Respuesta, string> = { acepta: 'El paciente dice que acepta', dudas: 'El paciente tiene dudas', agendar: 'El paciente quiere agendar' }

/** Después del envío: se marca a mano si el paciente aceptó (con la fecha y, si hay, la foto o el PDF firmado) o rechazó. */
function Seguimiento({ plan, onCambio, refresco }: { plan: PlanDocumento; onCambio: (cambios: Partial<PlanDocumento>) => void; refresco: number }) {
  const { clinicaId, rol } = usePerfil()
  const [eventos, setEventos] = useState<Evento[]>([])
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [abierto, setAbierto] = useState(false)
  const [fecha, setFecha] = useState(hoy)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [firmado, setFirmado] = useState<string | null>(null)

  // El historial del plan; se vuelve a leer cuando cambia el estado o la pantalla anota algo nuevo.
  useEffect(() => {
    let vigente = true
    supabase.from('plan_eventos').select('tipo, creado_en, detalle, usuario_id').eq('plan_id', plan.id).order('creado_en', { ascending: false }).then(async ({ data }) => {
      if (!vigente || !data) return // sin historial no se rompe el seguimiento
      setEventos(data as Evento[])
      const ids = [...new Set(data.filter((e) => e.tipo === 'estado_corregido' && e.usuario_id).map((e) => e.usuario_id as string))]
      if (!ids.length) return
      const { data: m } = await supabase.from('miembros').select('user_id, nombre').in('user_id', ids).eq('clinica_id', clinicaId)
      if (vigente && m) setNombres(Object.fromEntries(m.filter((x) => x.nombre).map((x) => [x.user_id as string, x.nombre as string])))
    })
    return () => { vigente = false }
  }, [plan.id, plan.estado, refresco, clinicaId])
  // Cada respuesta del paciente queda a la vista (no solo la última): un "Acepto" seguido de "Tengo dudas" sigue siendo un sí con preguntas.
  const respuestas = plan.estado === 'enviado' ? respuestasVigentes(eventos) : {}
  const historial = armarHistorial(eventos, nombres)

  async function volverAEnviado() {
    if (!window.confirm('¿Volver este plan a Enviado? Se quitan la fecha y el documento de aceptación.')) return
    setOcupado(true)
    const { data, error: e } = await supabase.from('planes').update({ estado: 'enviado' }).eq('id', plan.id).in('estado', ['aceptado', 'rechazado']).select('estado, aceptado_en, aceptado_archivo').maybeSingle()
    setOcupado(false)
    if (e || !data) return avisar('No se pudo guardar. Recargue la página e intente de nuevo.', true)
    onCambio(data as Partial<PlanDocumento>)
    setFirmado(null)
    avisar('Guardado')
  }

  async function abrirFirmado() {
    if (!plan.aceptado_archivo) return
    const { data } = await supabase.storage.from('clinica-archivos').createSignedUrl(plan.aceptado_archivo, 60)
    if (data) setFirmado(data.signedUrl)
    else avisar('No se pudo abrir el documento firmado.', true)
  }

  async function aceptar() {
    setError('')
    if (!fecha || fecha > hoy()) return setError('Elija la fecha en que aceptó (no puede ser futura).')
    if (archivo && !TIPOS_FIRMADO[archivo.type]) return setError('El documento firmado debe ser una foto (PNG, JPG, WEBP) o un PDF.')
    if (archivo && archivo.size > 10 * 1024 * 1024) return setError('El archivo pesa más de 10 MB.')
    setOcupado(true)
    try {
      let ruta: string | null = null
      if (archivo) {
        ruta = `${clinicaId}/aceptados/${plan.id}/${crypto.randomUUID()}.${TIPOS_FIRMADO[archivo.type]}`
        const { error: e } = await supabase.storage.from('clinica-archivos').upload(ruta, archivo, { contentType: archivo.type })
        if (e) return setError('No se pudo subir el archivo. Revise su internet e intente de nuevo.')
      }
      const aceptado_en = new Date(`${fecha}T12:00:00`).toISOString()
      const { data, error: e } = await supabase.from('planes').update({ estado: 'aceptado', aceptado_en, aceptado_archivo: ruta }).eq('id', plan.id).eq('estado', 'enviado').select('estado, aceptado_en, aceptado_archivo').maybeSingle()
      if (e || !data) return setError('No se pudo guardar. Recargue la página e intente de nuevo.')
      onCambio(data as Partial<PlanDocumento>)
      setAbierto(false)
      avisar('Guardado')
    } finally { setOcupado(false) }
  }

  async function rechazar() {
    if (!window.confirm('¿Marcar este presupuesto como rechazado?')) return
    setOcupado(true)
    const { data, error: e } = await supabase.from('planes').update({ estado: 'rechazado' }).eq('id', plan.id).eq('estado', 'enviado').select('estado').maybeSingle()
    setOcupado(false)
    if (e || !data) return avisar('No se pudo guardar. Recargue la página e intente de nuevo.', true)
    onCambio({ estado: 'rechazado' })
    avisar('Guardado')
  }

  return (
    <div className="flex flex-col gap-3 border-t border-linea pt-4" aria-label="Seguimiento">
      <h3 className="font-semibold">Seguimiento</h3>
      {plan.estado === 'aceptado' ? (
        <>
          <p className="flex flex-wrap items-center gap-2"><Chip tono="exito">Aceptado</Chip><span className="text-sm text-secundario">{plan.aceptado_en && `el ${formatearFecha(new Date(plan.aceptado_en))}`}</span></p>
          {plan.aceptado_archivo && (firmado
            ? <a className="underline" href={firmado} target="_blank" rel="noreferrer">Abrir el documento firmado</a>
            : <button type="button" className={botonSecundario} onClick={abrirFirmado}>Ver documento firmado</button>)}
        </>
      ) : plan.estado === 'rechazado' ? (
        <p><Chip tono="alerta">Rechazado</Chip></p>
      ) : !abierto ? (
        <div className="flex flex-col gap-3">
          {(Object.keys(TEXTO_RESPUESTA) as Respuesta[]).filter((r) => respuestas[r]).map((r) => (
            <p key={r} className="flex flex-wrap items-center gap-2"><Chip tono="aviso">{TEXTO_RESPUESTA[r]}</Chip><span className="text-sm text-secundario">el {formatearFecha(new Date(respuestas[r]!))}</span></p>
          ))}
          <div className="flex flex-wrap gap-2">
          <button type="button" className={botonSecundario} disabled={ocupado} onClick={() => setAbierto(true)}>Marcar como aceptado</button>
          <button type="button" className={botonSecundario} disabled={ocupado} onClick={rechazar}>Marcar como rechazado</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5"><span className="text-sm text-secundario">Fecha en que aceptó</span>
            <input type="date" className="h-11 w-full rounded-[10px] border border-campo bg-superficie px-3 outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5"><span className="text-sm text-secundario">Foto o PDF del documento firmado (opcional)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} /></label>
          {error && <p role="alert" className="text-sm text-alerta">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className={botonPrincipal} disabled={ocupado} onClick={aceptar}>{ocupado ? 'Guardando…' : 'Confirmar aceptado'}</button>
            <button type="button" className={botonSecundario} disabled={ocupado} onClick={() => { setAbierto(false); setError('') }}>Cancelar</button>
          </div>
        </div>
      )}
      {rol === 'doctor' && (plan.estado === 'aceptado' || plan.estado === 'rechazado') && (
        <div><button type="button" className={botonSecundario} disabled={ocupado} onClick={volverAEnviado}>Volver a Enviado</button></div>
      )}
      {historial.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-sm font-semibold">Historial</h4>
          <ul className="flex flex-col gap-1 text-sm text-secundario">
            {historial.map((h, i) => <li key={i}>{h.texto} · {formatearFecha(new Date(h.fecha))}</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}
