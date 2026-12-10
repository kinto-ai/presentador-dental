import { useState } from 'react'
import { limpiarMonto } from '../../lib/guardado'
import { faltaEnLineaLibre } from './agregar'
import { nombreParaEtiqueta } from '../../../supabase/functions/_shared/moneda.ts'
import { botonPrincipal, botonSecundario, campo } from '../../ui'
import { Icono } from '../../iconos'
import type { Unidad } from '../../lib/totales'

export type NuevaLinea = { nombre: string; unidad: Unidad; precio: number; cantidad: number; nota: string | null }

const UNIDADES: [Unidad, string][] = [['unidad', 'Por servicio'], ['diente', 'Por diente'], ['arcada', 'Por arcada'], ['cuotas', 'En cuotas (precio total)']]

/**
 * "Agregar línea libre": algo que no está en el catálogo (una valoración, un servicio puntual). Vive solo en este plan, no crea un tratamiento:
 * el catálogo lo edita el doctor, y la asistente tiene que poder armar el plan igual.
 */
export function LineaLibre({ onAgregar }: { onAgregar: (l: NuevaLinea) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [unidad, setUnidad] = useState<Unidad>('unidad')
  const [precio, setPrecio] = useState('')
  const [cantidad, setCantidad] = useState('1')
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)

  const falta = faltaEnLineaLibre({ nombre, precio, cantidad, unidad }) // "Agregar" queda en gris hasta que no falte nada

  async function agregar() {
    if (falta) return
    setGuardando(true)
    const ok = await onAgregar({ nombre: nombre.trim(), unidad, precio: Number(precio), cantidad: unidad === 'cuotas' ? 1 : Number(cantidad), nota: nota.trim() || null })
    setGuardando(false)
    if (!ok) return // el aviso de error ya lo dio quien guarda; se conserva lo escrito para reintentar
    setNombre(''); setPrecio(''); setCantidad('1'); setNota(''); setUnidad('unidad'); setAbierto(false)
  }

  if (!abierto) return <button type="button" className="accion-texto -ml-3.5 inline-flex h-11 items-center gap-2 self-start rounded-full px-3.5 text-sm font-semibold transition-colors" onClick={() => setAbierto(true)}><Icono nombre="crear" className="size-[18px]" />Agregar línea libre</button>
  const soloDigitos = (set: (v: string) => void) => (e: { target: { value: string } }) => set(e.target.value.replace(/\D/g, ''))
  const alEscribirPrecio = (e: { target: { value: string } }) => { setPrecio(limpiarMonto(e.target.value).texto) }
  return (
    <div className="flex flex-col gap-3 border-t border-linea pt-4" role="group" aria-label="Línea libre">
      <p className="text-sm text-secundario">Para algo que no está en Tratamientos. Queda solo en este plan.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1"><span className="text-sm text-secundario">Nombre</span>
          <input className={campo} value={nombre} placeholder="Valoración" onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Unidad</span>
          <select className={`${campo} w-52`} value={unidad} onChange={(e) => setUnidad(e.target.value as Unidad)}>
            {UNIDADES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Precio en {nombreParaEtiqueta()}</span>
          <input className={`${campo} num w-36 text-right`} inputMode="numeric" value={precio} onChange={alEscribirPrecio} /></label>
        {unidad !== 'cuotas' && (
          <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Cantidad</span>
            <input className={`${campo} num w-20 text-right`} inputMode="numeric" value={cantidad} onChange={soloDigitos(setCantidad)} /></label>
        )}
      </div>
      <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Nota para el paciente (opcional)</span>
        <input className={campo} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} /></label>
      <div className="flex gap-2">
        <button type="button" className={botonSecundario} onClick={() => setAbierto(false)}>Cancelar</button>
        <button type="button" className={botonPrincipal} disabled={guardando || !!falta} aria-describedby="linea-libre-falta" onClick={agregar}>Agregar línea</button>
      </div>
      <p id="linea-libre-falta" aria-live="polite" className="min-h-5 text-sm text-secundario">{falta}</p>
    </div>
  )
}
