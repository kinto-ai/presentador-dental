import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { estadoVisible } from '../../lib/enviar'
import { botonPrincipal, Chip, tarjeta } from '../../ui'
import { ESTADOS, type EstadoPlan } from '../plan/tipos'
import { UsarPlantilla } from '../plantillas/UsarPlantilla'

type Fila = { id: string; nombre: string; estado: EstadoPlan; version: number; enviado_en: string | null; vigencia_dias: number }

/** Planes del paciente. «Nuevo plan» abre el asistente con este paciente ya elegido. */
export function Planes({ pacienteId, archivado = false }: { pacienteId: string; archivado?: boolean }) {
  const [planes, setPlanes] = useState<Fila[] | null | 'error'>(null)

  useEffect(() => {
    supabase.from('planes').select('id, nombre, estado, version, enviado_en, vigencia_dias').eq('paciente_id', pacienteId).is('borrado_en', null).order('creado_en', { ascending: false })
      .then(({ data, error }) => setPlanes(error ? 'error' : (data as Fila[])))
  }, [pacienteId])

  return (
    <section className={`${tarjeta} flex flex-col gap-4 p-5 sm:p-6`} aria-label="Planes de tratamiento">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Planes de tratamiento</h2>
        {!archivado && ( // a un paciente archivado no se le crean planes (la base también lo rechaza)
          <div className="flex flex-wrap items-center gap-2">
            <UsarPlantilla pacienteId={pacienteId} />
            <a className={botonPrincipal} href={`#/planes/nuevo/${pacienteId}`}>Nuevo plan</a>
          </div>
        )}
      </div>
      {planes === 'error' ? (
        <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">No pudimos cargar los planes. Revise su internet e intente de nuevo.</p>
      ) : Array.isArray(planes) && planes.length === 0 ? (
        <p className="text-secundario">Este paciente todavía no tiene planes.</p>
      ) : Array.isArray(planes) && (
        <ul className="divide-y divide-linea">
          {planes.map((p) => (
            <li key={p.id}>
              <a href={`#/planes/${p.id}/${p.estado === 'borrador' ? 'diagnostico' : 'plan'}`} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0 truncate">{p.nombre}{p.version > 1 && <span className="text-secundario"> · versión {p.version}</span>}</span>
                <Chip tono={ESTADOS[estadoVisible(p)].tono}>{ESTADOS[estadoVisible(p)].texto}</Chip>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
