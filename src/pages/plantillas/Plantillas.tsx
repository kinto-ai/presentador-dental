import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import type { ContenidoPlantilla } from '../../lib/plantillas'
import { CampoGuardado, tarjeta } from '../../ui'

type Fila = { id: string; nombre: string; contenido: ContenidoPlantilla }

/** Pestaña "Plantillas" del catálogo: renombrar y quitar. Las plantillas se crean desde un plan ("Guardar como plantilla") y se usan desde la ficha del paciente. */
export function Plantillas() {
  const [filas, setFilas] = useState<Fila[] | null | 'error'>(null)
  useEffect(() => {
    supabase.from('plantillas').select('id, nombre, contenido').is('borrado_en', null).order('nombre').then(({ data, error }) => setFilas(error ? 'error' : (data as Fila[])))
  }, [])

  if (filas === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar las plantillas. Revise su internet e intente de nuevo.</p>
  if (!filas) return null
  if (filas.length === 0) return <p className="text-secundario">Todavía no hay plantillas. Arme un plan y use "Guardar como plantilla" en su resumen.</p>

  async function quitar(f: Fila) {
    if (!window.confirm(`¿Quitar la plantilla "${f.nombre}"? Los planes que ya se crearon con ella no cambian.`)) return
    if (await guardar('plantillas', f.id, { borrado_en: new Date().toISOString() })) setFilas((l) => (l as Fila[]).filter((x) => x.id !== f.id))
  }

  return (
    <ul className="flex flex-col gap-4">
      {filas.map((f) => {
        const etapas = f.contenido.etapas.length
        const tratamientos = f.contenido.etapas.reduce((n, e) => n + e.items.length, 0)
        return (
          <li key={f.id} className={`${tarjeta} flex flex-wrap items-end gap-x-6 gap-y-3 p-4 sm:p-5`}>
            <div className="min-w-56 flex-1">
              <CampoGuardado etiqueta="Nombre de la plantilla" requerido valor={f.nombre}
                onGuardar={async (v) => {
                  const r = await guardar('plantillas', f.id, { nombre: v })
                  if (r) setFilas((l) => (l as Fila[]).map((x) => (x.id === f.id ? { ...x, nombre: v ?? x.nombre } : x)))
                  return !!r
                }} />
            </div>
            <p className="text-sm text-secundario">{etapas} etapa{etapas === 1 ? '' : 's'} · {tratamientos} tratamiento{tratamientos === 1 ? '' : 's'}</p>
            <button type="button" className="h-10 text-sm text-secundario underline" onClick={() => quitar(f)}>Quitar</button>
          </li>
        )
      })}
    </ul>
  )
}
