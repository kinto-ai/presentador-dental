import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { usePerfil } from '../../sesion'
import { avisar, avisarError, tarjeta } from '../../ui'
import { PESTANAS } from '../../lib/pestanas'
import { porGrupo, type Hallazgo, type Tratamiento } from './tipos'

type Sugerencia = { id: string; hallazgo_id: string; tratamiento_id: string }

export function Hallazgos() {
  const { clinicaId } = usePerfil()
  const [hallazgos, setHallazgos] = useState<Hallazgo[] | null | 'error'>(null)
  const [tratamientos, setTratamientos] = useState<Pick<Tratamiento, 'id' | 'nombre'>[]>([])
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([])

  useEffect(() => {
    Promise.all([
      supabase.from('hallazgos').select('id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana').is('borrado_en', null),
      supabase.from('tratamientos').select('id, nombre').is('borrado_en', null).order('nombre'),
      supabase.from('hallazgo_tratamiento').select('id, hallazgo_id, tratamiento_id').is('borrado_en', null),
    ]).then(([h, t, s]) => {
      if (h.error || t.error || s.error) return setHallazgos('error')
      setTratamientos(t.data as Pick<Tratamiento, 'id' | 'nombre'>[])
      setSugerencias(s.data as Sugerencia[])
      setHallazgos(h.data as Hallazgo[])
    })
  }, [])

  if (hallazgos === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los hallazgos. Revise su internet e intente de nuevo.</p>
  if (!hallazgos) return null

  const nombreDe = new Map(tratamientos.map((t) => [t.id, t.nombre]))

  async function quitar(s: Sugerencia) {
    const ok = await guardar('hallazgo_tratamiento', s.id, { borrado_en: new Date().toISOString() })
    if (ok) setSugerencias((l) => l.filter((x) => x.id !== s.id))
  }

  async function agregar(hallazgoId: string, tratamientoId: string) {
    // Si esa sugerencia existió y se quitó, se revive la misma fila (hay una sola por pareja).
    const { data, error } = await supabase.from('hallazgo_tratamiento')
      .upsert({ clinica_id: clinicaId, hallazgo_id: hallazgoId, tratamiento_id: tratamientoId, borrado_en: null }, { onConflict: 'hallazgo_id,tratamiento_id' })
      .select('id, hallazgo_id, tratamiento_id').single()
    if (error) return avisarError()
    avisar('Guardado')
    setSugerencias((l) => [...l.filter((x) => x.id !== data.id), data as Sugerencia])
  }

  return (
    <div className="flex flex-col gap-10">
      <p className="-mb-4 text-sm text-secundario">El texto que lee el paciente sobre cada diagnóstico se cambia en <a href="#/descripciones" className="font-medium text-texto underline">Editar descripciones</a>.</p>
      {porGrupo(hallazgos).map(([grupo, items]) => (
        <section key={grupo}>
          <h2 className="mb-3 text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">{grupo}</h2>
          <ul className={`${tarjeta} divide-y divide-linea`}>
            {items.map((h) => {
              const suyas = sugerencias.filter((s) => s.hallazgo_id === h.id && nombreDe.has(s.tratamiento_id)) // uno archivado no se muestra (volvería sin nombre); reaparece al reactivarlo
              const libres = tratamientos.filter((t) => !suyas.some((s) => s.tratamiento_id === t.id))
              return (
                <li key={h.id}>
                  <details>
                    <summary className="flex cursor-pointer items-center justify-between gap-4 p-4 sm:px-6">
                      <span className="font-medium">{h.nombre}</span>
                      <span className="shrink-0 text-sm text-secundario">{suyas.length === 0 ? 'Sin sugerencias' : suyas.length === 1 ? '1 sugerido' : `${suyas.length} sugeridos`}</span>
                    </summary>
                    <div className="flex flex-col gap-6 px-4 pb-5 sm:px-6">
                      <div>
                        <p className="mb-2 text-sm text-secundario">Tratamientos sugeridos</p>
                        <ul className="flex flex-wrap gap-2">
                          {suyas.map((s) => (
                            <li key={s.id} className="inline-flex items-center gap-1 rounded-full bg-black/5 py-1 pr-1 pl-3 text-sm">
                              {nombreDe.get(s.tratamiento_id)}
                              <button aria-label={`Quitar ${nombreDe.get(s.tratamiento_id)}`} onClick={() => quitar(s)} className="grid size-6 place-items-center rounded-full text-secundario hover:bg-black/10">×</button>
                            </li>
                          ))}
                        </ul>
                        <select aria-label={`Agregar un tratamiento sugerido a ${h.nombre}`} value="" className="mt-3 h-11 w-full rounded-[12px] border border-campo bg-superficie px-3 sm:w-80"
                          onChange={(e) => e.target.value && agregar(h.id, e.target.value)}>
                          <option value="">Agregar un tratamiento…</option>
                          {libres.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                        </select>
                      </div>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-sm text-secundario">Pestaña del diagnóstico donde aparece{!h.pestana ? ' (hoy sin clasificar: se ve en Otro)' : ''}</span>
                        <select value={h.pestana ?? 'otro'} className="h-11 w-full rounded-[12px] border border-campo bg-superficie px-3 sm:w-80"
                          onChange={async (e) => {
                            const v = e.target.value
                            const nueva = await guardar<Hallazgo>('hallazgos', h.id, { pestana: v })
                            if (nueva) setHallazgos((fs) => (fs as Hallazgo[]).map((f) => (f.id === h.id ? { ...f, pestana: v } : f)))
                          }}>
                          {PESTANAS.map((p) => <option key={p.id} value={p.id}>{p.texto}</option>)}
                        </select>
                      </label>
                    </div>
                  </details>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
