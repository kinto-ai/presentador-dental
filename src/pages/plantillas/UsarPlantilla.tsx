import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { filasDePlantilla, type ContenidoPlantilla } from '../../lib/plantillas'
import { avisar, avisarError, campo } from '../../ui'
import type { Tratamiento } from '../catalogo/tipos'

type Fila = { id: string; nombre: string; contenido: ContenidoPlantilla }

/** "Usar plantilla" en la ficha de un paciente: crea un plan nuevo con las etapas e ítems de la plantilla y los precios de hoy del catálogo. */
export function UsarPlantilla({ pacienteId }: { pacienteId: string }) {
  const { clinicaId } = usePerfil()
  const [plantillas, setPlantillas] = useState<Fila[]>([])
  const [creando, setCreando] = useState(false)

  useEffect(() => {
    supabase.from('plantillas').select('id, nombre, contenido').is('borrado_en', null).order('nombre').then(({ data }) => setPlantillas((data as Fila[] | null) ?? []))
  }, [])

  async function usar(id: string) {
    const p = plantillas.find((x) => x.id === id)
    if (!p) return
    setCreando(true)
    const [{ data: trats, error: errT }, { data: cl, error: errC }] = await Promise.all([
      supabase.from('tratamientos').select('id, nombre, unidad, precio, dibujo').is('borrado_en', null),
      supabase.from('clinicas').select('prima_cuotas_pct, meses_cuotas').eq('id', clinicaId).single(),
    ])
    if (errT || errC) { setCreando(false); return avisarError() }
    const filas = filasDePlantilla(p.contenido, trats as Pick<Tratamiento, 'id' | 'nombre' | 'unidad' | 'precio' | 'dibujo'>[], { primaPct: cl.prima_cuotas_pct, meses: cl.meses_cuotas })
    const d = filas.descuento
    const plan = await supabase.from('planes').insert({
      clinica_id: clinicaId, paciente_id: pacienteId, nombre: p.nombre,
      descuento_nombre: d?.nombre ?? null, descuento_tipo: d?.tipo ?? null, descuento_valor: d?.valor ?? null,
    }).select('id').single()
    if (plan.error) { setCreando(false); return avisarError() }
    let falla = false
    if (filas.etapas.length > 0) {
      const e = await supabase.from('etapas').insert(filas.etapas.map((x) => ({
        clinica_id: clinicaId, plan_id: plan.data.id, orden: x.orden, nombre: x.nombre, descripcion: x.descripcion,
        descuento_nombre: x.descuento?.nombre ?? null, descuento_tipo: x.descuento?.tipo ?? null, descuento_valor: x.descuento?.valor ?? null,
      }))).select('id, orden')
      if (e.error) falla = true
      else {
        const porOrden = new Map((e.data as { id: string; orden: number }[]).map((x) => [x.orden, x.id]))
        const items = filas.etapas.flatMap((x) => x.items.map((i) => ({ ...i, clinica_id: clinicaId, etapa_id: porOrden.get(x.orden) })))
        if (items.length > 0 && (await supabase.from('items').insert(items)).error) falla = true
      }
    }
    if (falla) {
      // No se abre un plan a medias: se quita el que quedó a medio crear (borrado suave) y se avisa; la asistente puede reintentar.
      await supabase.from('planes').update({ borrado_en: new Date().toISOString() }).eq('id', plan.data.id)
      setCreando(false)
      return avisarError()
    }
    setCreando(false)
    if (filas.omitidos > 0) avisar(`${filas.omitidos} tratamiento${filas.omitidos === 1 ? '' : 's'} de la plantilla ya no está${filas.omitidos === 1 ? '' : 'n'} en Tratamientos y se omitió${filas.omitidos === 1 ? '' : 'eron'}.`, true)
    window.location.hash = `#/planes/${plan.data.id}/plan`
  }

  if (plantillas.length === 0) return null
  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">Usar plantilla</span>
      <select className={`${campo} h-10 w-auto rounded-full`} value="" disabled={creando} onChange={(e) => usar(e.target.value)}>
        <option value="">{creando ? 'Creando…' : 'Usar plantilla…'}</option>
        {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      </select>
    </label>
  )
}
