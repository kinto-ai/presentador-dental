import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { formatearMonto, formatearFecha, rangoTexto } from '../../lib/montos'
import { calcularPlan } from '../../lib/totales'
import type { Alerta } from '../../lib/tarifaMinima'
import { avisar, avisarError, botonPrincipal, botonSecundario, Chip, tarjeta } from '../../ui'
import { textoVolvioABorrador, type EstadoPrevio } from '../../lib/volvioABorrador'
import { COLUMNAS_ITEM, descuentoDe, etapaParaCalculo, itemParaCalculo, type EtapaFila, type ItemFila } from './tipos'

export type EstadoAprobacion = { id: string; estado: string; aprobado_por: string | null; aprobado_en: string | null; confirmo_bajo_minimo: boolean; contenido_version: number }

/**
 * Qué se puede hacer con el plan según su estado y quién lo mira. La base es la que manda (migración 0010): aquí solo se ofrecen los botones que valen.
 * Con precios bajo la tarifa mínima del Colegio, el doctor tiene que marcar "Confirmo..." antes de aprobar (regla provisional: el Dr. decide la final).
 */
export function PanelAprobacion({ plan, esDoctor, alertas, hayItems, volvioABorrador, onCambio, onDesactualizado }: {
  plan: EstadoAprobacion
  esDoctor: boolean
  alertas: Alerta[]
  hayItems: boolean
  /** El estado que tenía el plan antes de volver a borrador por una edición (null = no volvió en esta sesión). */
  volvioABorrador: EstadoPrevio | null
  onCambio: (cambios: Partial<EstadoAprobacion>) => void
  /** El plan cambió desde que el doctor lo abrió: la pantalla lo vuelve a leer y avisa. */
  onDesactualizado: () => void
}) {
  const [quien, setQuien] = useState<string | null>(null)
  useEffect(() => {
    if (!plan.aprobado_por) return setQuien(null)
    supabase.from('miembros').select('nombre').eq('user_id', plan.aprobado_por).is('borrado_en', null).maybeSingle().then(({ data }) => setQuien((data as { nombre: string | null } | null)?.nombre ?? null))
  }, [plan.aprobado_por])

  async function pasarA(estado: string) {
    if (estado === 'aprobado') {
      // Se aprueba la versión que el doctor tiene en pantalla: si alguien cambió el plan en el medio, no vuelve fila y se vuelve a revisar.
      const { data, error } = await supabase.from('planes').update({ estado }).eq('id', plan.id).eq('contenido_version', plan.contenido_version)
        .select('id, estado, aprobado_por, aprobado_en, confirmo_bajo_minimo, contenido_version').maybeSingle()
      if (error) return avisarError()
      if (!data) return onDesactualizado()
      avisar('Guardado')
      const r = data as EstadoAprobacion
      return onCambio({ estado: r.estado, aprobado_por: r.aprobado_por, aprobado_en: r.aprobado_en, confirmo_bajo_minimo: r.confirmo_bajo_minimo, contenido_version: r.contenido_version })
    }
    const r = await guardar<EstadoAprobacion>('planes', plan.id, { estado })
    if (r) onCambio({ estado: r.estado, aprobado_por: r.aprobado_por, aprobado_en: r.aprobado_en, confirmo_bajo_minimo: r.confirmo_bajo_minimo })
  }
  async function confirmar(valor: boolean) {
    const r = await guardar<EstadoAprobacion>('planes', plan.id, { confirmo_bajo_minimo: valor })
    if (r) onCambio({ confirmo_bajo_minimo: r.confirmo_bajo_minimo })
  }

  // Ya enviado: el estado y el aviso de versión nueva los muestra la pantalla del plan; aquí no hay nada que aprobar.
  if (['enviado', 'aceptado', 'rechazado', 'vencido'].includes(plan.estado)) return null
  const hay = alertas.length > 0
  const puedeAprobar = hayItems && (!hay || plan.confirmo_bajo_minimo)
  return (
    <div className="flex flex-col gap-3" aria-label="Aprobación">
      {hay && (
        <div className="rounded-[10px] bg-alerta-fondo px-3.5 py-3 text-sm text-alerta" role="alert">
          {alertas.length === 1 ? 'Un precio queda por debajo' : `${alertas.length} precios quedan por debajo`} de la tarifa mínima del Colegio.{' '}
          {plan.confirmo_bajo_minimo ? 'El doctor lo confirmó.' : esDoctor ? 'Confírmelo para poder aprobar.' : 'El doctor deberá confirmarlo al aprobar.'}
        </div>
      )}
      {volvioABorrador && plan.estado === 'borrador' && (
        <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">{textoVolvioABorrador(volvioABorrador)}</p>
      )}

      {plan.estado === 'aprobado' ? (
        <>
          <p className="flex flex-wrap items-center gap-2"><Chip tono="exito">Aprobado</Chip>
            <span className="text-sm text-secundario">{quien ? `por ${quien}` : 'por el doctor'}{plan.aprobado_en && ` el ${formatearFecha(new Date(plan.aprobado_en))}`}</span></p>
          <p className="text-sm text-secundario">Cualquier cambio en los tratamientos, los precios o los anexos elegidos lo devuelve a borrador. Los anexos se revisan en el paso Documento.</p>
          <button type="button" className={botonSecundario} onClick={() => pasarA('borrador')}>Volver a editar</button>
        </>
      ) : plan.estado === 'por_aprobar' && !esDoctor ? (
        <>
          <p className="text-sm text-secundario">Esperando que el doctor lo apruebe.</p>
          <button type="button" className={botonSecundario} onClick={() => pasarA('borrador')}>Volver a borrador</button>
        </>
      ) : (
        <>
          {esDoctor && hay && (
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-accion" checked={plan.confirmo_bajo_minimo} onChange={(e) => confirmar(e.target.checked)} />
              <span>Confirmo el precio por debajo de la tarifa mínima</span>
            </label>
          )}
          {esDoctor ? (
            <>
              <button type="button" className={`${botonPrincipal} h-12`} disabled={!puedeAprobar} onClick={() => pasarA('aprobado')}>Aprobar plan</button>
              {plan.estado === 'por_aprobar' && <button type="button" className={botonSecundario} onClick={() => pasarA('borrador')}>Devolver a borrador</button>}
            </>
          ) : (
            <button type="button" className={`${botonPrincipal} h-12`} disabled={!hayItems} onClick={() => pasarA('por_aprobar')}>Enviar a aprobación</button>
          )}
          {!hayItems && <p className="text-sm text-secundario">Agregue al menos un tratamiento.</p>}
        </>
      )}
    </div>
  )
}

type FilaPorAprobar = { id: string; nombre: string; descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null; pacientes: { nombre: string } | null }

/** Lista "Por aprobar" del doctor (Inicio): cada plan con su paciente y su total; sirve en celular. */
export function ListaPorAprobar() {
  const [filas, setFilas] = useState<(FilaPorAprobar & { total: string })[] | null | 'error'>(null)
  useEffect(() => {
    (async () => {
      const p = await supabase.from('planes').select('id, nombre, descuento_nombre, descuento_tipo, descuento_valor, pacientes(nombre)').eq('estado', 'por_aprobar').is('borrado_en', null).order('creado_en')
      if (p.error) return setFilas('error')
      const planes = p.data as unknown as FilaPorAprobar[]
      if (planes.length === 0) return setFilas([])
      const ids = planes.map((x) => x.id)
      const [e, i] = await Promise.all([
        supabase.from('etapas').select('id, plan_id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor').in('plan_id', ids).is('borrado_en', null),
        supabase.from('items').select(`${COLUMNAS_ITEM}, etapas!inner(plan_id)`).in('etapas.plan_id', ids).is('borrado_en', null),
      ])
      if (e.error || i.error) return setFilas('error')
      const etapas = e.data as unknown as (EtapaFila & { plan_id: string })[]
      const items = i.data as unknown as ItemFila[]
      setFilas(planes.map((pl) => {
        const mias = etapas.filter((x) => x.plan_id === pl.id)
        const ids = new Set(mias.map((x) => x.id))
        const calculo = calcularPlan(mias.map(etapaParaCalculo), items.filter((x) => ids.has(x.etapa_id)).map(itemParaCalculo), descuentoDe(pl))
        return { ...pl, total: rangoTexto(calculo.neto) }
      }))
    })()
  }, [])

  if (filas === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">No pudimos cargar los planes por aprobar. Revise su internet e intente de nuevo.</p>
  if (!filas) return null
  return (
    <section className={`${tarjeta} p-5 sm:p-6`} aria-label="Por aprobar">
      <h2 className="text-lg font-semibold">Por aprobar</h2>
      {filas.length === 0 ? <p className="mt-2 text-secundario">No hay planes por aprobar.</p> : (
        <ul className="mt-2 divide-y divide-linea">
          {filas.map((f) => (
            <li key={f.id}>
              <a href={`#/planes/${f.id}/plan`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3.5">
                <span className="min-w-0"><span className="block truncate font-medium">{f.pacientes?.nombre ?? 'Paciente'}</span><span className="block truncate text-sm text-secundario">{f.nombre}</span></span>
                <span className="num font-medium">{f.total}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export const textoAlerta = (a: Alerta, unidad: string) =>
  `Por debajo de la tarifa mínima del Colegio: queda en ${formatearMonto(a.precioFinal)}${unidad === 'diente' ? ' por diente' : unidad === 'arcada' ? ' por arcada' : ''} y el mínimo es ${formatearMonto(a.minimo)}.`
