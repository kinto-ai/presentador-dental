import { Ficha } from './Ficha'
import { Lista } from './Lista'

/**
 * Pantalla de pacientes. Desde 768 px: la lista a la izquierda y la ficha a la derecha, en la misma pantalla.
 * La lista nunca se desmonta al abrir o cambiar de paciente (así conserva la búsqueda y el desplazamiento); en celular
 * se esconde con CSS cuando hay una ficha abierta y al volver conserva la búsqueda; el desplazamiento no (la app sube al inicio en cada cambio de dirección). La dirección sigue siendo #/pacientes/<id>.
 */
export function Pacientes({ pacienteId }: { pacienteId?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      <div className={`${pacienteId ? 'hidden md:block' : ''} md:sticky md:top-[calc(var(--alto-encabezado)+1rem)] md:max-h-[calc(100dvh-var(--alto-encabezado)-2rem)] md:self-start md:overflow-y-auto md:pr-1`}>
        <Lista seleccionado={pacienteId} />
      </div>
      <section aria-label="Ficha del paciente" className={`${pacienteId ? '' : 'hidden md:block'} min-w-0`}>
        {/* key: al cambiar de paciente la ficha empieza de cero (nada del anterior se arrastra) */}
        {pacienteId
          ? <Ficha key={pacienteId} pacienteId={pacienteId} />
          : <p className="rounded-tarjeta border border-dashed border-linea px-6 py-16 text-center text-secundario">Elija un paciente de la lista para ver su ficha.</p>}
      </section>
    </div>
  )
}
