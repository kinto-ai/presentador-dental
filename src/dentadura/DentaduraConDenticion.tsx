// La dentadura que se toca, con el cambio entre dientes permanentes y de leche (la app soporta las dos; la selección de una no se pierde al mirar la otra).
import { useState } from 'react'
import { DentaduraPantalla, type PropsDentadura } from './DentaduraPantalla'
import { deDenticion } from './seleccion'
import type { Denticion } from './odontograma.js'

const DENTICIONES: { id: Denticion; texto: string }[] = [{ id: 'permanente', texto: 'Dientes permanentes' }, { id: 'temporal', texto: 'Dientes de leche' }]

export function DentaduraConDenticion({ denInicial = 'permanente', ...props }: Omit<PropsDentadura, 'den'> & { denInicial?: Denticion }) {
  const [den, setDen] = useState<Denticion>(denInicial)
  const seleccion = props.seleccion ?? []
  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <div role="group" aria-label="Dentición" className="flex flex-wrap gap-2">
        {DENTICIONES.map((d) => {
          const n = deDenticion(seleccion, d.id).length
          return (
            <button key={d.id} type="button" aria-pressed={den === d.id} onClick={() => setDen(d.id)}
              className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[0.9rem] ${den === d.id ? 'border-accion bg-accion text-white' : 'border-linea bg-superficie'}`}>
              {d.texto}
              {n > 0 && <span className={`num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.75rem] ${den === d.id ? 'bg-white/25' : 'bg-black/10'}`} aria-label={`${n} elegidos`}>{n}</span>}
            </button>
          )
        })}
      </div>
      <DentaduraPantalla {...props} den={den} />
    </div>
  )
}
