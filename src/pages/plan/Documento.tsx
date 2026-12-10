import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { cargarDatos } from '../../documento/datos'
import type { DatosPresupuesto } from '../../documento/tipos'
import { edadEnAnios } from '../../lib/pacientes'
import { Chip, esIdInvalido, PlanNoExiste, tarjeta } from '../../ui'
import { PasosPlan } from '../../components/PasosPlan'
import { VistaPrevia } from './VistaPrevia'
import { estadoVisible } from '../../lib/enviar'
import { COLUMNAS_DOCUMENTO, PanelEnvio, PdfEnviado, type PlanDocumento } from './Enviar'
import { ESTADOS } from './tipos'

/** Tercer paso: el documento del paciente. Se revisa, se envía (correo o WhatsApp), se descarga y se le da seguimiento. */
export function DocumentoPantalla({ planId }: { planId: string }) {
  const { clinicaId } = usePerfil()
  const [plan, setPlan] = useState<PlanDocumento | null | 'error' | 'no-existe'>(null)
  // Para reenviar un plan ya enviado: el correo lleva el resumen con las cifras del plan. Si no carga, el correo sale sin resumen.
  const [datosEnviado, setDatosEnviado] = useState<DatosPresupuesto | null>(null)
  // Solo un plan enviado y vigente muestra el formulario de correo; aceptados, rechazados y vencidos no lo necesitan.
  const yaEnviadoId = plan && typeof plan === 'object' && plan.pdf_path && estadoVisible(plan) === 'enviado' ? plan.id : null
  useEffect(() => {
    setDatosEnviado(null)
    if (!yaEnviadoId) return
    let vigente = true
    cargarDatos(yaEnviadoId, clinicaId).then((d) => { if (vigente) setDatosEnviado(d) }).catch(() => {})
    return () => { vigente = false }
  }, [yaEnviadoId, clinicaId])

  useEffect(() => {
    setPlan(null)
    supabase.from('planes').select(COLUMNAS_DOCUMENTO).eq('id', planId).is('borrado_en', null).maybeSingle()
      .then(({ data, error }) => setPlan(esIdInvalido(error) ? 'no-existe' : error ? 'error' : data ? (data as unknown as PlanDocumento) : 'no-existe'))
  }, [planId])

  if (plan === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar el plan. Revise su internet e intente de nuevo.</p>
  if (plan === 'no-existe') return <PlanNoExiste />
  if (!plan) return null

  const onCambio = (c: Partial<PlanDocumento>) => setPlan((p) => (p && typeof p === 'object' ? { ...p, ...c } : p))
  const visible = estadoVisible(plan)
  const edad = edadEnAnios(plan.pacientes?.nacimiento ?? null)
  return (
    <>
      <a href={`#/pacientes/${plan.paciente_id}`} className="text-sm text-secundario">← {plan.pacientes?.nombre ?? 'Paciente'}</a>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-4">
        <div className="min-w-0">
          <p className="text-secundario">{plan.pacientes?.nombre}{edad !== null && ` · ${edad} años`}</p>
          <h1 className="text-3xl font-semibold leading-tight">{plan.nombre}</h1>
        </div>
        <Chip tono={ESTADOS[visible].tono}>{ESTADOS[visible].texto}</Chip>
        {plan.version > 1 && <Chip>Versión {plan.version}</Chip>}
        <PasosPlan planId={plan.id} activo="documento" disponibles={['diagnostico', 'plan', 'documento']} />
      </div>
      <div className="mt-8">
        {plan.pdf_path ? (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <PdfEnviado ruta={plan.pdf_path} />
            <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-[calc(var(--alto-encabezado)+16px)]">
              <p role="status" className={`${tarjeta} px-5 py-4 text-sm text-secundario`}>Este plan ya se envió y su documento no cambia. Para cambiarlo, cree una versión nueva en el paso <a href={`#/planes/${plan.id}/plan`} className="font-medium text-texto underline">Plan</a>.</p>
              <PanelEnvio plan={plan} onCambio={onCambio} datos={datosEnviado} />
            </div>
          </div>
        ) : (
          <VistaPrevia planId={plan.id} estado={plan.estado} onGuardado={onCambio} panel={({ anexos, pdfUrl, bloqueo, datos, esperando, alDescargar }) => <PanelEnvio plan={plan} onCambio={onCambio} anexos={anexos} pdfLocal={pdfUrl} bloqueo={bloqueo} datos={datos} esperando={esperando} alDescargar={alDescargar} />} />
        )}
      </div>
    </>
  )
}
