import { useState } from 'react'
import { MENSAJE_NEGATIVO, limpiarMonto, problemaDeMonto } from '../../lib/guardado'
import { nombreParaEtiqueta } from '../../../supabase/functions/_shared/moneda.ts'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo } from '../../ui'
import type { Tratamiento } from './tipos'

const UNIDADES: [Tratamiento['unidad'], string][] = [['unidad', 'Por servicio'], ['diente', 'Por diente'], ['arcada', 'Por arcada'], ['cuotas', 'Total en cuotas']]

/** "Nuevo tratamiento" del catálogo. Lo que crea la clínica es su precio real, por eso nace sin la marca "De ejemplo". */
export function NuevoTratamiento({ grupos, onCreado }: { grupos: string[]; onCreado: (t: Tratamiento) => void }) {
  const { clinicaId } = usePerfil()
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [grupo, setGrupo] = useState('')
  const [unidad, setUnidad] = useState<Tratamiento['unidad']>('unidad')
  const [precio, setPrecio] = useState('')
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [negativo, setNegativo] = useState(false)
  const [guardando, setGuardando] = useState(false)

  async function crear() {
    if (negativo) return setError(problemaDeMonto(precio) ?? MENSAJE_NEGATIVO)
    if (!nombre.trim()) return setError('Escriba el nombre del tratamiento.')
    if (!grupo.trim()) return setError('Escriba el grupo (por ejemplo, Restauraciones).')
    if (!precio) return setError('Escriba el precio.')
    if (Number(precio) > 999_999_999) return setError('Ese precio es demasiado alto.')
    setGuardando(true)
    const { data, error: e } = await supabase.from('tratamientos')
      .insert({ clinica_id: clinicaId, nombre: nombre.trim(), grupo: grupo.trim(), unidad, precio: Number(precio), precio_es_ejemplo: false, texto_paciente: texto.trim() })
      .select('id, grupo, nombre, unidad, precio, precio_es_ejemplo, texto_paciente').single()
    setGuardando(false)
    if (e?.code === '23505') return setError('Ya hay un tratamiento con ese nombre. Use otro o edite el que ya existe.')
    if (e) return avisarError()
    onCreado(data as Tratamiento)
    setNombre(''); setGrupo(''); setUnidad('unidad'); setPrecio(''); setTexto(''); setNegativo(false); setError(''); setAbierto(false)
    avisar('Tratamiento creado')
  }

  if (!abierto) return <button type="button" className={`${botonSecundario} mb-8`} onClick={() => setAbierto(true)}>Nuevo tratamiento</button>
  return (
    <div className="mb-8 flex flex-col gap-3 rounded-[12px] border border-linea bg-superficie p-4 sm:p-6" role="group" aria-label="Nuevo tratamiento">
      <h2 className="text-lg font-semibold">Nuevo tratamiento</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Nombre</span>
          <input className={campo} value={nombre} placeholder="Valoración" onChange={(e) => { setNombre(e.target.value); setError('') }} /></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Grupo</span>
          <input className={campo} list="grupos-de-tratamientos" value={grupo} placeholder="Diagnóstico" onChange={(e) => { setGrupo(e.target.value); setError('') }} />
          <datalist id="grupos-de-tratamientos">{grupos.map((g) => <option key={g} value={g} />)}</datalist></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Unidad</span>
          <select className={campo} value={unidad} onChange={(e) => setUnidad(e.target.value as Tratamiento['unidad'])}>
            {UNIDADES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Precio en {nombreParaEtiqueta()}</span>
          <input className={`${campo} num text-right`} inputMode="numeric" value={precio} onChange={(e) => { const r = limpiarMonto(e.target.value); setPrecio(r.texto); setNegativo(r.negativo); setError(problemaDeMonto(r.texto) ?? '') }} /></label>
      </div>
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Lo que lee el paciente en su plan (opcional)</span>
        <textarea className={`${campo} h-auto min-h-24 py-2.5 leading-relaxed`} rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
      {error && <p role="alert" className="text-sm text-alerta">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={botonSecundario} onClick={() => { setAbierto(false); setNegativo(false); setError('') }}>Cancelar</button>
        <button type="button" className={botonPrincipal} disabled={guardando} onClick={crear}>Crear tratamiento</button>
      </div>
    </div>
  )
}
