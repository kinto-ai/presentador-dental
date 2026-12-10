import { useId } from 'react'
import { campo } from '../../ui'

/** Campo de la ficha: no guarda solo; el padre guarda todo con el botón Guardar y pone el error junto al campo. */
export function CampoFicha({ etiqueta, valor, onCambio, error, tipo = 'text', multilinea, ayuda, nombre }: {
  etiqueta: string
  valor: string
  onCambio: (v: string) => void
  error?: string
  tipo?: string
  multilinea?: boolean
  ayuda?: string
  /** Nombre del campo: lo usa la ficha para llevar el foco al primer error. */
  nombre: string
}) {
  const id = useId()
  const descripcion = error ? `${id}e` : ayuda ? `${id}a` : undefined
  const comunes = { id, name: nombre, value: valor, 'aria-invalid': error ? true : undefined, 'aria-describedby': descripcion, onChange: (e: { target: { value: string } }) => onCambio(e.target.value) }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-secundario">{etiqueta}</label>
      {multilinea
        ? <textarea className={`${campo} h-auto min-h-24 py-2.5 leading-relaxed ${error ? 'border-alerta' : ''}`} rows={4} {...comunes} />
        : <input className={`${campo} ${error ? 'border-alerta' : ''}`} type={tipo} {...comunes} />}
      {error ? <span id={`${id}e`} role="alert" className="text-sm text-alerta">{error}</span> : ayuda && <span id={`${id}a`} className="text-sm text-secundario">{ayuda}</span>}
    </div>
  )
}
