import { useState } from 'react'
import { Tratamientos } from './Tratamientos'
import { Hallazgos } from './Hallazgos'
import { Plantillas } from '../plantillas/Plantillas'
import { usePerfil } from '../../sesion'

export function Catalogo() {
  const [pestana, setPestana] = useState<'tratamientos' | 'hallazgos' | 'plantillas'>('tratamientos')
  // Precios, tratamientos y hallazgos los cambia solo el doctor (la base también lo exige); las plantillas son de quien arma los planes.
  const soloLectura = usePerfil().rol !== 'doctor' && pestana !== 'plantillas'
  return (
    <>
      <h1 className="text-3xl font-semibold leading-tight">Tratamientos</h1>
      <div role="tablist" aria-label="Tratamientos" className="vidrio mt-6 mb-8 inline-flex w-full rounded-full p-1.5 sm:w-auto">
        {([['tratamientos', 'Tratamientos'], ['hallazgos', 'Hallazgos'], ['plantillas', 'Plantillas']] as const).map(([clave, texto]) => (
          <button key={clave} role="tab" aria-selected={pestana === clave} onClick={() => setPestana(clave)}
            className={`h-11 flex-1 rounded-full px-2 text-[0.9rem] font-semibold min-[360px]:px-3 min-[360px]:text-base sm:px-5 transition duration-100 active:scale-[0.97] sm:flex-none ${pestana === clave ? 'bg-accion text-white shadow-[0_3px_8px_rgba(0,60,170,0.28)]' : 'text-[#26262A] hover:bg-white/50'}`}>{texto}</button>
        ))}
      </div>
      {soloLectura && <p className="mb-8 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">Los precios, los tratamientos y los hallazgos los cambia el doctor. Usted los puede ver.</p>}
      <fieldset disabled={soloLectura} className="min-w-0">
        {pestana === 'tratamientos' ? <Tratamientos /> : pestana === 'hallazgos' ? <Hallazgos /> : <Plantillas />}
      </fieldset>
    </>
  )
}
