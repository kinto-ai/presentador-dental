import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import type { ContenidoPlantilla } from '../../lib/plantillas'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo } from '../../ui'

/** "Guardar como plantilla": pide el nombre y guarda qué se hace en el plan (los precios se toman del catálogo al usarla). */
export function GuardarPlantilla({ nombreSugerido, contenido }: { nombreSugerido: string; contenido: ContenidoPlantilla }) {
  const { clinicaId } = usePerfil()
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState(nombreSugerido)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    if (!nombre.trim()) return setError('Escriba un nombre para la plantilla.')
    setGuardando(true)
    const { error: e } = await supabase.from('plantillas').insert({ clinica_id: clinicaId, nombre: nombre.trim(), contenido })
    setGuardando(false)
    if (e?.code === '23505') return setError('Ya hay una plantilla con ese nombre.')
    if (e) return avisarError()
    setAbierto(false)
    setError('')
    avisar('Plantilla guardada')
  }

  // Acción de texto en la esquina del resumen (vidrio cobalto): blanca ahí, cobalto si algún día va sobre la hoja.
  if (!abierto) return <button type="button" className="accion-texto inline-flex h-11 items-center rounded-full px-3.5 text-sm font-semibold transition-colors" onClick={() => { setNombre(nombreSugerido); setAbierto(true) }}>Guardar como plantilla</button>
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="Guardar como plantilla">
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Nombre de la plantilla</span>
        <input className={campo} value={nombre} placeholder="Brackets metálicos 18 meses" onChange={(e) => { setNombre(e.target.value); setError('') }} aria-invalid={error ? true : undefined} />
      </label>
      {error && <p role="alert" className="text-sm text-alerta">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={`${botonSecundario} flex-1`} onClick={() => { setAbierto(false); setError('') }}>Cancelar</button>
        <button type="button" className={`${botonPrincipal} h-10 flex-1`} disabled={guardando} aria-label="Guardar plantilla" onClick={guardar}>Guardar</button>
      </div>
    </div>
  )
}
